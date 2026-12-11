import * as THREE from 'three';

// Fabric references are cloth simulations baked in Blender (tools/blender/fabrics.py).
// Figures are built from Blender Studio's CC0 Human Base Meshes (tools/blender/humans.py).
export const foldTypes = ['pipe', 'zigzag', 'spiral', 'diaper', 'tension'] as const;
export type FoldType = typeof foldTypes[number];
export const modelTypes = [...foldTypes, 'skirt', 'scarf', 'head', 'bust', 'hair', 'hand', 'sphere', 'cube', 'cylinder'] as const;
export const fabricModels = [...foldTypes, 'skirt', 'scarf'] as const;
export type ModelType = typeof modelTypes[number];
export type FabricType = typeof fabricModels[number];
export const isFabric = (model: string): model is FabricType => (fabricModels as readonly string[]).includes(model);

export interface FoldSettings { variant: number; depth: number; thickness: number }
export const defaultFold: FoldSettings = { variant: 1, depth: 1, thickness: 0.03 };
export const foldRanges = { variant: [0, 2], depth: [0, 1.6], thickness: [0.005, 0.08] } as const;

/** Variant files for each fabric, ordered from fewer/looser to more/tighter folds. */
export const fabricVariants: Record<FabricType, { file: string; label: string }[]> = {
  pipe: [{ file: 'few', label: '4 pleats' }, { file: 'medium', label: '6 pleats' }, { file: 'many', label: '9 pleats' }],
  zigzag: [{ file: 'light', label: 'Light' }, { file: 'medium', label: 'Medium' }, { file: 'heavy', label: 'Heavy' }],
  spiral: [{ file: 'light', label: '120°' }, { file: 'medium', label: '200°' }, { file: 'heavy', label: '300°' }],
  diaper: [{ file: 'loose', label: 'Wide' }, { file: 'medium', label: 'Medium' }, { file: 'tight', label: 'Close' }],
  tension: [{ file: 'narrow', label: 'Low' }, { file: 'medium', label: 'Medium' }, { file: 'wide', label: 'High' }],
  skirt: [{ file: 'slim', label: 'Slim' }, { file: 'medium', label: 'Flared' }, { file: 'full', label: 'Full' }],
  scarf: [{ file: 'default', label: 'Draped' }],
};
export const variantPrompt: Record<FabricType, string> = {
  pipe: 'Pleats at the rod', zigzag: 'Compression', spiral: 'Twist', diaper: 'Distance between supports',
  tension: 'Lift height', skirt: 'Fullness', scarf: 'Drape',
};
export const variantCount = (model: string) => isFabric(model) ? fabricVariants[model].length : 0;
export const clampVariant = (model: string, variant: number) => isFabric(model) ? Math.max(0, Math.min(variantCount(model) - 1, Math.round(variant))) : Math.max(0, Math.min(2, Math.round(variant)));

export const descriptions: Record<ModelType, string> = {
  pipe: 'A curtain gathered at the rod. Follow the light as it rolls across each tubular fold.',
  zigzag: 'A sleeve compressed along its length. Study the alternating planes where it buckles.',
  spiral: 'A sleeve twisted around a support. The folds wrap the form diagonally.',
  diaper: 'Cloth held at two points. Study the nested, sagging curves between the supports.',
  tension: 'A cloth lifted from the floor by one pinched point. Folds radiate from the support and spread where the cloth lands.',
  skirt: 'A skirt over the hips. Gravity breaks the hem into flutes; fuller cloth makes more of them.',
  scarf: 'A long scarf over a rounded support, with two hanging ends and softly pleated turns.',
  head: 'An anime-proportioned head: large cranium, small nose and mouth, a narrow chin.',
  bust: 'Head, neck, and shoulders with anime proportions. A connected portrait-lighting reference.',
  hair: 'Short anime hair built from clumped, pointed locks. Study light across separate hair masses.',
  hand: 'A relaxed hand with gently curled fingers. Compare the back, the palm, and the thumb planes.',
  sphere: 'A continuous turning surface. A simple study of light, halftone, and core shadow.',
  cube: 'Three clear planes. Compare how surface direction changes a single light.',
  cylinder: 'A curved side meets a flat cap. Study the transition between the two.',
};

export function modelFile(model: ModelType, variant: number): string | null {
  if (isFabric(model)) return `models/${model}-${fabricVariants[model][clampVariant(model, variant)].file}.flm`;
  if (model === 'head' || model === 'bust' || model === 'hair' || model === 'hand') return `models/${model}.flm`;
  return null;
}

