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

// Site-accurate surroundings recreated from satellite imagery of
// 19.987522, 72.745223 (Dahanu, Maharashtra 401602):
//   - Center (0, 0): Cleared plot with our 1st-floor building on stilts
//   - North (-Z): Nidhi Shelters Gopipura (cream 4-storey apartment block) + NE lane
//   - West (-X): Thick tree/palm buffer + Western Railway multi-track corridor (~12.6° tilt)
//   - East (+X): Dense mango/palm grove + open scrub plot + neighboring houses
//   - South (+Z): Southern tree screen + low-rise concrete/tiled residential homes

const TREES: TreeSpec[] = [
  // West tree buffer between our compound wall and the railway tracks
  { x: -13.0, z: -9.5, scale: 1.10, kind: 'palm', rot: 0.4, tint: '#3f7236' },
  { x: -13.6, z: -5.4, scale: 1.15, kind: 'broad', rot: 1.2, tint: '#2d5629' },
  { x: -12.6, z: -1.4, scale: 1.12, kind: 'palm', rot: 2.0, tint: '#467a3b' },
  { x: -13.4, z: 2.8, scale: 1.20, kind: 'broad', rot: 0.8, tint: '#2b5227' },
  { x: -12.8, z: 7.4, scale: 1.08, kind: 'palm', rot: 2.7, tint: '#437639' },
  { x: -14.2, z: 11.4, scale: 1.22, kind: 'broad', rot: 1.5, tint: '#325f2d' },
  { x: -16.2, z: -13.5, scale: 1.28, kind: 'broad', rot: 0.3, tint: '#2f582a' },
  { x: -15.8, z: 14.5, scale: 1.24, kind: 'palm', rot: 1.1, tint: '#3f7136' },

  // East dense green grove (mango/chikoo/palm cluster matching satellite photo)
  { x: 14.2, z: -7.5, scale: 1.18, kind: 'palm', rot: 1.4, tint: '#427438' },
  { x: 15.8, z: -2.2, scale: 1.32, kind: 'broad', rot: 0.6, tint: '#284d25' },
  { x: 20.6, z: -1.2, scale: 1.45, kind: 'broad', rot: 2.1, tint: '#2e5929' },
  { x: 26.2, z: 0.8, scale: 1.42, kind: 'broad', rot: 1.1, tint: '#2a5226' },
  { x: 14.8, z: 3.6, scale: 1.16, kind: 'palm', rot: 2.5, tint: '#487d3e' },
  { x: 18.8, z: 5.8, scale: 1.38, kind: 'broad', rot: 0.3, tint: '#315d2b' },
  { x: 24.4, z: 6.4, scale: 1.48, kind: 'broad', rot: 1.9, tint: '#2c5427' },
  { x: 30.2, z: 4.5, scale: 1.36, kind: 'broad', rot: 2.8, tint: '#34632f' },
  { x: 15.4, z: 9.8, scale: 1.24, kind: 'broad', rot: 1.2, tint: '#2c5528' },
  { x: 21.8, z: 10.6, scale: 1.22, kind: 'palm', rot: 0.5, tint: '#437639' },
  { x: 28.4, z: -4.2, scale: 1.30, kind: 'palm', rot: 2.3, tint: '#3e6f35' },

  // South tree screen directly behind our plot boundary
  { x: -9.0, z: 13.8, scale: 1.18, kind: 'broad', rot: 0.5, tint: '#2e582a' },
  { x: -4.2, z: 14.6, scale: 1.14, kind: 'palm', rot: 1.8, tint: '#44783a' },
  { x: 1.2, z: 14.2, scale: 1.22, kind: 'broad', rot: 2.4, tint: '#2a5025' },
  { x: 6.6, z: 14.4, scale: 1.18, kind: 'broad', rot: 0.9, tint: '#33602d' },
  { x: 11.4, z: 13.8, scale: 1.15, kind: 'palm', rot: 1.6, tint: '#417338' },
  { x: 16.5, z: 14.8, scale: 1.28, kind: 'broad', rot: 2.2, tint: '#2b5327' },
  { x: 23.0, z: 15.2, scale: 1.32, kind: 'broad', rot: 0.4, tint: '#315d2b' },

  // Small shrubs along North edge facing Nidhi Shelters
  { x: -9.8, z: -12.6, scale: 0.92, kind: 'broad', rot: 0.7, tint: '#35632f' },
  { x: 9.8, z: -12.4, scale: 0.95, kind: 'palm', rot: 1.9, tint: '#44773a' },

  // Far West tree line across the railway corridor
  { x: -46.0, z: -26.0, scale: 1.55, kind: 'broad', rot: 0.6, tint: '#2b5327' },
  { x: -47.5, z: -12.0, scale: 1.48, kind: 'broad', rot: 1.8, tint: '#305c2b' },
  { x: -45.5, z: 2.0, scale: 1.42, kind: 'palm', rot: 2.5, tint: '#3f7236' },
  { x: -48.0, z: 15.0, scale: 1.58, kind: 'broad', rot: 1.0, tint: '#284d24' },
  { x: -46.5, z: 28.0, scale: 1.52, kind: 'broad', rot: 2.9, tint: '#2f5829' },
]

