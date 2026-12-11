import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { decodeFlm, normalizeMesh, FabricSurface, smoothPositions, modelFile, fabricModels, fabricVariants, modelTypes, clampVariant, primitiveGeometry, solidGeometry, type MeshData } from '../src/geometry.ts';

const modelDir = new URL('../public/models/', import.meta.url);
const load = (name: string) => { const b = readFileSync(new URL(name, modelDir)); return decodeFlm(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

// A small encoder mirroring tools/blender/flm.py, for format tests.
function encode(positions: number[], index: number[]) {
  const n = positions.length / 3, min = [0, 1, 2].map(a => Math.min(...positions.filter((_, i) => i % 3 === a))), max = [0, 1, 2].map(a => Math.max(...positions.filter((_, i) => i % 3 === a)));
  const posBytes = Math.ceil(n * 6 / 4) * 4, buffer = new ArrayBuffer(40 + posBytes + index.length * 2), view = new DataView(buffer);
  [70, 76, 77, 49].forEach((c, i) => view.setUint8(i, c)); view.setUint32(4, n, true); view.setUint32(8, index.length, true); view.setUint32(12, 0, true);
  [...min, ...max].forEach((v, i) => view.setFloat32(16 + i * 4, v, true));
  positions.forEach((v, i) => view.setUint16(40 + i * 2, Math.round((v - min[i % 3]) / Math.max(1e-9, max[i % 3] - min[i % 3]) * 65535), true));
  index.forEach((v, i) => view.setUint16(40 + posBytes + i * 2, v, true));
  return buffer;
}
const quad = (): MeshData => decodeFlm(encode([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3]));

test('FLM decoding restores quantized positions and rejects malformed files', () => {
  const m = quad();
  assert.deepEqual(Array.from(m.positions).map(v => Math.round(v * 1000) / 1000), [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
  assert.deepEqual(Array.from(m.index), [0, 1, 2, 0, 2, 3]);
  assert.throws(() => decodeFlm(new TextEncoder().encode('<!doctype html><html></html>' + ' '.repeat(40)).buffer), /missing or damaged/);
  const bad = encode([0, 0, 0, 1, 0, 0, 1, 1, 0], [0, 1, 7]);
  assert.throws(() => decodeFlm(bad), /index/);
  assert.throws(() => decodeFlm(encode([0, 0, 0, 1, 0, 0, 1, 1, 0], [0, 1, 2]).slice(0, 50)), /Truncated/);
});

test('normalized references are grounded, centred, and drawing-sized', () => {
  const m = normalizeMesh(quad());
  const g = solidGeometry(m); const box = g.boundingBox!;
  assert.ok(Math.abs(box.min.y + 1.6) < 1e-6); assert.ok(Math.abs(box.max.y - box.min.y - 3.1) < 1e-4);
  assert.ok(Math.abs(box.min.x + box.max.x) < 1e-6);
});

test('every library model ships, decodes, and has valid finite geometry', () => {
  const shipped = new Set(readdirSync(modelDir));
  for (const model of modelTypes) {
    const variants = model in fabricVariants ? fabricVariants[model as keyof typeof fabricVariants].map((_, i) => i) : [0];
    for (const v of variants) {
      const file = modelFile(model, v);
      if (!file) continue;
      const name = file.replace('models/', '');
      assert.ok(shipped.has(name), `${name} is built`);
      const m = load(name);
      assert.ok(m.index.length >= 3 && m.index.length % 3 === 0);
      assert.ok(m.positions.every(Number.isFinite));
      const box = new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(normalizeMesh(m).positions, 3));
      assert.ok(box.getSize(new THREE.Vector3()).z > 0.15, `${name} has depth`);
    }
  }
});

test('fabric depth and thickness update the same buffers in place', () => {
  const fabric = new FabricSurface(normalizeMesh(load('diaper-medium.flm')));
  fabric.update(1, 0.03);
  const g = fabric.geometry, pos = g.getAttribute('position'), normal = g.getAttribute('normal'), before = (pos.array as Float32Array).slice();
  const n = pos.count / 2;
  // The back shell sits one thickness behind the front.
  const gap = (i: number) => Math.hypot(pos.getX(i) - pos.getX(i + n), pos.getY(i) - pos.getY(i + n), pos.getZ(i) - pos.getZ(i + n));
  assert.ok(Math.abs(gap(100) - 0.03) < 1e-4);
  fabric.update(0.2, 0.06);
  assert.equal(g.getAttribute('position'), pos, 'no new attribute objects'); assert.equal(g.getAttribute('normal'), normal);
  assert.ok(Math.abs(gap(100) - 0.06) < 1e-4);
  let moved = 0; for (let i = 0; i < before.length; i++) moved = Math.max(moved, Math.abs(before[i] - (pos.array as Float32Array)[i]));
  assert.ok(moved > 0.02, 'shallower depth visibly smooths folds');
  for (let i = 0; i < normal.count; i += 97) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-4);
  const index = g.index!.array; let max = 0; for (const v of index) max = Math.max(max, v); assert.ok(max < pos.count);
  // Open cloth gets a rim joining front and back, so it reads as solid from the edge.
  assert.ok(index.length > load('diaper-medium.flm').index.length * 2);
});

test('smoothing removes fold detail for the depth control', () => {
  const m = normalizeMesh(load('diaper-medium.flm')), s = smoothPositions(m.positions, m.index);
  let moved = 0; for (let i = 0; i < s.length; i += 3) moved += Math.hypot(s[i] - m.positions[i], s[i + 1] - m.positions[i + 1], s[i + 2] - m.positions[i + 2]);
  moved /= s.length / 3;
  // On a 3.1-unit reference, folds move the surface by about a centimetre on average.
  assert.ok(moved > 0.008 && moved < 0.3, `mean fold relief ${moved.toFixed(3)}`);
});
test('variants clamp per fabric and primitives stay grounded', () => {
  for (const model of fabricModels) assert.equal(clampVariant(model, 99), fabricVariants[model].length - 1);
  assert.equal(clampVariant('scarf', 2), 0); assert.equal(clampVariant('head', 2), 2, 'figures keep the fabric choice for later');
  for (const type of ['sphere', 'cube', 'cylinder'] as const) { const g = primitiveGeometry(type); assert.ok(Math.abs(g.boundingBox!.min.y + 1.6) < 1e-6); g.dispose(); }
});
