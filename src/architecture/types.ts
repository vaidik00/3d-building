export type FloorId = 'ground' | 'floor-1' | 'floor-2' | 'floor-3' | 'terrace'

export type RoomCategory =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'toilet'
  | 'passage'
  | 'balcony'
  | 'lobby'
  | 'staircase'
  | 'lift'
  | 'parking'
  | 'terrace'

export type OpeningType = 'D1' | 'D2' | 'W1' | 'W2' | 'W3' | 'W4' | 'W5' | 'W6' | 'OPEN'

export interface WallOpening {
  id: string
  type: OpeningType
  /** Offset along the wall from its start point (meters) */
  offset: number
  /** Opening width (meters) */
  width: number
  /** Opening height (meters) */
  height: number
  /** Sill height from floor slab (meters) */
  sill: number
  /** Door swing direction if applicable */
  swing?: 'in-left' | 'in-right' | 'out-left' | 'out-right' | 'none'
}

export interface WallSegment {
  id: string
  /** Start [x, z] in meters */
  start: [number, number]
  /** End [x, z] in meters */
  end: [number, number]
  thickness: number
  height: number
  kind: 'exterior' | 'interior' | 'duct' | 'parapet'
  /** Optional wall group for selective hiding (e.g. 'north-ext', 'south-ext', 'west-ext', 'east-ext') */
  group?: 'north' | 'south' | 'west' | 'east' | 'core' | 'interior'
  openings?: WallOpening[]
}

export interface RoomSpec {
  id: string
  name: string
  flatId?: string
  floorId: FloorId
  category: RoomCategory
  /** [minX, minZ, maxX, maxZ] in meters */
  bounds: [number, number, number, number]
  /** Labelled dimensions from drawing, e.g. "5.32 x 3.05 m" */
  dimensionsLabel: string
  areaSqm: number
  floorFinish: 'marble' | 'wood' | 'tile' | 'concrete' | 'terrace-tile'
}

export interface BalconySpec {
  id: string
  flatId: string
  bounds: [number, number, number, number]
  railingSides: Array<'north' | 'south' | 'west' | 'east'>
}

export type FurnitureKind =
  | 'bed-double'
  | 'bed-single'
  | 'wardrobe'
  | 'sofa-l'
  | 'sofa-3'
  | 'coffee-table'
  | 'tv-unit'
  | 'dining-set'
  | 'kitchen-counter'
  | 'fridge'
  | 'toilet-wc'
  | 'washbasin'
  | 'shower'
  | 'car-parked'
  | 'plant'

export interface FurnitureItem {
  id: string
  kind: FurnitureKind
  roomId: string
  /** Center position [x, z] relative to floor */
  position: [number, number]
  /** Rotation around Y in radians */
  rotationY: number
  /** Collision half-extents [hx, hy, hz] in meters */
  colliderSize: [number, number, number]
}

export interface ApartmentSpec {
  id: string
  label: string
  carpetAreaSqm: number
  rooms: RoomSpec[]
}

export interface FloorSpec {
  id: FloorId
  label: string
  shortLabel: string
  elevation: number
  height: number
  slabs: Array<{
    id: string
    bounds: [number, number, number, number]
    thickness: number
    finish: 'marble' | 'concrete' | 'terrace-tile'
    sunk?: number
  }>
  walls: WallSegment[]
  balconies: BalconySpec[]
  rooms: RoomSpec[]
  apartments: ApartmentSpec[]
  furniture: FurnitureItem[]
}

export interface BuildingMetadata {
  projectName: string
  location: string
  architect: string
  surveyNo: string
  plotAreaSqm: number
  totalBuiltUpSqm: number
  footprintWidth: number
  footprintDepth: number
  floorCount: number
  totalHeight: number
  assumptions: string[]
}
