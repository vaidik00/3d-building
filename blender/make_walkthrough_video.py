"""
Assembles the HD Cycles renders of the 1st Floor (Sr. No. 104/32, Malyan)
into a smooth, cinema-grade 1280x720 30fps MP4 walkthrough film using ffmpeg.
"""

import os
import subprocess
import sys

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
MP4_OUT = os.path.join(OUT_DIR, "first_floor_walkthrough.mp4")

# (filename, duration_s, title, subtitle, zoom_mode)
SCENES = [
    ("still_overview_cutaway.png", 4.6, "SR. NO. 104/32, MALYAN",        "First Floor  |  Complete Architectural Walkthrough", "zoom_in"),
    ("still_lobby.png",            4.4, "ARRIVAL LOBBY",                 "Lift Core  |  Marble Inlay & Oak Slats",            "zoom_in"),
    ("still_101_living.png",       4.4, "FLAT 101  |  SCANDINAVIAN",     "Living Room  |  Pale Oak & Sage Linen",             "pan_left"),
    ("still_101_bed.png",          4.0, "FLAT 101  |  SCANDINAVIAN",     "Master Bedroom  |  Corner Windows & Cove Light",    "zoom_in"),
    ("still_104_living.png",       4.6, "FLAT 104  |  LUXURY",           "Living Room  |  Calacatta Marble, Teal & Brass",    "pan_right"),
    ("still_104_kitchen.png",      4.2, "FLAT 104  |  LUXURY",           "Kitchen & Dining  |  Walnut & Marble Counter",      "zoom_in"),
    ("still_104_bed.png",          4.2, "FLAT 104  |  LUXURY",           "Master Bedroom  |  Brass Trim & Sunlight",          "pan_left"),
    ("still_102_living.png",       4.4, "FLAT 102  |  TRADITIONAL",      "Living Room  |  Teak, Terracotta & Gold",           "pan_right"),
    ("still_102_bed.png",          4.0, "FLAT 102  |  TRADITIONAL",      "Bedroom  |  Warm Timber & Brass Accents",           "zoom_in"),
    ("still_103_living.png",       4.4, "FLAT 103  |  MODERN",           "Living Room  |  Slate, Charcoal & Burnt Orange",    "pan_left"),
    ("still_103_bed.png",          4.2, "FLAT 103  |  MODERN",           "Bedroom  |  Clean Lines & Warm Cove Lighting",      "zoom_in"),
]

FPS = 30
XFADE = 0.85
W, H = 1280, 720

def find_font():
    candidates = [
        r"C:\Windows\Fonts\segoeuil.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\calibri.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ]
    for c in candidates:
        if os.path.exists(c):
            return c.replace("\\", "/").replace(":", "\\:")
    return None

def escape_text(t):
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")

def build_clip(img_path, dur, title, subtitle, mode, clip_out, font_path):
    frames = int(round(dur * FPS))
    # Subtle, ultra-smooth zoom/pan (upscale 2x first so subpixel interpolation is butter-smooth)
    if mode == "zoom_in":
        z_expr = f"1.0+0.075*(on/{frames})"
        x_expr = "iw/2-(iw/zoom/2)"
        y_expr = "ih/2-(ih/zoom/2)"
    elif mode == "pan_left":
        z_expr = "1.07"
        x_expr = f"(iw-iw/zoom)*(1-on/{frames})"
        y_expr = "ih/2-(ih/zoom/2)"
    else:  # pan_right
        z_expr = "1.07"
        x_expr = f"(iw-iw/zoom)*(on/{frames})"
        y_expr = "ih/2-(ih/zoom/2)"

    filters = [
        f"scale={W*2}:{H*2}:flags=lanczos",
        f"zoompan=z='{z_expr}':x='{x_expr}':y='{y_expr}':d={frames}:s={W}x{H}:fps={FPS}",
        "eq=contrast=1.04:saturation=1.05:brightness=0.01",
    ]

    # Subtle lower-third title card fading in at 0.35s and out before crossfade
    fade_in = 0.35
    fade_out = dur - 0.85
    alpha_expr = (
        f"if(lt(t,{fade_in}),0,"
        f"if(lt(t,{fade_in+0.5}),(t-{fade_in})/0.5,"
        f"if(lt(t,{fade_out}),1,"
        f"if(lt(t,{fade_out+0.45}),1-(t-{fade_out})/0.45,0))))"
    )
    if font_path:
        # Slim champagne-gold accent bar + crisp minimalist typography
        filters.append(
            f"drawbox=x=44:y={H-102}:w=470:h=62:color=0x0E1418@0.54:t=fill:enable='between(t,{fade_in},{fade_out+0.45})'"
        )
        filters.append(
            f"drawbox=x=44:y={H-102}:w=3:h=62:color=0xD4AF5A@0.95:t=fill:enable='between(t,{fade_in},{fade_out+0.45})'"
        )
        filters.append(
            f"drawtext=fontfile='{font_path}':text='{escape_text(title)}':"
            f"x=60:y={H-93}:fontsize=22:fontcolor=white:alpha='{alpha_expr}'"
        )
        filters.append(
            f"drawtext=fontfile='{font_path}':text='{escape_text(subtitle)}':"
            f"x=60:y={H-65}:fontsize=14:fontcolor=0xE6D3A3:alpha='{alpha_expr}'"
        )

    filters.append("format=yuv420p")

    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-i", img_path,
        "-vf", ",".join(filters),
        "-t", f"{dur:.3f}",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17",
        "-r", str(FPS), "-pix_fmt", "yuv420p",
        clip_out
    ]
    subprocess.run(cmd, check=True)

