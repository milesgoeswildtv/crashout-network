"""Prepare a textured source inside the existing Blender authoring, bake and export pipeline."""
import json
import math
from pathlib import Path
from statistics import median
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "blender"))

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
from geometry import activate, group
from production import REPO, canonical_root, frame, renders, reset, studio


def axes(point):
    return Vector((point[0], -point[2], point[1]))


def anchors(standard, profile):
    a = standard["attachment"]
    p = standard["profiles"][profile]
    hips = a["ankleY"] + p["shin"] + p["thigh"]
    joints = {"hips": (Vector((0, 0, hips)), 0), "torso": (Vector((0, 0, hips)), 0),
              "head": (Vector((0, 0, hips + a["neckY"])), 0)}
    for side, sign in (("L", 1), ("R", -1)):
        angle = sign * a["armAngle"]
        outward = Vector((math.sin(angle), 0, -math.cos(angle)))
        shoulder = Vector((p["shoulderX"] * sign, 0, hips + a["shoulderY"]))
        elbow = shoulder + outward * a["upperArm"]
        wrist = elbow + outward * a["forearm"]
        joints["upper_arm." + side] = shoulder, angle
        joints["forearm." + side] = elbow, angle
        joints["hand." + side] = wrist, angle
        joints["thigh." + side] = Vector((a["hipX"] * sign, 0, hips)), 0
        joints["shin." + side] = Vector((a["hipX"] * sign, 0, hips - p["thigh"])), 0
        joints["foot." + side] = Vector((a["hipX"] * sign, 0, a["ankleY"])), 0
    return joints


def bounds(objects):
    points = [ob.matrix_world @ Vector(p) for ob in objects for p in ob.bound_box]
    return [Vector(tuple(fn(p[i] for p in points) for i in range(3))) for fn in (min, max)]


def cut(mesh, planes, name):
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        for origin, normal in planes:
            bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces],
                                   dist=1e-6, plane_co=origin, plane_no=normal, clear_outer=True)
        if not bm.faces:
            return None
        data = bpy.data.meshes.new(name)
        for material in mesh.materials:
            data.materials.append(material)
        bm.to_mesh(data)
        return data
    finally:
        bm.free()


def automatic_planes(slot, name, joints, fit):
    if slot in ("head", "torso"):
        return []
    overlap = float(fit.get("seamOverlap", .008))
    assert 0 <= overlap <= .025, "Seam overlap must be 0–25 mm"
    if name == "hips":
        location = joints["hips"][0]
        return [(location - Vector((0, 0, float(fit.get("hipCutDepth", .10)) + overlap)), Vector((0, 0, -1)))]
    piece, side = name.split(".")
    sign = 1 if side == "L" else -1
    side_plane = (Vector((0, 0, 0)), Vector((-sign, 0, 0)))
    pivot, angle = joints[name]
    down = Vector((math.sin(angle), 0, -math.cos(angle)))
    if slot == "feet":
        return [side_plane]
    if slot == "arms":
        wrist = float(fit.get("wristOverlap", overlap))
        assert 0 <= wrist <= .060, "Wrist overlap must be 0–60 mm"
        next_bone = {"upper_arm": "forearm", "forearm": "hand"}.get(piece)
        planes = [side_plane]
        if piece != "upper_arm":
            planes.append((pivot - down * (wrist if piece == "hand" else overlap), -down))
        if next_bone:
            planes.append((joints[next_bone + "." + side][0] + down * overlap, down))
        return planes
    if piece == "thigh":
        return [side_plane, (pivot + down * (float(fit.get("hipCutDepth", .10)) - overlap), -down),
                (joints["shin." + side][0] + down * overlap, down)]
    return [side_plane, (pivot - down * overlap, -down)]


def normalize(objects, item, standard, joints, fit):
    allowed = {"rotate", "scale", "sourceAnchor", "targetAnchor", "targetHeight", "segments",
               "seamOverlap", "wristOverlap", "alignArms", "shoulderInset", "shoulderCollar",
               "shoulderCouplings", "hipCutDepth", "verifySourcePbr"}
    assert set(fit) <= allowed, "Unknown fit option"
    rotation = Euler([math.radians(float(a)) for a in fit.get("rotate", (0, 0, 0))]).to_matrix().to_4x4()
    for ob in objects:
        ob.matrix_world = rotation @ ob.matrix_world
    bpy.context.view_layer.update()
    lo, hi = bounds(objects)
    assert all(math.isfinite(n) for n in (*lo, *hi)) and hi.z - lo.z > 1e-5, "Degenerate source extent"
    attachment = standard["attachment"]
    slot = item["slot"]
    profile = standard["profiles"][item["profile"]]
    target_height = {"head": .63, "torso": attachment["neckY"], "arms": .72,
                     "legs": profile["thigh"] + profile["shin"] + .045, "feet": .26}[slot]
    scale = float(fit.get("scale", float(fit.get("targetHeight", target_height)) / (hi.z - lo.z)))
    assert math.isfinite(scale) and scale > 0, "Invalid source scale"
    origin = (lo + hi) * .5
    origin.z = hi.z if slot in ("legs", "arms") else lo.z
    if "sourceAnchor" in fit:
        origin = rotation @ Vector(fit["sourceAnchor"])
    target_z = {"head": joints["head"][0].z, "torso": joints["torso"][0].z,
                "arms": joints["upper_arm.L"][0].z + .04, "legs": joints["hips"][0].z + .055, "feet": 0}[slot]
    target = Vector(fit.get("targetAnchor", (0, 0, target_z)))
    matrix = Matrix.Translation(target) @ Matrix.Scale(scale, 4) @ Matrix.Translation(-origin)
    return matrix, scale


