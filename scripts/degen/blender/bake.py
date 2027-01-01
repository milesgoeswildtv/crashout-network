"""Non-destructive retopology pass, UV atlas, Cycles bakes and GLB export."""
from array import array
from collections import defaultdict
from math import radians
from pathlib import Path

import bpy

from geometry import activate, mod, apply
from production import renders
from materials import linear


ACCENTS = {
    'emerald': ('Zero pocket · emerald enamel','08764b',.39,.08),
    'ivory': ('Captive ball · aged ivory','dfc493',.29,0),
}


def source_mesh(obj, depsgraph):
    data = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph),depsgraph=depsgraph)
    result = bpy.data.objects.new('Runtime · '+obj.name,data)
    bpy.context.collection.objects.link(result)
    result.parent = obj.parent
    result.matrix_world = obj.matrix_world.copy()
    return result


def join(objects, name):
    activate(*objects)
    if len(objects)>1:
        bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    return obj


def triangle_count(obj):
    return sum(len(poly.vertices)-2 for poly in obj.data.polygons)


def map_image(name, size, color, space):
    image = bpy.data.images.new(name,size,size,alpha=False)
    image.generated_color = (*color,1)
    image.colorspace_settings.name = space
    return image


def pbr_source(tree, name, input_name):
    socket = tree.nodes.get('Principled BSDF').inputs[input_name]
    proxy = tree.nodes.get(name)
    if proxy:
        return proxy.outputs[0]
    return socket.links[0].from_socket if socket.is_linked else None


def connect(tree, source, output, fallback):
    if source:
        tree.links.new(source, output)
    else:
        output.default_value = fallback


def bake_map(objects, materials, image, map_type, transfers, padding):
    temporary = []
    for material in materials:
        tree = material.node_tree
        nodes = tree.nodes
        target = nodes.new('ShaderNodeTexImage')
        target.image = image
        nodes.active = target
        output = nodes.get('Material Output')
        original = output.inputs['Surface'].links[0].from_socket
        emission = None
        combine = None
        if map_type != 'NORMAL':
            emission = nodes.new('ShaderNodeEmission')
            if map_type == 'base-color':
                bsdf = nodes.get('Principled BSDF')
                connect(tree,pbr_source(tree,'Bake color','Base Color'),emission.inputs['Color'],
                        bsdf.inputs['Base Color'].default_value)
            else:
                bsdf = nodes.get('Principled BSDF')
                combine = nodes.new('ShaderNodeCombineColor')
                combine.inputs[0].default_value = 1
                connect(tree,pbr_source(tree,'Bake roughness','Roughness'),combine.inputs[1],
                        bsdf.inputs['Roughness'].default_value)
                connect(tree,pbr_source(tree,'Bake metallic','Metallic'),combine.inputs[2],
                        bsdf.inputs['Metallic'].default_value)
                tree.links.new(combine.outputs[0],emission.inputs['Color'])
            tree.links.new(emission.outputs[0],output.inputs['Surface'])
        temporary.append((tree,target,output,original,emission,combine))
    bake_type = 'NORMAL' if map_type == 'NORMAL' else 'EMIT'
    try:
        activate(*objects)
        bpy.ops.object.bake(type=bake_type, margin=padding, margin_type='EXTEND', use_clear=True)
        for high, low in transfers:
            if map_type != 'NORMAL' and not high.get('bake_source_maps'):
                continue
            high.hide_set(False)
            high.hide_render = False
            try:
                activate(high, low)
                bpy.ops.object.bake(type=bake_type, margin=padding, margin_type='EXTEND',
                                    use_clear=False, use_selected_to_active=True,
                                    cage_extrusion=.0015, max_ray_distance=.008)
            finally:
                high.hide_set(True)
                high.hide_render = True
    finally:
        for tree,target,output,original,emission,combine in temporary:
            tree.links.new(original,output.inputs['Surface'])
            for node in (target,emission,combine):
                if node:
                    tree.nodes.remove(node)


