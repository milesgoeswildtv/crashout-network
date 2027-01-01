"""Export fitted geometry with the verified Meshy material channels and source UV atlas."""
from collections import defaultdict
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "blender"))

import bpy
from bake import join, source_mesh, triangle_count
from geometry import activate, apply, mod


def finish(master, out, max_triangles):
    bpy.ops.wm.open_mainfile(filepath=str(master))
    root = next(ob for ob in bpy.data.objects if ob.get("pilot_key"))
    high = [ob for ob in root.children_recursive if ob.type == "MESH"]
    assert high, "Master contains no fitted geometry"
    current = bpy.context.evaluated_depsgraph_get()
    pairs = [(ob, source_mesh(ob, current)) for ob in high]
    weights = {low: max(1, triangle_count(low)) ** .78 for _, low in pairs}
    total = sum(weights.values())
    parents = defaultdict(list)
    for _, low in pairs:
        assert low.data.uv_layers, "Imported PBR map lost its source UVs"
        count = triangle_count(low)
        target = max(12, int(max_triangles * weights[low] / total))
        if count > target:
            apply(low, mod(low, "DECIMATE", "UV-preserving collapse", ratio=target / count, use_collapse_triangulate=True))
        apply(low, mod(low, "TRIANGULATE", "Runtime triangulation"))
        low.data.validate(clean_customdata=False)
        parents[low.parent].append(low)
    for parent, children in parents.items():
        join(children, parent.name + " · runtime")
    for ob in high:
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(out / (root.name + "-runtime.blend")))
    activate(root, *root.children_recursive)
    bpy.ops.export_scene.gltf(filepath=str(out / (root.name + "-raw.glb")), export_format="GLB",
                              use_selection=True, export_extras=True, export_animations=False, export_yup=True,
                              export_apply=True, export_tangents=False, export_keep_originals=False)


if __name__ == "__main__":
    master, out, triangles = sys.argv[sys.argv.index("--") + 1:]
    finish(Path(master), Path(out), int(triangles))
