"""Shared helpers for the WebAR asset scripts: geometry, procedural materials, texture baking, export.

Runs inside Blender 5.x only (no add-ons, no downloaded assets). Units are metres, Z up, and every
asset stands on z = 0 with its origin under its centre.
"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'webar-assets')
TMP = os.path.join(ROOT, '.webar-build')


def lin(hexcolor):
    """'#rrggbb' to the linear RGBA Blender sockets expect."""
    rgb = [int(hexcolor[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple([c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb] + [1.0])


# ---------------------------------------------------------------- scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = False
    return scene


def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def link(mesh, name, mat=None):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        mesh.materials.append(mat)
    return obj


def smooth(obj, angle=40):
    select([obj])
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    return obj


def apply(obj):
    """Applies every modifier and the transform."""
    select([obj])
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def join(objects, name):
    select(objects)
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    return obj


def place(obj, loc=(0, 0, 0), rot=(0, 0, 0), scale=1):
    obj.location, obj.rotation_euler = loc, rot
    obj.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    return apply(obj)


# ---------------------------------------------------------------- geometry

def tag_local(obj, offset=(0, 0, 0)):
    """Remembers undeformed coordinates, so a texture sticks to a piece however it is later turned."""
    mesh = obj.data
    layer = mesh.attributes.get('loc') or mesh.attributes.new('loc', 'FLOAT_VECTOR', 'POINT')
    for i, v in enumerate(mesh.vertices):
        layer.data[i].vector = v.co + Vector(offset)
    return obj


def lathe(profile, name, mat, segments=48, angle=35):
    """Turns (radius, height) points around Z."""
    verts, faces, rings = [], [], []
    for r, z in profile:
        if r < 1e-6:
            rings.append([len(verts)])
            verts.append((0, 0, z))
        else:
            rings.append(list(range(len(verts), len(verts) + segments)))
            verts += [(r * math.cos(2 * math.pi * i / segments), r * math.sin(2 * math.pi * i / segments), z)
                      for i in range(segments)]
    for a, b in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            face = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            face = list(dict.fromkeys(face))
            if len(face) > 2:
                faces.append(face)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    fix_normals(mesh)
    return smooth(tag_local(link(mesh, name, mat)), angle)


def fix_normals(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()


def tube_data(points, radius, sides=6, flat=1.0):
    """Vertices, faces and per-vertex (t, angle) of a capped tube. `radius` may be a function of t."""
    pts = [Vector(p) for p in points]
    verts, faces, param = [], [], []
    normal = None
    n = len(pts)
    for i, p in enumerate(pts):
        tangent = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        if normal is None:
            normal = tangent.orthogonal().normalized()
        normal = (normal - tangent * normal.dot(tangent)).normalized()
        binormal = tangent.cross(normal)
        t = i / (n - 1)
        r = radius(t) if callable(radius) else radius
        for s in range(sides):
            a = 2 * math.pi * s / sides
            verts.append(p + (normal * math.cos(a) + binormal * math.sin(a) * flat) * r)
            param.append((t, s / sides))
    for i in range(n - 1):
        for s in range(sides):
            k = (s + 1) % sides
            faces.append((i * sides + s, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + s))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple(range((n - 1) * sides, n * sides)))
    return verts, faces, param


def tube(points, radius, name, mat, sides=10, flat=1.0):
    verts, faces, _ = tube_data(points, radius, sides, flat)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    return smooth(tag_local(link(mesh, name, mat)), 60)


def catmull(points, steps):
    """Smooth curve through the points."""
    p = [Vector(x) for x in points]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for s in range(steps):
            t = s / steps
            a, b, c, d = p[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-2]]


def box(size, name, mat, bevel=0.002, segments=3, cuts=0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if cuts:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=cuts, use_grid_fill=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link(mesh, name, mat)
    if bevel:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width, mod.segments, mod.limit_method = bevel, segments, 'ANGLE'
        apply(obj)
    return smooth(tag_local(obj), 40)


def prism(outline, height, name, mat, bevel=0.002, segments=3):
    """Extrudes a 2D outline (x, y) up from z = 0."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in outline])
    top = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, vec=(0, 0, height), verts=[v for v in top['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link(mesh, name, mat)
    if bevel:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width, mod.segments, mod.limit_method = bevel, segments, 'ANGLE'
        apply(obj)
    return smooth(tag_local(obj), 40)


def ball(radius, name, mat, scale=(1, 1, 1), segments=24, rings=14):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return smooth(tag_local(link(mesh, name, mat)), 80)


def subdivide(obj, levels=1, simple=False):
    mod = obj.modifiers.new('sub', 'SUBSURF')
    mod.levels = mod.render_levels = levels
    mod.subdivision_type = 'SIMPLE' if simple else 'CATMULL_CLARK'
    return apply(obj)


def wobble(obj, amount, scale, seed=0):
    """Pushes vertices along their normals by smooth noise: nothing organic is perfectly regular."""
    off = Vector((seed * 7.3, seed * 3.1, seed * 5.7))
    normals = [v.normal.copy() for v in obj.data.vertices]
    for v, n in zip(obj.data.vertices, normals):
        v.co += n * noise.noise(v.co * scale + off) * amount
    obj.data.update()
    return obj


def rounded_rect(w, d, r, steps=6):
    out = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


# ---------------------------------------------------------------- many small pieces, one draw call

class Strands:
    """Collects small pieces into one mesh coloured through a tiny palette texture.

    Each vertex UV is (hue, light): hue picks along the palette stops, light darkens hidden places.
    It behaves like vertex colour but also survives USDZ, Quick Look and Scene Viewer.
    """

    def __init__(self):
        self.v, self.f, self.uv = [], [], []

    def add(self, verts, faces, uvs):
        base = len(self.v)
        self.v += [tuple(p) for p in verts]
        self.f += [tuple(base + i for i in face) for face in faces]
        self.uv += uvs

    def strand(self, points, radius, hue, shade, sides=5, flat=1.0, jitter=0.02):
        """`hue` is 0..1 or a function of t; `shade` maps a position to 0..1 light."""
        verts, faces, param = tube_data(points, radius, sides, flat)
        uvs = []
        for p, (t, _) in zip(verts, param):
            h = hue(t) if callable(hue) else hue
            uvs.append((min(0.99, max(0.01, h + random.uniform(-jitter, jitter))), min(0.98, max(0.02, shade(Vector(p))))))
        self.add(verts, faces, uvs)

    def chunk(self, matrix, size, hue, shade, rough=0.25, subdiv=1):
        """A lumpy grain: peppercorn, salt crystal or crumb."""
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1)
        verts = []
        for v in bm.verts:
            k = 1 + random.uniform(-rough, rough)
            verts.append(matrix @ Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2] * k)))
        faces = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        self.add(verts, faces, [(min(0.99, max(0.01, hue + random.uniform(-0.03, 0.03))), min(0.98, max(0.02, shade(p)))) for p in verts])

    def build(self, name, stops, rough=0.5, dark=0.35, angle=70):
        """`stops` are hex colours spread evenly over hue 0..1; `rough` may be a list per stop."""
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.v, [], self.f)
        layer = mesh.uv_layers.new(name='UVMap')
        for loop in mesh.loops:
            layer.data[loop.index].uv = self.uv[loop.vertex_index]
        obj = link(mesh, name, palette_material(name, stops, rough, dark))
        return smooth(obj, angle)


