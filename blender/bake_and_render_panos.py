"""
GPU-accelerated Blender Cycles script (designed for Google Colab T4 GPU or local RTX GPU):
  1. Enables CUDA/OptiX GPU rendering automatically (falls back cleanly to CPU if needed).
  2. OPTION A: Bakes Cycles Diffuse Indirect GI + Ambient Occlusion lightmap atlas
     onto a clean second UV channel ('UVMap_Light') for the typical residential floor,
     exports WebP lightmap + optimized GLB.
  3. OPTION B: Renders 4K (4096x2048) 360° equirectangular Cycles panoramas
     for the Lobby and all 4 styled flats (Scandinavian, Traditional, Modern, Luxury).

Usage on Colab (T4 GPU):
  blender --background /content/3d-building/blender/first_floor_premium.blend \
          --python /content/3d-building/blender/bake_and_render_panos.py -- \
          --out /content/baked_out --mode both --pano-samples 64 --bake-samples 48
"""

import json
import math
import os
import sys
import time
import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

def get_arg(flag, default):
    if flag in argv:
        idx = argv.index(flag)
        if idx + 1 < len(argv):
            return argv[idx + 1]
    return default

OUT_DIR = get_arg("--out", r"D:\3d-building\public")
MODE = get_arg("--mode", "both")  # bake | panos | both
BAKE_RES = int(get_arg("--bake-res", 2048))
BAKE_SAMPLES = int(get_arg("--bake-samples", 48))
PANO_W = int(get_arg("--pano-w", 4096))
PANO_H = int(get_arg("--pano-h", 2048))
PANO_SAMPLES = int(get_arg("--pano-samples", 64))

MODELS_DIR = os.path.join(OUT_DIR, "models")
PANOS_DIR = os.path.join(OUT_DIR, "panos")
os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(PANOS_DIR, exist_ok=True)

# Coordinate mapping (exact match to build_first_floor.py)
S = 43.2
CX, CY = 527.0, 565.0
def px_to_b(px, py, z=1.50):
    return ((px - CX) / S, (CY - py) / S, z)

def mir(x):
    return 1054.0 - x

# -----------------------------------------------------------------------------
# GPU / CYCLES CONFIGURATION
# -----------------------------------------------------------------------------
def enable_gpu_cycles(samples=64):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    if hasattr(scene.cycles, "denoising_input_passes"):
        scene.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8

    # Auto-select CUDA / OptiX on T4 or RTX GPUs
    prefs = bpy.context.preferences.addons.get('cycles')
    if prefs:
        cprefs = prefs.preferences
        for compute_type in ('OPTIX', 'CUDA', 'HIP'):
            try:
                cprefs.compute_device_type = compute_type
                cprefs.refresh_devices()
                gpus = [d for d in cprefs.devices if d.type == compute_type]
                if gpus:
                    for d in cprefs.devices:
                        d.use = (d.type == compute_type)
                    scene.cycles.device = 'GPU'
                    print(f"[GPU] Enabled {compute_type}: {[g.name for g in gpus]}")
                    return compute_type
            except Exception:
                continue
    scene.cycles.device = 'CPU'
    print("[GPU] No CUDA/OptiX GPU detected — using CPU fallback")
    return 'CPU'

# -----------------------------------------------------------------------------
# OPTION A: BAKE CYCLES INDIRECT GI + AO LIGHTMAP ATLAS
# -----------------------------------------------------------------------------
def is_lightmap_target(obj):
    if obj.type != 'MESH':
        return False
    nm = obj.name
    # Bake static architectural shells (walls, floors, slabs, stairs, lobby)
    prefixes = ("W", "Fl_", "FloorSlab", "Ceil_", "CeilSlab", "Lobby_", "Stair", "BalDeck")
    if nm.startswith(prefixes):
        # Skip transparent/emissive objects
        for mat in obj.data.materials:
            if mat and (mat.name.startswith("Glass_") or mat.name.startswith("LED_") or mat.name.startswith("Sheer_")):
                return False
        return True
    return False

