"""Cloth simulations for FoldLight's fabric references, baked with Blender's cloth solver."""
import bpy, bmesh, numpy as np, math
from meshlib import clean_scene, apply_all

def grid(name, nx, ny, w, h):
    """A plane in XZ (facing -Y, the front), top edge at z=h, centred on x."""
    me = bpy.data.meshes.new(name); verts = []; faces = []
    for j in range(ny + 1):
        for i in range(nx + 1):
            verts.append(((i / nx - 0.5) * w, 0.0, h - j / ny * h))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i; faces.append((a, a + 1, a + nx + 2, a + nx + 1))
    me.from_pydata(verts, [], faces); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o

def tube(name, nu, nv, radius, length, z0=0.0):
    me = bpy.data.meshes.new(name); verts = []; faces = []
    for j in range(nv + 1):
        for i in range(nu):
            a = 2 * math.pi * i / nu
            verts.append((radius * math.sin(a), -radius * math.cos(a), z0 + length - j / nv * length))
    for j in range(nv):
        for i in range(nu):
            a = j * nu + i; b = j * nu + (i + 1) % nu
            faces.append((a, b, b + nu, a + nu))
    me.from_pydata(verts, [], faces); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o

def pin(o, indices, name='pin'):
    g = o.vertex_groups.get(name) or o.vertex_groups.new(name=name); g.add(list(map(int, indices)), 1.0, 'REPLACE'); return g

def animate_pins(o, target, frames=(1, 30)):
    """Move pinned vertices from rest to `target` (array of all vertex positions) with a shape key."""
    if not o.data.shape_keys: o.shape_key_add(name='Basis')
    k = o.shape_key_add(name='goal'); k.data.foreach_set('co', np.asarray(target, float).ravel())
    k.value = 0; k.keyframe_insert('value', frame=frames[0]); k.value = 1; k.keyframe_insert('value', frame=frames[1])
    for fc in o.data.shape_keys.animation_data.action.layers[0].strips[0].channelbags[0].fcurves if hasattr(o.data.shape_keys.animation_data.action, 'layers') else o.data.shape_keys.animation_data.action.fcurves:
        for kp in fc.keyframe_points: kp.interpolation = 'BEZIER'

def collider(o, thickness=0.012, friction=5.0):
    m = o.modifiers.new('collision', 'COLLISION'); o.collision.thickness_outer = thickness; o.collision.cloth_friction = friction
    o.hide_render = True
    return o

def cloth(o, pin_group='pin', quality=8, mass=0.3, tension=15, compression=15, bending=0.5, shear=5,
          self_collision=False, air=1.0, shrink=0.0, frames=90, distance=0.012):
    m = o.modifiers.new('cloth', 'CLOTH'); s = m.settings; c = m.collision_settings
    s.quality = quality; s.mass = mass; s.air_damping = air
    s.tension_stiffness = tension; s.compression_stiffness = compression; s.shear_stiffness = shear; s.bending_stiffness = bending
    s.tension_damping = 5; s.compression_damping = 5; s.bending_damping = 0.5
    if pin_group and o.vertex_groups.get(pin_group): s.vertex_group_mass = pin_group; s.pin_stiffness = 1
    s.shrink_min = shrink
    c.collision_quality = 2 if self_collision else 4; c.distance_min = distance
    c.use_self_collision = self_collision; c.self_distance_min = distance * 0.8
    sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = frames; m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
    return m

def jitter(o, amount=0.004, seed=3):
    rng = np.random.default_rng(seed); co = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', co)
    o.data.vertices.foreach_set('co', co + rng.normal(0, amount, co.shape)); o.data.update()

def run(frames):
    sc = bpy.context.scene
    for f in range(1, frames + 1): sc.frame_set(f)

def freeze(o):
    """Apply the cloth result at the current frame and drop pins/shape keys."""
    deps = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(deps)
    me = bpy.data.meshes.new_from_object(ev); old = o.data; o.modifiers.clear(); o.data = me
    o.shape_key_clear() if o.data.shape_keys else None
    return o