def align_arm_pairs(meshes, joints, standard, rotation_limit=.40):
    """Fit the generated arms' measured shoulder-to-wrist axes to the two canonical chains."""
    result = {}
    arm_length = standard["attachment"]["upperArm"] + standard["attachment"]["forearm"]
    for side, sign in (("L", 1), ("R", -1)):
        axis = Vector((-sign, 0, 0))
        pieces = {name: cut(mesh, [(Vector(), axis)], side + " · " + name) for name, mesh in meshes.items()}
        pieces = {name: mesh for name, mesh in pieces.items() if mesh is not None}
        points = [v.co for mesh in pieces.values() for v in mesh.vertices]
        assert points, "Could not identify independent source arm " + side
        top = max(point.z for point in points)
        shoulder_z = top - .04
        wrist_z = shoulder_z - arm_length * math.cos(standard["attachment"]["armAngle"])

        def center_x(z):
            section = [point.x for point in points if abs(point.z - z) < .040]
            assert section, f"Cannot measure the shoulder/wrist landmarks for {side}"
            return median(section)

        shoulder_x, wrist_x = center_x(shoulder_z), center_x(wrist_z)
        pivot, angle = joints["upper_arm." + side]
        measured = math.atan2(wrist_x - shoulder_x, shoulder_z - wrist_z)
        correction = max(-rotation_limit, min(rotation_limit, measured - angle))
        source = Vector((shoulder_x, 0, shoulder_z))
        transform = Matrix.Translation(pivot) @ Matrix.Rotation(correction, 4, "Y") @ Matrix.Translation(-source)
        for mesh in pieces.values():
            mesh.transform(transform)
        result[side] = pieces
    return result


def extend_shoulder_collar(mesh, shoulder, extension):
    """Blend an outward correction into the armhole while holding the torso center and hems."""
    assert len(extension) == 2 and all(0 <= amount <= .04 for amount in extension)
    for vertex in mesh.vertices:
        x, _, z = vertex.co
        amount = extension[0 if x >= 0 else 1]
        blend = max(0, 1 - abs(z - shoulder.z) / .13)
        edge = min(1, max(0, (abs(x) - .19) / .09))
        vertex.co.x += math.copysign(amount * blend * blend * (3 - 2 * blend) * edge, x)
    mesh.update()


def shoulder_couplings(wrapper, joints, fit):
    """Model the concealed sleeve coupling around each existing shoulder pivot."""
    inset = float(fit["baseInset"])
    drop = float(fit["baseDrop"])
    assert .09 < inset <= .17
    assert 0 <= drop <= .08
    bronze = bpy.data.materials.new("Recessed shoulder coupling · antiqued bronze")
    bronze.diffuse_color = (*fit["bronze"], 1)
    bronze.metallic, bronze.roughness = .72, .49
    gasket = bpy.data.materials.new("Recessed shoulder coupling · dark gasket")
    gasket.diffuse_color = (.044, .033, .027, 1)
    gasket.metallic, gasket.roughness = .12, .66
    stations = [
        (-inset, .002), (-inset, .039), (-.090, .042), (-.081, .034),
        (-.074, .034), (-.068, .040), (-.059, .040), (-.054, .031),
        (-.038, .031), (-.031, .039), (-.020, .040), (-.015, .035),
        (.002, .035), (.012, .031), (.023, .023), (.029, .002),
    ]
    sectors = 32
    for side, sign in (("L", 1), ("R", -1)):
        center = joints["upper_arm." + side][0] - joints["torso"][0]
        angles = [math.tau * k / sectors for k in range(sectors)]
        vertices = []
        for axis, radius in stations:
            blend = min(1, max(0, (-axis - .024) / .062))
            z = center.z - drop * blend * blend * (3 - 2 * blend)
            vertices.extend((center.x + sign * axis, radius * math.cos(angle), z + radius * math.sin(angle))
                            for angle in angles)
        faces = []
        for i in range(len(stations) - 1):
            for j in range(sectors):
                k = (j + 1) % sectors
                face = (i * sectors + j, i * sectors + k, (i + 1) * sectors + k, (i + 1) * sectors + j)
                faces.append(face if sign == 1 else face[::-1])
        first, last = tuple(range(sectors)), tuple(range(len(vertices) - sectors, len(vertices)))
        faces.extend((first[::-1], last) if sign == 1 else (first, last[::-1]))
        mesh = bpy.data.meshes.new("Shoulder coupling " + side)
        mesh.from_pydata(vertices, [], faces)
        mesh.materials.append(bronze)
        mesh.materials.append(gasket)
        uv = mesh.uv_layers.new(name="Coupling UV")
        for poly in mesh.polygons:
            if poly.index < (len(stations) - 1) * sectors:
                ring, sector = divmod(poly.index, sectors)
                poly.material_index = int(ring in {2, 3, 4, 7, 8, 10, 11})
                poly.use_smooth = True
                for loop in poly.loop_indices:
                    row, column = divmod(mesh.loops[loop].vertex_index, sectors)
                    u = sectors if sector == sectors - 1 and column == 0 else column
                    uv.data[loop].uv = (u / sectors, row / (len(stations) - 1))
        mesh.update()
        part = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.collection.objects.link(part)
        part.parent = wrapper
        part["factory_neutral_transform"] = [val for row in Matrix.Identity(4) for val in row]


