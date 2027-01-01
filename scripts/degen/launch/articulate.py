"""Assign measured regions of existing production geometry to local motion pivots."""
from pathlib import Path
import sys
import json

import bpy
import bmesh
from mathutils import Matrix, Vector
from math import atan2, hypot

sys.dont_write_bytecode = True


def partition(mesh, kept, name):
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        bm.faces.index_update()
        bmesh.ops.delete(bm, geom=[face for face in bm.faces if face.index not in kept], context='FACES')
        data = mesh.copy()
        data.name = name
        bm.to_mesh(data)
        data.validate(clean_customdata=False)
        return data
    finally:
        bm.free()


def matches(point, region):
    if not all(normal.dot(point) >= offset for normal, offset in region["limits"]):
        return False
    disk = region.get("disk")
    if disk:
        x, z, rx, rz = disk
        if ((point.x - x) / rx) ** 2 + ((point.z - z) / rz) ** 2 > 1:
            return False
    polygon = region.get("polygon")
    if polygon:
        toggle = False
        for i, (ax, az) in enumerate(polygon):
            bx, bz = polygon[i - 1]
            if (az > point.z) != (bz > point.z) and point.x < (bx - ax) * (point.z - az) / (bz - az) + ax:
                toggle = not toggle
        if not toggle:
            return False
    return True


def fit_motion_clearances(pivots, clearances):
    for name, fit in clearances.items():
        pivot = pivots[name]
        scale = Vector(fit.get("scale", (1, 1, 1)))
        offset = Vector(fit.get("offset", (0, 0, 0)))
        assert len(scale) == len(offset) == 3
        assert all(.5 <= amount <= 1.1 for amount in scale) and offset.length <= .05
        transform = Matrix.Diagonal((*scale, 1))
        for child in pivot.children:
            if child.type == "MESH":
                local = pivot.matrix_world.inverted() @ child.matrix_world
                child.data.transform(local.inverted() @ transform @ local)
                child.data.update()
        pivot.location += offset
        bpy.context.view_layer.update()


def build(file, metadata, settings, clearances):
    bpy.ops.wm.open_mainfile(filepath=str(file))
    owner = next(ob for ob in bpy.data.objects if ob.get('segment') == metadata['segment'])
    originals = [ob for ob in owner.children if ob.type == 'MESH']
    assert originals, 'No existing geometry to partition'
    bpy.context.view_layer.update()
    pivot_nodes = {}
    counts = {region['node']: 0 for region in metadata['regions']}
    counts['fixed'] = 0
    regions = []
    roulette = metadata.get("roulette")
    if roulette:
        race = bpy.data.objects.new('zero_hour_ball_race', None)
        bpy.context.collection.objects.link(race)
        race.parent = owner
        x, _, z = roulette["centerBlender"]
        bx, _, bz = roulette["ballBlender"]
        race.location = (x, 0, z)
        race.rotation_euler.y = -atan2(bz - z, bx - x)
        pivot_nodes[race.name] = race
    for region in metadata['regions']:
        name = region['node']
        assert name not in pivot_nodes, 'Duplicated moving pivot'
        pivot = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(pivot)
        pivot.parent = owner
        pivot.location = region['pivotBlender']
        if roulette and name == 'zero_hour_ball':
            pivot.parent = race
            ball = roulette["ballBlender"]
            pivot.location = (hypot(ball[0] - x, ball[2] - z), ball[1], 0)
        pivot_nodes[name] = pivot
        regions.append((name, {**region, "limits": [(Vector(p[:3]), p[3]) for p in region['planes']]}))
    bpy.context.view_layer.update()
    for ob in originals:
        mesh = ob.data
        matrix = ob.matrix_world.copy()
        groups = {key: set() for key in counts}
        for face in mesh.polygons:
            point = matrix @ face.center
            name = next((name for name, region in regions if matches(point, region)), 'fixed')
            groups[name].add(face.index)
        for name, keep in groups.items():
            if not keep:
                continue
            counts[name] += len(keep)
            part = bpy.data.objects.new(name + ' · Meshy surface', partition(mesh, keep, name + ' · editable mesh'))
            bpy.context.collection.objects.link(part)
            part.parent = pivot_nodes.get(name, owner)
            part.matrix_world = matrix
            if name != 'fixed':
                part['motion_dynamic'] = True
    assert all(counts.values()), f'Measured partition is missing a chassis or a moving component: {counts}'
    for ob in originals:
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.context.view_layer.update()
    fit_motion_clearances(pivot_nodes, clearances)
    if roulette:
        owner['cosmeticMotion'] = 'zero-hour-roulette'
        calibration = dict(roulette["settings"])
        ball_offset = clearances.get("zero_hour_ball", {}).get("offset", (0, 0, 0))
        assert ball_offset[0] == ball_offset[2] == 0, "Ball clearance must follow the axial direction"
        for key in ("travelDepth", "outerDepth", "seatedDepth"):
            calibration[key] -= ball_offset[1]
        owner['rouletteJson'] = json.dumps(calibration, separators=(',', ':'))
    else:
        owner['cosmeticMotion'] = 'timeline'
        owner['timelineJson'] = json.dumps(settings, separators=(',', ':'))
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(file))
    return counts


if __name__ == '__main__':
    filename, config, name, fitfile = sys.argv[sys.argv.index('--') + 1:]
    contract = json.loads(Path(config).read_text())[name]
    settings = json.loads((Path(__file__).parent / 'mechanisms.json').read_text()).get(name)
    clearances = json.loads((Path(__file__).parent / 'motion-clearance.json').read_text()).get(name, {})
    counts = build(Path(filename), contract, settings, clearances)
    fit = json.loads(Path(fitfile).read_text())
    fit['motionConfigured'] = True
    fit['motionIsolation'] = counts
    fit['motionClearances'] = clearances
    Path(fitfile).write_text(json.dumps(fit, indent=2) + '\n')