def main():
    font_path = find_font()
    temp_dir = os.path.join(OUT_DIR, "_clips")
    os.makedirs(temp_dir, exist_ok=True)
    clips = []
    durs = []
    for i, (fname, dur, title, sub, mode) in enumerate(SCENES):
        img = os.path.join(OUT_DIR, fname)
        if not os.path.exists(img):
            print(f"[SKIP] missing {img}")
            continue
        clip = os.path.join(temp_dir, f"clip_{i:02d}.mp4")
        print(f"[CLIP] {i+1}/{len(SCENES)} {fname} ({dur}s, {mode})")
        build_clip(img, dur, title, sub, mode, clip, font_path)
        clips.append(clip)
        durs.append(dur)

    if not clips:
        print("No clips generated!")
        sys.exit(1)

    # Chain smooth cross-dissolves across all clips
    inputs = []
    for c in clips:
        inputs += ["-i", c]

    fc_parts = []
    last = "[0:v]"
    offset = 0.0
    for i in range(1, len(clips)):
        offset += durs[i - 1] - XFADE
        out_label = f"[v{i}]" if i < len(clips) - 1 else "[vout]"
        fc_parts.append(
            f"{last}[{i}:v]xfade=transition=fade:duration={XFADE:.3f}:offset={offset:.3f}{out_label}"
        )
        last = out_label

    # Gentle fade-in from black & fade-out to black
    total_dur = offset + durs[-1]
    if len(clips) == 1:
        fc_parts.append(f"[0:v]fade=t=in:st=0:d=0.6,fade=t=out:st={total_dur-0.8:.3f}:d=0.8[vfinal]")
    else:
        fc_parts.append(f"[vout]fade=t=in:st=0:d=0.6,fade=t=out:st={total_dur-0.9:.3f}:d=0.9[vfinal]")

    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        *inputs,
        "-filter_complex", ";".join(fc_parts),
        "-map", "[vfinal]",
        "-c:v", "libx264", "-preset", "slow", "-crf", "17",
        "-movflags", "+faststart", "-pix_fmt", "yuv420p",
        MP4_OUT
    ]
    print(f"[MUX] Combining {len(clips)} clips ({total_dur:.1f}s) -> {MP4_OUT}")
    subprocess.run(cmd, check=True)
    size_mb = os.path.getsize(MP4_OUT) / (1024 * 1024)
    print(f"[DONE] {MP4_OUT} ({size_mb:.1f} MB, {total_dur:.1f}s)")

if __name__ == "__main__":
    main()
