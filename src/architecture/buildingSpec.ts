import type {
  ApartmentSpec,
  BalconySpec,
  BuildingMetadata,
  FloorId,
  FloorSpec,
  FurnitureItem,
  RoomSpec,
  WallSegment,
} from './types'

export const BUILDING_METADATA: BuildingMetadata = {
  projectName: 'Proposed Residential Building — SRV No. 104/32',
  location: 'Village Malyan, Tal. Dahanu, Dist. Palghar',
  architect: 'Roshan Shetty',
  surveyNo: 'SRV No. 104/32',
  plotAreaSqm: 916.0,
  totalBuiltUpSqm: 914.54,
  footprintWidth: 18.51,
  footprintDepth: 19.91,
  floorCount: 4, // Ground Stilt + 3 Typical Residential Floors + Terrace
  totalHeight: 15.9, // 12.0m to terrace + 3.9m lift room & OHT
  assumptions: [
    'Floor-to-floor height 3.00 m, parapet 1.00 m, lift machine room 2.40 m, and OHT 1.50 m taken directly from North Side Elevation & Section X-X\'.',
    'Exterior brick/RCC walls modeled at 0.23 m thickness; interior partition walls at 0.13 m (provisional standard masonry thickness).',
    'Door/window sizes (W1–W6, D1–D2) and sills match the Door Window Schedule; glazed sliding doors open to 0.90 m wide balconies.',
    'Exterior facade finish (warm stone plaster, recessed chajja sunshades, glass/MS railings) is provisional as the drawing provides elevation geometry without color/material schedule.',
    'Interior furniture layouts are representative real-estate staging fitted to the exact room dimensions on the floor plan.',
  ],
}

export const FLOOR_HEIGHT = 3.0
export const SLAB_THICKNESS = 0.15
export const EXT_WALL = 0.23
export const INT_WALL = 0.13

// Helper to mirror X coordinates and wall openings for East-side flats (104, 103)
function mirrorWall(w: WallSegment, suffix: string): WallSegment {
  const mirrored: WallSegment = {
    ...w,
    id: `${w.id}-${suffix}`,
    start: [-w.start[0], w.start[1]],
    end: [-w.end[0], w.end[1]],
    group:
      w.group === 'west'
        ? 'east'
        : w.group === 'east'
          ? 'west'
          : w.group,
  }
  if (w.openings) {
    const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1])
    mirrored.openings = w.openings.map((op) => ({
      ...op,
      id: `${op.id}-${suffix}`,
      offset: Math.max(0, len - op.offset - op.width),
    }))
  }
  return mirrored
}

function mirrorRoom(r: RoomSpec, flatId: string, floorId: FloorId, suffix: string): RoomSpec {
  const [minX, minZ, maxX, maxZ] = r.bounds
  return {
    ...r,
    id: `${r.id}-${suffix}`,
    flatId,
    floorId,
    bounds: [-maxX, minZ, -minX, maxZ],
  }
}

function mirrorBalcony(b: BalconySpec, flatId: string, suffix: string): BalconySpec {
  const [minX, minZ, maxX, maxZ] = b.bounds
  return {
    id: `${b.id}-${suffix}`,
    flatId,
    bounds: [-maxX, minZ, -minX, maxZ],
    railingSides: b.railingSides.map((s) =>
      s === 'west' ? 'east' : s === 'east' ? 'west' : s
    ),
  }
}

function mirrorFurniture(f: FurnitureItem, roomSuffix: string, suffix: string): FurnitureItem {
  return {
    ...f,
    id: `${f.id}-${suffix}`,
    roomId: `${f.roomId}-${roomSuffix}`,
    position: [-f.position[0], f.position[1]],
    rotationY: -f.rotationY,
  }
}

/**
 * Generates exact West-half (Flats X01 North-West & X02 South-West) geometry
 * using the verified 18.51 m x 19.91 m footprint:
 *   X: -9.255 (West wing outer) | -7.155 (Middle wing outer, 2.10m setback D) | -1.375 (Central lobby wall)
 *   Z: -9.955 (North outer) .. -6.525 (North wing south) .. -0.10 (Flat 101/102 party wall) .. +6.525 (South wing north) .. +9.955 (South outer)
 */
