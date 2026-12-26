import React from 'react'

/**
 * Matches the exact building footprint & core from build_first_floor.py:
 *   S = 43.2 px/m, CX = 527, CY = 565
 *   Three.js Y-up: x = (px-527)/43.2, z = -(565-py)/43.2
 * Terrace sits at y = 9.0 (above 3 typical floors: 1F at 0, 2F at 3, 3F at 6).
 */
const S = 43.2
const pxX = (p: number) => (p - 527) / S
const pyZ = (q: number) => (q - 565) / S

const BOXES_WEST: Array<[number, number, number, number]> = [
  [133, 155, 463, 425],
  [304, 112, 463, 155],
  [90, 295, 133, 425],
  [180, 425, 463, 698],
  [180, 698, 527, 813],
  [217, 813, 527, 1005],
  [463, 275, 527, 732],
  [463, 732, 527, 813],
]

const PARAPETS_WEST: Array<[number, number, number, number]> = [
  [133, 155, 463, 160],
  [458, 112, 463, 275],
  [304, 112, 463, 117],
  [133, 155, 138, 425],
  [133, 420, 225, 425],
  [225, 425, 230, 813],
  [217, 813, 222, 1005],
  [217, 1000, 527, 1005],
]

export const TerraceRoof: React.FC<{ visible: boolean; evening: boolean }> = React.memo(({ visible, evening }) => {
  if (!visible) return null
  const slabCol = evening ? '#3d3b37' : '#d8d2c6'
  const wallCol = evening ? '#403c35' : '#ece6da'
  const accentCol = evening ? '#2e2b27' : '#bfb7a8'

  return (
    <group name="TerraceRoof" position={[0, 9.0, 0]}>
      {[false, true].map((mir) => (
        <group key={String(mir)} scale={[mir ? -1 : 1, 1, 1]}>
          {BOXES_WEST.map(([a, b, c, d], i) => {
            const w = (c - a) / S
            const dp = (d - b) / S
            return (
              <mesh
                key={`s_${i}`}
                position={[pxX((a + c) / 2), 0.08, pyZ((b + d) / 2)]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[w, 0.16, dp]} />
                <meshStandardMaterial color={slabCol} roughness={0.82} />
              </mesh>
            )
          })}
          {PARAPETS_WEST.map(([a, b, c, d], i) => {
            const w = (c - a) / S
            const dp = (d - b) / S
            return (
              <mesh
                key={`p_${i}`}
                position={[pxX((a + c) / 2), 0.66, pyZ((b + d) / 2)]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[w, 1.0, dp]} />
                <meshStandardMaterial color={wallCol} roughness={0.85} />
              </mesh>
            )
          })}
        </group>
      ))}

      {/* Staircase headroom mumty */}
      <mesh position={[0, 1.45, pyZ(360)]} castShadow receiveShadow>
        <boxGeometry args={[3.1, 2.6, 4.1]} />
        <meshStandardMaterial color={wallCol} roughness={0.85} />
      </mesh>
      <mesh position={[0, 2.82, pyZ(360)]} castShadow>
        <boxGeometry args={[3.4, 0.16, 4.4]} />
        <meshStandardMaterial color={accentCol} roughness={0.82} />
      </mesh>

      {/* Lift machine room + Overhead Water Tank (OHT) */}
      <mesh position={[0, 1.45, pyZ(696)]} castShadow receiveShadow>
        <boxGeometry args={[1.95, 2.6, 2.05]} />
        <meshStandardMaterial color={wallCol} roughness={0.85} />
      </mesh>
      <mesh position={[0, 3.45, pyZ(696)]} castShadow>
        <boxGeometry args={[2.15, 1.4, 2.25]} />
        <meshStandardMaterial color={accentCol} roughness={0.78} />
      </mesh>
    </group>
  )
})

/**
 * Subtle floor highlight volume used in full Building View.
 * Only opens a floor on an intentional double-click (never while dragging/rotating
 * the building around!), and clears hover highlights while orbiting for silky UX.
 * Users can also jump directly into any floor via the 1F / 2F / 3F bottom tabs.
 */
export const FloorHitVolume: React.FC<{
  floor: 1 | 2 | 3
  hovered: boolean
  onHover: (f: 1 | 2 | 3 | null) => void
  onSelect: (f: 1 | 2 | 3) => void
}> = React.memo(({ floor, hovered, onHover, onSelect }) => {
  const y = (floor - 1) * 3.0 + 1.5
  return (
    <mesh
      position={[0, y, 0]}
      onPointerOver={(e) => {
        if (e.buttons !== 0) return
        e.stopPropagation()
        onHover(floor)
      }}
      onPointerMove={(e) => {
        if (e.buttons !== 0) {
          onHover(null)
          return
        }
        e.stopPropagation()
        onHover(floor)
      }}
      onPointerDown={() => {
        onHover(null)
      }}
      onPointerOut={() => {
        onHover(null)
      }}
      onDoubleClick={(e) => {
        if (e.delta > 6) return
        e.stopPropagation()
        onHover(null)
        onSelect(floor)
      }}
    >
      <boxGeometry args={[18.9, 2.85, 20.6]} />
      <meshBasicMaterial
        color="#f5c96a"
        transparent
        opacity={hovered ? 0.12 : 0.0}
        depthWrite={false}
      />
    </mesh>
  )
})
