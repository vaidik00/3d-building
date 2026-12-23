import React, { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

type Mood = 'golden' | 'day' | 'evening'

interface TreeSpec {
  x: number
  z: number
  scale: number
  kind: 'broad' | 'palm'
  rot: number
  tint: string
}

// Lush tropical/coastal surroundings inspired by Malyan, Dahanu — positioned outside
// all 4 sides so every balcony & bedroom window overlooks real sunlit greenery!
const TREES: TreeSpec[] = [
  // West side (outside Flats 104 & 103 balconies & kitchens)
  { x: -13.5, z: -6.5, scale: 1.15, kind: 'palm', rot: 0.4, tint: '#3d6e35' },
  { x: -14.8, z: -1.5, scale: 1.25, kind: 'broad', rot: 1.2, tint: '#356630' },
  { x: -13.2, z: 3.4, scale: 1.05, kind: 'palm', rot: 2.1, tint: '#467a3b' },
  { x: -15.4, z: 8.6, scale: 1.30, kind: 'broad', rot: 0.8, tint: '#2f5c2b' },
  { x: -18.5, z: -11.0, scale: 1.45, kind: 'broad', rot: 1.9, tint: '#396b32' },
  { x: -19.2, z: 2.2, scale: 1.35, kind: 'palm', rot: 0.2, tint: '#487d3e' },
  { x: -18.0, z: 13.5, scale: 1.35, kind: 'broad', rot: 2.8, tint: '#315f2d' },

  // East side (outside Flats 101 & 102 balconies & kitchens)
  { x: 13.6, z: -6.2, scale: 1.18, kind: 'palm', rot: 1.5, tint: '#417338' },
  { x: 15.0, z: -0.8, scale: 1.22, kind: 'broad', rot: 0.6, tint: '#33622e' },
  { x: 13.4, z: 4.0, scale: 1.08, kind: 'palm', rot: 2.6, tint: '#4a803f' },
  { x: 15.2, z: 9.0, scale: 1.32, kind: 'broad', rot: 1.7, tint: '#2e592a' },
  { x: 18.8, z: -10.5, scale: 1.40, kind: 'broad', rot: 0.9, tint: '#3b6d34' },
  { x: 19.5, z: 1.8, scale: 1.38, kind: 'palm', rot: 3.0, tint: '#45783a' },
  { x: 18.2, z: 13.2, scale: 1.32, kind: 'broad', rot: 2.2, tint: '#356630' },

  // North side (outside Flats 101 & 104 bedrooms + staircase window)
  { x: -7.8, z: -14.2, scale: 1.20, kind: 'broad', rot: 0.5, tint: '#386832' },
  { x: -2.2, z: -15.6, scale: 1.15, kind: 'palm', rot: 1.8, tint: '#487d3d' },
  { x: 3.4, z: -14.8, scale: 1.26, kind: 'broad', rot: 2.4, tint: '#325f2c' },
  { x: 8.6, z: -14.0, scale: 1.12, kind: 'palm', rot: 0.9, tint: '#437539' },
  { x: -12.5, z: -17.5, scale: 1.42, kind: 'broad', rot: 1.1, tint: '#2e5929' },
  { x: 12.8, z: -17.2, scale: 1.45, kind: 'broad', rot: 2.0, tint: '#3a6b33' },

  // South side (outside Flats 102 & 103 bedrooms)
  { x: -8.0, z: 15.0, scale: 1.22, kind: 'palm', rot: 2.1, tint: '#467a3b' },
  { x: -2.5, z: 16.2, scale: 1.28, kind: 'broad', rot: 0.4, tint: '#33622e' },
  { x: 3.2, z: 15.6, scale: 1.16, kind: 'palm', rot: 1.3, tint: '#417338' },
  { x: 8.4, z: 14.8, scale: 1.25, kind: 'broad', rot: 2.7, tint: '#376731' },
  { x: -12.0, z: 18.8, scale: 1.38, kind: 'broad', rot: 1.6, tint: '#2e5929' },
  { x: 12.4, z: 18.6, scale: 1.40, kind: 'palm', rot: 0.7, tint: '#497f3e' },
]

const SHRUB_RING = Array.from({ length: 28 }, (_, i) => {
  const side = Math.floor(i / 7)
  const t = ((i % 7) / 6) * 2 - 1 // -1..1
  if (side === 0) return { x: t * 15, z: -12.2, s: 0.7 + (i % 3) * 0.18 }
  if (side === 1) return { x: t * 15, z: 12.8, s: 0.7 + ((i + 1) % 3) * 0.18 }
  if (side === 2) return { x: -11.4, z: t * 11, s: 0.65 + (i % 3) * 0.16 }
  return { x: 11.4, z: t * 11, s: 0.65 + ((i + 2) % 3) * 0.16 }
})

const BroadTree: React.FC<{ spec: TreeSpec; evening: boolean }> = ({ spec, evening }) => {
  const crownRef = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (crownRef.current) {
      crownRef.current.rotation.z = Math.sin(clock.elapsedTime * 0.75 + spec.rot * 3) * 0.018
    }
  })

  const baseY = -3.0
  const trunkH = 4.6 * spec.scale
  const leafColor = evening ? '#1d3221' : spec.tint
  const leafLight = evening ? '#253f29' : '#538a45'

  return (
    <group position={[spec.x, baseY, spec.z]} rotation={[0, spec.rot, 0]}>
      {/* Tapered wood trunk */}
      <mesh position={[0, trunkH / 2, 0]} castShadow>
        <cylinderGeometry args={[0.16 * spec.scale, 0.30 * spec.scale, trunkH, 7]} />
        <meshStandardMaterial color={evening ? '#2e2219' : '#634832'} roughness={0.92} />
      </mesh>
      {/* Multi-tiered soft organic canopy */}
      <group ref={crownRef} position={[0, trunkH, 0]}>
        <mesh position={[0, 0.9 * spec.scale, 0]} castShadow>
          <dodecahedronGeometry args={[2.1 * spec.scale, 1]} />
          <meshStandardMaterial color={leafColor} roughness={0.86} />
        </mesh>
        <mesh position={[1.1 * spec.scale, 0.45 * spec.scale, 0.7 * spec.scale]}>
          <dodecahedronGeometry args={[1.45 * spec.scale, 1]} />
          <meshStandardMaterial color={leafLight} roughness={0.84} />
        </mesh>
        <mesh position={[-1.05 * spec.scale, 0.55 * spec.scale, -0.65 * spec.scale]}>
          <dodecahedronGeometry args={[1.55 * spec.scale, 1]} />
          <meshStandardMaterial color={leafColor} roughness={0.88} />
        </mesh>
        <mesh position={[0.2 * spec.scale, 2.0 * spec.scale, -0.4 * spec.scale]}>
          <dodecahedronGeometry args={[1.35 * spec.scale, 1]} />
          <meshStandardMaterial color={leafLight} roughness={0.82} />
        </mesh>
      </group>
    </group>
  )
}