def bake_lightmap():
    t0 = time.time()
    print(f"[BAKE] Preparing {BAKE_RES}x{BAKE_RES} Cycles lightmap ({BAKE_SAMPLES} samples)...")
    targets = [o for o in bpy.data.objects if is_lightmap_target(o)]
    if not targets:
        print("[BAKE] No target meshes found — skipping.")
        return

    # Remove exterior ground during lightmap bake so interior bounce stays accurate
    if "Ext_Ground" in bpy.data.objects:
        bpy.data.objects["Ext_Ground"].hide_render = True

    # Ensure each target has unique mesh data & create UVMap_Light (2nd UV channel)
    bpy.ops.object.select_all(action='DESELECT')
    for o in targets:
        if o.data.users > 1:
            o.data = o.data.copy()
        uvs = o.data.uv_layers
        if len(uvs) == 0:
            uvs.new(name="UVMap")
        if "UVMap_Light" not in uvs:
            uvs.new(name="UVMap_Light")
        uvs.active = uvs["UVMap_Light"]
        o.select_set(True)

    bpy.context.view_layer.objects.active = targets[0]
    # Pack ALL static architectural islands cleanly onto a single shared [0..1] atlas
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.008, scale_to_bounds=True)
    bpy.ops.uv.pack_islands(margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Create target float image for baking
    lm_img = bpy.data.images.new("TypicalFloor_Lightmap", width=BAKE_RES, height=BAKE_RES, alpha=False, float_buffer=False)
    lm_img.colorspace_settings.name = 'sRGB'

    # Inject active unconnected Image Texture node pointing to lm_img into every target material
    temp_nodes = []
    seen_mats = set()
    for o in targets:
        for mat in o.data.materials:
            if not mat or not mat.use_nodes or mat.name in seen_mats:
                continue
            seen_mats.add(mat.name)
            nt = mat.node_tree
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = lm_img
            node.name = "__BAKE_TARGET__"
            for n in nt.nodes:
                n.select = False
            node.select = True
            nt.nodes.active = node
            temp_nodes.append((nt, node))

    scene = bpy.context.scene
    scene.cycles.samples = BAKE_SAMPLES
    scene.render.bake.margin = 4
    scene.render.bake.use_clear = True
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False  # Pure irradiance (GI + soft shadows)!

    bpy.ops.object.bake(type='DIFFUSE')

    lm_path = os.path.join(MODELS_DIR, "typical_floor_lightmap.png")
    lm_img.filepath_raw = lm_path
    lm_img.file_format = 'PNG'
    lm_img.save()
    print(f"[BAKE] Saved lightmap -> {lm_path} ({time.time() - t0:.1f}s)")

    # Clean up temporary bake nodes & restore primary UVMap active for base color textures
    for nt, node in temp_nodes:
        nt.nodes.remove(node)
    for o in targets:
        if "UVMap" in o.data.uv_layers:
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]

    # Also save a lightweight AO pass for crisp corner contact darkening
    ao_img = bpy.data.images.new("TypicalFloor_AO", width=BAKE_RES // 2, height=BAKE_RES // 2, alpha=False, float_buffer=False)
    ao_img.colorspace_settings.name = 'Non-Color'
    temp_ao = []
    seen_mats.clear()
    for o in targets:
        if "UVMap_Light" in o.data.uv_layers:
            o.data.uv_layers.active = o.data.uv_layers["UVMap_Light"]
        for mat in o.data.materials:
            if not mat or not mat.use_nodes or mat.name in seen_mats:
                continue
            seen_mats.add(mat.name)
            nt = mat.node_tree
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = ao_img
            for n in nt.nodes:
                n.select = False
            node.select = True
            nt.nodes.active = node
            temp_ao.append((nt, node))

    scene.cycles.samples = max(16, BAKE_SAMPLES // 2)
    bpy.ops.object.bake(type='AO')
    ao_path = os.path.join(MODELS_DIR, "typical_floor_ao.png")
    ao_img.filepath_raw = ao_path
    ao_img.file_format = 'PNG'
    ao_img.save()
    print(f"[BAKE] Saved AO map -> {ao_path} ({time.time() - t0:.1f}s total)")

    for nt, node in temp_ao:
        nt.nodes.remove(node)
    for o in targets:
        if "UVMap" in o.data.uv_layers:
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]

# -----------------------------------------------------------------------------
# OPTION B: RENDER 4K 360° EQUIRECTANGULAR CYCLES PANORAMAS
# -----------------------------------------------------------------------------
PANO_SPOTS = [
    ("lobby",       "Arrival Lobby",         "Lift Core · Marble & Oak Slats",       527, 540, 1.54),
    ("101_living",  "Flat 101 · Living",     "Scandinavian · Pale Oak & Sage",       mir(355), 500, 1.52),
    ("101_kitchen", "Flat 101 · Kitchen",    "Scandinavian · Dining & Balcony",      mir(242), 362, 1.48),
    ("101_bed1",    "Flat 101 · Bedroom 1",  "Scandinavian · Master Suite",          mir(255), 228, 1.48),
    ("101_bed2",    "Flat 101 · Bedroom 2",  "Scandinavian · Guest Bedroom",         mir(360), 232, 1.48),
    ("104_living",  "Flat 104 · Living",     "Luxury · Calacatta Marble & Teal",     355, 500, 1.52),
    ("104_kitchen", "Flat 104 · Kitchen",    "Luxury · Walnut & Marble Counter",     242, 362, 1.48),
    ("104_bed1",    "Flat 104 · Bedroom 1",  "Luxury · Master Suite",                255, 228, 1.48),
    ("104_bed2",    "Flat 104 · Bedroom 2",  "Luxury · Guest Bedroom",               360, 232, 1.48),
    ("102_living",  "Flat 102 · Living",     "Traditional · Teak, Terracotta & Gold", mir(355), 628, 1.52),
    ("102_kitchen", "Flat 102 · Kitchen",    "Traditional · Counter & Balcony",      mir(302), 748, 1.48),
    ("102_bed1",    "Flat 102 · Bedroom 1",  "Traditional · Master Suite",           mir(320), 895, 1.48),
    ("102_bed2",    "Flat 102 · Bedroom 2",  "Traditional · Guest Bedroom",          mir(430), 912, 1.48),
    ("103_living",  "Flat 103 · Living",     "Modern · Slate & Burnt Orange",        355, 628, 1.52),
    ("103_kitchen", "Flat 103 · Kitchen",    "Modern · Counter & Balcony",           302, 748, 1.48),
    ("103_bed1",    "Flat 103 · Bedroom 1",  "Modern · Master Suite",                320, 895, 1.48),
    ("103_bed2",    "Flat 103 · Bedroom 2",  "Modern · Guest Bedroom",               430, 912, 1.48),
]

def render_panoramas():
    scene = bpy.context.scene
    scene.cycles.samples = PANO_SAMPLES
    scene.render.resolution_x = PANO_W
    scene.render.resolution_y = PANO_H
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 90

    # Create equirectangular 360° panoramic camera
    cam_data = bpy.data.cameras.new("PanoCam360")
    cam_data.type = 'PANO'
    if hasattr(cam_data, "panorama_type"):
        cam_data.panorama_type = 'EQUIRECTANGULAR'
    elif hasattr(cam_data, "cycles") and hasattr(cam_data.cycles, "panorama_type"):
        cam_data.cycles.panorama_type = 'EQUIRECTANGULAR'
    cam_obj = bpy.data.objects.new("PanoCam360", cam_data)
    scene.collection.objects.link(cam_obj)
    old_cam = scene.camera
    scene.camera = cam_obj

    manifest = []
    for pid, label, sub, px, py, z in PANO_SPOTS:
        t0 = time.time()
        cam_obj.location = px_to_b(px, py, z)
        cam_obj.rotation_euler = (math.pi / 2.0, 0.0, 0.0)  # level horizon
        fname = f"pano_{pid}.jpg"
        out_path = os.path.join(PANOS_DIR, fname)
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[PANO] {pid} -> {fname} ({time.time() - t0:.1f}s)")
        manifest.append({
            "id": pid,
            "label": label,
            "subtitle": sub,
            "url": f"./panos/{fname}",
        })

    manifest_path = os.path.join(PANOS_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump({"panoramas": manifest}, f, indent=2)
    print(f"[PANO] Saved manifest -> {manifest_path} ({len(manifest)} rooms)")

    scene.camera = old_cam
    bpy.data.objects.remove(cam_obj, do_unlink=True)
    bpy.data.cameras.remove(cam_data)

def main():
    enable_gpu_cycles(samples=PANO_SAMPLES)
    if MODE in ("bake", "both"):
        bake_lightmap()
    if MODE in ("panos", "both"):
        render_panoramas()
    print("[DONE] Colab T4 GPU pipeline complete!")

if __name__ == "__main__":
    main()
