"""Triangle-level contact screening using real Three pose transforms and Blender's BVH."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

REPO = Path(__file__).resolve().parents[3]
AXES = Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
PILOTS = {'drop-head-snake-eyes':'snake-eyes','drop-torso-zero-hour':'zero-hour'}
NEARBY = {
    'head': {'torso','upper_arm.R','upper_arm.L','forearm.R','forearm.L','hand.R','hand.L','accessory'},
    'torso': {'head','hips','thigh.R','thigh.L','upper_arm.L','upper_arm.R','forearm.R','forearm.L',
              'hand.R','hand.L','accessory'},
}


def geometry(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    loaded = set(bpy.data.objects)-before
    pieces = defaultdict(lambda: ([],[]))
    for obj in loaded:
        if obj.type != 'MESH':
            continue
        segment = obj
        while segment and 'segment' not in segment:
            segment = segment.parent
        name = segment['segment'] if segment else 'accessory'
        verts, triangles = pieces[name]
        start = len(verts)
        verts.extend(obj.matrix_world @ vert.co for vert in obj.data.vertices)
        obj.data.calc_loop_triangles()
        triangles.extend(tuple(start+i for i in tri.vertices) for tri in obj.data.loop_triangles)
    for obj in loaded:
        bpy.data.objects.remove(obj,do_unlink=True)
    return pieces


def posed(parts, cache):
    result = []
    for part in parts:
        for node in part['nodes']:
            name = node['segment']
            basis = Matrix([node['matrix'][i:i+4] for i in range(0,16,4)]).transposed()
            basis = AXES @ basis @ AXES.inverted()
            vertices, tris = cache[part['id']][name]
            world = [basis @ vert for vert in vertices]
            result.append((part['id'],name,world,tris,basis))
    return result


def contacts(state):
    result = []
    scanned = set()
    for i,(item,segment,verts,tris,basis) in enumerate(state):
        if item not in PILOTS:
            continue
        outer = BVHTree.FromPolygons(verts,tris,all_triangles=True)
        inv = basis.inverted()
        for j,(target,region,points,polys,_) in enumerate(state):
            if i==j or region not in NEARBY[segment] or tuple(sorted((i,j))) in scanned:
                continue
            scanned.add(tuple(sorted((i,j))))
            hit = outer.overlap(BVHTree.FromPolygons(points,polys,all_triangles=True))
            if not hit:
                continue
            relative = [inv @ (sum((verts[v] for v in tris[k]),Vector())/3) for k in set(k for k,_ in hit)]
            extremes = [[round(fn(p[axis] for p in relative),4) for axis in range(3)] for fn in (min,max)]
            result.append({'pilot':item,'other':target,'segment':region,'trianglePairs':len(hit),
                           'pilotLocalBlenderBoundsMeters':extremes})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--evidence-folder',default='runtime-evidence')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    evidence = args.out/args.evidence_folder
    groups = json.loads((evidence/'pose-matrices.json').read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cache = {}
    for group in groups:
        for part in group['samples'][0]['attachments']:
            item = part['id']
            if item in cache:
                continue
            path = (args.out/PILOTS[item]/(item+'-raw.glb')) if item in PILOTS else REPO/'public'/part['path'].lstrip('/')
            cache[item] = geometry(path)
    rows = []
    for group in groups:
        for sample in group['samples']:
            rows.append({'outfit':group['name'],'pose':sample['pose'],'time':sample['time'],
                         'contacts':contacts(posed(sample['attachments'],cache))})
    summary = []
    for row in rows:
        for contact in row['contacts']:
            pair = (contact['pilot'],contact['other'],contact['segment'])
            if pair not in summary:
                summary.append(pair)
    (evidence/'triangle-clearance.json').write_text(json.dumps({
        'method':'Triangle BVH overlap on pre-Meshopt optimized meshes, posed with the real runtime matrices. '
        'Designed attachments also intersect. Samples do not prove full-cycle clearance or detect full containment.',
        'samples':len(rows),'distinctContactPairs':[list(pair) for pair in summary],'results':rows,
    },indent=2)+'\n')
    print(f'Screened {len(rows)} posed loadouts. Observed {len(summary)} distinct contact pairs.')


if __name__ == '__main__':
    main()