function buildWestHalf(floorNum: 1 | 2 | 3): {
  rooms101: RoomSpec[]
  rooms102: RoomSpec[]
  walls: WallSegment[]
  balconies: BalconySpec[]
  furniture: FurnitureItem[]
} {
  const floorId: FloorId = `floor-${floorNum}`
  const f1 = `${floorNum}01`
  const f2 = `${floorNum}02`

  // Rooms for Flat X01 (North-West, C/A = 68.55 sq.mt.)
  const rooms101: RoomSpec[] = [
    {
      id: `f${f1}-bed1`,
      name: 'Bedroom 01',
      flatId: f1,
      floorId,
      category: 'bedroom',
      bounds: [-9.025, -9.725, -5.225, -6.675],
      dimensionsLabel: '3.80 × 3.05 m',
      areaSqm: 11.59,
      floorFinish: 'wood',
    },
    {
      id: `f${f1}-bed2`,
      name: 'Bedroom 02',
      flatId: f1,
      floorId,
      category: 'bedroom',
      bounds: [-5.095, -9.725, -1.625, -6.675],
      dimensionsLabel: '3.47 × 3.05 m',
      areaSqm: 10.58,
      floorFinish: 'wood',
    },
    {
      id: `f${f1}-kitchen`,
      name: 'Kitchen',
      flatId: f1,
      floorId,
      category: 'kitchen',
      bounds: [-6.925, -6.545, -3.875, -4.095],
      dimensionsLabel: '3.05 × 2.45 m',
      areaSqm: 7.47,
      floorFinish: 'tile',
    },
    {
      id: `f${f1}-toil1`,
      name: 'Toilet 01',
      flatId: f1,
      floorId,
      category: 'toilet',
      bounds: [-3.745, -6.545, -1.495, -5.195],
      dimensionsLabel: '2.25 × 1.35 m',
      areaSqm: 3.04,
      floorFinish: 'tile',
    },
    {
      id: `f${f1}-toil2`,
      name: 'Toilet 02',
      flatId: f1,
      floorId,
      category: 'toilet',
      bounds: [-3.745, -5.065, -2.195, -3.255],
      dimensionsLabel: '1.55 × 1.81 m',
      areaSqm: 2.81,
      floorFinish: 'tile',
    },
    {
      id: `f${f1}-psg`,
      name: 'Passage',
      flatId: f1,
      floorId,
      category: 'passage',
      bounds: [-6.925, -3.965, -3.875, -3.255],
      dimensionsLabel: '1.05 m wide',
      areaSqm: 2.16,
      floorFinish: 'marble',
    },
    {
      id: `f${f1}-living`,
      name: 'Living Room',
      flatId: f1,
      floorId,
      category: 'living',
      bounds: [-6.925, -3.125, -1.605, -0.075],
      dimensionsLabel: '5.32 × 3.05 m',
      areaSqm: 16.23,
      floorFinish: 'marble',
    },
  ]

  // Rooms for Flat X02 (South-West, C/A = 67.57 sq.mt.)
  const rooms102: RoomSpec[] = [
    {
      id: `f${f2}-living`,
      name: 'Living Room',
      flatId: f2,
      floorId,
      category: 'living',
      bounds: [-6.925, 0.075, -1.605, 3.125],
      dimensionsLabel: '5.32 × 3.05 m',
      areaSqm: 16.23,
      floorFinish: 'marble',
    },
    {
      id: `f${f2}-psg`,
      name: 'Passage',
      flatId: f2,
      floorId,
      category: 'passage',
      bounds: [-6.925, 3.255, -3.875, 4.025],
      dimensionsLabel: '1.05 m wide',
      areaSqm: 2.35,
      floorFinish: 'marble',
    },
    {
      id: `f${f2}-toil1`,
      name: 'Toilet 01',
      flatId: f2,
      floorId,
      category: 'toilet',
      bounds: [-3.745, 3.255, -2.195, 5.065],
      dimensionsLabel: '1.55 × 1.81 m',
      areaSqm: 2.81,
      floorFinish: 'tile',
    },
    {
      id: `f${f2}-toil2`,
      name: 'Toilet 02',
      flatId: f2,
      floorId,
      category: 'toilet',
      bounds: [-3.745, 5.195, -1.745, 6.545],
      dimensionsLabel: '2.00 × 1.35 m',
      areaSqm: 2.7,
      floorFinish: 'tile',
    },
    {
      id: `f${f2}-kitchen`,
      name: 'Kitchen',
      flatId: f2,
      floorId,
      category: 'kitchen',
      bounds: [-6.925, 4.155, -4.325, 6.805],
      dimensionsLabel: '2.60 × 2.65 m',
      areaSqm: 6.89,
      floorFinish: 'tile',
    },
    {
      id: `f${f2}-bed1`,
      name: 'Bedroom 01',
      flatId: f2,
      floorId,
      category: 'bedroom',
      bounds: [-9.025, 6.675, -5.975, 9.725],
      dimensionsLabel: '3.05 × 4.25 m',
      areaSqm: 12.96,
      floorFinish: 'wood',
    },
    {
      id: `f${f2}-bed2`,
      name: 'Bedroom 02',
      flatId: f2,
      floorId,
      category: 'bedroom',
      bounds: [-5.845, 6.675, -2.195, 9.725],
      dimensionsLabel: '3.65 × 3.05 m',
      areaSqm: 11.13,
      floorFinish: 'wood',
    },
  ]

  const walls: WallSegment[] = [
    // --- NORTH WING EXTERIOR ---
    {
      id: `w-nw-north`,
      start: [-9.255, -9.84],
      end: [-1.49, -9.84],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'north',
      openings: [
        { id: 'op-w2-n1', type: 'W2', offset: 0.9, width: 2.4, height: 1.8, sill: 0.6 },
        { id: 'op-w1-n2', type: 'W1', offset: 4.55, width: 2.4, height: 2.4, sill: 0.0 },
      ],
    },
    {
      id: `w-nw-west-wing`,
      start: [-9.14, -9.955],
      end: [-9.14, -6.525],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'west',
      openings: [{ id: 'op-w1-w1', type: 'W1', offset: 0.55, width: 2.4, height: 2.4, sill: 0.0 }],
    },
    {
      id: `w-nw-step`,
      start: [-9.255, -6.6],
      end: [-7.04, -6.6],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'south',
    },

    // --- MIDDLE WEST EXTERIOR (setback D = 2.10m) ---
    {
      id: `w-mid-west`,
      start: [-7.04, -6.675],
      end: [-7.04, 6.675],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'west',
      openings: [
        { id: 'op-w6-k1', type: 'W6', offset: 0.6, width: 1.5, height: 2.4, sill: 0.0 },
        { id: 'op-w1-l1', type: 'W1', offset: 3.85, width: 2.4, height: 2.4, sill: 0.0 },
        { id: 'op-w1-l2', type: 'W1', offset: 7.05, width: 2.4, height: 2.4, sill: 0.0 },
        { id: 'op-w6-k2', type: 'W6', offset: 11.0, width: 1.5, height: 2.4, sill: 0.0 },
      ],
    },

    // --- SOUTH WING EXTERIOR ---
    {
      id: `w-sw-step`,
      start: [-9.255, 6.6],
      end: [-7.04, 6.6],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'north',
    },
    {
      id: `w-sw-west-wing`,
      start: [-9.14, 6.525],
      end: [-9.14, 9.955],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'west',
      openings: [{ id: 'op-w2-sw1', type: 'W2', offset: 0.55, width: 2.4, height: 1.8, sill: 0.6 }],
    },
    {
      id: `w-sw-south`,
      start: [-9.255, 9.84],
      end: [-2.05, 9.84],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'south',
      openings: [
        { id: 'op-w1-s1', type: 'W1', offset: 0.6, width: 2.4, height: 2.4, sill: 0.0 },
        { id: 'op-w1-s2', type: 'W1', offset: 4.1, width: 2.4, height: 2.4, sill: 0.0 },
      ],
    },

    // --- LOBBY BOUNDARY WALL (West side of central core) ---
    {
      id: `w-west-core`,
      start: [-1.49, -9.84],
      end: [-1.49, 9.84],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'core',
      openings: [
        // W5 ventilators into central ducts & D1 main flat entrances
        { id: 'op-w5-t1', type: 'W5', offset: 4.1, width: 0.6, height: 1.2, sill: 1.2 },
        { id: 'op-d1-f1', type: 'D1', offset: 7.45, width: 0.9, height: 2.4, sill: 0.0, swing: 'in-left' },
        { id: 'op-d1-f2', type: 'D1', offset: 10.65, width: 0.9, height: 2.4, sill: 0.0, swing: 'in-right' },
        { id: 'op-w5-t2', type: 'W5', offset: 14.3, width: 0.6, height: 1.2, sill: 1.2 },
      ],
    },

    // --- PARTY WALL BETWEEN FLAT X01 AND FLAT X02 ---
    {
      id: `w-party-101-102`,
      start: [-6.925, 0.0],
      end: [-1.49, 0.0],
      thickness: 0.15,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
    },

    // --- INTERIOR WALLS: FLAT X01 ---
    {
      id: `w-101-bed-div`,
      start: [-5.16, -9.725],
      end: [-5.16, -6.61],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
    },
    {
      id: `w-101-north-wing-s`,
      start: [-6.925, -6.61],
      end: [-1.49, -6.61],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
      openings: [
        { id: 'op-d1-b1', type: 'D1', offset: 0.45, width: 0.9, height: 2.4, sill: 0.0, swing: 'in-left' },
        { id: 'op-d1-b2', type: 'D1', offset: 2.05, width: 0.9, height: 2.4, sill: 0.0, swing: 'in-right' },
      ],
    },
    {
      id: `w-101-kit-toil`,
      start: [-3.81, -6.545],
      end: [-3.81, -3.19],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
      openings: [
        { id: 'op-d2-t1', type: 'D2', offset: 0.3, width: 0.75, height: 2.4, sill: 0.0, swing: 'in-left' },
        { id: 'op-d2-t2', type: 'D2', offset: 1.85, width: 0.75, height: 2.4, sill: 0.0, swing: 'in-right' },
      ],
    },
    {
      id: `w-101-toil-div`,
      start: [-3.745, -5.13],
      end: [-1.49, -5.13],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
    },
    {
      id: `w-101-living-n`,
      start: [-6.925, -3.19],
      end: [-1.49, -3.19],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
      openings: [
        { id: 'op-open-psg1', type: 'OPEN', offset: 1.5, width: 1.2, height: 2.4, sill: 0.0 },
      ],
    },

    // --- INTERIOR WALLS: FLAT X02 ---
    {
      id: `w-102-living-s`,
      start: [-6.925, 3.19],
      end: [-1.49, 3.19],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
      openings: [
        { id: 'op-open-psg2', type: 'OPEN', offset: 1.5, width: 1.2, height: 2.4, sill: 0.0 },
      ],
    },
    {
      id: `w-102-kit-toil`,
      start: [-3.81, 3.255],
      end: [-3.81, 6.61],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
      openings: [
        { id: 'op-d2-t3', type: 'D2', offset: 0.55, width: 0.75, height: 2.4, sill: 0.0, swing: 'in-left' },
        { id: 'op-d2-t4', type: 'D2', offset: 2.15, width: 0.75, height: 2.4, sill: 0.0, swing: 'in-right' },
      ],
    },
    {
      id: `w-102-toil-div`,
      start: [-3.745, 5.13],
      end: [-1.49, 5.13],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
    },
    {
      id: `w-102-south-wing-n`,
      start: [-6.925, 6.61],
      end: [-1.49, 6.61],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
      openings: [
        { id: 'op-d1-b3', type: 'D1', offset: 0.35, width: 0.9, height: 2.4, sill: 0.0, swing: 'in-left' },
        { id: 'op-d1-b4', type: 'D1', offset: 1.85, width: 0.9, height: 2.4, sill: 0.0, swing: 'in-right' },
      ],
    },
    {
      id: `w-102-bed-div`,
      start: [-5.91, 6.675],
      end: [-5.91, 9.725],
      thickness: INT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'interior',
    },
  ]

  // 0.90m wide balconies matching Balcony Area Statement (3.47, 2.85, 2.97, 3.05, 2.45)
  const balconies: BalconySpec[] = [
    {
      id: `balc-${f1}-north`,
      flatId: f1,
      bounds: [-5.1, -10.855, -1.63, -9.955],
      railingSides: ['north', 'west', 'east'],
    },
    {
      id: `balc-${f1}-west-bed`,
      flatId: f1,
      bounds: [-10.155, -9.55, -9.255, -6.7],
      railingSides: ['west', 'north', 'south'],
    },
    {
      id: `balc-${f1}-west-kit`,
      flatId: f1,
      bounds: [-8.055, -6.35, -7.155, -3.9],
      railingSides: ['west', 'north', 'south'],
    },
    {
      id: `balc-${f1}-west-liv`,
      flatId: f1,
      bounds: [-8.055, -3.05, -7.155, -0.08],
      railingSides: ['west', 'north', 'south'],
    },
    {
      id: `balc-${f2}-west-liv`,
      flatId: f2,
      bounds: [-8.055, 0.08, -7.155, 3.05],
      railingSides: ['west', 'north', 'south'],
    },
    {
      id: `balc-${f2}-west-kit`,
      flatId: f2,
      bounds: [-8.055, 4.1, -7.155, 6.55],
      railingSides: ['west', 'north', 'south'],
    },
    {
      id: `balc-${f2}-south-bed1`,
      flatId: f2,
      bounds: [-8.95, 9.955, -5.9, 10.855],
      railingSides: ['south', 'west', 'east'],
    },
    {
      id: `balc-${f2}-south-bed2`,
      flatId: f2,
      bounds: [-5.4, 9.955, -2.43, 10.855],
      railingSides: ['south', 'west', 'east'],
    },
  ]

  // Furniture for Flat X01 & Flat X02
  const furniture: FurnitureItem[] = [
    // Flat X01
    {
      id: `furn-${f1}-bed1`,
      kind: 'bed-double',
      roomId: `f${f1}-bed1`,
      position: [-7.2, -8.35],
      rotationY: 0,
      colliderSize: [0.95, 0.45, 1.05],
    },
    {
      id: `furn-${f1}-ward1`,
      kind: 'wardrobe',
      roomId: `f${f1}-bed1`,
      position: [-5.55, -8.6],
      rotationY: -Math.PI / 2,
      colliderSize: [0.3, 1.1, 0.85],
    },
    {
      id: `furn-${f1}-bed2`,
      kind: 'bed-double',
      roomId: `f${f1}-bed2`,
      position: [-3.3, -8.3],
      rotationY: 0,
      colliderSize: [0.9, 0.45, 1.02],
    },
    {
      id: `furn-${f1}-kit`,
      kind: 'kitchen-counter',
      roomId: `f${f1}-kitchen`,
      position: [-5.6, -5.5],
      rotationY: 0,
      colliderSize: [1.1, 0.45, 0.35],
    },
    {
      id: `furn-${f1}-fridge`,
      kind: 'fridge',
      roomId: `f${f1}-kitchen`,
      position: [-4.25, -6.1],
      rotationY: 0,
      colliderSize: [0.35, 0.9, 0.35],
    },
    {
      id: `furn-${f1}-wc1`,
      kind: 'toilet-wc',
      roomId: `f${f1}-toil1`,
      position: [-2.0, -5.85],
      rotationY: -Math.PI / 2,
      colliderSize: [0.35, 0.4, 0.25],
    },
    {
      id: `furn-${f1}-wb1`,
      kind: 'washbasin',
      roomId: `f${f1}-toil1`,
      position: [-2.7, -6.2],
      rotationY: 0,
      colliderSize: [0.3, 0.45, 0.25],
    },
    {
      id: `furn-${f1}-sofa`,
      kind: 'sofa-l',
      roomId: `f${f1}-living`,
      position: [-4.9, -1.35],
      rotationY: Math.PI / 2,
      colliderSize: [1.1, 0.45, 0.9],
    },
    {
      id: `furn-${f1}-table`,
      kind: 'coffee-table',
      roomId: `f${f1}-living`,
      position: [-4.3, -1.35],
      rotationY: 0,
      colliderSize: [0.45, 0.25, 0.6],
    },
    {
      id: `furn-${f1}-tv`,
      kind: 'tv-unit',
      roomId: `f${f1}-living`,
      position: [-2.6, -0.35],
      rotationY: Math.PI,
      colliderSize: [0.9, 0.35, 0.25],
    },
    {
      id: `furn-${f1}-dining`,
      kind: 'dining-set',
      roomId: `f${f1}-living`,
      position: [-2.7, -2.0],
      rotationY: 0,
      colliderSize: [0.75, 0.45, 0.55],
    },

    // Flat X02
    {
      id: `furn-${f2}-sofa`,
      kind: 'sofa-l',
      roomId: `f${f2}-living`,
      position: [-4.9, 1.35],
      rotationY: Math.PI / 2,
      colliderSize: [1.1, 0.45, 0.9],
    },
    {
      id: `furn-${f2}-table`,
      kind: 'coffee-table',
      roomId: `f${f2}-living`,
      position: [-4.3, 1.35],
      rotationY: 0,
      colliderSize: [0.45, 0.25, 0.6],
    },
    {
      id: `furn-${f2}-tv`,
      kind: 'tv-unit',
      roomId: `f${f2}-living`,
      position: [-2.6, 0.35],
      rotationY: 0,
      colliderSize: [0.9, 0.35, 0.25],
    },
    {
      id: `furn-${f2}-dining`,
      kind: 'dining-set',
      roomId: `f${f2}-living`,
      position: [-2.7, 2.05],
      rotationY: 0,
      colliderSize: [0.75, 0.45, 0.55],
    },
    {
      id: `furn-${f2}-kit`,
      kind: 'kitchen-counter',
      roomId: `f${f2}-kitchen`,
      position: [-5.75, 5.5],
      rotationY: Math.PI,
      colliderSize: [1.0, 0.45, 0.35],
    },
    {
      id: `furn-${f2}-wc2`,
      kind: 'toilet-wc',
      roomId: `f${f2}-toil2`,
      position: [-2.15, 5.85],
      rotationY: -Math.PI / 2,
      colliderSize: [0.35, 0.4, 0.25],
    },
    {
      id: `furn-${f2}-bed1`,
      kind: 'bed-double',
      roomId: `f${f2}-bed1`,
      position: [-7.45, 8.2],
      rotationY: Math.PI,
      colliderSize: [0.95, 0.45, 1.05],
    },
    {
      id: `furn-${f2}-ward1`,
      kind: 'wardrobe',
      roomId: `f${f2}-bed1`,
      position: [-6.25, 8.2],
      rotationY: -Math.PI / 2,
      colliderSize: [0.3, 1.1, 0.85],
    },
    {
      id: `furn-${f2}-bed2`,
      kind: 'bed-double',
      roomId: `f${f2}-bed2`,
      position: [-3.9, 8.2],
      rotationY: Math.PI,
      colliderSize: [0.9, 0.45, 1.02],
    },
  ]

  return { rooms101, rooms102, walls, balconies, furniture }
}

