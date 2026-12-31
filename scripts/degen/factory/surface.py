"""Sample optimized triangle contacts at actual DeØen runtime poses and appliance positions."""
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "blender"))

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from clearance import AXES, geometry, posed


def transform(values):
    matrix = Matrix([values[i:i + 4] for i in range(0, 16, 4)]).transposed()
    return AXES @ matrix @ AXES.inverted()


def mesh_bounds(points):
    return tuple(tuple(fn(p[i] for p in points) for i in range(3)) for fn in (min, max))


def hits(candidate, state):
    data = [(id, segment, pts, faces, basis, mesh_bounds(pts)) for id, segment, pts, faces, basis in state if pts and faces]
    found, trees = [], {}
    for a, (id, segment, pts, faces, basis, (lo, hi)) in enumerate(data):
        if id != candidate:
            continue
        for b, (other, region, their_pts, their_faces, _, (their_lo, their_hi)) in enumerate(data):
            if a == b or (other == candidate and b < a):
                continue
            if any(hi[axis] < their_lo[axis] or lo[axis] > their_hi[axis] for axis in range(3)):
                continue
            if a not in trees:
                trees[a] = BVHTree.FromPolygons(pts, faces, all_triangles=True)
            if b not in trees:
                trees[b] = BVHTree.FromPolygons(their_pts, their_faces, all_triangles=True)
            overlaps = trees[a].overlap(trees[b])
            if overlaps:
                inverse = basis.inverted()
                centers = [inverse @ (sum((pts[v] for v in faces[k]), Vector()) / 3)
                           for k in set(k for k, _ in overlaps)]
                found.append({"segment": segment, "other": other, "region": region,
                              "trianglePairs": len(overlaps), "localContactBounds": mesh_bounds(centers)})
    return found


def motion_contacts(raw, frames):
    if not frames:
        return []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(raw))
    name_set = set(frames[0])
    nodes = {ob.name: ob for ob in bpy.data.objects if ob.name in name_set}
    assert set(nodes) == name_set, "Motion pivots differ between raw and packed GLB"
    def segment(obj):
        while obj and "segment" not in obj:
            obj = obj.parent
        return obj

    owners = {segment(node) for node in nodes.values()}
    assert len(owners) == 1 and None not in owners, "Animation must remain within its owning segment"
    owner = owners.pop()
    regions = {name: ([], []) for name in [*nodes, "fixed"]}
    for ob in bpy.data.objects:
        if ob.type != "MESH" or segment(ob) != owner:
            continue
        parent = ob.parent
        while parent and parent.name not in nodes:
            parent = parent.parent
        name = parent.name if parent else "fixed"
        # Evaluate node-local moving geometry and keep the fixed casing in segment space.
        matrix = nodes[name].matrix_world.inverted() @ ob.matrix_world if parent else ob.matrix_world
        pts, faces = regions[name]
        base = len(pts)
        pts.extend(matrix @ vert.co for vert in ob.data.vertices)
        ob.data.calc_loop_triangles()
        faces.extend(tuple(base + v for v in tri.vertices) for tri in ob.data.loop_triangles)
    fixed_pts, fixed_faces = regions.pop("fixed")
    assert fixed_faces, "An animated assembly needs a fixed chassis"
    fixed = BVHTree.FromPolygons(fixed_pts, fixed_faces, all_triangles=True)
    summaries = []
    for count, sample in enumerate(frames):
        moving = {}
        for name, matrix in sample.items():
            pts, faces = regions[name]
            if faces:
                basis = transform(matrix)
                moving[name] = BVHTree.FromPolygons([basis @ p for p in pts], faces, all_triangles=True)
        assert moving, "Referenced moving pivots contain no mesh"
        entries = [("fixed", fixed), *moving.items()]
        for index, (name, tree) in enumerate(entries):
            for other, target in entries[index + 1:]:
                overlap = tree.overlap(target)
                if overlap:
                    summaries.append({"frame": count, "piece": name, "other": other, "trianglePairs": len(overlap)})
    return summaries


def main(candidate, raw, samples_file, out):
    raw = Path(raw)
    inputs = json.loads(Path(samples_file).read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cache = {candidate: geometry(raw)}
    for sample in inputs["surfaceSamples"]:
        for part in sample["attachments"]:
            if part["id"] not in cache:
                cache[part["id"]] = geometry(Path(inputs["sources"][part["id"]]))
    result = [
        {"context": sample["context"], "contacts": hits(candidate, posed(sample["attachments"], cache))}
        for sample in inputs["surfaceSamples"]
    ]
    frames = inputs["motionFrames"]
    report = {
        "method": "Pre-compression optimized triangle BVH, posed by exported runtime transforms. "
                  "Contact can be intentional at seams. Sampling does not detect full containment.",
        "poseSamples": len(result), "poses": result, "motionSamples": len(frames),
        "motionContacts": motion_contacts(raw, frames),
    }
    Path(out).write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1:])