def build(spec, source, out, size, samples):
    reset()
    item, fit = spec["item"], spec["fit"]
    bpy.ops.import_scene.gltf(filepath=str(source), import_pack_images=True)
    imported = list(bpy.context.scene.objects)
    meshes = {ob.name: ob for ob in imported if ob.type == "MESH"}
    assert meshes, "GLB contains no meshes"
    if fit.get("verifySourcePbr", True):
        for ob in meshes.values():
            assert ob.data.uv_layers and ob.data.materials and all(
                m and m.use_nodes and m.node_tree.nodes.get("Principled BSDF") for m in ob.data.materials
            ), "Source mesh must have UVs and PBR materials"
    standard = json.loads((REPO / "src/degen/standard.json").read_text())
    joints = anchors(standard, item["profile"])
    # Flatten source transforms before normalization, preserving imported hierarchy transforms.
    bpy.context.view_layer.update()
    matrices = {ob: ob.matrix_world.copy() for ob in meshes.values()}
    for ob, matrix in matrices.items():
        ob.parent = None
        ob.matrix_world = matrix
    matrix, scale = normalize(list(meshes.values()), item, standard, joints, fit)
    root, wrappers = canonical_root(item["id"], item["slot"])
    explicit = fit.get("segments")
    if explicit:
        assert set(explicit) == set(wrappers), "Explicit assignment must cover all canonical segments"
        assigned = [name for names in explicit.values() for name in names]
        assert len(set(assigned)) == len(assigned) and set(assigned) == set(meshes), "Assign every source mesh exactly once"
    world_meshes = {}
    for name, ob in meshes.items():
        data = ob.data.copy()
        transform = matrix @ ob.matrix_world
        assert transform.determinant() > 0, "Apply mirrored source transforms before import"
        data.transform(transform)
        world_meshes[name] = data
    arm_pairs = align_arm_pairs(world_meshes, joints, standard) if item["slot"] == "arms" and not explicit and fit.get("alignArms") else {}
    counts = {}
    created = {}
    root_height = joints["hips"][0].z
    for name, wrapper in wrappers.items():
        pivot, angle = joints[name]
        inverse = Matrix.Rotation(angle, 4, "Y") @ Matrix.Translation(-pivot)
        # Blender maps runtime +Z to -Y; an outward arm points along signed X and down Z.
        stage_transform = Matrix.Translation(pivot - Vector((0, 0, root_height))) @ Matrix.Rotation(-angle, 4, "Y")
        counts[name] = 0
        available = arm_pairs.get(name[-1], world_meshes)
        members = explicit[name] if explicit else available
        planes = [] if explicit else automatic_planes(item["slot"], name, joints, fit)
        if arm_pairs:
            # Each independently aligned arm has already been partitioned by side.
            planes = planes[1:]
        for mesh_name in members:
            data = cut(available[mesh_name], planes, name + " · " + mesh_name)
            if data is None:
                continue
            data.transform(inverse)
            if item["slot"] == "torso" and fit.get("shoulderCollar"):
                extend_shoulder_collar(data, joints["upper_arm.L"][0] - pivot, fit["shoulderCollar"])
            if arm_pairs and name.startswith("upper_arm.") and fit.get("shoulderInset"):
                side = name[-1]
                inset = float(fit["shoulderInset"].get(side, 0))
                assert 0 <= inset <= .110, "Shoulder inset must be 0–110 mm"
                sign = 1 if side == "L" else -1
                for vertex in data.vertices:
                    phase = min(1, max(0, (vertex.co.z + .235) / .16))
                    vertex.co.x -= sign * inset * phase * phase * (3 - 2 * phase)
                data.update()
            ob = bpy.data.objects.new(data.name, data)
            bpy.context.collection.objects.link(ob)
            ob.parent = wrapper
            ob["bake_source_maps"] = True
            ob["factory_neutral_transform"] = [val for row in stage_transform for val in row]
            counts[name] += len(data.polygons)
            created[mesh_name] = ob
        assert counts[name] > 0, "No geometry fitted to " + name + ". Supply an explicit segment map or fit anchors."

    if item["slot"] == "torso" and fit.get("shoulderCouplings"):
        shoulder_couplings(wrappers["torso"], joints, fit["shoulderCouplings"])

    motion = spec.get("motion")
    motion_ready = not motion
    if motion and motion.get("nodes"):
        assert explicit, "Animated components require explicit geometry ownership"
        behavior, segment = motion["behavior"], motion["segment"]
        wrapper = wrappers[segment]
        local = {segment: wrapper}
        moved = set()
        assert behavior in ("zero-hour-roulette", "rigid-spin", "timeline"), "Unknown cosmetic-local behavior"
        for node in motion["nodes"]:
            node_name = node["name"]
            assert node_name not in local, "Duplicate animated pivot"
            target = group(node_name, local[node["parent"]], axes(node["pivot"]))
            local[node_name] = target
            bpy.context.view_layer.update()
            for name in node["objects"]:
                assert name in explicit[segment] and name not in moved, "Motion geometry must belong to its declared segment"
                ob = created[name]
                original_matrix = ob.matrix_world.copy()
                ob.parent = target
                ob.matrix_world = original_matrix
                ob['motion_dynamic'] = True
                moved.add(name)
        wrapper["cosmeticMotion"] = behavior
        if behavior == "timeline":
            settings = motion["settings"]
            assert all(track["node"] in local and track["node"] != segment for track in settings["tracks"])
            # Blender's nested ID properties cannot carry arrays of heterogeneous objects.
            wrapper["timelineJson"] = json.dumps(settings, separators=(",", ":"))
        if behavior == "rigid-spin":
            spin = motion["settings"]
            wrapper["spinNode"] = spin["node"]
            wrapper["spinAxis"] = spin["axis"]
            wrapper["spinRate"] = float(spin["radiansPerSecond"])
        motion_ready = True
    for ob in imported:
        bpy.data.objects.remove(ob, do_unlink=True)
    root.name = item["id"]
    for name, wrapper in wrappers.items():
        wrapper.name = name
    if motion_ready and motion:
        for node in motion["nodes"]:
            local[node["name"]].name = node["name"]
    for data in world_meshes.values():
        bpy.data.meshes.remove(data)
    for pair in arm_pairs.values():
        for data in pair.values():
            bpy.data.meshes.remove(data)
    bpy.context.view_layer.update()

    # Save the canonical master with identity wrappers. Pose geometry for studio renders only.
    original_matrices = {ob: ob.matrix_world.copy() for ob in root.children_recursive if ob.type == "MESH"}
    for ob, original in original_matrices.items():
        values = ob["factory_neutral_transform"]
        neutral = Matrix([values[i:i + 4] for i in range(0, 16, 4)])
        ob.matrix_world = neutral @ original
    bpy.context.view_layer.update()
    lo, hi = bounds(list(original_matrices))
    center = float((lo.z + hi.z) * .5)
    zoom = float(max(hi - lo) * 1.25)
    for ob, original in original_matrices.items():
        ob.matrix_world = original
    root["pilot_key"], root["studio_target"], root["studio_scale"] = item["id"], center, zoom
    scene = studio()
    frame(scene, (.48, -1, .12), (0, 0, center), zoom)
    bpy.ops.file.pack_all()
    activate(root)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(out / (item["id"] + ".blend")))
    for ob, original in original_matrices.items():
        values = ob["factory_neutral_transform"]
        neutral = Matrix([values[i:i + 4] for i in range(0, 16, 4)])
        ob.matrix_world = neutral @ original
    if size > 0:
        renders(out, item["id"], "master", center, zoom, size, samples)
    (out / "fit.json").write_text(json.dumps({"scale": scale, "segmentPolygons": counts, "explicit": bool(explicit),
                                             "motionConfigured": motion_ready, "armLandmarksAligned": bool(arm_pairs), "sockets": item["sockets"]}, indent=2))


if __name__ == "__main__":
    path, source, out, size, samples = sys.argv[sys.argv.index("--") + 1:]
    build(json.loads(Path(path).read_text()), Path(source), Path(out), int(size), int(samples))