function buildTypicalFloor(floorNum: 1 | 2 | 3): FloorSpec {
  const floorId: FloorId = `floor-${floorNum}`
  const f1 = `${floorNum}01`
  const f2 = `${floorNum}02`
  const f3 = `${floorNum}03`
  const f4 = `${floorNum}04`

  const west = buildWestHalf(floorNum)

  const east104Rooms: RoomSpec[] = west.rooms101.map((r) => {
    const m = mirrorRoom(r, f4, floorId, 'east')
    return {
      ...m,
      id: m.id.replace(`f${f1}`, `f${f4}`).replace('-east', ''),
    }
  })
  const east103Rooms: RoomSpec[] = west.rooms102.map((r) => {
    const m = mirrorRoom(r, f3, floorId, 'east')
    return {
      ...m,
      id: m.id.replace(`f${f2}`, `f${f3}`).replace('-east', ''),
    }
  })

  const eastWalls = west.walls.map((w) => mirrorWall(w, 'east'))
  const eastBalconies = [
    ...west.balconies
      .filter((b) => b.flatId === f1)
      .map((b) => mirrorBalcony(b, f4, 'east')),
    ...west.balconies
      .filter((b) => b.flatId === f2)
      .map((b) => mirrorBalcony(b, f3, 'east')),
  ]
  const eastFurniture = west.furniture.map((f) => {
    const isF1 = f.roomId.startsWith(`f${f1}`)
    const m = mirrorFurniture(f, '', 'east')
    return {
      ...m,
      id: f.id.replace(isF1 ? f1 : f2, isF1 ? f4 : f3),
      roomId: f.roomId.replace(isF1 ? `f${f1}` : `f${f2}`, isF1 ? `f${f4}` : `f${f3}`),
    }
  })

  // Central Core rooms & walls
  const coreRooms: RoomSpec[] = [
    {
      id: `f${floorNum}-stair`,
      name: 'Staircase',
      floorId,
      category: 'staircase',
      bounds: [-1.375, -7.125, 1.375, -3.325],
      dimensionsLabel: '2.75 × 3.80 m',
      areaSqm: 10.45,
      floorFinish: 'marble',
    },
    {
      id: `f${floorNum}-lobby`,
      name: 'Central Lobby',
      floorId,
      category: 'lobby',
      bounds: [-1.375, -3.325, 1.375, 5.4],
      dimensionsLabel: '2.75 × 8.72 m',
      areaSqm: 23.98,
      floorFinish: 'marble',
    },
    {
      id: `f${floorNum}-lift`,
      name: 'Lift Lobby / Shaft',
      floorId,
      category: 'lift',
      bounds: [-0.825, 5.4, 0.825, 6.9],
      dimensionsLabel: '1.65 × 1.50 m',
      areaSqm: 2.48,
      floorFinish: 'concrete',
    },
  ]

  const coreWalls: WallSegment[] = [
    // North staircase wall at Z = -7.125 with W4 landing window
    {
      id: `w-core-stair-n-${floorNum}`,
      start: [-1.49, -7.125],
      end: [1.49, -7.125],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'core',
      openings: [{ id: `op-w4-stair-${floorNum}`, type: 'W4', offset: 0.44, width: 2.1, height: 1.8, sill: 0.6 }],
    },
    // Lift enclosure walls (West, East, South)
    {
      id: `w-core-lift-w-${floorNum}`,
      start: [-0.94, 5.4],
      end: [-0.94, 7.01],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'core',
    },
    {
      id: `w-core-lift-e-${floorNum}`,
      start: [0.94, 5.4],
      end: [0.94, 7.01],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'core',
    },
    {
      id: `w-core-lift-s-${floorNum}`,
      start: [-0.94, 7.01],
      end: [0.94, 7.01],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'core',
    },
    // Lift front wall with lift door opening
    {
      id: `w-core-lift-f-${floorNum}`,
      start: [-0.94, 5.4],
      end: [0.94, 5.4],
      thickness: 0.15,
      height: FLOOR_HEIGHT,
      kind: 'interior',
      group: 'core',
      openings: [{ id: `op-lift-door-${floorNum}`, type: 'OPEN', offset: 0.44, width: 1.0, height: 2.2, sill: 0.0 }],
    },
    // South-center wing closure walls connecting Bed Rm 02 to Lift shaft
    {
      id: `w-core-sw-join-${floorNum}`,
      start: [-2.195, 9.84],
      end: [-0.94, 7.01],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'south',
    },
    {
      id: `w-core-se-join-${floorNum}`,
      start: [2.195, 9.84],
      end: [0.94, 7.01],
      thickness: EXT_WALL,
      height: FLOOR_HEIGHT,
      kind: 'exterior',
      group: 'south',
    },
  ]

  const allRooms = [
    ...west.rooms101,
    ...west.rooms102,
    ...east103Rooms,
    ...east104Rooms,
    ...coreRooms,
  ]

  const apartments: ApartmentSpec[] = [
    {
      id: f1,
      label: `Flat ${f1} (2 BHK · NW)`,
      carpetAreaSqm: 68.55,
      rooms: west.rooms101,
    },
    {
      id: f2,
      label: `Flat ${f2} (2 BHK · SW)`,
      carpetAreaSqm: 67.57,
      rooms: west.rooms102,
    },
    {
      id: f3,
      label: `Flat ${f3} (2 BHK · SE)`,
      carpetAreaSqm: 67.57,
      rooms: east103Rooms,
    },
    {
      id: f4,
      label: `Flat ${f4} (2 BHK · NE)`,
      carpetAreaSqm: 68.55,
      rooms: east104Rooms,
    },
  ]

  const ordinal = floorNum === 1 ? 'First Floor' : floorNum === 2 ? 'Second Floor' : 'Third Floor'

  return {
    id: floorId,
    label: `${ordinal} (Flats ${f1}–${f4})`,
    shortLabel: `${floorNum}F`,
    elevation: floorNum * FLOOR_HEIGHT,
    height: FLOOR_HEIGHT,
    slabs: [
      // North Wing West & East
      { id: `slab-${floorNum}-nw`, bounds: [-9.255, -9.955, -1.375, -6.525], thickness: SLAB_THICKNESS, finish: 'marble' },
      { id: `slab-${floorNum}-ne`, bounds: [1.375, -9.955, 9.255, -6.525], thickness: SLAB_THICKNESS, finish: 'marble' },
      // Middle Wing West & East (with 2.10m setback D)
      { id: `slab-${floorNum}-mw`, bounds: [-7.155, -6.525, -1.375, 6.525], thickness: SLAB_THICKNESS, finish: 'marble' },
      { id: `slab-${floorNum}-me`, bounds: [1.375, -6.525, 7.155, 6.525], thickness: SLAB_THICKNESS, finish: 'marble' },
      // South Wing West & East
      { id: `slab-${floorNum}-sw`, bounds: [-9.255, 6.525, -1.375, 9.955], thickness: SLAB_THICKNESS, finish: 'marble' },
      { id: `slab-${floorNum}-se`, bounds: [1.375, 6.525, 9.255, 9.955], thickness: SLAB_THICKNESS, finish: 'marble' },
      // Central Lobby slab (excluding staircase stairwell opening Z: -7.125 to -3.325 and lift shaft)
      { id: `slab-${floorNum}-lobby`, bounds: [-1.375, -3.325, 1.375, 5.4], thickness: SLAB_THICKNESS, finish: 'marble' },
    ],
    walls: [...west.walls, ...eastWalls, ...coreWalls],
    balconies: [...west.balconies, ...eastBalconies],
    rooms: allRooms,
    apartments,
    furniture: [...west.furniture, ...eastFurniture],
  }
}

