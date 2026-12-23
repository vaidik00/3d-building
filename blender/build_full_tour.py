"""
Builds and mathematically verifies a 100% collision-free, smooth, complete
Auto-Tour walkthrough covering EVERY room of ALL 4 flats on the 1st Floor:
  - Arrival Lobby & Staircase/Lift
  - Flat 101 (Scandinavian, NE): Hall -> Kitchen -> Bath 2 -> Bed 2 -> Bath 1 -> Bed 1
  - Flat 104 (Luxury, NW):       Hall -> Kitchen -> Bath 2 -> Bed 2 -> Bath 1 -> Bed 1
  - Flat 102 (Traditional, SE):  Hall -> Kitchen -> Bath 1 -> Bed 1 -> Bed 2 -> Bath 2
  - Flat 103 (Modern, SW):       Hall -> Kitchen -> Bath 1 -> Bed 1 -> Bed 2 -> Bath 2

Uses the exact wall & opening geometry from build_first_floor.py so every
single sample point along the path is checked for wall clearance!
"""

import json
import math
import os

META_PATH = r"D:\3d-building\public\models\first_floor_meta.json"

S = 43.2
CX, CY = 527.0, 565.0

def px_to_t(px, py, z=1.48):
    bx = (px - CX) / S
    by = (CY - py) / S
    return [round(bx, 3), round(z, 3), round(-by, 3)]

def mir(x):
    return 1054.0 - x

# Exact walls & openings from build_first_floor.py (west half)
EXT_T, INT_T = 0.18, 0.13
WALLS_WEST = [
    (133, 155, 463, 155, EXT_T, True),
    (133, 155, 133, 425, EXT_T, True),
    (304, 155, 304, 295, INT_T, True),
    (304, 358, 304, 425, INT_T, True),
    (463, 112, 463, 295, EXT_T, True),
    (133, 295, 463, 295, INT_T, True),
    (360, 295, 360, 358, INT_T, True),
    (304, 358, 463, 358, INT_T, True),
    (410, 358, 410, 425, INT_T, True),
    (133, 425, 253, 425, INT_T, True),
    (304, 425, 463, 425, INT_T, True),
    (463, 295, 463, 655, INT_T, True),
    (225, 425, 225, 698, EXT_T, True),
    (180, 563, 463, 563, INT_T, True),
    (180, 698, 370, 698, INT_T, True),
    (410, 698, 432, 698, INT_T, True),
    (225, 698, 225, 813, EXT_T, True),
    (364, 698, 364, 813, INT_T, True),
    (180, 813, 364, 813, INT_T, True),
    (416, 698, 416, 800, INT_T, True),
    (416, 800, 527, 800, INT_T, True),
    (490, 655, 490, 800, INT_T, True),
    (435, 800, 435, 865, INT_T, True),
    (364, 865, 527, 865, INT_T, True),
    (217, 813, 217, 1005, EXT_T, True),
    (364, 813, 364, 1005, INT_T, True),
    (217, 1005, 527, 1005, EXT_T, True),
    (527, 800, 527, 1005, INT_T, False),
    (463, 275, 527, 275, EXT_T, True),
    (463, 655, 492, 655, INT_T, True),
    (433, 698, 490, 698, INT_T, True),
    (492, 660, 527, 660, INT_T, True),
    (492, 660, 492, 732, INT_T, True),
    (492, 732, 527, 732, INT_T, True),
]
OPEN_W = {'W1': 2.40, 'W2': 2.40, 'W4': 2.10, 'W5': 0.60, 'W6': 1.50, 'D1': 0.90, 'D2': 0.75, 'O': 1.00, 'L': 1.00}
OPENINGS_WEST = [
    ('D1', 280, 295), ('D1', 323, 295), ('D2', 385, 295), ('D2', 304, 400),
    ('D1', 463, 540), ('D1', 463, 585), ('D1', 343, 813), ('D1', 388, 865),
    ('D2', 416, 775), ('D2', 455, 865), ('O', 364, 757),
]

