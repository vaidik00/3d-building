# Project Context — Gopipura 3D Residential Building Walkthrough

> Complete handoff brief for any LLM continuing work on this repository.

## 1. Overview
- **Goal:** Interactive, photorealistic, mobile-friendly 3D web walkthrough of a **3-storey residential building** (stilt parking + `1F` / `2F` / `3F` typical floors + terrace roof) with **4 mirrored flats per floor**:
  - **101 / 201 / 301 (NE):** Scandinavian — pale oak, sage linen
  - **102 / 202 / 302 (SE):** Traditional — teak, terracotta, gold, pooja mandir
  - **103 / 203 / 303 (SW):** Modern — slate, charcoal, burnt orange
  - **104 / 204 / 304 (NW):** Luxury — Calacatta marble, teal velvet, brass
- **Tech Stack:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Three.js, React Three Fiber (`@react-three/fiber`), `@react-three/drei`, Blender 5.3 (Python procedural modeling + Cycles + glTF 2.0 export).
- **Repo:** `https://github.com/vaidik00/3d-building.git` (`main` branch).

## 2. Key Files & Directory Map
- `src/App.tsx` — Entry point; renders `PremiumWalkthrough`.
- `src/components/PremiumWalkthrough.tsx` — Main unified 3D app:
  - Full **Building view** (`1F`, `2F`, `3F` cloned from the single `first_floor_premium.glb` at `y = 0, 3.0, 6.0` + `TerraceRoof`), **Floor Plan cutaway** with clickable badges, **Room views**, **Auto-Tour** (~3:15 gimbal spline), **Free Walk** (`WASD` + mobile `VirtualJoystick`), **Lighting moods** (`Golden Hour`, `Bright Day`, `Warm Evening`), **360° Panorama** button, **Fullscreen + Landscape Rotate**, **`?` Customer Guide modal**, and **animated SVG blueprint preloader**.
- `src/components/BuildingExtras.tsx` — `TerraceRoof` (parapet, stair mumty, lift room, OHT) and drag-safe `FloorHitVolume` (`onDoubleClick` so orbiting never accidentally opens a floor).
- `src/components/Surroundings.tsx` — Site-accurate Dahanu surroundings: coastal ground, compound wall, stilt columns, Nidhi Shelters apartment block (North), Western Railway multi-track corridor with 2 animated trains (West), parked cars, neighboring houses, and `BroadTree` / `PalmTree` driven by **one batched wind-sway `useFrame` loop**.
- `src/components/PanoramaViewer.tsx` — Interactive 360° equirectangular photo viewer reading `public/panos/manifest.json`.
- `src/index.css` — Tailwind v4 base styles, `.scrollbar-none`, `.tour-slider`, blueprint preloader CSS animations.
- `blender/build_first_floor.py` — Master procedural Blender 5.3 generator for the typical floor (`WALLS_WEST`, `OPENINGS_WEST`, `DOOR_SWING_WEST`, sculpted plush sofas/beds/pillows, tapered botanical indoor plants, kitchen/bath props, plaques).
- `blender/export_first_floor_glb.py` — Bakes procedural PBR textures + shared `256×256` normal maps (`T_N_Fabric`, `T_N_Rug`, `T_N_Tile`, `T_N_Plank`, `T_N_WoodH`, `T_N_WoodV`) + crisp `512×512` geometric gallery artwork, bakes parented door matrices, applies modifiers in one batched `convert(target='MESH')`, and exports `public/models/first_floor_premium.glb`.
- `blender/build_full_tour.py` — Rebuilds and collision-checks all **115 tour stops** and **26 room viewpoints** in `public/models/first_floor_meta.json`.
- `blender/bake_and_render_panos.py` & `blender/colab_bake_and_panos.ipynb` — Colab/Cycles lightmap baking & 360° panorama rendering pipeline.
- `public/models/first_floor_premium.glb` — Active web model (`11.81 MB`, `2,170` meshes). **Do NOT overwrite with the older 1.37 MB merged GLB** that loses door nodes and pivots.
- `public/models/first_floor_meta.json` — Lights, 26 room viewpoints, and 115 collision-free tour stops.
- `public/models/typical_floor_lightmap.png` & `typical_floor_ao.png` — Baked lightmap/AO textures (2048×2048 & 1024×1024).
- `public/panos/` — 17 **4K (`4096×2048`)** equirectangular Cycles renders + `manifest.json`.
- `CUSTOMER_GUIDE.md` — End-user guide for exploring on mobile.

