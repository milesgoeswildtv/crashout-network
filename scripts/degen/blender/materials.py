"""Editable physically based surface library. Colors are specified in sRGB hex."""
import bpy


def linear(hex_color):
    values = [int(hex_color.strip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in values)


# Roughness, metal, grain frequency, bump depth (meters), sheen, coat, transmission.
RECIPES = {
    'cast vinyl': (.43, 0, 610, .00065, 0, .14, 0),
    'porcelain': (.27, 0, 370, .00019, 0, .3, 0),
    'distressed leather': (.49, 0, 440, .0012, .02, .14, 0),
    'patent leather': (.22, 0, 385, .00034, 0, .6, 0),
    'wool': (.83, 0, 420, .0014, .30, 0, 0),
    'denim': (.70, 0, 560, .00095, .14, 0, 0),
    'velvet': (.78, 0, 620, .00083, .49, 0, 0),
    'satin': (.39, 0, 500, .00036, .24, .05, 0),
    'rubber': (.80, 0, 400, .0010, 0, 0, 0),
    'antique brass': (.38, .88, 320, .00060, 0, .12, 0),
    'blackened steel': (.42, .80, 280, .00060, 0, .08, 0),
    'polished chrome': (.20, .97, 730, .00013, 0, .14, 0),
    'enamel': (.32, .07, 330, .00038, 0, .36, 0),
    'translucent resin': (.29, 0, 455, .00025, 0, .18, .55),
}
DEFAULTS = (
    'b69270', 'efe3cb', '3b2825', '661825', '695044', '243143', '66192a',
    '615565', '252329', 'b2844b', '4a4641', 'c4c7ce', '214d3f', 'e9c47b',
)


def surface(recipe, name, color, wear=None, worn_color=None, grain=None):
    rough, metal, scale, height, sheen, coat, transmission = RECIPES[recipe]
    base = linear(color)
    worn = linear(worn_color) if worn_color else tuple(min(1, v * 1.55 + .017) for v in base)
    wear = .58 if wear is None else wear
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*base, 1)
    mat['recipe'] = recipe
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    bsdf.inputs['Sheen Weight'].default_value = sheen
    bsdf.inputs['Coat Weight'].default_value = coat
    bsdf.inputs['Transmission Weight'].default_value = transmission
    bsdf.inputs['Subsurface Weight'].default_value = .057 if recipe == 'cast vinyl' else 0
    tex = nodes.new('ShaderNodeTexCoord')
    grain_node = nodes.new('ShaderNodeTexNoise')
    grain_node.label = 'Fine surface grain'
    grain_node.inputs['Scale'].default_value = grain or scale
    grain_node.inputs['Detail'].default_value = 2.2
    links.new(tex.outputs['Object'], grain_node.inputs['Vector'])
    coarse = nodes.new('ShaderNodeTexNoise')
    coarse.label = 'Localized wear mask'
    coarse.inputs['Scale'].default_value = 26
    coarse.inputs['Detail'].default_value = 3.4
    links.new(tex.outputs['Object'], coarse.inputs['Vector'])
    tint = nodes.new('ShaderNodeValToRGB')
    tint.label = 'Patina and dye variation'
    stops = tint.color_ramp.elements
    stops[0].position = .22
    stops[0].color = (*(v * (.68 if metal == 0 else .42) for v in base), 1)
    stops[1].position = .83
    stops[1].color = (*(b * (1-wear) + w * wear for b, w in zip(base, worn)), 1)
    stops.new(.53).color = (*base, 1)
    links.new(coarse.outputs['Fac'], tint.inputs['Fac'])
    tint.name = 'Bake color'
    links.new(tint.outputs['Color'], bsdf.inputs['Base Color'])
    roughness = nodes.new('ShaderNodeMapRange')
    roughness.name = 'Bake roughness'
    roughness.inputs['To Min'].default_value = max(.08, rough - .14 * wear)
    roughness.inputs['To Max'].default_value = min(.98, rough + .19 * wear)
    links.new(coarse.outputs['Fac'], roughness.inputs['Value'])
    links.new(roughness.outputs[0], bsdf.inputs['Roughness'])
    bsdf.inputs['Metallic'].default_value = metal
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .44
    bump.inputs['Distance'].default_value = height
    links.new(grain_node.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def library():
    for recipe, color in zip(RECIPES, DEFAULTS):
        mat = surface(recipe, recipe.title(), color)
        mat.use_fake_user = True
        mat.asset_mark()


def weather(material, kind, stain, frequency, strength):
    """Secondary material-scale detail for the high-fidelity sculpts."""
    tree = material.node_tree
    nodes, links = tree.nodes, tree.links
    pbr = nodes.get('Principled BSDF')
    coords = next(n for n in nodes if n.type=='TEX_COORD').outputs['Object']
    vector = nodes.new('ShaderNodeVectorMath')
    vector.operation = 'MULTIPLY'
    vector.inputs[1].default_value = {
        'machined': (3.8, .32, 3.8), 'pile': (1.6, 2.4, 1), 'stubble': (1,1,2.4), 'vinyl': (1,1,1),
    }[kind]
    links.new(coords,vector.inputs[0])
    texture = nodes.new('ShaderNodeTexNoise')
    texture.label = kind.title()+' · abrasion scale'
    texture.inputs['Scale'].default_value = frequency
    texture.inputs['Detail'].default_value = 2.6
    texture.inputs['Roughness'].default_value = .71
    links.new(vector.outputs[0],texture.inputs['Vector'])
    mask = nodes.new('ShaderNodeMapRange')
    mask.inputs['From Min'].default_value = .39 if kind=='stubble' else .47
    mask.inputs['From Max'].default_value = .61 if kind=='stubble' else .76
    mask.inputs['To Max'].default_value = strength
    links.new(texture.outputs['Fac'],mask.inputs[0])
    blend = nodes.new('ShaderNodeMixRGB')
    blend.label = 'Dye, deposits and minute edge wear'
    blend.inputs[2].default_value = (*linear(stain),1)
    original = pbr.inputs['Base Color'].links[0].from_socket
    links.new(original,blend.inputs[1])
    links.new(mask.outputs[0],blend.inputs[0])
    links.new(blend.outputs[0],pbr.inputs['Base Color'])
    nodes.get('Bake color').name = 'Original dye ramp'
    blend.name = 'Bake color'
    previous_bump = pbr.inputs['Normal'].links[0].from_socket
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = {'vinyl':.19,'pile':.42,'stubble':.37,'machined':.24}[kind]
    bump.inputs['Distance'].default_value = {'vinyl':.00054,'pile':.00081,'stubble':.00031,'machined':.00056}[kind]
    links.new(texture.outputs['Fac'],bump.inputs['Height'])
    links.new(previous_bump,bump.inputs['Normal'])
    links.new(bump.outputs[0],pbr.inputs['Normal'])
    quality = nodes.new('ShaderNodeMath')
    quality.operation = 'MULTIPLY_ADD'
    quality.use_clamp = True
    quality.inputs[1].default_value = .19 if kind != 'pile' else .10
    links.new(texture.outputs['Fac'],quality.inputs[0])
    links.new(pbr.inputs['Roughness'].links[0].from_socket,quality.inputs[2])
    nodes.get('Bake roughness').name = 'Original finish response'
    quality.name = 'Bake roughness'
    links.new(quality.outputs[0],pbr.inputs['Roughness'])
    return material
