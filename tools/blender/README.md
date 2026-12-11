# Rebuilding FoldLight's reference models

The built-in references in `public/models/*.flm` are produced by these scripts with Blender's
Python module (`pip install bpy` — Blender 5.x, Python 3.13). Nothing here runs in the app.

| Script | Produces |
| --- | --- |
| `fabrics.py` + `build_fabric.py` | Cloth simulations: pipe, zigzag, spiral, diaper, tension, skirt, scarf (3 variants each, scarf 1) |
| `humans.py` + `anime_head.py` + `build_humans.py` | Anime head, head & shoulders bust, head with hair, relaxed hand |
| `flm.py` | The compact `.flm` mesh format (16-bit quantized positions + indices), read by `src/geometry.ts` |

```sh
# One fabric variant (about 1–5 minutes each on a laptop CPU)
python3 build_fabric.py -- diaper medium ../../public/models

# Figures: download "Human Base Meshes" from blender.org → Download → Demo Files → Asset Bundles
python3 build_humans.py -- /path/to/human_base_meshes_bundle.blend ../../public/models
```

Fabric variants share the same simulation with one changed input (pleat count, compression, twist,
distance between supports, …). The app derives **Fold depth** by blending each simulation with a
smoothed copy of itself, and **Thickness** by offsetting a back shell, so those two controls stay live.
The anime head is a deformation of the CC0 stylized head: nose, lips and lids are flattened toward a
smoothed copy of the face, the jaw narrows toward the chin, the lower face shortens and the eyes widen.
