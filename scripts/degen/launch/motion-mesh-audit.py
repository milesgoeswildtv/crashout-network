"""Inspect whether a generated physical mechanism arrived as independently separable mesh islands."""
from collections import defaultdict
from pathlib import Path
from mathutils import Vector
import bpy
import json
import sys

root = Path(sys.argv[-1])
target_ids = ("drop-torso-zero-hour", "drop-torso-subhuman", "drop-head-dead-lens",
              "drop-torso-dead-inside", "drop-head-four-eyes", "drop-torso-engine-trouble", "drop-head-scrapjaw")
result = {}
for item in target_ids:
    folder = root / "runtime" / item
    path = folder / (item + "-raw.glb")
    if not path.is_file():
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    info = []
    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        mesh = ob.data
        parents = list(range(len(mesh.vertices)))

        def find(i):
            while parents[i] != i:
                parents[i] = parents[parents[i]]
                i = parents[i]
            return i

        # UV splits duplicate positions on an otherwise connected surface.
        same = {}
        for vertex in mesh.vertices:
            key = tuple(round(axis, 5) for axis in vertex.co)
            if key in same:
                parents[vertex.index] = find(same[key])
            else:
                same[key] = vertex.index
        for edge in mesh.edges:
            a, b = edge.vertices
            parents[find(b)] = find(a)
        pieces = defaultdict(list)
        for vertex in mesh.vertices:
            pieces[find(vertex.index)].append(ob.matrix_world @ vertex.co)
        important = sorted(pieces.values(), key=len, reverse=True)[:12]
        info.append({"node": ob.name, "vertices": len(mesh.vertices), "components": len(pieces),
                     "largestIslands": [
                         {"vertices": len(vertices), "center": list(sum(vertices, Vector()) / len(vertices)),
                          "min": [min(p[i] for p in vertices) for i in range(3)],
                          "max": [max(p[i] for p in vertices) for i in range(3)]} for vertices in important]})
    result[item] = info
destination = root / "evidence" / "mechanism-source-islands.json"
destination.parent.mkdir(exist_ok=True)
destination.write_text(json.dumps(result, indent=2) + "\n")
print("Audited", len(result), "mechanism source exports.")