const PalmTree: React.FC<{ spec: TreeSpec; evening: boolean }> = ({ spec, evening }) => {
  const frondsRef = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (frondsRef.current) {
      frondsRef.current.rotation.z = Math.sin(clock.elapsedTime * 0.9 + spec.rot * 2.5) * 0.025
      frondsRef.current.rotation.x = Math.cos(clock.elapsedTime * 0.65 + spec.rot) * 0.018
    }
  })

  const baseY = -3.0
  const trunkH = 6.2 * spec.scale
  const frondColor = evening ? '#1d3621' : spec.tint

  return (
    <group position={[spec.x, baseY, spec.z]} rotation={[0, spec.rot, 0]}>
      <mesh position={[0, trunkH / 2, 0]} castShadow rotation={[0.04, 0, 0.05]}>
        <cylinderGeometry args={[0.10 * spec.scale, 0.22 * spec.scale, trunkH, 7]} />
        <meshStandardMaterial color={evening ? '#33281f' : '#735840'} roughness={0.94} />
      </mesh>
      <group ref={frondsRef} position={[0.22 * spec.scale, trunkH, 0.14 * spec.scale]}>
        {Array.from({ length: 8 }, (_, i) => {
          const ang = (i / 8) * Math.PI * 2
          const droop = i % 2 === 0 ? 0.42 : 0.62
          return (
            <group key={i} rotation={[0, ang, 0]}>
              <mesh
                position={[1.35 * spec.scale, (0.35 - droop * 0.45) * spec.scale, 0]}
                rotation={[0, 0, -droop]}
              >
                <boxGeometry args={[2.8 * spec.scale, 0.06 * spec.scale, 0.48 * spec.scale]} />
                <meshStandardMaterial color={frondColor} roughness={0.78} />
              </mesh>
            </group>
          )
        })}
      </group>
    </group>
  )
}

