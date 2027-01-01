"""Blender entry point for original DeØen cosmetics, material assets and imports."""
import argparse
import importlib
import json
from math import radians
from pathlib import Path
import sys

sys.dont_write_bytecode = True

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
sys.path.insert(0, str(HERE))

from geometry import activate, group
from materials import library, surface

PILOTS = {
    'snake-eyes': ('head', 'drop-head-snake-eyes', .305, .755),
    'zero-hour': ('torso', 'drop-torso-zero-hour', .300, .77),
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.context.scene.render.engine = 'CYCLES'
    bpy.context.scene.cycles.device = 'CPU'
    bpy.context.scene.render.threads_mode = 'FIXED'
    bpy.context.scene.render.threads = min(12, len(__import__('os').sched_getaffinity(0)) if hasattr(__import__('os'), 'sched_getaffinity') else (__import__('os').cpu_count() or 4))


def studio():
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new('Studio · ambient')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.17,.21,.28,1)
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = .32
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = .38
    scene.cycles.use_denoising = False
    scene.cycles.adaptive_threshold = .045
    def lamp(name,position,energy,color,size):
        data = bpy.data.lights.new(name,'AREA')
        data.energy, data.color, data.shape, data.size = energy,color,'DISK',size
        obj = bpy.data.objects.new(name,data)
        bpy.context.collection.objects.link(obj)
        obj.location = position
        obj.rotation_euler = (Vector((0,0,.29))-obj.location).to_track_quat('-Z','Y').to_euler()
    lamp('Warm softbox',(-.80,-.89,.94),35,(1,.83,.67),.63)
    lamp('Broad neutral fill',(.61,-.85,.50),14,(.82,.89,1),.79)
    lamp('Red edge',(-.58,.51,.56),17,(1,.42,.32),.42)
    lamp('Soft silver rim',(.34,.66,.87),32,(.84,.93,1),.62)
    lamp('Rear inspection panel',(0,.86,.39),13,(1,.81,.68),.59)
    camera = bpy.data.objects.new('Product camera',bpy.data.cameras.new('Product camera'))
    bpy.context.collection.objects.link(camera)
    camera.data.type = 'ORTHO'
    scene.camera = camera
    return scene


def frame(scene, view, target, scale):
    camera = scene.camera
    camera.location = Vector(target) + Vector(view).normalized()*2
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = scale


def renders(out, key, tier, center, scale, size, samples):
    scene = bpy.context.scene
    scene.cycles.samples = samples
    center = (0,0,center)
    views = [
        ('hero',(.48,-1,.12),center,scale,size),
        ('front',(0,-1,0),center,scale,size),
        ('left',(1,0,0),center,scale,size),
        ('rear',(0,1,0),center,scale,size),
    ]
    if tier == 'master':
        target = {'snake-eyes': (.025,-.120,.32), 'zero-hour': (.020,-.135,.306)}.get(key, center)
        views.append(('detail',(.32,-1,.088),target,scale*.70,max(size,1024)))
        if key == 'zero-hour':
            views.append(('rear-detail',(.46,1,.13),(0,.08,.29),.58,max(size,1024)))
    for name, angle, target, zoom, pixels in views:
        frame(scene,angle,target,zoom)
        scene.render.resolution_x = scene.render.resolution_y = pixels
        scene.render.resolution_percentage = 100
        scene.render.filepath = str(out/f'{tier}-{name}.png')
        bpy.ops.render.render(write_still=True)


def canonical_root(item_id, slot):
    standard = json.loads((REPO/'src/degen/standard.json').read_text())
    if slot not in standard['segments']:
        raise ValueError(f'Unknown cosmetic slot {slot!r}')
    root = group(item_id)
    wrappers = {}
    for name in standard['segments'][slot]:
        node = group(name,root)
        node['segment'] = name
        wrappers[name] = node
    return root, wrappers