// Neighboring buildings around the plot (excluding Nidhi Shelters which has its own detailed mesh)
const NEIGHBOR_HOUSES = [
  // East-North side buildings (along access lane)
  { x: 22.5, z: -22.5, w: 9.5, d: 11.0, h: 6.2, wall: '#dbd3c6', roof: '#6f594c', pitched: true },
  { x: 35.5, z: -22.0, w: 12.0, d: 10.5, h: 5.5, wall: '#cdc4b5', roof: '#5e5650', pitched: true },
  // South neighboring houses (low-rise concrete & Mangalore-tile roofs visible along bottom edge)
  { x: -1.5, z: 24.5, w: 12.0, d: 9.0, h: 5.2, wall: '#d6c7ae', roof: '#8f8474', pitched: false },
  { x: 13.5, z: 24.8, w: 10.5, d: 8.5, h: 4.8, wall: '#c9b79f', roof: '#7c533e', pitched: true },
  { x: 29.0, z: 24.2, w: 14.0, d: 9.5, h: 5.6, wall: '#ded7cb', roof: '#827b71', pitched: false },
  { x: 43.0, z: 22.0, w: 10.0, d: 11.0, h: 6.0, wall: '#cbbda9', roof: '#6f4e3c', pitched: true },
  // East far residential homes beyond mango grove
  { x: 42.0, z: -2.0, w: 11.5, d: 13.0, h: 6.4, wall: '#ddd5c8', roof: '#857c72', pitched: false },
  { x: 41.5, z: -15.0, w: 10.0, d: 9.0, h: 5.4, wall: '#d4c8b7', roof: '#755644', pitched: true },
  // Far west low-rise rooftops across railway corridor
  { x: -58.0, z: -8.0, w: 11.0, d: 12.0, h: 5.5, wall: '#d6ccbc', roof: '#785a47', pitched: true },
  { x: -56.0, z: 10.0, w: 12.0, d: 10.0, h: 5.0, wall: '#cfc5b6', roof: '#857d73', pitched: false },
]