## 3. Coordinate System & Mirror Symmetry Rules
- **Drawing pixels → Blender Z-up:**
  - `S = 43.2 px/m`, centerline `CX = 527.0`, `CY = 565.0`
  - `x = (px - CX) / S`, `y = (CY - py) / S` (`+Y` is North / smaller `py`)
  - Mirror across X: `mirror_px(x) = 1054.0 - x`
- **Blender Z-up → Three.js Y-up:** `(bx, by, bz) → (bx, bz, -by)`.
- **Floor spacing:** `1F` at `y = 0.0`, `2F` at `y = 3.0`, `3F` at `y = 6.0`, terrace at `y = 9.0`.
- **Door mirroring (`DOOR_SWING_WEST` in `build_first_floor.py`):**
  - Horizontal doors swap West/East hinge jambs when mirrored across X; North/South swing stays the same.
  - Vertical doors keep North/South hinge jambs when mirrored across X; East/West swing flips sign.
  - **AutoCAD-verified `BED RM 01` door on `102/103`, `202/203`, `302/303`:** Located on the **vertical `1.05m` inner passage wall** at `('D1', 364, 835)` (mirrored at `x = 690`), NOT on the horizontal Kitchen wall `y = 813` (which is solid).
  - **Main entrance doors:** Hinged on the party-wall (`y = 563`) side so they swing flat inside each living room.
  - **Lobby plaques (`101–104`):** `FONT` rotated `(pi/2, 0, rz)` faces `-X` at `rz = -pi/2` (East wall: `101`, `102`) and `+X` at `rz = +pi/2` (West wall: `104`, `103`).

## 4. Performance & Mobile UX Design
- **Zero per-frame React re-renders:** Auto-Tour updates the scrubber and timestamp via direct DOM refs; `VirtualJoystick` updates knob position via `translate3d`.
- **Smart light culling:** `0` interior `pointLight`s in exterior `Building` view, `4` quadrant bounce lights in `Floor Plan` cutaway, and max `6` active-flat lights on mobile room views.
- **Adaptive mobile quality:** `dpr: [1, 1.35]`, `shadow-mapSize: 1024`, `Environment: 128`, `anisotropy: 2`, `stencil: false`, `clearcoat` skipped on small mobile wood/tile surfaces.
- **Batched animations & memoization:** Single wind-sway `useFrame` loop for all trees; `React.memo` on `Surroundings`, `TerraceRoof`, `FloorHitVolume`, `LuxuryFirstFloorModel`, `LightingRig`, and `VirtualJoystick`.
- **Baked-once contact shadows:** `<ContactShadows frames={1} />` grounds furniture with zero per-frame FPS cost.
- **Safe-area insets:** `env(safe-area-inset-*)` applied on header, bottom dock, and fullscreen exit button.

## 5. Commands
```powershell
# Frontend dev / type-check / build
npm run dev
npx tsc --noEmit
npm run build
npm run preview -- --port 4173

# Blender pipeline (Windows PowerShell 5.1)
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python "D:\3d-building\blender\build_first_floor.py"
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python "D:\3d-building\blender\export_first_floor_glb.py"
python D:\3d-building\blender\build_full_tour.py
```

## 6. Rules & Gotchas for Future LLMs
- **Do NOT `git push` without explicit user consent.**
- **Shell is Windows PowerShell 5.1** (use `;`, not `&&` / `||`).
- **Keep `onDoubleClick` drag-safe floor selection** in `BuildingExtras.tsx`.
- **Do NOT re-add `Gopipura` / `Sr. No. 104/32` title overlays** in the live UI.
- **Keep `export_first_floor_glb.py`'s batched `convert(target='MESH')`** and parented-mesh world-matrix baking so exports finish in ~45s and preserve all 20 doors.
- **Never commit large raw zips** (e.g., `public/baked_assets 4k.zip`).