export const Surroundings: React.FC<{ mood: Mood }> = ({ mood }) => {
  const evening = mood === 'evening'

  // Soft mottled grass ground texture (lightweight procedural CanvasTexture!)
  const grassTex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#6f8756'
      ctx.fillRect(0, 0, 256, 256)
      for (let i = 0; i < 3200; i++) {
        const x = (i * 73) % 256
        const y = (i * 151) % 256
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(130, 160, 92, 0.28)'
            : i % 3 === 1
              ? 'rgba(72, 102, 52, 0.25)'
              : 'rgba(155, 175, 110, 0.2)'
        ctx.fillRect(x, y, 4, 4)
      }
    }
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(22, 22)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])

  return (
    <group name="LushSurroundings">
      {/* Expansive green landscape ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.0, 0]} receiveShadow>
        <circleGeometry args={[125, 48]} />
        <meshStandardMaterial
          map={grassTex}
          color={evening ? '#2d3a2c' : '#cbd6b8'}
          roughness={0.96}
          metalness={0}
        />
      </mesh>

      {/* Subtle paved compound courtyard beneath the building */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.97, 0]} receiveShadow>
        <planeGeometry args={[24, 26]} />
        <meshStandardMaterial color={evening ? '#2c2b29' : '#c6bfb2'} roughness={0.9} />
      </mesh>

      {/* Low cream compound boundary wall framing the garden */}
      {[
        { p: [0, -2.35, -14.2] as [number, number, number], s: [30, 1.3, 0.35] as [number, number, number] },
        { p: [0, -2.35, 14.8] as [number, number, number], s: [30, 1.3, 0.35] as [number, number, number] },
        { p: [-15.0, -2.35, 0.3] as [number, number, number], s: [0.35, 1.3, 29] as [number, number, number] },
        { p: [15.0, -2.35, 0.3] as [number, number, number], s: [0.35, 1.3, 29] as [number, number, number] },
      ].map((w, i) => (
        <mesh key={i} position={w.p} castShadow receiveShadow>
          <boxGeometry args={w.s} />
          <meshStandardMaterial color={evening ? '#3a3731' : '#dfd7c8'} roughness={0.88} />
        </mesh>
      ))}

      {/* Subtle ground-level stilt columns visually grounding the 1st floor so Cutaway & windows look anchored! */}
      {[-7.2, -3.2, 3.2, 7.2].map((cx) =>
        [-8.0, -2.0, 4.0, 9.2].map((cz) => (
          <mesh key={`${cx}_${cz}`} position={[cx, -1.5, cz]} castShadow receiveShadow>
            <boxGeometry args={[0.42, 3.0, 0.42]} />
            <meshStandardMaterial color={evening ? '#2d2d2e' : '#8d8e8a'} roughness={0.85} />
          </mesh>
        ))
      )}

      {/* Perimeter garden hedge shrubs */}
      {SHRUB_RING.map((sh, i) => (
        <mesh key={i} position={[sh.x, -2.4 + sh.s * 0.35, sh.z]}>
          <dodecahedronGeometry args={[0.85 * sh.s, 1]} />
          <meshStandardMaterial
            color={evening ? '#1e321e' : i % 2 === 0 ? '#427038' : '#538246'}
            roughness={0.9}
          />
        </mesh>
      ))}

      {/* Lush broad-leaf trees & coastal palms outside every window */}
      {TREES.map((tr, i) =>
        tr.kind === 'palm' ? (
          <PalmTree key={i} spec={tr} evening={evening} />
        ) : (
          <BroadTree key={i} spec={tr} evening={evening} />
        )
      )}
    </group>
  )
}