function buildGroundFloor(): FloorSpec {
  return {
    id: 'ground',
    label: 'Ground Floor (Stilt Parking & Core)',
    shortLabel: 'GF',
    elevation: 0,
    height: FLOOR_HEIGHT,
    slabs: [
      { id: 'slab-gf-stilt', bounds: [-9.255, -9.955, 9.255, 9.955], thickness: 0.18, finish: 'concrete' },
    ],
    walls: [
      // Ground Floor Staircase Enclosure (3.21 x 4.05 m per Ground Floor B/UP Plan)
      {
        id: 'w-gf-stair-w',
        start: [-1.49, -7.125],
        end: [-1.49, -3.325],
        thickness: EXT_WALL,
        height: FLOOR_HEIGHT,
        kind: 'exterior',
        group: 'core',
      },
      {
        id: 'w-gf-stair-e',
        start: [1.49, -7.125],
        end: [1.49, -3.325],
        thickness: EXT_WALL,
        height: FLOOR_HEIGHT,
        kind: 'exterior',
        group: 'core',
      },
      {
        id: 'w-gf-stair-n',
        start: [-1.49, -7.125],
        end: [1.49, -7.125],
        thickness: EXT_WALL,
        height: FLOOR_HEIGHT,
        kind: 'exterior',
        group: 'core',
        openings: [{ id: 'op-gf-ent', type: 'OPEN', offset: 0.65, width: 1.65, height: 2.4, sill: 0.0 }],
      },
      // Ground Floor Lift Shaft (1.95 x 1.88 m outer per Ground Floor B/UP Plan)
      {
        id: 'w-gf-lift-w',
        start: [-0.94, 5.4],
        end: [-0.94, 7.01],
        thickness: EXT_WALL,
        height: FLOOR_HEIGHT,
        kind: 'exterior',
        group: 'core',
      },
      {
        id: 'w-gf-lift-e',
        start: [0.94, 5.4],
        end: [0.94, 7.01],
        thickness: EXT_WALL,
        height: FLOOR_HEIGHT,
        kind: 'exterior',
        group: 'core',
      },
      {
        id: 'w-gf-lift-s',
        start: [-0.94, 7.01],
        end: [0.94, 7.01],
        thickness: EXT_WALL,
        height: FLOOR_HEIGHT,
        kind: 'exterior',
        group: 'core',
      },
    ],
    balconies: [],
    rooms: [
      {
        id: 'gf-parking-west',
        name: 'Stilt Parking (West)',
        floorId: 'ground',
        category: 'parking',
        bounds: [-9.0, -9.5, -1.6, 9.5],
        dimensionsLabel: '7.40 × 19.00 m',
        areaSqm: 140.0,
        floorFinish: 'concrete',
      },
      {
        id: 'gf-parking-east',
        name: 'Stilt Parking (East)',
        floorId: 'ground',
        category: 'parking',
        bounds: [1.6, -9.5, 9.0, 9.5],
        dimensionsLabel: '7.40 × 19.00 m',
        areaSqm: 140.0,
        floorFinish: 'concrete',
      },
      {
        id: 'gf-lobby',
        name: 'Entrance & Staircase',
        floorId: 'ground',
        category: 'staircase',
        bounds: [-1.375, -7.125, 1.375, 5.4],
        dimensionsLabel: '2.75 × 12.52 m',
        areaSqm: 34.43,
        floorFinish: 'marble',
      },
    ],
    apartments: [],
    furniture: [
      {
        id: 'gf-car-1',
        kind: 'car-parked',
        roomId: 'gf-parking-west',
        position: [-5.5, -5.0],
        rotationY: 0,
        colliderSize: [0.95, 0.75, 2.2],
      },
      {
        id: 'gf-car-2',
        kind: 'car-parked',
        roomId: 'gf-parking-west',
        position: [-5.5, 2.5],
        rotationY: Math.PI,
        colliderSize: [0.95, 0.75, 2.2],
      },
      {
        id: 'gf-car-3',
        kind: 'car-parked',
        roomId: 'gf-parking-east',
        position: [5.5, -4.5],
        rotationY: 0,
        colliderSize: [0.95, 0.75, 2.2],
      },
      {
        id: 'gf-car-4',
        kind: 'car-parked',
        roomId: 'gf-parking-east',
        position: [5.5, 4.0],
        rotationY: Math.PI,
        colliderSize: [0.95, 0.75, 2.2],
      },
    ],
  }
}