# ---------------------------------------------------------------- scenes

def pipe(pleats=6, gather=0.45, nx=110, ny=150):
    """A curtain hung from gathered pleats: long vertical pipe folds."""
    o = grid('pipe', nx, ny, 2.6, 3.2)
    co = np.array([tuple(v.co) for v in o.data.vertices]); top = np.where(np.isclose(co[:, 2], 3.2))[0]
    pin(o, top)
    target = co.copy(); x = co[top, 0]
    target[top, 0] = x * gather
    target[top, 1] = 0.11 * np.sin((x / 2.6 + 0.5) * pleats * 2 * math.pi) * (2.6 * gather / pleats / 0.3)
    animate_pins(o, target)
    cloth(o, bending=1.5, frames=110)
    return o, 110

def diaper(span=0.42, nx=96, ny=84):
    """Cloth held at its two top corners, brought together: nested U-shaped folds."""
    o = grid('diaper', nx, ny, 2.8, 2.3)
    co = np.array([tuple(v.co) for v in o.data.vertices])
    top = np.where(np.isclose(co[:, 2], 2.3))[0]
    corners = [i for i in top if abs(abs(co[i, 0]) - 1.4) < 2.8 / nx * 2.5]
    pin(o, corners)
    target = co.copy(); target[corners, 0] *= span
    animate_pins(o, target)
    jitter(o)
    cloth(o, bending=3.0, frames=120, mass=0.35, self_collision=True, distance=0.015)
    return o, 120

def tension(lift=1.45, n=130):
    """A cloth lying on the floor, pinched at the centre and lifted:
    folds radiate from the support and spread where the cloth meets the floor."""
    w = 4.6
    o = grid('tension', n, n, w, w)
    o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, w / 2, 0.03); apply_all(o)   # flat, centred
    co = np.array([tuple(v.co) for v in o.data.vertices])
    held = [i for i in range(len(co)) if math.hypot(co[i, 0], co[i, 1]) < w / n * 1.6]
    pin(o, held)
    target = co.copy(); target[held, 2] += lift
    animate_pins(o, target, (1, 60))
    jitter(o, 0.003)
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    collider(bpy.context.object, thickness=0.01, friction=30)
    cloth(o, bending=0.8, frames=130, mass=0.25)
    return o, 130

def tube_compress(name, twist_deg=0.0, compress=0.42, nu=80, nv=110, radius=0.62, length=3.0, bending=1.0, waves=0, frames=120):
    """A sleeve around a pole, compressed (zigzag) and/or twisted (spiral) from the top.
    `waves` seeds alternating buckles so compression forms a zigzag instead of one collapse."""
    o = tube(name, nu, nv, radius, length)
    co = np.array([tuple(v.co) for v in o.data.vertices])
    if waves:
        a = np.arctan2(co[:, 0], -co[:, 1]); z = co[:, 2] / length
        # cos(2a) tilts each buckle up at the front and back, down at the sides: chevrons.
        bump = 0.08 * np.sin(2 * math.pi * waves * z + 2.4 * np.cos(2 * a)) * np.sin(math.pi * z)
        co[:, 0] *= 1 + bump; co[:, 1] *= 1 + bump
        o.data.vertices.foreach_set('co', co.ravel()); o.data.update()
    top = np.where(np.isclose(co[:, 2], length))[0]; bottom = np.where(np.isclose(co[:, 2], 0))[0]
    pin(o, np.concatenate([top, bottom]))
    target = co.copy(); a = math.radians(twist_deg)
    x, y = co[top, 0], co[top, 1]
    target[top, 0] = x * math.cos(a) - y * math.sin(a); target[top, 1] = x * math.sin(a) + y * math.cos(a)
    if waves:
        # Squeeze from both ends without gravity, so the sleeve buckles along its whole length.
        target[top, 2] = length * (1 - compress / 2); target[bottom, 2] = length * compress / 2
        bpy.context.scene.gravity = (0, 0, 0)
    else:
        target[top, 2] = length * (1 - compress)
    animate_pins(o, target, (1, int(frames * 0.7)))
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=radius * 0.78, depth=length * 1.3, location=(0, 0, length / 2))
    collider(bpy.context.object, thickness=0.02, friction=15 if waves else 5)
    m = cloth(o, bending=bending, frames=frames, self_collision=True, distance=0.01)
    if waves: m.settings.compression_stiffness = 40; m.settings.tension_stiffness = 40
    return o, frames

