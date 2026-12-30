"""Mesh construction helpers in Blender Z-up, with -Y forward and +X character-left."""
from math import cos, sin, tau
import bpy
import bmesh
from mathutils import Vector


def activate(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]


def mesh(name, vertices, faces, material=None, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    editable = bmesh.new()
    editable.from_mesh(data)
    bmesh.ops.recalc_face_normals(editable, faces=editable.faces[:])
    editable.to_mesh(data)
    editable.free()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    if material:
        data.materials.append(material)
    for polygon in data.polygons:
        polygon.use_smooth = smooth
    return obj


def group(name, parent=None, loc=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent, obj.location = parent, loc
    return obj


def parent_keep(obj, parent):
    bpy.context.view_layer.update()
    world = obj.matrix_world.copy()
    obj.parent = parent
    obj.matrix_world = world


def grid(name, rows, material, close=False, cap=False):
    count = len(rows[0])
    across = count if close else count - 1
    faces = [(r * count + i, r * count + (i + 1) % count,
              (r + 1) * count + (i + 1) % count, (r + 1) * count + i)
             for r in range(len(rows) - 1) for i in range(across)]
    if cap:
        faces.extend((tuple(reversed(range(count))), tuple(range((len(rows)-1)*count, len(rows)*count))))
    return mesh(name, [v for row in rows for v in row], faces, material)


def mod(obj, kind, name, **settings):
    modifier = obj.modifiers.new(name, kind)
    for key, value in settings.items():
        setattr(modifier, key, value)
    return modifier


def bevel(obj, width, segments=2):
    if width:
        mod(obj, 'BEVEL', 'Rounded manufactured edges', width=width, segments=segments)
        mod(obj, 'WEIGHTED_NORMAL', 'Weighted corner normals', keep_sharp=True)
    return obj


def apply(obj, modifier):
    activate(obj)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def boolean(obj, cutter, live=True):
    modifier = mod(obj, 'BOOLEAN', 'Recess · ' + cutter.name, object=cutter, operation='DIFFERENCE', solver='EXACT')
    if live:
        cutter.hide_render = True
        cutter.hide_set(True)
        cutter['construction_only'] = True
    else:
        apply(obj, modifier)
        bpy.data.objects.remove(cutter, do_unlink=True)


def box(name, loc, dimensions, material, radius=.005, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rotation)
    obj = bpy.context.object
    obj.name, obj.dimensions = name, dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material:
        obj.data.materials.append(material)
    return bevel(obj, radius, 3)


def oval(name, loc, radii, material, segments=32, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=loc)
    obj = bpy.context.object
    obj.name, obj.scale = name, radii
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material:
        obj.data.materials.append(material)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def tube(name, points, thickness, material, resolution=3):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.resolution_u = 6
    data.bevel_depth = thickness
    data.bevel_resolution = resolution
    data.use_fill_caps = True
    spline = data.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for point, value in zip(spline.bezier_points, points):
        point.co = value[:3]
        point.radius = value[3] if len(value) == 4 else 1
        point.handle_left_type = point.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(material)
    return obj


def swept(name, path, material, resolution=12, axis=(0, -1, 0), subdivision=1):
    """Loft asymmetric tapers from control points (center, width, thickness)."""
    rows = []
    for i, (center, width, thickness) in enumerate(path):
        tangent = Vector(path[min(len(path)-1,i+1)][0]) - Vector(path[max(0,i-1)][0])
        tangent.normalize()
        side = tangent.cross(Vector(axis))
        side.normalize()
        face = side.cross(tangent).normalized()
        rows.append([Vector(center) + side * (width*cos(tau*j/resolution))
                     + face * (thickness*sin(tau*j/resolution)) for j in range(resolution)])
    obj = grid(name, rows, material, True, True)
    if subdivision:
        mod(obj, 'SUBSURF', 'Editable loft smoothing', levels=subdivision, render_levels=subdivision)
    return obj


def radial(name, profile, center, material, count=80, ellipse=1, span=(0, tau)):
    """Revolve a closed cross-section (radius, front-depth)."""
    x, y, z = center
    full = abs(span[1]-span[0]-tau) < 1e-6
    angles = [span[0]+(span[1]-span[0])*i/(count if full else count-1) for i in range(count)]
    vertices = [(x+r*sin(a),y-d,z+ellipse*r*cos(a)) for r,d in profile for a in angles]
    faces = [(k*count+j,k*count+(j+1)%count,((k+1)%len(profile))*count+(j+1)%count,
              ((k+1)%len(profile))*count+j)
             for k in range(len(profile)) for j in range(count if full else count-1)]
    if not full:
        faces += [tuple(k*count for k in reversed(range(len(profile)))),
                  tuple(k*count+count-1 for k in range(len(profile)))]
    obj = mesh(name,vertices,faces,material)
    if full:
        obj['preserve_atlas_uv'] = True
        uv = obj.data.uv_layers.new(name='UVMap')
        for polygon in obj.data.polygons:
            indices = [obj.data.loops[i].vertex_index for i in polygon.loop_indices]
            columns = [i % count for i in indices]
            levels = [i // count for i in indices]
            wrap_columns = max(columns)-min(columns) > count/2
            wrap_levels = set(levels) == {0,len(profile)-1}
            for i,j,k in zip(polygon.loop_indices,columns,levels):
                u = (count if j==0 and wrap_columns else j)/count
                v = (len(profile) if k==0 and wrap_levels else k)/len(profile)
                uv.data[i].uv = (u,v)
    return obj


def turned(name, radius, depth, center, material, bevel_width=.003, count=64):
    ring = [(radius*cos(tau*i/count), radius*sin(tau*i/count)) for i in range(count)]
    x, y, z = center
    return bevel(grid(name, [[(x+a, y+d, z+b) for a,b in ring] for d in (-depth/2, depth/2)],
                      material, True, True), bevel_width)