def build_solid_segments():
    """Builds solid wall AABBs (in drawing px) after cutting out doors/openings."""
    all_ops = []
    for k, x, y in OPENINGS_WEST:
        all_ops.append((k, x, y))
        all_ops.append((k, mir(x), y))
    segs = []
    for x1, y1, x2, y2, thick, do_mirror in WALLS_WEST:
        for m in ([False, True] if do_mirror else [False]):
            ax = mir(x2) if m and x1 != x2 else (mir(x1) if m else x1)
            bx = mir(x1) if m and x1 != x2 else (mir(x2) if m else x2)
            ay, by = min(y1, y2), max(y1, y2)
            ax, bx = min(ax, bx), max(ax, bx)
            horiz = abs(ay - by) < 0.5
            s_px, e_px = (ax, bx) if horiz else (ay, by)
            f_px = ay if horiz else ax
            cuts = []
            for k, ox, oy in all_ops:
                of = oy if horiz else ox
                oc = ox if horiz else oy
                ow = OPEN_W[k] * S
                if abs(of - f_px) < 7.5 and oc + ow/2 > s_px + 1 and oc - ow/2 < e_px - 1:
                    cuts.append((oc - ow/2, oc + ow/2))
            cuts.sort()
            at = s_px
            ht = (thick * S) / 2.0
            for c0, c1 in cuts:
                p0, p1 = max(at, c0), min(e_px, c1)
                if p0 > at + 0.5:
                    segs.append((at, f_px - ht, p0, f_px + ht) if horiz else (f_px - ht, at, f_px + ht, p0))
                at = max(at, p1)
            if e_px > at + 0.5:
                segs.append((at, f_px - ht, e_px, f_px + ht) if horiz else (f_px - ht, at, f_px + ht, e_px))
    return segs

def hits_wall(px, py, segs, pad=4.0):
    for x0, y0, x1, y1 in segs:
        if x0 - pad <= px <= x1 + pad and y0 - pad <= py <= y1 + pad:
            return (x0, y0, x1, y1)
    return None

# Helper to build symmetric North-flat tour (104 West -> mirrored for 101 East!)
def north_flat_tour(flat_no, style, east=False):
    mx = (lambda x: mir(x)) if east else (lambda x: x)
    def wp(px, py, z, tx, ty, tz, room, sub, dur=1.0):
        return {
            "px": [round(mx(px), 1), round(py, 1), round(z, 2)],
            "pos": px_to_t(mx(px), py, z),
            "target": px_to_t(mx(tx), ty, tz),
            "room": room,
            "flat": f"Flat {flat_no} · {style}",
            "dur": dur,
        }
    f = flat_no
    return [
        # Enter main door from lobby
        wp(498, 540, 1.50,  420, 520, 1.30,  f"Flat {f} · Entrance",      "Main Doorway", 0.9),
        wp(435, 538, 1.50,  310, 488, 1.22,  f"Flat {f} · Living Room",   "Sofa, TV Wall & Balcony", 1.2),
        # Sweep inside living room (avoid sofa y=432..470 & table y=488..518!)
        wp(405, 528, 1.50,  265, 488, 1.18,  f"Flat {f} · Living Room",   "Balcony Slider & Drapes", 1.5),
        wp(315, 528, 1.50,  365, 550, 1.18,  f"Flat {f} · Living Room",   "TV Console & Feature Wall", 1.4),
        wp(278, 495, 1.48,  365, 468, 1.20,  f"Flat {f} · Living Room",   "Seating Area Overview", 1.2),
        # Glide north through Kitchen opening (x=253..304, y=425)
        wp(278, 438, 1.48,  205, 365, 1.15,  f"Flat {f} · Kitchen",       "Cabinets, Dining & Balcony", 1.0),
        wp(278, 392, 1.46,  188, 398, 1.08,  f"Flat {f} · Kitchen",       "Countertop, Hob & Sink", 1.4),
        wp(278, 368, 1.46,  205, 326, 1.15,  f"Flat {f} · Dining",        "Dining Table & Fridge", 1.2),
        # Peek cleanly through D2 (304, 400) into Common Bath 2
        wp(286, 400, 1.46,  365, 385, 1.18,  f"Flat {f} · Common Bath",   "Doorway to Washroom", 0.8),
        wp(336, 404, 1.44,  388, 376, 1.06,  f"Flat {f} · Common Bath",   "WC, Vanity & Backlit Mirror", 1.6),
        wp(286, 400, 1.46,  280, 320, 1.20,  f"Flat {f} · Passage",       "To Bedrooms", 0.8),
        # North into Bed 1 via D1 (280, 295)
        wp(278, 330, 1.48,  278, 250, 1.25,  f"Flat {f} · Bedroom 1",     "Master Suite Entrance", 0.9),
        wp(278, 265, 1.46,  190, 215, 1.12,  f"Flat {f} · Bedroom 1",     "Bed, Wardrobe & Corner Windows", 1.6),
        wp(268, 222, 1.46,  182, 205, 1.10,  f"Flat {f} · Bedroom 1",     "Twin Windows & Lamps", 1.4),
        # Back out to Vestibule via D1 (280, 295) -> gap (304, 326) -> Bed 2 via D1 (323, 295)
        wp(278, 295, 1.48,  325, 326, 1.25,  f"Flat {f} · Passage",       "Walking to Bedroom 2", 0.9),
        wp(324, 326, 1.48,  330, 250, 1.22,  f"Flat {f} · Bedroom 2",     "Guest Bedroom Entrance", 0.9),
        wp(344, 245, 1.46,  416, 212, 1.12,  f"Flat {f} · Bedroom 2",     "Bed, Wardrobe & Balcony", 1.6),
        wp(345, 240, 1.46,  418, 222, 1.10,  f"Flat {f} · Bedroom 2",     "Bedroom 2 Overview", 1.3),
        # Enter Attached Bath 1 via D2 (385, 295)
        wp(385, 262, 1.46,  388, 326, 1.12,  f"Flat {f} · Attached Bath", "Bedroom 2 En-Suite", 0.9),
        wp(388, 322, 1.44,  446, 318, 1.05,  f"Flat {f} · Attached Bath", "WC & Shower Zone", 1.5),
        wp(388, 318, 1.44,  372, 348, 1.12,  f"Flat {f} · Attached Bath", "Vanity & Backlit Mirror", 1.2),
        # Return smoothly out to Lobby (stay clear inside Bed 2 before exiting D1 at 323,295!)
        wp(385, 262, 1.48,  325, 262, 1.22,  f"Flat {f} · Returning",     "Exiting Bedroom 2", 0.7),
        wp(324, 262, 1.48,  324, 326, 1.22,  f"Flat {f} · Returning",     "Doorway to Vestibule", 0.6),
        wp(324, 326, 1.48,  278, 326, 1.22,  f"Flat {f} · Returning",     "Through Vestibule", 0.7),
        wp(278, 326, 1.48,  278, 440, 1.22,  f"Flat {f} · Returning",     "Passing Kitchen", 0.9),
        wp(278, 440, 1.48,  390, 525, 1.25,  f"Flat {f} · Returning",     "Across Living Room", 0.9),
        wp(415, 534, 1.50,  500, 540, 1.35,  f"Flat {f} · Exit",          "Back to Central Lobby", 0.8),
    ]

