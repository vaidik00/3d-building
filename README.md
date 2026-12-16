# Rudani Residency — Photorealistic 3D Architectural Explorer

Interactive browser-based 3D architectural visualization and virtual property walkthrough built from architectural drawing **Dwg. No. 01** (*Proposed Residential Building on SRV No. 104/32, Village Malyan, Tal. Dahanu, Dist. Palghar*, Architect: Roshan Shetty).

## Architectural Fidelity & Verified Dimensions

- **Overall Footprint**: `18.51 m × 19.91 m` (with `2.10 m × 13.40 m` West & East side setbacks, `2.75 m × 2.83 m` North staircase recess, and `1.65 m × 1.47 m` South lift recess).
- **Vertical Levels**:
  - **Ground Floor (`0.00 m`)**: Stilt Parking + Structural RCC Columns + Entrance Staircase Core + Lift Shaft.
  - **1st, 2nd & 3rd Typical Floors (`+3.00 m`, `+6.00 m`, `+9.00 m`)**: 4 apartments per floor (`101–104`, `201–204`, `301–304`) — two `68.55 sq.mt.` 2-BHK units and two `67.57 sq.mt.` 2-BHK units per floor, each with `0.90 m` wide balconies, `1.05 m` internal passages, living rooms (`5.32 × 3.05 m`), kitchens, bedrooms, and bathrooms.
  - **Terrace Floor (`+12.00 m`)**: `1.00 m` parapet wall, staircase headroom mumty (`2.40 m`), lift machine room (`2.40 m`), and overhead water tank (`1.50 m`, total height `15.90 m`).
- **Door & Window Schedule**: `W1` (`2.40×2.40`), `W2` (`2.40×1.80`), `W4` (`2.10×1.80`), `W5` (`0.60×1.20`), `W6` (`1.50×2.40`), `D1` (`0.90×2.40`), `D2` (`0.75×2.40`).

## Features

1. **Mode A — 360° Interactive Building Explorer**:
   - Unrestricted 360° orbit, smooth zoom, reset, and preset camera angles (`3D`, `Dollhouse`, `Top`, `North`, `South`, `West`, `East`, `Exterior`).
   - Interactive floor visibility toggles, wall cutaway controls (`North`, `South`, `West`, `East`, `Interior`), roof/ceiling toggle, and furniture toggle.
   - Floor, apartment, and room hierarchy selector with smooth fly-to camera transitions and boundary highlighting.
2. **Mode B — First-Person Walkthrough Engine**:
   - Pointer-lock mouse look + `WASD` / Arrow keys + `Shift` sprint.
   - Wall-sliding AABB collision detection against walls, balcony railings, and furniture while allowing passage through doorways and sliding balcony doors.
   - Walkable dog-leg staircase (`0.15 m` riser / `0.28 m` tread) connecting all floors.
   - Live floor & room location indicator + Exit Walkthrough button + mobile touch virtual joystick & look pad.
3. **PBR Visuals & Performance**:
   - Procedural PBR textures (Italian marble, teak wood planks, ceramic tiles, exterior plaster, concrete, low-E glass).
   - Dynamic daylight sun slider (`06:30`–`18:30`), ACES Filmic tone mapping, and configurable quality (`High`, `Medium`, `Performance`).

## Development & Build

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Type-check and build for production
npm run build

# Preview production build
npm run preview
```

## Replacing or Extending Assets

- Architectural geometry, room bounds, wall openings, and furniture placements are defined in `src/architecture/buildingSpec.ts`.
- PBR materials and procedural textures are defined in `src/three/materials.ts`.
- To load external `.glb`/`.gltf` models (e.g., from Blender with Draco compression), use `@react-three/drei`'s `useGLTF` inside `src/three/BuildingModel.tsx` or `src/three/FurnitureMesh.tsx`.

## Deployment

Run `npm run build` and deploy the generated `dist/` folder to any static host (Vercel, Netlify, Cloudflare Pages, or Nginx).