def save_image(name, pixels, srgb):
    """numpy (h, w, 3) display-referred 0..1 to a packed image datablock."""
    h, w, _ = pixels.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = pixels
    img.pixels.foreach_set(rgba.ravel())
    os.makedirs(TMP, exist_ok=True)
    img.filepath_raw = os.path.join(TMP, f'{name}.png')
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def palette_material(name, stops, rough, dark):
    size = 64
    rgb = np.array([[int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)] for s in stops])
    u = np.linspace(0, 1, size)
    x = np.linspace(0, 1, len(stops)) if len(stops) > 1 else np.array([0.0])
    row = np.stack([np.interp(u, x, rgb[:, c]) for c in range(3)], axis=1)
    light = np.linspace(dark, 1, size)[:, None, None]
    # Shadows between pieces of food are warmer, not just darker.
    warm = np.concatenate([light ** 0.85, light, light ** 1.15], axis=2)
    color = save_image(f'{name}-color', np.clip(row[None] * warm, 0, 1), True)
    if isinstance(rough, (int, float)):
        return pbr_material(name, color, None, None, rough=rough)
    r = np.interp(u, x, np.array(rough))
    orm = np.zeros((size, size, 3))
    orm[..., 0], orm[..., 1] = 1, r[None]
    return pbr_material(name, color, save_image(f'{name}-orm', orm, False), None)


def pbr_material(name, color, orm, normal, rough=0.5, metal=0.0):
    """The one material shape that glTF and USD both export faithfully."""
    mat = bpy.data.materials.new(name)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal

    def tex(image):
        node = nodes.new('ShaderNodeTexImage')
        node.image = image
        return node

    links.new(tex(color).outputs['Color'], bsdf.inputs['Base Color'])
    if orm:
        split = nodes.new('ShaderNodeSeparateColor')
        links.new(tex(orm).outputs['Color'], split.inputs['Color'])
        links.new(split.outputs['Green'], bsdf.inputs['Roughness'])
        links.new(split.outputs['Blue'], bsdf.inputs['Metallic'])
    if normal:
        bump = nodes.new('ShaderNodeNormalMap')
        links.new(tex(normal).outputs['Color'], bump.inputs['Color'])
        links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def clear_material(name, color, alpha, rough=0.05):
    """Glass, water, melted fat: plain alpha, because real refraction is too slow on phones."""
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = lin(color)
    bsdf.inputs['Alpha'].default_value = alpha
    bsdf.inputs['Roughness'].default_value = rough
    mat.surface_render_method = 'BLENDED'
    mat['unbaked'] = True
    return mat


