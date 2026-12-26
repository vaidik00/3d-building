"""
Exports D:\\3d-building\\blender\\first_floor_premium.blend to a photorealistic,
web-ready GLB with embedded procedural PBR textures (NumPy -> PNG), crisp
world-scale box UVs, converted text meshes, applied WeightedNormals, and
matching light/camera metadata JSON for Three.js / React Three Fiber.
"""

import json
import math
import os
import bpy
import bmesh
import numpy as np

OUT_DIR = r"D:\3d-building\public\models"
BLEND_PATH = r"D:\3d-building\blender\first_floor_premium.blend"
GLB_PATH = os.path.join(OUT_DIR, "first_floor_premium.glb")
META_PATH = os.path.join(OUT_DIR, "first_floor_meta.json")
os.makedirs(OUT_DIR, exist_ok=True)

# -----------------------------------------------------------------------------
# COLOR HELPERS
# -----------------------------------------------------------------------------
def hex_srgb(h):
    r = ((h >> 16) & 0xFF) / 255.0
    g = ((h >> 8) & 0xFF) / 255.0
    b = (h & 0xFF) / 255.0
    return np.array([r, g, b], dtype=np.float32)

def hex_lin_rgba(h, a=1.0):
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = hex_srgb(h)
    return (float(lin(r)), float(lin(g)), float(lin(b)), float(a))

