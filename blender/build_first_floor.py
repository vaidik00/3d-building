"""
Premium 1st-Floor Architectural Walkthrough Generator (Blender 5.3+)
Building: Proposed Residential Building, Sr. No. 104/32, Malyan
Scope: Complete 1st floor with ceiling, recessed tray cove lights, lobby, lift,
       staircase, balconies, and all 4 styled flats:
         - Flat 101 (NE): Scandinavian
         - Flat 102 (SE): Traditional
         - Flat 103 (SW): Modern
         - Flat 104 (NW): Luxury

Usage:
  blender --background --python build_first_floor.py -- [--stills] [--cutaway] [--benchmark] [--walkthrough]
"""

import math
import os
import sys
import time
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

# -----------------------------------------------------------------------------
# CLI ARGUMENTS
# -----------------------------------------------------------------------------
argv = sys.argv
if "--" in argv:
    ARGS = argv[argv.index("--") + 1:]
else:
    ARGS = []

def get_arg_val(flag, default=None):
    if flag in ARGS:
        idx = ARGS.index(flag)
        if idx + 1 < len(ARGS):
            return ARGS[idx + 1]
    return default

DO_STILLS = "--stills" in ARGS
DO_CUTAWAY = "--cutaway" in ARGS
DO_BENCHMARK = "--benchmark" in ARGS
DO_WALKTHROUGH = "--walkthrough" in ARGS
OUT_DIR = get_arg_val("--out", os.path.dirname(os.path.abspath(__file__)))
os.makedirs(OUT_DIR, exist_ok=True)
BLEND_PATH = os.path.join(OUT_DIR, "first_floor_premium.blend")

RENDER_RES_X = int(get_arg_val("--res-x", 1280))
RENDER_RES_Y = int(get_arg_val("--res-y", 720))
RENDER_SAMPLES = int(get_arg_val("--samples", 48))
FRAME_START = int(get_arg_val("--start", 1))
FRAME_END = int(get_arg_val("--end", 480))
FRAME_STEP = int(get_arg_val("--step", 1))

# -----------------------------------------------------------------------------
# COORDINATE SYSTEM (exact match to HTML plan, mapped right-handed Z-up)
# -----------------------------------------------------------------------------
S = 43.2  # px per meter
CX, CY = 527.0, 565.0  # building centerline in drawing px

def px_to_x(p):
    return (p - CX) / S

def py_to_y(q):
    # North (smaller drawing y) -> +Y in Blender
    return (CY - q) / S

def mirror_px(p):
    return 1054.0 - p

SLAB_BOTTOM = 0.00
SLAB_TOP = 0.15
FLOOR_TOP = 0.165
WALL_BASE = SLAB_TOP
WALL_TOP = 2.85          # clear height 2.70 m structural
CEIL_DROP_Z = 2.66       # dropped gypsum soffit bottom
CEIL_TRAY_Z = 2.81       # recessed tray top
CEIL_SLAB_TOP = 3.00     # full floor slab above
EXT_WALL_T = 0.18
INT_WALL_T = 0.13
EYE_Z = 1.60             # architectural eye height (1.435 m above floor finish)

# -----------------------------------------------------------------------------
# SCENE RESET & COLLECTIONS
# -----------------------------------------------------------------------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def get_col(name, parent=None):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col

COLS = {}
def init_collections():
    root = bpy.context.scene.collection
    for n in [
        "Architecture", "Ceiling", "Openings", "Curtains",
        "Balconies", "Lobby_Stair_Lift", "Lighting", "Exterior",
        "Flat_101_Scandinavian", "Flat_102_Traditional",
        "Flat_103_Modern", "Flat_104_Luxury", "Camera"
    ]:
        COLS[n] = get_col(n)

# -----------------------------------------------------------------------------
# COLOR & PROCEDURAL PBR MATERIAL LIBRARY
# -----------------------------------------------------------------------------
def hex_rgba(h, a=1.0):
    if isinstance(h, str):
        h = int(h.lstrip("#"), 16)
    r = ((h >> 16) & 0xFF) / 255.0
    g = ((h >> 8) & 0xFF) / 255.0
    b = (h & 0xFF) / 255.0
    # convert sRGB -> linear
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), a)

MATS = {}

