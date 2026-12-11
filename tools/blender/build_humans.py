"""Usage: python3 build_humans.py -- BUNDLE.blend OUT_DIR [PREVIEW_DIR]
Builds head/bust/hair/hand .flm files from Blender Studio's Human Base Meshes bundle (CC0)."""
import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import humans, flm
from meshlib import subdivide, shade_smooth
argv = sys.argv[sys.argv.index('--') + 1:]
bundle, out = argv[:2]; preview = argv[2] if len(argv) > 2 else None
def fresh(): bpy.ops.wm.open_mainfile(filepath=bundle)
def outward(o):
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free(); o.data.update()
def finish(name, objs, smooth_parts):
    for o in objs: outward(o)
    for o in smooth_parts: subdivide(o, 1)
    for o in objs: shade_smooth(o)
    print('BUILT', name, flm.write(os.path.join(out, f'{name}.flm'), objs))
    if preview:
        from preview import setup_render
        for o in objs: o.hide_render = False
        setup_render(os.path.join(preview, f'{name}.png'), objs, res=360, views=((0, -1, 0.05), (0.75, -0.65, 0.12), (0.3, 1, 0.1)))
for name in (argv[3].split(',') if len(argv) > 3 else ['head', 'bust', 'hair', 'hand']):
    fresh()
    if name == 'head': parts = humans.anime_head(); finish('head', parts, parts)
    elif name == 'bust': parts = humans.anime_bust(); finish('bust', parts, parts)
    elif name == 'hand':
        parts = humans.relaxed_hand(); subdivide(parts[0], 1); finish('hand', parts, parts)
    elif name == 'hair':
        head = humans.anime_head(); hair = humans.anime_hair(head[0]); finish('hair', head + hair, head)