def fbm_periodic(h, w, freqs=(2, 4, 8, 16), seed=0):
    """Seamless periodic tileable multi-octave noise in [0, 1] using FFT-like trig sums."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / w * 2.0 * np.pi
    v = yy / h * 2.0 * np.pi
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    for f in freqs:
        layer = np.zeros((h, w), dtype=np.float32)
        for _ in range(4):
            fx = int(rng.integers(-f, f + 1))
            fy = int(rng.integers(-f, f + 1))
            if fx == 0 and fy == 0:
                fx = f
            ph = float(rng.uniform(0, 2 * np.pi))
            layer += np.sin(fx * u + fy * v + ph)
        acc += (layer / 4.0) * amp
        norm += amp
        amp *= 0.55
    acc /= max(norm, 1e-6)
    acc = (acc - acc.min()) / max(acc.max() - acc.min(), 1e-6)
    return acc

def np_to_blender_image(name, rgb_arr, colorspace='sRGB'):
    """rgb_arr: (H, W, 3) float32 in [0,1]. Saves real PNG to disk then packs for reliable glTF embedding."""
    tex_dir = os.path.join(r"D:\3d-building\blender", "_baked_tex")
    os.makedirs(tex_dir, exist_ok=True)
    h, w, _ = rgb_arr.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb_arr, 0.0, 1.0)
    png_path = os.path.join(tex_dir, f"{name}.png")
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    # Assign sRGB pixels accurately via Blender's image buffer + save real PNG bytes
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(rgba[::-1].ravel())
    img.filepath_raw = png_path
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img

# -----------------------------------------------------------------------------
# PROCEDURAL PBR TEXTURE GENERATORS (tileable 512x512)
# -----------------------------------------------------------------------------
def gen_plank_tex(col_a, col_b, grout=0x5A4633, rows=6, seed=1, size=512):
    ca, cb, cg = hex_srgb(col_a), hex_srgb(col_b), hex_srgb(grout)
    img = np.zeros((size, size, 3), dtype=np.float32)
    grain = fbm_periodic(size, size, (2, 5, 11, 22), seed=seed)
    grain_s = np.sin(np.linspace(0, 2 * np.pi * 16, size)[:, None] + grain * 4.5) * 0.5 + 0.5
    rng = np.random.default_rng(seed)
    row_h = size // rows
    for r in range(rows):
        y0 = r * row_h
        y1 = size if r == rows - 1 else (r + 1) * row_h
        off = int((r * 0.37 % 1.0) * size)
        t = float(rng.uniform(0.0, 1.0))
        base = ca * (1 - t) + cb * t
        for c in range(2):
            x0 = (off + c * (size // 2)) % size
            t2 = float(rng.uniform(0.0, 1.0))
            b2 = ca * (1 - t2) + cb * t2
            xs = (np.arange(size // 2) + x0) % size
            sub_g = grain_s[y0:y1, xs]
            col_patch = b2[None, None, :] * (0.90 + 0.16 * sub_g[:, :, None])
            img[y0:y1, xs] = col_patch
            # vertical joint seam
            img[y0:y1, x0 % size] = cg
            img[y0:y1, (x0 + 1) % size] = cg
        # horizontal plank seam
        img[y0:min(y0 + 2, size), :] = cg
    return img

def gen_tile_tex(col_a, col_b, grout=0x6A6862, grid=2, seed=2, size=512):
    ca, cb, cg = hex_srgb(col_a), hex_srgb(col_b), hex_srgb(grout)
    n = fbm_periodic(size, size, (2, 4, 9, 18), seed=seed)
    rng = np.random.default_rng(seed)
    img = np.zeros((size, size, 3), dtype=np.float32)
    step = size // grid
    for r in range(grid):
        for c in range(grid):
            t = float(rng.uniform(0.0, 1.0))
            base = ca * (1 - t) + cb * t
            y0, y1 = r * step, size if r == grid - 1 else (r + 1) * step
            x0, x1 = c * step, size if c == grid - 1 else (c + 1) * step
            sub = n[y0:y1, x0:x1]
            img[y0:y1, x0:x1] = base[None, None, :] * (0.93 + 0.12 * sub[:, :, None])
            img[y0:y0 + 3, x0:x1] = cg
            img[y0:y1, x0:x0 + 3] = cg
    return img

def gen_marble_tex(base_hex, vein_hex, grid=0, grout=0x9A9288, seed=3, size=512):
    cb = hex_srgb(base_hex)
    cv = cb * 0.52 + hex_srgb(vein_hex) * 0.48
    n1 = fbm_periodic(size, size, (1, 2, 4, 8, 16), seed=seed)
    n2 = fbm_periodic(size, size, (2, 5, 10, 20), seed=seed + 17)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    phase = (xx + yy) / size * 2.0 * np.pi * 1.0 + n1 * 5.2 + n2 * 1.4
    vein = np.abs(np.sin(phase))
    # crisp delicate veins
    mask = np.clip((0.14 - vein) / 0.14, 0.0, 1.0) ** 1.6
    # subtle secondary wisp
    mask2 = np.clip((0.08 - np.abs(np.sin(phase * 2.1 + n2 * 3.0))) / 0.08, 0.0, 1.0) ** 2.2 * 0.45
    m = np.clip(mask + mask2, 0.0, 1.0)[:, :, None]
    img = cb[None, None, :] * (1.0 - m) + cv[None, None, :] * m
    # very gentle stone undertone
    img *= (0.96 + 0.05 * n1[:, :, None])
    if grid > 0:
        cg = hex_srgb(grout)
        step = size // grid
        for i in range(grid):
            img[i * step:i * step + 2, :] = cg
            img[:, i * step:i * step + 2] = cg
    return img

def gen_wood_tex(col_a, col_b, seed=4, vertical=False, size=512):
    ca, cb = hex_srgb(col_a), hex_srgb(col_b)
    n = fbm_periodic(size, size, (1, 3, 6, 12), seed=seed)
    coord = np.linspace(0, 2 * np.pi * 12, size)
    if vertical:
        rings = np.sin(coord[None, :] + n * 5.2) * 0.5 + 0.5
    else:
        rings = np.sin(coord[:, None] + n * 5.2) * 0.5 + 0.5
    t = np.clip(rings * 0.72 + n * 0.28, 0.0, 1.0)[:, :, None]
    return ca[None, None, :] * (1.0 - t) + cb[None, None, :] * t

def gen_plaster_tex(col_hex, strength=0.06, seed=5, size=256):
    cb = hex_srgb(col_hex)
    n = fbm_periodic(size, size, (2, 5, 10, 20), seed=seed)
    return cb[None, None, :] * (1.0 - strength * 0.5 + strength * n[:, :, None])

def gen_fabric_tex(col_hex, seed=6, size=512):
    """Smooth, fine luxury velvet / bouclé fabric (zero coarse checkerboard or pixelation)."""
    cb = hex_srgb(col_hex)
    n_macro = fbm_periodic(size, size, (2, 4, 8), seed=seed)
    n_micro = fbm_periodic(size, size, (16, 32, 64), seed=seed + 19)
    shade = 0.94 + 0.08 * n_macro + 0.035 * n_micro
    return np.clip(cb[None, None, :] * shade[:, :, None], 0.0, 1.0)

def gen_fabric_height(size=256):
    """Subtle organic micro-nap heightfield for soft velvet/linen specular sheen."""
    return fbm_periodic(size, size, (12, 24, 48), seed=77) * 0.6 + 0.2

def height_to_normal(height_map, strength=2.2):
    """Converts a tileable 2D heightfield in [0,1] to a tangent-space RGB normal map in [0,1]."""
    dx = (np.roll(height_map, -1, axis=1) - np.roll(height_map, 1, axis=1)) * strength
    dy = (np.roll(height_map, -1, axis=0) - np.roll(height_map, 1, axis=0)) * strength
    dz = np.ones_like(height_map)
    length = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6
    nx = (-dx / length) * 0.5 + 0.5
    ny = (dy / length) * 0.5 + 0.5
    nz = (dz / length) * 0.5 + 0.5
    return np.stack([nx, ny, nz], axis=-1).astype(np.float32)

def gen_rug_tex(c1, c2, c3, seed=7, size=512):
    a, b, c = hex_srgb(c1), hex_srgb(c2), hex_srgb(c3)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    n = fbm_periodic(size, size, (2, 6, 14), seed=seed)
    s = np.sin(xx / size * 2 * np.pi * 6.0 + n * 0.55) * 0.5 + 0.5
    img = np.where(s[:, :, None] < 0.42, a[None, None, :], np.where(s[:, :, None] < 0.78, b[None, None, :], c[None, None, :]))
    tuft = (np.sin(xx * 2 * np.pi / 4.0) * np.sin(yy * 2 * np.pi / 6.0)) * 0.5 + 0.5
    noise_f = fbm_periodic(size, size, (8, 18, 32), seed=seed + 9)
    return np.clip(img * (0.86 + 0.14 * tuft[:, :, None] + 0.10 * noise_f[:, :, None]), 0.0, 1.0)

def gen_art_tex(c1, c2, c3, seed=8, size=512):
    """Crisp gallery-grade modern architectural abstract canvas (Bauhaus arches & gold accents)."""
    bg, acc, hl = hex_srgb(c1), hex_srgb(c2), hex_srgb(c3)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xx / size
    v = yy / size
    # Subtle matte linen canvas texture
    linen = fbm_periodic(size, size, (4, 12, 28), seed=seed) * 0.05
    canvas = np.ones((size, size, 3), dtype=np.float32) * (bg * (0.97 + linen[:, :, None]))
    # Crisp mid-century sweeping arch + horizon blocks
    arch1 = ((u - 0.36) / 0.24) ** 2 + ((v - 0.62) / 0.34) ** 2 <= 1.0
    arch1 = arch1 | ((np.abs(u - 0.36) <= 0.24) & (v >= 0.62) & (v <= 0.90))
    canvas[arch1] = acc * (0.96 + linen[arch1, None])
    # Geometric offset disc (sun / moon balance)
    sun = ((u - 0.69) / 0.13) ** 2 + ((v - 0.34) / 0.17) ** 2 <= 1.0
    canvas[sun] = hl * (0.98 + linen[sun, None])
    # Crisp dark/gold overlapping minimal line-work
    ring = np.abs(np.sqrt(((u - 0.52) / 0.30) ** 2 + ((v - 0.54) / 0.38) ** 2) - 1.0) < 0.012
    canvas[ring] = np.clip(acc * 0.45 + hl * 0.55, 0.0, 1.0)
    # Clean gallery matte border
    bar = (np.abs(v - 0.78) < 0.008) & (u > 0.14) & (u < 0.86)
    canvas[bar] = hl
    border = (u < 0.05) | (u > 0.95) | (v < 0.06) | (v > 0.94)
    canvas[border] = bg * 0.95 + 0.04
    return np.clip(canvas, 0.0, 1.0)

def set_gltf_material(mat, base_img=None, normal_img=None, base_hex=None, rough=0.45, metal=0.0, alpha=1.0,
                      emit_hex=None, emit_str=0.0, uv_scale=1.0, normal_scale=0.6, is_blend=False):
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    mp = None
    if abs(uv_scale - 1.0) > 1e-4:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale, uv_scale, 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    if base_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = base_img
        if mp is not None:
            nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    elif base_hex is not None:
        bsdf.inputs["Base Color"].default_value = hex_lin_rgba(base_hex, alpha)

    if normal_img is not None:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = normal_img
        if mp is not None:
            nt.links.new(mp.outputs["Vector"], ntex.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = float(normal_scale)
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Roughness"].default_value = float(rough)
    bsdf.inputs["Metallic"].default_value = float(metal)
    bsdf.inputs["Alpha"].default_value = float(alpha)

    if emit_hex is not None and emit_str > 0:
        bsdf.inputs["Emission Color"].default_value = hex_lin_rgba(emit_hex)
        bsdf.inputs["Emission Strength"].default_value = float(emit_str)

    if is_blend or alpha < 0.99:
        if hasattr(mat, "blend_method"):
            try:
                mat.blend_method = 'BLEND'
            except Exception:
                pass

# -----------------------------------------------------------------------------
# REAL-WORLD BOX UV PROJECTION (keeps textures crisp & unstretched!)
# -----------------------------------------------------------------------------
def apply_box_uvs(obj, scale=0.65, normalize_face=False):
    if obj.type != 'MESH' or obj.data.users > 1:
        if obj.type == 'MESH' and obj.data.users > 1:
            obj.data = obj.data.copy()
        else:
            return
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    sx, sy, sz = obj.scale
    lx, ly, lz = obj.location
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        if normalize_face:
            # Map face local bounds -> [0, 1] (perfect for artwork canvases!)
            if az >= ax and az >= ay:
                us = [v.co.x for v in f.verts]
                vs = [v.co.y for v in f.verts]
            elif ax >= ay:
                us = [v.co.y for v in f.verts]
                vs = [v.co.z for v in f.verts]
            else:
                us = [v.co.x for v in f.verts]
                vs = [v.co.z for v in f.verts]
            umin, umax = min(us), max(us)
            vmin, vmax = min(vs), max(vs)
            du = max(umax - umin, 1e-4)
            dv = max(vmax - vmin, 1e-4)
            for loop in f.loops:
                co = loop.vert.co
                u = (co.x if (az >= ax and az >= ay) or (ay > ax and ay > az) else co.y)
                v = (co.y if (az >= ax and az >= ay) else co.z)
                loop[uv_layer].uv = ((u - umin) / du, (v - vmin) / dv)
        else:
            for loop in f.loops:
                wx = loop.vert.co.x * sx + lx
                wy = loop.vert.co.y * sy + ly
                wz = loop.vert.co.z * sz + lz
                if az >= ax and az >= ay:
                    loop[uv_layer].uv = (wx * scale, wy * scale)
                elif ax >= ay:
                    loop[uv_layer].uv = (wy * scale, wz * scale)
                else:
                    loop[uv_layer].uv = (wx * scale, wz * scale)
    bm.to_mesh(me)
    bm.free()

# -----------------------------------------------------------------------------
# MAIN CONVERSION & EXPORT
# -----------------------------------------------------------------------------
def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    scene = bpy.context.scene

    # 1. Remove exterior ground slab (web app supplies its own sunlit sky/ground horizon)
    if "Ext_Ground" in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects["Ext_Ground"], do_unlink=True)

    # 2. Extract exact light & camera metadata for Three.js before stripping Cycles lights
    def b_to_t(v):
        # Blender Z-up (x, y, z) -> Three.js Y-up (x, z, -y)
        return [round(float(v[0]), 3), round(float(v[2]), 3), round(float(-v[1]), 3)]

    lights_meta = []
    for o in list(bpy.data.objects):
        if o.type == 'LIGHT':
            ld = o.data
            if o.name.startswith(("Fill_", "Lobby_Spot_", "DayBounce_")):
                lights_meta.append({
                    "name": o.name,
                    "type": ld.type,
                    "pos": b_to_t(o.location),
                    "energy": round(float(ld.energy), 2),
                    "color": [round(float(c), 3) for c in ld.color],
                    "size": round(float(getattr(ld, "size", 1.0)), 2),
                })

    # Convert Text/Font objects & apply all modifiers (WeightedNormal) in ONE batched pass (100x faster!)
    bpy.ops.object.select_all(action='DESELECT')
    batch_objs = [o for o in bpy.data.objects if o.type == 'FONT' or (o.type == 'MESH' and o.modifiers)]
    if batch_objs:
        for o in batch_objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = batch_objs[0]
        bpy.ops.object.convert(target='MESH')
        bpy.ops.object.select_all(action='DESELECT')

    # Bake world transforms onto all parented meshes (door leaves, panels, handles!) and unparent
    # so selection-only glTF export & WebGL UVs preserve 100% exact door positions & swing angles!
    bpy.context.view_layer.update()
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.parent is not None:
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
    bpy.context.view_layer.update()

    # 3. Rebuild ALL materials as glTF-native Principled BSDF with embedded procedural PNGs
    mats = bpy.data.materials
    def rebuild(name, **kwargs):
        if name in mats:
            set_gltf_material(mats[name], **kwargs)

    # Shared lightweight procedural normal maps (256x256, ~15KB each -> huge specular realism, tiny download!)
    def make_tile_height(grid=2, size=256):
        h = np.ones((size, size), dtype=np.float32) * 0.85
        step = size // grid
        for i in range(grid):
            h[i * step:i * step + 3, :] = 0.2
            h[:, i * step:i * step + 3] = 0.2
        return h
    def make_plank_height(rows=6, size=256):
        h = fbm_periodic(size, size, (2, 6, 14), seed=101) * 0.18 + 0.72
        rh = size // rows
        for r in range(rows):
            h[r * rh:r * rh + 2, :] = 0.18
            off = int((r * 0.37 % 1.0) * size)
            h[r * rh:(r + 1) * rh, off % size] = 0.18
            h[r * rh:(r + 1) * rh, (off + 1) % size] = 0.18
        return h
    def make_wood_height(vertical=False, size=256):
        n = fbm_periodic(size, size, (1, 4, 9, 18), seed=104)
        coord = np.linspace(0, 2 * np.pi * 14, size)
        rings = np.sin((coord[None, :] if vertical else coord[:, None]) + n * 4.5) * 0.5 + 0.5
        return rings * 0.65 + n * 0.35

    n_tile_img = np_to_blender_image("T_N_Tile", height_to_normal(make_tile_height(2, 256), strength=2.4), colorspace='Non-Color')
    n_plank_img = np_to_blender_image("T_N_Plank", height_to_normal(make_plank_height(6, 256), strength=2.4), colorspace='Non-Color')
    n_wood_h_img = np_to_blender_image("T_N_WoodH", height_to_normal(make_wood_height(False, 256), strength=1.4), colorspace='Non-Color')
    n_wood_v_img = np_to_blender_image("T_N_WoodV", height_to_normal(make_wood_height(True, 256), strength=1.4), colorspace='Non-Color')

    # Floors & Stone (with subtle grout & plank relief!)
    rebuild("Floor_101", base_img=np_to_blender_image("T_Fl101", gen_plank_tex(0xE7D5B9, 0xD8C2A2, 0x8F7659, rows=6, seed=11)), normal_img=n_plank_img, normal_scale=0.35, rough=0.34, uv_scale=1.0)
    rebuild("Floor_102", base_img=np_to_blender_image("T_Fl102", gen_tile_tex(0xCC9570, 0xBE8662, 0x7E5740, grid=2, seed=12)), normal_img=n_tile_img, normal_scale=0.28, rough=0.28, uv_scale=1.0)
    rebuild("Floor_103", base_img=np_to_blender_image("T_Fl103", gen_tile_tex(0x82878C, 0x767B80, 0x4F5357, grid=2, seed=13)), normal_img=n_tile_img, normal_scale=0.28, rough=0.24, uv_scale=1.0)
    rebuild("Floor_104", base_img=np_to_blender_image("T_Fl104", gen_marble_tex(0xEEEAE2, 0xC7A86A, grid=2, grout=0xA69D90, seed=14)), normal_img=n_tile_img, normal_scale=0.20, rough=0.11, uv_scale=1.0)
    rebuild("Lobby_Marble", base_img=np_to_blender_image("T_Lobby", gen_marble_tex(0xEAE5DC, 0x8F877D, grid=2, grout=0x9B9388, seed=15)), normal_img=n_tile_img, normal_scale=0.20, rough=0.13, uv_scale=1.0)
    rebuild("Stair_Marble", base_img=np_to_blender_image("T_Stair", gen_marble_tex(0xE6E0D6, 0xA1988C, grid=0, seed=16)), rough=0.18, uv_scale=1.0)
    rebuild("Counter_White", base_img=np_to_blender_image("T_CntW", gen_marble_tex(0xF5F4F0, 0xBFC0BE, grid=0, seed=17)), rough=0.12)
    rebuild("Counter_104", base_img=np_to_blender_image("T_Cnt104", gen_marble_tex(0xF5F3EE, 0xB89F6A, grid=0, seed=18)), rough=0.11)
    rebuild("Pan_104", base_img=np_to_blender_image("T_Pan104", gen_marble_tex(0xEFECE6, 0xB79C66, grid=0, seed=19)), rough=0.14)
    rebuild("Counter_Dark", base_img=np_to_blender_image("T_CntD", gen_marble_tex(0x26282A, 0x9D9890, grid=0, seed=20)), rough=0.16)
    rebuild("Bath_Wall_Tile", base_img=np_to_blender_image("T_Bath", gen_tile_tex(0xECEAE4, 0xE2DFD8, 0xB4B0A8, grid=2, seed=21)), normal_img=n_tile_img, normal_scale=0.26, rough=0.20)
    rebuild("Balcony_Tile", base_img=np_to_blender_image("T_Bal", gen_tile_tex(0xB8B0A3, 0xADA497, 0x787268, grid=2, seed=22)), normal_img=n_tile_img, normal_scale=0.35, rough=0.45)
    rebuild("Slab_Concrete", base_img=np_to_blender_image("T_Slab", gen_tile_tex(0xA8AAA6, 0x9FA29E, 0x7A7D7A, grid=2, seed=23)), rough=0.62)

    # Plasters
    rebuild("Wall_Base", base_img=np_to_blender_image("T_WallB", gen_plaster_tex(0xF2EFE9, 0.05, seed=31)), rough=0.84)
    rebuild("Wall_Ext", base_img=np_to_blender_image("T_WallE", gen_plaster_tex(0xEAE4D9, 0.07, seed=32)), rough=0.88)
    rebuild("Ceiling_Gypsum", base_img=np_to_blender_image("T_Ceil", gen_plaster_tex(0xF8F7F3, 0.03, seed=33)), rough=0.86)
    rebuild("Pan_101", base_img=np_to_blender_image("T_Pan101", gen_plaster_tex(0xDFDBD2, 0.05, seed=34)), rough=0.78)
    rebuild("Pan_103", base_img=np_to_blender_image("T_Pan103", gen_plaster_tex(0x2B3036, 0.06, seed=35)), rough=0.62)

    # Woods (with shared horizontal & vertical timber grain normal maps!)
    rebuild("Wood_101", base_img=np_to_blender_image("T_W101", gen_wood_tex(0xCFAF82, 0xB89362, seed=41)), normal_img=n_wood_h_img, normal_scale=0.30, rough=0.38)
    rebuild("Cab_101", base_img=np_to_blender_image("T_C101", gen_wood_tex(0xDFCAA9, 0xCBB18B, seed=42)), normal_img=n_wood_h_img, normal_scale=0.26, rough=0.36)
    rebuild("Wood_102", base_img=np_to_blender_image("T_W102", gen_wood_tex(0x6A3A20, 0x4A2512, seed=43)), normal_img=n_wood_h_img, normal_scale=0.32, rough=0.32)
    rebuild("Cab_102", base_img=np_to_blender_image("T_C102", gen_wood_tex(0x7A4628, 0x562E18, seed=44)), normal_img=n_wood_h_img, normal_scale=0.28, rough=0.32)
    rebuild("Pan_102", base_img=np_to_blender_image("T_P102", gen_wood_tex(0x7C4727, 0x5D3218, seed=45, vertical=True)), normal_img=n_wood_v_img, normal_scale=0.34, rough=0.35)
    rebuild("Wood_103", base_img=np_to_blender_image("T_W103", gen_wood_tex(0x2F2B28, 0x1F1C1A, seed=46)), normal_img=n_wood_h_img, normal_scale=0.28, rough=0.34)
    rebuild("Cab_103", base_hex=0x22262B, rough=0.28, metal=0.15)
    rebuild("Wood_104", base_img=np_to_blender_image("T_W104", gen_wood_tex(0x4B2F26, 0x311C16, seed=47)), normal_img=n_wood_h_img, normal_scale=0.30, rough=0.28)
    rebuild("Cab_104", base_img=np_to_blender_image("T_C104", gen_wood_tex(0x442A22, 0x2C1914, seed=48)), normal_img=n_wood_h_img, normal_scale=0.26, rough=0.26)
    rebuild("Wood_MainDoor", base_img=np_to_blender_image("T_WMain", gen_wood_tex(0x623E26, 0x3E2414, seed=49, vertical=True)), normal_img=n_wood_v_img, normal_scale=0.34, rough=0.32)
    rebuild("Wood_LobbySlat", base_img=np_to_blender_image("T_WSlat", gen_wood_tex(0x9B764F, 0x6E4E2E, seed=50, vertical=True)), normal_img=n_wood_v_img, normal_scale=0.32, rough=0.36)
    rebuild("Door_RichWood", base_img=np_to_blender_image("T_WDoor", gen_wood_tex(0x5A3A24, 0x3C2314, seed=51, vertical=True)), normal_img=n_wood_v_img, normal_scale=0.32, rough=0.34)

    # Fabrics & Drapes (smooth luxury velvet / linen micro-nap normal map!)
    n_fab_img = np_to_blender_image("T_N_Fabric", height_to_normal(gen_fabric_height(256), strength=0.9), colorspace='Non-Color')
    rebuild("Fab_101", base_img=np_to_blender_image("T_F101", gen_fabric_tex(0x9BB0AA, seed=61)), normal_img=n_fab_img, normal_scale=0.22, rough=0.88)
    rebuild("Acc_101", base_img=np_to_blender_image("T_A101", gen_fabric_tex(0x6F8E7B, seed=62)), normal_img=n_fab_img, normal_scale=0.22, rough=0.82)
    rebuild("Drp_101", base_img=np_to_blender_image("T_D101", gen_fabric_tex(0xA8B8B0, seed=63)), normal_img=n_fab_img, normal_scale=0.18, rough=0.86)
    rebuild("Fab_102", base_img=np_to_blender_image("T_F102", gen_fabric_tex(0x9C352B, seed=64)), normal_img=n_fab_img, normal_scale=0.22, rough=0.86)
    rebuild("Acc_102", base_img=np_to_blender_image("T_A102", gen_fabric_tex(0xD99B26, seed=65)), normal_img=n_fab_img, normal_scale=0.22, rough=0.72)
    rebuild("Drp_102", base_img=np_to_blender_image("T_D102", gen_fabric_tex(0x9A412C, seed=66)), normal_img=n_fab_img, normal_scale=0.18, rough=0.84)
    rebuild("Fab_103", base_img=np_to_blender_image("T_F103", gen_fabric_tex(0x434B54, seed=67)), normal_img=n_fab_img, normal_scale=0.22, rough=0.88)
    rebuild("Acc_103", base_img=np_to_blender_image("T_A103", gen_fabric_tex(0xDA6430, seed=68)), normal_img=n_fab_img, normal_scale=0.22, rough=0.78)
    rebuild("Drp_103", base_img=np_to_blender_image("T_D103", gen_fabric_tex(0x48505A, seed=69)), normal_img=n_fab_img, normal_scale=0.18, rough=0.88)
    rebuild("Fab_104", base_img=np_to_blender_image("T_F104", gen_fabric_tex(0x174854, seed=70)), normal_img=n_fab_img, normal_scale=0.18, rough=0.72)
    rebuild("Acc_104", base_img=np_to_blender_image("T_A104", gen_fabric_tex(0xC9A140, seed=71)), normal_img=n_fab_img, normal_scale=0.18, rough=0.58)
    rebuild("Drp_104", base_img=np_to_blender_image("T_D104", gen_fabric_tex(0x194752, seed=72)), normal_img=n_fab_img, normal_scale=0.16, rough=0.72)

    # Rugs (with subtle woven carpet pile normal map!) & Crisp Modern Gallery Artwork
    n_rug_img = np_to_blender_image("T_N_Rug", height_to_normal(fbm_periodic(256, 256, (10, 20, 36), seed=88), strength=3.0), colorspace='Non-Color')
    rebuild("Rug_101", base_img=np_to_blender_image("T_R101", gen_rug_tex(0xEAE4D8, 0xC9D1CC, 0xDFD6C7, seed=81)), normal_img=n_rug_img, normal_scale=0.55, rough=0.95)
    rebuild("Rug_102", base_img=np_to_blender_image("T_R102", gen_rug_tex(0x8C2F27, 0xC99228, 0x5A261F, seed=82)), normal_img=n_rug_img, normal_scale=0.55, rough=0.95)
    rebuild("Rug_103", base_img=np_to_blender_image("T_R103", gen_rug_tex(0x3F444A, 0xC8CED3, 0xCE6838, seed=83)), normal_img=n_rug_img, normal_scale=0.55, rough=0.95)
    rebuild("Rug_104", base_img=np_to_blender_image("T_R104", gen_rug_tex(0xEAE5DC, 0xC7A659, 0x1F4954, seed=84)), normal_img=n_rug_img, normal_scale=0.55, rough=0.95)
    rebuild("Art_101", base_img=np_to_blender_image("T_Art101", gen_art_tex(0xDCE3DE, 0x8BA396, 0xC9A878, seed=91)), rough=0.55)
    rebuild("Art_102", base_img=np_to_blender_image("T_Art102", gen_art_tex(0xD9A53A, 0x9B3528, 0xF2E1BE, seed=92)), rough=0.55)
    rebuild("Art_103", base_img=np_to_blender_image("T_Art103", gen_art_tex(0x2D333B, 0xDA6430, 0xEAECEF, seed=93)), rough=0.55)
    rebuild("Art_104", base_img=np_to_blender_image("T_Art104", gen_art_tex(0x164652, 0xCFA448, 0xF3EFE8, seed=94)), rough=0.55)

    # Glass, Sheer, Metals & LEDs
    rebuild("Glass_Window", base_hex=0xDCEFF6, rough=0.04, metal=0.05, alpha=0.14, is_blend=True)
    rebuild("Glass_Railing", base_hex=0xD5EEF4, rough=0.05, metal=0.05, alpha=0.22, is_blend=True)
    rebuild("Glass_Shower", base_hex=0xE2F4F8, rough=0.04, metal=0.0, alpha=0.20, is_blend=True)
    rebuild("Sheer_Common", base_hex=0xF7F5F0, rough=0.80, alpha=0.55, is_blend=True)
    rebuild("Frame_Dark", base_hex=0x23292E, rough=0.30, metal=0.72)
    rebuild("Steel_Brushed", base_hex=0xC6CDD2, rough=0.25, metal=0.95)
    rebuild("Lift_Door", base_hex=0xBDC5CB, rough=0.22, metal=0.96)
    rebuild("Brass_Brushed", base_hex=0xD4AC56, rough=0.26, metal=0.96)
    rebuild("Metal_Black", base_hex=0x1A1D20, rough=0.32, metal=0.88)
    rebuild("Mirror", base_hex=0xF0F2F4, rough=0.03, metal=1.0)
    rebuild("Ceramic_White", base_hex=0xF6F6F4, rough=0.14)
    rebuild("TV_Screen", base_hex=0x0B0D10, rough=0.08, metal=0.15)
    rebuild("LED_Warm", base_hex=0xFFE7C2, rough=0.2, emit_hex=0xFFD79A, emit_str=4.0)
    rebuild("LED_Cove", base_hex=0xFFE5BA, rough=0.2, emit_hex=0xFFD28E, emit_str=3.5)
    rebuild("LED_Cool", base_hex=0xF6F9FF, rough=0.2, emit_hex=0xFFF1DA, emit_str=3.5)
    rebuild("LED_Lift", base_hex=0xFFA447, rough=0.2, emit_hex=0xFFA447, emit_str=4.0)

    # 4. Apply clean world-scale box UVs to all meshes
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        nm = o.name
        if "_cnv" in nm:
            apply_box_uvs(o, normalize_face=True)
        elif "Rug" in nm:
            apply_box_uvs(o, normalize_face=True)
        elif nm.startswith(("Fl_", "Lobby_Floor")):
            apply_box_uvs(o, scale=0.68)
        elif nm.startswith("W") or nm.startswith("Ceil"):
            apply_box_uvs(o, scale=0.55)
        elif "BalDeck" in nm:
            apply_box_uvs(o, scale=0.95)
        elif "Curtain" in nm or "Crt" in nm:
            apply_box_uvs(o, scale=1.0)
        else:
            apply_box_uvs(o, scale=0.75)

    # 5. Export GLB (only MESH objects — crisp, light, fast for web!)
    bpy.ops.object.select_all(action='DESELECT')
    mesh_count = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.select_set(True)
            mesh_count += 1

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        use_selection=True,
        export_format='GLB',
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_lights=False,
        export_cameras=False,
        export_draco_mesh_compression_enable=False,
    )

    # 6. Only write basic metadata JSON if missing (preserve full 115-stop tour from build_full_tour.py!)
    if os.path.exists(META_PATH) and "--write-meta" not in __import__("sys").argv:
        glb_mb = os.path.getsize(GLB_PATH) / (1024 * 1024)
        print(f"[EXPORTED] {GLB_PATH} ({glb_mb:.2f} MB, {mesh_count} meshes)")
        print(f"[META] Preserved existing {META_PATH}")
        return

    # Export hero viewpoints + walkthrough keys + lights in Three.js Y-up coords
    S = 43.2
    CX, CY = 527.0, 565.0
    def px_to_t(px, py, z):
        bx = (px - CX) / S
        by = (CY - py) / S
        return [round(bx, 3), round(z, 3), round(-by, 3)]

    viewpoints = [
        {"id": "cutaway",     "label": "Floor Overview", "subtitle": "Complete 1st Floor Cutaway",            "pos": [14.5, 20.5, 16.5], "target": [0.0, 0.8, 0.0], "cutaway": True,  "fov": 38},
        {"id": "lobby",       "label": "Arrival Lobby",  "subtitle": "Lift Core, Marble & Oak Slats",         "pos": px_to_t(527, 468, 1.56), "target": px_to_t(527, 655, 1.40), "cutaway": False, "fov": 62},
        {"id": "101_living",  "label": "101 · Living",   "subtitle": "Scandinavian — Pale Oak & Sage Linen",  "pos": px_to_t(640, 534, 1.50), "target": px_to_t(762, 458, 1.15), "cutaway": False, "fov": 62},
        {"id": "101_bed",     "label": "101 · Bedroom",  "subtitle": "Scandinavian — Corner Windows",         "pos": px_to_t(782, 272, 1.46), "target": px_to_t(888, 200, 1.10), "cutaway": False, "fov": 62},
        {"id": "104_living",  "label": "104 · Living",   "subtitle": "Luxury — Calacatta Marble & Teal",      "pos": px_to_t(412, 534, 1.50), "target": px_to_t(288, 458, 1.15), "cutaway": False, "fov": 62},
        {"id": "104_kitchen", "label": "104 · Kitchen",  "subtitle": "Luxury — Walnut & Marble Counter",      "pos": px_to_t(282, 412, 1.46), "target": px_to_t(178, 355, 1.12), "cutaway": False, "fov": 62},
        {"id": "104_bed",     "label": "104 · Bedroom",  "subtitle": "Luxury — Brass Trim & Sunlight",        "pos": px_to_t(272, 272, 1.46), "target": px_to_t(180, 200, 1.10), "cutaway": False, "fov": 62},
        {"id": "102_living",  "label": "102 · Living",   "subtitle": "Traditional — Teak, Terracotta & Gold", "pos": px_to_t(652, 608, 1.50), "target": px_to_t(772, 668, 1.15), "cutaway": False, "fov": 62},
        {"id": "102_bed",     "label": "102 · Bedroom",  "subtitle": "Traditional — Warm Timber & Brass",     "pos": px_to_t(714, 845, 1.46), "target": px_to_t(789, 922, 1.10), "cutaway": False, "fov": 62},
        {"id": "103_living",  "label": "103 · Living",   "subtitle": "Modern — Slate, Charcoal & Orange",     "pos": px_to_t(404, 608, 1.50), "target": px_to_t(286, 668, 1.15), "cutaway": False, "fov": 62},
        {"id": "103_bed",     "label": "103 · Bedroom",  "subtitle": "Modern — Clean Lines & Cove Glow",      "pos": px_to_t(340, 845, 1.46), "target": px_to_t(265, 922, 1.10), "cutaway": False, "fov": 62},
    ]

    tour = [
        {"t": 0.00, "pos": px_to_t(527, 468, 1.56), "target": px_to_t(527, 655, 1.40), "room": "Arrival Lobby",          "flat": "Lift Core · Marble & Oak Slats"},
        {"t": 0.12, "pos": px_to_t(527, 526, 1.56), "target": px_to_t(610, 536, 1.35), "room": "Entering Flat 101",      "flat": "Scandinavian Residence"},
        {"t": 0.22, "pos": px_to_t(640, 534, 1.52), "target": px_to_t(762, 458, 1.15), "room": "Flat 101 · Living Room", "flat": "Pale Oak & Sage Linen"},
        {"t": 0.34, "pos": px_to_t(765, 495, 1.52), "target": px_to_t(795, 360, 1.15), "room": "Flat 101 · Kitchen View","flat": "Scandinavian Residence"},
        {"t": 0.44, "pos": px_to_t(527, 536, 1.54), "target": px_to_t(435, 536, 1.35), "room": "Lobby Crossing",         "flat": "Toward Flat 104 · Luxury"},
        {"t": 0.56, "pos": px_to_t(412, 534, 1.52), "target": px_to_t(288, 458, 1.15), "room": "Flat 104 · Living Room", "flat": "Calacatta Marble, Teal & Brass"},
        {"t": 0.67, "pos": px_to_t(286, 445, 1.50), "target": px_to_t(190, 355, 1.12), "room": "Flat 104 · Kitchen",     "flat": "Walnut Cabinets & Marble Counter"},
        {"t": 0.78, "pos": px_to_t(527, 580, 1.54), "target": px_to_t(635, 600, 1.35), "room": "Entering Flat 102",      "flat": "Traditional Residence"},
        {"t": 0.88, "pos": px_to_t(652, 608, 1.52), "target": px_to_t(772, 668, 1.15), "room": "Flat 102 · Living Room", "flat": "Teak, Terracotta & Gold"},
        {"t": 0.94, "pos": px_to_t(527, 592, 1.54), "target": px_to_t(410, 600, 1.35), "room": "Entering Flat 103",      "flat": "Modern Residence"},
        {"t": 1.00, "pos": px_to_t(404, 608, 1.52), "target": px_to_t(286, 668, 1.15), "room": "Flat 103 · Living Room", "flat": "Slate, Charcoal & Burnt Orange"},
    ]

    with open(META_PATH, "w", encoding="utf-8") as f:
        json.dump({
            "lights": lights_meta,
            "viewpoints": viewpoints,
            "tour": tour,
        }, f, indent=2)

    glb_mb = os.path.getsize(GLB_PATH) / (1024 * 1024)
    print(f"[EXPORTED] {GLB_PATH} ({glb_mb:.2f} MB, {mesh_count} meshes)")
    print(f"[META] {META_PATH} ({len(lights_meta)} lights, {len(viewpoints)} viewpoints, {len(tour)} tour stops)")

if __name__ == "__main__":
    main()
