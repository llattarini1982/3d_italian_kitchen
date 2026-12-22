"""Builds the TEMPORARY chef: a generic, rigged stand-in. He is nobody's likeness.

  blender -b --factory-startup -P scripts/blender/build_chef.py

Writes chef/temporary-chef.glb with 11 looping clips (idle, talk, wave, point, stir, pasta, chop, pour, mix,
serve, celebrate) and three face morphs (blink, mouthOpen, smile). To use Luca's own avatar instead, see
docs/webar/ASSETS.md. Faces -Y in Blender, which is +Z (towards the viewer) in glTF.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403

SKIN, HAIR = '#d6a184', '#2b1c14'
FPS = 24
gauss = lambda x, s: math.exp(-(x / s) ** 2)  # noqa: E731


def lerp(a, b, t):
    return a + (b - a) * t


# ---------------------------------------------------------------- materials

def cloth(name, base, shade, rough=0.85, check=None):
    s = Shader(name)
    folds, weave = s.noise((9, 9, 5), detail=4), s.noise(420, detail=2)
    color = s.mix(s.ramp(folds, (0.3, 0.0), (0.75, 1.0)), base, shade)
    if check:
        node = s.node('TexChecker', out=1, Vector=s.loc((70, 70, 70)), Scale=1.0)
        color = s.mix(s.math('MULTIPLY', node, 0.55), color, check)
    return s.done(color, rough, 0, s.math('ADD', s.math('MULTIPLY', folds, 3.0), s.math('MULTIPLY', weave, 0.25)), 0.004)


def skin_material():
    s = Shader('skin')
    tone, pores = s.noise(14, detail=5), s.noise(500, detail=2)
    color = s.mix(s.math('MULTIPLY', tone, 0.7), SKIN, '#c98a6c')
    # Warmer nose, cheeks, ears and knuckles.
    color = s.mix(s.ramp(s.noise(24, detail=3), (0.55, 0.0), (0.8, 0.35)), color, '#c4705a')
    return s.done(color, s.math('ADD', s.math('MULTIPLY', pores, 0.16), 0.42), 0, pores, 0.0002)


def hair_material():
    s = Shader('hair')
    strands = s.noise((260, 260, 16), detail=4)
    return s.done(s.mix(strands, HAIR, '#4d3424'), 0.5, 0, strands, 0.0022)


# ---------------------------------------------------------------- body

GROUPS = {}


def weigh(obj, rule):
    """`rule(co)` gives {bone: weight}. Kept as vertex groups through joins."""
    for v in obj.data.vertices:
        for bone, w in rule(v.co).items():
            if w > 0.001:
                group = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
                group.add([v.index], w, 'REPLACE')
    return obj


def blend(value, low, high, a, b):
    t = min(1, max(0, (value - low) / (high - low)))
    t = t * t * (3 - 2 * t)
    return {a: 1 - t, b: t}


def loft(rings, name, mat, seg=40, power=2.4, arc=None, caps=True):
    """Elliptical rings (z, half width, half depth, centre y). `arc` limits it to a front panel, in radians."""
    verts, faces = [], []
    count = seg + 1 if arc else seg
    for z, w, d, cy in rings:
        for i in range(count):
            a = (-math.pi / 2 - arc / 2 + arc * i / seg) if arc else 2 * math.pi * i / seg
            c, s = math.cos(a), math.sin(a)
            verts.append((w * math.copysign(abs(c) ** (2 / power), c), cy + d * math.copysign(abs(s) ** (2 / power), s), z))
    for r in range(len(rings) - 1):
        for i in range(count - 1 if arc else count):
            j = (i + 1) % count
            faces.append((r * count + i, r * count + j, (r + 1) * count + j, (r + 1) * count + i))
    if caps and not arc:
        faces += [tuple(range(count)), tuple(range((len(rings) - 1) * count, len(rings) * count))]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    fix_normals(mesh)
    return smooth(tag_local(link(mesh, name, mat)), 60)


def smooth_rings(keys, steps=5):
    """Catmull-Rom through ring keyframes."""
    out = []
    for k in range(len(keys) - 1):
        a, b, c, d = keys[max(0, k - 1)], keys[k], keys[k + 1], keys[min(len(keys) - 1, k + 2)]
        for i in range(steps):
            t = i / steps
            out.append(tuple(0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3) for p, q, r, s in zip(a, b, c, d)))
    return out + [keys[-1]]


JACKET = [(0.80, 0.182, 0.138, 0.004), (0.92, 0.176, 0.134, 0.0), (1.03, 0.168, 0.132, -0.006), (1.16, 0.174, 0.13, -0.006),
          (1.28, 0.188, 0.126, 0.0), (1.375, 0.194, 0.114, 0.006), (1.435, 0.172, 0.098, 0.012), (1.475, 0.112, 0.078, 0.014), (1.505, 0.068, 0.064, 0.012)]

SHOULDER, ELBOW, WRIST = Vector((0.178, 0.008, 1.405)), Vector((0.262, 0.022, 1.15)), Vector((0.302, -0.05, 0.912))


def spine_rule(co):
    if co.z < 1.1:
        return blend(co.z, 0.95, 1.1, 'hips', 'spine')
    return blend(co.z, 1.15, 1.32, 'spine', 'chest')


def leg_rule(side):
    def rule(co):
        if co.z > 0.7:
            return blend(co.z, 0.8, 0.94, f'thigh.{side}', 'hips')
        return blend(co.z, 0.44, 0.56, f'shin.{side}', f'thigh.{side}')
    return rule


def limb_param(co, a, b, c):
    """0..1 along a-b, 1..2 along b-c."""
    ab, bc = b - a, c - b
    t = (co - a).dot(ab) / ab.length_squared
    u = (co - b).dot(bc) / bc.length_squared
    return 1 + u if u > 0 and t > 0.8 else t


def arm_rule(side, sx):
    a, b, c = (Vector((p.x * sx, p.y, p.z)) for p in (SHOULDER, ELBOW, WRIST))

    def rule(co):
        t = limb_param(co, a, b, c)
        if t < 0.35:
            return blend(t, -0.18, 0.16, 'chest', f'upper_arm.{side}')
        return blend(t, 0.84, 1.16, f'upper_arm.{side}', f'forearm.{side}')
    return rule


def build_hand(side, sx, mat):
    """Relaxed hand hanging along -Z with the palm facing the body, then moved to the wrist."""
    palm = ball(1, 'palm', mat, (0.0155, 0.039, 0.05), 20, 14)
    place(palm, (0, 0, -0.045))
    weigh(palm, lambda co: {f'hand.{side}': 1})
    pieces = [palm]
    for i, (y, length) in enumerate(((-0.0275, 0.066), (-0.0095, 0.074), (0.009, 0.069), (0.0265, 0.055))):
        bend = 0.007 + 0.002 * i
        pts = catmull([(0, y * 0.9, -0.07), (-0.0035 * sx, y, -0.086), (-bend * sx, y * 1.05, -0.086 - length * 0.5), (-bend * 2.5 * sx, y * 1.05, -0.086 - length)], 4)
        finger = tube(pts, lambda t: 0.0092 * (1 - 0.22 * t) * (1 if t < 0.96 else 0.6), 'finger', mat, 10)
        bone = f'index.{side}' if i == 0 else f'fingers.{side}'
        weigh(finger, lambda co, b=bone: blend(co.z, -0.094, -0.078, b, f'hand.{side}'))
        pieces.append(finger)
    thumb = tube(catmull([(0, -0.024, -0.022), (-0.012 * sx, -0.046, -0.045), (-0.02 * sx, -0.056, -0.07), (-0.022 * sx, -0.057, -0.09)], 4), lambda t: 0.0115 * (1 - 0.25 * t) * (1 if t < 0.95 else 0.6), 'thumb', mat, 10)
    weigh(thumb, lambda co: {f'hand.{side}': 1})
    pieces.append(thumb)
    wrist = tube([(0, 0, 0.03), (0, 0, 0), (0, 0, -0.03)], lambda t: 0.0245 + 0.003 * t, 'wrist', mat, 14, 0.8)
    weigh(wrist, lambda co: {f'hand.{side}': 1})
    pieces.append(wrist)
    direction = Vector((WRIST.x * sx, WRIST.y, WRIST.z)) - Vector((ELBOW.x * sx, ELBOW.y, ELBOW.z))
    rot = Vector((0, 0, -1)).rotation_difference(direction).to_euler()
    return [place(p, (WRIST.x * sx, WRIST.y, WRIST.z), rot) for p in pieces]


HEAD = Vector((0, -0.012, 1.655))


def face_offset(x, z):
    """How far the face comes forward at (x, z), relative to the head centre."""
    ax = abs(x)
    f = 0.0
    f += 0.021 * gauss(x, 0.0095) * gauss(z + 0.015, 0.0135)           # tip of the nose
    f += 0.012 * gauss(x, 0.0085) * gauss(z - 0.012, 0.022)            # bridge
    f += 0.009 * gauss(ax - 0.0115, 0.0065) * gauss(z + 0.0205, 0.007)  # nostrils
    f -= 0.0125 * gauss(ax - 0.0305, 0.0155) * gauss(z - 0.015, 0.0115)  # eye sockets
    f += 0.005 * gauss(ax - 0.028, 0.02) * gauss(z - 0.036, 0.009)     # brow
    f += 0.0065 * gauss(ax - 0.036, 0.018) * gauss(z + 0.018, 0.016)   # cheeks
    f += 0.0115 * gauss(x, 0.022) * gauss(z + 0.09, 0.016)             # chin
    f += 0.0075 * gauss(x, 0.027) * gauss(z + 0.047, 0.015)            # mouth area
    f -= 0.004 * gauss(x, 0.02) * gauss(z + 0.069, 0.006)              # fold under the lip
    return f


def head_point(d):
    """Skull and face for a unit direction."""
    jaw = max(0, -d.z)
    x = 0.0735 * d.x * (1 - 0.3 * jaw ** 1.6)
    y = (0.09 if d.y < 0 else 0.098) * d.y * (1 - (0.1 if d.y < 0 else 0.35) * jaw ** 1.5)
    z = 0.114 * d.z
    front = max(0, min(1, (-d.y - 0.15) / 0.35))
    return Vector((x, y - face_offset(x, z) * front, z))


def on_face(x, z, lift=0.0):
    """Point on the face surface in front of (x, z)."""
    best = None
    d = Vector((x / 0.0735, -1, z / 0.114))
    for _ in range(24):  # Fixed-point search for the direction that lands on (x, z)
        n = d.normalized()
        p = head_point(n)
        d = Vector((n.x + (x - p.x) / 0.08, n.y, n.z + (z - p.z) / 0.115))
        best = p
    return Vector((x, best.y - lift, z)) + HEAD


def build_head(skin, hair_mat, white):
    seg, rings = 84, 64
    head = ball(1, 'head', skin, (1, 1, 1), seg, rings)
    for v in head.data.vertices:
        v.co = head_point(v.co.normalized()) + HEAD
    tag_local(head)
    fix_normals(head.data)
    parts = [head]
    neck = tube([(0, 0.012, 1.45), (0, 0.008, 1.52), (0, 0.002, 1.6)], lambda t: 0.054 - 0.004 * t, 'neck', skin, 24)
    weigh(neck, lambda co: blend(co.z, 1.48, 1.57, 'neck', 'head'))
    for sx in (-1, 1):
        ear = ball(1, 'ear', skin, (0.008, 0.018, 0.029), 18, 14)
        for v in ear.data.vertices:  # Hollow the outside
            r = math.hypot(v.co.y / 0.018, v.co.z / 0.029)
            if v.co.x * sx > 0 and r < 0.75:
                v.co.x -= sx * 0.007 * (1 - r / 0.75)
        tag_local(ear)
        parts.append(place(ear, (0.0755 * sx, 0.004, 1.652), (0, 0.12 * sx, -0.32 * sx)))
    # Short hair: a shell over the back and sides, fading at the temples and nape.
    shell = ball(1, 'hair', hair_mat, (1, 1, 1), 60, 44)
    bm = bmesh.new()
    bm.from_mesh(shell.data)
    keep = lambda d: d.z > (0.36 if d.y < -0.2 else 0.02 - 0.5 * max(0, d.y)) and not (d.y < -0.35 and d.z < 0.62)  # noqa: E731
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep(v.co.normalized()) for v in f.verts)], context='FACES')
    bm.to_mesh(shell.data)
    bm.free()
    for v in shell.data.vertices:
        d = v.co.normalized()
        v.co = head_point(d) * 1.0 + d * (0.0065 + 0.002 * noise.noise(d * 14)) + HEAD
    tag_local(shell)
    parts.append(shell)
    # Toque: straight band, pleated crown leaning a little.
    band = loft([(1.702, 0.0835, 0.1, 0), (1.706, 0.0865, 0.103, 0), (1.76, 0.088, 0.105, 0), (1.768, 0.086, 0.103, 0)], 'band', white, 56, 2.0)
    for v in band.data.vertices:
        v.co.z += 0.06 * (0.05 - v.co.y) * -0.6
    crown_profile = [(0.084, 1.765), (0.1, 1.79), (0.113, 1.83), (0.114, 1.868), (0.1, 1.898), (0.062, 1.914), (0, 1.918)]
    crown = lathe([(p.x, p.z) for p in catmull([(r, 0, z) for r, z in crown_profile], 4)], 'crown', white, 96, 80)
    for v in crown.data.vertices:
        a, t = math.atan2(v.co.y, v.co.x), (v.co.z - 1.765) / 0.153
        k = 1 + 0.035 * math.sin(a * 16 + 0.6 * math.sin(a * 3)) * math.sin(math.pi * min(1, t * 0.9)) + 0.07 * noise.noise(Vector((v.co.x * 11, v.co.y * 11, v.co.z * 9)))
        v.co.x, v.co.y = v.co.x * k + 0.012 * t, v.co.y * 1.12 * k + 0.016 * t
        v.co.z += 0.012 * noise.noise(Vector((v.co.x * 14, v.co.y * 14, 3))) * t
    for obj in (band, crown):
        for v in obj.data.vertices:
            v.co.y -= 0.006
        tag_local(obj)
        parts.append(obj)
    for obj in parts:
        weigh(obj, lambda co: {'head': 1})
    return parts + [neck]


def build_body():
    white = cloth('jacket', '#f6f3ec', '#ddd6c9')
    apron = cloth('apron', '#2e3238', '#1d2024', 0.8)
    trousers = cloth('trousers', '#4a4d52', '#34373b', 0.88, '#2a2c30')
    leather = plain_material('shoes', '#17130f', 0.35)
    dark = plain_material('buttons', '#1d1a18', 0.35)
    skin, hair = skin_material(), hair_material()
    parts = []

    jacket = loft(smooth_rings(JACKET), 'jacket', white, 56)
    for v in jacket.data.vertices:  # Folds gather at the waist and under the arms
        a = math.atan2(v.co.y, v.co.x)
        n = noise.noise(Vector((math.cos(a) * 3.2, math.sin(a) * 3.2, v.co.z * 5)))
        k = 0.007 * gauss(v.co.z - 1.0, 0.2) * n + 0.003 * noise.noise(v.co * 16)
        v.co += Vector((v.co.x, v.co.y, 0)).normalized() * k
    weigh(jacket, spine_rule)
    parts.append(jacket)

    collar = loft([(1.478, 0.074, 0.07, 0.01), (1.5, 0.069, 0.066, 0.006), (1.528, 0.066, 0.063, 0.002), (1.53, 0.062, 0.059, 0.002), (1.5, 0.062, 0.058, 0.006)], 'collar', white, 40, 2.0, caps=False)
    weigh(collar, lambda co: {'chest': 0.7, 'neck': 0.3})
    parts.append(collar)

    # Double-breasted front: the overlap edge and two columns of buttons.
    def chest_y(x, z):
        ring = min(smooth_rings(JACKET), key=lambda r: abs(r[0] - z))
        return ring[3] - ring[2] * (max(0, 1 - (abs(x) / ring[1]) ** 2.4)) ** (1 / 2.4)
    edge = tube([(0.052 + 0.012 * (z - 1.05), chest_y(0.055, z) - 0.001, z) for z in [1.04 + 0.03 * i for i in range(14)]], 0.0028, 'edge', white, 6)
    weigh(edge, spine_rule)
    parts.append(edge)
    for z in (1.1, 1.18, 1.26, 1.34):
        for x in (-0.042, 0.042):
            button = place(ball(0.0085, 'button', dark, (1, 0.45, 1), 12, 8), (x, chest_y(x, z) - 0.003, z))
            weigh(button, spine_rule)
            parts.append(button)

    # Long waist apron with a band and ties.
    skirt_keys = [(0.42, 0.205, 0.165, -0.004), (0.6, 0.2, 0.16, -0.004), (0.8, 0.192, 0.15, 0.0), (0.98, 0.18, 0.143, -0.004), (1.045, 0.175, 0.139, -0.006)]
    skirt = loft(smooth_rings(skirt_keys, 6), 'skirt', apron, 48, 2.3, arc=math.radians(262))
    for v in skirt.data.vertices:
        a, low = math.atan2(v.co.y, v.co.x), max(0, (1.0 - v.co.z) / 0.58)
        v.co += Vector((v.co.x, v.co.y, 0)).normalized() * low * (0.009 * math.sin(a * 9 + 1) + 0.012 * noise.noise(Vector((a * 2, v.co.z * 3, 1))))
    mod = skirt.modifiers.new('cloth', 'SOLIDIFY')
    mod.thickness = 0.003
    apply(skirt)
    weigh(skirt, lambda co: {'hips': 1.0} if co.z > 0.8 else {'hips': 0.7, 'thigh.L': 0.3 * min(1, max(0, 0.5 + co.x * 4)), 'thigh.R': 0.3 * min(1, max(0, 0.5 - co.x * 4))})
    band = loft([(1.022, 0.179, 0.143, -0.006), (1.026, 0.182, 0.146, -0.006), (1.062, 0.18, 0.144, -0.006), (1.066, 0.176, 0.14, -0.006)], 'waistband', apron, 48, 2.4, caps=False)
    weigh(band, spine_rule)
    towel = place(box((0.075, 0.014, 0.2), 'towel', white, 0.004, 2, cuts=3), (-0.152, -0.118, 0.945), (0.03, 0, -0.85))
    wobble(towel, 0.006, 22, 3)
    weigh(towel, lambda co: {'hips': 1})
    parts += [skirt, band, towel]

    for side, sx in (('L', 1), ('R', -1)):
        leg = tube(catmull([(0.088 * sx, 0.004, 0.9), (0.095 * sx, 0.0, 0.7), (0.1 * sx, 0.004, 0.5), (0.104 * sx, 0.014, 0.28), (0.107 * sx, 0.02, 0.055)], 6), lambda t: lerp(0.092, 0.058, min(1, t * 1.25)) + 0.004 * t, 'leg', trousers, 24)
        wobble(leg, 0.008, 9, 2 + sx)
        parts.append(weigh(leg, leg_rule(side)))
        shoe = ball(1, 'shoe', leather, (0.05, 0.135, 0.062), 28, 18)
        for v in shoe.data.vertices:
            front = max(0, -v.co.y / 0.135)
            v.co.z *= 1 - 0.38 * front
            v.co.x *= 1 + 0.12 * front
            v.co.z = max(v.co.z, -0.03)
        tag_local(shoe)
        parts.append(weigh(place(shoe, (0.11 * sx, -0.045, 0.031), (0, 0, 0.16 * sx)), lambda co, s=side: {f'foot.{s}': 1}))

        a, b, c = (Vector((p.x * sx, p.y, p.z)) for p in (SHOULDER, ELBOW, WRIST))
        path = catmull([a + Vector((-0.05 * sx, 0, 0.004)), a + Vector((0.0 * sx, 0, -0.014)), a.lerp(b, 0.5) + Vector((0.004 * sx, 0, 0)), b, b.lerp(c, 0.55), b.lerp(c, 0.93)], 6)
        sleeve = tube(path, lambda t: lerp(0.066, 0.043, min(1, t * 1.05) ** 0.9) * (0.78 + 0.22 * min(1, t * 7)), 'sleeve', white, 26)
        for v in sleeve.data.vertices:  # Creases round the elbow
            t = limb_param(v.co, a, b, c)
            v.co += v.normal * (0.0045 * gauss(t - 1, 0.45) * math.sin(t * 26 + v.co.y * 40) + 0.004 * noise.noise(v.co * 17))
        parts.append(weigh(sleeve, arm_rule(side, sx)))
        cuff = tube([b.lerp(c, 0.8), b.lerp(c, 0.83), b.lerp(c, 0.985), b.lerp(c, 1.0)], lambda t: 0.043 if 0.1 < t < 0.9 else 0.04, 'cuff', white, 26)
        parts.append(weigh(cuff, lambda co, s=side: {f'forearm.{s}': 1}))
        parts += build_hand(side, sx, skin)

    parts += build_head(skin, hair, white)
    body = join(parts, 'temporary-chef-body')
    return bake(body, 2048, ao=0.05)


def plain_material(name, color, rough):
    s = Shader(name)
    n = s.noise(90, detail=3)
    return s.done(s.mix(s.math('MULTIPLY', n, 0.2), color, '#5b5148'), s.math('ADD', s.math('MULTIPLY', n, 0.15), rough - 0.07), 0, n, 0.0003)


# ---------------------------------------------------------------- face with morphs

# Palette stops: pupil, iris, iris rim, eye white, eye white, skin, skin, lip, lip, mouth, teeth, brow
FACE_STOPS = ['#0c0806', '#4b2d18', '#2a180e', '#f1ebe4', '#f5f0ea', SKIN, SKIN, '#b56a5c', '#a95c50', '#3a1210', '#f3ece0', HAIR]


def stop(i):
    return i / (len(FACE_STOPS) - 1)


def build_face():
    base, faces, uvs, morphs = [], [], [], {'blink': [], 'mouthOpen': [], 'smile': []}

    def add(verts, polys, uv, **keys):
        start = len(base)
        base.extend(Vector(v) for v in verts)
        faces.extend(tuple(start + i for i in f) for f in polys)
        uvs.extend(uv)
        for name in morphs:
            morphs[name].extend(Vector(v) for v in keys.get(name, verts))

    def grid(rows, cols, wrap=False):
        return [(r * cols + c, r * cols + (c + 1) % cols, (r + 1) * cols + (c + 1) % cols, (r + 1) * cols + c)
                for r in range(rows - 1) for c in range(cols if wrap else cols - 1)]

    for sx in (-1, 1):
        surface = on_face(0.0305 * sx, 0.015)
        r = 0.0148
        centre = Vector((0.0305 * sx, surface.y + r * 0.42, 1.67))
        # Eyeball with its pole towards the viewer, so iris rings are exact.
        verts, uv = [], []
        angles = [0.001, 0.17, 0.2, 0.42, 0.46, 0.5, 0.75, 1.05, 1.4, 1.75]
        hues = [0, 0, 1, 1, 2, 3, 3, 4, 4, 4]
        for a, h in zip(angles, hues):
            for i in range(20):
                q = i / 20 * 6.283
                verts.append(centre + r * Vector((math.sin(a) * math.cos(q) - 0.0, -math.cos(a), math.sin(a) * math.sin(q))))
                uv.append((stop(h), 0.97 if h != 4 else 0.8))
        add(verts, grid(len(angles), 20, True) + [tuple(range(20))], uv)

        # Lids: strips of a slightly larger sphere, hinged at the corners of the eye.
        def lid(open_from, open_to, closed_from, closed_to, light):
            rows, cols = 7, 15
            shapes = []
            for lo, hi in ((open_from, open_to), (closed_from, closed_to)):
                pts = []
                for i in range(rows):
                    tilt = lerp(lo, hi, i / (rows - 1))
                    for k in range(cols):
                        yaw = lerp(-1.32, 1.32, k / (cols - 1))
                        rr = r * (1.075 if i < rows - 1 else 1.1)
                        pts.append(centre + rr * Vector((math.sin(yaw), -math.cos(yaw) * math.cos(tilt), math.cos(yaw) * math.sin(tilt))))
                shapes.append(pts)
            smile = [p + Vector((0, 0, 0.0012)) if light < 0.9 else p for p in shapes[0]]
            add(shapes[0], grid(rows, cols), [(stop(5.5), light if i < (rows - 1) * cols else light * 0.55) for i in range(rows * cols)], blink=shapes[1], smile=smile)
        lid(1.5, 0.52, 1.5, -0.3, 0.92)
        lid(-1.5, -0.56, -1.5, -0.3, 0.88)

        # Brow, following the forehead.
        pts, up = [], []
        for i in range(12):
            t = i / 11
            x = lerp(0.0125, 0.049, t) * sx
            z = 0.0335 + 0.0065 * math.sin(math.pi * min(1, t * 0.9)) - 0.004 * t
            pts.append(on_face(x, z, 0.0006))
            up.append(pts[-1] + Vector((0, 0, 0.002)))
        v0, f0, _ = tube_data(pts, lambda t: 0.0036 * (0.55 + 0.6 * math.sin(math.pi * min(1, t + 0.18)) - 0.35 * t), 8, 0.6)
        v1, _, _ = tube_data(up, lambda t: 0.0036 * (0.55 + 0.6 * math.sin(math.pi * min(1, t + 0.18)) - 0.35 * t), 8, 0.6)
        add(v0, f0, [(stop(11) - 0.005, 0.6 + 0.35 * random.random()) for _ in v0], smile=v1)

    # Mouth: a soft smile that opens. Upper lip, lower lip, and the inside behind them.
    cols, width, z0 = 21, 0.0245, -0.0465

    def lip_line(t, corner=0.0032):
        return z0 + corner * (2 * t - 1) ** 2

    def lips(upper, gap, corner, widen):
        pts = []
        for row in range(6):
            q = row / 5
            for k in range(cols):
                t = k / (cols - 1)
                x = (2 * t - 1) * width * widen
                swell = math.sin(math.pi * t) ** 0.7
                thick = (0.0052 if upper else 0.0066) * swell
                bow = 0.0011 * gauss(2 * t - 1, 0.16) if upper else 0
                edge = lip_line(t, corner) + (0.15 if upper else -0.85) * gap * math.sin(math.pi * t) ** 0.8
                z = edge + (thick * q - bow * q) * (1 if upper else -1)
                lift = 0.0003 + (0.0036 if upper else 0.0043) * math.sin(math.pi * min(1, q * 0.85 + 0.15)) * swell
                pts.append(on_face(x, z if upper else max(z, z0 - 0.022), lift))
        return pts
    for upper in (True, False):
        add(lips(upper, 0.0, 0.0032, 1), grid(6, cols), [(stop(7 + (i // cols) / 5 * 0.6), 0.75 + 0.2 * min(1, (i // cols) / 2)) for i in range(6 * cols)],
            mouthOpen=lips(upper, 0.0145, 0.0022, 0.93), smile=lips(upper, 0.0, 0.0085, 1.16))

    def inside(gap, corner, widen):
        pts = []
        for q in (0, 0.3, 0.32, 1):
            for k in range(cols):
                t = k / (cols - 1)
                s = math.sin(math.pi * t) ** 0.8
                pts.append(on_face((2 * t - 1) * width * 0.97 * widen, lip_line(t, corner) + (0.15 - q) * gap * s, 0.0004 + 0.0006 * s))
        return pts
    add(inside(0.0004, 0.0032, 1), grid(4, cols), [(stop(10) if i // cols < 2 else stop(9), 0.9 if i // cols < 2 else 0.5) for i in range(4 * cols)],
        mouthOpen=inside(0.0145, 0.0022, 0.93), smile=inside(0.0004, 0.0085, 1.16))

    parts = Strands()
    parts.add(base, faces, uvs)
    rough = [0.06, 0.08, 0.08, 0.1, 0.1, 0.5, 0.5, 0.32, 0.32, 0.3, 0.2, 0.7]
    obj = parts.build('temporary-chef-face', FACE_STOPS, rough=rough, dark=0.3)
    # Two-sided so thin strips never vanish whatever their winding.
    obj.data.materials[0].use_backface_culling = False
    weigh(obj, lambda co: {'head': 1})
    obj.shape_key_add(name='Basis')
    for name, pts in morphs.items():
        key = obj.shape_key_add(name=name)
        key.value = 0  # Blender starts new keys at 1
        for i, p in enumerate(pts):
            key.data[i].co = p
    return obj


# ---------------------------------------------------------------- skeleton and clips

def build_rig(meshes):
    arm = bpy.data.armatures.new('temporary-chef-rig')
    rig = bpy.data.objects.new('temporary-chef', arm)
    bpy.context.scene.collection.objects.link(rig)
    select([rig])
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, head, tail, parent=None):
        b = arm.edit_bones.new(name)
        b.head, b.tail = head, tail
        b.parent = arm.edit_bones[parent] if parent else None
        return b
    bone('hips', (0, 0, 0.92), (0, 0, 1.02))
    bone('spine', (0, 0, 1.02), (0, 0, 1.23), 'hips')
    bone('chest', (0, 0, 1.23), (0, 0.01, 1.47), 'spine')
    bone('neck', (0, 0.01, 1.47), (0, 0.004, 1.56), 'chest')
    bone('head', (0, 0.004, 1.56), (0, 0.004, 1.76), 'neck')
    for side, sx in (('L', 1), ('R', -1)):
        a, b, c = (Vector((p.x * sx, p.y, p.z)) for p in (SHOULDER, ELBOW, WRIST))
        d = (c - b).normalized()
        bone(f'upper_arm.{side}', a, b, 'chest')
        bone(f'forearm.{side}', b, c, f'upper_arm.{side}')
        bone(f'hand.{side}', c, c + d * 0.078, f'forearm.{side}')
        bone(f'fingers.{side}', c + d * 0.08, c + d * 0.155, f'hand.{side}')
        bone(f'index.{side}', c + d * 0.08 + Vector((0, -0.026, 0)), c + d * 0.155 + Vector((0, -0.026, 0)), f'hand.{side}')
        bone(f'thigh.{side}', (0.09 * sx, 0, 0.9), (0.1 * sx, 0.004, 0.5), 'hips')
        bone(f'shin.{side}', (0.1 * sx, 0.004, 0.5), (0.107 * sx, 0.02, 0.09), f'thigh.{side}')
        bone(f'foot.{side}', (0.107 * sx, 0.02, 0.09), (0.115 * sx, -0.12, 0.02), f'shin.{side}')
    bpy.ops.object.mode_set(mode='OBJECT')
    for mesh in meshes:
        mesh.parent = rig
        mesh.modifiers.new('Armature', 'ARMATURE').object = rig
    return rig


def frame_of(direction, ref):
    y = direction.normalized()
    x = (ref - y * ref.dot(y)).normalized()
    return Matrix((x, y, x.cross(y))).transposed()


class Poser:
    """Poses the rig from hand targets, so a clip reads as 'where the hands are' instead of joint angles."""

    def __init__(self, rig):
        self.rig, self.bones = rig, rig.pose.bones
        for b in self.bones:
            b.rotation_mode = 'QUATERNION'

    def turn(self, name, pitch=0, yaw=0, roll=0):
        """World-axis rotation of a torso bone about its own head. Pitch > 0 leans forward."""
        b = self.bones[name]
        rest = b.bone.matrix_local.to_3x3()
        world = Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(pitch, 3, 'X') @ Matrix.Rotation(roll, 3, 'Y')
        b.rotation_quaternion = (rest.inverted() @ world @ rest).to_quaternion()

    def aim(self, name, head, direction, ref, rest_ref):
        b = self.bones[name]
        rest = b.bone.matrix_local
        rest_dir = (b.bone.tail_local - b.bone.head_local)
        rot = frame_of(direction, ref) @ frame_of(rest_dir, rest_ref).inverted() @ rest.to_3x3()
        b.matrix = Matrix.Translation(head) @ rot.to_4x4()
        bpy.context.view_layer.update()

    def arm(self, side, wrist, hand_dir, palm, curl, index=None, pole=None):
        sx = 1 if side == 'L' else -1
        flip = lambda v: Vector((v[0] * sx, v[1], v[2]))  # noqa: E731
        wrist, hand_dir, palm = flip(wrist), flip(hand_dir), flip(palm)
        pole = flip(pole or (0.8, 0.5, -0.6))
        upper = self.bones[f'upper_arm.{side}']
        s = upper.parent.matrix @ upper.parent.bone.matrix_local.inverted() @ upper.bone.head_local
        la, lb = (ELBOW - SHOULDER).length, (WRIST - ELBOW).length
        reach = wrist - s
        d = min(reach.length, (la + lb) * 0.995)
        axis = reach.normalized()
        cos = (la * la + d * d - lb * lb) / (2 * la * d)
        side_dir = (pole - axis * pole.dot(axis)).normalized()
        elbow = s + axis * la * cos + side_dir * la * math.sqrt(max(0, 1 - cos * cos))
        wrist = s + axis * d
        # The elbow's bending plane drives the twist of both arm bones.
        rest_n = (flip(ELBOW) - flip(SHOULDER)).cross(flip(WRIST) - flip(ELBOW))
        n = (elbow - s).cross(wrist - elbow)
        self.aim(f'upper_arm.{side}', s, elbow - s, n, rest_n)
        self.aim(f'forearm.{side}', elbow, wrist - elbow, n, rest_n)
        self.aim(f'hand.{side}', wrist, hand_dir, palm, Vector((-sx, 0, 0)))
        for name, amount in (('fingers', curl), ('index', curl if index is None else index)):
            b = self.bones[f'{name}.{side}']
            rest = b.bone.matrix_local.to_3x3()
            b.rotation_quaternion = (rest.inverted() @ Matrix.Rotation(amount * sx, 3, 'Y') @ rest).to_quaternion()


TAU = math.pi * 2
sin, cos = math.sin, math.cos

# Each hand is (wrist, hand direction, palm normal, curl[, index curl]) with x measured outwards from the body.
REST_HAND = ((0.3, -0.07, 0.915), (0.05, -0.25, -1), (-1, 0, 0), 0.35)


def pose_idle(t):
    s = sin(t * TAU)
    return dict(spine=(0.01 * s, 0.03 * s, 0), head=(0.03 * sin(t * TAU * 2), -0.05 * s, 0.02 * s), hips=(0.008 * s, 0),
                L=((0.2, -0.205, 1.045 + 0.004 * s), (-0.85, -0.35, -0.1), (-0.1, 0.95, 0.3), 0.55), R=((0.115, -0.235, 1.03 + 0.004 * s), (-0.85, -0.25, 0.1), (0, 0.95, 0.2), 0.7))


def pose_talk(t):
    s, c = sin(t * TAU), sin(t * TAU * 2 + 0.6)
    return dict(spine=(0.03 + 0.02 * c, 0.08 * s, 0), head=(0.05 * c, 0.1 * s, 0.05 * s), hips=(0.012 * s, 0),
                L=((0.23 + 0.03 * s, -0.27 - 0.03 * c, 1.12 + 0.045 * c), (0.1, -0.85, 0.4), (-0.45, 0.1, 0.9), 0.25), R=((0.22 - 0.03 * s, -0.28 + 0.04 * c, 1.15 - 0.05 * sin(t * TAU * 2 - 0.5)), (0.05, -0.8, 0.5), (-0.5, 0.2, 0.85), 0.3))


def pose_wave(t):
    s = sin(t * TAU * 2)
    return dict(spine=(0, -0.03, 0.03), head=(0, -0.05, -0.08), hips=(0.01 * sin(t * TAU), 0),
                L=REST_HAND, R=((0.33 + 0.05 * s, -0.13, 1.56), (0.12 + 0.42 * s, -0.12, 1), (0, -1, -0.05), 0.08, 0.08))


def pose_point(t):
    s = sin(t * TAU)
    return dict(spine=(0.11 + 0.01 * s, -0.12, 0), head=(0.2, 0.1, 0), hips=(0, 0),
                L=REST_HAND, R=((0.15, -0.4 - 0.025 * sin(t * TAU * 2), 1.14 + 0.012 * s), (-0.15, -0.8, -0.55), (-0.6, 0.3, -0.7), 1.5, 0.05))


def pose_stir(t):
    a = t * TAU * 2
    return dict(spine=(0.1, 0.05 * sin(a), 0), head=(0.24, -0.06, 0.03 * sin(t * TAU)), hips=(0.006 * sin(a), 0),
                L=((0.2, -0.27, 1.02), (-0.4, -0.85, -0.1), (-0.8, 0.3, -0.5), 1.1), R=((0.07 + 0.06 * cos(a), -0.33 + 0.055 * sin(a), 1.1), (-0.35, -0.65, -0.5), (-0.7, 0.5, -0.3), 1.4))


def pose_chop(t):
    a = abs(sin(t * TAU * 1.0))
    return dict(spine=(0.14, 0, 0), head=(0.3, 0.02 * sin(t * TAU), 0), hips=(0, 0),
                L=((0.1, -0.33, 1.03), (-0.45, -0.8, -0.25), (-0.1, 0.35, -0.95), 0.9), R=((0.1, -0.31 - 0.025 * sin(t * TAU), 1.05 + 0.06 * a), (-0.1, -0.9, -0.28 + 0.3 * a), (-0.95, 0.1, -0.2), 1.45))


def pose_pasta(t):
    lift = 0.5 - 0.5 * cos(t * TAU)
    return dict(spine=(0.08 - 0.08 * lift, 0, 0), head=(0.18 - 0.3 * lift, -0.1 * lift, 0), hips=(0, 0),
                L=((0.19, -0.27, 1.05), (-0.45, -0.8, 0), (-0.6, 0.5, 0.5), 0.8), R=((0.11, -0.33, 1.1 + 0.34 * lift), (-0.35, -0.75, 0.1 + 0.35 * lift), (-0.75, 0.3, -0.45), 1.4))


def pose_pour(t):
    k = 0.5 - 0.5 * cos(t * TAU)
    k = k * k * (3 - 2 * k)
    return dict(spine=(0.1, 0.05, 0.02), head=(0.24, 0.05, 0), hips=(0, 0),
                L=((0.17, -0.28, 1.03), (-0.5, -0.8, 0), (-0.6, 0.5, 0.5), 0.9), R=((0.1, -0.32, 1.22 + 0.05 * k), (-0.65, -0.65, -0.15 - 0.4 * k), (-0.6, 0.6 - 0.3 * k, -0.2 - 0.6 * k), 1.35))


def pose_mix(t):
    a = t * TAU * 3
    return dict(spine=(0.1, 0.015 * sin(a), 0), head=(0.25, 0.03, 0), hips=(0, 0),
                L=((0.14, -0.3, 1.04), (-0.75, -0.55, 0.1), (-0.3, 0.5, 0.8), 0.8), R=((0.05 + 0.032 * cos(a), -0.31 + 0.032 * sin(a), 1.16), (-0.45, -0.55, -0.55), (-0.7, 0.5, -0.2), 1.4))


def pose_serve(t):
    s = sin(t * TAU)
    return dict(spine=(0.13 + 0.015 * s, 0, 0), head=(0.06, 0.03 * s, 0.05), hips=(0, 0),
                L=((0.2, -0.38 - 0.01 * s, 1.08 + 0.008 * s), (0.1, -0.97, 0.1), (-0.15, 0.1, 1), 0.12), R=((0.2, -0.38 - 0.01 * s, 1.08 + 0.008 * s), (0.1, -0.97, 0.1), (-0.15, 0.1, 1), 0.12))


def pose_celebrate(t):
    b = abs(sin(t * TAU))
    return dict(spine=(-0.06, 0.05 * sin(t * TAU), 0), head=(-0.12, 0, 0.06 * sin(t * TAU)), hips=(0, 0.018 * b),
                L=((0.32, -0.12, 1.66 + 0.05 * b), (0.25, -0.1, 1), (-0.2, -1, 0), 0.2 + 0.9 * (1 - b)), R=((0.32, -0.12, 1.66 + 0.05 * b), (0.25, -0.1, 1), (-0.2, -1, 0), 0.2 + 0.9 * (1 - b)))


CLIPS = {'idle': (pose_idle, 4), 'talk': (pose_talk, 4), 'wave': (pose_wave, 1.5), 'point': (pose_point, 3), 'stir': (pose_stir, 2.5), 'pasta': (pose_pasta, 3),
         'chop': (pose_chop, 0.75), 'pour': (pose_pour, 3), 'mix': (pose_mix, 1.5), 'serve': (pose_serve, 3), 'celebrate': (pose_celebrate, 1.25)}


def build_clips(rig):
    poser = Poser(rig)
    rig.animation_data_create()
    bpy.context.scene.render.fps = FPS
    for name, (pose, seconds) in CLIPS.items():
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        rig.animation_data.action = action
        frames = round(seconds * FPS)
        previous = {}
        for f in range(0, frames + 1, 2 if frames > 40 else 1):
            p = pose(f / frames)
            for b in rig.pose.bones:
                b.matrix_basis = Matrix()
            hx, hz = p['hips']
            hips = rig.pose.bones['hips']
            hips.location = hips.bone.matrix_local.to_3x3().inverted() @ Vector((hx, 0, hz))
            breath = 0.012 * sin(f / frames * TAU * max(1, round(seconds / 3)))
            pitch, yaw, roll = p['spine']
            poser.turn('spine', pitch * 0.5, yaw * 0.5, roll * 0.5)
            poser.turn('chest', pitch * 0.5 - breath, yaw * 0.5, roll * 0.5)
            hp, hy, hr = p['head']
            poser.turn('neck', hp * 0.4, hy * 0.4, hr * 0.4)
            poser.turn('head', hp * 0.6 + breath, hy * 0.6, hr * 0.6)
            bpy.context.view_layer.update()
            poser.arm('L', *p['L'])
            poser.arm('R', *p['R'])
            for b in rig.pose.bones:
                if b.name.startswith(('thigh', 'shin', 'foot')):
                    continue
                q = b.rotation_quaternion
                if b.name in previous and previous[b.name].dot(q) < 0:
                    q.negate()
                previous[b.name] = q.copy()
                b.keyframe_insert('rotation_quaternion', frame=f)
            hips.keyframe_insert('location', frame=f)
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, action)
        track.mute = True
    rig.animation_data.action = None


def main():
    reset()
    random.seed(7)
    body = build_body()
    face = build_face()
    mod = body.modifiers.new('light', 'DECIMATE')
    mod.ratio = 0.5
    select([body])
    bpy.ops.object.modifier_apply(modifier=mod.name)
    rig = build_rig([body, face])
    build_clips(rig)
    rig['note'] = 'TEMPORARY generic chef. Not a likeness of Luca Lattarini.'
    if '--preview' in sys.argv:
        clips = sys.argv[sys.argv.index('--preview') + 1:]
        for name in clips:
            rig.animation_data.action = bpy.data.actions[name]
            bpy.context.scene.frame_set(round(CLIPS[name][1] * FPS * 0.35))
            face.data.shape_keys.key_blocks['mouthOpen'].value = 0.8 if name == 'talk' else 0
            face.data.shape_keys.key_blocks['smile'].value = 0.7 if name in ('wave', 'celebrate', 'serve') else 0.2
            thumbnail([body], os.path.join(TMP, 'chef', f'{name}.webp'), 420, 24, (0.25, -1, 0.12), 1.0)
            head = bpy.data.objects.new('focus', bpy.data.meshes.new('focus'))
            head.data.from_pydata([(-0.1, -0.13, 1.54), (0.1, 0.0, 1.76)], [], [])
            bpy.context.scene.collection.objects.link(head)
            thumbnail([head], os.path.join(TMP, 'chef', f'{name}-face.webp'), 420, 24, (0.25, -1, 0.05), 1.0)
        return
    export_glb([rig, body, face], os.path.join(TMP, 'models', 'chef', 'temporary-chef.glb'), export_animations=True, export_animation_mode='NLA_TRACKS', export_morph=True, export_skins=True, export_extras=True, export_force_sampling=True, export_frame_step=2, export_optimize_animation_size=True)
    bpy.context.scene.frame_set(0)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(TMP, 'chef.blend'))
    face.data.shape_keys.key_blocks['smile'].value = 0.4
    thumbnail([body], os.path.join(OUT, 'thumbs', 'chef.webp'), 384, 48, (0.2, -1, 0.1), 1.35)
    print('BUILT chef', len(body.data.vertices), 'body vertices')


main()
