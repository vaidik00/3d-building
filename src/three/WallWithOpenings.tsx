import React, { useMemo } from 'react'
import type { WallOpening, WallSegment } from '../architecture/types'
import { getBuildingMaterials } from './materials'

interface WallWithOpeningsProps {
  wall: WallSegment
  floorElevation: number
}

export const WallWithOpenings: React.FC<WallWithOpeningsProps> = ({ wall, floorElevation }) => {
  const mats = useMemo(() => getBuildingMaterials(), [])

  const { length, angle, midX, midZ, pieces, openings } = useMemo(() => {
    const dx = wall.end[0] - wall.start[0]
    const dz = wall.end[1] - wall.start[1]
    const len = Math.hypot(dx, dz)
    const ang = Math.atan2(dz, dx)
    const mx = (wall.start[0] + wall.end[0]) / 2
    const mz = (wall.start[1] + wall.end[1]) / 2

    const ops = [...(wall.openings ?? [])].sort((a, b) => a.offset - b.offset)

    // Build wall solid segments around openings in local wall space [-len/2, +len/2]
    const segs: Array<{ x: number; y: number; w: number; h: number }> = []
    let cursor = 0

    for (const op of ops) {
      const opStart = Math.max(0, op.offset)
      const opEnd = Math.min(len, op.offset + op.width)
      if (opStart > cursor + 0.01) {
        const w = opStart - cursor
        segs.push({ x: cursor + w / 2 - len / 2, y: wall.height / 2, w, h: wall.height })
      }
      // Sill below opening
      if (op.sill > 0.01) {
        const w = opEnd - opStart
        segs.push({ x: opStart + w / 2 - len / 2, y: op.sill / 2, w, h: op.sill })
      }
      // Lintel header above opening
      const topY = op.sill + op.height
      if (wall.height - topY > 0.01) {
        const w = opEnd - opStart
        const h = wall.height - topY
        segs.push({ x: opStart + w / 2 - len / 2, y: topY + h / 2, w, h })
      }
      cursor = opEnd
    }

    if (len - cursor > 0.01) {
      const w = len - cursor
      segs.push({ x: cursor + w / 2 - len / 2, y: wall.height / 2, w, h: wall.height })
    }

    return {
      length: len,
      angle: ang,
      midX: mx,
      midZ: mz,
      pieces: segs,
      openings: ops,
    }
  }, [wall])

  const wallMat = wall.kind === 'interior' ? mats.intWall : mats.extWall

  return (
    <group position={[midX, floorElevation, midZ]} rotation={[0, -angle, 0]}>
      {pieces.map((p, idx) => (
        <mesh
          key={`${wall.id}-seg-${idx}`}
          position={[p.x, p.y, 0]}
          material={wallMat}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[p.w, p.h, wall.thickness]} />
        </mesh>
      ))}

      {openings.map((op) => (
        <OpeningAssembly
          key={op.id}
          opening={op}
          wallLength={length}
          wallThickness={wall.thickness}
          isExterior={wall.kind === 'exterior'}
        />
      ))}
    </group>
  )
}

interface OpeningAssemblyProps {
  opening: WallOpening
  wallLength: number
  wallThickness: number
  isExterior: boolean
}

