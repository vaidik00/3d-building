import React, { useMemo } from 'react'
import { FLOOR_HEIGHT } from '../architecture/buildingSpec'
import { getBuildingMaterials } from './materials'

interface StaircaseFlightProps {
  elevation: number
}

/**
 * Dog-leg staircase matching Section X-X':
 *   Riser = 0.15 m, Tread = 0.28 m
 *   10 risers to mid-landing (+1.50 m), 10 risers back to next floor (+3.00 m)
 *   Bounds: X in [-1.375, +1.375], Z in [-7.125, -3.325]
 */
export const StaircaseFlight: React.FC<StaircaseFlightProps> = ({ elevation }) => {
  const mats = useMemo(() => getBuildingMaterials(), [])
  const riser = 0.15
  const tread = 0.28
  const flightWidth = 1.25
  const stepsCount = 10

  return (
    <group position={[0, elevation, 0]}>
      {/* Flight 1 (West side, going North from Z = -3.60 to -6.12) */}
      {Array.from({ length: stepsCount }).map((_, i) => (
        <mesh
          key={`f1-${i}`}
          position={[-0.68, riser * (i + 0.5), -3.6 - i * tread]}
          material={mats.marbleFloor}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[flightWidth, riser, tread]} />
        </mesh>
      ))}

      {/* Mid-Landing at +1.50 m (Z: -7.125 to -6.26) */}
      <mesh
        position={[0, 1.5 - 0.075, -6.69]}
        material={mats.marbleFloor}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[2.75, 0.15, 0.87]} />
      </mesh>

      {/* Flight 2 (East side, returning South from Z = -6.12 to -3.60) */}
      {Array.from({ length: stepsCount }).map((_, i) => (
        <mesh
          key={`f2-${i}`}
          position={[0.68, 1.5 + riser * (i + 0.5), -6.12 + i * tread]}
          material={mats.marbleFloor}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[flightWidth, riser, tread]} />
        </mesh>
      ))}

      {/* Center Steel Balustrade */}
      <mesh position={[0, 1.5, -4.86]} material={mats.aluminum}>
        <boxGeometry args={[0.04, 1.8, 2.7]} />
      </mesh>
    </group>
  )
}

interface LiftCoreProps {
  visibleTopElevation: number
  showRoofElements: boolean
}

export const LiftCore: React.FC<LiftCoreProps> = ({
  visibleTopElevation,
  showRoofElements,
}) => {
  const mats = useMemo(() => getBuildingMaterials(), [])

  return (
    <group>
      {/* Lift Cabin at First Floor Level */}
      <group position={[0, 3.0, 6.15]}>
        <mesh position={[0, 1.1, 0]} material={mats.aluminum} castShadow>
          <boxGeometry args={[1.35, 2.2, 1.25]} />
        </mesh>
      </group>

      {/* Terrace Lift Machine Room (2.40 m) & Overhead Tank OHT (1.50 m) per Section X-X' */}
      {showRoofElements && (
        <group position={[0, Math.max(12.0, visibleTopElevation), 6.15]}>
          {/* Lift Machine Room (12.0 to 14.4 m) */}
          <mesh position={[0, 1.2, 0]} material={mats.extWall} castShadow receiveShadow>
            <boxGeometry args={[2.1, 2.4, 1.9]} />
          </mesh>
          {/* OHT Overhead Water Tank (14.4 to 15.9 m) */}
          <mesh position={[0, 2.4 + 0.75, 0]} material={mats.chajja} castShadow receiveShadow>
            <boxGeometry args={[2.3, 1.5, 2.1]} />
          </mesh>
          {/* Staircase Mumty Roof Slab */}
          <mesh position={[0, 2.45, -11.37]} material={mats.chajja} castShadow receiveShadow>
            <boxGeometry args={[3.15, 0.16, 4.0]} />
          </mesh>
        </group>
      )}
    </group>
  )
}

export function getStaircaseElevationAt(x: number, z: number, currentFloorBase: number): number | null {
  // Check if player is inside staircase X/Z bounds
  if (x < -1.32 || x > 1.32 || z < -7.05 || z > -3.45) return null

  // Mid-landing Z < -6.26 -> +1.50 m
  if (z <= -6.26) {
    return currentFloorBase + 1.5
  }

  // West flight (x < 0): climbs North from z = -3.45 (0.0) to z = -6.26 (+1.50)
  if (x < 0) {
    const t = Math.min(1, Math.max(0, (-3.45 - z) / 2.81))
    return currentFloorBase + t * (FLOOR_HEIGHT / 2)
  }

  // East flight (x >= 0): climbs South from z = -6.26 (+1.50) to z = -3.45 (+3.00)
  const t = Math.min(1, Math.max(0, (z - -6.26) / 2.81))
  return currentFloorBase + FLOOR_HEIGHT / 2 + t * (FLOOR_HEIGHT / 2)
}