export interface MeshData { positions: Float32Array; index: Uint16Array | Uint32Array }

/** Decode a FoldLight mesh (.flm): quantized positions + triangle indices. See tools/blender/flm.py. */
export function decodeFlm(buffer: ArrayBuffer): MeshData {
  const view = new DataView(buffer);
  if (buffer.byteLength < 40 || String.fromCharCode(...new Uint8Array(buffer, 0, 4)) !== 'FLM1') throw new Error('This reference file is missing or damaged. Reload FoldLight while online to repair the offline copy.');
  const vertices = view.getUint32(4, true), indices = view.getUint32(8, true), wide = (view.getUint32(12, true) & 1) === 1;
  const min = [0, 1, 2].map(i => view.getFloat32(16 + i * 4, true)), max = [0, 1, 2].map(i => view.getFloat32(28 + i * 4, true));
  const positionBytes = vertices * 6, indexOffset = 40 + Math.ceil(positionBytes / 4) * 4;
  if (indexOffset + indices * (wide ? 4 : 2) > buffer.byteLength || indices % 3) throw new Error('Truncated FoldLight mesh');
  const q = new Uint16Array(buffer, 40, vertices * 3), positions = new Float32Array(vertices * 3);
  for (let i = 0; i < q.length; i++) { const axis = i % 3; positions[i] = min[axis] + (max[axis] - min[axis]) * q[i] / 65535; }
  const index = wide ? new Uint32Array(buffer.slice(indexOffset, indexOffset + indices * 4)) : new Uint16Array(buffer.slice(indexOffset, indexOffset + indices * 2));
  for (let i = 0; i < index.length; i++) if (index[i] >= vertices) throw new Error('Invalid FoldLight mesh index');
  return { positions, index };
}

/** Scale to a ~3.1 unit tall reference, centred on X/Z, resting on y = -1.6. */
export function normalizeMesh(data: MeshData, height = 3.1, maxWidth = 3.6): MeshData {
  const p = data.positions, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const a = i % 3; if (p[i] < min[a]) min[a] = p[i]; if (p[i] > max[a]) max[a] = p[i]; }
  const scale = Math.min(height / Math.max(1e-6, max[1] - min[1]), maxWidth / Math.max(1e-6, max[0] - min[0], max[2] - min[2]));
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    out[i] = (p[i] - cx) * scale; out[i + 1] = (p[i + 1] - min[1]) * scale - 1.6; out[i + 2] = (p[i + 2] - cz) * scale;
  }
  return { positions: out, index: data.index };
}

function vertexNormals(positions: Float32Array, index: ArrayLike<number>, triangles: number, out: Float32Array) {
  out.fill(0, 0, positions.length);
  for (let t = 0; t < triangles * 3; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const abx = positions[b] - positions[a], aby = positions[b + 1] - positions[a + 1], abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a], acy = positions[c + 1] - positions[a + 1], acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    out[a] += nx; out[a + 1] += ny; out[a + 2] += nz; out[b] += nx; out[b + 1] += ny; out[b + 2] += nz; out[c] += nx; out[c + 1] += ny; out[c + 2] += nz;
  }
  for (let i = 0; i < positions.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    out[i] /= l; out[i + 1] /= l; out[i + 2] /= l;
  }
}

/** Taubin smoothing: removes folds without shrinking the overall drape. */
export function smoothPositions(positions: Float32Array, index: ArrayLike<number>, iterations = 160): Float32Array {
  const n = positions.length / 3, neighbors: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = index[t + k], b = index[t + (k + 1) % 3]; neighbors[a].push(b); neighbors[b].push(a);
  }
  const offsets = new Uint32Array(n + 1); neighbors.forEach((list, i) => { offsets[i + 1] = offsets[i] + list.length; });
  const flat = new Uint32Array(offsets[n]); neighbors.forEach((list, i) => flat.set(list, offsets[i]));
  let x = positions.slice(), y = new Float32Array(positions.length);
  const step = (factor: number) => {
    for (let i = 0; i < n; i++) {
      const s = offsets[i], e = offsets[i + 1]; let ax = 0, ay = 0, az = 0;
      for (let j = s; j < e; j++) { const k = flat[j] * 3; ax += x[k]; ay += x[k + 1]; az += x[k + 2]; }
      const c = Math.max(1, e - s), i3 = i * 3;
      y[i3] = x[i3] + factor * (ax / c - x[i3]); y[i3 + 1] = x[i3 + 1] + factor * (ay / c - x[i3 + 1]); y[i3 + 2] = x[i3 + 2] + factor * (az / c - x[i3 + 2]);
    }
    [x, y] = [y, x];
  };
  // A low pass-band (λ 0.63, μ -0.64) removes whole folds, not only small wrinkles.
  for (let i = 0; i < iterations; i++) { step(0.63); step(-0.64); }
  return x;
}