def new_mat(name):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (250, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    MATS[name] = m
    return m

def mat_solid(name, color_hex, rough=0.45, metal=0.0, coat=0.0, sheen=0.0, emit_hex=None, emit_str=0.0, mis_emit=False):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    if emit_hex is not None and emit_str > 0:
        bsdf.inputs["Emission Color"].default_value = hex_rgba(emit_hex)
        bsdf.inputs["Emission Strength"].default_value = emit_str
        # Disable MIS sampling on decorative LED strips so CPU Cycles renders 5-10x faster!
        if not mis_emit and hasattr(m, "cycles") and hasattr(m.cycles, "emission_sampling"):
            m.cycles.emission_sampling = 'NONE'
    return m

def mat_plaster(name, color_hex, rough=0.82, bump_str=0.035):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 18.0
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Roughness"].default_value = 0.65
    nt.links.new(tex.outputs["Object"], noise.inputs["Vector"])

    # subtle tonal variation
    c1 = hex_rgba(color_hex)
    c2 = (c1[0] * 0.94, c1[1] * 0.935, c1[2] * 0.925, 1.0)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = c1
    mix.inputs[7].default_value = c2
    nt.links.new(noise.outputs["Fac"], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_str
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Roughness"].default_value = rough
    return m

def mat_wood(name, col_a, col_b, scale=4.0, rough=0.38, coat=0.18, grain_axis="X"):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    if grain_axis == "X":
        mp.inputs["Scale"].default_value = (scale * 0.35, scale * 3.8, scale * 3.8)
    else:
        mp.inputs["Scale"].default_value = (scale * 3.8, scale * 0.35, scale * 3.8)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Y" if grain_axis == "X" else "X"
    wave.inputs["Scale"].default_value = 2.6
    wave.inputs["Distortion"].default_value = 6.5
    wave.inputs["Detail"].default_value = 5.0
    nt.links.new(mp.outputs["Vector"], wave.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = hex_rgba(col_a)
    mix.inputs[7].default_value = hex_rgba(col_b)
    nt.links.new(wave.outputs["Fac"], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = max(0.12, rough - 0.10)
    rmap.inputs["To Max"].default_value = min(0.85, rough + 0.12)
    nt.links.new(wave.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.04
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.22
    return m

def mat_plank_floor(name, col_a, col_b, plank_w=0.19, plank_l=1.35, rough=0.34, coat=0.22):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")

    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.43
    brick.inputs["Scale"].default_value = 1.0
    brick.inputs["Mortar Size"].default_value = 0.004
    brick.inputs["Mortar Smooth"].default_value = 0.2
    brick.inputs["Brick Width"].default_value = plank_l
    brick.inputs["Row Height"].default_value = plank_w
    brick.inputs["Color1"].default_value = hex_rgba(col_a)
    brick.inputs["Color2"].default_value = hex_rgba(col_b)
    brick.inputs["Mortar"].default_value = hex_rgba(0x4A3A2C)
    nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])

    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.2, 16.0, 1.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.5
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 0.16
    nt.links.new(brick.outputs["Color"], mix.inputs[6])
    nt.links.new(noise.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.003
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Roughness"].default_value = rough
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.18
    return m

def mat_tile_floor(name, col_a, col_b, grout_hex=0x5A5854, tile_size=0.80, rough=0.22, coat=0.35):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")

    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.inputs["Scale"].default_value = 1.0
    brick.inputs["Mortar Size"].default_value = 0.006
    brick.inputs["Mortar Smooth"].default_value = 0.1
    brick.inputs["Brick Width"].default_value = tile_size
    brick.inputs["Row Height"].default_value = tile_size
    brick.inputs["Color1"].default_value = hex_rgba(col_a)
    brick.inputs["Color2"].default_value = hex_rgba(col_b)
    brick.inputs["Mortar"].default_value = hex_rgba(grout_hex)
    nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 4.2
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Distortion"].default_value = 1.2
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 0.12
    nt.links.new(brick.outputs["Color"], mix.inputs[6])
    nt.links.new(noise.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.05
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Roughness"].default_value = rough
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.10
    return m

def mat_marble(name, base_hex=0xEEEAE2, vein_hex=0xB89E72, scale=1.4, rough=0.11, tile_size=1.20):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "DIAGONAL"
    wave.inputs["Scale"].default_value = scale
    wave.inputs["Distortion"].default_value = 8.5
    wave.inputs["Detail"].default_value = 7.0
    wave.inputs["Detail Scale"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = hex_rgba(base_hex)
    e1 = ramp.color_ramp.elements.new(0.90)
    e1.color = hex_rgba(base_hex)
    ramp.color_ramp.elements[2].position = 0.985
    # Delicate, refined veins (never harsh or cowhide-like)
    b_c = hex_rgba(base_hex)
    v_c = hex_rgba(vein_hex)
    ramp.color_ramp.elements[2].color = (
        b_c[0] * 0.58 + v_c[0] * 0.42,
        b_c[1] * 0.58 + v_c[1] * 0.42,
        b_c[2] * 0.58 + v_c[2] * 0.42,
        1.0,
    )
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])

    if tile_size and tile_size > 0:
        brick = nt.nodes.new("ShaderNodeTexBrick")
        brick.offset = 0.0
        brick.inputs["Scale"].default_value = 1.0
        brick.inputs["Mortar Size"].default_value = 0.004
        brick.inputs["Mortar Smooth"].default_value = 0.05
        brick.inputs["Brick Width"].default_value = tile_size
        brick.inputs["Row Height"].default_value = tile_size
        brick.inputs["Color1"].default_value = (1, 1, 1, 1)
        brick.inputs["Color2"].default_value = (0.98, 0.97, 0.95, 1)
        brick.inputs["Mortar"].default_value = hex_rgba(0x9A9288)
        nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        nt.links.new(ramp.outputs["Color"], mix.inputs[6])
        nt.links.new(brick.outputs["Color"], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.04
        bump.inputs["Distance"].default_value = 0.002
        nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = rough
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.65
        bsdf.inputs["Coat Roughness"].default_value = 0.05
    return m

def mat_fabric(name, color_hex, rough=0.88, sheen=0.65, weave_scale=95.0):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = weave_scale
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    c1 = hex_rgba(color_hex)
    c2 = (c1[0] * 0.80, c1[1] * 0.80, c1[2] * 0.80, 1.0)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = c1
    mix.inputs[7].default_value = c2
    nt.links.new(noise.outputs["Fac"], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.09
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Roughness"].default_value = rough
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        bsdf.inputs["Sheen Roughness"].default_value = 0.45
    return m

def mat_arch_glass(name="ArchGlass", tint_hex=0xDCEEF4, rough=0.02, alpha=0.14):
    """Architectural thin glass using Light Path so sunlight enters cleanly with zero noise."""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    lp = nt.nodes.new("ShaderNodeLightPath")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    trans.inputs["Color"].default_value = hex_rgba(0xFFFFFF)
    gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Color"].default_value = hex_rgba(tint_hex)
    gloss.inputs["Roughness"].default_value = rough
    fres = nt.nodes.new("ShaderNodeLayerWeight")
    fres.inputs["Blend"].default_value = 0.08 + alpha * 0.4

    mix_vis = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(fres.outputs["Facing"], mix_vis.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix_vis.inputs[1])
    nt.links.new(gloss.outputs["BSDF"], mix_vis.inputs[2])

    mix_shd = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Shadow Ray"], mix_shd.inputs["Fac"])
    nt.links.new(mix_vis.outputs["Shader"], mix_shd.inputs[1])
    nt.links.new(trans.outputs["BSDF"], mix_shd.inputs[2])
    nt.links.new(mix_shd.outputs["Shader"], out.inputs["Surface"])
    MATS[name] = m
    return m

def mat_sheer_curtain(name, color_hex=0xF7F5F0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = 0.78
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.5
    trans = nt.nodes.new("ShaderNodeBsdfTranslucent")
    trans.inputs["Color"].default_value = hex_rgba(color_hex)
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.inputs["Fac"].default_value = 0.72
    nt.links.new(bsdf.outputs["BSDF"], mix.inputs[1])
    nt.links.new(trans.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    MATS[name] = m
    return m

def mat_mirror(name="Mirror"):
    if name in MATS:
        return MATS[name]
    return mat_solid(name, 0xF0F2F4, rough=0.02, metal=1.0)

def mat_artwork(name, palette):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexNoise")
    vor.inputs["Scale"].default_value = 3.2
    vor.inputs["Distortion"].default_value = 1.6
    vor.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Generated"], vor.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_rgba(palette[0])
    e = ramp.color_ramp.elements.new(0.55)
    e.color = hex_rgba(palette[1])
    ramp.color_ramp.elements[2].position = 0.80
    ramp.color_ramp.elements[2].color = hex_rgba(palette[2])
    nt.links.new(vor.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.55
    return m

def mat_rug(name, c1, c2, c3):
    if name in MATS:
        return MATS[name]
    m = new_mat(name)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.inputs["Scale"].default_value = 5.5
    wave.inputs["Distortion"].default_value = 2.0
    nt.links.new(tc.outputs["Generated"], wave.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[0].color = hex_rgba(c1)
    e = ramp.color_ramp.elements.new(0.5)
    e.color = hex_rgba(c2)
    ramp.color_ramp.elements[2].position = 0.85
    ramp.color_ramp.elements[2].color = hex_rgba(c3)
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 180.0
    noise.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.96
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.55
    return m

def init_common_mats():
    mat_plaster("Wall_Base", 0xF2EFE9, rough=0.82)
    mat_plaster("Wall_Ext", 0xEAE4D9, rough=0.86, bump_str=0.05)
    mat_plaster("Ceiling_Gypsum", 0xF8F7F3, rough=0.85, bump_str=0.015)
    mat_tile_floor("Slab_Concrete", 0xA8AAA6, 0x9FA29E, 0x7A7D7A, tile_size=1.0, rough=0.55, coat=0.0)
    mat_tile_floor("Balcony_Tile", 0xB8B0A3, 0xADA497, 0x787268, tile_size=0.60, rough=0.42, coat=0.10)
    mat_marble("Lobby_Marble", 0xEAE5DC, 0x8F877D, scale=1.2, rough=0.12, tile_size=1.0)
    mat_marble("Stair_Marble", 0xE6E0D6, 0xA1988C, scale=1.6, rough=0.16, tile_size=0.0)
    mat_marble("Counter_White", 0xF5F4F0, 0xBFC0BE, scale=1.8, rough=0.12, tile_size=0.0)
    mat_marble("Counter_Dark", 0x26282A, 0x9D9890, scale=2.2, rough=0.14, tile_size=0.0)
    mat_marble("Bath_Wall_Tile", 0xECEAE4, 0xBDB8AF, scale=1.8, rough=0.18, tile_size=0.60)
    mat_solid("Frame_Dark", 0x23292E, rough=0.32, metal=0.65)
    mat_solid("Steel_Brushed", 0xC6CDD2, rough=0.26, metal=0.95)
    mat_solid("Brass_Brushed", 0xCFA652, rough=0.28, metal=0.96)
    mat_solid("Metal_Black", 0x1A1D20, rough=0.30, metal=0.88)
    mat_solid("Ceramic_White", 0xF6F6F4, rough=0.14, coat=0.75)
    mat_solid("TV_Screen", 0x0B0D10, rough=0.08, metal=0.1, coat=0.85)
    mat_solid("Soil", 0x3D2E22, rough=0.95)
    mat_solid("Leaf_Dark", 0x2A5431, rough=0.45, coat=0.18)
    mat_solid("Leaf_Light", 0x3E7342, rough=0.42, coat=0.22)
    mat_solid("Pot_Ceramic", 0xD8D0C5, rough=0.52)
    mat_solid("LED_Warm", 0xFFE3B8, rough=0.2, emit_hex=0xFFD79A, emit_str=9.0)
    mat_solid("LED_Cove", 0xFFE2B0, rough=0.2, emit_hex=0xFFD28E, emit_str=6.5)
    mat_solid("LED_Cool", 0xF4F7FF, rough=0.2, emit_hex=0xFFF0D8, emit_str=7.5)
    mat_solid("LED_Lift", 0xFF9F43, rough=0.2, emit_hex=0xFFA447, emit_str=9.0)
    mat_solid("Lift_Door", 0xB8C0C6, rough=0.22, metal=0.96)
    mat_solid("Door_RichWood", 0x5A3A24, rough=0.34, coat=0.25)
    mat_wood("Wood_MainDoor", 0x623E26, 0x3E2414, scale=3.5, rough=0.32, coat=0.28, grain_axis="Y")
    mat_wood("Wood_LobbySlat", 0x9B764F, 0x6E4E2E, scale=4.5, rough=0.36, coat=0.18, grain_axis="Y")
    mat_arch_glass("Glass_Window", 0xE8F4F8, rough=0.015, alpha=0.05)
    mat_arch_glass("Glass_Railing", 0xDDF0F5, rough=0.02, alpha=0.07)
    mat_arch_glass("Glass_Shower", 0xE6F4F7, rough=0.02, alpha=0.10)
    mat_mirror("Mirror")
    mat_solid("Book_A", 0xEAE4D8, rough=0.65)
    mat_solid("Book_B", 0x354B59, rough=0.65)
    mat_solid("Book_C", 0x8F4F3A, rough=0.65)
    mat_solid("Mattress_White", 0xF3F1EC, rough=0.86, sheen=0.45)

# -----------------------------------------------------------------------------
# GEOMETRY PRIMITIVES (with optional subtle bevel for realism)
# -----------------------------------------------------------------------------
def add_box(name, cx, cy, cz, sx, sy, sz, mat, col_name="Architecture", bevel=0.0, rot_z=0.0, segs=2):
    if sx < 0.004 or sy < 0.004 or sz < 0.004:
        return None
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
    if bevel > 0.0:
        b = min(bevel, sx * 0.25, sy * 0.25, sz * 0.25)
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=segs, affect='EDGES', clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    # Flat faces stay crisp (zero pillow-shading artifacts on metal/wood doors & fridges!)
    if bevel > 0.0:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (cx, cy, cz)
    if rot_z != 0.0:
        obj.rotation_euler = (0.0, 0.0, rot_z)
    obj.data.materials.append(mat)
    if bevel > 0.0:
        wn = obj.modifiers.new("WeightedNormal", 'WEIGHTED_NORMAL')
        wn.keep_sharp = False
    COLS[col_name].objects.link(obj)
    return obj

def add_cyl(name, cx, cy, cz, r, h, mat, col_name="Architecture", verts=24, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r, radius2=r, depth=h)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, r * 0.25, h * 0.25), segments=2, affect='EDGES', clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (cx, cy, cz)
    obj.data.materials.append(mat)
    COLS[col_name].objects.link(obj)
    return obj

def add_rect_px(name, x1, y1, x2, y2, z0, h, mat, col_name="Architecture", bevel=0.0):
    bx1, bx2 = px_to_x(x1), px_to_x(x2)
    by1, by2 = py_to_y(y1), py_to_y(y2)
    cx = (bx1 + bx2) / 2.0
    cy = (by1 + by2) / 2.0
    sx = abs(bx2 - bx1)
    sy = abs(by2 - by1)
    return add_box(name, cx, cy, z0 + h / 2.0, sx, sy, h, mat, col_name, bevel=bevel)

def add_text_plaque(name, text, x, y, z, rot_z, size=0.11, mat=None, col_name="Lobby_Stair_Lift"):
    curve = bpy.data.curves.new(name=name, type='FONT')
    curve.body = text
    curve.size = size
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.extrude = 0.008
    obj = bpy.data.objects.new(name, curve)
    obj.location = (x, y, z)
    obj.rotation_euler = (math.pi / 2.0, 0.0, rot_z)
    if mat:
        obj.data.materials.append(mat)
    COLS[col_name].objects.link(obj)
    return obj

def add_area_light(name, cx, cy, cz, sx, sy, energy, color_hex=0xFFF0D4, rot_euler=(0, 0, 0), spread_deg=110):
    ld = bpy.data.lights.new(name=name, type='AREA')
    ld.shape = 'RECTANGLE'
    ld.size = sx
    ld.size_y = sy
    ld.energy = energy
    ld.color = hex_rgba(color_hex)[:3]
    if hasattr(ld, "spread"):
        ld.spread = math.radians(spread_deg)
    obj = bpy.data.objects.new(name, ld)
    obj.location = (cx, cy, cz)
    obj.rotation_euler = rot_euler
    COLS["Lighting"].objects.link(obj)
    return obj

def add_spot_light(name, cx, cy, cz, energy, color_hex=0xFFE4BE, spot_deg=78, blend=0.45, radius=0.06):
    ld = bpy.data.lights.new(name=name, type='SPOT')
    ld.energy = energy
    ld.color = hex_rgba(color_hex)[:3]
    ld.spot_size = math.radians(spot_deg)
    ld.spot_blend = blend
    ld.shadow_soft_size = radius
    obj = bpy.data.objects.new(name, ld)
    obj.location = (cx, cy, cz)
    COLS["Lighting"].objects.link(obj)
    return obj

# -----------------------------------------------------------------------------
# FLOOR PLAN DATA (exact west-half pixels from pasted HTML)
# -----------------------------------------------------------------------------
# (x1, y1, x2, y2, thickness, is_exterior, mirror_flag)
# Note: centerline party wall x=527 is marked mirror_flag=False so it isn't doubled.
WALLS_WEST = [
    (133, 155, 463, 155, EXT_WALL_T, True, True),
    (133, 155, 133, 425, EXT_WALL_T, True, True),
    (304, 155, 304, 295, INT_WALL_T, False, True),
    (304, 358, 304, 425, INT_WALL_T, False, True),
    (463, 112, 463, 295, EXT_WALL_T, True, True),
    (133, 295, 463, 295, INT_WALL_T, False, True),
    (360, 295, 360, 358, INT_WALL_T, False, True),
    (304, 358, 463, 358, INT_WALL_T, False, True),
    (410, 358, 410, 425, INT_WALL_T, False, True),
    (133, 425, 253, 425, INT_WALL_T, False, True),
    (304, 425, 463, 425, INT_WALL_T, False, True),
    (463, 295, 463, 655, INT_WALL_T, False, True),
    (225, 425, 225, 698, EXT_WALL_T, True, True),
    (180, 563, 463, 563, INT_WALL_T, False, True),
    (180, 698, 370, 698, INT_WALL_T, False, True),
    (410, 698, 432, 698, INT_WALL_T, False, True),
    (225, 698, 225, 813, EXT_WALL_T, True, True),
    (364, 698, 364, 813, INT_WALL_T, False, True),
    (180, 813, 364, 813, INT_WALL_T, False, True),
    (416, 698, 416, 800, INT_WALL_T, False, True),
    (416, 800, 527, 800, INT_WALL_T, False, True),
    (490, 655, 490, 800, INT_WALL_T, False, True),
    (435, 800, 435, 865, INT_WALL_T, False, True),
    (364, 865, 527, 865, INT_WALL_T, False, True),
    (217, 813, 217, 1005, EXT_WALL_T, True, True),
    (364, 813, 364, 1005, INT_WALL_T, False, True),
    (217, 1005, 527, 1005, EXT_WALL_T, True, True),
    (527, 800, 527, 1005, INT_WALL_T, False, False),  # centerline party wall (once!)
    (463, 275, 527, 275, EXT_WALL_T, True, True),    # stair north outer wall
    (463, 655, 492, 655, INT_WALL_T, False, True),
    (433, 698, 490, 698, INT_WALL_T, False, True),
    (492, 660, 527, 660, INT_WALL_T, False, True),   # lift north wall
    (492, 660, 492, 732, INT_WALL_T, False, True),   # lift side wall
    (492, 732, 527, 732, INT_WALL_T, False, True),   # lift south wall
]

# Opening types: (width_m, height_m, sill_m)
OPEN_TYPES = {
    'W1': (2.40, 2.35, 0.00),   # Balcony sliding door
    'W2': (2.40, 1.75, 0.60),   # Bedroom wide window
    'W4': (2.10, 1.75, 0.60),   # Staircase north window
    'W5': (0.60, 1.15, 1.20),   # Bathroom ventilator
    'W6': (1.50, 2.35, 0.00),   # Kitchen balcony sliding door
    'D1': (0.90, 2.25, 0.00),   # Main & bedroom door
    'D2': (0.75, 2.20, 0.00),   # Bathroom door
    'O':  (1.00, 2.25, 0.00),   # Open passage
    'L':  (1.00, 2.20, 0.00),   # Lift door (centered on x=527)
}

OPENINGS_WEST = [
    ('W2', 218, 155), ('W1', 383, 155), ('W2', 133, 225), ('W6', 133, 360),
    ('W1', 225, 497), ('W1', 225, 635), ('W6', 225, 762), ('W2', 217, 912),
    ('W2', 295, 1005), ('W2', 445, 1005),
    ('D1', 280, 295), ('D1', 323, 295), ('D2', 385, 295), ('D2', 304, 400),
    ('D1', 463, 540), ('D1', 463, 585), ('D1', 364, 835), ('D1', 388, 865),
    ('D2', 416, 775), ('D2', 455, 865),
    ('W5', 410, 392), ('W5', 437, 358), ('W5', 490, 765), ('W5', 510, 800),
    ('O', 364, 757),
]

# Centerline openings handled ONCE across mirrored segments
OPENINGS_CENTER = [
    ('W4', 527, 275, True),  # horizontal wall at y=275
    ('L',  527, 660, True),  # horizontal wall at y=660
]

def build_window_assembly(name, cx, cy, z0, z1, width, thick, horiz, wtype, side_sign):
    frame_mat = MATS["Frame_Dark"]
    glass_mat = MATS["Glass_Window"]
    h = z1 - z0
    ft = 0.045
    fd = thick + 0.025
    # outer frame
    if horiz:
        add_box(f"{name}_ft", cx, cy, z1 - ft / 2, width, fd, ft, frame_mat, "Openings")
        add_box(f"{name}_fb", cx, cy, z0 + ft / 2, width, fd, ft, frame_mat, "Openings")
        add_box(f"{name}_fl", cx - width / 2 + ft / 2, cy, (z0 + z1) / 2, ft, fd, h, frame_mat, "Openings")
        add_box(f"{name}_fr", cx + width / 2 - ft / 2, cy, (z0 + z1) / 2, ft, fd, h, frame_mat, "Openings")
        # granite sill for non-floor-height windows
        if wtype in ('W2', 'W4', 'W5'):
            add_box(f"{name}_sill", cx, cy, z0 - 0.015, width + 0.06, thick + 0.07, 0.032, MATS["Counter_Dark"], "Openings", bevel=0.004)
        # mullions
        n_panes = 3 if width >= 2.0 else (2 if width >= 1.2 else 1)
        for i in range(1, n_panes):
            mx = cx - width / 2 + width * i / n_panes
            add_box(f"{name}_m{i}", mx, cy, (z0 + z1) / 2, 0.032, 0.065, h - ft, frame_mat, "Openings")
        add_box(f"{name}_glass", cx, cy, (z0 + z1) / 2, width - ft, 0.014, h - ft, glass_mat, "Openings")
        # sliding handle on W1 / W6
        if wtype in ('W1', 'W6'):
            add_box(f"{name}_hdl", cx + 0.08, cy + 0.04, z0 + 1.05, 0.02, 0.025, 0.22, MATS["Steel_Brushed"], "Openings")
    else:
        add_box(f"{name}_ft", cx, cy, z1 - ft / 2, fd, width, ft, frame_mat, "Openings")
        add_box(f"{name}_fb", cx, cy, z0 + ft / 2, fd, width, ft, frame_mat, "Openings")
        add_box(f"{name}_fl", cx, cy - width / 2 + ft / 2, (z0 + z1) / 2, fd, ft, h, frame_mat, "Openings")
        add_box(f"{name}_fr", cx, cy + width / 2 - ft / 2, (z0 + z1) / 2, fd, ft, h, frame_mat, "Openings")
        if wtype in ('W2', 'W4', 'W5'):
            add_box(f"{name}_sill", cx, cy, z0 - 0.015, thick + 0.07, width + 0.06, 0.032, MATS["Counter_Dark"], "Openings", bevel=0.004)
        n_panes = 3 if width >= 2.0 else (2 if width >= 1.2 else 1)
        for i in range(1, n_panes):
            my = cy - width / 2 + width * i / n_panes
            add_box(f"{name}_m{i}", cx, my, (z0 + z1) / 2, 0.065, 0.032, h - ft, frame_mat, "Openings")
        add_box(f"{name}_glass", cx, cy, (z0 + z1) / 2, 0.014, width - ft, h - ft, glass_mat, "Openings")
        if wtype in ('W1', 'W6'):
            add_box(f"{name}_hdl", cx + 0.04, cy + 0.08, z0 + 1.05, 0.025, 0.02, 0.22, MATS["Steel_Brushed"], "Openings")

def build_door_assembly(name, px_mid, py_mid, width, height, thick, horiz, open_angle=1.15, is_main=False, hinge_at_max=False, swing_sign=1.0):
    cx, cy = px_to_x(px_mid), py_to_y(py_mid)
    frame_mat = MATS["Wood_MainDoor"] if is_main else MATS["Door_RichWood"]
    leaf_mat = MATS["Wood_MainDoor"] if is_main else MATS["Door_RichWood"]
    handle_mat = MATS["Brass_Brushed"] if is_main else MATS["Steel_Brushed"]
    ft = 0.055
    fd = thick + 0.04
    z0 = WALL_BASE
    z1 = WALL_BASE + height
    leaf_w = width - ft * 2
    leaf_h = z1 - ft - FLOOR_TOP
    sgn_len = -1.0 if hinge_at_max else 1.0

    # Architrave / frame
    if horiz:
        add_box(f"{name}_ft", cx, cy, z1 - ft / 2, width, fd, ft, frame_mat, "Openings", bevel=0.005)
        add_box(f"{name}_fl", cx - width / 2 + ft / 2, cy, (z0 + z1) / 2, ft, fd, height, frame_mat, "Openings", bevel=0.005)
        add_box(f"{name}_fr", cx + width / 2 - ft / 2, cy, (z0 + z1) / 2, ft, fd, height, frame_mat, "Openings", bevel=0.005)
        hinge = Vector((cx + (width / 2 - ft) if hinge_at_max else cx - (width / 2 - ft), cy, FLOOR_TOP))
        # Closed leaf extends along (+X if not hinge_at_max else -X).
        # swing_sign = +1 -> North (+Y), -1 -> South (-Y).
        rot_z = (-swing_sign if hinge_at_max else swing_sign) * open_angle
        piv = bpy.data.objects.new(f"{name}_piv", None)
        piv.location = hinge
        piv.rotation_euler = (0.0, 0.0, rot_z)
        COLS["Openings"].objects.link(piv)
        leaf = add_box(f"{name}_leaf", sgn_len * leaf_w / 2, 0, leaf_h / 2, leaf_w, 0.042, leaf_h, leaf_mat, "Openings", bevel=0.006)
        leaf.parent = piv
        for pz in (0.48, 1.38):
            p = add_box(f"{name}_pan{pz:.1f}", sgn_len * leaf_w / 2, 0, pz, leaf_w - 0.16, 0.052, 0.62, frame_mat, "Openings", bevel=0.005)
            p.parent = piv
        for sy in (-0.042, 0.042):
            hl = add_box(f"{name}_hdl{sy:.2f}", sgn_len * (leaf_w - 0.10), sy, 0.96, 0.12 if not is_main else 0.024, 0.022, 0.024 if not is_main else 0.42, handle_mat, "Openings", bevel=0.004)
            hl.parent = piv
    else:
        add_box(f"{name}_ft", cx, cy, z1 - ft / 2, fd, width, ft, frame_mat, "Openings", bevel=0.005)
        add_box(f"{name}_fl", cx, cy - width / 2 + ft / 2, (z0 + z1) / 2, fd, ft, height, frame_mat, "Openings", bevel=0.005)
        add_box(f"{name}_fr", cx, cy + width / 2 - ft / 2, (z0 + z1) / 2, fd, ft, height, frame_mat, "Openings", bevel=0.005)
        hinge = Vector((cx, cy + (width / 2 - ft) if hinge_at_max else cy - (width / 2 - ft), FLOOR_TOP))
        # Closed leaf extends along (+Y if not hinge_at_max else -Y).
        # swing_sign = +1 -> East (+X), -1 -> West (-X).
        rot_z = (swing_sign if hinge_at_max else -swing_sign) * open_angle
        piv = bpy.data.objects.new(f"{name}_piv", None)
        piv.location = hinge
        piv.rotation_euler = (0.0, 0.0, rot_z)
        COLS["Openings"].objects.link(piv)
        leaf = add_box(f"{name}_leaf", 0, sgn_len * leaf_w / 2, leaf_h / 2, 0.042, leaf_w, leaf_h, leaf_mat, "Openings", bevel=0.006)
        leaf.parent = piv
        for pz in (0.48, 1.38):
            p = add_box(f"{name}_pan{pz:.1f}", 0, sgn_len * leaf_w / 2, pz, 0.052, leaf_w - 0.16, 0.62, frame_mat, "Openings", bevel=0.005)
            p.parent = piv
        for sx in (-0.042, 0.042):
            hl = add_box(f"{name}_hdl{sx:.2f}", sx, sgn_len * (leaf_w - 0.10), 0.96, 0.022, 0.12 if not is_main else 0.024, 0.024 if not is_main else 0.42, handle_mat, "Openings", bevel=0.004)
            hl.parent = piv

def build_curtain_pair(name, cx, cy, width, z_bottom, z_top, horiz, normal_offset, drape_mat, sheer_mat):
    """Pleated curtains (drapes on sides + sheer center backing) for premium softness."""
    bm_d = bmesh.new()
    bm_s = bmesh.new()
    h = z_top - z_bottom
    n_pleats = 7
    drape_w = width * 0.24

    def add_pleat_sheet(bm, u_start, u_end, v_off, amp):
        segs_u = 18
        segs_z = 2
        grid = []
        for iz in range(segs_z + 1):
            z = z_bottom + h * iz / segs_z
            row = []
            for iu in range(segs_u + 1):
                t = iu / segs_u
                u = u_start + (u_end - u_start) * t
                wob = math.sin(t * n_pleats * math.pi * 2.0) * amp
                if horiz:
                    co = (cx + u, cy + v_off + wob, z)
                else:
                    co = (cx + v_off + wob, cy + u, z)
                row.append(bm.verts.new(co))
            grid.append(row)
        for iz in range(segs_z):
            for iu in range(segs_u):
                bm.faces.new((grid[iz][iu], grid[iz][iu + 1], grid[iz + 1][iu + 1], grid[iz + 1][iu]))

    # Sheer panels framing the sliding doors (wide sunlit opening in center!)
    add_pleat_sheet(bm_s, -width * 0.50, -width * 0.22, normal_offset * 0.88, 0.018)
    add_pleat_sheet(bm_s, width * 0.22, width * 0.50, normal_offset * 0.88, 0.018)
    # Heavy drapes framing each side
    add_pleat_sheet(bm_d, -width * 0.60, -width * 0.60 + drape_w, normal_offset * 1.18, 0.036)
    add_pleat_sheet(bm_d, width * 0.60 - drape_w, width * 0.60, normal_offset * 1.18, 0.036)

    for bm, suf, mat in [(bm_d, "drape", drape_mat), (bm_s, "sheer", sheer_mat)]:
        mesh = bpy.data.meshes.new(f"{name}_{suf}")
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        obj = bpy.data.objects.new(f"{name}_{suf}", mesh)
        obj.data.materials.append(mat)
        COLS["Curtains"].objects.link(obj)
        # Keep curtain single-sided translucent sheet (cleaner shading, zero top-edge solidify artifacts)

    # Curtain rod / pelmet rail (slightly above z_top so zero black clip bars)
    rail_len = width + 0.36
    if horiz:
        add_cyl(f"{name}_rod", cx, cy + normal_offset, z_top + 0.035, 0.012, rail_len, MATS["Brass_Brushed"], "Curtains", verts=12)
        obj_r = bpy.data.objects[f"{name}_rod"]
        obj_r.rotation_euler = (0, math.pi / 2, 0)
    else:
        add_cyl(f"{name}_rod", cx + normal_offset, cy, z_top + 0.035, 0.012, rail_len, MATS["Brass_Brushed"], "Curtains", verts=12)
        obj_r = bpy.data.objects[f"{name}_rod"]
        obj_r.rotation_euler = (math.pi / 2, 0, 0)

def build_walls():
    all_openings = []
    # West openings
    for k, x, y in OPENINGS_WEST:
        all_openings.append((k, x, y, False))
        # East mirrored openings
        all_openings.append((k, mirror_px(x), y, True))
    # Centerline openings
    for k, x, y, h in OPENINGS_CENTER:
        all_openings.append((k, x, y, False))

    wall_int_mat = MATS["Wall_Base"]
    wall_ext_mat = MATS["Wall_Ext"]

    for wi, (x1, y1, x2, y2, thick, is_ext, do_mirror) in enumerate(WALLS_WEST):
        sides = [False, True] if do_mirror else [False]
        for mirrored in sides:
            ax = mirror_px(x2) if mirrored and x1 != x2 else (mirror_px(x1) if mirrored else x1)
            bx = mirror_px(x1) if mirrored and x1 != x2 else (mirror_px(x2) if mirrored else x2)
            ay, by = y1, y2
            if ax > bx:
                ax, bx = bx, ax
            if ay > by:
                ay, by = by, ay
            horiz = abs(ay - by) < 0.5
            s_px, e_px = (ax, bx) if horiz else (ay, by)
            f_px = ay if horiz else ax
            mat = wall_ext_mat if is_ext else wall_int_mat

            # collect openings on this wall segment
            cuts = []
            for k, ox, oy, _m in all_openings:
                of = oy if horiz else ox
                oc = ox if horiz else oy
                ow = OPEN_TYPES[k][0] * S
                if abs(of - f_px) < 7.5 and (oc + ow / 2.0 > s_px + 1.0) and (oc - ow / 2.0 < e_px - 1.0):
                    cuts.append((oc, k, ow, ox, oy))
            cuts.sort(key=lambda c: c[0])

            def wall_piece(p0, p1, z0, z1, tag):
                if p1 - p0 < 0.8 or z1 - z0 < 0.02:
                    return
                L = (p1 - p0) / S
                mid = (p0 + p1) / 2.0
                if horiz:
                    add_box(f"W{wi}_{int(mirrored)}_{tag}", px_to_x(mid), py_to_y(f_px), (z0 + z1) / 2.0, L, thick, z1 - z0, mat, "Architecture")
                else:
                    add_box(f"W{wi}_{int(mirrored)}_{tag}", px_to_x(f_px), py_to_y(mid), (z0 + z1) / 2.0, thick, L, z1 - z0, mat, "Architecture")

            at = s_px
            for ci, (oc, k, ow, ox, oy) in enumerate(cuts):
                p0 = max(at, oc - ow / 2.0)
                p1 = min(e_px, oc + ow / 2.0)
                if p1 <= p0 + 0.5:
                    continue
                _, oh, sill = OPEN_TYPES[k]
                top = min(sill + oh, 2.70)
                # solid segment before opening
                wall_piece(at, p0, WALL_BASE, WALL_TOP, f"s{ci}")
                # sill below
                if sill > 0.02:
                    wall_piece(p0, p1, WALL_BASE, WALL_BASE + sill, f"b{ci}")
                # header above
                wall_piece(p0, p1, WALL_BASE + top, WALL_TOP, f"h{ci}")

                cx = px_to_x((p0 + p1) / 2.0 if horiz else f_px)
                cy = py_to_y(f_px if horiz else (p0 + p1) / 2.0)
                w_actual = (p1 - p0) / S
                if k == "W4":
                    pass  # built once as a single full-width assembly in build_lobby_stair_lift()
                elif k.startswith("W"):
                    build_window_assembly(
                        f"Win_{k}_{wi}_{int(mirrored)}_{ci}",
                        cx, cy, WALL_BASE + sill, WALL_BASE + top,
                        w_actual, thick, horiz, k, -1 if mirrored else 1
                    )
                elif k.startswith("D"):
                    # Exact per-door swing table for WEST half (104/103); EAST half (101/102) is a true X-mirror!
                    # Tuple: (hinge_at_max_west, swing_sign_west, open_angle_rad)
                    #   horiz=True:  hinge_at_max=True -> East jamb;  swing_sign=+1 -> North (+Y), -1 -> South (-Y)
                    #   horiz=False: hinge_at_max=True -> North jamb; swing_sign=+1 -> East (+X),  -1 -> West (-X)
                    DOOR_SWING_WEST = {
                        (280, 295): (True,  +1.0, 1.22),  # 104/101 Bed1  -> hinges wall 304, swings N into Bed1
                        (323, 295): (False, +1.0, 1.22),  # 104/101 Bed2  -> hinges wall 304, swings N into Bed2
                        (385, 295): (False, -1.0, 1.13),  # 104/101 Bath1 -> hinges wall 360, swings S into Bath1
                        (304, 400): (False, +1.0, 1.19),  # 104/101 Bath2 -> hinges wall 425, swings inward into Bath2
                        (463, 540): (False, -1.0, 1.52),  # 104/101 Main  -> hinges party wall 563, swings flat inside flat
                        (463, 585): (True,  -1.0, 1.52),  # 103/102 Main  -> hinges party wall 563, swings flat inside flat
                        (364, 835): (True,  -1.0, 1.22),  # 103/102 Bed1  -> vertical wall 364 from PSG, hinges N wall 813, swings into Bed1
                        (388, 865): (False, -1.0, 1.22),  # 103/102 Bed2  -> hinges wall 364, swings S into Bed2
                        (416, 775): (False, +1.0, 1.19),  # 103/102 Bath1 -> hinges wall 800, swings inward into Bath1
                        (455, 865): (False, +1.0, 1.13),  # 103/102 Bath2 -> hinges wall 435, swings N into Bath2
                    }
                    is_main = (abs(f_px - 463) < 4 or abs(f_px - 591) < 4) and (520 < (p0 + p1) / 2 < 610)
                    ox_west = int(round(mirror_px(ox) if mirrored else ox))
                    oy_west = int(round(oy))
                    h_max_w, s_sgn_w, ang = DOOR_SWING_WEST.get((ox_west, oy_west), (False, 1.0, 1.15))
                    if horiz:
                        # Mirroring across X swaps West/East jambs; North/South swing stays the same!
                        h_max = (not h_max_w) if mirrored else h_max_w
                        s_sgn = s_sgn_w
                    else:
                        # Mirroring across X keeps North/South jambs; East/West swing flips sign!
                        h_max = h_max_w
                        s_sgn = -s_sgn_w if mirrored else s_sgn_w
                    build_door_assembly(
                        f"Door_{k}_{wi}_{int(mirrored)}_{ci}",
                        (p0 + p1) / 2.0 if horiz else f_px,
                        f_px if horiz else (p0 + p1) / 2.0,
                        w_actual, top, thick, horiz,
                        open_angle=ang, is_main=is_main, hinge_at_max=h_max, swing_sign=s_sgn
                    )
                elif k == "O":
                    # clean wood portal trim for open passage
                    ft = 0.045
                    fd = thick + 0.03
                    if horiz:
                        add_box(f"Trim_{wi}_{ci}_t", cx, cy, WALL_BASE + top - ft / 2, w_actual, fd, ft, MATS["Door_RichWood"], "Openings")
                    else:
                        add_box(f"Trim_{wi}_{ci}_t", cx, cy, WALL_BASE + top - ft / 2, fd, w_actual, ft, MATS["Door_RichWood"], "Openings")
                at = p1
            wall_piece(at, e_px, WALL_BASE, WALL_TOP, "end")

# -----------------------------------------------------------------------------
# FLOOR SLAB, BALCONIES, CEILINGS, STAIRCASE & LIFT
# -----------------------------------------------------------------------------
PLATE_RECTS_WEST = [
    (133, 155, 463, 425),
    (304, 112, 463, 155),
    (90,  295, 133, 425),
    (180, 425, 463, 698),
    (180, 698, 527, 813),
    (217, 813, 527, 1005),
    (463, 440, 527, 660),
    (463, 732, 527, 813),
]

STAIR_HOLE_WEST = [
    (463, 275, 527, 440),
    (463, 660, 527, 732),
]

def build_slabs_and_balconies():
    slab_mat = MATS["Slab_Concrete"]
    bal_mat = MATS["Balcony_Tile"]
    glass_r = MATS["Glass_Railing"]
    steel = MATS["Steel_Brushed"]
    # Floor & Ceiling plates
    for m in (False, True):
        for ri, (x1, y1, x2, y2) in enumerate(PLATE_RECTS_WEST):
            ax, bx = (mirror_px(x2), mirror_px(x1)) if m else (x1, x2)
            add_rect_px(f"FloorSlab_{int(m)}_{ri}", ax, y1, bx, y2, SLAB_BOTTOM, SLAB_TOP, slab_mat, "Architecture")
            # Structural ceiling slab covers everything above 2.85 -> 3.00
            add_rect_px(f"CeilSlab_{int(m)}_{ri}", ax, y1, bx, y2, WALL_TOP, CEIL_SLAB_TOP - WALL_TOP, MATS["Ceiling_Gypsum"], "Ceiling")
        for ri, (x1, y1, x2, y2) in enumerate(STAIR_HOLE_WEST):
            ax, bx = (mirror_px(x2), mirror_px(x1)) if m else (x1, x2)
            # Ceiling slab seals the stairwell and lift shaft above so no stray sky leaks into the lobby
            add_rect_px(f"CeilSlabHole_{int(m)}_{ri}", ax, y1, bx, y2, WALL_TOP, CEIL_SLAB_TOP - WALL_TOP, MATS["Ceiling_Gypsum"], "Ceiling")

        # Balconies (deck tile + frameless toughened glass railing + brushed steel handrail + posts)
        bals = [
            (308, 112, 463, 155, 'n'),
            (90,  298, 133, 421, 'w'),
            (180, 430, 225, 563, 'w'),
            (180, 563, 225, 698, 'w'),
            (180, 702, 225, 810, 'w'),
        ]
        for bi, (x1, y1, x2, y2, sd) in enumerate(bals):
            ax, bx = (mirror_px(x2), mirror_px(x1)) if m else (x1, x2)
            add_rect_px(f"BalDeck_{int(m)}_{bi}", ax, y1, bx, y2, SLAB_TOP, 0.015, bal_mat, "Balconies")
            rx1, rx2 = px_to_x(ax), px_to_x(bx)
            ry1, ry2 = py_to_y(y1), py_to_y(y2)  # ry1 > ry2
            rz0 = SLAB_TOP + 0.015
            rh = 1.02
            if sd == 'n':
                # glass panel + handrail along north edge
                add_box(f"BalG_{int(m)}_{bi}", (rx1 + rx2) / 2, ry1 - 0.03, rz0 + rh / 2, abs(rx2 - rx1) - 0.04, 0.016, rh - 0.06, glass_r, "Balconies")
                add_box(f"BalR_{int(m)}_{bi}", (rx1 + rx2) / 2, ry1 - 0.03, rz0 + rh, abs(rx2 - rx1), 0.048, 0.04, steel, "Balconies", bevel=0.006)
                for pxp in (rx1 + 0.04, (rx1 + rx2) / 2, rx2 - 0.04):
                    add_box(f"BalP_{int(m)}_{bi}_{pxp:.2f}", pxp, ry1 - 0.03, rz0 + rh / 2, 0.035, 0.035, rh, steel, "Balconies")
            else:
                outer_x = rx2 - 0.03 if m else rx1 + 0.03
                # outer long side
                add_box(f"BalG_{int(m)}_{bi}_o", outer_x, (ry1 + ry2) / 2, rz0 + rh / 2, 0.016, abs(ry1 - ry2) - 0.04, rh - 0.06, glass_r, "Balconies")
                add_box(f"BalR_{int(m)}_{bi}_o", outer_x, (ry1 + ry2) / 2, rz0 + rh, 0.048, abs(ry1 - ry2), 0.04, steel, "Balconies", bevel=0.006)
                # north/south short returns
                for sy_edge, tg in [(ry1 - 0.03, 'n'), (ry2 + 0.03, 's')]:
                    add_box(f"BalG_{int(m)}_{bi}_{tg}", (rx1 + rx2) / 2, sy_edge, rz0 + rh / 2, abs(rx2 - rx1) - 0.04, 0.016, rh - 0.06, glass_r, "Balconies")
                    add_box(f"BalR_{int(m)}_{bi}_{tg}", (rx1 + rx2) / 2, sy_edge, rz0 + rh, abs(rx2 - rx1), 0.048, 0.04, steel, "Balconies", bevel=0.006)
                for pyp in (ry1 - 0.04, (ry1 + ry2) / 2, ry2 + 0.04):
                    add_box(f"BalP_{int(m)}_{bi}_{pyp:.2f}", outer_x, pyp, rz0 + rh / 2, 0.035, 0.035, rh, steel, "Balconies")
            # balcony recessed soffit light + outdoor planter
            add_cyl(f"BalDown_{int(m)}_{bi}", (rx1 + rx2) / 2, (ry1 + ry2) / 2, WALL_TOP - 0.02, 0.055, 0.02, MATS["LED_Warm"], "Lighting", verts=16)
            px_pl = (rx1 + rx2) / 2 + (0.0 if sd == 'n' else (-0.18 if m else 0.18))
            py_pl = (ry1 + ry2) / 2 - (0.08 if sd == 'n' else (abs(ry1 - ry2) * 0.34))
            build_plant(f"BalPlant_{int(m)}_{bi}", px_pl, py_pl, rz0, scale=0.82, col_name="Balconies")

        # Chajja sunshades above outer windows (classic elevation detail)
        for ci, (x1, y1, x2, y2) in enumerate([
            (133, 125, 300, 155), (103, 155, 133, 295),
            (190, 820, 217, 1005), (217, 1005, 364, 1035), (364, 1005, 527, 1035)
        ]):
            ax, bx = (mirror_px(x2), mirror_px(x1)) if m else (x1, x2)
            add_rect_px(f"Chajja_{int(m)}_{ci}", ax, y1, bx, y2, 2.52, 0.09, slab_mat, "Balconies")

def build_lobby_stair_lift():
    # Lobby marble floor
    add_rect_px("Lobby_Floor", 465, 440, 589, 658, SLAB_TOP, 0.016, MATS["Lobby_Marble"], "Lobby_Stair_Lift")
    # Dark marble inlay border strip
    add_rect_px("Lobby_BorderN", 472, 448, 582, 454, SLAB_TOP + 0.002, 0.015, MATS["Counter_Dark"], "Lobby_Stair_Lift")
    add_rect_px("Lobby_BorderS", 472, 646, 582, 652, SLAB_TOP + 0.002, 0.015, MATS["Counter_Dark"], "Lobby_Stair_Lift")
    add_rect_px("Lobby_BorderW", 472, 448, 478, 652, SLAB_TOP + 0.002, 0.015, MATS["Counter_Dark"], "Lobby_Stair_Lift")
    add_rect_px("Lobby_BorderE", 576, 448, 582, 652, SLAB_TOP + 0.002, 0.015, MATS["Counter_Dark"], "Lobby_Stair_Lift")

    # Lift stainless steel doors, brushed gunmetal jambs, call button panel & LED floor indicator
    lx = 0.0
    ly = py_to_y(660) + 0.095
    add_box("Lift_ArchT", lx, ly, WALL_BASE + 2.26, 1.24, 0.08, 0.14, MATS["Frame_Dark"], "Lobby_Stair_Lift", bevel=0.006)
    add_box("Lift_ArchL", lx - 0.56, ly, WALL_BASE + 1.10, 0.12, 0.08, 2.22, MATS["Frame_Dark"], "Lobby_Stair_Lift", bevel=0.006)
    add_box("Lift_ArchR", lx + 0.56, ly, WALL_BASE + 1.10, 0.12, 0.08, 2.22, MATS["Frame_Dark"], "Lobby_Stair_Lift", bevel=0.006)
    # Brushed steel center-opening double doors
    add_box("Lift_DoorL", lx - 0.255, ly - 0.01, FLOOR_TOP + 1.09, 0.495, 0.03, 2.18, MATS["Lift_Door"], "Lobby_Stair_Lift", bevel=0.003)
    add_box("Lift_DoorR", lx + 0.255, ly - 0.01, FLOOR_TOP + 1.09, 0.495, 0.03, 2.18, MATS["Lift_Door"], "Lobby_Stair_Lift", bevel=0.003)
    # Thin dark center seam
    add_box("Lift_Seam", lx, ly + 0.008, FLOOR_TOP + 1.09, 0.012, 0.01, 2.18, MATS["Metal_Black"], "Lobby_Stair_Lift")
    # Illuminated floor indicator panel
    add_box("Lift_IndFrame", lx, ly + 0.045, WALL_BASE + 2.38, 0.28, 0.025, 0.12, MATS["Metal_Black"], "Lobby_Stair_Lift", bevel=0.004)
    add_text_plaque("Lift_IndText", "1", lx, ly + 0.06, WALL_BASE + 2.38, 0.0, size=0.075, mat=MATS["LED_Lift"], col_name="Lobby_Stair_Lift")
    # Call button plate
    add_box("Lift_CallPanel", lx + 0.68, ly + 0.008, 1.25, 0.09, 0.018, 0.24, MATS["Steel_Brushed"], "Lobby_Stair_Lift", bevel=0.003)
    add_cyl("Lift_BtnU", lx + 0.68, ly + 0.020, 1.29, 0.015, 0.01, MATS["LED_Lift"], "Lobby_Stair_Lift", verts=12)
    add_cyl("Lift_BtnD", lx + 0.68, ly + 0.020, 1.21, 0.015, 0.01, MATS["LED_Lift"], "Lobby_Stair_Lift", verts=12)
    # Lift shaft inner dark floor & back ceiling so nothing looks empty
    add_rect_px("Lift_ShaftFloor", 492, 660, 562, 732, SLAB_BOTTOM, SLAB_TOP, MATS["Counter_Dark"], "Lobby_Stair_Lift")

    # Warm wood vertical slat accents flanking the lobby near the lift
    for side in (-1, 1):
        for i in range(6):
            sx_px = 468 + i * 3.8 if side < 0 else 586 - i * 3.8
            add_rect_px(f"LobbySlat_{side}_{i}", sx_px - 1.0, 622, sx_px + 1.0, 654, FLOOR_TOP, 2.52, MATS["Wood_LobbySlat"], "Lobby_Stair_Lift", bevel=0.004)

    # Flat Number Plaques (brass on dark matte backing) right next to each main entrance door
    # Note: FONT rotated (pi/2, 0, rz) faces (-X when rz=-pi/2, +X when rz=+pi/2).
    plaques = [
        ("101", px_to_x(591) - 0.105, py_to_y(515), -math.pi / 2.0),  # East wall facing West into lobby
        ("102", px_to_x(591) - 0.105, py_to_y(612), -math.pi / 2.0),
        ("104", px_to_x(463) + 0.105, py_to_y(515), math.pi / 2.0),   # West wall facing East into lobby
        ("103", px_to_x(463) + 0.105, py_to_y(612), math.pi / 2.0),
    ]
    for num, px, py, rz in plaques:
        add_box(f"PlaqueBG_{num}", px, py, 1.56, 0.015, 0.22, 0.11, MATS["Metal_Black"], "Lobby_Stair_Lift", bevel=0.003)
        off_x = -0.012 if rz < 0 else 0.012
        add_text_plaque(f"PlaqueTxt_{num}", num, px + off_x, py, 1.56, rz, size=0.068, mat=MATS["Brass_Brushed"], col_name="Lobby_Stair_Lift")

    # U-shaped Marble Staircase (going UP to 2nd floor + subtle flight going DOWN to stilt)
    stair_m = MATS["Stair_Marble"]
    for i in range(10):
        # Going UP from lobby (y=440 -> 319) on west flight
        y_a = 440 - (i + 1) * 12.1
        y_b = 440 - i * 12.1
        z_t = SLAB_TOP + i * 0.15
        add_rect_px(f"StairUp1_{i}", 468, y_a, 525, y_b, z_t, 0.15, stair_m, "Lobby_Stair_Lift", bevel=0.004)
        # Return UP flight on east side (y=319 -> 440)
        y_c = 319 + i * 12.1
        y_d = 319 + (i + 1) * 12.1
        z_t2 = SLAB_TOP + (10 + i) * 0.15
        add_rect_px(f"StairUp2_{i}", 529, y_c, 586, y_d, z_t2, 0.15, stair_m, "Lobby_Stair_Lift", bevel=0.004)
        # Subtle flight coming UP from stilt below to our lobby (east side descending visually)
        z_dn = SLAB_TOP - (i + 1) * 0.15
        add_rect_px(f"StairDn_{i}", 529, y_c, 586, y_d, z_dn, 0.15, stair_m, "Lobby_Stair_Lift", bevel=0.004)

    # Mid-landing
    add_rect_px("Stair_Landing", 468, 278, 586, 319, SLAB_TOP + 1.50, 0.15, stair_m, "Lobby_Stair_Lift")
    # Staircase lower enclosure well (so nothing leaks to void beneath stairs)
    add_rect_px("Stair_WellBack", 463, 275, 591, 280, -1.6, 1.8, MATS["Wall_Base"], "Lobby_Stair_Lift")
    add_rect_px("Stair_WellW", 460, 275, 466, 440, -1.6, 1.8, MATS["Wall_Base"], "Lobby_Stair_Lift")
    add_rect_px("Stair_WellE", 588, 275, 594, 440, -1.6, 1.8, MATS["Wall_Base"], "Lobby_Stair_Lift")
    add_rect_px("Stair_WellBot", 463, 275, 591, 440, -1.6, 0.15, MATS["Slab_Concrete"], "Lobby_Stair_Lift")

    # Staircase glass & brushed-steel center balustrade handrail
    add_box("Stair_RailG", 0.0, (py_to_y(440) + py_to_y(319)) / 2, 1.65, 0.018, abs(py_to_y(440) - py_to_y(319)), 1.0, MATS["Glass_Railing"], "Lobby_Stair_Lift")
    add_box("Stair_RailH", 0.0, (py_to_y(440) + py_to_y(319)) / 2, 2.15, 0.05, abs(py_to_y(440) - py_to_y(319)), 0.04, MATS["Steel_Brushed"], "Lobby_Stair_Lift", bevel=0.006)
    add_box("Stair_LobbyRailG", px_to_x(558), py_to_y(440), FLOOR_TOP + 0.48, 1.28, 0.018, 0.96, MATS["Glass_Railing"], "Lobby_Stair_Lift")
    add_box("Stair_LobbyRailH", px_to_x(558), py_to_y(440), FLOOR_TOP + 0.98, 1.32, 0.05, 0.04, MATS["Steel_Brushed"], "Lobby_Stair_Lift", bevel=0.006)

    # Lobby dropped ceiling border + recessed tray + LED cove + sleek linear downlights
    # Seamless full-width north staircase window W4 (centered on x=527)
    w4_w, w4_h, w4_sill = OPEN_TYPES['W4']
    build_window_assembly(
        "Win_W4_StairCenter",
        px_to_x(527), py_to_y(275), WALL_BASE + w4_sill, WALL_BASE + w4_sill + w4_h,
        w4_w, EXT_WALL_T, True, 'W4', 1
    )
    build_tray_ceiling("Lobby", 468, 445, 586, 654, "Ceiling", cove_mat=MATS["LED_Cove"], border_px=12, light_energy=45.0)
    for ly_px in (485, 550, 615):
        add_cyl(f"Lobby_DL_{ly_px}", 0.0, py_to_y(ly_px), CEIL_TRAY_Z - 0.01, 0.065, 0.02, MATS["LED_Warm"], "Lighting", verts=16)
        add_spot_light(f"Lobby_Spot_{ly_px}", 0.0, py_to_y(ly_px), CEIL_TRAY_Z - 0.06, energy=55.0, spot_deg=92, blend=0.55)

# -----------------------------------------------------------------------------
# CEILING TRAYS, COVES, PENDANTS & FANS
# -----------------------------------------------------------------------------
def build_tray_ceiling(name, x1, y1, x2, y2, col_name="Ceiling", cove_mat=None, border_px=16, light_energy=38.0, add_fan=False, add_pendant=None):
    """Builds a recessed gypsum tray ceiling (dropped perimeter soffit + warm LED cove + central recessed panel)."""
    cm = MATS["Ceiling_Gypsum"]
    cove_mat = cove_mat or MATS["LED_Cove"]
    drop_h = WALL_TOP - CEIL_DROP_Z
    b = border_px

    # Outer dropped soffit strips (N, S, W, E)
    add_rect_px(f"Ceil_{name}_N", x1, y1, x2, y1 + b, CEIL_DROP_Z, drop_h, cm, col_name)
    add_rect_px(f"Ceil_{name}_S", x1, y2 - b, x2, y2, CEIL_DROP_Z, drop_h, cm, col_name)
    add_rect_px(f"Ceil_{name}_W", x1, y1 + b, x1 + b, y2 - b, CEIL_DROP_Z, drop_h, cm, col_name)
    add_rect_px(f"Ceil_{name}_E", x2 - b, y1 + b, x2, y2 - b, CEIL_DROP_Z, drop_h, cm, col_name)

    # Warm glowing LED cove strips tucked slightly inside the tray step
    ch = 0.032
    cz = CEIL_DROP_Z + 0.075
    add_rect_px(f"Cove_{name}_N", x1 + b, y1 + b - 0.8, x2 - b, y1 + b + 0.6, cz, ch, cove_mat, "Lighting")
    add_rect_px(f"Cove_{name}_S", x1 + b, y2 - b - 0.6, x2 - b, y2 - b + 0.8, cz, ch, cove_mat, "Lighting")
    add_rect_px(f"Cove_{name}_W", x1 + b - 0.8, y1 + b, x1 + b + 0.6, y2 - b, cz, ch, cove_mat, "Lighting")
    add_rect_px(f"Cove_{name}_E", x2 - b - 0.6, y1 + b, x2 - b + 0.8, y2 - b, cz, ch, cove_mat, "Lighting")

    # Smooth ambient area fill pointing DOWN + soft uplight bounce pointing UP so tray ceiling glows warmly!
    cx = px_to_x((x1 + x2) / 2.0)
    cy = py_to_y((y1 + y2) / 2.0)
    sx = max(0.5, abs(px_to_x(x2) - px_to_x(x1)) - (b * 2.4) / S)
    sy = max(0.5, abs(py_to_y(y1) - py_to_y(y2)) - (b * 2.4) / S)
    add_area_light(f"Fill_{name}", cx, cy, CEIL_DROP_Z - 0.08, sx * 0.80, sy * 0.80, energy=light_energy * 0.90, color_hex=0xFFF1DA, spread_deg=140)
    add_area_light(f"Up_{name}", cx, cy, CEIL_DROP_Z - 0.14, sx * 0.85, sy * 0.85, energy=light_energy * 0.52, color_hex=0xFFE4B8, rot_euler=(math.pi, 0, 0), spread_deg=150)

    # 4 recessed corner downlights on the dropped soffit
    for idx, (dx, dy) in enumerate([
        (x1 + b * 0.52, y1 + b * 0.52),
        (x2 - b * 0.52, y1 + b * 0.52),
        (x1 + b * 0.52, y2 - b * 0.52),
        (x2 - b * 0.52, y2 - b * 0.52),
    ]):
        lx, ly = px_to_x(dx), py_to_y(dy)
        add_cyl(f"DLTrim_{name}_{idx}", lx, ly, CEIL_DROP_Z - 0.004, 0.068, 0.012, MATS["Frame_Dark"], col_name, verts=16)
        add_cyl(f"DLGlow_{name}_{idx}", lx, ly, CEIL_DROP_Z - 0.008, 0.048, 0.008, MATS["LED_Warm"], "Lighting", verts=16)

    if add_fan:
        # Sleek modern 3-blade ceiling fan
        add_cyl(f"FanRod_{name}", cx, cy, CEIL_TRAY_Z - 0.14, 0.016, 0.28, MATS["Metal_Black"], col_name, verts=12)
        add_cyl(f"FanHub_{name}", cx, cy, CEIL_TRAY_Z - 0.29, 0.11, 0.055, MATS["Metal_Black"], col_name, verts=20, bevel=0.008)
        for bi in range(3):
            ang = bi * (2.0 * math.pi / 3.0) + 0.35
            bx = cx + math.cos(ang) * 0.34
            by = cy + math.sin(ang) * 0.34
            add_box(f"FanBlade_{name}_{bi}", bx, by, CEIL_TRAY_Z - 0.29, 0.54, 0.11, 0.012, MATS["Wood_LobbySlat"], col_name, bevel=0.004, rot_z=ang)

    if add_pendant:
        style, metal_mat = add_pendant
        pz = CEIL_TRAY_Z - 0.38
        if style == "rings":
            # Luxury overlapping gold ring chandelier
            for ri, (rr, rz_off, tilt) in enumerate([(0.34, 0.0, 0.06), (0.24, -0.08, -0.08)]):
                bm = bmesh.new()
                bmesh.ops.create_circle(bm, cap_ends=False, radius=rr, segments=48)
                mesh = bpy.data.meshes.new(f"RingCh_{name}_{ri}")
                bm.to_mesh(mesh)
                bm.free()
                obj = bpy.data.objects.new(f"RingCh_{name}_{ri}", mesh)
                obj.location = (cx, cy, pz + rz_off)
                obj.rotation_euler = (tilt, -tilt * 0.6, 0)
                obj.data.materials.append(metal_mat)
                COLS[col_name].objects.link(obj)
                # convert wireframe ring via curve or bevel? use torus instead for clean solid Cycles shading!
                bpy.data.objects.remove(obj, do_unlink=True)
                bpy.ops.mesh.primitive_torus_add(major_radius=rr, minor_radius=0.016, major_segments=48, minor_segments=12, location=(cx, cy, pz + rz_off), rotation=(tilt, -tilt * 0.6, 0))
                tor = bpy.context.active_object
                tor.name = f"Chandelier_{name}_{ri}"
                tor.data.materials.append(metal_mat)
                for c in tor.users_collection:
                    c.objects.unlink(tor)
                COLS[col_name].objects.link(tor)
                bpy.ops.mesh.primitive_torus_add(major_radius=rr - 0.014, minor_radius=0.007, major_segments=48, minor_segments=8, location=(cx, cy, pz + rz_off - 0.01), rotation=(tilt, -tilt * 0.6, 0))
                tg = bpy.context.active_object
                tg.name = f"ChandelierGlow_{name}_{ri}"
                tg.data.materials.append(MATS["LED_Warm"])
                for c in tg.users_collection:
                    c.objects.unlink(tg)
                COLS["Lighting"].objects.link(tg)
            add_cyl(f"ChRod_{name}", cx, cy, (CEIL_TRAY_Z + pz) / 2, 0.008, CEIL_TRAY_Z - pz, metal_mat, col_name, verts=8)
        elif style == "linear":
            # Modern matte-black linear pendant bar
            add_box(f"LinBar_{name}", cx, cy, pz, 1.15, 0.055, 0.045, metal_mat, col_name, bevel=0.006)
            add_box(f"LinGlow_{name}", cx, cy, pz - 0.025, 1.08, 0.036, 0.012, MATS["LED_Warm"], "Lighting")
            for dx in (-0.42, 0.42):
                add_cyl(f"LinWire_{name}_{dx}", cx + dx, cy, (CEIL_TRAY_Z + pz) / 2, 0.004, CEIL_TRAY_Z - pz, metal_mat, col_name, verts=8)
        elif style == "globes":
            # Scandinavian / Traditional warm glass globe cluster
            add_cyl(f"GlobBase_{name}", cx, cy, CEIL_TRAY_Z - 0.02, 0.16, 0.03, metal_mat, col_name, verts=20)
            for gi, (ox, oy, dz) in enumerate([(0, 0, -0.34), (-0.19, 0.12, -0.26), (0.19, -0.11, -0.40)]):
                add_cyl(f"GlobWire_{name}_{gi}", cx + ox, cy + oy, CEIL_TRAY_Z + dz / 2, 0.004, abs(dz), metal_mat, col_name, verts=8)
                bpy.ops.mesh.primitive_uv_sphere_add(radius=0.085, segments=20, ring_count=12, location=(cx + ox, cy + oy, CEIL_TRAY_Z + dz))
                sp = bpy.context.active_object
                sp.name = f"Glob_{name}_{gi}"
                sp.data.materials.append(MATS["LED_Warm"])
                for p in sp.data.polygons:
                    p.use_smooth = True
                for c in sp.users_collection:
                    c.objects.unlink(sp)
                COLS["Lighting"].objects.link(sp)

# -----------------------------------------------------------------------------
# DETAILED FURNITURE & DECOR HELPERS
# -----------------------------------------------------------------------------
def build_plant(name, cx, cy, z0, scale=1.0, col_name="Architecture"):
    """Sculpted tapered ceramic planter with stems and lush layered tropical foliage."""
    pot_h = 0.32 * scale
    # Tapered ceramic planter body (narrow base -> wider rim) + lip collar
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=22, radius1=0.115 * scale, radius2=0.158 * scale, depth=pot_h)
    mesh_p = bpy.data.meshes.new(f"{name}_pot")
    bm.to_mesh(mesh_p)
    bm.free()
    for p in mesh_p.polygons:
        p.use_smooth = True
    pot = bpy.data.objects.new(f"{name}_pot", mesh_p)
    pot.location = (cx, cy, z0 + pot_h / 2)
    pot.data.materials.append(MATS["Pot_Ceramic"])
    COLS[col_name].objects.link(pot)

    add_cyl(f"{name}_rim", cx, cy, z0 + pot_h - 0.014 * scale, 0.165 * scale, 0.028 * scale, MATS["Pot_Ceramic"], col_name, verts=22, bevel=0.006)
    add_cyl(f"{name}_soil", cx, cy, z0 + pot_h - 0.024 * scale, 0.142 * scale, 0.022 * scale, MATS["Soil"], col_name, verts=16)

    # 14 layered arching stems + softly bent botanical leaves (outer low droop + inner upright crown)
    for li in range(14):
        ring = 0 if li < 6 else 1
        ang = (li * (2.0 * math.pi / (6.0 if ring == 0 else 8.0))) + ring * 0.42 + (li % 2) * 0.14
        stem_h = (0.36 + ring * 0.20 + (li % 3) * 0.06) * scale
        reach = (0.28 + ring * 0.08 + (li % 2) * 0.06) * scale
        # Slender curved stem rising from soil
        sx = cx + math.cos(ang) * reach * 0.34
        sy = cy + math.sin(ang) * reach * 0.34
        sz = z0 + pot_h + stem_h * 0.48
        stem = add_cyl(f"{name}_st{li}", sx, sy, sz, 0.008 * scale, stem_h * 1.05, MATS["Leaf_Dark"], col_name, verts=6)
        stem.rotation_euler = (0.0, 0.38 if ring == 0 else 0.24, ang)

        # Curved leaf blade at stem tip
        lx = cx + math.cos(ang) * (reach * 0.85)
        ly = cy + math.sin(ang) * (reach * 0.85)
        lz = z0 + pot_h + stem_h * 0.94
        bm_l = bmesh.new()
        bmesh.ops.create_grid(bm_l, x_segments=5, y_segments=2, size=0.5)
        blade_len = (0.30 if ring == 0 else 0.24) * scale
        blade_w = (0.14 if ring == 0 else 0.12) * scale
        for v in bm_l.verts:
            u = v.co.x + 0.5  # 0 (stem) -> 1 (tip)
            w_t = v.co.y * 2.0  # -1 -> 1 across width
            taper = math.sin(u * math.pi) ** 0.72
            v.co.x = (u - 0.18) * blade_len
            v.co.y = w_t * blade_w * 0.5 * taper
            # Natural arch droop + subtle midrib V-fold
            v.co.z = math.sin(u * math.pi * 0.85) * 0.045 * scale - (u * u) * 0.08 * scale + abs(w_t) * 0.014 * scale
        mesh_l = bpy.data.meshes.new(f"{name}_lf{li}")
        bm_l.to_mesh(mesh_l)
        bm_l.free()
        for p in mesh_l.polygons:
            p.use_smooth = True
        lf = bpy.data.objects.new(f"{name}_lf{li}", mesh_l)
        lf.location = (lx - math.cos(ang) * blade_len * 0.25, ly - math.sin(ang) * blade_len * 0.25, lz)
        lf.rotation_euler = (0.0, (-0.18 if ring == 0 else -0.45), ang)
        lf.data.materials.append(MATS["Leaf_Light"] if (li + ring) % 2 == 0 else MATS["Leaf_Dark"])
        COLS[col_name].objects.link(lf)

def add_plush_cushion(name, cx, cy, cz, sx, sy, sz, mat, col_name="Architecture", bevel=0.045, segs=4, puff=0.018, rot_z=0.0, rot_x=0.0, rot_y=0.0):
    """Smooth softly puffed upholstered cushion (no sharp boxy edges or WeightedNormal flatness)."""
    if sx < 0.004 or sy < 0.004 or sz < 0.004:
        return None
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
    b = min(bevel, sx * 0.34, sy * 0.34, sz * 0.42)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=segs, affect='EDGES', clamp_overlap=True, profile=0.58)
    hx = max(sx * 0.5, 1e-4)
    hy = max(sy * 0.5, 1e-4)
    hz = max(sz * 0.5, 1e-4)
    for v in bm.verts:
        nx = v.co.x / hx
        ny = v.co.y / hy
        nz = v.co.z / hz
        crown = max(0.0, (1.0 - nx * nx) * (1.0 - ny * ny))
        v.co.z += (1.0 if nz >= 0 else -1.0) * puff * crown
        belly = max(0.0, 1.0 - nz * nz)
        v.co.x += nx * puff * 0.32 * belly * (1.0 - ny * ny * 0.35)
        v.co.y += ny * puff * 0.32 * belly * (1.0 - nx * nx * 0.35)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (cx, cy, cz)
    obj.rotation_euler = (rot_x, rot_y, rot_z)
    obj.data.materials.append(mat)
    COLS[col_name].objects.link(obj)
    return obj

def add_plush_pillow(name, cx, cy, cz, sx, sy, sz, mat, col_name="Architecture", rot_x=0.0, rot_y=0.0, rot_z=0.0):
    """Soft rectangular hotel-style pillow with plush crown and clean rounded seams."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=4, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = v.co.x * 2.0, v.co.y * 2.0, v.co.z * 2.0
        # Gentle pillow puff without sharp tombstone corners
        dome = math.sqrt(max(0.0, 1.0 - x * x * 0.45)) * math.sqrt(max(0.0, 1.0 - z * z * 0.45))
        pinch = 0.28 + 0.72 * dome
        v.co.x = v.co.x * sx
        v.co.z = v.co.z * sz
        v.co.y = v.co.y * sy * pinch
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (cx, cy, cz)
    obj.rotation_euler = (rot_x, rot_y, rot_z)
    obj.data.materials.append(mat)
    COLS[col_name].objects.link(obj)
    return obj

def build_sofa(name, x1, y1, x2, y2, back_side, wood_m, fabric_m, accent_m, col_name):
    """Sculpted plush 3-seater sofa with rounded cushions, angled backrests & pinched throw pillows."""
    bx1, bx2 = px_to_x(x1), px_to_x(x2)
    by1, by2 = py_to_y(y1), py_to_y(y2)
    cx, cy = (bx1 + bx2) / 2, (by1 + by2) / 2
    sx, sy = abs(bx2 - bx1), abs(by2 - by1)
    z0 = FLOOR_TOP
    for lx in (cx - sx / 2 + 0.09, cx + sx / 2 - 0.09):
        for ly in (cy - sy / 2 + 0.09, cy + sy / 2 - 0.09):
            add_cyl(f"{name}_leg_{lx:.2f}_{ly:.2f}", lx, ly, z0 + 0.055, 0.022, 0.11, wood_m, col_name, verts=12)
    add_box(f"{name}_base", cx, cy, z0 + 0.175, sx - 0.02, sy - 0.02, 0.13, wood_m, col_name, bevel=0.016, segs=3)
    inner_w = sx - 0.28
    cw = inner_w / 3.0
    for i in range(3):
        ccx = cx - inner_w / 2 + cw * (i + 0.5)
        add_plush_cushion(f"{name}_seat{i}", ccx, cy - (0.015 if back_side > 0 else -0.015), z0 + 0.34, cw - 0.008, sy - 0.06, 0.19, fabric_m, col_name, bevel=0.052, segs=4, puff=0.024)
    for side in (-1, 1):
        add_plush_cushion(f"{name}_arm{side}", cx + side * (sx / 2 - 0.08), cy, z0 + 0.45, 0.16, sy - 0.02, 0.39, fabric_m, col_name, bevel=0.048, segs=4, puff=0.014)
    back_y = (cy + sy / 2 - 0.08) if back_side > 0 else (cy - sy / 2 + 0.08)
    add_plush_cushion(f"{name}_back", cx, back_y, z0 + 0.55, sx - 0.14, 0.15, 0.50, fabric_m, col_name, bevel=0.048, segs=4, puff=0.014)
    lean_x = -0.14 if back_side > 0 else 0.14
    for i in range(3):
        ccx = cx - inner_w / 2 + cw * (i + 0.5)
        bc_y = back_y - (0.105 if back_side > 0 else -0.105)
        add_plush_cushion(f"{name}_bcush{i}", ccx, bc_y, z0 + 0.61, cw - 0.018, 0.135, 0.38, fabric_m, col_name, bevel=0.055, segs=4, puff=0.026, rot_x=lean_x)
    pil_y = back_y - (0.205 if back_side > 0 else -0.205)
    for i, off_f in enumerate([-0.34, 0.34]):
        add_plush_pillow(
            f"{name}_pil{i}",
            cx + sx * off_f,
            pil_y,
            z0 + 0.57,
            0.35,
            0.13,
            0.33,
            accent_m,
            col_name,
            rot_x=(-0.22 if back_side > 0 else 0.22),
            rot_z=(0.28 if i == 0 else -0.28),
        )

def build_coffee_table(name, x1, y1, x2, y2, top_m, base_m, col_name, style="wood"):
    bx1, bx2 = px_to_x(x1), px_to_x(x2)
    by1, by2 = py_to_y(y1), py_to_y(y2)
    cx, cy = (bx1 + bx2) / 2, (by1 + by2) / 2
    sx, sy = abs(bx2 - bx1), abs(by2 - by1)
    z0 = FLOOR_TOP
    h = 0.38
    if style == "luxury":
        add_cyl(f"{name}_top", cx, cy, z0 + h, min(sx, sy) * 0.55, 0.04, top_m, col_name, verts=32, bevel=0.006)
        add_cyl(f"{name}_base", cx, cy, z0 + h / 2, min(sx, sy) * 0.30, h - 0.02, base_m, col_name, verts=24, bevel=0.008)
    else:
        add_box(f"{name}_top", cx, cy, z0 + h, sx, sy, 0.042, top_m, col_name, bevel=0.01)
        for lx in (cx - sx * 0.38, cx + sx * 0.38):
            for ly in (cy - sy * 0.34, cy + sy * 0.34):
                add_cyl(f"{name}_leg_{lx:.2f}_{ly:.2f}", lx, ly, z0 + h / 2, 0.024, h - 0.02, base_m, col_name, verts=12)
    # Styled tray + books + ceramic vase
    add_box(f"{name}_book1", cx - 0.14, cy, z0 + h + 0.032, 0.24, 0.17, 0.025, MATS["Book_A"], col_name, bevel=0.003, rot_z=0.08)
    add_box(f"{name}_book2", cx - 0.13, cy + 0.01, z0 + h + 0.056, 0.20, 0.14, 0.022, MATS["Book_B"], col_name, bevel=0.003, rot_z=-0.05)
    add_cyl(f"{name}_vase", cx + 0.16, cy - 0.02, z0 + h + 0.11, 0.055, 0.18, MATS["Pot_Ceramic"], col_name, verts=18, bevel=0.008)

def build_tv_unit(name, x1, y1, x2, y2, facing_dir, wood_m, panel_m, accent_m, col_name):
    """Floating media console + slatted/marble feature backdrop + large OLED TV + warm LED wash."""
    bx1, bx2 = px_to_x(x1), px_to_x(x2)
    by1, by2 = py_to_y(y1), py_to_y(y2)
    cx, cy = (bx1 + bx2) / 2, (by1 + by2) / 2
    sx, sy = abs(bx2 - bx1), abs(by2 - by1)
    z0 = FLOOR_TOP
    # Floating console
    add_box(f"{name}_cons", cx, cy, z0 + 0.34, sx, sy, 0.34, wood_m, col_name, bevel=0.008)
    # Accent wall panel backing right behind console
    back_y = cy - facing_dir * (sy / 2 - 0.025)
    add_box(f"{name}_panel", cx, back_y, z0 + 1.38, sx * 1.06, 0.04, 2.15, panel_m, col_name, bevel=0.005)
    # Subtle warm LED under-glow on floating console
    add_box(f"{name}_led", cx, back_y + facing_dir * 0.03, z0 + 0.165, sx * 0.92, 0.02, 0.015, MATS["LED_Cove"], "Lighting")
    # Slatted trim accent on one side
    for i in range(6):
        sl_x = cx - sx * 0.45 + i * 0.065
        add_box(f"{name}_slat{i}", sl_x, back_y + facing_dir * 0.025, z0 + 1.38, 0.028, 0.03, 2.12, accent_m, col_name, bevel=0.003)
    # 55" wall-mounted OLED TV
    tv_y = back_y + facing_dir * 0.055
    add_box(f"{name}_tvframe", cx + 0.08, tv_y, z0 + 1.36, 1.32, 0.028, 0.76, MATS["Metal_Black"], col_name, bevel=0.004)
    add_box(f"{name}_tvscr", cx + 0.08, tv_y + facing_dir * 0.015, z0 + 1.36, 1.28, 0.008, 0.72, MATS["TV_Screen"], col_name)

def build_bed(name, x1, y1, x2, y2, head_side, wood_m, fabric_m, accent_m, is_luxury, col_name):
    """King/Queen bed with upholstered headboard, layered mattress/duvet, 4 pillows & nightstand lamps."""
    bx1, bx2 = px_to_x(x1), px_to_x(x2)
    by1, by2 = py_to_y(y1), py_to_y(y2)
    cx, cy = (bx1 + bx2) / 2, (by1 + by2) / 2
    sx, sy = abs(bx2 - bx1), abs(by2 - by1)
    z0 = FLOOR_TOP
    # Bed frame
    add_box(f"{name}_frm", cx, cy, z0 + 0.16, sx, sy, 0.24, wood_m, col_name, bevel=0.012)
    # Mattress (smooth rounded)
    add_plush_cushion(f"{name}_mat", cx, cy, z0 + 0.38, sx - 0.08, sy - 0.08, 0.22, MATS["Mattress_White"], col_name, bevel=0.048, segs=3, puff=0.012)
    # Duvet folded partway (soft puffed)
    duv_len = sx * 0.62
    duv_x = cx + (sx * 0.17 if head_side < 0 else -sx * 0.17)
    add_plush_cushion(f"{name}_duv", duv_x, cy, z0 + 0.44, duv_len, sy - 0.04, 0.15, fabric_m, col_name, bevel=0.055, segs=3, puff=0.022)
    # Accent throw runner at foot
    thr_x = cx + (sx * 0.34 if head_side < 0 else -sx * 0.34)
    add_plush_cushion(f"{name}_thr", thr_x, cy, z0 + 0.47, sx * 0.22, sy - 0.02, 0.10, accent_m, col_name, bevel=0.038, segs=3, puff=0.015)
    # Headboard
    hx = (bx1 - 0.045) if head_side < 0 else (bx2 + 0.045)
    hb_h = 1.38 if is_luxury else 1.08
    add_plush_cushion(f"{name}_hb", hx, cy, z0 + hb_h / 2, 0.095, sy + 0.14, hb_h, accent_m if is_luxury else fabric_m, col_name, bevel=0.032, segs=3, puff=0.008)
    if is_luxury:
        for sy_b in (cy - sy / 2 - 0.06, cy + sy / 2 + 0.06):
            add_box(f"{name}_hbr_{sy_b:.2f}", hx + (0.045 if head_side < 0 else -0.045), sy_b, z0 + hb_h / 2, 0.025, 0.025, hb_h, MATS["Brass_Brushed"], col_name)
    # 2 main pillows resting FLAT/softly propped + 2 soft accent pillows in front
    px_p = cx + (-sx * 0.34 if head_side < 0 else sx * 0.34)
    for dy_p in (-sy * 0.23, sy * 0.23):
        add_plush_cushion(f"{name}_pil_{dy_p:.2f}", px_p, cy + dy_p, z0 + 0.56, 0.34, 0.50, 0.14, MATS["Mattress_White"], col_name, bevel=0.052, segs=3, puff=0.028, rot_y=(0.14 if head_side < 0 else -0.14))
        add_plush_pillow(
            f"{name}_apil_{dy_p:.2f}",
            px_p + (0.20 if head_side < 0 else -0.20),
            cy + dy_p,
            z0 + 0.59,
            0.36,
            0.13,
            0.24,
            accent_m,
            col_name,
            rot_z=(math.pi / 2),
            rot_y=(-0.22 if head_side < 0 else 0.22),
        )
    # Flanking nightstands + warm glowing table lamps
    for sgn in (-1, 1):
        ny = cy + sgn * (sy / 2 + 0.24)
        add_box(f"{name}_ns{sgn}", px_p, ny, z0 + 0.24, 0.38, 0.38, 0.44, wood_m, col_name, bevel=0.008)
        add_cyl(f"{name}_lbase{sgn}", px_p, ny, z0 + 0.53, 0.045, 0.14, MATS["Brass_Brushed"], col_name, verts=14)
        add_cyl(f"{name}_lshd{sgn}", px_p, ny, z0 + 0.67, 0.095, 0.18, MATS["LED_Warm"], "Lighting", verts=16)

def build_wardrobe(name, x1, y1, x2, y2, wood_m, accent_m, col_name):
    bx1, bx2 = px_to_x(x1), px_to_x(x2)
    by1, by2 = py_to_y(y1), py_to_y(y2)
    cx, cy = (bx1 + bx2) / 2, (by1 + by2) / 2
    sx, sy = abs(bx2 - bx1), abs(by2 - by1)
    h = 2.38
    add_box(f"{name}_body", cx, cy, FLOOR_TOP + h / 2, sx, sy, h, wood_m, col_name, bevel=0.008)
    # Vertical recessed seam & sleek handles
    if sx >= sy:
        add_box(f"{name}_seam", cx, cy, FLOOR_TOP + h / 2, 0.012, sy + 0.012, h - 0.08, MATS["Metal_Black"], col_name)
        for ox in (-0.06, 0.06):
            add_box(f"{name}_hdl{ox}", cx + ox, cy, FLOOR_TOP + 1.15, 0.018, sy + 0.036, 0.52, accent_m, col_name, bevel=0.003)
    else:
        add_box(f"{name}_seam", cx, cy, FLOOR_TOP + h / 2, sx + 0.012, 0.012, h - 0.08, MATS["Metal_Black"], col_name)
        for oy in (-0.06, 0.06):
            add_box(f"{name}_hdl{oy}", cx, cy + oy, FLOOR_TOP + 1.15, sx + 0.036, 0.018, 0.52, accent_m, col_name, bevel=0.003)

def build_kitchen(name, x1, y1, x2, y2, cab_m, counter_m, metal_m, col_name):
    """Base cabinets, stone countertop, backsplash, upper cabinets, under-cabinet LED, hob, sink & chimney."""
    bx1, bx2 = px_to_x(x1), px_to_x(x2)
    by1, by2 = py_to_y(y1), py_to_y(y2)
    cx, cy = (bx1 + bx2) / 2, (by1 + by2) / 2
    sx, sy = abs(bx2 - bx1), abs(by2 - by1)
    z0 = FLOOR_TOP
    # Base cabinets
    add_box(f"{name}_base", cx, cy, z0 + 0.42, sx, sy, 0.84, cab_m, col_name, bevel=0.006)
    # Stone countertop
    add_box(f"{name}_cnt", cx, cy, z0 + 0.865, sx + 0.02, sy + 0.02, 0.045, counter_m, col_name, bevel=0.005)
    # Backsplash & upper cabinets along back long edge
    back_y = cy - sy / 2 + 0.02 if y2 > y1 and y1 < 500 else cy + sy / 2 - 0.02
    add_box(f"{name}_spl", cx, back_y, z0 + 1.22, sx, 0.025, 0.68, MATS["Counter_White"], col_name)
    up_y = cy - sy / 2 + 0.17 if back_y < cy else cy + sy / 2 - 0.17
    add_box(f"{name}_up", cx, up_y, z0 + 1.92, sx, 0.34, 0.72, cab_m, col_name, bevel=0.006)
    # Under-cabinet warm LED strip
    add_box(f"{name}_uled", cx, up_y, z0 + 1.55, sx * 0.90, 0.03, 0.014, MATS["LED_Cove"], "Lighting")
    # Glass induction hob + chimney hood
    hx = cx - sx * 0.18
    add_box(f"{name}_hob", hx, cy, z0 + 0.895, 0.62, 0.40, 0.018, MATS["TV_Screen"], col_name, bevel=0.003)
    add_box(f"{name}_chim", hx, up_y, z0 + 1.62, 0.66, 0.40, 0.10, metal_m, col_name, bevel=0.006)
    add_box(f"{name}_chimD", hx, up_y, z0 + 2.02, 0.28, 0.24, 0.70, metal_m, col_name, bevel=0.004)
    # Stainless steel sink + gooseneck faucet
    skx = cx + sx * 0.28
    add_box(f"{name}_sink", skx, cy, z0 + 0.888, 0.48, 0.36, 0.02, MATS["Steel_Brushed"], col_name, bevel=0.004)
    add_cyl(f"{name}_fau", skx, back_y + (0.08 if back_y < cy else -0.08), z0 + 1.05, 0.014, 0.32, metal_m, col_name, verts=12)
    # Styled countertop accents: brushed kettle + 2 matte ceramic canisters
    kx = cx + sx * 0.03
    add_cyl(f"{name}_ketB", kx, back_y + (0.14 if back_y < cy else -0.14), z0 + 0.99, 0.068, 0.19, MATS["Metal_Black"], col_name, verts=14, bevel=0.006)
    add_cyl(f"{name}_ketL", kx, back_y + (0.14 if back_y < cy else -0.14), z0 + 1.095, 0.052, 0.025, metal_m, col_name, verts=14)
    for j_i, (jx_off, j_h) in enumerate([(-0.42, 0.15), (-0.34, 0.11)]):
        add_cyl(f"{name}_jar{j_i}", cx + sx * jx_off, back_y + (0.11 if back_y < cy else -0.11), z0 + 0.89 + j_h / 2, 0.038, j_h, MATS["Pot_Ceramic"], col_name, verts=12, bevel=0.004)

def build_dining(name, x1, y1, x2, y2, wood_m, fabric_m, col_name):
    bx1, bx2 = px_to_x(x1), px_to_x(x2)
    by1, by2 = py_to_y(y1), py_to_y(y2)
    cx, cy = (bx1 + bx2) / 2, (by1 + by2) / 2
    sx, sy = abs(bx2 - bx1), abs(by2 - by1)
    z0 = FLOOR_TOP
    add_box(f"{name}_top", cx, cy, z0 + 0.74, sx, sy, 0.042, wood_m, col_name, bevel=0.008)
    add_cyl(f"{name}_ped", cx, cy, z0 + 0.37, 0.09, 0.72, wood_m, col_name, verts=16)
    add_cyl(f"{name}_base", cx, cy, z0 + 0.025, 0.26, 0.04, wood_m, col_name, verts=20)
    # 2 sleek dining chairs
    for sgn in (-1, 1):
        chx = cx + sgn * (sx / 2 + 0.16)
        add_box(f"{name}_cs{sgn}", chx, cy, z0 + 0.44, 0.34, 0.36, 0.07, fabric_m, col_name, bevel=0.02)
        add_box(f"{name}_cb{sgn}", chx + sgn * 0.15, cy, z0 + 0.66, 0.06, 0.34, 0.40, wood_m, col_name, bevel=0.012)
        for dy_l in (-0.13, 0.13):
            for dx_l in (-0.12, 0.12):
                add_cyl(f"{name}_cl_{sgn}_{dx_l}_{dy_l}", chx + dx_l, cy + dy_l, z0 + 0.21, 0.016, 0.42, wood_m, col_name, verts=8)

def build_bathroom_fixtures(name, wc_box, van_box, wood_m, metal_m, col_name):
    # WC
    wx1, wy1, wx2, wy2 = wc_box
    wcx, wcy = px_to_x((wx1 + wx2) / 2), py_to_y((wy1 + wy2) / 2)
    wsx, wsy = abs(px_to_x(wx2) - px_to_x(wx1)), abs(py_to_y(wy1) - py_to_y(wy2))
    add_box(f"{name}_wcbowl", wcx, wcy, FLOOR_TOP + 0.21, wsx, wsy, 0.40, MATS["Ceramic_White"], col_name, bevel=0.035)
    add_box(f"{name}_wctank", wcx, wcy + wsy * 0.32, FLOOR_TOP + 0.60, wsx * 0.92, 0.18, 0.42, MATS["Ceramic_White"], col_name, bevel=0.015)
    # Floating Vanity + Backlit Mirror
    vx1, vy1, vx2, vy2 = van_box
    vcx, vcy = px_to_x((vx1 + vx2) / 2), py_to_y((vy1 + vy2) / 2)
    vsx, vsy = abs(px_to_x(vx2) - px_to_x(vx1)), abs(py_to_y(vy1) - py_to_y(vy2))
    add_box(f"{name}_van", vcx, vcy, FLOOR_TOP + 0.56, vsx, vsy, 0.48, wood_m, col_name, bevel=0.008)
    add_box(f"{name}_vsink", vcx, vcy, FLOOR_TOP + 0.82, vsx * 0.72, vsy * 0.72, 0.09, MATS["Ceramic_White"], col_name, bevel=0.015)
    add_cyl(f"{name}_mir", vcx, vcy, FLOOR_TOP + 1.48, 0.24, 0.025, MATS["Mirror"], col_name, verts=24)
    obj_m = bpy.data.objects[f"{name}_mir"]
    obj_m.rotation_euler = (math.pi / 2, 0, 0)
    add_cyl(f"{name}_mgl", vcx, vcy - 0.016, FLOOR_TOP + 1.48, 0.265, 0.012, MATS["LED_Cool"], "Lighting", verts=24)
    bpy.data.objects[f"{name}_mgl"].rotation_euler = (math.pi / 2, 0, 0)
    # Soap dispenser + folded hand towel on vanity
    add_cyl(f"{name}_soap", vcx + vsx * 0.32, vcy, FLOOR_TOP + 0.90, 0.028, 0.11, MATS["Ceramic_White"], col_name, verts=10)
    add_cyl(f"{name}_soapP", vcx + vsx * 0.32, vcy, FLOOR_TOP + 0.97, 0.008, 0.04, metal_m, col_name, verts=8)
    add_box(f"{name}_towel", vcx - vsx * 0.30, vcy, FLOOR_TOP + 0.88, 0.14, 0.18, 0.045, MATS["Mattress_White"], col_name, bevel=0.012)

def build_framed_art(name, x, y, z, w, h, rot_z, art_mat, frame_mat, col_name):
    add_box(f"{name}_frm", x, y, z, w + 0.06, 0.035, h + 0.06, frame_mat, col_name, bevel=0.004, rot_z=rot_z)
    # offset canvas slightly forward along local normal
    nx = math.sin(rot_z) * 0.018
    ny = -math.cos(rot_z) * 0.018
    add_box(f"{name}_cnv", x + nx, y + ny, z, w, 0.012, h, art_mat, col_name, rot_z=rot_z)

def build_flat_interiors(no):
    e = no < 103       # 101 & 102 on EAST (+X); 103 & 104 on WEST (-X)
    top = no in (101, 104)
    col_name = {
        101: "Flat_101_Scandinavian",
        102: "Flat_102_Traditional",
        103: "Flat_103_Modern",
        104: "Flat_104_Luxury",
    }[no]

    def mx(x1, x2):
        return (mirror_px(x2), mirror_px(x1)) if e else (x1, x2)

    def r4(x1, y1, x2, y2):
        ax, bx = mx(x1, x2)
        return (ax, y1, bx, y2)

    def mpx(x):
        return mirror_px(x) if e else x

    # Style-specific PBR materials
    if no == 101:
        fl_m = mat_plank_floor("Floor_101", 0xE7D5B9, 0xD8C2A2, plank_w=0.18, plank_l=1.35, rough=0.34, coat=0.20)
        wd_m = mat_wood("Wood_101", 0xCFAF82, 0xB89362, scale=4.0, rough=0.38, coat=0.16)
        fb_m = mat_fabric("Fab_101", 0x9BB0AA, rough=0.88, sheen=0.55)
        ac_m = mat_fabric("Acc_101", 0x6F8E7B, rough=0.82, sheen=0.6)
        cab_m = mat_wood("Cab_101", 0xDFCAA9, 0xCBB18B, rough=0.36)
        cnt_m = MATS["Counter_White"]
        met_m = MATS["Brass_Brushed"]
        rug_m = mat_rug("Rug_101", 0xEAE4D8, 0xC9D1CC, 0xDFD6C7)
        pan_m = mat_plaster("Pan_101", 0xDFDBD2, rough=0.78)
        art_m = mat_artwork("Art_101", (0xDCE3DE, 0x8BA396, 0xC9A878))
        drp_m = mat_fabric("Drp_101", 0xA8B8B0, rough=0.86, sheen=0.45)
        pendant = ("globes", MATS["Brass_Brushed"])
        is_lux = False
    elif no == 102:
        fl_m = mat_tile_floor("Floor_102", 0xCC9570, 0xBE8662, 0x7E5740, tile_size=0.65, rough=0.28, coat=0.28)
        wd_m = mat_wood("Wood_102", 0x6A3A20, 0x4A2512, scale=4.2, rough=0.32, coat=0.28)
        fb_m = mat_fabric("Fab_102", 0x9C352B, rough=0.86, sheen=0.62)
        ac_m = mat_fabric("Acc_102", 0xD99B26, rough=0.72, sheen=0.75)
        cab_m = mat_wood("Cab_102", 0x7A4628, 0x562E18, rough=0.32)
        cnt_m = MATS["Counter_Dark"]
        met_m = MATS["Brass_Brushed"]
        rug_m = mat_rug("Rug_102", 0x8C2F27, 0xC99228, 0x5A261F)
        pan_m = mat_wood("Pan_102", 0x7C4727, 0x5D3218, rough=0.35, grain_axis="Y")
        art_m = mat_artwork("Art_102", (0xD9A53A, 0x9B3528, 0xF2E1BE))
        drp_m = mat_fabric("Drp_102", 0x9A412C, rough=0.84, sheen=0.55)
        pendant = ("globes", MATS["Brass_Brushed"])
        is_lux = False
    elif no == 103:
        fl_m = mat_tile_floor("Floor_103", 0x82878C, 0x767B80, 0x4F5357, tile_size=0.90, rough=0.24, coat=0.30)
        wd_m = mat_wood("Wood_103", 0x2F2B28, 0x1F1C1A, scale=4.5, rough=0.34, coat=0.18)
        fb_m = mat_fabric("Fab_103", 0x434B54, rough=0.88, sheen=0.52)
        ac_m = mat_fabric("Acc_103", 0xDA6430, rough=0.78, sheen=0.65)
        cab_m = mat_solid("Cab_103", 0x22262B, rough=0.28, metal=0.15, coat=0.25)
        cnt_m = MATS["Counter_White"]
        met_m = MATS["Metal_Black"]
        rug_m = mat_rug("Rug_103", 0x3F444A, 0xC8CED3, 0xCE6838)
        pan_m = mat_plaster("Pan_103", 0x2B3036, rough=0.62)
        art_m = mat_artwork("Art_103", (0x2D333B, 0xDA6430, 0xEAECEF))
        drp_m = mat_fabric("Drp_103", 0x48505A, rough=0.88, sheen=0.45)
        pendant = ("linear", MATS["Metal_Black"])
        is_lux = False
    else:  # 104 Luxury
        fl_m = mat_marble("Floor_104", 0xEEEAE2, 0xC7A86A, scale=1.45, rough=0.10, tile_size=1.20)
        wd_m = mat_wood("Wood_104", 0x4B2F26, 0x311C16, scale=3.8, rough=0.28, coat=0.35)
        fb_m = mat_fabric("Fab_104", 0x174854, rough=0.76, sheen=0.92)  # velvet!
        ac_m = mat_fabric("Acc_104", 0xC9A140, rough=0.58, sheen=0.85)
        cab_m = mat_wood("Cab_104", 0x442A22, 0x2C1914, rough=0.26, coat=0.35)
        cnt_m = mat_marble("Counter_104", 0xF5F3EE, 0xB89F6A, scale=1.9, rough=0.10, tile_size=0.0)
        met_m = MATS["Brass_Brushed"]
        rug_m = mat_rug("Rug_104", 0xEAE5DC, 0xC7A659, 0x1F4954)
        pan_m = mat_marble("Pan_104", 0xEFECE6, 0xB79C66, scale=1.6, rough=0.12, tile_size=0.0)
        art_m = mat_artwork("Art_104", (0x164652, 0xCFA448, 0xF3EFE8))
        drp_m = mat_fabric("Drp_104", 0x194752, rough=0.72, sheen=0.90)
        pendant = ("rings", MATS["Brass_Brushed"])
        is_lux = True

    sheer_m = mat_sheer_curtain("Sheer_Common", 0xF6F4EF)
    bath_fl = MATS["Bath_Wall_Tile"]

    # Room floor finishes
    if top:
        rooms = [
            (137, 159, 301, 292, fl_m, "Bed1"),
            (307, 159, 460, 292, fl_m, "Bed2"),
            (137, 298, 301, 422, fl_m, "Kit"),
            (228, 428, 460, 560, fl_m, "Liv"),
            (363, 298, 460, 355, bath_fl, "Bath1"),
            (307, 361, 407, 422, bath_fl, "Bath2"),
        ]
    else:
        rooms = [
            (228, 566, 460, 695, fl_m, "Liv"),
            (228, 701, 361, 810, fl_m, "Kit"),
            (220, 816, 361, 1002, fl_m, "Bed1"),
            (367, 868, 524, 1002, fl_m, "Bed2"),
            (419, 701, 487, 797, bath_fl, "Bath1"),
            (438, 803, 524, 862, bath_fl, "Bath2"),
        ]

    for x1, y1, x2, y2, fm, rtag in rooms:
        ax, bx = mx(x1, x2)
        add_rect_px(f"Fl_{no}_{rtag}", ax, y1, bx, y2, SLAB_TOP, FLOOR_TOP - SLAB_TOP, fm, col_name)
        # 10 cm skirting/baseboard strips in bedrooms & living rooms
        if rtag in ("Liv", "Bed1", "Bed2"):
            sk = 0.015
            add_rect_px(f"SkN_{no}_{rtag}", ax, y1, bx, y1 + sk * S, FLOOR_TOP, 0.10, wd_m, col_name)
            add_rect_px(f"SkS_{no}_{rtag}", ax, y2 - sk * S, bx, y2, FLOOR_TOP, 0.10, wd_m, col_name)

    # Recessed tray ceilings + lighting inside every flat!
    if top:
        build_tray_ceiling(f"{no}_Liv", *r4(230, 430, 458, 558), "Ceiling", border_px=15, light_energy=48.0, add_pendant=pendant)
        build_tray_ceiling(f"{no}_Bed1", *r4(138, 160, 300, 290), "Ceiling", border_px=14, light_energy=34.0, add_fan=True)
        build_tray_ceiling(f"{no}_Bed2", *r4(308, 160, 458, 290), "Ceiling", border_px=14, light_energy=34.0, add_fan=True)
        build_tray_ceiling(f"{no}_Kit", *r4(140, 300, 298, 420), "Ceiling", border_px=12, light_energy=30.0)
        # Bathroom downlights
        for btag, bx_p, by_p in [("B1", 412, 326), ("B2", 358, 392)]:
            add_cyl(f"DL_{no}_{btag}", px_to_x(mpx(bx_p)), py_to_y(by_p), WALL_TOP - 0.02, 0.055, 0.02, MATS["LED_Cool"], "Lighting", verts=14)
    else:
        build_tray_ceiling(f"{no}_Liv", *r4(230, 567, 458, 694), "Ceiling", border_px=15, light_energy=48.0, add_pendant=pendant)
        build_tray_ceiling(f"{no}_Kit", *r4(230, 702, 360, 808), "Ceiling", border_px=12, light_energy=30.0)
        build_tray_ceiling(f"{no}_Bed1", *r4(222, 818, 360, 1000), "Ceiling", border_px=14, light_energy=34.0, add_fan=True)
        build_tray_ceiling(f"{no}_Bed2", *r4(368, 870, 522, 1000), "Ceiling", border_px=14, light_energy=34.0, add_fan=True)
        for btag, bx_p, by_p in [("B1", 453, 750), ("B2", 481, 833)]:
            add_cyl(f"DL_{no}_{btag}", px_to_x(mpx(bx_p)), py_to_y(by_p), WALL_TOP - 0.02, 0.055, 0.02, MATS["LED_Cool"], "Lighting", verts=14)

    # Furniture layout (matching HTML coordinates, upgraded to rich multi-part geometry)
    if top:
        # Bed 1 & Bed 2
        build_bed(f"{no}_Bed1", *r4(148, 175, 234, 240), 1 if e else -1, wd_m, fb_m, ac_m, is_lux, col_name)
        build_wardrobe(f"{no}_Robe1", *r4(140, 266, 205, 290), wd_m, met_m, col_name)
        build_bed(f"{no}_Bed2", *r4(370, 180, 456, 245), -1 if e else 1, wd_m, fb_m, ac_m, is_lux, col_name)
        build_wardrobe(f"{no}_Robe2", *r4(400, 266, 458, 290), wd_m, met_m, col_name)

        # Living room: Sofa (back north wall), coffee table, area rug, TV unit (south party wall)
        build_sofa(f"{no}_Sofa", *r4(312, 432, 412, 470), 1, wd_m, fb_m, ac_m, col_name)
        build_coffee_table(f"{no}_CTbl", *r4(336, 488, 386, 518), cnt_m if is_lux else wd_m, met_m if is_lux else wd_m, col_name, style="luxury" if is_lux else "wood")
        add_rect_px(f"{no}_Rug", *r4(296, 474, 424, 532), FLOOR_TOP, 0.012, rug_m, col_name, bevel=0.004)
        build_tv_unit(f"{no}_TV", *r4(314, 542, 408, 557), 1, wd_m, pan_m, met_m if is_lux else wd_m, col_name)
        # Framed art above sofa
        build_framed_art(f"{no}_ArtLiv", px_to_x(mpx(362)), py_to_y(430) - 0.03, 1.62, 1.12, 0.72, 0.0, art_m, met_m, col_name)
        # Potted plant + standing arc lamp
        build_plant(f"{no}_PltLiv", px_to_x(mpx(244)), py_to_y(535), FLOOR_TOP, scale=1.08, col_name=col_name)
        add_cyl(f"{no}_LmpB", px_to_x(mpx(434)), py_to_y(448), FLOOR_TOP + 0.02, 0.14, 0.035, met_m, col_name, verts=16)
        add_cyl(f"{no}_LmpP", px_to_x(mpx(434)), py_to_y(448), FLOOR_TOP + 0.80, 0.014, 1.56, met_m, col_name, verts=10)
        add_cyl(f"{no}_LmpS", px_to_x(mpx(434)), py_to_y(448), FLOOR_TOP + 1.58, 0.15, 0.24, MATS["LED_Warm"], "Lighting", verts=20)

        # Luxury 104 accent armchair
        if no == 104:
            add_box(f"{no}_ArmChair", px_to_x(mpx(424)), py_to_y(495), FLOOR_TOP + 0.26, 0.62, 0.64, 0.42, fb_m, col_name, bevel=0.04)
            add_box(f"{no}_ArmBack", px_to_x(mpx(435)), py_to_y(495), FLOOR_TOP + 0.56, 0.14, 0.62, 0.36, ac_m, col_name, bevel=0.03)

        # Kitchen & dining
        build_kitchen(f"{no}_Kit", *r4(140, 397, 250, 422), cab_m, cnt_m, met_m, col_name)
        add_box(f"{no}_Fridge", px_to_x(mpx(154)), py_to_y(316), FLOOR_TOP + 0.90, 0.66, 0.66, 1.78, MATS["Steel_Brushed"], col_name, bevel=0.015)
        build_dining(f"{no}_Din", *r4(190, 325, 232, 358), wd_m, fb_m, col_name)

        # Bathrooms
        build_bathroom_fixtures(f"{no}_B1", r4(438, 305, 458, 330), r4(364, 335, 388, 354), wd_m, met_m, col_name)
        build_bathroom_fixtures(f"{no}_B2", r4(384, 364, 404, 386), r4(336, 362, 362, 378), wd_m, met_m, col_name)

        # Curtains on Living sliding balcony door & Bed windows (pushed slightly inward to clear sills!)
        off_w = -0.19 if e else 0.19
        build_curtain_pair(f"{no}_CrtLiv", px_to_x(mpx(225)), py_to_y(497), 2.38, FLOOR_TOP + 0.02, 2.52, False, off_w, drp_m, sheer_m)
        build_curtain_pair(f"{no}_CrtB1", px_to_x(mpx(218)), py_to_y(155), 2.38, FLOOR_TOP + 0.02, 2.52, True, -0.19, drp_m, sheer_m)
        build_curtain_pair(f"{no}_CrtB2", px_to_x(mpx(383)), py_to_y(155), 2.38, FLOOR_TOP + 0.02, 2.52, True, -0.19, drp_m, sheer_m)

    else:
        # South flats (102 & 103)
        build_sofa(f"{no}_Sofa", *r4(268, 655, 368, 693), -1, wd_m, fb_m, ac_m, col_name)
        build_coffee_table(f"{no}_CTbl", *r4(292, 614, 344, 642), cnt_m if no == 103 else wd_m, met_m, col_name, style="wood")
        add_rect_px(f"{no}_Rug", *r4(258, 600, 380, 650), FLOOR_TOP, 0.012, rug_m, col_name, bevel=0.004)
        build_tv_unit(f"{no}_TV", *r4(272, 569, 364, 586), -1, wd_m, pan_m, met_m, col_name)
        build_framed_art(f"{no}_ArtLiv", px_to_x(mpx(318)), py_to_y(695) + 0.03, 1.62, 1.12, 0.72, math.pi, art_m, met_m, col_name)
        build_plant(f"{no}_PltLiv", px_to_x(mpx(240)), py_to_y(670), FLOOR_TOP, scale=1.05, col_name=col_name)
        add_cyl(f"{no}_LmpB", px_to_x(mpx(436)), py_to_y(670), FLOOR_TOP + 0.02, 0.14, 0.035, met_m, col_name, verts=16)
        add_cyl(f"{no}_LmpP", px_to_x(mpx(436)), py_to_y(670), FLOOR_TOP + 0.80, 0.014, 1.56, met_m, col_name, verts=10)
        add_cyl(f"{no}_LmpS", px_to_x(mpx(436)), py_to_y(670), FLOOR_TOP + 1.58, 0.15, 0.24, MATS["LED_Warm"], "Lighting", verts=20)

        # Flat 102 Traditional mandir / pooja niche accent
        if no == 102:
            mx1, mx2 = mx(405, 435)
            mcx, mcy = px_to_x((mx1 + mx2) / 2), py_to_y(605)
            add_box("102_MandirBase", mcx, mcy, FLOOR_TOP + 0.34, 0.68, 0.42, 0.68, wd_m, col_name, bevel=0.008)
            add_box("102_MandirBack", mcx, mcy + 0.18, FLOOR_TOP + 1.24, 0.66, 0.04, 1.12, MATS["Brass_Brushed"], col_name, bevel=0.005)
            add_box("102_MandirTop", mcx, mcy, FLOOR_TOP + 1.80, 0.72, 0.44, 0.06, wd_m, col_name, bevel=0.008)
            add_cyl("102_Diya", mcx, mcy, FLOOR_TOP + 0.76, 0.055, 0.12, MATS["LED_Warm"], "Lighting", verts=16)
        if no == 103:
            add_box("103_LoungeChair", px_to_x(mpx(415)), py_to_y(612), FLOOR_TOP + 0.24, 0.64, 0.64, 0.38, fb_m, col_name, bevel=0.03)
            add_box("103_LoungeBack", px_to_x(mpx(402)), py_to_y(612), FLOOR_TOP + 0.54, 0.12, 0.62, 0.36, ac_m, col_name, bevel=0.025)

        # Kitchen & dining
        build_kitchen(f"{no}_Kit", *r4(230, 702, 358, 726), cab_m, cnt_m, met_m, col_name)
        add_box(f"{no}_Fridge", px_to_x(mpx(244)), py_to_y(794), FLOOR_TOP + 0.90, 0.66, 0.66, 1.78, MATS["Steel_Brushed"], col_name, bevel=0.015)
        build_dining(f"{no}_Din", *r4(296, 755, 340, 787), wd_m, fb_m, col_name)

        # Beds
        build_bed(f"{no}_Bed1", *r4(232, 885, 318, 950), 1 if e else -1, wd_m, fb_m, ac_m, False, col_name)
        build_wardrobe(f"{no}_Robe1", *r4(224, 977, 290, 1001), wd_m, met_m, col_name)
        build_bed(f"{no}_Bed2", *r4(432, 905, 518, 970), -1 if e else 1, wd_m, fb_m, ac_m, False, col_name)
        build_wardrobe(f"{no}_Robe2", *r4(369, 928, 393, 1000), wd_m, met_m, col_name)

        # Bathrooms
        build_bathroom_fixtures(f"{no}_B1", r4(462, 706, 484, 732), r4(424, 703, 450, 721), wd_m, met_m, col_name)
        build_bathroom_fixtures(f"{no}_B2", r4(498, 806, 518, 830), r4(440, 806, 462, 828), wd_m, met_m, col_name)

        # Curtains (pushed slightly inward to clear sills!)
        off_w = -0.19 if e else 0.19
        build_curtain_pair(f"{no}_CrtLiv", px_to_x(mpx(225)), py_to_y(635), 2.38, FLOOR_TOP + 0.02, 2.52, False, off_w, drp_m, sheer_m)
        build_curtain_pair(f"{no}_CrtB1", px_to_x(mpx(295)), py_to_y(1005), 2.38, FLOOR_TOP + 0.02, 2.52, True, 0.19, drp_m, sheer_m)
        build_curtain_pair(f"{no}_CrtB2", px_to_x(mpx(445)), py_to_y(1005), 2.38, FLOOR_TOP + 0.02, 2.52, True, 0.19, drp_m, sheer_m)

# -----------------------------------------------------------------------------
# WORLD, SUN & EXTERIOR CONTEXT
# -----------------------------------------------------------------------------
def setup_world_and_exterior():
    # Subtle distant horizon ground so looking out windows never shows dark void
    add_box("Ext_Ground", 0, 0, -3.2, 160, 160, 0.2, mat_solid("Ext_GroundM", 0x99A389, rough=0.92), "Exterior")

    scene = bpy.context.scene
    world = bpy.data.worlds.new("Sky_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.34

    sky = nt.nodes.new("ShaderNodeTexSky")
    # Blender 5.3 compatible sky type
    avail = [e.identifier for e in sky.bl_rna.properties['sky_type'].enum_items]
    sky.sky_type = "MULTIPLE_SCATTERING" if "MULTIPLE_SCATTERING" in avail else avail[0]
    if hasattr(sky, "sun_disc"):
        sky.sun_disc = True
    if hasattr(sky, "sun_elevation"):
        sky.sun_elevation = math.radians(24.0)
    if hasattr(sky, "sun_rotation"):
        sky.sun_rotation = math.radians(235.0)
    if hasattr(sky, "air_density"):
        sky.air_density = 1.2
    if hasattr(sky, "dust_density"):
        sky.dust_density = 1.4
    if hasattr(sky, "ozone_density"):
        sky.ozone_density = 1.1

    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Gentle daylight bounce portals just outside major living room sliders so rooms feel bright & airy
    for side in (-1, 1):
        for tag, by_px in [("N", 497), ("S", 635)]:
            lx = side * (abs(px_to_x(225)) + 0.55)
            ly = py_to_y(by_px)
            ry = math.pi / 2 if side > 0 else -math.pi / 2
            add_area_light(f"DayBounce_{side}_{tag}", lx, ly, 1.40, 2.2, 1.9, energy=78.0, color_hex=0xFFF5E6, rot_euler=(0, ry, 0), spread_deg=110)

# -----------------------------------------------------------------------------
# RENDER & COLOR MANAGEMENT SETUP (Blender 5.3 Cycles + OIDN + AgX)
# -----------------------------------------------------------------------------
def setup_render(samples=48, res_x=1280, res_y=720):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.035
    scene.cycles.use_denoising = True
    if hasattr(scene.cycles, "denoising_input_passes"):
        scene.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 6.0

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.fps = 24

    # Color management: AgX + Medium High Contrast
    try:
        scene.view_settings.view_transform = 'AgX'
    except Exception:
        pass
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        try:
            scene.view_settings.look = 'None'
        except Exception:
            pass
    scene.view_settings.exposure = -0.95
    scene.view_settings.gamma = 1.0

# -----------------------------------------------------------------------------
# COLLISION-FREE WALKTHROUGH CAMERA PATH
# Waypoints: (frame, cam_px_x, cam_px_y, cam_z, tgt_px_x, tgt_px_y, tgt_z)
# Every doorway is verified open & clear!
#   Main doors: (463, 540)/(591, 540) for 104/101, (463, 585)/(591, 585) for 103/102
# -----------------------------------------------------------------------------
WALKTHROUGH_KEYS = [
    # 1. Lobby arrival facing lift & Flat 101/104 doors
    (1,   527, 470, EYE_Z,   527, 650, 1.45),
    (36,  527, 520, EYE_Z,   595, 535, 1.35),
    # 2. Enter Flat 101 (Scandinavian, NE) -> Living -> look at balcony -> Kitchen glimpse
    (72,  615, 536, EYE_Z,   715, 485, 1.25),
    (112, 680, 525, EYE_Z,   755, 465, 1.25),
    (148, 760, 510, EYE_Z,   650, 465, 1.25),
    (184, 775, 495, EYE_Z,   785, 360, 1.25),
    # 3. Exit 101 back through lobby straight into Flat 104 (Luxury, NW)
    (220, 610, 540, EYE_Z,   445, 540, 1.35),
    (256, 440, 536, EYE_Z,   330, 485, 1.25),
    (296, 365, 522, EYE_Z,   280, 460, 1.25),
    (332, 290, 505, EYE_Z,   385, 470, 1.25),
    (368, 280, 470, EYE_Z,   260, 355, 1.25),
    # 4. Return to lobby -> Enter Flat 102 (Traditional, SE)
    (404, 527, 565, EYE_Z,   620, 588, 1.35),
    (444, 660, 595, EYE_Z,   745, 650, 1.25),
    (484, 755, 628, EYE_Z,   670, 668, 1.25),
    # 5. Back across lobby -> Enter Flat 103 (Modern, SW)
    (524, 527, 585, EYE_Z,   420, 590, 1.35),
    (564, 390, 600, EYE_Z,   295, 648, 1.25),
    (600, 305, 635, EYE_Z,   375, 670, 1.25),
]

def setup_camera():
    cam_data = bpy.data.cameras.new("WalkthroughCam")
    cam_data.lens = 20.0
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.05
    cam_data.clip_end = 250.0
    cam = bpy.data.objects.new("WalkthroughCam", cam_data)
    COLS["Camera"].objects.link(cam)
    bpy.context.scene.camera = cam

    tgt = bpy.data.objects.new("CamTarget", None)
    tgt.empty_display_size = 0.25
    COLS["Camera"].objects.link(tgt)

    cns = cam.constraints.new('TRACK_TO')
    cns.target = tgt
    cns.track_axis = 'TRACK_NEGATIVE_Z'
    cns.up_axis = 'UP_Y'

    for f, cx, cy, cz, tx, ty, tz in WALKTHROUGH_KEYS:
        cam.location = (px_to_x(cx), py_to_y(cy), cz)
        cam.keyframe_insert(data_path="location", frame=f)
        tgt.location = (px_to_x(tx), py_to_y(ty), tz)
        tgt.keyframe_insert(data_path="location", frame=f)

    # Smooth Bezier interpolation for cinematic Steadicam glide
    for obj in (cam, tgt):
        if obj.animation_data and obj.animation_data.action:
            act = obj.animation_data.action
            fcurves = getattr(act, "fcurves", None)
            if fcurves is not None:
                for fc in fcurves:
                    for kp in fc.keyframe_points:
                        kp.interpolation = 'BEZIER'
                        kp.handle_left_type = 'AUTO_CLAMPED'
                        kp.handle_right_type = 'AUTO_CLAMPED'

    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = WALKTHROUGH_KEYS[-1][0]
    bpy.context.scene.frame_set(1)
    return cam, tgt

# -----------------------------------------------------------------------------
# HERO STILL SHOTS (for visual verification & showcase)
# -----------------------------------------------------------------------------
STILL_SHOTS = [
    ("still_lobby.png",       527, 468, 1.56,   527, 655, 1.40, 18.0),
    ("still_101_living.png",  640, 534, 1.50,   762, 458, 1.15, 18.0),
    ("still_101_bed.png",     782, 272, 1.46,   888, 200, 1.10, 18.0),
    ("still_102_living.png",  652, 608, 1.50,   772, 668, 1.15, 18.0),
    ("still_102_bed.png",     714, 845, 1.46,   789, 922, 1.10, 18.0),
    ("still_103_living.png",  404, 608, 1.50,   286, 668, 1.15, 18.0),
    ("still_103_bed.png",     340, 845, 1.46,   265, 922, 1.10, 18.0),
    ("still_104_living.png",  412, 534, 1.50,   288, 458, 1.15, 18.0),
    ("still_104_kitchen.png", 282, 412, 1.46,   178, 355, 1.12, 18.0),
    ("still_104_bed.png",     272, 272, 1.46,   180, 200, 1.10, 18.0),
]

def render_stills(cam, tgt):
    scene = bpy.context.scene
    old_lens = cam.data.lens
    for fname, cx, cy, cz, tx, ty, tz, lens in STILL_SHOTS:
        # Remove animation temporarily? Set frame isn't needed if we override after removing constraints?
        # Easier: create temporary still camera so walkthrough animation stays 100% intact!
        sc_data = bpy.data.cameras.new("TempStill")
        sc_data.lens = lens
        sc_data.sensor_width = 36.0
        sc_obj = bpy.data.objects.new("TempStill", sc_data)
        sc_obj.location = (px_to_x(cx), py_to_y(cy), cz)
        st_tgt = bpy.data.objects.new("TempTgt", None)
        st_tgt.location = (px_to_x(tx), py_to_y(ty), tz)
        scene.collection.objects.link(sc_obj)
        scene.collection.objects.link(st_tgt)
        cns = sc_obj.constraints.new('TRACK_TO')
        cns.target = st_tgt
        cns.track_axis = 'TRACK_NEGATIVE_Z'
        cns.up_axis = 'UP_Y'
        scene.camera = sc_obj
        out_path = os.path.join(OUT_DIR, fname)
        scene.render.filepath = out_path
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"[STILL] {fname} rendered in {time.time() - t0:.1f}s -> {out_path}")
        bpy.data.objects.remove(sc_obj, do_unlink=True)
        bpy.data.objects.remove(st_tgt, do_unlink=True)
        bpy.data.cameras.remove(sc_data)
    scene.camera = cam
    cam.data.lens = old_lens

def render_cutaway():
    scene = bpy.context.scene
    # Hide ceiling collection ONLY for the bird's-eye overview shot
    COLS["Ceiling"].hide_render = True
    # Also hide ceiling-mounted glow strips so they don't float in midair
    hidden = []
    for o in COLS["Lighting"].objects:
        if o.name.startswith(("Cove_", "Fill_", "Lobby_Spot_", "DLGlow_", "DL_")):
            if not o.hide_render:
                o.hide_render = True
                hidden.append(o)
    sc_data = bpy.data.cameras.new("CutCam")
    sc_data.lens = 30.0
    sc_obj = bpy.data.objects.new("CutCam", sc_data)
    sc_obj.location = (18.0, -21.0, 24.5)
    st_tgt = bpy.data.objects.new("CutTgt", None)
    st_tgt.location = (0.0, 0.0, 1.0)
    scene.collection.objects.link(sc_obj)
    scene.collection.objects.link(st_tgt)
    cns = sc_obj.constraints.new('TRACK_TO')
    cns.target = st_tgt
    cns.track_axis = 'TRACK_NEGATIVE_Z'
    cns.up_axis = 'UP_Y'
    old_cam = scene.camera
    old_exp = scene.view_settings.exposure
    scene.view_settings.exposure = -2.0
    scene.camera = sc_obj
    out_path = os.path.join(OUT_DIR, "still_overview_cutaway.png")
    scene.render.filepath = out_path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"[CUTAWAY] rendered in {time.time() - t0:.1f}s -> {out_path}")
    bpy.data.objects.remove(sc_obj, do_unlink=True)
    bpy.data.objects.remove(st_tgt, do_unlink=True)
    bpy.data.cameras.remove(sc_data)
    scene.camera = old_cam
    scene.view_settings.exposure = old_exp
    COLS["Ceiling"].hide_render = False
    for o in hidden:
        o.hide_render = False

def benchmark():
    scene = bpy.context.scene
    scene.frame_set(90)
    # 1) Cycles 960x540 @ 24 samples
    scene.render.engine = 'CYCLES'
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.cycles.samples = 24
    scene.render.filepath = os.path.join(OUT_DIR, "_bench_cycles.png")
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"[BENCH] CYCLES 960x540 @ 24spp: {time.time() - t0:.2f}s")

    # 2) Cycles 1280x720 @ 32 samples
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.cycles.samples = 32
    scene.render.filepath = os.path.join(OUT_DIR, "_bench_cycles_hd.png")
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"[BENCH] CYCLES 1280x720 @ 32spp: {time.time() - t0:.2f}s")

def render_walkthrough():
    scene = bpy.context.scene
    frames_dir = os.path.join(OUT_DIR, "frames")
    os.makedirs(frames_dir, exist_ok=True)
    scene.frame_start = FRAME_START
    scene.frame_end = min(FRAME_END, WALKTHROUGH_KEYS[-1][0])
    scene.frame_step = FRAME_STEP
    scene.render.filepath = os.path.join(frames_dir, "frame_")
    scene.render.image_settings.file_format = 'PNG'
    t0 = time.time()
    bpy.ops.render.render(animation=True)
    print(f"[WALKTHROUGH] Rendered frames {scene.frame_start}..{scene.frame_end} (step {scene.frame_step}) in {time.time() - t0:.1f}s")

# -----------------------------------------------------------------------------
# MAIN
# -----------------------------------------------------------------------------
def main():
    t_start = time.time()
    clear_scene()
    init_collections()
    init_common_mats()

    build_walls()
    build_slabs_and_balconies()
    build_lobby_stair_lift()
    for flat_no in (101, 102, 103, 104):
        build_flat_interiors(flat_no)

    setup_world_and_exterior()
    setup_render(samples=RENDER_SAMPLES, res_x=RENDER_RES_X, res_y=RENDER_RES_Y)
    cam, tgt = setup_camera()

    # Save master .blend file first
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[SAVED] {BLEND_PATH} (built in {time.time() - t_start:.1f}s, {len(bpy.data.objects)} objects)")

    if DO_BENCHMARK:
        benchmark()
    if DO_CUTAWAY:
        render_cutaway()
    if DO_STILLS:
        render_stills(cam, tgt)
    if DO_WALKTHROUGH:
        render_walkthrough()

if __name__ == "__main__":
    main()
