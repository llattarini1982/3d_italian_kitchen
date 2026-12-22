"""Builds the ingredient, tool and cookware library for the WebAR kitchen.

  blender -b --factory-startup -P scripts/blender/build_library.py            # everything
  blender -b --factory-startup -P scripts/blender/build_library.py -- pan egg # only these

Writes public/webar-assets/models/<folder>/<id>.glb, public/webar-assets/thumbs/<id>.webp and src/webar/manifest.json
(measured sizes and triangle counts, which src/webar/assets.ts reads).
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403

FULL = lambda p: 1.0  # noqa: E731


# ---------------------------------------------------------------- shared materials

def steel(name='steel', brushed=(4, 4, 260), base='#c9c8c4', rough=0.24):
    s = Shader(name)
    lines = s.noise(brushed, detail=3)
    smudge = s.noise(22, detail=5)
    r = s.math('ADD', s.math('MULTIPLY', lines, 0.16), s.math('MULTIPLY', smudge, 0.2))
    return s.done(s.mix(smudge, base, '#b1afa9'), s.math('ADD', r, rough - 0.16), 1.0, lines, 0.00012)


def wood(name, light, dark, grain=(9, 150, 150), rough=0.55):
    s = Shader(name)
    rings = s.noise(grain, detail=6, rough=0.62, distort=0.7)
    fine = s.noise((grain[0] * 4, grain[1] * 4, grain[2] * 4), detail=3)
    color = s.mix(s.ramp(rings, (0.3, 0.0), (0.68, 1.0)), dark, light)
    color = s.mix(s.math('MULTIPLY', fine, 0.35), color, dark)
    return s.done(color, s.math('ADD', s.math('MULTIPLY', fine, 0.25), rough - 0.12), 0, rings, 0.0005)


def glaze(name, base='#f4efe4', warm='#e4d8c3', rough=0.18, speck=0.0):
    s = Shader(name)
    drift = s.noise(16, detail=4)
    color = s.mix(s.ramp(drift, (0.35, 0.0), (0.75, 1.0)), base, warm)
    if speck:
        dots = s.ramp(s.cells(330), (0.0, 1.0), (0.2, 0.0))
        color = s.mix(s.math('MULTIPLY', dots, speck), color, '#6d5236')
    return s.done(color, s.math('ADD', s.math('MULTIPLY', drift, 0.12), rough - 0.04), 0, drift, 0.0009)


def plain(name, color, rough=0.5, metal=0.0, grit=0.0):
    s = Shader(name)
    n = s.noise(260, detail=3)
    return s.done(s.mix(s.math('MULTIPLY', n, 0.22), color, '#1a1613'), s.math('ADD', s.math('MULTIPLY', n, 0.14), rough - 0.07), metal, n if grit else None, grit or 0.001)


def meat(name, cooked=False, freq=(16, 16, 95), local_scale=1.0):
    """Layers of fat and lean, as they run through a real pork jowl."""
    s = Shader(name)
    f = tuple(v * local_scale for v in freq)
    layers = s.noise(f, detail=5, rough=0.5, distort=0.35)
    fibre = s.noise((120, 260, 300), detail=4)
    if cooked:
        fat = s.mix(fibre, '#e0a24f', '#b56a26')
        lean = s.mix(fibre, '#8d3518', '#5a1c0d')
    else:
        fat = s.mix(fibre, '#f6e6d9', '#eccfbd')
        lean = s.mix(fibre, '#b8443d', '#87262a')
    mask = s.ramp(layers, (0.5, 0.0), (0.57, 1.0))
    color = s.mix(mask, fat, lean)
    if cooked:
        burnt = s.ramp(s.noise(70, detail=5), (0.52, 0.0), (0.75, 0.75))
        color = s.mix(burnt, color, '#3d1608')
    gloss = s.math('ADD', s.math('MULTIPLY', fibre, 0.25), 0.2 if cooked else 0.27)
    height = s.math('ADD', s.math('MULTIPLY', layers, 0.6), s.math('MULTIPLY', fibre, 0.6))
    return s.done(color, gloss, 0, height, 0.0014 if cooked else 0.0009)


def noodle_curve(turns, r0, r1, z0, z1, seed, points=34, squash=1.0):
    """One long strand coiling loosely through a nest."""
    rnd = random.Random(seed)
    phase, off = rnd.uniform(0, 6.28), Vector((rnd.uniform(-9, 9), rnd.uniform(-9, 9), rnd.uniform(-9, 9)))
    cx, cy = rnd.uniform(-1, 1) * r0 * 0.5, rnd.uniform(-1, 1) * r0 * 0.5
    out = []
    for i in range(points):
        t = i / (points - 1)
        a = phase + turns * 2 * math.pi * t
        n = noise.noise_vector(Vector((t * 2.6, seed * 0.37, 0)) + off)
        r = r0 + (r1 - r0) * (0.5 + 0.5 * math.sin(t * 5 + phase)) + n.x * r1 * 0.22
        z = z0 + (z1 - z0) * (0.5 + 0.75 * n.z) * (1 - 0.55 * (abs(r) / r1) ** 2)
        out.append((cx + r * math.cos(a), cy + r * math.sin(a) * squash, max(0.0014, z)))
    return out


def nest(parts, strands, radius, height, thickness, hue, seed=1, sides=6, points=34):
    def shade(p):
        rim = min(1, math.hypot(p.x, p.y) / radius)
        depth = p.z / (height * (1 - 0.45 * rim * rim))
        return 0.2 + 0.85 * max(0, min(1, depth)) ** 0.8
    for i in range(strands):
        level = i / strands
        curve = noodle_curve(random.uniform(1.0, 1.9), radius * 0.16, radius * (0.98 - 0.32 * level), height * level * 0.72, height * (0.3 + 0.75 * level), seed * 100 + i, points)
        parts.strand(curve, thickness * random.uniform(0.92, 1.08), hue(), shade, sides=sides)


def dish(name='dish', radius=0.036, height=0.02):
    """The little pinch bowl that spices are served in."""
    profile = [(0, 0), (radius * 0.55, 0), (radius * 0.6, 0.002), (radius * 0.9, height * 0.5), (radius, height), (radius * 0.985, height + 0.0012),
               (radius * 0.95, height), (radius * 0.84, height * 0.55), (radius * 0.55, 0.005), (0, 0.004)]
    return lathe(profile, name, glaze('dish', '#f3ede2', '#dfd0b8', speck=0.5), 36)


def mound(parts, count, radius, height, size, hue, floor=0.005, rough=0.3, subdiv=1):
    """Grains heaped in a cone, denser to the middle."""
    for _ in range(count):
        r = radius * math.sqrt(random.random())
        a = random.uniform(0, 6.283)
        top = height * (1 - (r / radius) ** 1.6)
        z = floor + top * random.random() ** 0.35
        k = random.uniform(0.65, 1.25)
        m = Matrix.Translation((r * math.cos(a), r * math.sin(a), z)) @ Matrix.Rotation(random.uniform(0, 6.28), 4, Vector((random.random(), random.random(), 1)).normalized())
        depth = (z - floor) / max(1e-5, top)
        parts.chunk(m, [s * k for s in size], hue(), lambda p, d=depth: 0.35 + 0.65 * d, rough, subdiv)


# ---------------------------------------------------------------- ingredients

def spaghetti_dry():
    parts = Strands()
    for i in range(130):
        a, r = random.uniform(0, 6.283), 0.0165 * math.sqrt(random.random())
        x, y = r * math.cos(a), r * math.sin(a)
        slip, flare = random.uniform(-0.005, 0.005), random.uniform(1.0, 1.7)
        bow = random.uniform(-0.0016, 0.0016)
        pts = []
        for k in range(7):
            t = k / 6 * 2 - 1
            spread = 1 + (flare - 1) * abs(t) ** 1.6
            pts.append((t * 0.129 + slip, y * spread + bow * (1 - t * t), 0.0175 + x * spread + bow * (1 - t * t)))
        light = 0.45 + 0.55 * (r / 0.0165)
        hue = random.random()
        parts.strand(pts, 0.00095, hue, lambda p, s=light: s, sides=5)
    # Kitchen twine around the middle, with a small bow.
    for turn in range(3):
        ring = [((turn - 1) * 0.0022 + 0.0006 * math.sin(k), 0.0176 * math.cos(k / 16 * 6.283), 0.0178 + 0.0176 * math.sin(k / 16 * 6.283)) for k in range(17)]
        parts.strand(ring, 0.0011, 0.5, FULL, sides=5)
    obj = parts.build('spaghetti-dry', ['#e2b04a', '#eac063', '#f0cd7a', '#dca743', '#e8bc5c'], rough=0.55)
    return [obj]


def spaghetti_cooked():
    parts = Strands()
    nest(parts, 92, 0.082, 0.05, 0.0017, random.random, seed=3, sides=5, points=38)
    return [parts.build('spaghetti-cooked', ['#ecca7e', '#f3d997', '#f0d28a', '#f6e0a6'], rough=0.3, dark=0.42)]


def egg_profile(n=18, r=0.0222, h=0.057):
    out = []
    for i in range(n + 1):
        t = i / n
        a = math.pi * t
        width = r * math.sin(a) * (1 + 0.13 * math.cos(a))
        out.append((max(0, width) if 0 < i < n else 0, h / 2 * (1 - math.cos(a))))
    return out


def shell_material():
    s = Shader('shell')
    tone = s.noise(28, detail=3)
    color = s.mix(tone, '#d9a074', '#c98a5e')
    dots = s.ramp(s.cells(420), (0.0, 1.0), (0.16, 0.0))
    color = s.mix(s.math('MULTIPLY', dots, s.ramp(s.noise(60), (0.45, 0.0), (0.6, 0.6))), color, '#8a5230')
    return s.done(color, 0.48, 0, s.cells(900), 0.00012)


def egg():
    # Lying on its side, as an egg does.
    obj = lathe(egg_profile(), 'egg', shell_material(), 28, 80)
    obj.location = (0.0285, 0, 0.0232)
    obj.rotation_euler = (0, math.radians(-90), 0)
    return [bake(apply(obj), 256, ao=0)]


def egg_cracked():
    halves = []
    rnd = random.Random(5)
    inside = plain('membrane', '#f7f0e6', 0.35)
    for side in (0, 1):
        profile = [p for p in egg_profile(26) if p[1] <= 0.031]
        seg = 40
        obj = lathe(profile, f'half{side}', shell_material(), seg, 80)
        mesh = obj.data
        top = max(v.co.z for v in mesh.vertices)
        for v in mesh.vertices:  # Jagged break line
            if v.co.z > top - 1e-5:
                v.co.z += rnd.uniform(-0.0055, 0.0035)
        mesh.materials.append(inside)
        mod = obj.modifiers.new('wall', 'SOLIDIFY')
        mod.thickness, mod.offset, mod.material_offset = 0.0007, -1, 1
        apply(obj)
        place(obj, ((-0.026, 0.004, 0.0) if side == 0 else (0.027, -0.004, 0.004)), (math.radians(16 if side else -10), math.radians(-24 if side else 14), side * 2.0))
        halves.append(obj)
    obj = join(halves, 'egg-cracked')
    lo, _ = bounds([obj])
    return [bake(place(obj, (0, 0, -lo.z)), 512, ao=0.02)]


def yolk_material():
    s = Shader('yolk')
    n = s.noise(40, detail=3)
    return s.done(s.mix(n, '#f59a0c', '#ee8204'), 0.09, 0, n, 0.0003)


def egg_yolks():
    objs = []
    for i, (x, y) in enumerate(((-0.019, 0.012), (0.018, 0.016), (-0.008, -0.019), (0.024, -0.016))):
        yolk = ball(0.0178, f'yolk{i}', yolk_material(), (1, 1, 0.62), 28, 16)
        wobble(yolk, 0.0009, 60, i)
        for v in yolk.data.vertices:  # Sits flat, bulging at the bottom like a real yolk
            if v.co.z < -0.004:
                v.co.z = -0.004 + (v.co.z + 0.004) * 0.35
        objs.append(place(yolk, (x, y, 0.0066)))
    obj = bake(join(objs, 'egg-yolks'), 256, ao=0.01)
    white = lathe([(0.049, 0.0004), (0.047, 0.0032), (0.036, 0.0045), (0, 0.0048)], 'egg-white', clear_material('egg-white', '#f7e7b4', 0.42, 0.05), 40, 80)
    for v in white.data.vertices:
        k = 1 + 0.16 * noise.noise(Vector((v.co.x * 30, v.co.y * 30, 2)))
        v.co.x *= k
        v.co.y *= k
    return [obj, white]


def guanciale_block():
    """A cut piece of cured jowl: tapered, skin below, pepper crust above."""
    raw, rind = meat('meat'), None
    s = Shader('pepper-crust')
    bits = s.cell_color(480)
    color = s.ramp(bits, (0.0, '#2a1a12'), (0.45, '#5b3620'), (0.75, '#96603a'), (1.0, '#1b110c'))
    crust = s.done(color, 0.75, 0, s.cells(420), 0.0022)
    s = Shader('skin')
    rind = s.done(s.mix(s.noise(45), '#b87d45', '#8b5429'), 0.42, 0, s.noise(180), 0.0009)
    obj = box((0.17, 0.085, 0.052), 'guanciale-block', raw, 0.009, 3, cuts=5)
    obj.data.materials.append(crust)
    obj.data.materials.append(rind)
    for v in obj.data.vertices:
        taper = 1 - 0.32 * max(0, v.co.x / 0.17 + 0.5) ** 1.5
        v.co.y *= taper
        v.co.z = (v.co.z + 0.026) * (1 - 0.2 * (v.co.x / 0.17 + 0.5)) - 0.026
    subdivide(obj, 1)
    wobble(obj, 0.0045, 26, 2)
    for poly in obj.data.polygons:
        if poly.normal.z > 0.72:
            poly.material_index = 1
        elif poly.normal.z < -0.6 or poly.normal.x > 0.8:
            poly.material_index = 2
    lo, _ = bounds([obj])
    return [bake(place(obj, (0, 0, -lo.z)), 1024, ao=0.02)]


def lardons(name, cooked, count, spread, height, seed):
    rnd = random.Random(seed)
    mat = meat(name + '-meat', cooked, local_scale=1.7)
    objs = []
    for i in range(count):
        length = rnd.uniform(0.022, 0.034) * (0.8 if cooked else 1)
        w, h = rnd.uniform(0.0065, 0.009), rnd.uniform(0.0085, 0.012)
        if cooked:
            w, h = w * 0.78, h * 0.72
        piece = box((length, w, h), f'{name}{i}', mat, 0.0011, 1, cuts=2)
        tag_local(piece, (rnd.uniform(-3, 3), rnd.uniform(-3, 3), rnd.uniform(-3, 3)))
        curl = rnd.uniform(-1, 1) * (0.012 if cooked else 0.003)
        for v in piece.data.vertices:
            v.co.z += curl * (v.co.x / length) ** 2 * 2
        wobble(piece, 0.0022 if cooked else 0.0011, 130, i)
        a, r = rnd.uniform(0, 6.283), spread * math.sqrt(rnd.random())
        layer = height * (1 - (r / spread) ** 1.5) * rnd.random()
        place(piece, (r * math.cos(a), r * math.sin(a), h / 2 + layer), (rnd.uniform(-0.35, 0.35), rnd.uniform(-0.35, 0.35), rnd.uniform(0, 6.283)))
        objs.append(piece)
    obj = join(objs, name)
    for v in obj.data.vertices:
        v.co.z = max(0.0002, v.co.z)
    return obj


def guanciale_diced():
    return [bake(lardons('guanciale-diced', False, 40, 0.052, 0.022, 11), 1024, ao=0.012)]


def guanciale_crispy():
    obj = bake(lardons('guanciale-crispy', True, 40, 0.074, 0.008, 23), 1024, ao=0.012)
    fat = lathe([(0.092, 0.0003), (0.09, 0.0016), (0, 0.002)], 'rendered-fat', clear_material('rendered-fat', '#e8b04a', 0.42, 0.04), 40, 80)
    for v in fat.data.vertices:
        k = 1 + 0.12 * noise.noise(Vector((v.co.x * 22, v.co.y * 22, 7)))
        v.co.x *= k
        v.co.y *= k
    return [obj, fat]


def pecorino_wedge():
    s = Shader('paste')
    grain, drift, r = s.cells(210), s.noise(34, detail=5), s.noise(60, detail=6)
    color = s.mix(s.ramp(drift, (0.3, 0.0), (0.72, 1.0)), '#f7edcf', '#ead8a6')
    color = s.mix(s.ramp(s.noise(150, detail=5), (0.62, 0.0), (0.72, 0.5)), color, '#cfb275')
    # The rind is picked per texel from the undeformed shape, so its edge stays clean.
    x, y, z = s.axis('X'), s.axis('Y'), s.axis('Z')
    edge = s.math('MULTIPLY', s.math('SUBTRACT', r, 0.5), 0.0016)
    out = s.math('ADD', s.math('SQRT', s.math('ADD', s.math('POWER', x, 2.0), s.math('POWER', y, 2.0))), edge)
    rind = s.math('MAXIMUM', s.math('GREATER_THAN', out, 0.1222), s.math('MAXIMUM', s.math('GREATER_THAN', s.math('ADD', z, edge), 0.0752), s.math('LESS_THAN', z, 0.0024)))
    paste = s.done(s.mix(rind, color, s.mix(r, '#2b231c', '#4b3a28')), s.math('ADD', s.math('MULTIPLY', drift, 0.2), 0.5), 0, s.math('ADD', grain, drift), 0.0016)
    n, radius, height, sweep = 14, 0.125, 0.078, math.radians(38)
    outline = [(0.012, 0)] + [(radius * math.cos(-sweep / 2 + sweep * i / n), radius * math.sin(-sweep / 2 + sweep * i / n)) for i in range(n + 1)]
    obj = prism(outline, height, 'pecorino-wedge', paste, 0.0022, 2)
    # Even quads so the crumbly surface has something to push on.
    mod = obj.modifiers.new('remesh', 'REMESH')
    mod.mode, mod.voxel_size, mod.use_smooth_shade = 'VOXEL', 0.0034, True
    apply(obj)
    tag_local(obj)
    obj.data.materials.clear()
    obj.data.materials.append(paste)
    wobble(obj, 0.0026, 70, 4)
    wobble(obj, 0.0014, 210, 5)
    mod = obj.modifiers.new('light', 'DECIMATE')
    mod.ratio = 0.42
    apply(obj)
    lo, hi = bounds([obj])
    obj = place(obj, (-(lo.x + hi.x) / 2, 0, -lo.z))
    return [bake(smooth(obj, 50), 1024, ao=0.012)]


def shreds(parts, count, radius, height, floor, hue=random.random, long=0.011):
    for _ in range(count):
        r, a = radius * math.sqrt(random.random()), random.uniform(0, 6.283)
        top = height * (1 - (r / radius) ** 1.7)
        z = floor + top * random.random() ** 0.4
        half, turn, tilt = random.uniform(0.35, 0.5) * long, random.uniform(0, 6.283), random.uniform(-0.5, 0.5)
        curl = random.uniform(-0.0022, 0.0022)
        pts = []
        for k in range(5):
            t = k / 4 * 2 - 1
            pts.append((r * math.cos(a) + math.cos(turn) * half * t, r * math.sin(a) + math.sin(turn) * half * t, z + tilt * half * t + curl * (1 - t * t)))
        light = 0.35 + 0.65 * (z - floor) / max(1e-5, top)
        parts.strand(pts, lambda t: 0.00115 * (1 - 0.6 * abs(t * 2 - 1) ** 3), hue(), lambda p, s=light: s, sides=4, flat=0.45)


def pecorino_grated():
    parts = Strands()
    base = [(0.044 * math.cos(i / 20 * 6.283) * k, 0.044 * math.sin(i / 20 * 6.283) * k, 0.0205 * (1 - k ** 1.7)) for k in (1, 0.7, 0.4, 0.1) for i in range(20)]
    parts.add([Vector(p) for p in base], [(r * 20 + i, r * 20 + (i + 1) % 20, r * 20 + 20 + (i + 1) % 20, r * 20 + 20 + i) for r in range(3) for i in range(20)] + [tuple(range(60, 80))], [(0.4, 0.3)] * 80)
    shreds(parts, 560, 0.046, 0.026, 0.0008, long=0.013)
    return [parts.build('pecorino-grated', ['#f7eed3', '#f2e3b9', '#fbf5e3', '#ead8a6'], rough=0.7, dark=0.55)]


PEPPER = ['#17110d', '#2c1f17', '#4a3526', '#6d5138', '#a58a64']


def peppercorns():
    parts = Strands()
    mound(parts, 95, 0.0265, 0.009, (0.0026, 0.0026, 0.0025), lambda: random.uniform(0, 0.5), 0.0075, 0.17)
    return [bake(dish('dish'), 256, ao=0.02), parts.build('peppercorns', PEPPER, rough=0.72, dark=0.45)]


def pepper_ground():
    parts = Strands()
    mound(parts, 620, 0.0275, 0.011, (0.001, 0.0008, 0.0006), lambda: random.random() ** 1.4, 0.0065, 0.4, 0 or 1)
    return [bake(dish('dish'), 256, ao=0.02), parts.build('pepper-ground', PEPPER, rough=0.85, dark=0.5, angle=20)]


def salt():
    parts = Strands()
    mound(parts, 480, 0.0275, 0.012, (0.0014, 0.0012, 0.001), random.random, 0.0065, 0.35)
    return [bake(dish('dish'), 256, ao=0.02), parts.build('salt', ['#ffffff', '#f4f4f1', '#e9ebea'], rough=0.35, dark=0.7, angle=10)]


def pasta_water():
    """A disc of cloudy, starchy water. The scene scales it to fill the pot or the measuring cup."""
    pts = [(0, 0.004), (0.03, 0.0042), (0.07, 0.0038), (0.098, 0.004), (0.1, 0.0052), (0.1, 0.0)]
    obj = lathe(pts, 'pasta-water', clear_material('pasta-water', '#e9e2c6', 0.62, 0.05), 44, 60)
    for v in obj.data.vertices:
        if 0.003 < v.co.z < 0.005:
            v.co.z += 0.0012 * noise.noise(Vector((v.co.x * 60, v.co.y * 60, 1)))
    return [obj]


def egg_cheese_mix():
    s = Shader('cream')
    drift = s.noise(26, detail=5)
    color = s.mix(s.ramp(drift, (0.3, 0.0), (0.7, 1.0)), '#f7cf62', '#eeb02f')
    curds = s.ramp(s.noise(210, detail=4), (0.55, 0.0), (0.64, 0.7))
    color = s.mix(curds, color, '#fbeab4')
    specks = s.ramp(s.cells(190), (0.0, 1.0), (0.13, 1.0), (0.17, 0.0))
    color = s.mix(s.math('MULTIPLY', specks, s.ramp(s.cell_color(190), (0.55, 0.0), (0.56, 1.0))), color, '#21160f')
    mat = s.done(color, 0.2, 0, s.math('ADD', drift, s.math('MULTIPLY', curds, 0.5)), 0.0016)
    profile = [(0.0, 0.0)] + [(0.078 * i / 22, 0.0) for i in range(1, 23)] + [(0.08, -0.004)]
    obj = lathe(profile, 'egg-cheese-mix', mat, 64, 80)
    for v in obj.data.vertices:  # Ridges the whisk leaves behind
        r, a = math.hypot(v.co.x, v.co.y), math.atan2(v.co.y, v.co.x)
        if r < 0.0785:
            v.co.z = 0.004 + 0.0019 * math.sin(r * 620 - a * 1.0) * math.sin(math.pi * r / 0.079) + 0.003 * (r / 0.079) ** 4
    tag_local(obj)
    fix_normals(obj.data)
    return [bake(obj, 512, ao=0.01)]


def carbonara_finished():
    random.seed(77)
    parts = Strands()
    nest(parts, 96, 0.075, 0.058, 0.0018, lambda: random.uniform(0.0, 0.3), seed=9, sides=5, points=38)

    def top(r):
        return 0.05 * (1 - 0.5 * (r / 0.08) ** 2)

    # Pecorino and pepper over the top.
    for _ in range(170):
        r, a = 0.066 * math.sqrt(random.random()), random.uniform(0, 6.283)
        z, turn, half = top(r) + random.uniform(-0.003, 0.004), random.uniform(0, 6.283), random.uniform(0.003, 0.006)
        pts = [(r * math.cos(a) + math.cos(turn) * half * t, r * math.sin(a) + math.sin(turn) * half * t, z + 0.0012 * (1 - t * t)) for t in (-1, -0.4, 0.4, 1)]
        parts.strand(pts, 0.00065, random.uniform(0.45, 0.6), FULL, sides=4, flat=0.5)
    for _ in range(190):
        r, a, k = 0.06 * math.sqrt(random.random()), random.uniform(0, 6.283), random.uniform(0.5, 1.2)
        m = Matrix.Translation((r * math.cos(a), r * math.sin(a), top(r) + random.uniform(-0.002, 0.003)))
        parts.chunk(m, (0.001 * k, 0.0008 * k, 0.0006 * k), random.uniform(0.9, 1.0), FULL, 0.4)
    pasta = parts.build('carbonara-pasta', ['#edc25c', '#f4d57e', '#f8e29c', '#fbf4dd', '#fdf8ea', '#6d5138', '#1c1410'], rough=[0.2, 0.18, 0.2, 0.6, 0.65, 0.8, 0.8], dark=0.42)
    bits = lardons('carbonara-guanciale', True, 26, 0.064, 0.001, 31)
    # Lift each strip onto the pasta it lies on.
    bm = bmesh.new()
    bm.from_mesh(bits.data)
    seen = set()
    for start in bm.verts:
        if start in seen:
            continue
        stack, island = [start], []
        seen.add(start)
        while stack:
            v = stack.pop()
            island.append(v)
            for e in v.link_edges:
                o = e.other_vert(v)
                if o not in seen:
                    seen.add(o)
                    stack.append(o)
        c = sum((v.co for v in island), Vector()) / len(island)
        for v in island:
            v.co.z += top(math.hypot(c.x, c.y)) - 0.002
    bm.to_mesh(bits.data)
    bm.free()
    return [pasta, bake(bits, 512, ao=0.012)]


# ---------------------------------------------------------------- cookware and tools

def handle_loop(width, out, z, name, mat, radius=0.0042):
    """A riveted side handle, on the +X side of a pot of the given radius (`out`)."""
    pts = catmull([(out - 0.002, -width / 2, z), (out + 0.018, -width / 2 * 0.96, z + 0.002), (out + 0.032, -width / 4, z + 0.004), (out + 0.032, width / 4, z + 0.004), (out + 0.018, width / 2 * 0.96, z + 0.002), (out - 0.002, width / 2, z)], 5)
    return tube(pts, radius, name, mat, 10, 0.7)


def pasta_pot():
    r, h = 0.115, 0.15
    mat = steel()
    body = lathe([(0, 0), (r - 0.008, 0), (r - 0.002, 0.002), (r, 0.008), (r, h - 0.004), (r + 0.004, h - 0.001), (r + 0.004, h + 0.001), (r - 0.002, h), (r - 0.003, h - 0.006), (r - 0.003, 0.012), (r - 0.012, 0.005), (0, 0.004)], 'pot', mat, 56)
    handles = []
    for side in (0, 1):
        obj = handle_loop(0.085, r, h * 0.78, f'handle{side}', mat)
        rivets = [place(ball(0.005, 'rivet', mat, (0.5, 1, 1), 10, 6), (r + 0.0015, y, h * 0.78)) for y in (-0.043, 0.043)]
        handles.append(place(join([obj] + rivets, f'handle{side}'), rot=(0, 0, math.pi * side)))
    return [bake(join([body] + handles, 'pasta-pot'), 512, ao=0.05)]


def pot_lid():
    mat = steel()
    dome = lathe([(0.118, 0.0), (0.119, 0.003), (0.112, 0.006), (0.09, 0.014), (0.05, 0.022), (0, 0.025)], 'lid', mat, 56, 50)
    mod = dome.modifiers.new('wall', 'SOLIDIFY')
    mod.thickness = 0.0012
    apply(dome)
    knob = lathe([(0, 0.024), (0.008, 0.024), (0.006, 0.034), (0.014, 0.041), (0.016, 0.047), (0.012, 0.052), (0, 0.053)], 'knob', plain('black', '#1c1a19', 0.38), 24)
    return [bake(join([dome, knob], 'pot-lid'), 512, ao=0.03)]


def frying_pan():
    s = Shader('nonstick')
    n = s.noise(520, detail=2)
    rings = s.noise((3, 3, 3), detail=2)
    coat = s.done(s.mix(n, '#1c1b1b', '#2b2928'), s.math('ADD', s.math('MULTIPLY', rings, 0.2), 0.32), 0.15, n, 0.00025)
    r = 0.14
    body = lathe([(0, 0), (0.098, 0), (0.104, 0.002), (0.124, 0.022), (r, 0.046), (r + 0.002, 0.048), (r - 0.002, 0.049), (0.121, 0.025), (0.101, 0.0055), (0.096, 0.0035), (0, 0.0035)], 'pan', coat, 60)
    metal = steel(brushed=(4, 260, 260))
    neck = tube(catmull([(r * 0.92, 0, 0.032), (r + 0.025, 0, 0.047), (r + 0.06, 0, 0.058)], 5), 0.0075, 'neck', metal, 10, 1.7)
    grip = tube(catmull([(r + 0.052, 0, 0.0565), (r + 0.09, 0, 0.066), (r + 0.15, 0, 0.074), (r + 0.205, 0, 0.076)], 5), lambda t: 0.0085 + 0.0022 * math.sin(math.pi * t) + 0.001 * t, 'grip', plain('grip', '#191716', 0.5, 0, 0.0003), 12, 1.45)
    rivets = [place(ball(0.0045, 'rivet', metal, (1, 1, 0.5), 10, 6), (r * 0.86, y, 0.03), (0, -0.9, 0)) for y in (-0.011, 0.011)]
    return [bake(join([body, neck, grip] + rivets, 'frying-pan'), 512, ao=0.05)]


def chopping_board():
    s = Shader('olive')
    grain = s.noise((7, 62, 62), detail=7, rough=0.6, distort=1.3)
    fine = s.noise((30, 420, 420), detail=3)
    color = s.ramp(grain, (0.28, '#6d4322'), (0.45, '#a9753f'), (0.58, '#c4925a'), (0.75, '#dab37c'))
    color = s.mix(s.math('MULTIPLY', fine, 0.3), color, '#5d3a1d')
    cuts = s.ramp(s.noise((260, 5, 5), detail=2, distort=0.5), (0.68, 0.0), (0.7, 0.35))
    color = s.mix(cuts, color, '#e5c99a')
    mat = s.done(color, s.math('ADD', s.math('MULTIPLY', fine, 0.2), 0.42), 0, s.math('ADD', grain, fine), 0.0005)
    body = rounded_rect(0.34, 0.22, 0.026, 6)
    neck = [(0.17 + 0.075 + 0.02 * math.cos(a), 0.02 * math.sin(a)) for a in [math.radians(-90 + 180 * i / 8) for i in range(9)]]
    # Splice a paddle handle into the right side of the outline.
    right_top, right_bottom = body[0], body[-1]
    outline = body[1:-1] + [right_bottom, (0.17, -0.04), (0.178, -0.024)] + neck + [(0.178, 0.024), (0.17, 0.04), right_top]
    obj = prism(outline, 0.02, 'chopping-board', mat, 0.0035, 3)
    cutter = lathe([(0, -0.01), (0.008, -0.01), (0.008, 0.03), (0, 0.03)], 'hole', mat, 24)
    cutter.location.x = 0.247
    mod = obj.modifiers.new('hole', 'BOOLEAN')
    mod.object, mod.operation = cutter, 'DIFFERENCE'
    apply(obj)
    bpy.data.objects.remove(cutter)
    tag_local(obj)
    return [bake(place(smooth(obj, 40), (-0.03, 0, 0)), 1024, ao=0.02)]


def chef_knife():
    """Lies flat along X, edge towards -Y."""
    s = Shader('blade')
    lines = s.noise((3, 340, 3), detail=3)
    bevel = s.ramp(s.math('MULTIPLY', s.math('ADD', s.axis('Y'), 0.03), 30.0), (0.18, 1.0), (0.3, 0.0))
    blade_mat = s.done(s.mix(bevel, '#bcbbb8', '#e9e8e5'), s.math('ADD', s.math('MULTIPLY', lines, 0.22), 0.14), 1.0, lines, 0.00008)
    top, bottom = [], []
    for i in range(17):
        t = i / 16
        x = t * 0.205
        top.append((x, 0.021 - 0.016 * t ** 2.6))
        bottom.append((x, -0.024 + 0.029 * t ** 3.0))
    outline = bottom + top[::-1][1:] if abs(top[-1][1] - bottom[-1][1]) < 1e-6 else bottom + top[::-1]
    blade = prism(outline, 0.0022, 'blade', blade_mat, 0)
    for v in blade.data.vertices:  # Ground edge
        near = min(range(17), key=lambda i: abs(bottom[i][0] - v.co.x))
        if abs(v.co.y - bottom[near][1]) < 1e-5:
            v.co.z = 0.0011
    handle_mat = wood('handle', '#5a3524', '#24130c', (14, 260, 260), 0.42)
    grip = tube(catmull([(-0.004, 0.006, 0.0085), (-0.03, 0.005, 0.0085), (-0.075, 0.003, 0.0085), (-0.112, -0.002, 0.0085), (-0.124, -0.006, 0.0085)], 5), lambda t: 0.0125 + 0.0025 * math.sin(math.pi * t * 1.3) ** 2, 'grip', handle_mat, 14, 0.62)
    # tube() orients by its first tangent; make sure the wide side lies in the XY plane.
    lo, hi = bounds([grip])
    if hi.z - lo.z > hi.y - lo.y:
        grip = place(grip, (0, 0.006 + 0.0085 * 0, 0), (math.radians(90), 0, 0))
        lo, hi = bounds([grip])
        grip = place(grip, (0, -(lo.y + hi.y) / 2 + 0.002, -(lo.z + hi.z) / 2 + 0.0085))
    metal = steel()
    bolster = place(box((0.012, 0.028, 0.015), 'bolster', metal, 0.003), (0.0, 0.002, 0.0085))
    rivets = [place(ball(0.0028, 'rivet', metal, (1, 1, 0.4), 10, 6), (x, 0.003, 0.0168)) for x in (-0.03, -0.062, -0.094)]
    blade.location.z = 0.0074
    apply(blade)
    obj = join([blade, grip, bolster] + rivets, 'chef-knife')
    lo, hi = bounds([obj])
    return [bake(place(obj, (-(lo.x + hi.x) / 2, 0, -lo.z)), 512, ao=0.008)]


def mixing_bowl():
    r, h = 0.115, 0.085
    s = Shader('stoneware')
    drift = s.noise(18, detail=5)
    band = s.ramp(s.math('MULTIPLY', s.axis('Z'), 10.0), (0.7, 0.0), (0.76, 1.0))
    base = s.mix(drift, '#f3ece0', '#e2d5bf')
    dots = s.ramp(s.cells(260), (0.0, 1.0), (0.18, 0.0))
    base = s.mix(s.math('MULTIPLY', dots, 0.45), base, '#7a5a3a')
    mat = s.done(s.mix(band, base, '#a9573b'), s.math('ADD', s.math('MULTIPLY', drift, 0.14), 0.15), 0, drift, 0.0014)
    obj = lathe([(0, 0.004), (0.045, 0.004), (0.047, 0), (0.054, 0), (0.056, 0.007), (0.082, 0.022), (0.105, 0.052), (r, h - 0.003), (r - 0.001, h), (r - 0.006, h - 0.001), (0.099, 0.054), (0.076, 0.027), (0.045, 0.013), (0, 0.0115)], 'mixing-bowl', mat, 60)
    return [bake(obj, 512, ao=0.05)]


def whisk():
    metal = steel(brushed=(4, 4, 90))
    objs = []
    for i in range(6):
        w = 0.031 - 0.0016 * i
        loop = catmull([(0.002, 0, 0.115), (w * 0.62, 0, 0.082), (w, 0, 0.036), (w * 0.62, 0, 0.007), (0, 0, 0.0011), (-w * 0.62, 0, 0.007), (-w, 0, 0.036), (-w * 0.62, 0, 0.082), (-0.002, 0, 0.115)], 4)
        objs.append(place(tube(loop, 0.0009, f'wire{i}', metal, 6), rot=(0, 0, math.pi * i / 6)))
    grip = lathe([(0, 0.112), (0.0062, 0.112), (0.0072, 0.118), (0.0066, 0.135), (0.0085, 0.18), (0.0092, 0.215), (0.0078, 0.236), (0.0045, 0.243), (0, 0.244)], 'grip', metal, 20)
    return [bake(join(objs + [grip], 'whisk'), 512, ao=0, normal=False)]


def pasta_tongs():
    metal = steel(brushed=(260, 4, 4))
    arms = []
    for side in (-1, 1):
        arm = tube(catmull([(0, side * 0.004, 0.006), (0.05, side * 0.012, 0.006), (0.14, side * 0.021, 0.006), (0.2, side * 0.017, 0.006)], 5), lambda t: 0.0065 - 0.001 * t, f'arm{side}', metal, 8, 0.28)
        parts = [arm]
        for k in range(6):
            x = 0.198 + k * 0.0075
            parts.append(tube([(x, side * 0.017, 0.006), (x + 0.001, side * 0.011, 0.0062), (x + 0.0015, side * 0.004, 0.0066)], 0.0014, 'tooth', metal, 6))
        parts.append(tube([(0.195, side * 0.018, 0.006), (0.238, side * 0.017, 0.006)], 0.0024, 'jaw', metal, 8))
        arms.append(join(parts, f'arm{side}'))
    ring = tube([(-0.006 + 0.008 * math.cos(a), 0.008 * math.sin(a), 0.006) for a in [i / 14 * 6.283 for i in range(15)]], 0.0016, 'ring', metal, 6)
    obj = join(arms + [ring], 'pasta-tongs')
    lo, hi = bounds([obj])
    return [bake(place(obj, (-(lo.x + hi.x) / 2, 0, -lo.z)), 512, ao=0, normal=False)]


def wooden_spoon():
    mat = wood('beech', '#d3a066', '#9c6a37', (16, 210, 210), 0.62)
    shaft = tube(catmull([(-0.15, 0, 0.007), (-0.05, 0, 0.0075), (0.07, 0, 0.009), (0.1, 0, 0.0095)], 6), lambda t: 0.0058 - 0.0008 * math.sin(math.pi * t), 'shaft', mat, 12)
    bowl = ball(1, 'bowl', mat, (0.038, 0.027, 0.0095), 28, 16)
    for v in bowl.data.vertices:
        if v.co.z > 0:
            d = min(1, math.hypot(v.co.x / 0.038, v.co.y / 0.027))
            v.co.z = v.co.z * 0.2 - 0.0085 * (1 - d ** 3) + 0.0035
    tag_local(bowl)
    fix_normals(bowl.data)
    place(bowl, (0.128, 0, 0.0105))
    return [bake(join([shaft, bowl], 'wooden-spoon'), 512, ao=0.01)]


def cheese_grater():
    """Box grater. The holes are cut in the texture and relief, not the mesh."""
    s = Shader('grater')
    v = s.node('TexVoronoi', out='Distance', props={'feature': 'F1'}, Vector=s.loc((125, 125, 95)), Scale=1.0, Randomness=0.0)
    hole = s.ramp(v, (0.24, 1.0), (0.29, 0.0))
    lip = s.ramp(v, (0.24, 0.0), (0.34, 1.0), (0.46, 0.0))
    z = s.axis('Z')
    inside = s.math('MULTIPLY', s.math('GREATER_THAN', z, 0.022), s.math('LESS_THAN', z, 0.165))
    hole = s.math('MULTIPLY', hole, inside)
    lines = s.noise((6, 6, 240), detail=3)
    mat = s.done(s.mix(hole, '#cbcac6', '#171513'), s.math('ADD', s.math('MULTIPLY', lines, 0.2), 0.16), s.math('SUBTRACT', 1.0, hole), s.math('MULTIPLY', lip, inside), 0.0016)
    bm = bmesh.new()
    levels = [(0.052, 0.04, 0.0), (0.034, 0.026, 0.186)]
    rings = [[bm.verts.new((x, y, z)) for x, y in rounded_rect(w * 2, d * 2, 0.008, 4)] for w, d, z in levels]
    for i in range(len(rings[0])):
        j = (i + 1) % len(rings[0])
        bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
    mesh = bpy.data.meshes.new('body')
    bm.to_mesh(mesh)
    bm.free()
    body = link(mesh, 'body', mat)
    mod = body.modifiers.new('wall', 'SOLIDIFY')
    mod.thickness = 0.0012
    apply(body)
    smooth(tag_local(body), 40)
    black = plain('black', '#1d1b1a', 0.45)
    cap = place(prism(rounded_rect(0.072, 0.056, 0.01, 4), 0.012, 'cap', black, 0.003), (0, 0, 0.183))
    foot = prism(rounded_rect(0.108, 0.084, 0.01, 4), 0.007, 'foot', black, 0.0015)
    handle = tube(catmull([(-0.026, 0, 0.192), (-0.024, 0, 0.216), (0, 0, 0.226), (0.024, 0, 0.216), (0.026, 0, 0.192)], 5), 0.006, 'handle', black, 10)
    return [bake(join([body, cap, foot, handle], 'cheese-grater'), 1024, ao=0.03)]


def pepper_grinder():
    mat = wood('walnut', '#7a4a2a', '#371c0e', (60, 60, 12), 0.36)
    body = lathe([(0, 0), (0.0265, 0), (0.028, 0.003), (0.027, 0.012), (0.0225, 0.03), (0.0185, 0.06), (0.0195, 0.085), (0.0245, 0.108), (0.0245, 0.114), (0.02, 0.117)], 'body', mat, 36)
    metal = steel()
    collar = lathe([(0.02, 0.1165), (0.0215, 0.117), (0.0215, 0.121), (0.02, 0.1215)], 'collar', metal, 36)
    head = lathe([(0.02, 0.1215), (0.0245, 0.124), (0.0262, 0.137), (0.0225, 0.152), (0.012, 0.16), (0, 0.162)], 'head', mat, 36, 60)
    knob = lathe([(0, 0.161), (0.0045, 0.161), (0.0075, 0.167), (0.0065, 0.173), (0, 0.175)], 'knob', metal, 20, 60)
    return [bake(join([body, collar, head, knob], 'pepper-grinder'), 512, ao=0.02)]


def salt_cellar():
    body = lathe([(0, 0), (0.036, 0), (0.04, 0.004), (0.043, 0.024), (0.041, 0.045), (0.038, 0.05), (0.035, 0.05), (0.036, 0.044), (0.036, 0.012), (0, 0.01)], 'body', glaze('terracotta', '#c06a48', '#a65236', 0.5, 0.35), 40)
    lid_mat = wood('lid', '#b98552', '#7c4f29', (60, 60, 12), 0.5)
    lid = lathe([(0, 0.05), (0.042, 0.05), (0.043, 0.053), (0.041, 0.058), (0.012, 0.0605), (0.006, 0.062), (0.0095, 0.071), (0.0075, 0.077), (0, 0.078)], 'lid', lid_mat, 40)
    return [bake(join([body, lid], 'salt-cellar'), 512, ao=0.02)]


def measuring_cup():
    glass = clear_material('glass', '#e6f1ee', 0.24, 0.04)
    r, h = 0.043, 0.105
    body = lathe([(0, 0), (0.036, 0), (0.038, 0.003), (r, h - 0.004), (r + 0.0015, h), (r - 0.0015, h), (0.0385, 0.012), (0, 0.009)], 'measuring-cup', glass, 44)
    for v in body.data.vertices:  # Pouring spout on -X
        if v.co.z > h - 0.012 and v.co.x < -0.028:
            v.co.x -= 0.011 * (v.co.z - (h - 0.012)) / 0.012 * (1 - min(1, abs(v.co.y) / 0.03))
    handle = tube(catmull([(r - 0.002, 0, 0.088), (r + 0.022, 0, 0.088), (r + 0.03, 0, 0.062), (r + 0.02, 0, 0.034), (r - 0.004, 0, 0.028)], 6), 0.0045, 'handle', glass, 10, 1.4)
    marks = []
    red = bpy.data.materials.new('marks')
    red.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin('#b3261e')
    for k in range(1, 8):
        z = 0.012 + k * 0.0112
        radius = 0.0384 + (r - 0.038) * (z / h) + 0.0004
        wide = 0.3 if k % 2 else 0.5
        arc = [(radius * math.sin(a), -radius * math.cos(a), z) for a in [wide * (i / 6) - 0.25 for i in range(7)]]
        marks.append(tube(arc, 0.0006, 'mark', red, 4))
    return [join([body, handle], 'measuring-cup'), join(marks, 'measuring-marks')]


def colander():
    s = Shader('holes')
    dist = s.node('TexVoronoi', out='Distance', props={'feature': 'F1'}, Vector=s.loc((95, 95, 95)), Scale=1.0, Randomness=0.35)
    hole = s.ramp(dist, (0.2, 1.0), (0.24, 0.0))
    z = s.axis('Z')
    hole = s.math('MULTIPLY', hole, s.math('MULTIPLY', s.math('GREATER_THAN', z, 0.024), s.math('LESS_THAN', z, 0.088)))
    lines = s.noise((6, 6, 200), detail=3)
    perforated = s.done(s.mix(hole, '#c8c7c3', '#23201d'), s.math('ADD', s.math('MULTIPLY', lines, 0.2), 0.2), s.math('SUBTRACT', 1.0, hole), hole, -0.001)
    metal = steel()
    body = lathe([(0, 0.016), (0.04, 0.017), (0.075, 0.034), (0.1, 0.068), (0.108, 0.1), (0.114, 0.102), (0.114, 0.104), (0.106, 0.103), (0.098, 0.069), (0.073, 0.036), (0.04, 0.019), (0, 0.018)], 'body', perforated, 56)
    foot = lathe([(0.044, 0.0), (0.047, 0.0), (0.045, 0.019), (0.043, 0.019)], 'foot', metal, 40)
    handles = [place(handle_loop(0.07, 0.109, 0.094, f'h{i}', metal, 0.0036), rot=(0, 0, math.pi * i)) for i in (0, 1)]
    return [bake(join([body, foot] + handles, 'colander'), 1024, ao=0.03)]


def serving_plate():
    obj = lathe([(0, 0.003), (0.062, 0.003), (0.065, 0), (0.071, 0), (0.074, 0.004), (0.088, 0.013), (0.128, 0.0205), (0.135, 0.0235), (0.134, 0.0255), (0.126, 0.024), (0.09, 0.0175), (0.078, 0.0085), (0.066, 0.0066), (0, 0.0062)], 'serving-plate', glaze('porcelain', '#fbf9f4', '#efe9dd', 0.14), 72)
    return [bake(obj, 512, ao=0.03)]


def fork():
    metal = steel(brushed=(300, 5, 5), rough=0.2)
    shaft = tube(catmull([(-0.1, 0, 0.004), (-0.06, 0, 0.0035), (0, 0, 0.006), (0.036, 0, 0.0085), (0.05, 0, 0.007)], 6), lambda t: 0.0068 - 0.0042 * math.sin(math.pi * min(1, t * 1.15)) ** 0.8, 'shaft', metal, 10, 0.32)
    palm = place(ball(1, 'palm', metal, (0.017, 0.0122, 0.0016), 20, 8), (0.058, 0, 0.0058), (0, 0.12, 0))
    tines = [tube(catmull([(0.062, y * 0.92, 0.0052), (0.08, y, 0.0033), (0.097, y, 0.004), (0.11, y * 0.96, 0.0075)], 4), lambda t: 0.0016 * (1 - 0.55 * t ** 3), 'tine', metal, 7, 0.75) for y in (-0.0098, -0.0033, 0.0033, 0.0098)]
    obj = join([shaft, palm] + tines, 'fork')
    lo, _ = bounds([obj])
    return [bake(place(obj, (0, 0, -lo.z)), 512, ao=0, normal=False)]


def induction_cooker():
    """Two-zone portable hob, 60 x 36 cm. Zones are centred at x = -0.148 and +0.148."""
    s = Shader('hob')
    x, y = s.axis('X'), s.axis('Y')
    rings = None
    for cx, r in ((-0.148, 0.098), (0.148, 0.104)):
        d = s.math('SQRT', s.math('ADD', s.math('POWER', s.math('SUBTRACT', x, cx), 2.0), s.math('POWER', y, 2.0)))
        ring = s.math('LESS_THAN', s.math('ABSOLUTE', s.math('SUBTRACT', d, r)), 0.0011)
        cross = s.math('MULTIPLY', s.math('LESS_THAN', d, 0.014), s.math('ADD', s.math('LESS_THAN', s.math('ABSOLUTE', y), 0.0009), s.math('LESS_THAN', s.math('ABSOLUTE', s.math('SUBTRACT', x, cx)), 0.0009)))
        both = s.math('MAXIMUM', ring, cross)
        rings = both if rings is None else s.math('MAXIMUM', rings, both)
    dust = s.noise(14, detail=6)
    glass = s.done(s.mix(rings, '#0c0d0f', '#b9b6af'), s.math('ADD', s.math('MULTIPLY', dust, 0.12), 0.05), 0, None)
    body = prism(rounded_rect(0.6, 0.36, 0.022), 0.036, 'body', steel(base='#b8b6b1', brushed=(5, 260, 260), rough=0.34), 0.004)
    place(body, (0, 0, 0.006))
    top = place(prism(rounded_rect(0.588, 0.348, 0.018), 0.005, 'top', glass, 0.0015), (0, 0, 0.041))
    foot_mat = plain('rubber', '#161514', 0.8)
    feet = [place(lathe([(0, 0), (0.014, 0), (0.014, 0.008), (0, 0.008)], 'foot', foot_mat, 16), (fx, fy, 0)) for fx in (-0.26, 0.26) for fy in (-0.14, 0.14)]
    knob_mat = plain('knob', '#26231f', 0.35, 0.4)
    knobs = [place(lathe([(0, 0), (0.0125, 0), (0.0125, 0.009), (0.011, 0.012), (0, 0.012)], 'knob', knob_mat, 24), (kx, -0.179, 0.024), (math.radians(90), 0, 0)) for kx in (-0.148, 0.148)]
    return [bake(join([body, top] + feet + knobs, 'induction-cooker'), 1024, ao=0.03, normal=False)]


def kitchen_towel():
    """Folded linen with a terracotta stripe and soft creases."""
    s = Shader('linen')
    x = s.axis('X')
    stripe = s.math('MAXIMUM', s.math('LESS_THAN', s.math('ABSOLUTE', s.math('SUBTRACT', x, 0.058)), 0.0085), s.math('LESS_THAN', s.math('ABSOLUTE', s.math('SUBTRACT', x, 0.074)), 0.0022))
    weave = s.node('TexWave', out=1, props={'bands_direction': 'X'}, Vector=s.loc((900, 900, 900)), Scale=1.0, Distortion=0.6)
    cross = s.node('TexWave', out=1, props={'bands_direction': 'Y'}, Vector=s.loc((900, 900, 900)), Scale=1.0, Distortion=0.6)
    threads = s.math('ADD', weave, cross)
    base = s.mix(s.noise(30, detail=5), '#f0e7d6', '#dccfb8')
    color = s.mix(stripe, base, '#b5523a')
    mat = s.done(color, 0.92, 0, threads, 0.0005)
    layers = []
    for i in range(3):
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=30, y_segments=22, size=0.5)
        w, d = 0.2 - 0.006 * i, 0.13 - 0.004 * i
        for v in bm.verts:
            px, py = v.co.x, v.co.y
            z = 0.0035 + i * 0.0055 + 0.0032 * noise.noise(Vector((px * 5, py * 4, i * 3))) + 0.0016 * noise.noise(Vector((px * 14, py * 11, i)))
            edge = max(abs(px), abs(py)) * 2
            v.co = Vector((px * w + 0.002 * noise.noise(Vector((py * 6, i, 0))), py * d + 0.0025 * noise.noise(Vector((px * 5, i, 4))), max(0.001, z - 0.0022 * edge ** 8)))
        mesh = bpy.data.meshes.new(f'fold{i}')
        bm.to_mesh(mesh)
        bm.free()
        obj = link(mesh, f'fold{i}', mat)
        mod = obj.modifiers.new('cloth', 'SOLIDIFY')
        mod.thickness, mod.offset = 0.0035, 1
        apply(obj)
        layers.append(tag_local(smooth(obj, 70)))
    obj = join(layers, 'kitchen-towel')
    lo, _ = bounds([obj])
    return [bake(place(obj, (0, 0, -lo.z)), 1024, ao=0.012)]


def counter_top():
    """The travertine slab under the station when there is no real counter (3D mode)."""
    s = Shader('travertine')
    bands = s.noise((2.2, 9, 9), detail=8, rough=0.62, distort=0.9)
    color = s.ramp(bands, (0.28, '#cdb591'), (0.45, '#e0cdac'), (0.6, '#eddfc6'), (0.78, '#d6bf9b'))
    pits = s.ramp(s.noise((22, 70, 70), detail=6), (0.63, 0.0), (0.69, 1.0))
    color = s.mix(s.math('MULTIPLY', pits, 0.45), color, '#a98d66')
    mat = s.done(color, s.math('ADD', s.math('MULTIPLY', bands, 0.25), 0.28), 0, s.math('SUBTRACT', 1.0, pits), 0.0008)
    obj = prism(rounded_rect(1.62, 1.12, 0.05, 8), 0.045, 'counter-top', mat, 0.008, 4)
    return [bake(place(obj, (0, 0, -0.045)), 1024, ao=0)]


# id: (builder, folder)
LIBRARY = {
    'spaghetti-dry': (spaghetti_dry, 'ingredients/pasta'),
    'spaghetti-cooked': (spaghetti_cooked, 'ingredients/pasta'),
    'egg': (egg, 'ingredients/eggs'),
    'egg-cracked': (egg_cracked, 'ingredients/eggs'),
    'egg-yolks': (egg_yolks, 'ingredients/eggs'),
    'guanciale-block': (guanciale_block, 'ingredients/meat'),
    'guanciale-diced': (guanciale_diced, 'ingredients/meat'),
    'guanciale-crispy': (guanciale_crispy, 'ingredients/meat'),
    'pecorino-wedge': (pecorino_wedge, 'ingredients/cheese'),
    'pecorino-grated': (pecorino_grated, 'ingredients/cheese'),
    'peppercorns': (peppercorns, 'ingredients/spices'),
    'pepper-ground': (pepper_ground, 'ingredients/spices'),
    'salt': (salt, 'ingredients/spices'),
    'pasta-water': (pasta_water, 'ingredients/liquids'),
    'egg-cheese-mix': (egg_cheese_mix, 'ingredients/liquids'),
    'carbonara-finished': (carbonara_finished, 'dishes'),
    'pasta-pot': (pasta_pot, 'cookware'),
    'pot-lid': (pot_lid, 'cookware'),
    'frying-pan': (frying_pan, 'cookware'),
    'mixing-bowl': (mixing_bowl, 'cookware'),
    'colander': (colander, 'cookware'),
    'serving-plate': (serving_plate, 'cookware'),
    'induction-cooker': (induction_cooker, 'cookware'),
    'chopping-board': (chopping_board, 'tools'),
    'chef-knife': (chef_knife, 'tools'),
    'whisk': (whisk, 'tools'),
    'pasta-tongs': (pasta_tongs, 'tools'),
    'wooden-spoon': (wooden_spoon, 'tools'),
    'cheese-grater': (cheese_grater, 'tools'),
    'pepper-grinder': (pepper_grinder, 'tools'),
    'salt-cellar': (salt_cellar, 'tools'),
    'measuring-cup': (measuring_cup, 'tools'),
    'fork': (fork, 'tools'),
    'kitchen-towel': (kitchen_towel, 'tools'),
    'counter-top': (counter_top, 'environments'),
}


def main():
    wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(LIBRARY)
    manifest_path = os.path.join(ROOT, 'src', 'webar', 'manifest.json')
    manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else {}
    failed = []
    for asset_id in wanted:
        builder, folder = LIBRARY[asset_id]
        reset()
        random.seed(asset_id)
        noise.seed_set(1)
        try:
            objects = builder()
            lo, hi = bounds(objects)
            triangles = 0
            for obj in objects:
                obj.data.calc_loop_triangles()
                triangles += len(obj.data.loop_triangles)
            export_glb(objects, os.path.join(TMP, 'models', folder, f'{asset_id}.glb'))
            thumbnail(objects, os.path.join(OUT, 'thumbs', f'{asset_id}.webp'))
            size = hi - lo
            # Reported in glTF axes: width (x), height (y), depth (z).
            manifest[asset_id] = {'path': f'models/{folder}/{asset_id}.glb', 'size': [round(size.x, 4), round(size.z, 4), round(size.y, 4)], 'triangles': triangles}
            print(f'BUILT {asset_id} {manifest[asset_id]}')
        except Exception as error:  # Report every broken asset in one run.
            import traceback
            traceback.print_exc()
            failed.append(asset_id)
            print(f'FAILED {asset_id}: {error}')
    with open(manifest_path, 'w', newline='\n') as handle:
        json.dump(dict(sorted(manifest.items())), handle, indent=1)
        handle.write('\n')
    print('FAILED ASSETS:', failed or 'none')


main()