// -----------------------------------------------------------------------------
// TREE & PALM COMPONENTS (single shared animation loop for silky mobile FPS!)
// -----------------------------------------------------------------------------
const BroadTree: React.FC<{
  spec: TreeSpec
  evening: boolean
  isMobile: boolean
  registerSway: (el: THREE.Group | null, idx: number) => void
  idx: number
}> = React.memo(({ spec, evening, isMobile, registerSway, idx }) => {
  const baseY = -3.0
  const trunkH = 4.4 * spec.scale
  const leafDark = evening ? '#17291b' : spec.tint
  const leafMid = evening ? '#1f3624' : '#3d6f36'
  const leafSun = evening ? '#253f29' : '#538a45'

  const segs = isMobile ? 10 : 14
  return (
    <group position={[spec.x, baseY, spec.z]} rotation={[0, spec.rot, 0]}>
      <mesh position={[0, trunkH / 2, 0]} castShadow={!isMobile}>
        <cylinderGeometry args={[0.14 * spec.scale, 0.28 * spec.scale, trunkH, 7]} />
        <meshStandardMaterial color={evening ? '#281e16' : '#5e442f'} roughness={0.94} />
      </mesh>
      <group ref={(el) => registerSway(el, idx)} position={[0, trunkH, 0]}>
        <mesh position={[0, 0.9 * spec.scale, 0]} scale={[1.08, 0.88, 1.05]} castShadow={!isMobile}>
          <sphereGeometry args={[1.95 * spec.scale, segs, Math.max(8, segs - 2)]} />
          <meshStandardMaterial color={leafDark} roughness={0.9} />
        </mesh>
        <mesh position={[1.15 * spec.scale, 0.45 * spec.scale, 0.65 * spec.scale]} scale={[1.05, 0.86, 1.0]}>
          <sphereGeometry args={[1.38 * spec.scale, segs - 2, 8]} />
          <meshStandardMaterial color={leafMid} roughness={0.88} />
        </mesh>
        <mesh position={[-1.05 * spec.scale, 0.52 * spec.scale, -0.62 * spec.scale]} scale={[1.0, 0.84, 1.06]}>
          <sphereGeometry args={[1.48 * spec.scale, segs - 2, 8]} />
          <meshStandardMaterial color={leafDark} roughness={0.91} />
        </mesh>
        <mesh position={[0.15 * spec.scale, 1.95 * spec.scale, -0.35 * spec.scale]} scale={[1.06, 0.82, 0.98]}>
          <sphereGeometry args={[1.28 * spec.scale, segs - 2, 8]} />
          <meshStandardMaterial color={leafSun} roughness={0.85} />
        </mesh>
        {!isMobile && (
          <mesh position={[-0.6 * spec.scale, 1.45 * spec.scale, 0.95 * spec.scale]} scale={[1.02, 0.85, 1.04]}>
            <sphereGeometry args={[1.08 * spec.scale, 10, 8]} />
            <meshStandardMaterial color={leafSun} roughness={0.86} />
          </mesh>
        )}
      </group>
    </group>
  )
})

const PalmTree: React.FC<{
  spec: TreeSpec
  evening: boolean
  isMobile: boolean
  registerSway: (el: THREE.Group | null, idx: number) => void
  idx: number
}> = React.memo(({ spec, evening, isMobile, registerSway, idx }) => {
  const baseY = -3.0
  const trunkH = 6.4 * spec.scale
  const frondColor = evening ? '#1a301d' : spec.tint
  const frondTip = evening ? '#162719' : '#4f8543'
  const frondCount = isMobile ? 7 : 9

  return (
    <group position={[spec.x, baseY, spec.z]} rotation={[0, spec.rot, 0]}>
      {/* Slightly curved coastal coconut trunk */}
      <mesh position={[0.14 * spec.scale, trunkH / 2, 0.08 * spec.scale]} castShadow={!isMobile} rotation={[0.03, 0, -0.05]}>
        <cylinderGeometry args={[0.09 * spec.scale, 0.21 * spec.scale, trunkH, 6]} />
        <meshStandardMaterial color={evening ? '#2e241b' : '#6f553e'} roughness={0.94} />
      </mesh>
      <group ref={(el) => registerSway(el, idx)} position={[0.28 * spec.scale, trunkH, 0.16 * spec.scale]}>
        {Array.from({ length: frondCount }, (_, i) => {
          const ang = (i / frondCount) * Math.PI * 2
          const lift = i % 3 === 0 ? 0.28 : i % 3 === 1 ? 0.06 : -0.14
          return (
            <group key={i} rotation={[0, ang, lift]}>
              <mesh position={[0.92 * spec.scale, 0.18 * spec.scale, 0]} rotation={[0, 0, 0.14]}>
                <boxGeometry args={[1.9 * spec.scale, 0.045 * spec.scale, 0.44 * spec.scale]} />
                <meshStandardMaterial color={frondColor} roughness={0.8} />
              </mesh>
              <mesh position={[2.22 * spec.scale, -0.18 * spec.scale, 0]} rotation={[0, 0, -0.52]}>
                <boxGeometry args={[1.5 * spec.scale, 0.035 * spec.scale, 0.30 * spec.scale]} />
                <meshStandardMaterial color={frondTip} roughness={0.78} />
              </mesh>
            </group>
          )
        })}
      </group>
    </group>
  )
})