const OpeningAssembly: React.FC<OpeningAssemblyProps> = ({
  opening,
  wallLength,
  wallThickness,
  isExterior,
}) => {
  const mats = useMemo(() => getBuildingMaterials(), [])
  const cx = opening.offset + opening.width / 2 - wallLength / 2
  const cy = opening.sill + opening.height / 2

  if (opening.type === 'OPEN') {
    return null
  }

  // Doors (D1, D2): Render teakwood frame + door leaf swung open ~32 degrees so user can walk through
  if (opening.type === 'D1' || opening.type === 'D2') {
    const frameW = 0.05
    const leafW = opening.width - frameW * 2
    const leafH = opening.height - frameW
    const swingAngle = opening.swing?.includes('right') ? -0.58 : 0.58

    return (
      <group position={[cx, opening.sill, 0]}>
        {/* Left & Right Jambs */}
        <mesh position={[-opening.width / 2 + frameW / 2, opening.height / 2, 0]} material={mats.teakWood} castShadow>
          <boxGeometry args={[frameW, opening.height, wallThickness + 0.02]} />
        </mesh>
        <mesh position={[opening.width / 2 - frameW / 2, opening.height / 2, 0]} material={mats.teakWood} castShadow>
          <boxGeometry args={[frameW, opening.height, wallThickness + 0.02]} />
        </mesh>
        {/* Top Header */}
        <mesh position={[0, opening.height - frameW / 2, 0]} material={mats.teakWood} castShadow>
          <boxGeometry args={[opening.width, frameW, wallThickness + 0.02]} />
        </mesh>
        {/* Swung-open Door Leaf (leaves clear passage for walkthrough) */}
        <group position={[-opening.width / 2 + frameW, 0, 0]} rotation={[0, swingAngle, 0]}>
          <mesh position={[leafW / 2, leafH / 2, 0]} material={mats.teakWood} castShadow receiveShadow>
            <boxGeometry args={[leafW, leafH, 0.04]} />
          </mesh>
          {/* Brass Handle */}
          <mesh position={[leafW - 0.08, 1.0, 0.035]} material={mats.aluminum}>
            <boxGeometry args={[0.1, 0.03, 0.04]} />
          </mesh>
        </group>
      </group>
    )
  }

  // Windows (W1–W6): Aluminum frame + glass + exterior chajja sunshade (on W2, W3, W4)
  const frameT = 0.045
  const hasChajja = isExterior && (opening.type === 'W2' || opening.type === 'W3' || opening.type === 'W4')

  return (
    <group position={[cx, cy, 0]}>
      {/* Outer Aluminum Frame */}
      <mesh position={[0, opening.height / 2 - frameT / 2, 0]} material={mats.aluminum}>
        <boxGeometry args={[opening.width, frameT, wallThickness * 0.65]} />
      </mesh>
      <mesh position={[0, -opening.height / 2 + frameT / 2, 0]} material={mats.aluminum}>
        <boxGeometry args={[opening.width, frameT, wallThickness * 0.65]} />
      </mesh>
      <mesh position={[-opening.width / 2 + frameT / 2, 0, 0]} material={mats.aluminum}>
        <boxGeometry args={[frameT, opening.height, wallThickness * 0.65]} />
      </mesh>
      <mesh position={[opening.width / 2 - frameT / 2, 0, 0]} material={mats.aluminum}>
        <boxGeometry args={[frameT, opening.height, wallThickness * 0.65]} />
      </mesh>
      {/* Center Mullion */}
      <mesh position={[0, 0, 0]} material={mats.aluminum}>
        <boxGeometry args={[0.035, opening.height - frameT * 2, wallThickness * 0.45]} />
      </mesh>

      {/* Architectural Glazing (Leave W1/W6 sliding balcony door half-open so users can walk onto balconies!) */}
      {opening.type === 'W1' || opening.type === 'W6' ? (
        <mesh position={[-opening.width / 4, 0, 0.01]} material={mats.glass}>
          <boxGeometry args={[opening.width / 2 - frameT, opening.height - frameT * 2, 0.015]} />
        </mesh>
      ) : (
        <mesh position={[0, 0, 0]} material={mats.glass}>
          <boxGeometry args={[opening.width - frameT * 2, opening.height - frameT * 2, 0.015]} />
        </mesh>
      )}

      {/* Exterior Chajja Sunshade per North Side Elevation */}
      {hasChajja && (
        <mesh
          position={[0, opening.height / 2 + 0.08, -wallThickness / 2 - 0.22]}
          material={mats.chajja}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[opening.width + 0.3, 0.08, 0.48]} />
        </mesh>
      )}
    </group>
  )
}
