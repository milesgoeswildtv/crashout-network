"""Check the exported ball path and rotor against the fixed Zero Hour geometry."""
from argparse import ArgumentParser
import json
from math import cos, sin, tau
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

BALL_RADIUS = .0118
CENTER = Vector((0,0,.297))
AXIS = Vector((0,-1,0))


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    groups = {name:([],[]) for name in ('fixed','rotor','ball')}
    for obj in bpy.data.objects:
        if obj.type != 'MESH':
            continue
        ancestors = []
        node = obj
        while node:
            ancestors.append(node.name)
            node = node.parent
        key = 'ball' if 'zero_hour_ball' in ancestors else 'rotor' if 'zero_hour_rotor' in ancestors else 'fixed'
        vertices, triangles = groups[key]
        base = len(vertices)
        vertices.extend(obj.matrix_world @ point.co for point in obj.data.vertices)
        obj.data.calc_loop_triangles()
        triangles.extend(tuple(base+i for i in tri.vertices) for tri in obj.data.loop_triangles)
    return groups,bpy.data.objects['zero_hour_ball'].matrix_world.translation.copy()


def main():
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    source=args.output/'zero-hour/drop-torso-zero-hour-raw.glb'
    tech=args.output/'technical'
    paths=json.loads((tech/'mechanical-path-samples.json').read_text())
    geometry,ball_pivot=load(source)
    ball_vertices=geometry['ball'][0]
    asset_center=Vector([(max(p[i] for p in ball_vertices)+min(p[i] for p in ball_vertices))/2 for i in range(3)])
    local_mesh_offset=(asset_center-ball_pivot).length
    max_shell=max((vertex-ball_pivot).length for vertex in ball_vertices)
    assert local_mesh_offset < .0004, f'Ball geometry is {local_mesh_offset:.4f} m off the moving pivot'
    assert abs(max_shell-BALL_RADIUS) < .0004, f'Unexpected ball radius {max_shell:.4f} m'
    bvhs={name:BVHTree.FromPolygons(pts,faces,all_triangles=True)
          for name,(pts,faces) in geometry.items()}
    # Check the actual exported optimized meshes before lossless mesh compression
    # and sub-millimeter accessor quantization in pack.mjs.
    hits=[]
    sample_count=0
    min_dist={'fixed':1,'rotor':1}
    worst={}
    stop_margins=[]
    for index,spin in enumerate(paths):
        for n,frame in enumerate(spin['frames']):
            sample_count+=1
            a=frame['race']
            r=frame['radius']
            point=CENTER+Vector((r*cos(a),-frame['depth'],r*sin(a)))
            inverse=Matrix.Rotation(-frame['rotor'],3,AXIS)
            rotor_point=CENTER+inverse@(point-CENTER)
            for body,q in [('fixed',point),('rotor',rotor_point)]:
                pos,normal,face,distance=bvhs[body].find_nearest(q)
                clearance=distance-BALL_RADIUS
                if clearance < min_dist[body]:
                    min_dist[body]=clearance
                    worst[body]={'spin':index,'sample':n,'state':frame,'nearestPoint':list(pos)}
                if clearance < -.0004:
                    hits.append({'spin':index,'sample':n,'body':body,'clearanceMeters':clearance})
                if n==len(spin['frames'])-1 and body=='rotor':
                    stop_margins.append(clearance)
    rotor_points,rotor_faces=geometry['rotor']
    rotor_contacts=[]
    sample_contacts=[]
    for n in range(120):
        a=n*tau/120
        move=Matrix.Rotation(a,3,AXIS)
        rotated=[CENTER+move@(p-CENTER) for p in rotor_points]
        rotor_bvh=BVHTree.FromPolygons(rotated,rotor_faces,all_triangles=True)
        overlap=bvhs['fixed'].overlap(rotor_bvh)
        if overlap:
            if n == 0:
                for _, index in overlap:
                    tri=rotor_faces[index]
                    sample_contacts.append(list(sum((rotated[k] for k in tri),Vector())/3))
            rotor_contacts.append({'angleRadians':a,'pairs':len(overlap)})
    result={
        'method':'Optimized GLB triangle BVH before Meshopt quantization, sphere radius and exact numeric track samples.',
        'ballMeshPivotOffsetMeters':local_mesh_offset,'measuredBallRadiusMeters':max_shell,
        'ballSamples':sample_count,'ballOverlaps':hits,'minimumBallClearanceMeters':min_dist,
        'nearestStates':worst,'settledNearestRotorClearanceMeters':stop_margins,
        'rotorAngles':120,'rotorFixedOverlaps':rotor_contacts,'sampleContactCentroids':sample_contacts,
        'toleranceMeters':.0004,
    }
    (tech/'mechanical-clearance.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k in {'ballSamples','minimumBallClearanceMeters','rotorAngles'}}))
    print(f'{len(hits)} ball penetrations beyond tolerance; {len(rotor_contacts)} rotor/fixed contacts.')


if __name__=='__main__':
    main()