# Helper to build symmetric South-flat tour (103 West -> mirrored for 102 East!)
def south_flat_tour(flat_no, style, east=False):
    mx = (lambda x: mir(x)) if east else (lambda x: x)
    def wp(px, py, z, tx, ty, tz, room, sub, dur=1.0):
        return {
            "px": [round(mx(px), 1), round(py, 1), round(z, 2)],
            "pos": px_to_t(mx(px), py, z),
            "target": px_to_t(mx(tx), ty, tz),
            "room": room,
            "flat": f"Flat {flat_no} · {style}",
            "dur": dur,
        }
    f = flat_no
    extra_label = "Pooja Mandir & Brass Diya" if flat_no == 102 else "Lounge Chair & Accent Wall"
    extra_target = (418, 605, 1.22) if flat_no == 102 else (408, 614, 1.15)
    return [
        # Enter main door (463, 585)
        wp(498, 585, 1.50,  415, 610, 1.30,  f"Flat {f} · Entrance",      "Main Doorway", 0.9),
        wp(428, 592, 1.50,  295, 658, 1.20,  f"Flat {f} · Living Room",   "Sofa, Art & Balcony", 1.4),
        wp(392, 608, 1.50,  245, 642, 1.18,  f"Flat {f} · Living Room",   "Balcony Slider & Greenery", 1.6),
        wp(320, 602, 1.50,  extra_target[0], extra_target[1], extra_target[2], f"Flat {f} · Living Room", extra_label, 1.5),
        wp(392, 635, 1.48,  320, 580, 1.20,  f"Flat {f} · Living Room",   "TV Console & Feature Wall", 1.3),
        # Through Hallway open gap (370..410, y=698)
        wp(390, 698, 1.48,  390, 765, 1.22,  f"Flat {f} · Inner Passage", "To Kitchen, Baths & Beds", 0.9),
        # West through O (364, 757) into Kitchen & Dining (clean wide view!)
        wp(390, 752, 1.46,  248, 750, 1.12,  f"Flat {f} · Kitchen",       "Entering Kitchen", 0.9),
        wp(352, 742, 1.46,  234, 754, 1.10,  f"Flat {f} · Kitchen",       "Counter, Dining, Fridge & Balcony", 1.9),
        wp(274, 742, 1.46,  326, 768, 1.10,  f"Flat {f} · Dining",        "Dining Area & Upper Cabinets", 1.4),
        # Clean route around west side of Dining Table (avoid fridge x=230..258 & dining x=296..340)
        wp(270, 792, 1.46,  342, 810, 1.18,  f"Flat {f} · Kitchen",       "Walking to Bedroom 1", 0.8),
        wp(342, 798, 1.46,  338, 868, 1.22,  f"Flat {f} · Bedroom 1",     "Bedroom 1 Entrance", 0.9),
        wp(340, 848, 1.46,  265, 922, 1.12,  f"Flat {f} · Bedroom 1",     "Bed, Wardrobe & Corner Windows", 1.8),
        wp(335, 912, 1.46,  262, 928, 1.10,  f"Flat {f} · Bedroom 1",     "Bedroom 1 Overview", 1.4),
        # Back out via D1 (343, 813) -> Kitchen -> Hallway (390, 775)
        wp(342, 796, 1.46,  272, 788, 1.20,  f"Flat {f} · Returning",     "Back Through Kitchen", 0.8),
        wp(270, 790, 1.46,  272, 742, 1.20,  f"Flat {f} · Returning",     "Passing Dining Area", 0.7),
        wp(274, 742, 1.46,  364, 755, 1.20,  f"Flat {f} · Returning",     "Toward Inner Passage", 0.8),
        wp(390, 756, 1.46,  450, 750, 1.18,  f"Flat {f} · Common Bath",   "Entering Common Bath", 0.9),
        # East through D2 (416, 775) into Common Bath 1 (step clear of door leaf!)
        wp(454, 776, 1.44,  462, 718, 1.04,  f"Flat {f} · Common Bath",   "WC, Vanity & Frosted Window", 1.8),
        wp(390, 776, 1.46,  390, 848, 1.20,  f"Flat {f} · Inner Passage", "To Bedroom 2", 0.8),
        # South into Bed 2 via D1 (388, 865) (step fully past door leaf!)
        wp(390, 858, 1.46,  422, 912, 1.20,  f"Flat {f} · Bedroom 2",     "Bedroom 2 Entrance", 0.9),
        wp(410, 910, 1.46,  480, 942, 1.12,  f"Flat {f} · Bedroom 2",     "Bed, Wardrobe & South Window", 1.9),
        # Enter Attached Bath 2 via D2 (455, 865) (step fully past door leaf so full room shows!)
        wp(455, 892, 1.46,  470, 838, 1.10,  f"Flat {f} · Attached Bath", "Bedroom 2 En-Suite", 0.9),
        wp(476, 844, 1.44,  482, 816, 1.04,  f"Flat {f} · Attached Bath", "WC, Vanity & Window", 1.8),
        # Return smoothly out to Lobby
        wp(455, 890, 1.46,  390, 890, 1.22,  f"Flat {f} · Returning",     "Exiting Bedroom 2", 0.8),
        wp(390, 865, 1.48,  390, 700, 1.22,  f"Flat {f} · Returning",     "Back Through Passage", 1.0),
        wp(390, 698, 1.48,  395, 600, 1.22,  f"Flat {f} · Returning",     "Across Living Room", 0.9),
        wp(418, 592, 1.50,  500, 585, 1.35,  f"Flat {f} · Exit",          "Back to Central Lobby", 0.8),
    ]