/**
 * A simulated cloth surface with real thickness. Topology is fixed, so depth and thickness
 * changes rewrite the existing buffers: no geometry is allocated while a slider moves.
 */
export class FabricSurface {
  readonly geometry = new THREE.BufferGeometry();
  private base: Float32Array; private smooth: Float32Array; private front: Float32Array; private frontNormals: Float32Array;
  private positions: Float32Array; private normals: Float32Array; private count: number; private frontTriangles: number;
  constructor(data: MeshData) {
    this.base = data.positions; this.count = data.positions.length / 3; this.frontTriangles = data.index.length / 3;
    this.smooth = smoothPositions(this.base, data.index);
    this.front = new Float32Array(this.base.length); this.frontNormals = new Float32Array(this.base.length);
    this.positions = new Float32Array(this.base.length * 2); this.normals = new Float32Array(this.base.length * 2);
    // Boundary edges (used once by a single triangle) get a rim joining front and back.
    const edges = new Map<number, [number, number] | null>(), n0 = this.count;
    for (let t = 0; t < data.index.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = data.index[t + k], b = data.index[t + (k + 1) % 3], key = a < b ? a * n0 + b : b * n0 + a;
      edges.set(key, edges.has(key) ? null : [a, b]);
    }
    const rim = [...edges.values()].filter((e): e is [number, number] => e !== null);
    const n = this.count, wide = n * 2 > 65535;
    const index = wide ? new Uint32Array(data.index.length * 2 + rim.length * 6) : new Uint16Array(data.index.length * 2 + rim.length * 6);
    index.set(data.index);
    for (let t = 0; t < data.index.length; t += 3) {
      const o = data.index.length + t; index[o] = data.index[t] + n; index[o + 1] = data.index[t + 2] + n; index[o + 2] = data.index[t + 1] + n;
    }
    let o = data.index.length * 2;
    for (const [a, b] of rim) { index[o++] = b; index[o++] = a; index[o++] = a + n; index[o++] = b; index[o++] = a + n; index[o++] = b + n; }
    this.geometry.setIndex(new THREE.BufferAttribute(index, 1));
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3));
  }
  update(depth: number, thickness: number) {
    const { base, smooth, front, frontNormals, positions, normals, count } = this;
    for (let i = 0; i < base.length; i++) front[i] = smooth[i] + (base[i] - smooth[i]) * depth;
    vertexNormals(front, this.geometry.index!.array, this.frontTriangles, frontNormals);
    const half = thickness / 2, back = count * 3;
    for (let i = 0; i < base.length; i++) {
      positions[i] = front[i] + frontNormals[i] * half; positions[back + i] = front[i] - frontNormals[i] * half;
      normals[i] = frontNormals[i]; normals[back + i] = -frontNormals[i];
    }
    const p = this.geometry.getAttribute('position') as THREE.BufferAttribute, nn = this.geometry.getAttribute('normal') as THREE.BufferAttribute;
    p.needsUpdate = true; nn.needsUpdate = true;
    this.geometry.computeBoundingBox(); this.geometry.computeBoundingSphere();
  }
}

export function solidGeometry(data: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  g.setIndex(new THREE.BufferAttribute(data.index, 1));
  g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

export function primitiveGeometry(type: 'sphere' | 'cube' | 'cylinder', reduced = false): THREE.BufferGeometry {
  const g = type === 'sphere' ? new THREE.SphereGeometry(1.35, reduced ? 32 : 64, reduced ? 24 : 48)
    : type === 'cube' ? new THREE.BoxGeometry(2.2, 2.2, 2.2) : new THREE.CylinderGeometry(0.95, 0.95, 2.8, reduced ? 32 : 64);
  g.computeBoundingBox(); g.translate(0, -1.6 - g.boundingBox!.min.y, 0); g.computeBoundingSphere();
  return g;
}
