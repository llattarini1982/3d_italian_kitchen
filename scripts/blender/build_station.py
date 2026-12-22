"""Builds the files for the phones' own AR viewers from the raw models of build_library.py.

  public/webar-assets/ar/<slug>.usdz   the whole recipe, animated, for Apple Quick Look
  public/webar-assets/ar/<slug>.glb    the same for Google Scene Viewer
  public/webar-assets/usdz/<id>.usdz   every asset on its own, for "On my table"

Run:  node scripts/export-timeline.mjs
      blender -b -P scripts/blender/build_station.py -- station
      blender -b -P scripts/blender/build_station.py -- assets [id...]

Scene Viewer asks for few materials, one animation, no Draco, WebP, vertex colours or morphs. So every
baked texture is packed into a shared atlas here, and the recipe is plain object movement.
"""
import json
import os
import shutil
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from pxr import Sdf, Usd, UsdShade, UsdUtils

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

RAW = os.path.join(kit.TMP, 'models')
STATION = os.path.join(kit.TMP, 'station')
TILE, GRID = 400, 5
MAX_TRIANGLES = 4500
#: glTF and the app are y-up, Blender is z-up.
UP = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def as_one(path, name):
    """The model as a single mesh object whose own transform is identity."""
    made = import_glb(path)
    meshes = [o for o in made if o.type == 'MESH']
    for obj in meshes:
        world = obj.matrix_world.copy()
        obj.parent = None
        obj.data = obj.data.copy()
        obj.data.transform(world)
        obj.matrix_world = Matrix()
    for obj in made:
        if obj.type != 'MESH':
            bpy.data.objects.remove(obj)
    obj = kit.join(meshes, name) if len(meshes) > 1 else meshes[0]
    obj.name = name
    return obj


# ---------------------------------------------------------------- texture atlas

def source_of(mat, socket):
    """(image, channel) feeding a socket, or its plain value."""
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    entry = bsdf.inputs[socket]
    if not entry.links:
        value = entry.default_value
        return None, tuple(value)[:3] if hasattr(value, '__len__') else float(value)
    link, channel = entry.links[0], None
    while link.from_node.type != 'TEX_IMAGE':
        if link.from_node.type == 'SEPARATE_COLOR':
            channel = {'Red': 0, 'Green': 1, 'Blue': 2}[link.from_socket.name]
        # Normal maps, colour factors and channel splitters all sit between the picture and the shader.
        node = link.from_node
        link = next(i.links[0] for i in node.inputs if i.links)
    return link.from_node.image, channel


def pixels(image):
    copy = image.copy()
    copy.scale(TILE, TILE)
    data = np.empty(TILE * TILE * 4, dtype=np.float32)
    copy.pixels.foreach_get(data)
    bpy.data.images.remove(copy)
    return data.reshape(TILE, TILE, 4)[..., :3]


def srgb(value):
    v = np.asarray(value, dtype=np.float32)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-6) ** (1 / 2.4) - 0.055)


