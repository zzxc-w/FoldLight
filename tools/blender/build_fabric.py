"""Usage: python3 build_fabric.py -- KIND VARIANT OUT_DIR [PREVIEW.png]"""
import bpy, sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fabrics, flm
argv = sys.argv[sys.argv.index('--') + 1:]
kind, variant, out = argv[:3]
t = time.time(); o = fabrics.build(kind, variant)
n = flm.write(os.path.join(out, f'{kind}-{variant}.flm'), [o])
print('BUILT', kind, variant, n, round(time.time() - t, 1), 's')
if len(argv) > 3:
    from preview import setup_render
    for p in o.data.polygons: p.use_smooth = True
    m = o.modifiers.new('sol', 'SOLIDIFY'); m.thickness = 0.02
    setup_render(argv[3], [o], res=320, views=((0, -1, 0.15), (0.75, -0.65, 0.25)))