function buildTerraceFloor(): FloorSpec {
  const parapetH = 1.0
  return {
    id: 'terrace',
    label: 'Terrace & Lift Machine Room',
    shortLabel: 'TF',
    elevation: 12.0,
    height: 3.9,
    slabs: [
      { id: 'slab-tf-nw', bounds: [-9.255, -9.955, -1.375, -6.525], thickness: SLAB_THICKNESS, finish: 'terrace-tile' },
      { id: 'slab-tf-ne', bounds: [1.375, -9.955, 9.255, -6.525], thickness: SLAB_THICKNESS, finish: 'terrace-tile' },
      { id: 'slab-tf-mw', bounds: [-7.155, -6.525, -1.375, 6.525], thickness: SLAB_THICKNESS, finish: 'terrace-tile' },
      { id: 'slab-tf-me', bounds: [1.375, -6.525, 7.155, 6.525], thickness: SLAB_THICKNESS, finish: 'terrace-tile' },
      { id: 'slab-tf-sw', bounds: [-9.255, 6.525, -1.375, 9.955], thickness: SLAB_THICKNESS, finish: 'terrace-tile' },
      { id: 'slab-tf-se', bounds: [1.375, 6.525, 9.255, 9.955], thickness: SLAB_THICKNESS, finish: 'terrace-tile' },
      { id: 'slab-tf-lobby', bounds: [-1.375, -3.325, 1.375, 5.4], thickness: SLAB_THICKNESS, finish: 'terrace-tile' },
    ],
    walls: [
      // Terrace Parapet Walls (1.00 m height per North Elevation & Section X-X')
      { id: 'par-n-w', start: [-9.255, -9.85], end: [-1.49, -9.85], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'north' },
      { id: 'par-n-e', start: [1.49, -9.85], end: [9.255, -9.85], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'north' },
      { id: 'par-w-nw', start: [-9.15, -9.955], end: [-9.15, -6.525], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'west' },
      { id: 'par-w-mw', start: [-7.05, -6.6], end: [-7.05, 6.6], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'west' },
      { id: 'par-w-sw', start: [-9.15, 6.525], end: [-9.15, 9.955], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'west' },
      { id: 'par-e-ne', start: [9.15, -9.955], end: [9.15, -6.525], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'east' },
      { id: 'par-e-me', start: [7.05, -6.6], end: [7.05, 6.6], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'east' },
      { id: 'par-e-se', start: [9.15, 6.525], end: [9.15, 9.955], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'east' },
      { id: 'par-s-w', start: [-9.255, 9.85], end: [-2.1, 9.85], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'south' },
      { id: 'par-s-e', start: [2.1, 9.85], end: [9.255, 9.85], thickness: 0.2, height: parapetH, kind: 'parapet', group: 'south' },
      // Staircase Headroom Mumty (2.40 m high)
      { id: 'mumty-w', start: [-1.49, -7.125], end: [-1.49, -3.325], thickness: 0.2, height: 2.4, kind: 'exterior', group: 'core' },
      { id: 'mumty-e', start: [1.49, -7.125], end: [1.49, -3.325], thickness: 0.2, height: 2.4, kind: 'exterior', group: 'core' },
      { id: 'mumty-n', start: [-1.49, -7.125], end: [1.49, -7.125], thickness: 0.2, height: 2.4, kind: 'exterior', group: 'core' },
      {
        id: 'mumty-s',
        start: [-1.49, -3.325],
        end: [1.49, -3.325],
        thickness: 0.2,
        height: 2.4,
        kind: 'exterior',
        group: 'core',
        openings: [{ id: 'op-terrace-door', type: 'D1', offset: 0.9, width: 0.9, height: 2.1, sill: 0.0 }],
      },
    ],
    balconies: [],
    rooms: [
      {
        id: 'tf-open-terrace',
        name: 'Open Terrace',
        floorId: 'terrace',
        category: 'terrace',
        bounds: [-9.0, -9.5, 9.0, 9.5],
        dimensionsLabel: '18.51 × 19.91 m',
        areaSqm: 260.0,
        floorFinish: 'terrace-tile',
      },
    ],
    apartments: [],
    furniture: [],
  }
}