// -----------------------------------------------------------------------------
// NIDHI SHELTERS GOPIPURA (Large 4-storey cream apartment building to the North)
// -----------------------------------------------------------------------------
const NidhiShelters: React.FC<{ evening: boolean; isMobile: boolean }> = React.memo(({ evening, isMobile }) => {
  const baseY = -3.0
  const w = 26.5
  const d = 17.5
  const h = 12.2
  const wallCol = evening ? '#3d3932' : '#e6decb'
  const trimCol = evening ? '#2f2b26' : '#cfc6b3'
  const winCol = evening ? '#ffd89b' : '#2a3742'
  const winEmissive = evening ? '#ffbe66' : '#000000'
  const winEmInt = evening ? 1.15 : 0

  return (
    <group name="NidhiSheltersGopipura" position={[-1.0, baseY, -25.8]}>
      {/* Main 4-storey cream apartment block */}
      <mesh position={[0, h / 2, 0]} castShadow={!isMobile} receiveShadow={!isMobile}>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={wallCol} roughness={0.88} />
      </mesh>
      {/* Flat roof terrace parapet wall */}
      <mesh position={[0, h + 0.55, d / 2 - 0.2]}>
        <boxGeometry args={[w, 1.1, 0.35]} />
        <meshStandardMaterial color={trimCol} roughness={0.86} />
      </mesh>
      <mesh position={[0, h + 0.55, -d / 2 + 0.2]}>
        <boxGeometry args={[w, 1.1, 0.35]} />
        <meshStandardMaterial color={trimCol} roughness={0.86} />
      </mesh>
      <mesh position={[-w / 2 + 0.2, h + 0.55, 0]}>
        <boxGeometry args={[0.35, 1.1, d]} />
        <meshStandardMaterial color={trimCol} roughness={0.86} />
      </mesh>
      <mesh position={[w / 2 - 0.2, h + 0.55, 0]}>
        <boxGeometry args={[0.35, 1.1, d]} />
        <meshStandardMaterial color={trimCol} roughness={0.86} />
      </mesh>
      {/* Central lift/staircase headroom tower on roof (visible in satellite photo!) */}
      <mesh position={[0.4, h + 1.85, 0.6]} castShadow={!isMobile}>
        <boxGeometry args={[5.4, 3.7, 5.2]} />
        <meshStandardMaterial color={wallCol} roughness={0.86} />
      </mesh>
      <mesh position={[0.4, h + 3.85, 0.6]}>
        <boxGeometry args={[6.0, 0.32, 5.8]} />
        <meshStandardMaterial color={trimCol} roughness={0.85} />
      </mesh>
      {/* Concrete floor ledge bands */}
      {[3.1, 6.1, 9.1].map((ly) => (
        <mesh key={ly} position={[0, ly, d / 2 + 0.09]}>
          <boxGeometry args={[w + 0.2, 0.28, 0.22]} />
          <meshStandardMaterial color={trimCol} roughness={0.84} />
        </mesh>
      ))}
      {/* South-facing window grid (facing our North flats 101 & 104!) */}
      {[1.8, 4.7, 7.7, 10.7].map((wy, r) =>
        [-9.8, -5.8, -1.8, 2.2, 6.2, 10.2].map((wx, c) => {
          const lit = evening && (r + c) % 3 !== 0
          return (
            <mesh key={`${r}_${c}`} position={[wx, wy, d / 2 + 0.06]}>
              <planeGeometry args={[2.1, 1.55]} />
              <meshStandardMaterial
                color={lit ? winCol : evening ? '#1d2530' : '#2d3b46'}
                emissive={lit ? winEmissive : '#000000'}
                emissiveIntensity={lit ? winEmInt : 0}
                roughness={0.25}
              />
            </mesh>
          )
        })
      )}
    </group>
  )
})

