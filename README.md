# Gopipura — Luxury 1st-Floor 3D Walkthrough

Interactive, deploy-ready 3D architectural walkthrough of the complete 1st floor (**Sr. No. 104/32, Village Malyan, Tal. Dahanu, Dist. Palghar**), powered by Blender 5.3 PBR assets exported to GLB and rendered in real time with React Three Fiber & Three.js.

## Features
- **Full 1st-Floor Enclosure & Interiors:**
  - Arrival Lobby with Calacatta marble border inlay, vertical oak slats, brushed stainless-steel elevator doors (`1`), brass flat plaques (`101–104`), and U-shaped marble staircase.
  - **4 Styled 2-BHK Flats:**
    - **Flat 101 (NE):** Scandinavian — Pale Oak & Sage Linen
    - **Flat 102 (SE):** Traditional — Teak, Terracotta, Gold & Pooja Mandir
    - **Flat 103 (SW):** Modern — Honed Slate, Charcoal Slats & Burnt Orange
    - **Flat 104 (NW):** Luxury — Calacatta Marble, Emerald-Teal Velvet & Brass Ring Chandelier
  - Complete ceilings with recessed tray coves, warm LEDs, double-glazed windows, pleated sheer + drape curtains, glass balcony railings, and lush tropical surroundings (palms, broad-leaf trees, hedges, compound wall, and stilt columns).
- **Verified Auto-Start Full Tour (`2:09`):** 115 collision-free doorway-aligned stops covering every lobby, hall, kitchen, dining area, bedroom (`Bed 1`, `Bed 2`), and washroom (`Bath 1`, `Bath 2`) across all 4 flats.
- **Interactive Modes:**
  - Flat & room quick-jump selector (`Floor Plan`, `Lobby`, `101–104` → `Hall`, `Kitchen`, `Bed 1`, `Bed 2`, `Bath 1`, `Bath 2`).
  - **Floor Plan / Cutaway** toggle with clickable flat badges.
  - **Golden Hour / Bright Day / Warm Evening** lighting moods.
  - **Orbit View** & **Free Walk** (`WASD` / Arrows + drag look + `Shift` sprint).

## Development & Build
```bash
npm install
npm run dev      # local development server
npm run build    # type-check and build deployable dist/
npm run preview  # preview production build
```

## Deployment
Upload the generated `dist/` folder to **Vercel**, **Netlify**, **Cloudflare Pages**, or any static web host (`base: './'` is pre-configured in `vite.config.ts`).

## Blender Source Files
- `blender/build_first_floor.py` — Generates `first_floor_premium.blend` and Cycles HD stills.
- `blender/export_first_floor_glb.py` — Bakes procedural PBR textures to PNG and exports `public/models/first_floor_premium.glb`.
- `blender/build_full_tour.py` — Builds and collision-checks the 115-stop tour and 26 room viewpoints into `public/models/first_floor_meta.json`.