# ---------------------------------------------------------------- procedural materials

class Shader:
    """Small wrapper to write node graphs as expressions."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.nodes, self.links = self.mat.node_tree.nodes, self.mat.node_tree.links
        self.bsdf = self.nodes['Principled BSDF']

    def node(self, kind, out=0, props=None, **inputs):
        node = self.nodes.new('ShaderNode' + kind)
        for key, value in (props or {}).items():
            setattr(node, key, value)
        for key, value in inputs.items():
            self.set(node.inputs[key.replace('_', ' ')], value)
        return node.outputs[out]

    def set(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.links.new(value, socket)
        elif isinstance(value, str):
            socket.default_value = lin(value)
        else:
            socket.default_value = value

    def loc(self, scale=(1, 1, 1)):
        vector = self.node('Attribute', out='Vector', props={'attribute_name': 'loc'})
        return self.node('Mapping', Vector=vector, Scale=scale)

    def noise(self, scale=(1, 1, 1), detail=4, rough=0.55, distort=0.0):
        s = (scale,) * 3 if isinstance(scale, (int, float)) else scale
        return self.node('TexNoise', out='Fac' if bpy.app.version < (5, 0) else 0, Vector=self.loc(s), Scale=1.0, Detail=detail, Roughness=rough, Distortion=distort)

    def cells(self, scale, feature='F1'):
        return self.node('TexVoronoi', out='Distance', props={'feature': feature}, Vector=self.loc((scale,) * 3), Scale=1.0)

    def cell_color(self, scale):
        color = self.node('TexVoronoi', out='Color', Vector=self.loc((scale,) * 3), Scale=1.0)
        return self.node('SeparateColor', Color=color)

    def island(self):
        return self.node('NewGeometry', out='Random Per Island')

    def ramp(self, fac, *stops):
        """stops: (position, hex or grey float)"""
        node = self.nodes.new('ShaderNodeValToRGB')
        self.set(node.inputs[0], fac)
        elements = node.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (pos, value) in zip(elements, stops):
            element.position = pos
            element.color = lin(value) if isinstance(value, str) else (value, value, value, 1)
        return node.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        node = self.nodes.new('ShaderNodeMix')
        node.data_type, node.blend_type = 'RGBA', blend
        self.set(node.inputs[0], fac)
        self.set(node.inputs[6], a)
        self.set(node.inputs[7], b)
        return node.outputs[2]

    def math(self, op, a, b=0.0):
        node = self.nodes.new('ShaderNodeMath')
        node.operation = op
        self.set(node.inputs[0], a)
        self.set(node.inputs[1], b)
        return node.outputs[0]

    def axis(self, name):
        return self.node('SeparateXYZ', out=name, Vector=self.loc())

    def done(self, color, rough=0.5, metal=0.0, height=None, depth=0.001):
        self.set(self.bsdf.inputs['Base Color'], color)
        self.set(self.bsdf.inputs['Roughness'], rough)
        self.set(self.bsdf.inputs['Metallic'], metal)
        if height is not None:
            bump = self.nodes.new('ShaderNodeBump')
            bump.inputs['Distance'].default_value = depth
            self.set(bump.inputs['Height'], height)
            self.links.new(bump.outputs['Normal'], self.bsdf.inputs['Normal'])
        return self.mat


# ---------------------------------------------------------------- baking and export

def _bake_pass(obj, socket_name, size, samples, ao):
    """Bakes one Principled input of every slot into one image by routing it through emission."""
    image = bpy.data.images.new(f'{obj.name}-{socket_name}', size, size, alpha=False, float_buffer=socket_name == 'Normal')
    image.colorspace_settings.name = 'sRGB' if socket_name == 'Base Color' else 'Non-Color'
    undo = []
    for slot in obj.material_slots:
        nodes, links = slot.material.node_tree.nodes, slot.material.node_tree.links
        target = nodes.new('ShaderNodeTexImage')
        target.image = image
        nodes.active = target
        undo.append((nodes, target))
        if socket_name == 'Normal':
            continue
        bsdf = nodes['Principled BSDF']
        output = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
        emit = nodes.new('ShaderNodeEmission')
        undo.append((nodes, emit))
        socket = bsdf.inputs[socket_name]
        if socket_name == 'Base Color' and ao:
            shade = nodes.new('ShaderNodeAmbientOcclusion')
            shade.samples = 8
            shade.inputs['Distance'].default_value = ao
            mix = nodes.new('ShaderNodeMix')
            mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
            mix.inputs[0].default_value = 0.65
            undo += [(nodes, shade), (nodes, mix)]
            if socket.is_linked:
                links.new(socket.links[0].from_socket, mix.inputs[6])
            else:
                mix.inputs[6].default_value = socket.default_value
            links.new(shade.outputs['AO'], mix.inputs[7])
            links.new(mix.outputs[2], emit.inputs['Color'])
        elif socket.is_linked:
            links.new(socket.links[0].from_socket, emit.inputs['Color'])
        else:
            value = socket.default_value
            emit.inputs['Color'].default_value = value if hasattr(value, '__len__') else (value, value, value, 1)
        links.new(emit.outputs[0], output.inputs['Surface'])
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.render.bake.margin = 6
    select([obj])
    bpy.ops.object.bake(type='NORMAL' if socket_name == 'Normal' else 'EMIT', use_clear=True)
    pixels = np.empty(size * size * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    for slot in obj.material_slots:
        nodes, links = slot.material.node_tree.nodes, slot.material.node_tree.links
        output = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
        links.new(nodes['Principled BSDF'].outputs[0], output.inputs['Surface'])
    for nodes, node in undo:
        nodes.remove(node)
    bpy.data.images.remove(image)
    return pixels.reshape(size, size, 4)[..., :3]


def bake(obj, size=512, ao=0.03, normal=True, unwrap=True):
    """Replaces the procedural materials of `obj` by one material with baked textures."""
    if unwrap:
        select([obj])
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
        bpy.ops.object.mode_set(mode='OBJECT')
    # Image pixels are in the image's own space, so the sRGB image already holds display values.
    color = _bake_pass(obj, 'Base Color', size, 24, ao)
    rough = _bake_pass(obj, 'Roughness', size, 4, 0)
    metal = _bake_pass(obj, 'Metallic', size, 4, 0)
    bumps = _bake_pass(obj, 'Normal', size, 4, 0) if normal else None
    name = obj.name
    orm = np.stack([np.ones((size, size)), rough[..., 0], metal[..., 0]], axis=2)
    baked = pbr_material(
        name,
        save_image(f'{name}-color', np.clip(color, 0, 1), True),
        save_image(f'{name}-orm', np.clip(orm, 0, 1), False),
        save_image(f'{name}-normal', np.clip(bumps, 0, 1), False) if normal else None,
    )
    obj.data.materials.clear()
    obj.data.materials.append(baked)
    for poly in obj.data.polygons:
        poly.material_index = 0
    if obj.data.attributes.get('loc'):
        obj.data.attributes.remove(obj.data.attributes['loc'])
    return obj


def export_glb(objects, path, **extra):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    select(objects)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True,
        export_image_format='JPEG', export_image_quality=88, export_apply=not extra.get('export_animations', False),
        **{'export_animations': False, **extra},
    )


def bounds(objects):
    corners = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    lo = Vector([min(c[i] for c in corners) for i in range(3)])
    hi = Vector([max(c[i] for c in corners) for i in range(3)])
    return lo, hi


def studio():
    """Warm three-point light for thumbnails."""
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new('World')
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get('Background') or world.node_tree.nodes.new('ShaderNodeBackground')
    background.inputs[0].default_value = lin('#e9dcc8')
    background.inputs[1].default_value = 0.55
    made = []
    for loc, power, size, color in (((-1.2, -1.4, 1.8), 42, 1.0, '#fff1dc'), ((1.6, -0.6, 0.9), 14, 1.4, '#dfe9ff'), ((0.3, 1.6, 1.4), 30, 0.7, '#ffe2b8')):
        light = bpy.data.lights.new('key', 'AREA')
        light.energy, light.size, light.color = power, size, lin(color)[:3]
        obj = bpy.data.objects.new('key', light)
        obj.location = loc
        obj.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(obj)
        made.append(obj)
    return made


def thumbnail(objects, path, size=256, samples=48, direction=(0.55, -1, 0.75), fit=1.0):
    scene = bpy.context.scene
    lo, hi = bounds(objects)
    center, radius = (lo + hi) / 2, (hi - lo).length / 2
    lights = studio()
    for light in lights:
        light.location = center + light.location * radius * 3
        light.data.energy *= radius * radius * 9
        light.data.size *= radius * 3
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    cam.data.lens = 70
    cam.data.clip_start = 0.001
    view = Vector(direction).normalized()
    cam.location = center + view * radius / math.sin(cam.data.angle / 2) * 1.02 / fit
    cam.rotation_euler = (-view).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.quality = 82
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for obj in lights + [cam]:
        bpy.data.objects.remove(obj)


__all__ = [n for n in dir() if not n.startswith('__')]