def import_segments(path, wrappers, scale, rotation, pivot_map):
    """Import local GLB, FBX or OBJ source with author-declared mesh groups and anchors.

    The JSON map uses Blender XYZ in source units and specifies object name(s) for
    each segment. The source pivot is subtracted before rotation and scaling.
    """
    from mathutils import Euler, Matrix
    previous = set(bpy.data.objects)
    ext = path.suffix.lower()
    if ext == '.glb' or ext == '.gltf':
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif ext == '.fbx':
        bpy.ops.import_scene.fbx(filepath=str(path))
    elif ext == '.obj':
        bpy.ops.wm.obj_import(filepath=str(path))
    else:
        raise ValueError('Supported source formats are GLB, glTF, FBX, OBJ')
    imported = set(bpy.data.objects)-previous
    meshes = {obj.name:obj for obj in imported if obj.type in {'MESH','CURVE'}}
    source_map = json.loads(pivot_map.read_text())
    if source_map.keys() != wrappers.keys():
        raise ValueError('Source map must name exactly the canonical slot segments')
    orientation = Euler(tuple(radians(a) for a in rotation)).to_matrix().to_4x4()
    seen = set()
    for name, wrapper in wrappers.items():
        info = source_map[name]
        if not info['objects']:
            raise ValueError(f'No source meshes for {name}')
        normalization = Matrix.Scale(scale,4) @ orientation @ Matrix.Translation(-Vector(info['pivot']))
        for obj_name in info['objects']:
            obj = meshes[obj_name]
            if obj in seen:
                raise ValueError(f'Mesh assigned to more than one segment: {obj_name}')
            seen.add(obj)
            bpy.context.view_layer.update()
            source_matrix = obj.matrix_world.copy()
            if not obj.data.materials:
                obj.data.materials.append(surface('cast vinyl','Unassigned source material','9c938a'))
            obj['bake_source_maps'] = True
            obj.parent = wrapper
            obj.matrix_world = normalization @ source_matrix
    if seen != set(meshes.values()):
        missing = sorted(obj.name for obj in set(meshes.values())-seen)
        raise ValueError(f'Unassigned source objects: {missing}')
    for obj in imported-seen:
        bpy.data.objects.remove(obj,do_unlink=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('job', choices=['snake-eyes','zero-hour','materials','import','finish','render-master'])
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--master',type=Path)
    parser.add_argument('--views',choices=['all','hero','none'],default='all')
    parser.add_argument('--size',type=int,default=768)
    parser.add_argument('--samples',type=int,default=24)
    parser.add_argument('--atlas',type=int,default=384)
    parser.add_argument('--triangle-target',type=int)
    parser.add_argument('--ambient-occlusion',action='store_true')
    parser.add_argument('--source',type=Path)
    parser.add_argument('--slot')
    parser.add_argument('--item-id')
    parser.add_argument('--pivot-map',type=Path)
    parser.add_argument('--scale',type=float,default=1)
    parser.add_argument('--rotate',type=float,nargs=3,default=(0,0,0))
    parser.add_argument('--center',type=float,default=.30)
    parser.add_argument('--frame-scale',type=float,default=.77)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    out = args.out.resolve()
    out.mkdir(parents=True,exist_ok=True)
    if args.job == 'render-master':
        if not args.master:
            parser.error('--master required')
        bpy.ops.wm.open_mainfile(filepath=str(args.master.resolve()))
        root = next(obj for obj in bpy.data.objects if obj.get('pilot_key'))
        renders(out,root['pilot_key'],'master',root['studio_target'],root['studio_scale'],args.size,args.samples)
        return
    if args.job == 'finish':
        from bake import finish
        if not args.master:
            parser.error('--master required')
        bpy.ops.wm.open_mainfile(filepath=str(args.master.resolve()))
        finish(out,args)
        return
    reset()
    if args.job == 'materials':
        library()
        bpy.ops.wm.save_as_mainfile(filepath=str(out/'DeOen PBR Library.blend'))
        return
    if args.job == 'import':
        if not all((args.source,args.slot,args.item_id,args.pivot_map)) or args.scale<=0:
            parser.error('import requires --source, --slot, --item-id, --pivot-map and a positive --scale')
        key,slot,item_id,center,scale = args.item_id,args.slot,args.item_id,args.center,args.frame_scale
    else:
        key = args.job
        slot,item_id,center,scale = PILOTS[key]
    root, wrappers = canonical_root(item_id,slot)
    if args.job == 'import':
        import_segments(args.source,wrappers,args.scale,args.rotate,args.pivot_map)
    else:
        importlib.import_module('pilots.'+key.replace('-','_')).build(wrappers[slot])
    root['pilot_key'], root['studio_target'], root['studio_scale'] = key,center,scale
    scene = studio()
    frame(scene,(.48,-1,.12),(0,0,center),scale)
    activate(root)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/f'{item_id}.blend'))
    if args.views == 'all':
        renders(out,key,'master',center,scale,args.size,args.samples)
    elif args.views == 'hero':
        scene.cycles.samples = args.samples
        scene.render.resolution_x = scene.render.resolution_y = args.size
        scene.render.filepath = str(out/'master-hero.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