def bake_occlusion(lows, materials, orm, padding):
    # Moving components shouldn't leave static contact shadows on the chassis.
    dynamic = [ob for ob in lows if ob.get('runtime_accent') == 'ivory' or ob.get('motion_dynamic')]
    targets = [ob for ob in lows if ob not in dynamic]
    for ob in dynamic:
        ob.hide_render = True
    width,height=orm.size
    ao=map_image('ambient-occlusion',width,(1,1,1),'Non-Color')
    nodes_to_remove=[]
    scene=bpy.context.scene
    previous=scene.cycles.samples
    scene.cycles.samples=12
    for material in materials:
        nodes=material.node_tree.nodes
        target=nodes.new('ShaderNodeTexImage')
        target.image=ao
        nodes.active=target
        nodes_to_remove.append((nodes,target))
    try:
        activate(*targets)
        bpy.ops.object.bake(type='AO',margin=padding,margin_type='EXTEND',use_clear=True)
        size=width*height*4
        destination=array('f',[0])*size
        source=array('f',[0])*size
        orm.pixels.foreach_get(destination)
        ao.pixels.foreach_get(source)
        destination[::4]=source[::4]
        orm.pixels.foreach_set(destination)
        orm.update()
    finally:
        scene.cycles.samples=previous
        for ob in dynamic:
            ob.hide_render = False
        for nodes,target in nodes_to_remove:
            nodes.remove(target)
        bpy.data.images.remove(ao)


def packed_material(base, orm, normal, occlusion):
    material = bpy.data.materials.new('DeØen · packed runtime atlas')
    material.use_nodes = True
    tree = material.node_tree
    pbr = tree.nodes.get('Principled BSDF')
    def tex(image, xy):
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image, node.location = image, xy
        return node.outputs['Color']
    tree.links.new(tex(base,(-650,220)),pbr.inputs['Base Color'])
    separate = tree.nodes.new('ShaderNodeSeparateColor')
    separate.location = (-390,0)
    response=tex(orm,(-650,-45))
    tree.links.new(response,separate.inputs['Color'])
    if occlusion:
        group=bpy.data.node_groups.get('glTF Material Output')
        if not group:
            group=bpy.data.node_groups.new('glTF Material Output','ShaderNodeTree')
            group.interface.new_socket(name='Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
        hint=tree.nodes.new('ShaderNodeGroup')
        hint.node_tree=group
        hint.location=(-390,210)
        tree.links.new(separate.outputs['Red'],hint.inputs['Occlusion'])
    tree.links.new(separate.outputs['Green'],pbr.inputs['Roughness'])
    tree.links.new(separate.outputs['Blue'],pbr.inputs['Metallic'])
    tangent = tree.nodes.new('ShaderNodeNormalMap')
    tangent.location = (-390,-260)
    tangent.inputs['Strength'].default_value = 1
    tree.links.new(tex(normal,(-650,-370)),tangent.inputs['Color'])
    tree.links.new(tangent.outputs[0],pbr.inputs['Normal'])
    return material


def make_runtime(root, max_triangles):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    groups = defaultdict(list)
    transfers = []
    accents = []
    originals = [obj for obj in root.children_recursive
                 if obj.type in {'MESH','CURVE'} and not obj.get('construction_only')]
    runtime = [(high,source_mesh(high,depsgraph)) for high in originals]
    for ob in originals:
        ob.hide_render = True
        ob.hide_set(True)
    weights = {low:max(1,triangle_count(low))**.76 * high.get('runtime_weight',1) for high,low in runtime}
    total_weight = sum(weights.values())
    for high,low in runtime:
        target = max(12,int(max_triangles*weights[low]/total_weight))
        count = triangle_count(low)
        if count > target:
            apply(low,mod(low,'DECIMATE','Silhouette-preserving reduction',ratio=target/count,
                          use_collapse_triangulate=True))
        apply(low,mod(low,'TRIANGULATE','Runtime triangulation'))
        if high.get('motion_dynamic'):
            low['motion_dynamic'] = True
        accent = high.get('runtime_accent')
        if accent:
            low['runtime_accent'] = accent
            accents.append(low)
        elif high.get('bake_transfer') or high.get('bake_source_maps'):
            transfers.append((high,low))
        else:
            groups[low.parent].append(low)
    unwrapped = [low for high,low in runtime if not high.get('preserve_atlas_uv')]
    if unwrapped:
        activate(*unwrapped)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=radians(66),island_margin=0)
        bpy.ops.object.mode_set(mode='OBJECT')
    lows = [join(obs,parent.name+' · runtime mesh') for parent,obs in groups.items()]
    lows.extend(low for _,low in transfers)
    lows.extend(accents)
    activate(*lows)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(shape_method='AABB',margin_method='FRACTION',margin=.0065)
    bpy.ops.object.mode_set(mode='OBJECT')
    return originals,lows,transfers