def skirt(fullness=2.2, nu=144, nv=90):
    """A circle-ish skirt over hips: gravity forms flutes; more fullness, more flutes."""
    waist, length = 0.48, 1.9
    me = bpy.data.meshes.new('skirt'); verts = []; faces = []
    hem = waist * fullness
    for j in range(nv + 1):
        t = j / nv; r = waist + (hem - waist) * t
        for i in range(nu):
            a = 2 * math.pi * i / nu
            verts.append((r * math.sin(a), -r * math.cos(a) * 0.88, 2.0 - t * length * 0.55))
    for j in range(nv):
        for i in range(nu):
            a = j * nu + i; b = j * nu + (i + 1) % nu; faces.append((a, b, b + nu, a + nu))
    me.from_pydata(verts, [], faces); o = bpy.data.objects.new('skirt', me); bpy.context.scene.collection.objects.link(o)
    pin(o, range(nu))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1, location=(0, 0, 1.47))  # top well below the waist ring
    hips = bpy.context.object; hips.scale = (waist * 1.32, waist * 1.05, 0.62); apply_all(hips); collider(hips)
    cloth(o, bending=1.2, frames=100, mass=0.25)
    return o, 100

def scarf(nx=40, ny=240):
    """A long strip dropped over a rounded support: two hanging ends with soft pleats."""
    o = grid('scarf', nx, ny, 0.9, 5.6)
    o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, 2.8, 3.2); apply_all(o)   # lying flat in XY
    co = np.array([tuple(v.co) for v in o.data.vertices])
    # A gentle diagonal crumple so the drop produces pleats rather than a flat sheet.
    co[:, 2] += 0.05 * np.sin(co[:, 0] * 9) + 0.04 * np.sin(co[:, 1] * 3.1)
    o.data.vertices.foreach_set('co', co.ravel())
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.42, depth=1.6, location=(0, 0, 2.6), rotation=(0, math.radians(90), 0))
    collider(bpy.context.object, friction=20)
    cloth(o, pin_group=None, bending=0.8, frames=110, self_collision=True)
    return o, 110

SCENES = {
    'pipe': [('few', lambda: pipe(4)), ('medium', lambda: pipe(6)), ('many', lambda: pipe(9))],
    'diaper': [('loose', lambda: diaper(0.6)), ('medium', lambda: diaper(0.4)), ('tight', lambda: diaper(0.22))],
    'tension': [('narrow', lambda: tension(1.0)), ('medium', lambda: tension(1.45)), ('wide', lambda: tension(1.9))],
    'zigzag': [('light', lambda: tube_compress('zigzag', 0, 0.3, waves=4, bending=0.3, frames=120)), ('medium', lambda: tube_compress('zigzag', 0, 0.4, waves=6, bending=0.2, frames=120)), ('heavy', lambda: tube_compress('zigzag', 0, 0.5, waves=8, bending=0.15, frames=120))],
    'spiral': [('light', lambda: tube_compress('spiral', 120, 0.18)), ('medium', lambda: tube_compress('spiral', 200, 0.25)), ('heavy', lambda: tube_compress('spiral', 250, 0.3))],
    'skirt': [('slim', lambda: skirt(1.6)), ('medium', lambda: skirt(2.2)), ('full', lambda: skirt(3.0))],
    'scarf': [('default', scarf)],
}

def build(kind, variant):
    clean_scene()
    for name, fn in SCENES[kind]:
        if name == variant:
            o, frames = fn(); run(frames); return freeze(o)
    raise KeyError(variant)
