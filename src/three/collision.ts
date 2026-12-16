import { BUILDING_FLOORS, FLOOR_HEIGHT } from '../architecture/buildingSpec'
import type { FloorSpec, WallSegment } from '../architecture/types'
import { getStaircaseElevationAt } from './StaircaseAndLift'

const PLAYER_RADIUS = 0.28

interface Box2D {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/**
 * Generates solid 2D AABB/OBB-like wall colliders for a floor,
 * leaving open gaps for walkable doorways (D1, D2, OPEN, and balcony sliding doors W1/W6).
 */
function getWalkableFloorWallBoxes(floor: FloorSpec): Box2D[] {
  const boxes: Box2D[] = []

  const addWallSpan = (wall: WallSegment, s0: number, s1: number) => {
    const dx = wall.end[0] - wall.start[0]
    const dz = wall.end[1] - wall.start[1]
    const len = Math.hypot(dx, dz)
    if (len < 0.01) return
    const ux = dx / len
    const uz = dz / len

    const x0 = wall.start[0] + ux * s0
    const z0 = wall.start[1] + uz * s0
    const x1 = wall.start[0] + ux * s1
    const z1 = wall.start[1] + uz * s1

    const halfT = wall.thickness / 2
    boxes.push({
      minX: Math.min(x0, x1) - halfT,
      maxX: Math.max(x0, x1) + halfT,
      minZ: Math.min(z0, z1) - halfT,
      maxZ: Math.max(z0, z1) + halfT,
    })
  }

  for (const wall of floor.walls) {
    const len = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1])
    const openings = [...(wall.openings ?? [])]
      .filter((op) => op.sill < 0.25 && op.height >= 1.8) // Walkable openings (doors & full-height sliders)
      .sort((a, b) => a.offset - b.offset)

    let cursor = 0
    for (const op of openings) {
      if (op.offset > cursor + 0.05) {
        addWallSpan(wall, cursor, op.offset)
      }
      cursor = Math.max(cursor, op.offset + op.width)
    }
    if (len > cursor + 0.05) {
      addWallSpan(wall, cursor, len)
    }
  }

  // Balcony outer railings as thin colliders so player doesn't fall off balconies
  for (const b of floor.balconies) {
    const [minX, minZ, maxX, maxZ] = b.bounds
    for (const side of b.railingSides) {
      if (side === 'north') boxes.push({ minX, maxX, minZ: minZ - 0.08, maxZ: minZ + 0.08 })
      if (side === 'south') boxes.push({ minX, maxX, minZ: maxZ - 0.08, maxZ: maxZ + 0.08 })
      if (side === 'west') boxes.push({ minX: minX - 0.08, maxX: minX + 0.08, minZ, maxZ })
      if (side === 'east') boxes.push({ minX: maxX - 0.08, maxX: maxX + 0.08, minZ, maxZ })
    }
  }

  // Furniture colliders
  for (const f of floor.furniture) {
    const [hx, , hz] = f.colliderSize
    // Swap hx/hz when rotated ~90 deg
    const rotated = Math.abs(Math.sin(f.rotationY)) > 0.7
    const ex = rotated ? hz : hx
    const ez = rotated ? hx : hz
    boxes.push({
      minX: f.position[0] - ex,
      maxX: f.position[0] + ex,
      minZ: f.position[1] - ez,
      maxZ: f.position[1] + ez,
    })
  }

  return boxes
}

const floorBoxesCache = new Map<string, Box2D[]>()

function getCachedBoxes(floor: FloorSpec): Box2D[] {
  let cached = floorBoxesCache.get(floor.id)
  if (!cached) {
    cached = getWalkableFloorWallBoxes(floor)
    floorBoxesCache.set(floor.id, cached)
  }
  return cached
}

function collidesAt(x: number, z: number, boxes: Box2D[]): boolean {
  for (const b of boxes) {
    const closestX = Math.max(b.minX, Math.min(x, b.maxX))
    const closestZ = Math.max(b.minZ, Math.min(z, b.maxZ))
    const dx = x - closestX
    const dz = z - closestZ
    if (dx * dx + dz * dz < PLAYER_RADIUS * PLAYER_RADIUS) {
      return true
    }
  }
  return false
}

export function resolveWalkthroughMovement(
  curX: number,
  curY: number,
  curZ: number,
  nextX: number,
  nextZ: number
): { x: number; y: number; z: number } {
  // Determine which floor the player is currently on
  const floorIndex = Math.max(
    0,
    Math.min(BUILDING_FLOORS.length - 1, Math.floor((curY + 0.35) / FLOOR_HEIGHT))
  )
  const floor = BUILDING_FLOORS[floorIndex]
  const boxes = getCachedBoxes(floor)

  // Wall-sliding collision resolution (test X and Z independently)
  let resolvedX = curX
  let resolvedZ = curZ

  if (!collidesAt(nextX, curZ, boxes)) {
    resolvedX = nextX
  }
  if (!collidesAt(resolvedX, nextZ, boxes)) {
    resolvedZ = nextZ
  }

  // Clamp to outer site bounds
  resolvedX = Math.max(-22, Math.min(22, resolvedX))
  resolvedZ = Math.max(-22, Math.min(22, resolvedZ))

  // Check staircase vertical elevation
  let resolvedY = floor.elevation
  const stairElev = getStaircaseElevationAt(resolvedX, resolvedZ, floor.elevation)
  if (stairElev !== null && floor.id !== 'terrace') {
    resolvedY = stairElev
  } else if (floorIndex > 0) {
    // Also check if stepping down from upper floor onto staircase top
    const prevFloor = BUILDING_FLOORS[floorIndex - 1]
    const prevStairElev = getStaircaseElevationAt(resolvedX, resolvedZ, prevFloor.elevation)
    if (prevStairElev !== null && Math.abs(curY - prevStairElev) < 0.75) {
      resolvedY = prevStairElev
    }
  }

  return { x: resolvedX, y: resolvedY, z: resolvedZ }
}

export function identifyRoomAt(
  x: number,
  y: number,
  z: number
): { floorLabel: string; roomLabel: string } {
  const floorIndex = Math.max(
    0,
    Math.min(BUILDING_FLOORS.length - 1, Math.floor((y + 0.5) / FLOOR_HEIGHT))
  )
  const floor = BUILDING_FLOORS[floorIndex]

  for (const r of floor.rooms) {
    const [minX, minZ, maxX, maxZ] = r.bounds
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      const flatPrefix = r.flatId ? `Flat ${r.flatId} · ` : ''
      return {
        floorLabel: floor.shortLabel === 'GF' ? 'Ground Floor' : floor.label.split(' (')[0],
        roomLabel: `${flatPrefix}${r.name}`,
      }
    }
  }

  for (const b of floor.balconies) {
    const [minX, minZ, maxX, maxZ] = b.bounds
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      return {
        floorLabel: floor.label.split(' (')[0],
        roomLabel: `Flat ${b.flatId} · Balcony`,
      }
    }
  }

  return {
    floorLabel: floor.shortLabel === 'GF' ? 'Ground Floor' : floor.label.split(' (')[0],
    roomLabel: y < 0.5 ? 'Site Exterior / Compound' : 'Corridor',
  }
}