// -----------------------------------------------------------------------------
// WESTERN RAILWAY CORRIDOR (3 tracks + sleepers + OHE masts + 2 animated trains)
// -----------------------------------------------------------------------------
const RailwayCorridor: React.FC<{ evening: boolean; isMobile: boolean }> = React.memo(({ evening, isMobile }) => {
  const trainNorthRef = useRef<THREE.Group>(null)
  const trainSouthRef = useRef<THREE.Group>(null)

  const ballastTex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#736c63'
      ctx.fillRect(0, 0, 256, 256)
      let seed = 4242
      const rnd = () => {
        seed = (seed * 16807) % 2147483647
        return (seed - 1) / 2147483646
      }
      for (let i = 0; i < 5500; i++) {
        const x = rnd() * 256
        const y = rnd() * 256
        const sz = 1.5 + rnd() * 3
        ctx.fillStyle =
          i % 3 === 0 ? '#8c8479' : i % 3 === 1 ? '#57524b' : '#9c9284'
        ctx.fillRect(x, y, sz, sz)
      }
      // Subtle concrete sleepers repeating lengthwise
      ctx.fillStyle = 'rgba(56, 52, 48, 0.55)'
      for (let y = 0; y < 256; y += 16) {
        ctx.fillRect(10, y, 236, 5)
      }
    }
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1, 36)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])

  // Gentle realistic passing trains looping smoothly along the corridor
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (trainNorthRef.current) {
      const z = 95 - ((t * 5.2 + 78) % 190)
      trainNorthRef.current.position.z = z
    }
    if (trainSouthRef.current) {
      const z = -95 + ((t * 4.4 + 62) % 190)
      trainSouthRef.current.position.z = z
    }
  })

  const baseY = -2.92
  const trackXs = [-4.8, 0, 4.8]

  return (
    <group
      name="WesternRailwayCorridor"
      position={[-28.5, baseY, 0]}
      rotation={[0, 0.22, 0]} // exact ~12.6° NNW-SSE tilt from satellite screenshot!
    >
      {/* Wide raised ballast gravel bed */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]} receiveShadow>
        <planeGeometry args={[17.5, 210]} />
        <meshStandardMaterial
          map={ballastTex}
          color={evening ? '#3a3632' : '#c9c2b8'}
          roughness={0.96}
        />
      </mesh>

      {/* Low concrete embankment edging */}
      {[-8.8, 8.8].map((ex) => (
        <mesh key={ex} position={[ex, 0.14, 0]}>
          <boxGeometry args={[0.45, 0.28, 210]} />
          <meshStandardMaterial color={evening ? '#2f2d2a' : '#8b8378'} roughness={0.94} />
        </mesh>
      ))}

      {/* 3 parallel broad-gauge tracks (twin steel rails each) */}
      {trackXs.map((tx) => (
        <group key={tx} position={[tx, 0.16, 0]}>
          <mesh position={[-0.84, 0, 0]}>
            <boxGeometry args={[0.1, 0.12, 210]} />
            <meshStandardMaterial color={evening ? '#52565c' : '#8a8e94'} metalness={0.78} roughness={0.35} />
          </mesh>
          <mesh position={[0.84, 0, 0]}>
            <boxGeometry args={[0.1, 0.12, 210]} />
            <meshStandardMaterial color={evening ? '#52565c' : '#8a8e94'} metalness={0.78} roughness={0.35} />
          </mesh>
        </group>
      ))}

      {/* Steel OHE electrification masts & overhead gantry booms */}
      {[-75, -50, -25, 0, 25, 50, 75].map((mz) => (
        <group key={mz} position={[0, 0, mz]}>
          <mesh position={[-8.3, 3.6, 0]}>
            <boxGeometry args={[0.26, 7.2, 0.26]} />
            <meshStandardMaterial color={evening ? '#3a3e42' : '#6f757a'} metalness={0.65} roughness={0.45} />
          </mesh>
          <mesh position={[8.3, 3.6, 0]}>
            <boxGeometry args={[0.26, 7.2, 0.26]} />
            <meshStandardMaterial color={evening ? '#3a3e42' : '#6f757a'} metalness={0.65} roughness={0.45} />
          </mesh>
          <mesh position={[0, 6.9, 0]}>
            <boxGeometry args={[16.9, 0.24, 0.24]} />
            <meshStandardMaterial color={evening ? '#3a3e42' : '#6f757a'} metalness={0.65} roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Train 1 (Inner East track, heading North — cream/white/ochre rake like satellite photo!) */}
      <group ref={trainNorthRef} position={[4.8, 0.24, 0]}>
        {Array.from({ length: 5 }, (_, i) => (
          <group key={i} position={[0, 1.8, (i - 2) * 14.4]}>
            <mesh castShadow={!isMobile}>
              <boxGeometry args={[3.05, 3.3, 13.8]} />
              <meshStandardMaterial color={evening ? '#3c3832' : i === 0 ? '#a85a38' : '#d8ccb2'} roughness={0.55} />
            </mesh>
            {/* Dark roof */}
            <mesh position={[0, 1.72, 0]}>
              <boxGeometry args={[3.0, 0.22, 13.7]} />
              <meshStandardMaterial color="#3c3f44" roughness={0.78} />
            </mesh>
            {/* Coach windows strip */}
            <mesh position={[1.54, 0.35, 0]}>
              <boxGeometry args={[0.04, 0.9, 12.2]} />
              <meshStandardMaterial
                color={evening ? '#ffdca0' : '#26333f'}
                emissive={evening ? '#ffbe66' : '#000000'}
                emissiveIntensity={evening ? 1.2 : 0}
                roughness={0.25}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Train 2 (Center track, heading South — white/blue Western Railway EMU style!) */}
      <group ref={trainSouthRef} position={[0, 0.24, -12]}>
        {Array.from({ length: 4 }, (_, i) => (
          <group key={i} position={[0, 1.8, (i - 1.5) * 14.4]}>
            <mesh castShadow={!isMobile}>
              <boxGeometry args={[3.05, 3.3, 13.8]} />
              <meshStandardMaterial color={evening ? '#363a42' : '#e4e8ec'} roughness={0.48} />
            </mesh>
            <mesh position={[0, -0.55, 0]}>
              <boxGeometry args={[3.09, 0.72, 13.84]} />
              <meshStandardMaterial color={evening ? '#1e2c44' : '#2f5a8c'} roughness={0.52} />
            </mesh>
            <mesh position={[1.54, 0.42, 0]}>
              <boxGeometry args={[0.04, 0.85, 12.2]} />
              <meshStandardMaterial
                color={evening ? '#ffe0a8' : '#202d38'}
                emissive={evening ? '#ffc470' : '#000000'}
                emissiveIntensity={evening ? 1.15 : 0}
                roughness={0.25}
              />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
})

// -----------------------------------------------------------------------------
// PARKED CAR (matching the 2 white/silver cars along the NE lane in satellite photo)
// -----------------------------------------------------------------------------
const ParkedCar: React.FC<{ x: number; z: number; color: string; evening: boolean; rot?: number }> = ({
  x,
  z,
  color,
  evening,
  rot = 0,
}) => (
  <group position={[x, -2.96, z]} rotation={[0, rot, 0]}>
    <mesh position={[0, 0.55, 0]} castShadow>
      <boxGeometry args={[3.9, 0.72, 1.72]} />
      <meshStandardMaterial color={evening ? '#46494f' : color} metalness={0.35} roughness={0.32} />
    </mesh>
    <mesh position={[-0.2, 1.12, 0]} castShadow>
      <boxGeometry args={[2.1, 0.56, 1.5]} />
      <meshStandardMaterial color={evening ? '#202630' : '#35424e'} metalness={0.25} roughness={0.2} />
    </mesh>
    {[-1.2, 1.2].map((wx) =>
      [-0.86, 0.86].map((wz) => (
        <mesh key={`${wx}_${wz}`} position={[wx, 0.28, wz]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.3, 0.3, 0.2, 12]} />
          <meshStandardMaterial color="#1a1c1e" roughness={0.85} />
        </mesh>
      ))
    )}
  </group>
)

// -----------------------------------------------------------------------------
// MAIN SURROUNDINGS COMPONENT
// -----------------------------------------------------------------------------
export const Surroundings: React.FC<{ mood: Mood; isMobile?: boolean }> = React.memo(({ mood, isMobile = false }) => {
  const evening = mood === 'evening'
  const swayRefs = useRef<Array<THREE.Group | null>>([])
  const registerSway = useMemo(
    () => (el: THREE.Group | null, idx: number) => {
      swayRefs.current[idx] = el
    },
    []
  )

  // Single batched wind sway loop for all trees (replaces 33 separate useFrame hooks!)
  const swayTickRef = useRef(0)
  useFrame(({ clock }) => {
    if (isMobile) {
      swayTickRef.current = (swayTickRef.current + 1) & 1
      if (swayTickRef.current !== 0) return
    }
    const t = clock.elapsedTime
    for (let i = 0; i < TREES.length; i++) {
      const grp = swayRefs.current[i]
      if (!grp) continue
      const spec = TREES[i]
      if (spec.kind === 'palm') {
        grp.rotation.z = Math.sin(t * 0.85 + spec.rot * 2.5) * 0.022
        grp.rotation.x = Math.cos(t * 0.62 + spec.rot) * 0.014
      } else {
        grp.rotation.z = Math.sin(t * 0.72 + spec.rot * 3) * 0.012
      }
    }
  })

  // Realistic Malyan coastal sandy-earth + scrub grass ground texture
  const groundTex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#92826c'
      ctx.fillRect(0, 0, 256, 256)
      let seed = 1337
      const rnd = () => {
        seed = (seed * 16807) % 2147483647
        return (seed - 1) / 2147483646
      }
      for (let i = 0; i < 5500; i++) {
        const x = rnd() * 256
        const y = rnd() * 256
        const sz = 2 + rnd() * 6
        ctx.fillStyle =
          i % 4 === 0
            ? 'rgba(110, 128, 82, 0.24)'
            : i % 4 === 1
              ? 'rgba(162, 145, 118, 0.22)'
              : i % 4 === 2
                ? 'rgba(98, 86, 70, 0.20)'
                : 'rgba(128, 140, 96, 0.18)'
        ctx.fillRect(x, y, sz, sz)
      }
    }
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(24, 24)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])

  return (
    <group name="DahanuSiteSurroundings">
      {/* Expansive warm coastal earth & scrub ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.0, 0]} receiveShadow>
        <circleGeometry args={[140, 48]} />
        <meshStandardMaterial
          map={groundTex}
          color={evening ? '#2e2c28' : '#d5ccb8'}
          roughness={0.96}
          metalness={0}
        />
      </mesh>

      {/* East-West access lane running between our plot & Nidhi Shelters */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[14, -2.975, -13.8]} receiveShadow>
        <planeGeometry args={[56, 5.4]} />
        <meshStandardMaterial color={evening ? '#282623' : '#9c9284'} roughness={0.92} />
      </mesh>

      {/* Cleared sandy-concrete compound apron directly beneath our new building */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.97, 0]} receiveShadow>
        <planeGeometry args={[22.5, 24.0]} />
        <meshStandardMaterial color={evening ? '#2b2926' : '#c4b8a6'} roughness={0.92} />
      </mesh>

      {/* Green grass patch under the dense East mango grove */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[22, -2.98, 4]} receiveShadow>
        <planeGeometry args={[20, 22]} />
        <meshStandardMaterial color={evening ? '#1e281d' : '#657a4f'} roughness={0.96} />
      </mesh>

      {/* Low cream compound boundary wall enclosing our plot */}
      {[
        { p: [-4.5, -2.35, -11.9] as [number, number, number], s: [13.5, 1.3, 0.32] as [number, number, number] },
        { p: [8.0, -2.35, -11.9] as [number, number, number], s: [6.5, 1.3, 0.32] as [number, number, number] }, // gate gap at x=2.2..4.8
        { p: [0, -2.35, 12.1] as [number, number, number], s: [22.6, 1.3, 0.32] as [number, number, number] },
        { p: [-11.3, -2.35, 0.1] as [number, number, number], s: [0.32, 1.3, 24.0] as [number, number, number] },
        { p: [11.3, -2.35, 0.1] as [number, number, number], s: [0.32, 1.3, 24.0] as [number, number, number] },
      ].map((w, i) => (
        <mesh key={i} position={w.p} castShadow receiveShadow>
          <boxGeometry args={w.s} />
          <meshStandardMaterial color={evening ? '#3a3731' : '#dfd7c8'} roughness={0.88} />
        </mesh>
      ))}

      {/* Concrete stilt columns anchoring our 1st floor on the plot */}
      {[-7.2, -3.2, 3.2, 7.2].map((cx) =>
        [-8.0, -2.0, 4.0, 9.2].map((cz) => (
          <mesh key={`${cx}_${cz}`} position={[cx, -1.5, cz]} castShadow receiveShadow>
            <boxGeometry args={[0.42, 3.0, 0.42]} />
            <meshStandardMaterial color={evening ? '#2d2d2e' : '#8d8e8a'} roughness={0.85} />
          </mesh>
        ))
      )}

      {/* Nidhi Shelters Gopipura (real 4-storey apartment directly North) */}
      <NidhiShelters evening={evening} isMobile={isMobile} />

      {/* Western Railway multi-track corridor with OHE gantries & passing trains */}
      <RailwayCorridor evening={evening} isMobile={isMobile} />

      {/* Two parked white/silver cars on the NE access lane */}
      <ParkedCar x={18.8} z={-13.2} color="#eceef0" evening={evening} rot={0.04} />
      <ParkedCar x={26.2} z={-13.1} color="#d6dce2" evening={evening} rot={-0.02} />

      {/* Neighboring Dahanu houses around East, South, and Far West */}
      {NEIGHBOR_HOUSES.map((nh, i) => (
        <group key={i} position={[nh.x, -3.0, nh.z]}>
          <mesh position={[0, nh.h / 2, 0]} castShadow={!isMobile} receiveShadow={!isMobile}>
            <boxGeometry args={[nh.w, nh.h, nh.d]} />
            <meshStandardMaterial color={evening ? '#36322d' : nh.wall} roughness={0.88} />
          </mesh>
          {nh.pitched ? (
            <mesh
              position={[0, nh.h + 0.95, 0]}
              rotation={[0, Math.PI / 4, 0]}
              scale={[nh.w / 10, 1, nh.d / 10]}
              castShadow={!isMobile}
            >
              <coneGeometry args={[7.2, 2.1, 4]} />
              <meshStandardMaterial color={evening ? '#2e241f' : nh.roof} roughness={0.86} />
            </mesh>
          ) : (
            <mesh position={[0, nh.h + 0.25, 0]}>
              <boxGeometry args={[nh.w + 0.3, 0.5, nh.d + 0.3]} />
              <meshStandardMaterial color={evening ? '#2b2926' : nh.roof} roughness={0.9} />
            </mesh>
          )}
        </group>
      ))}

      {/* Tropical broadleaf trees & coconut palms matching satellite layout */}
      {TREES.map((tr, i) =>
        tr.kind === 'palm' ? (
          <PalmTree key={i} idx={i} spec={tr} evening={evening} isMobile={isMobile} registerSway={registerSway} />
        ) : (
          <BroadTree key={i} idx={i} spec={tr} evening={evening} isMobile={isMobile} registerSway={registerSway} />
        )
      )}
    </group>
  )
})