def tiles_of(mat):
    color, value = source_of(mat, 'Base Color')
    base = pixels(color) if color else np.broadcast_to(srgb(value), (TILE, TILE, 3))
    orm = np.ones((TILE, TILE, 3), dtype=np.float32)
    for socket, into in (('Roughness', 1), ('Metallic', 2)):
        image, value = source_of(mat, socket)
        orm[..., into] = pixels(image)[..., value if value is not None else into] if image else value
    normal, _ = source_of(mat, 'Normal') if next(
        n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Normal'].links else (None, None)
    bump = pixels(normal) if normal else np.broadcast_to(np.array([0.5, 0.5, 1.0]), (TILE, TILE, 3))
    return base, orm, bump


def see_through(mat):
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    return bool(bsdf.inputs['Alpha'].links) or bsdf.inputs['Alpha'].default_value < 0.99


def jpeg(name, data, is_color):
    image = kit.save_image(name, np.clip(data, 0, 1), is_color)
    path = os.path.join(STATION, f'{name}.jpg')
    settings = bpy.context.scene.render.image_settings
    settings.file_format, settings.quality, settings.color_mode = 'JPEG', 86, 'RGB'
    # `save` writes the pixels as they are; save_render would apply the view transform.
    image.file_format = 'JPEG'
    image.filepath_raw = path
    image.save(quality=86)
    bpy.data.images.remove(image)
    loaded = bpy.data.images.load(path)
    loaded.colorspace_settings.name = 'sRGB' if is_color else 'Non-Color'
    return loaded


def build_atlas(objects):
    solid = []
    for obj in objects:
        for slot in obj.material_slots:
            if slot.material not in solid and not see_through(slot.material):
                solid.append(slot.material)
    placed = {}
    per_sheet = GRID * GRID
    for sheet in range(0, len(solid), per_sheet):
        maps = [np.full((TILE * GRID, TILE * GRID, 3), fill, dtype=np.float32) for fill in (0.5, 0.5, 0.5)]
        part = solid[sheet:sheet + per_sheet]
        for i, mat in enumerate(part):
            col, row = i % GRID, i // GRID
            for target, tile in zip(maps, tiles_of(mat)):
                target[row * TILE:(row + 1) * TILE, col * TILE:(col + 1) * TILE] = tile
        n = sheet // per_sheet
        made = kit.pbr_material(f'kitchen-{n}', jpeg(f'kitchen-{n}-color', maps[0], True),
                                jpeg(f'kitchen-{n}-orm', maps[1], False), jpeg(f'kitchen-{n}-normal', maps[2], False))
        for i, mat in enumerate(part):
            placed[mat.name] = (made, i % GRID, i // GRID)
    for mesh in {o.data for o in objects}:
        uv = mesh.uv_layers.active or mesh.uv_layers.new()
        for extra in [layer for layer in mesh.uv_layers if layer != uv]:
            mesh.uv_layers.remove(extra)
        names = [m.name for m in mesh.materials]
        for poly in mesh.polygons:
            spot = placed.get(names[poly.material_index])
            if not spot:
                continue
            for loop in poly.loop_indices:
                u, v = uv.data[loop].uv
                # Half a texel of margin keeps neighbours from bleeding in.
                u, v = (min(1 - 1 / TILE, max(1 / TILE, c)) for c in (u, v))
                uv.data[loop].uv = ((spot[1] + u) / GRID, (spot[2] + v) / GRID)
        for i, name in enumerate(names):
            if name in placed:
                mesh.materials[i] = placed[name][0]
        merge_slots(mesh)
    print(f'atlas: {len(solid)} materials packed into {-(-len(solid) // per_sheet)}')


def merge_slots(mesh):
    unique = list(dict.fromkeys(mesh.materials))
    index = [unique.index(m) for m in mesh.materials]
    # Clearing the slots resets every face, so the new numbers are worked out first.
    faces = [index[poly.material_index] for poly in mesh.polygons]
    mesh.materials.clear()
    for mat in unique:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set('material_index', faces)


def lighten(obj):
    """Scene Viewer warns above 100 000 triangles; at 40 cm nobody can see the difference."""
    count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if count <= MAX_TRIANGLES:
        return
    mod = obj.modifiers.new('lighten', 'DECIMATE')
    mod.ratio = MAX_TRIANGLES / count
    kit.apply(obj)


# ---------------------------------------------------------------- Luca

def build_luca(data, root):
    """Still pictures of the real Luca, two for every step, each on its own upright card."""
    cols = 5
    rows = -(-len(data['stills']) // cols)
    w, h = 400, 555
    sheet = np.zeros((rows * h, cols * w, 4), dtype=np.float32)
    for i, still in enumerate(data['stills']):
        image = bpy.data.images.load(os.path.join(kit.ROOT, still['file']))
        image.scale(w, h)
        tile = np.empty(w * h * 4, dtype=np.float32)
        image.pixels.foreach_get(tile)
        sheet[(i // cols) * h:(i // cols + 1) * h, (i % cols) * w:(i % cols + 1) * w] = tile.reshape(h, w, 4)
        bpy.data.images.remove(image)
    atlas = bpy.data.images.new('luca', cols * w, rows * h, alpha=True)
    atlas.pixels.foreach_set(sheet.ravel())
    atlas.file_format = 'PNG'
    atlas.filepath_raw = os.path.join(STATION, 'luca.png')
    atlas.save()

    mat = bpy.data.materials.new('luca')
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = atlas
    # His footage already carries its own light, so he glows by himself instead of being lit twice.
    bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
    bsdf.inputs['Roughness'].default_value = 1
    bsdf.inputs['Specular IOR Level'].default_value = 0
    bsdf.inputs['Emission Strength'].default_value = 1
    links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
    # A hard edge (alpha test) sorts correctly against the food in both viewers.
    cut = nodes.new('ShaderNodeMath')
    cut.operation = 'GREATER_THAN'
    cut.inputs[1].default_value = 0.5
    links.new(tex.outputs['Alpha'], cut.inputs[0])
    links.new(cut.outputs[0], bsdf.inputs['Alpha'])

    # In the 496x688 clips he is 652 px tall, feet on the bottom edge.
    height = data['chef']['height'] * 688 / 652
    width = height * 496 / 688
    x, y, z = data['chef']['position']
    cards = []
    for i, still in enumerate(data['stills']):
        mesh = bpy.data.meshes.new(f'luca-{i}')
        mesh.from_pydata([(-width / 2, 0, 0), (width / 2, 0, 0), (width / 2, 0, height), (-width / 2, 0, height)], [], [(0, 1, 2, 3)])
        uv = mesh.uv_layers.new()
        c, r = i % cols, i // cols
        for loop, (u, v) in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
            uv.data[loop].uv = ((c + u) / cols, (r + v) / rows)
        mesh.materials.append(mat)
        card = bpy.data.objects.new(f'luca-{i}', mesh)
        bpy.context.collection.objects.link(card)
        card.parent = root
        card.location = UP.to_3x3() @ Vector((x, y, z))
        cards.append(card)
    total = len(data['frames'])
    for i, card in enumerate(cards):
        step = data['stills'][i]['step']
        first = data['steps'][step]['frame']
        end = data['steps'][step + 1]['frame'] if step + 1 < len(data['steps']) else total
        half = i % 2
        shown = False
        key_scale(card, 0, False)
        # The two pictures of a step take turns every three seconds.
        for frame in range(first, end):
            now = ((frame - first) // (3 * data['fps'])) % 2 == half
            if now != shown:
                if frame:
                    key_scale(card, frame - 1, shown)
                key_scale(card, frame, now)
                shown = now
        if shown and end < total:
            key_scale(card, end - 1, True)
            key_scale(card, end, False)


def key_scale(obj, frame, shown):
    obj.scale = (1, 1, 1) if shown else (1e-4,) * 3
    obj.keyframe_insert('scale', frame=frame)


# ---------------------------------------------------------------- station

def build_station():
    with open(os.path.join(STATION, 'timeline.json'), encoding='utf8') as handle:
        data = json.load(handle)
    kit.reset()
    scene = bpy.context.scene
    scene.render.fps = data['fps']
    scene.frame_start, scene.frame_end = 0, len(data['frames']) - 1
    root = bpy.data.objects.new('station', None)
    scene.collection.objects.link(root)
    root.scale = (data['arScale'],) * 3

    shared, objects = {}, {}
    for id_, path in data['assets'].items():
        if path not in shared:
            shared[path] = as_one(os.path.join(RAW, os.path.relpath(path, 'models')), id_)
            obj = shared[path]
        else:
            obj = bpy.data.objects.new(id_, shared[path].data)
            scene.collection.objects.link(obj)
        obj.parent = root
        obj.rotation_mode = 'QUATERNION'
        objects[id_] = obj
    for obj in shared.values():
        lighten(obj)
    build_atlas(list(objects.values()))
    print('triangles', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objects.values()))

    down = UP.inverted()
    for id_, obj in objects.items():
        last = None
        rows = [frame[id_] for frame in data['frames']]
        for n, row in enumerate(rows):
            # Only the frames where something changes, plus the ones that hold it still in between.
            if row == last and n + 1 < len(rows) and rows[n + 1] == row:
                continue
            last = row
            x, y, z, pitch, yaw, roll, *scale = row
            turn = Euler([np.radians(a) for a in (pitch, yaw, roll)], 'YXZ')
            # three.js 'YXZ' multiplies Ry * Rx * Rz.
            turn = Matrix.Rotation(turn.y, 4, 'Y') @ Matrix.Rotation(turn.x, 4, 'X') @ Matrix.Rotation(turn.z, 4, 'Z')
            matrix = UP @ Matrix.Translation((x, y, z)) @ turn @ Matrix.Diagonal([max(s, 1e-4) for s in scale] + [1]) @ down
            place, spin, size = matrix.decompose()
            if n and spin.dot(obj.rotation_quaternion) < 0:
                spin.negate()
            obj.location, obj.rotation_quaternion, obj.scale = place, spin, size
            for channel in ('location', 'rotation_quaternion', 'scale'):
                obj.keyframe_insert(channel, frame=n)
    build_luca(data, root)
    for action in bpy.data.actions:
        for curve in curves_of(action):
            for key in curve.keyframe_points:
                key.interpolation = 'LINEAR'

    out = os.path.join(kit.OUT, 'ar')
    os.makedirs(out, exist_ok=True)
    scene.frame_set(0)
    kit.select([root, *root.children])
    glb = os.path.join(out, f"{data['slug']}.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format='GLB', use_selection=True, export_yup=True, export_image_format='AUTO',
        export_animations=True, export_animation_mode='SCENE', export_anim_scene_split_object=False,
        export_force_sampling=False, export_optimize_animation_size=True, export_morph=False, export_vertex_color='NONE',
    )
    usdz(os.path.join(out, f"{data['slug']}.usdz"), animated=True)
    for name in (glb, glb.replace('.glb', '.usdz')):
        print(f'{os.path.basename(name)} {os.path.getsize(name) / 1e6:.2f} MB')


def curves_of(action):
    return [c for layer in action.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves]


def usdz(path, animated=False):
    work = os.path.join(kit.TMP, 'usd', os.path.basename(path)[:-5])
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    layer = os.path.join(work, 'model.usdc')
    bpy.ops.wm.usd_export(
        filepath=layer, selected_objects_only=True, export_animation=animated, export_materials=True,
        generate_preview_surface=True, export_textures_mode='NEW', overwrite_textures=True, export_uvmaps=True,
        convert_orientation=True, export_global_forward_selection='NEGATIVE_Z', export_global_up_selection='Y',
        xform_op_mode='MAT', root_prim_path='/root', export_lights=False, export_cameras=False, convert_world_material=False,
        export_custom_properties=False, export_mesh_colors=False,
    )
    # Two things Blender leaves out: plain see-through materials, and a clean edge for cut-out pictures.
    stage = Usd.Stage.Open(layer)
    for prim in stage.Traverse():
        shader = UsdShade.Shader(prim)
        if not shader or shader.GetIdAttr().Get() != 'UsdPreviewSurface':
            continue
        mat = bpy.data.materials.get(prim.GetParent().GetName()) or next(
            m for m in bpy.data.materials if m.name.replace('-', '_').replace('.', '_') == prim.GetParent().GetName().replace('-', '_'))
        alpha = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Alpha']
        if alpha.links:
            shader.CreateInput('opacityThreshold', Sdf.ValueTypeNames.Float).Set(0.5)
        elif alpha.default_value < 0.99:
            shader.CreateInput('opacity', Sdf.ValueTypeNames.Float).Set(alpha.default_value)
    stage.GetRootLayer().Save()
    del stage
    if not UsdUtils.CreateNewUsdzPackage(Sdf.AssetPath(layer), path):
        raise RuntimeError(f'could not package {path}')


def build_assets(only):
    with open(os.path.join(kit.ROOT, 'src', 'webar', 'manifest.json'), encoding='utf8') as handle:
        manifest = json.load(handle)
    os.makedirs(os.path.join(kit.OUT, 'usdz'), exist_ok=True)
    total = 0
    for id_, entry in manifest.items():
        if only and id_ not in only:
            continue
        kit.reset()
        obj = as_one(os.path.join(RAW, os.path.relpath(entry['path'], 'models')), id_)
        for image in bpy.data.images:
            if image.size[0] > 1024:
                image.scale(1024, 1024)
        kit.select([obj])
        path = os.path.join(kit.OUT, 'usdz', f'{id_}.usdz')
        usdz(path)
        total += os.path.getsize(path)
        print(f'{id_}.usdz {os.path.getsize(path) // 1024} kB')
    print(f'USDZ total {total / 1e6:.2f} MB')


args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['station']
if args[0] == 'assets':
    build_assets(args[1:])
else:
    build_station()