export const BUILDING_FLOORS: FloorSpec[] = [
  buildGroundFloor(),
  buildTypicalFloor(1),
  buildTypicalFloor(2),
  buildTypicalFloor(3),
  buildTerraceFloor(),
]

// Stilt Parking Structural Columns (aligned with grid intersections from plan)
export const STRUCTURAL_COLUMNS: Array<[number, number]> = [
  [-9.1, -9.8], [-5.16, -9.8], [-1.49, -9.8], [1.49, -9.8], [5.16, -9.8], [9.1, -9.8],
  [-9.1, -6.6], [-7.04, -6.6], [-3.81, -6.6], [-1.49, -6.6], [1.49, -6.6], [3.81, -6.6], [7.04, -6.6], [9.1, -6.6],
  [-7.04, -3.19], [-3.81, -3.19], [-1.49, -3.19], [1.49, -3.19], [3.81, -3.19], [7.04, -3.19],
  [-7.04, 0.0], [-1.49, 0.0], [1.49, 0.0], [7.04, 0.0],
  [-7.04, 3.19], [-3.81, 3.19], [-1.49, 3.19], [1.49, 3.19], [3.81, 3.19], [7.04, 3.19],
  [-9.1, 6.6], [-7.04, 6.6], [-3.81, 6.6], [-1.49, 6.6], [1.49, 6.6], [3.81, 6.6], [7.04, 6.6], [9.1, 6.6],
  [-9.1, 9.8], [-5.91, 9.8], [-2.19, 9.8], [2.19, 9.8], [5.91, 9.8], [9.1, 9.8],
]