def main():
    segs = build_solid_segments()

    tour_raw = [
        {
            "px": [527, 468, 1.56],
            "pos": px_to_t(527, 468, 1.56),
            "target": px_to_t(527, 655, 1.40),
            "room": "Arrival Lobby",
            "flat": "Lift Core · Marble & Oak Slats",
            "dur": 2.2,
        },
        {
            "px": [527, 540, 1.52],
            "pos": px_to_t(527, 540, 1.52),
            "target": px_to_t(620, 540, 1.35),
            "room": "Heading to Flat 101",
            "flat": "Scandinavian Residence",
            "dur": 1.0,
        },
    ]
    tour_raw += north_flat_tour(101, "Scandinavian", east=True)
    tour_raw += [
        {
            "px": [527, 540, 1.52],
            "pos": px_to_t(527, 540, 1.52),
            "target": px_to_t(430, 540, 1.35),
            "room": "Crossing Lobby to Flat 104",
            "flat": "Luxury Residence",
            "dur": 1.1,
        }
    ]
    tour_raw += north_flat_tour(104, "Luxury", east=False)
    tour_raw += [
        {
            "px": [527, 548, 1.52],
            "pos": px_to_t(527, 548, 1.52),
            "target": px_to_t(527, 655, 1.40),
            "room": "Arrival Lobby",
            "flat": "Walking to South Wing",
            "dur": 0.9,
        },
        {
            "px": [527, 585, 1.52],
            "pos": px_to_t(527, 585, 1.52),
            "target": px_to_t(620, 585, 1.35),
            "room": "Heading to Flat 102",
            "flat": "Traditional Residence",
            "dur": 1.0,
        },
    ]
    tour_raw += south_flat_tour(102, "Traditional", east=True)
    tour_raw += [
        {
            "px": [527, 585, 1.52],
            "pos": px_to_t(527, 585, 1.52),
            "target": px_to_t(430, 585, 1.35),
            "room": "Crossing Lobby to Flat 103",
            "flat": "Modern Residence",
            "dur": 1.1,
        }
    ]
    tour_raw += south_flat_tour(103, "Modern", east=False)
    tour_raw += [
        {
            "px": [527, 560, 1.54],
            "pos": px_to_t(527, 560, 1.54),
            "target": px_to_t(527, 655, 1.40),
            "room": "Tour Complete · Arrival Lobby",
            "flat": "Gopipura · Sr. No. 104/32, Malyan",
            "dur": 1.8,
        }
    ]

    # Verify EVERY waypoint AND linear segment between consecutive waypoints for zero wall collisions!
    collisions = []
    for i in range(len(tour_raw)):
        px, py, _ = tour_raw[i]["px"]
        hit = hits_wall(px, py, segs, pad=3.5)
        if hit:
            collisions.append((f"WP[{i}] {tour_raw[i]['flat']} / {tour_raw[i]['room']}", (px, py), hit))
        if i > 0:
            ax, ay, _ = tour_raw[i - 1]["px"]
            for s in range(1, 20):
                t = s / 20.0
                sx = ax + (px - ax) * t
                sy = ay + (py - ay) * t
                hit = hits_wall(sx, sy, segs, pad=2.0)
                if hit:
                    collisions.append((f"SEG[{i-1}->{i}] {tour_raw[i-1]['room']} -> {tour_raw[i]['room']} (t={t:.2f})", (round(sx, 1), round(sy, 1)), hit))
                    break

    if collisions:
        print(f"[COLLISIONS FOUND: {len(collisions)}]")
        for desc, pt, wall in collisions:
            print(f"  {desc} at {pt} hits wall {tuple(round(v,1) for v in wall)}")
    else:
        print(f"[PASS] ZERO WALL COLLISIONS across all {len(tour_raw)} waypoints & {len(tour_raw)-1} segments!")

    # Compute normalized cumulative timestamps t in [0, 1]
    total_dur = sum(w["dur"] for w in tour_raw[:-1])
    acc = 0.0
    tour_out = []
    for i, w in enumerate(tour_raw):
        tour_out.append({
            "t": round(acc / total_dur, 5),
            "pos": w["pos"],
            "target": w["target"],
            "room": w["room"],
            "flat": w["flat"],
        })
        if i < len(tour_raw) - 1:
            acc += w["dur"]

    # Enriched quick viewpoints covering EVERY room type across ALL 4 flats
    def vp_n(flat_no, style, east=False):
        mx = (lambda x: mir(x)) if east else (lambda x: x)
        f = flat_no
        return [
            {"id": f"{f}_living",  "group": str(f), "label": f"{f} · Hall",    "subtitle": f"{style} — Living Room & Balcony",   "pos": px_to_t(mx(412), 530, 1.50), "target": px_to_t(mx(288), 458, 1.15), "cutaway": False, "fov": 62},
            {"id": f"{f}_kitchen", "group": str(f), "label": f"{f} · Kitchen", "subtitle": f"{style} — Counter, Dining & Fridge", "pos": px_to_t(mx(280), 418, 1.46), "target": px_to_t(mx(180), 355, 1.12), "cutaway": False, "fov": 62},
            {"id": f"{f}_bed1",    "group": str(f), "label": f"{f} · Bed 1",   "subtitle": f"{style} — Master Bedroom",           "pos": px_to_t(mx(272), 270, 1.46), "target": px_to_t(mx(180), 205, 1.10), "cutaway": False, "fov": 62},
            {"id": f"{f}_bed2",    "group": str(f), "label": f"{f} · Bed 2",   "subtitle": f"{style} — Guest Bedroom",            "pos": px_to_t(mx(346), 240, 1.46), "target": px_to_t(mx(418), 208, 1.10), "cutaway": False, "fov": 64},
            {"id": f"{f}_bath1",   "group": str(f), "label": f"{f} · Bath 1",  "subtitle": f"{style} — Bed 2 Attached Bath",      "pos": px_to_t(mx(374), 316, 1.44), "target": px_to_t(mx(446), 322, 1.04), "cutaway": False, "fov": 72},
            {"id": f"{f}_bath2",   "group": str(f), "label": f"{f} · Bath 2",  "subtitle": f"{style} — Common Washroom",          "pos": px_to_t(mx(322), 406, 1.44), "target": px_to_t(mx(388), 374, 1.04), "cutaway": False, "fov": 72},
        ]

    def vp_s(flat_no, style, east=False):
        mx = (lambda x: mir(x)) if east else (lambda x: x)
        f = flat_no
        return [
            {"id": f"{f}_living",  "group": str(f), "label": f"{f} · Hall",    "subtitle": f"{style} — Living Room & Balcony",   "pos": px_to_t(mx(404), 608, 1.50), "target": px_to_t(mx(286), 668, 1.15), "cutaway": False, "fov": 62},
            {"id": f"{f}_kitchen", "group": str(f), "label": f"{f} · Kitchen", "subtitle": f"{style} — Counter, Dining & Fridge", "pos": px_to_t(mx(352), 742, 1.46), "target": px_to_t(mx(234), 754, 1.10), "cutaway": False, "fov": 66},
            {"id": f"{f}_bed1",    "group": str(f), "label": f"{f} · Bed 1",   "subtitle": f"{style} — Master Bedroom",           "pos": px_to_t(mx(340), 845, 1.46), "target": px_to_t(mx(265), 922, 1.10), "cutaway": False, "fov": 64},
            {"id": f"{f}_bed2",    "group": str(f), "label": f"{f} · Bed 2",   "subtitle": f"{style} — Bedroom 2",                "pos": px_to_t(mx(410), 910, 1.46), "target": px_to_t(mx(480), 942, 1.10), "cutaway": False, "fov": 68},
            {"id": f"{f}_bath1",   "group": str(f), "label": f"{f} · Bath 1",  "subtitle": f"{style} — Common Washroom",          "pos": px_to_t(mx(454), 776, 1.44), "target": px_to_t(mx(462), 718, 1.04), "cutaway": False, "fov": 74},
            {"id": f"{f}_bath2",   "group": str(f), "label": f"{f} · Bath 2",  "subtitle": f"{style} — Bed 2 Attached Bath",      "pos": px_to_t(mx(476), 844, 1.44), "target": px_to_t(mx(482), 816, 1.04), "cutaway": False, "fov": 74},
        ]

    viewpoints = [
        {"id": "cutaway", "group": "core", "label": "Floor Plan", "subtitle": "Gopipura · Complete 1st Floor Plan", "pos": [0.0, 38.5, 13.5], "target": [0.0, 0.0, 1.3], "cutaway": True, "fov": 38},
        {"id": "lobby",   "group": "core", "label": "Lobby",      "subtitle": "Lift Core, Marble & Oak Slats",      "pos": px_to_t(527, 468, 1.56), "target": px_to_t(527, 655, 1.40), "cutaway": False, "fov": 62},
    ] + vp_n(101, "Scandinavian", east=True) \
      + vp_n(104, "Luxury", east=False) \
      + vp_s(102, "Traditional", east=True) \
      + vp_s(103, "Modern", east=False)

    with open(META_PATH, "r", encoding="utf-8") as f:
        meta = json.load(f)

    meta["tour"] = tour_out
    meta["tourDurationSec"] = round(total_dur, 1)
    meta["viewpoints"] = viewpoints

    with open(META_PATH, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    print(f"[SAVED] {META_PATH}: {len(tour_out)} tour stops ({total_dur:.1f}s full tour), {len(viewpoints)} room viewpoints!")

if __name__ == "__main__":
    main()