def finish(out,args):
    root = next(obj for obj in bpy.data.objects if obj.get('pilot_key'))
    key = root['pilot_key']
    scene = bpy.context.scene
    scene.cycles.samples = 4
    budget = args.triangle_target or (17100 if key=='snake-eyes' else 14100)
    source,lows,transfers = make_runtime(root,budget)
    materials = {slot.material for ob in lows for slot in ob.material_slots}
    for mat in materials:
        if not mat or not mat.use_nodes:
            raise ValueError('Runtime baking requires node-based source materials')
        if not mat.node_tree.nodes.get('Principled BSDF'):
            raise ValueError(f'{mat.name} needs a named Principled BSDF')
    base = map_image('base-color',args.atlas,(.09,.07,.06),'sRGB')
    orm = map_image('roughness-metallic',args.atlas,(1,.5,0),'Non-Color')
    normal = map_image('tangent-normal',args.atlas,(.5,.5,1),'Non-Color')
    padding=max(2,int(args.atlas*.0047))
    for img,kind in ((base,'base-color'),(orm,'roughness-metallic'),(normal,'NORMAL')):
        bake_map(lows,materials,img,kind,transfers,padding)
    if args.ambient_occlusion:
        bake_occlusion(lows,materials,orm,padding)
    texture_path = Path(out)/'textures'
    texture_path.mkdir(exist_ok=True)
    for img in (base,orm,normal):
        img.filepath_raw = str(texture_path/f'{img.name}.png')
        img.file_format = 'PNG'
        img.save()
        img.pack()
    baked = packed_material(base,orm,normal,args.ambient_occlusion)
    merged = defaultdict(list)
    for low in lows:
        material = baked
        accent = ACCENTS.get(low.get('runtime_accent'))
        if accent:
            name, color, roughness, metalness = accent
            material = bpy.data.materials.new(name)
            material.use_nodes = True
            pbr = material.node_tree.nodes.get('Principled BSDF')
            pbr.inputs['Base Color'].default_value = (*linear(color),1)
            pbr.inputs['Roughness'].default_value = roughness
            pbr.inputs['Metallic'].default_value = metalness
        for attr in list(low.data.color_attributes):
            low.data.color_attributes.remove(attr)
        low.data.materials.clear()
        low.data.materials.append(material)
        merged[low.parent].append(low)
    lows = [join(obs,parent.name+' · baked') for parent,obs in merged.items()]
    for obj in list(bpy.data.objects):
        if obj in source or obj.get('construction_only'):
            bpy.data.objects.remove(obj,do_unlink=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(root.name+'-runtime.blend')))
    export_nodes = [root,*root.children_recursive]
    activate(*export_nodes)
    bpy.ops.export_scene.gltf(filepath=str(out/(root.name+'-raw.glb')),export_format='GLB',
        use_selection=True,export_extras=True,export_animations=False,export_yup=True,
        export_apply=True,export_tangents=False,export_keep_originals=False)
    if args.views!='none':
        renders(out,key,'runtime',root['studio_target'],root['studio_scale'],args.size,args.samples)
