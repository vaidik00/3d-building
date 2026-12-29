import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  ContactShadows,
  Environment,
  Html,
  Lightformer,
  OrbitControls,
  Sky,
  useGLTF,
  useProgress,
} from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import {
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  Footprints,
  HelpCircle,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sun,
  Sunrise,
  X,
} from 'lucide-react'
import { Surroundings } from './Surroundings'
import { PanoramaViewer } from './PanoramaViewer'
import { FloorHitVolume, TerraceRoof } from './BuildingExtras'

// -----------------------------------------------------------------------------
// TYPES & CONSTANTS
// -----------------------------------------------------------------------------
type LightingMood = 'golden' | 'day' | 'evening'
type NavMode = 'orbit' | 'walk'

interface Viewpoint {
  id: string
  group?: string
  label: string
  subtitle: string
  pos: [number, number, number]
  target: [number, number, number]
  cutaway: boolean
  fov: number
}

interface TourStop {
  t: number
  pos: [number, number, number]
  target: [number, number, number]
  room: string
  flat: string
}

interface MetaLight {
  name: string
  type: string
  pos: [number, number, number]
  energy: number
  color: [number, number, number]
  size: number
}

interface SceneMeta {
  lights: MetaLight[]
  viewpoints: Viewpoint[]
  tour: TourStop[]
  tourDurationSec?: number
}

const MODEL_URL = './models/first_floor_premium.glb'
const META_URL = './models/first_floor_meta.json'

const CEILING_PREFIXES = [
  'CeilSlab',
  'Ceil_',
  'Cove_',
  'DLTrim_',
  'DLGlow_',
  'Lobby_DL_',
  'Chandelier',
  'ChRod_',
  'LinBar_',
  'LinGlow_',
  'LinWire_',
  'Glob',
  'Fan',
]

function isCeilingObject(name: string): boolean {
  return CEILING_PREFIXES.some((p) => name.startsWith(p))
}

const MOODS: Record<
  LightingMood,
  {
    label: string
    sunPos: [number, number, number]
    sunColor: string
    sunIntensity: number
    hemiSky: string
    hemiGround: string
    hemiIntensity: number
    envIntensity: number
    interiorMult: number
    emissiveMult: number
    exposure: number
    bg: string
    skyTurbidity: number
    skyRayleigh: number
    fogColor: string
  }
> = {
  golden: {
    label: 'Golden Hour',
    // Real Dahanu (19.99°N, 72.75°E) late-afternoon Arabian Sea sun from West-Southwest!
    sunPos: [-34, 14, 12],
    sunColor: '#ffdcb0',
    sunIntensity: 3.1,
    hemiSky: '#bfd2e8',
    hemiGround: '#a89074',
    hemiIntensity: 0.54,
    envIntensity: 0.85,
    interiorMult: 0.82,
    emissiveMult: 1.95,
    exposure: 0.96,
    bg: '#c8d6e3',
    skyTurbidity: 4.8,
    skyRayleigh: 1.5,
    fogColor: '#d9d4c7',
  },
  day: {
    label: 'Bright Day',
    sunPos: [6, 38, 12],
    sunColor: '#fff8ec',
    sunIntensity: 3.3,
    hemiSky: '#d4e8ff',
    hemiGround: '#b8aa98',
    hemiIntensity: 0.66,
    envIntensity: 0.92,
    interiorMult: 0.55,
    emissiveMult: 1.05,
    exposure: 0.93,
    bg: '#cfe2f5',
    skyTurbidity: 2.4,
    skyRayleigh: 1.0,
    fogColor: '#dce6f0',
  },
  evening: {
    label: 'Warm Evening',
    sunPos: [-28, 6, -16],
    sunColor: '#7a92c4',
    sunIntensity: 0.55,
    hemiSky: '#243554',
    hemiGround: '#2e241b',
    hemiIntensity: 0.38,
    envIntensity: 0.32,
    interiorMult: 2.05,
    emissiveMult: 3.2,
    exposure: 1.12,
    bg: '#0d1526',
    skyTurbidity: 10,
    skyRayleigh: 0.3,
    fogColor: '#121a2d',
  },
}

// -----------------------------------------------------------------------------
// ERROR BOUNDARY
// -----------------------------------------------------------------------------
class ViewerErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'WebGL error' }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-zinc-950 p-6 text-zinc-200">
          <div className="max-w-md rounded-2xl border border-amber-400/20 bg-zinc-900/90 p-6 text-center">
            <h2 className="text-lg font-semibold text-amber-300">3D Viewer Unavailable</h2>
            <p className="mt-2 text-sm text-zinc-400">{this.state.message}</p>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// -----------------------------------------------------------------------------
// GLB MODEL WITH PHOTOREALISTIC PBR UPGRADE PASS
// -----------------------------------------------------------------------------
const TINY_SHADOW_SUBSTRS = [
  '_leg',
  '_pil',
  '_apil',
  '_book',
  '_vase',
  '_lf',
  '_hdl',
  '_seam',
  '_fau',
  '_cl_',
  '_lbase',
  '_lshd',
  '_wire',
  'DLTrim_',
  'DLGlow_',
  'FanBlade',
  'LinWire',
  'ChRod',
  'GlobWire',
  'Crt',
  'Curtain',
]

function isSmallClutter(name: string): boolean {
  return TINY_SHADOW_SUBSTRS.some((s) => name.includes(s))
}

function detectIsMobile(): boolean {
  if (typeof window === 'undefined') return false
  return window.innerWidth < 768 || (navigator.maxTouchPoints > 1 && window.innerWidth < 1024)
}

const LuxuryFirstFloorModel: React.FC<{
  showCeiling: boolean
  emissiveMult: number
  activeFloor: 1 | 2 | 3
  viewScope: 'building' | 'floor' | 'room'
  hoveredFloor: 1 | 2 | 3 | null
  onHoverFloor: (f: 1 | 2 | 3 | null) => void
  onSelectFloor: (f: 1 | 2 | 3) => void
  evening: boolean
  isMobile: boolean
}> = React.memo(({
  showCeiling,
  emissiveMult,
  activeFloor,
  viewScope,
  hoveredFloor,
  onHoverFloor,
  onSelectFloor,
  evening,
  isMobile,
}) => {
  const { scene } = useGLTF(MODEL_URL)
  const emissiveMatsRef = useRef<Array<{ mat: THREE.MeshStandardMaterial; base: number }>>([])
  const ceilingObjsRef = useRef<THREE.Object3D[]>([])
  const extraFloorsRef = useRef<{ f2: THREE.Group; f3: THREE.Group } | null>(null)
  const [upgraded, setUpgraded] = useState(false)

  useEffect(() => {
    const emList: Array<{ mat: THREE.MeshStandardMaterial; base: number }> = []
    const ceilList: THREE.Object3D[] = []
    const processedMats = new Set<string>()

    scene.traverse((obj) => {
      if (isCeilingObject(obj.name)) {
        ceilList.push(obj)
      }
      if (!(obj instanceof THREE.Mesh)) return

      const rawMat = obj.material as THREE.MeshStandardMaterial
      if (!rawMat) return
      const mname = rawMat.name || ''

      // Selective shadows for crisp depth + silky FPS
      const isGlass = mname.startsWith('Glass_') || mname.startsWith('Sheer_')
      const isLED = mname.startsWith('LED_')
      const isRugOrFloor =
        obj.name.startsWith('Fl_') ||
        obj.name.startsWith('Lobby_Floor') ||
        obj.name.startsWith('FloorSlab') ||
        obj.name.includes('Rug')
      const isClutter = isSmallClutter(obj.name)

      obj.castShadow = !isGlass && !isLED && !isRugOrFloor && !isClutter && !obj.name.startsWith('BalDeck')
      obj.receiveShadow = !isLED && !isClutter

      if (processedMats.has(mname)) return
      processedMats.add(mname)
      const aniso = isMobile ? 2 : 8

      // Upgrade PBR properties to closely match Blender Cycles sheen/clearcoat/glass
      if (
        mname === 'Floor_104' ||
        mname === 'Lobby_Marble' ||
        mname === 'Stair_Marble' ||
        mname === 'Counter_White' ||
        mname === 'Counter_104' ||
        mname === 'Pan_104' ||
        mname === 'Counter_Dark'
      ) {
        const pm = new THREE.MeshPhysicalMaterial({
          name: mname,
          map: rawMat.map,
          normalMap: rawMat.normalMap,
          normalScale: new THREE.Vector2(0.22, 0.22),
          color: rawMat.color,
          roughness: mname === 'Floor_104' || mname === 'Counter_104' ? 0.11 : 0.16,
          metalness: 0.0,
          clearcoat: 0.72,
          clearcoatRoughness: 0.09,
          envMapIntensity: 1.25,
        })
        if (pm.map) {
          pm.map.colorSpace = THREE.SRGBColorSpace
          pm.map.anisotropy = aniso
        }
        if (pm.normalMap) pm.normalMap.anisotropy = aniso
        replaceMaterialInScene(scene, mname, pm)
      } else if (
        mname.startsWith('Floor_10') ||
        mname.startsWith('Wood_') ||
        mname.startsWith('Cab_') ||
        mname.startsWith('Door_') ||
        mname === 'Pan_102' ||
        mname === 'Bath_Wall_Tile'
      ) {
        const isTile = mname.startsWith('Floor_10') || mname === 'Bath_Wall_Tile'
        const pm = new THREE.MeshPhysicalMaterial({
          name: mname,
          map: rawMat.map,
          normalMap: rawMat.normalMap,
          normalScale: new THREE.Vector2(isTile ? 0.28 : 0.30, isTile ? 0.28 : 0.30),
          color: rawMat.color,
          roughness: rawMat.roughness,
          metalness: mname === 'Cab_103' ? 0.18 : 0.0,
          clearcoat: isMobile ? 0 : isTile ? 0.36 : 0.24,
          clearcoatRoughness: 0.2,
          envMapIntensity: 0.85,
        })
        if (pm.map) {
          pm.map.colorSpace = THREE.SRGBColorSpace
          pm.map.anisotropy = aniso
        }
        if (pm.normalMap) pm.normalMap.anisotropy = aniso
        replaceMaterialInScene(scene, mname, pm)
      } else if (mname === 'Glass_Window' || mname === 'Glass_Railing' || mname === 'Glass_Shower') {
        const op = mname === 'Glass_Window' ? 0.14 : mname === 'Glass_Railing' ? 0.22 : 0.18
        const pm = new THREE.MeshPhysicalMaterial({
          name: mname,
          color: new THREE.Color('#dff2f7'),
          roughness: 0.04,
          metalness: 0.05,
          transparent: true,
          opacity: op,
          depthWrite: false,
          side: THREE.DoubleSide,
          envMapIntensity: 1.65,
          reflectivity: 0.9,
        })
        replaceMaterialInScene(scene, mname, pm)
      } else if (mname === 'Sheer_Common') {
        rawMat.transparent = true
        rawMat.opacity = 0.56
        rawMat.depthWrite = false
        rawMat.side = THREE.DoubleSide
        rawMat.roughness = 0.85
        rawMat.envMapIntensity = 0.4
      } else if (mname.startsWith('Fab_') || mname.startsWith('Drp_') || mname.startsWith('Acc_')) {
        const isLuxFab = mname.endsWith('_104')
        const sheenTint =
          mname.endsWith('_104') ? '#b6dbe2' : mname.endsWith('_101') ? '#dce7e2' : mname.endsWith('_102') ? '#e8c499' : '#c4ccd6'
        const pm = new THREE.MeshPhysicalMaterial({
          name: mname,
          map: rawMat.map,
          normalMap: rawMat.normalMap,
          normalScale: new THREE.Vector2(isLuxFab ? 0.18 : 0.22, isLuxFab ? 0.18 : 0.22),
          color: rawMat.color,
          roughness: isLuxFab ? 0.68 : 0.84,
          metalness: 0.0,
          sheen: isLuxFab ? 0.85 : 0.52,
          sheenRoughness: isLuxFab ? 0.42 : 0.65,
          sheenColor: new THREE.Color(sheenTint),
          envMapIntensity: isLuxFab ? 0.62 : 0.42,
          side: mname.startsWith('Drp_') ? THREE.DoubleSide : THREE.FrontSide,
        })
        if (pm.map) {
          pm.map.colorSpace = THREE.SRGBColorSpace
          pm.map.anisotropy = aniso
        }
        if (pm.normalMap) pm.normalMap.anisotropy = aniso
        replaceMaterialInScene(scene, mname, pm)
      } else if (mname.startsWith('Rug_')) {
        if (rawMat.map) {
          rawMat.map.colorSpace = THREE.SRGBColorSpace
          rawMat.map.anisotropy = aniso
        }
        if (rawMat.normalMap) {
          rawMat.normalMap.anisotropy = aniso
          rawMat.normalScale.set(0.6, 0.6)
        }
        rawMat.roughness = 0.96
        rawMat.envMapIntensity = 0.25
        rawMat.needsUpdate = true
      } else if (mname.startsWith('Art_')) {
        if (rawMat.map) {
          rawMat.map.colorSpace = THREE.SRGBColorSpace
          rawMat.map.anisotropy = aniso
        }
        rawMat.roughness = 0.42
        rawMat.envMapIntensity = 0.55
        rawMat.needsUpdate = true
      } else if (
        mname === 'Brass_Brushed' ||
        mname === 'Steel_Brushed' ||
        mname === 'Lift_Door' ||
        mname === 'Mirror' ||
        mname === 'Frame_Dark' ||
        mname === 'Metal_Black'
      ) {
        if (mname === 'Lift_Door') {
          rawMat.color.set('#dce2e8')
          rawMat.metalness = 0.72
          rawMat.roughness = 0.28
          rawMat.envMapIntensity = 2.1
        } else {
          rawMat.envMapIntensity = mname === 'Mirror' ? 1.85 : 1.45
        }
        rawMat.needsUpdate = true
      } else if (mname.startsWith('LED_')) {
        const base =
          mname === 'LED_Warm' ? 2.1 : mname === 'LED_Cove' ? 1.65 : mname === 'LED_Cool' ? 0.65 : 2.0
        rawMat.toneMapped = mname === 'LED_Cool'
        rawMat.emissiveIntensity = base * emissiveMult
        emList.push({ mat: rawMat, base })
      } else if (rawMat.map) {
        rawMat.map.colorSpace = THREE.SRGBColorSpace
        rawMat.map.anisotropy = isMobile ? 1 : 4
        rawMat.envMapIntensity = 0.45
      }
    })

    // Collect emissive materials cleanly (after possible replacements)
    emissiveMatsRef.current = emList
    ceilingObjsRef.current = ceilList
    // Clone upgraded typical floor for 2nd & 3rd floors (shares GPU geometries/textures — 0 extra download!)
    if (!extraFloorsRef.current) {
      const f2 = scene.clone(true)
      const f3 = scene.clone(true)
      // On mobile, only let outer structure/walls/slabs cast shadows on cloned upper floors
      if (isMobile) {
        const stripSmallShadows = (root: THREE.Object3D) => {
          root.traverse((o) => {
            if (o instanceof THREE.Mesh && !o.name.startsWith('W') && !o.name.startsWith('FloorSlab') && !o.name.startsWith('Bal')) {
              o.castShadow = false
            }
          })
        }
        stripSmallShadows(f2)
        stripSmallShadows(f3)
      }
      extraFloorsRef.current = { f2, f3 }
    }
    setUpgraded(true)
  }, [scene, isMobile])

  useEffect(() => {
    const keepCeil = viewScope === 'building' ? true : showCeiling
    for (const o of ceilingObjsRef.current) {
      o.visible = keepCeil
    }
  }, [showCeiling, viewScope])

  useEffect(() => {
    for (const item of emissiveMatsRef.current) {
      item.mat.emissiveIntensity = item.base * emissiveMult
      item.mat.needsUpdate = true
    }
  }, [emissiveMult])

  const showF2 = viewScope === 'building' || activeFloor >= 2
  const showF3 = viewScope === 'building' || activeFloor >= 3

  // Hide ceiling on the currently inspected floor only when Cutaway is toggled
  useEffect(() => {
    if (!extraFloorsRef.current) return
    const f2Ceil = viewScope === 'building' || activeFloor > 2 ? true : showCeiling
    const f3Ceil = viewScope === 'building' ? true : showCeiling
    extraFloorsRef.current.f2.traverse((o) => {
      if (isCeilingObject(o.name)) o.visible = f2Ceil
    })
    extraFloorsRef.current.f3.traverse((o) => {
      if (isCeilingObject(o.name)) o.visible = f3Ceil
    })
    if (activeFloor > 1) {
      for (const o of ceilingObjsRef.current) o.visible = true
    }
  }, [activeFloor, showCeiling, viewScope, upgraded])

  return (
    <group name="UnifiedBuilding">
      {/* 1st Floor (Flats 101–104) */}
      <primitive object={scene} />

      {/* 2nd Floor (Flats 201–204) */}
      {extraFloorsRef.current && showF2 && (
        <primitive object={extraFloorsRef.current.f2} position={[0, 3.0, 0]} />
      )}

      {/* 3rd Floor (Flats 301–304) */}
      {extraFloorsRef.current && showF3 && (
        <primitive object={extraFloorsRef.current.f3} position={[0, 6.0, 0]} />
      )}

      {/* Terrace Roof + Parapet + Stair Mumty + Lift Room + OHT */}
      <TerraceRoof visible={viewScope === 'building'} evening={evening} />

      {/* Clickable floor hit volumes in Building View (mouse & touchscreen!) */}
      {viewScope === 'building' &&
        ([1, 2, 3] as const).map((fl) => (
          <FloorHitVolume
            key={fl}
            floor={fl}
            hovered={hoveredFloor === fl}
            onHover={onHoverFloor}
            onSelect={onSelectFloor}
          />
        ))}
    </group>
  )
})

function replaceMaterialInScene(root: THREE.Object3D, matName: string, newMat: THREE.Material) {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material && (o.material as THREE.Material).name === matName) {
      o.material = newMat
    }
  })
}

useGLTF.preload(MODEL_URL)

// -----------------------------------------------------------------------------
// CAMERA CONTROLLER: Auto Tour Spline + Smooth Viewpoint Fly-To + Free Walk
// -----------------------------------------------------------------------------
const CameraController: React.FC<{
  meta: SceneMeta | null
  navMode: NavMode
  tourPlaying: boolean
  tourProgressRef: React.MutableRefObject<number>
  tourSpeed: number
  onTourFrameDom: (p: number) => void
  onTourStopChange: (stop: { room: string; flat: string } | null) => void
  flyTarget: Viewpoint | null
  onFlyDone: () => void
  walkMoveRef: React.MutableRefObject<{ fwd: number; right: number; sprint: boolean }>
  yOffset: number
  isMobile: boolean
}> = ({
  meta,
  navMode,
  tourPlaying,
  tourProgressRef,
  tourSpeed,
  onTourFrameDom,
  onTourStopChange,
  flyTarget,
  onFlyDone,
  walkMoveRef,
  yOffset,
  isMobile,
}) => {
  const { camera, gl } = useThree()
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const flyRef = useRef<{
    active: boolean
    fromPos: THREE.Vector3
    toPos: THREE.Vector3
    fromTgt: THREE.Vector3
    toTgt: THREE.Vector3
    fromFov: number
    toFov: number
    t: number
  } | null>(null)
  const yawRef = useRef(Math.PI)
  const pitchRef = useRef(0)
  const draggingRef = useRef(false)
  const lastMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const lastStopRef = useRef<string>('')
  // Pre-allocated scratch vectors to eliminate GC pauses during 60 FPS tour/walk!
  const tmpA = useMemo(() => new THREE.Vector3(), [])
  const tmpB = useMemo(() => new THREE.Vector3(), [])
  const tmpC = useMemo(() => new THREE.Vector3(), [])
  const tmpPos = useMemo(() => new THREE.Vector3(), [])
  const tmpTgt = useMemo(() => new THREE.Vector3(), [])
  const tmpFwd = useMemo(() => new THREE.Vector3(), [])
  const tmpStr = useMemo(() => new THREE.Vector3(), [])
  const tmpEul = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), [])

  // Sample exact collision-free piecewise path with gentle look-ahead smoothing
  // so camera glides like a real cinema gimbal through every doorway & room.
  const sampleTour = (normT: number) => {
    const stops = meta?.tour
    if (!stops || stops.length < 2) return null
    const tt = THREE.MathUtils.clamp(normT, 0, 1)
    let idx = stops.length - 2
    for (let i = 0; i < stops.length - 1; i++) {
      if (tt >= stops[i].t && tt <= stops[i + 1].t) {
        idx = i
        break
      }
    }
    const a = stops[idx]
    const b = stops[idx + 1]
    const c = stops[Math.min(idx + 2, stops.length - 1)]
    const span = Math.max(b.t - a.t, 1e-5)
    const u = THREE.MathUtils.clamp((tt - a.t) / span, 0, 1)
    const posEase = u * 0.65 + (u * u * (3 - 2 * u)) * 0.35
    tmpA.set(a.pos[0], a.pos[1], a.pos[2])
    tmpB.set(b.pos[0], b.pos[1], b.pos[2])
    tmpPos.lerpVectors(tmpA, tmpB, posEase)
    tmpPos.y += yOffset
    const tgtEase = u * u * (3 - 2 * u)
    tmpA.set(a.target[0], a.target[1], a.target[2])
    tmpB.set(b.target[0], b.target[1], b.target[2])
    tmpC.set(c.target[0], c.target[1], c.target[2])
    tmpTgt.lerpVectors(tmpA, tmpB, tgtEase).lerp(tmpC, tgtEase * 0.22)
    tmpTgt.y += yOffset
    return { pos: tmpPos, tgt: tmpTgt, stop: a }
  }

  // Trigger crisp transition when user clicks a viewpoint button (snap instantaneously across walls!)
  useEffect(() => {
    if (!flyTarget) return
    const pCam = camera as THREE.PerspectiveCamera
    const toPos = new THREE.Vector3(...flyTarget.pos)
    const toTgt = new THREE.Vector3(...flyTarget.target)
    const dist = camera.position.distanceTo(toPos)
    if (dist > 2.2) {
      // Instant clean cut between rooms/cutaway (never flies through walls!)
      camera.position.copy(toPos)
      if (controlsRef.current) {
        controlsRef.current.target.copy(toTgt)
        controlsRef.current.update()
      } else {
        camera.lookAt(toTgt)
      }
      pCam.fov = flyTarget.fov
      pCam.updateProjectionMatrix()
      flyRef.current = null
      onFlyDone()
      return
    }
    const curTgt = controlsRef.current
      ? controlsRef.current.target.clone()
      : new THREE.Vector3(0, 1.2, 0)
    flyRef.current = {
      active: true,
      fromPos: camera.position.clone(),
      toPos,
      fromTgt: curTgt,
      toTgt,
      fromFov: pCam.fov,
      toFov: flyTarget.fov,
      t: 0,
    }
  }, [flyTarget, camera, onFlyDone])

  // Initialize yaw/pitch when switching into Free Walk mode
  useEffect(() => {
    if (navMode !== 'walk') return
    const dir = new THREE.Vector3()
    camera.getWorldDirection(dir)
    yawRef.current = Math.atan2(-dir.x, -dir.z)
    pitchRef.current = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95))
    // Keep camera at realistic eye height on the active floor if coming from high cutaway
    const eyeY = 1.56 + yOffset
    if (camera.position.y > eyeY + 0.9 || camera.position.y < yOffset + 0.6) {
      camera.position.set(0, eyeY, 2.24)
      yawRef.current = Math.PI
      pitchRef.current = -0.04
    }
    const pCam = camera as THREE.PerspectiveCamera
    pCam.fov = 62
    pCam.updateProjectionMatrix()
  }, [navMode, camera, yOffset])

  // Mouse/touch drag-to-look & WASD keyboard listeners for Free Walk
  useEffect(() => {
    const dom = gl.domElement
    const onDown = (e: PointerEvent) => {
      if (navMode !== 'walk') return
      draggingRef.current = true
      lastMouseRef.current = { x: e.clientX, y: e.clientY }
    }
    const onMove = (e: PointerEvent) => {
      if (navMode !== 'walk' || !draggingRef.current) return
      const dx = e.clientX - lastMouseRef.current.x
      const dy = e.clientY - lastMouseRef.current.y
      lastMouseRef.current = { x: e.clientX, y: e.clientY }
      yawRef.current -= dx * 0.004
      pitchRef.current = THREE.MathUtils.clamp(pitchRef.current - dy * 0.0035, -0.75, 0.75)
    }
    const onUp = () => {
      draggingRef.current = false
    }
    const keys = new Set<string>()
    const updateKeys = () => {
      let fwd = 0
      let right = 0
      if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1
      if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1
      if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1
      if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1
      walkMoveRef.current = {
        fwd,
        right,
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
        keys.add(e.code)
        updateKeys()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code)
      updateKeys()
    }
    dom.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      dom.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [gl, navMode, walkMoveRef])

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const pCam = camera as THREE.PerspectiveCamera

    // 1. Slow, silky-smooth Auto Tour glide (zero React re-renders per frame!)
    if (tourPlaying && meta?.tour?.length) {
      const tourDur = (meta.tourDurationSec || 130.0) * 1.5 // calm ~3:15 pace
      let next = tourProgressRef.current + (dt * tourSpeed) / tourDur
      if (next >= 1.0) next = 0.0
      tourProgressRef.current = next
      onTourFrameDom(next)

      const sample = sampleTour(next)
      if (!sample) return
      const kPos = 1 - Math.exp(-dt * 4.8)
      const kTgt = 1 - Math.exp(-dt * 2.8)
      camera.position.lerp(sample.pos, kPos)
      if (controlsRef.current) {
        controlsRef.current.target.lerp(sample.tgt, kTgt)
        controlsRef.current.update()
      } else {
        camera.lookAt(sample.tgt)
      }
      if (Math.abs(pCam.fov - 63) > 0.15) {
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 63, 0.08)
        pCam.updateProjectionMatrix()
      }
      const key = `${sample.stop.flat}|${sample.stop.room}`
      if (lastStopRef.current !== key) {
        lastStopRef.current = key
        onTourStopChange({ room: sample.stop.room, flat: sample.stop.flat })
      }
      return
    }

    // 2. Smooth viewpoint fly-to
    if (flyRef.current?.active) {
      const f = flyRef.current
      f.t = Math.min(1, f.t + dt * 1.45)
      const e = 1 - Math.pow(1 - f.t, 3) // cubic ease-out
      camera.position.lerpVectors(f.fromPos, f.toPos, e)
      if (controlsRef.current) {
        controlsRef.current.target.lerpVectors(f.fromTgt, f.toTgt, e)
        controlsRef.current.update()
      } else {
        camera.lookAt(f.toTgt)
      }
      pCam.fov = THREE.MathUtils.lerp(f.fromFov, f.toFov, e)
      pCam.updateProjectionMatrix()
      if (f.t >= 1) {
        f.active = false
        onFlyDone()
      }
      return
    }

    // 3. Free Walk FPS controls (zero per-frame allocations)
    if (navMode === 'walk') {
      tmpEul.set(pitchRef.current, yawRef.current, 0, 'YXZ')
      camera.quaternion.setFromEuler(tmpEul)
      const { fwd, right, sprint } = walkMoveRef.current
      if (fwd !== 0 || right !== 0) {
        const speed = (sprint ? 4.4 : 2.3) * dt
        tmpEul.set(0, yawRef.current, 0, 'YXZ')
        tmpFwd.set(0, 0, -1).applyEuler(tmpEul)
        tmpStr.set(1, 0, 0).applyEuler(tmpEul)
        camera.position.addScaledVector(tmpFwd, fwd * speed)
        camera.position.addScaledVector(tmpStr, right * speed)
        camera.position.x = THREE.MathUtils.clamp(camera.position.x, -9.8, 9.8)
        camera.position.z = THREE.MathUtils.clamp(camera.position.z, -10.5, 10.2)
        camera.position.y = 1.54 + yOffset
      }
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enabled={navMode === 'orbit' && !tourPlaying}
      enableDamping
      dampingFactor={isMobile ? 0.075 : 0.055}
      rotateSpeed={isMobile ? 0.65 : 0.78}
      zoomSpeed={isMobile ? 0.85 : 0.9}
      panSpeed={isMobile ? 0.75 : 0.9}
      maxPolarAngle={Math.PI * 0.52}
      minDistance={0.8}
      maxDistance={64}
      target={[0, 1.4, -2.1]}
    />
  )
}

// -----------------------------------------------------------------------------
// LIGHTING & ENVIRONMENT RIG (smart light culling for blazing mobile FPS!)
// -----------------------------------------------------------------------------
const FLOOR_BOUNCE_LIGHTS: Array<{ name: string; pos: [number, number, number] }> = [
  { name: 'Q_101', pos: [4.6, 2.2, -4.4] },
  { name: 'Q_104', pos: [-4.6, 2.2, -4.4] },
  { name: 'Q_102', pos: [4.6, 2.2, 4.4] },
  { name: 'Q_103', pos: [-4.6, 2.2, 4.4] },
]

const LightingRig: React.FC<{
  mood: LightingMood
  meta: SceneMeta | null
  showCeiling: boolean
  yOffset: number
  viewScope: 'building' | 'floor' | 'room'
  isMobile: boolean
  activeGroup: string
}> = React.memo(({ mood, meta, showCeiling, yOffset, viewScope, isMobile, activeGroup }) => {
  const m = MOODS[mood]
  const { gl } = useThree()

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = m.exposure
  }, [gl, m.exposure])

  // Smart interior light selection:
  //  - building view: 0 point lights (huge FPS win + clean sunlight exterior!)
  //  - floor cutaway: 4 quadrant lights
  //  - room/tour view: desktop all room lights; mobile max 6 lights (focused on active flat!)
  const interiorLights = useMemo(() => {
    if (viewScope === 'building') return []
    if (viewScope === 'floor' || !showCeiling) return FLOOR_BOUNCE_LIGHTS
    if (!meta?.lights) return FLOOR_BOUNCE_LIGHTS
    const all = meta.lights.filter((l) => l.name.startsWith('Fill_') || l.name.startsWith('Lobby_Spot_'))
    if (!isMobile) return all
    // On mobile, prioritize lights belonging to the active flat + lobby (max 6 point lights!)
    const preferred = all.filter((l) =>
      activeGroup === 'core'
        ? l.name.includes('Lobby')
        : l.name.includes(activeGroup) || l.name.includes('Lobby_Spot_550')
    )
    return (preferred.length >= 2 ? preferred : FLOOR_BOUNCE_LIGHTS).slice(0, 6)
  }, [meta, viewScope, showCeiling, isMobile, activeGroup])

  const shadowRes = isMobile ? 1024 : 2048
  const shadowBound = viewScope === 'building' ? 24 : 16

  return (
    <>
      <color attach="background" args={[m.bg]} />
      <fog attach="fog" args={[m.fogColor, 42, 130]} />

      {mood !== 'evening' && (
        <Sky
          distance={200}
          sunPosition={m.sunPos}
          turbidity={m.skyTurbidity}
          rayleigh={m.skyRayleigh}
          mieCoefficient={0.004}
          mieDirectionalG={0.82}
        />
      )}

      {/* Procedural offline HDR studio/sky reflection map — zero external network fetches! */}
      <Environment resolution={isMobile ? 128 : 256} frames={1} environmentIntensity={m.envIntensity}>
        <Lightformer
          form="rect"
          intensity={mood === 'evening' ? 0.5 : 2.2}
          position={[0, 14, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[32, 32, 1]}
          color={mood === 'evening' ? '#4a5f8a' : '#fff5e6'}
        />
        <Lightformer
          form="circle"
          intensity={mood === 'evening' ? 0.8 : 4.5}
          position={m.sunPos}
          scale={8}
          color={m.sunColor}
        />
        <Lightformer
          form="rect"
          intensity={1.4}
          position={[-18, 5, 0]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[24, 10, 1]}
          color="#d8e8f8"
        />
        <Lightformer
          form="rect"
          intensity={1.2}
          position={[18, 5, 0]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[24, 10, 1]}
          color="#ffe6c7"
        />
        <Lightformer
          form="rect"
          intensity={mood === 'evening' ? 0.9 : 2.6}
          position={[0, 2.5, 16]}
          rotation={[0, Math.PI, 0]}
          scale={[18, 10, 1]}
          color="#fff4e3"
        />
        <Lightformer
          form="rect"
          intensity={mood === 'evening' ? 0.6 : 1.8}
          position={[0, 2.5, -16]}
          scale={[18, 10, 1]}
          color="#eaf2fc"
        />
        <Lightformer
          form="rect"
          intensity={0.7}
          position={[0, -6, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[40, 40, 1]}
          color="#8f7e6a"
        />
      </Environment>

      <hemisphereLight args={[m.hemiSky, m.hemiGround, m.hemiIntensity]} />

      <directionalLight
        position={m.sunPos}
        color={m.sunColor}
        intensity={m.sunIntensity}
        castShadow
        shadow-mapSize={[shadowRes, shadowRes]}
        shadow-camera-left={-shadowBound}
        shadow-camera-right={shadowBound}
        shadow-camera-top={shadowBound}
        shadow-camera-bottom={-shadowBound}
        shadow-camera-near={1}
        shadow-camera-far={95}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />

      {/* Subtle warm fill inside smaller enclosed rooms/toilets along camera */}
      {viewScope === 'room' && <CameraFillLight mood={mood} />}

      {/* Warm interior cove/room bounce lights (culled smartly by view scope & mobile!) */}
      {interiorLights.map((l) => (
        <pointLight
          key={l.name}
          position={[l.pos[0], Math.min(l.pos[1], 2.38) + yOffset, l.pos[2]]}
          color="#ffebd0"
          intensity={
            (l.name.startsWith('Lobby_') ? 4.2 : viewScope === 'floor' ? 9.5 : isMobile ? 8.2 : 6.2) *
            m.interiorMult *
            (showCeiling ? 1.0 : 0.45)
          }
          distance={viewScope === 'floor' ? 14 : 10}
          decay={2}
        />
      ))}

      {/* Baked-once soft ambient contact shadows grounding sofas, tables & beds (0 per-frame FPS cost!) */}
      {viewScope !== 'building' && (
        <ContactShadows
          position={[0, 0.176 + yOffset, 0]}
          opacity={mood === 'evening' ? 0.55 : 0.38}
          scale={22}
          blur={1.8}
          far={2.6}
          resolution={isMobile ? 256 : 512}
          frames={1}
          color="#1e1812"
        />
      )}

      {/* Lush trees, palms, shrubs, garden lawn & compound anchoring the 1st floor */}
      <Surroundings mood={mood} isMobile={isMobile} />
    </>
  )
})

const CameraFillLight: React.FC<{ mood: LightingMood }> = ({ mood }) => {
  const { camera } = useThree()
  const ref = useRef<THREE.PointLight>(null)
  useFrame(() => {
    if (ref.current) {
      ref.current.position.copy(camera.position)
      ref.current.position.y += 0.35
    }
  })
  return (
    <pointLight
      ref={ref}
      color="#fff0dc"
      intensity={mood === 'evening' ? 1.85 : 0.65}
      distance={6.2}
      decay={2}
    />
  )
}

const FloorPlanBadges: React.FC<{
  activeFloor: 1 | 2 | 3
  onSelectFlat: (grp: string) => void
  onSelectLobby: () => void
}> = ({ activeFloor, onSelectFlat, onSelectLobby }) => {
  const y = (activeFloor - 1) * 3.0 + 3.2
  const prefix = activeFloor
  const items = [
    { id: '101', title: `Flat ${prefix}01`, sub: 'Scandinavian', pos: [4.6, y, -5.0] as [number, number, number] },
    { id: '104', title: `Flat ${prefix}04`, sub: 'Luxury',       pos: [-4.6, y, -5.0] as [number, number, number] },
    { id: '102', title: `Flat ${prefix}02`, sub: 'Traditional',  pos: [4.6, y, 5.2] as [number, number, number] },
    { id: '103', title: `Flat ${prefix}03`, sub: 'Modern',       pos: [-4.6, y, 5.2] as [number, number, number] },
    { id: 'lobby', title: `${prefix}F Lobby`, sub: 'Lift & Stairs', pos: [0.0, y, 0.2] as [number, number, number] },
  ]
  return (
    <group name="FloorPlanBadges">
      {items.map((b) => (
        <Html key={b.id} position={b.pos} center distanceFactor={28} zIndexRange={[10, 0]}>
          <button
            onClick={() => (b.id === 'lobby' ? onSelectLobby() : onSelectFlat(b.id))}
            className="whitespace-nowrap rounded-lg border border-amber-300/60 bg-zinc-950/80 px-2.5 py-1 text-center shadow-xl backdrop-blur-md transition hover:scale-105 hover:bg-amber-300/20"
          >
            <p className="text-[11px] font-semibold tracking-wide text-amber-200">{b.title}</p>
            <p className="text-[9px] uppercase tracking-wider text-zinc-300">{b.sub}</p>
          </button>
        </Html>
      ))}
    </group>
  )
}

// -----------------------------------------------------------------------------
// TOUCH VIRTUAL JOYSTICK (direct DOM transform — zero React re-renders!)
// -----------------------------------------------------------------------------
const VirtualJoystick: React.FC<{
  onMove: (fwd: number, right: number) => void
}> = React.memo(({ onMove }) => {
  const baseRef = useRef<HTMLDivElement>(null)
  const knobRef = useRef<HTMLDivElement>(null)
  const activeIdRef = useRef<number | null>(null)
  const MAX_R = 32

  const setKnobDom = (x: number, y: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
    }
  }

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const dx = clientX - (rect.left + rect.width / 2)
    const dy = clientY - (rect.top + rect.height / 2)
    const dist = Math.hypot(dx, dy)
    const clamped = Math.min(dist, MAX_R)
    const ang = Math.atan2(dy, dx)
    const kx = dist > 0.5 ? Math.cos(ang) * clamped : 0
    const ky = dist > 0.5 ? Math.sin(ang) * clamped : 0
    setKnobDom(kx, ky)
    onMove(-ky / MAX_R, kx / MAX_R)
  }

  const reset = () => {
    activeIdRef.current = null
    setKnobDom(0, 0)
    onMove(0, 0)
  }

  return (
    <div
      ref={baseRef}
      onPointerDown={(e) => {
        e.stopPropagation()
        activeIdRef.current = e.pointerId
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        updateFromClient(e.clientX, e.clientY)
      }}
      onPointerMove={(e) => {
        if (activeIdRef.current !== e.pointerId) return
        e.stopPropagation()
        updateFromClient(e.clientX, e.clientY)
      }}
      onPointerUp={(e) => {
        if (activeIdRef.current !== e.pointerId) return
        e.stopPropagation()
        reset()
      }}
      onPointerCancel={reset}
      className="pointer-events-auto relative flex h-24 w-24 touch-none items-center justify-center rounded-full border border-amber-300/45 bg-zinc-950/55 shadow-2xl backdrop-blur-md active:border-amber-300/80"
      aria-label="Walk Joystick"
    >
      <div className="h-14 w-14 rounded-full border border-white/12" />
      <div
        ref={knobRef}
        className="absolute h-10 w-10 rounded-full border border-amber-100/85 bg-amber-300/80 shadow-lg will-change-transform"
      />
    </div>
  )
})

// -----------------------------------------------------------------------------
// ANIMATED ARCHITECTURAL BLUEPRINT LOADING SCREEN
// -----------------------------------------------------------------------------
const LoadingScreen: React.FC<{ metaReady: boolean }> = ({ metaReady }) => {
  const { progress, active } = useProgress()
  const [displayPct, setDisplayPct] = useState(0)
  const [exiting, setExiting] = useState(false)
  const [gone, setGone] = useState(false)

  const ready = !active && progress >= 100 && metaReady
  const targetPct = ready ? 100 : Math.min(99, Math.max(8, progress * (metaReady ? 1 : 0.92)))

  // Smooth eased percentage counter so progress bar never jumps harshly
  useEffect(() => {
    let raf = 0
    const tick = () => {
      setDisplayPct((prev) => {
        const diff = targetPct - prev
        if (Math.abs(diff) < 0.35) return targetPct
        return prev + diff * 0.14
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [targetPct])

  // Graceful fade & scale reveal once both GLB and metadata are ready
  useEffect(() => {
    if (!ready) return
    const t1 = window.setTimeout(() => setExiting(true), 260)
    const t2 = window.setTimeout(() => setGone(true), 980)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [ready])

  if (gone) return null

  const pct = Math.round(displayPct)
  const stageText =
    pct < 28
      ? 'Drafting architectural blueprint…'
      : pct < 55
        ? 'Building 4 mirrored residences…'
        : pct < 80
          ? 'Texturing marble, teak & brass…'
          : pct < 99
            ? 'Balancing golden-hour light…'
            : 'Entering 3D walkthrough…'

  const lit104 = pct >= 20
  const lit101 = pct >= 42
  const lit103 = pct >= 64
  const lit102 = pct >= 84

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#09090d] transition-all duration-700 ease-out ${
        exiting ? 'pointer-events-none scale-[1.03] opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle blueprint drafting grid + warm champagne radial ambient glow */}
      <div className="blueprint-grid pointer-events-none absolute inset-0 opacity-85" />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(252,211,77,0.13) 0%, rgba(252,211,77,0.03) 34%, rgba(9,9,13,0.92) 74%)',
        }}
      />
      {/* Gentle scanning light sweep across the blueprint */}
      <div className="bp-scan-line pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-transparent via-amber-300/[0.06] to-transparent" />

      {/* Center Drafting Composition */}
      <div className="relative z-10 flex w-full max-w-sm flex-col items-center px-6 text-center">
        {/* Corner drafting ticks */}
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-300/[0.06] px-3 py-1 text-[10px] font-medium uppercase tracking-[0.26em] text-amber-200/90 backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-300 animate-pulse" />
          Architectural 3D View
        </span>

        {/* Animated SVG Floor-Plan Blueprint Silhouette (exact 4-flat symmetric layout!) */}
        <div className="relative my-2 w-[270px] sm:w-[310px]">
          <svg
            viewBox="0 0 320 270"
            className="h-auto w-full drop-shadow-[0_0_24px_rgba(252,211,77,0.16)]"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Subtle pulsing radar ring centered on lift lobby */}
            <circle
              cx="160"
              cy="140"
              r="98"
              stroke="rgba(252,211,77,0.11)"
              strokeWidth="0.8"
              strokeDasharray="3 5"
              className="bp-compass-ring"
            />
            <circle
              cx="160"
              cy="140"
              r="122"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="0.7"
            />

            {/* Progressive Flat Glow Fills (104 NW, 101 NE, 103 SW, 102 SE) */}
            <path
              d="M44 36 H138 V142 H70 V106 H44 Z"
              fill={lit104 ? 'rgba(252,211,77,0.12)' : 'rgba(255,255,255,0.01)'}
              style={{ transition: 'fill 650ms ease' }}
            />
            <path
              d="M276 36 H182 V142 H250 V106 H276 Z"
              fill={lit101 ? 'rgba(252,211,77,0.12)' : 'rgba(255,255,255,0.01)'}
              style={{ transition: 'fill 650ms ease' }}
            />
            <path
              d="M70 142 H160 V244 H66 V186 H70 Z"
              fill={lit103 ? 'rgba(252,211,77,0.12)' : 'rgba(255,255,255,0.01)'}
              style={{ transition: 'fill 650ms ease' }}
            />
            <path
              d="M250 142 H160 V244 H254 V186 H250 Z"
              fill={lit102 ? 'rgba(252,211,77,0.12)' : 'rgba(255,255,255,0.01)'}
              style={{ transition: 'fill 650ms ease' }}
            />

            {/* Exterior Building Outline (draws itself in smoothly!) */}
            <path
              d="M44 36 H138 V68 H182 V36 H276 V106 H250 V186 H254 V244 H66 V186 H70 V106 H44 Z"
              stroke="#fcd34d"
              strokeWidth="1.9"
              strokeLinejoin="round"
              className="bp-line"
              style={{ ['--len' as string]: 1100 }}
            />

            {/* Central Stair & Lift Core + Party Walls */}
            <path
              d="M138 68 V186 H182 V68 M138 110 H182 M138 142 H182 M160 186 V244"
              stroke="rgba(253,230,138,0.75)"
              strokeWidth="1.3"
              className="bp-line bp-delay-1"
              style={{ ['--len' as string]: 500 }}
            />

            {/* Interior Flat Room Dividers (West & East Mirrors) */}
            <path
              d="M44 72 H138 M96 36 V72 M138 142 H70 M112 186 V244 M70 186 H138"
              stroke="rgba(255,255,255,0.42)"
              strokeWidth="1"
              className="bp-line bp-delay-2"
              style={{ ['--len' as string]: 450 }}
            />
            <path
              d="M276 72 H182 M224 36 V72 M182 142 H250 M208 186 V244 M250 186 H182"
              stroke="rgba(255,255,255,0.42)"
              strokeWidth="1"
              className="bp-line bp-delay-2"
              style={{ ['--len' as string]: 450 }}
            />

            {/* Mirrored Entrance Door Swing Arcs (subtle architectural drafting detail!) */}
            <path
              d="M138 134 A12 12 0 0 0 126 122 M182 134 A12 12 0 0 1 194 122 M138 150 A12 12 0 0 1 126 162 M182 150 A12 12 0 0 0 194 162"
              stroke="rgba(252,211,77,0.7)"
              strokeWidth="1"
              strokeDasharray="2.5 2"
              className="bp-line bp-delay-3"
              style={{ ['--len' as string]: 120 }}
            />

            {/* Stair treads inside core */}
            {[76, 82, 88, 94, 100].map((y) => (
              <line
                key={y}
                x1="143"
                y1={y}
                x2="177"
                y2={y}
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="0.9"
                className="bp-line bp-delay-4"
                style={{ ['--len' as string]: 40 }}
              />
            ))}

            {/* Drafting Crosshair Marks */}
            <g stroke="rgba(252,211,77,0.45)" strokeWidth="0.9">
              <path d="M22 16 H32 M27 11 V21" />
              <path d="M288 16 H298 M293 11 V21" />
              <path d="M22 256 H32 M27 251 V261" />
              <path d="M288 256 H298 M293 251 V261" />
            </g>

            {/* Flat Unit Numbers (illuminate in gold as each flat loads!) */}
            <text
              x="92"
              y="112"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
              fill={lit104 ? '#fde68a' : 'rgba(255,255,255,0.28)'}
              style={{ transition: 'fill 500ms ease' }}
            >
              04
            </text>
            <text
              x="228"
              y="112"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
              fill={lit101 ? '#fde68a' : 'rgba(255,255,255,0.28)'}
              style={{ transition: 'fill 500ms ease' }}
            >
              01
            </text>
            <text
              x="114"
              y="220"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
              fill={lit103 ? '#fde68a' : 'rgba(255,255,255,0.28)'}
              style={{ transition: 'fill 500ms ease' }}
            >
              03
            </text>
            <text
              x="206"
              y="220"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
              fill={lit102 ? '#fde68a' : 'rgba(255,255,255,0.28)'}
              style={{ transition: 'fill 500ms ease' }}
            >
              02
            </text>
            <text
              x="160"
              y="130"
              textAnchor="middle"
              fontSize="7.5"
              letterSpacing="1.6"
              fontFamily="Inter, sans-serif"
              fill="rgba(255,255,255,0.5)"
            >
              LIFT
            </text>
            <text
              x="160"
              y="167"
              textAnchor="middle"
              fontSize="6.5"
              letterSpacing="1.4"
              fontFamily="Inter, sans-serif"
              fill="rgba(252,211,77,0.75)"
            >
              CORE
            </text>
          </svg>
        </div>

        {/* Title + Numeric Percentage + Shimmering Bar */}
        <div className="flex w-full max-w-[260px] flex-col items-center gap-2.5">
          <div className="flex w-full items-baseline justify-between">
            <h2 className="text-sm font-light tracking-[0.06em] text-zinc-100">
              Interactive Walkthrough
            </h2>
            <span className="font-mono text-lg font-medium tabular-nums text-amber-300">
              {String(pct).padStart(2, '0')}
              <span className="text-xs text-amber-200/70">%</span>
            </span>
          </div>

          <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="bp-shimmer-bar relative h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-300 to-amber-100 transition-[width] duration-200 ease-out"
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </div>

          <p className="min-h-[16px] text-[11px] tracking-wide text-zinc-400">
            {stageText}
          </p>

          {/* 3-Floor Ready Pills */}
          <div className="mt-1 flex items-center gap-1.5 text-[9px] font-medium uppercase tracking-[0.18em] text-zinc-500">
            {(['1F', '2F', '3F'] as const).map((fl, idx) => (
              <span
                key={fl}
                className={`rounded border px-2 py-0.5 transition-all duration-500 ${
                  pct >= (idx + 1) * 30
                    ? 'border-amber-300/40 bg-amber-300/12 text-amber-200'
                    : 'border-white/10 bg-white/[0.02] text-zinc-500'
                }`}
              >
                {fl}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// -----------------------------------------------------------------------------
// MAIN EXPORTED COMPONENT
// -----------------------------------------------------------------------------
export const PremiumWalkthrough: React.FC = () => {
  const [isMobile, setIsMobile] = useState<boolean>(() => detectIsMobile())
  const [meta, setMeta] = useState<SceneMeta | null>(null)
  const [mood, setMood] = useState<LightingMood>('golden')
  const [showCeiling, setShowCeiling] = useState(true)
  const [navMode, setNavMode] = useState<NavMode>('orbit')
  const [tourPlaying, setTourPlaying] = useState(false)
  const [tourSpeed, setTourSpeed] = useState(1)
  const [tourStop, setTourStop] = useState<{ room: string; flat: string } | null>(null)
  const [activeView, setActiveView] = useState<string>('building')
  const [activeGroup, setActiveGroup] = useState<string>('core')
  const [activeFloor, setActiveFloor] = useState<1 | 2 | 3>(1)
  const [viewScope, setViewScope] = useState<'building' | 'floor' | 'room'>('building')
  const [hoveredFloor, setHoveredFloor] = useState<1 | 2 | 3 | null>(null)
  const [panoOpen, setPanoOpen] = useState(false)
  const [flyTarget, setFlyTarget] = useState<Viewpoint | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [rotateHint, setRotateHint] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  )
  const walkMoveRef = useRef({ fwd: 0, right: 0, sprint: false })
  const rootRef = useRef<HTMLDivElement>(null)
  const tourProgressRef = useRef(0)
  const scrubberRef = useRef<HTMLInputElement>(null)
  const timeLabelRef = useRef<HTMLSpanElement>(null)
  const lastSecRef = useRef(-1)
  const yOffset = (activeFloor - 1) * 3.0
  const tourDurSec = (meta?.tourDurationSec || 130.0) * 1.5

  useEffect(() => {
    const onResize = () => setIsMobile(detectIsMobile())
    window.addEventListener('resize', onResize, { passive: true })
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const fmtTime = (sec: number) => {
    const s = Math.max(0, Math.floor(sec))
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }

  // Zero-re-render DOM updater called from CameraController.useFrame during Auto Tour
  const updateTourDom = useMemo(
    () => (p: number) => {
      if (scrubberRef.current) {
        scrubberRef.current.value = p.toFixed(4)
        scrubberRef.current.style.setProperty('--tour-pct', `${(p * 100).toFixed(2)}%`)
      }
      const curSec = Math.floor(p * tourDurSec)
      if (timeLabelRef.current && curSec !== lastSecRef.current) {
        lastSecRef.current = curSec
        timeLabelRef.current.textContent = fmtTime(curSec)
      }
    },
    [tourDurSec]
  )

  useEffect(() => {
    const onFsChange = () => {
      const nativeFs = Boolean(document.fullscreenElement)
      if (!nativeFs) {
        setIsFullscreen(false)
        setRotateHint(false)
        try {
          const orient = screen.orientation as unknown as { unlock?: () => void }
          orient?.unlock?.()
        } catch {
          // ignore unsupported orientation unlock
        }
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        exitFullscreen()
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [isFullscreen])

  const enterFullscreenRotate = async () => {
    setIsFullscreen(true)
    setDrawerOpen(false)
    try {
      const el = rootRef.current || document.documentElement
      if (el.requestFullscreen) {
        await el.requestFullscreen()
      }
    } catch {
      // Fallback still hides all UI into clean cinema walkthrough mode (e.g. iOS Safari)
    }
    let locked = false
    try {
      const orient = screen.orientation as unknown as {
        lock?: (o: string) => Promise<void>
      }
      if (orient?.lock) {
        await orient.lock('landscape')
        locked = true
      }
    } catch {
      locked = false
    }
    if (!locked && window.innerHeight > window.innerWidth) {
      setRotateHint(true)
      window.setTimeout(() => setRotateHint(false), 3200)
    }
  }

  const exitFullscreen = async () => {
    setIsFullscreen(false)
    setRotateHint(false)
    try {
      const orient = screen.orientation as unknown as { unlock?: () => void }
      orient?.unlock?.()
    } catch {
      // ignore
    }
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen()
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    fetch(META_URL)
      .then((r) => r.json())
      .then((data: SceneMeta) => {
        setMeta(data)
        // Start in unified Building View so user can click any floor -> flat directly!
        setFlyTarget({
          id: 'building',
          group: 'core',
          label: 'Building',
          subtitle: 'Drag to rotate · Double-click floor or pick 1F–3F',
          pos: [24.0, 21.0, 26.0],
          target: [0.0, 4.2, 0.0],
          cutaway: false,
          fov: 40,
        })
      })
      .catch((err) => console.error('Failed to load scene metadata:', err))
  }, [])

  const shiftVp = (vp: Viewpoint, floorNum: 1 | 2 | 3): Viewpoint => {
    const dy = (floorNum - 1) * 3.0
    const flatPrefix = String(floorNum)
    return {
      ...vp,
      label: vp.label.replace(/^10([1-4])/, `${flatPrefix}0$1`),
      pos: [vp.pos[0], vp.pos[1] + dy, vp.pos[2]],
      target: [vp.target[0], vp.target[1] + dy, vp.target[2]],
    }
  }

  const goBuildingView = () => {
    setTourPlaying(false)
    setTourStop(null)
    setNavMode('orbit')
    setViewScope('building')
    setShowCeiling(true)
    setActiveView('building')
    setActiveGroup('core')
    setFlyTarget({
      id: 'building',
      group: 'core',
      label: 'Building',
      subtitle: 'Drag to rotate · Double-click floor or pick 1F–3F',
      pos: [24.0, 21.0, 26.0],
      target: [0.0, 4.2, 0.0],
      cutaway: false,
      fov: 40,
    })
  }

  const selectFloor = (fl: 1 | 2 | 3) => {
    if (!meta) return
    setActiveFloor(fl)
    setHoveredFloor(null)
    setTourPlaying(false)
    setTourStop(null)
    setNavMode('orbit')
    setViewScope('floor')
    setShowCeiling(false)
    setActiveView('cutaway')
    setActiveGroup('core')
    const cut = meta.viewpoints.find((v) => v.id === 'cutaway')
    if (cut) setFlyTarget(shiftVp(cut, fl))
  }

  const selectViewpoint = (vp: Viewpoint, floorOverride?: 1 | 2 | 3) => {
    const fl = floorOverride ?? activeFloor
    if (floorOverride) setActiveFloor(fl)
    setTourPlaying(false)
    setTourStop(null)
    setNavMode('orbit')
    setViewScope(vp.cutaway ? 'floor' : 'room')
    setShowCeiling(!vp.cutaway)
    setActiveView(vp.id)
    if (vp.group) setActiveGroup(vp.group)
    setFlyTarget(shiftVp(vp, fl))
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setDrawerOpen(false)
    }
  }

  const selectFlatGroup = (grp: string) => {
    if (!meta) return
    setActiveGroup(grp)
    const first = meta.viewpoints.find((v) => v.group === grp && (grp === 'core' ? v.id === 'lobby' : v.id.endsWith('_living')))
    if (first) selectViewpoint(first)
  }

  const flatRooms = meta && activeGroup !== 'core' ? meta.viewpoints.filter((v) => v.group === activeGroup) : []

  const toggleTour = () => {
    if (!tourPlaying) {
      setViewScope('room')
      setShowCeiling(true)
      setNavMode('orbit')
      setTourPlaying(true)
    } else {
      setTourPlaying(false)
    }
  }

  const floorLabelPrefix = (txt: string) =>
    txt.replace(/10([1-4])/g, `${activeFloor}0$1`)

  const currentVp = meta?.viewpoints.find((v) => v.id === activeView)
  const activeTitle =
    viewScope === 'building' && !tourPlaying
      ? hoveredFloor
        ? `${hoveredFloor}${hoveredFloor === 1 ? 'st' : hoveredFloor === 2 ? 'nd' : 'rd'} Floor`
        : 'Full Building'
      : tourPlaying && tourStop
        ? floorLabelPrefix(tourStop.room)
        : currentVp
          ? floorLabelPrefix(currentVp.label)
          : `${activeFloor}F Lobby`
  const activeSub =
    viewScope === 'building' && !tourPlaying
      ? hoveredFloor
        ? `Tap to open Flats ${hoveredFloor}01–${hoveredFloor}04`
        : 'Drag to rotate · Double-click floor or pick 1F–3F'
      : tourPlaying && tourStop
        ? floorLabelPrefix(tourStop.flat)
        : (currentVp?.subtitle || 'Lift Core, Marble & Oak Slats').replace(
            '1st Floor',
            `${activeFloor}${activeFloor === 1 ? 'st' : activeFloor === 2 ? 'nd' : 'rd'} Floor`
          )

  return (
    <div ref={rootRef} className="relative h-dvh w-screen overflow-hidden bg-zinc-950 text-zinc-100 select-none touch-none">
      <ViewerErrorBoundary>
        <Canvas
          shadows
          dpr={isMobile ? [1, 1.35] : [1, 2]}
          camera={{ position: [0, 1.56, 2.24], fov: 62, near: 0.08, far: 260 }}
          gl={{
            antialias: true,
            stencil: false,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: MOODS[mood].exposure,
            powerPreference: 'high-performance',
          }}
        >
          <Suspense fallback={null}>
            <LightingRig
              mood={mood}
              meta={meta}
              showCeiling={showCeiling}
              yOffset={yOffset}
              viewScope={viewScope}
              isMobile={isMobile}
              activeGroup={activeGroup}
            />
            <LuxuryFirstFloorModel
              showCeiling={showCeiling}
              emissiveMult={MOODS[mood].emissiveMult}
              activeFloor={activeFloor}
              viewScope={viewScope}
              hoveredFloor={hoveredFloor}
              onHoverFloor={setHoveredFloor}
              onSelectFloor={selectFloor}
              evening={mood === 'evening'}
              isMobile={isMobile}
            />
            {viewScope === 'floor' && !showCeiling && (
              <FloorPlanBadges
                activeFloor={activeFloor}
                onSelectFlat={(grp) => selectFlatGroup(grp)}
                onSelectLobby={() => {
                  const lobby = meta?.viewpoints.find((v) => v.id === 'lobby')
                  if (lobby) selectViewpoint(lobby)
                }}
              />
            )}
            <CameraController
              meta={meta}
              navMode={navMode}
              tourPlaying={tourPlaying}
              tourProgressRef={tourProgressRef}
              tourSpeed={tourSpeed}
              onTourFrameDom={updateTourDom}
              onTourStopChange={setTourStop}
              flyTarget={flyTarget}
              onFlyDone={() => setFlyTarget(null)}
              walkMoveRef={walkMoveRef}
              yOffset={yOffset}
              isMobile={isMobile}
            />
          </Suspense>
        </Canvas>
      </ViewerErrorBoundary>

      <LoadingScreen metaReady={Boolean(meta)} />

      {/* Pure Fullscreen Exit Pill (only control visible in Fullscreen / Cinema mode!) */}
      {isFullscreen && (
        <>
          <button
            onClick={exitFullscreen}
            style={{ top: 'max(0.75rem, env(safe-area-inset-top))', right: 'max(0.75rem, env(safe-area-inset-right))' }}
            className="fixed z-40 flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-zinc-950/60 px-3.5 text-xs font-medium text-white/95 backdrop-blur-md transition hover:bg-zinc-900/85 active:scale-95"
            title="Exit Fullscreen"
          >
            <Minimize2 className="h-3.5 w-3.5 text-amber-300" />
            <span>Exit</span>
          </button>
          {rotateHint && (
            <div className="pointer-events-none fixed left-1/2 top-1/2 z-40 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-2xl border border-amber-300/40 bg-zinc-950/88 px-4 py-2.5 text-xs text-amber-100 shadow-2xl backdrop-blur-md">
              <RotateCw className="h-4 w-4 animate-spin text-amber-300" />
              <span>Rotate phone sideways for full landscape view</span>
            </div>
          )}
        </>
      )}

      {/* Compact Top-Right Floating Controls (safe-area aware, tiny footprint on mobile!) */}
      {!isFullscreen && (
        <header
          style={{
            top: 'max(0.5rem, env(safe-area-inset-top))',
            right: 'max(0.5rem, env(safe-area-inset-right))',
          }}
          className="pointer-events-none fixed z-20 flex items-center gap-1.5 sm:gap-2"
        >
          {/* Mobile: single compact Mood cycler button (saves 2 icon slots!) */}
          <button
            onClick={() =>
              setMood((m) => (m === 'golden' ? 'day' : m === 'day' ? 'evening' : 'golden'))
            }
            title={`Lighting: ${MOODS[mood].label}`}
            className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-zinc-950/70 text-amber-200 backdrop-blur-xl shadow-lg transition hover:border-amber-300/40 sm:hidden"
          >
            {mood === 'golden' ? (
              <Sunrise className="h-4 w-4" />
            ) : mood === 'day' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          {/* Desktop: full 3-mood selector */}
          <div className="pointer-events-auto hidden items-center rounded-xl border border-white/10 bg-zinc-950/65 p-1 backdrop-blur-xl sm:flex">
            {(
              [
                ['golden', Sunrise, 'Golden'],
                ['day', Sun, 'Day'],
                ['evening', Moon, 'Evening'],
              ] as const
            ).map(([key, Icon, label]) => (
              <button
                key={key}
                onClick={() => setMood(key)}
                title={label}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  mood === key
                    ? 'bg-amber-300/20 text-amber-200 shadow-inner'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Ceiling Cutaway Toggle */}
          <button
            onClick={() => setShowCeiling((c) => !c)}
            className="pointer-events-auto flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-zinc-950/70 px-2.5 text-xs font-medium text-zinc-200 backdrop-blur-xl shadow-lg transition hover:border-amber-300/40 hover:text-amber-200 sm:h-auto sm:px-3 sm:py-2"
            title="Toggle Ceiling / Cutaway"
          >
            {showCeiling ? <Eye className="h-4 w-4 sm:h-3.5 sm:w-3.5" /> : <EyeOff className="h-4 w-4 text-amber-300 sm:h-3.5 sm:w-3.5" />}
            <span className="hidden sm:inline">{showCeiling ? 'Ceiling On' : 'Cutaway'}</span>
          </button>

          {/* Navigation Mode Toggle (Orbit / Joystick Walk) */}
          <button
            onClick={() => {
              setTourPlaying(false)
              setNavMode((n) => (n === 'orbit' ? 'walk' : 'orbit'))
            }}
            title={navMode === 'walk' ? 'Walk Mode (Joystick / WASD)' : 'Orbit View'}
            className={`pointer-events-auto flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium backdrop-blur-xl shadow-lg transition sm:h-auto sm:px-3 sm:py-2 ${
              navMode === 'walk'
                ? 'border-amber-300/70 bg-amber-300/25 text-amber-100'
                : 'border-white/12 bg-zinc-950/70 text-zinc-200 hover:border-amber-300/40'
            }`}
          >
            {navMode === 'walk' ? <Footprints className="h-4 w-4 sm:h-3.5 sm:w-3.5" /> : <Camera className="h-4 w-4 sm:h-3.5 sm:w-3.5" />}
            <span className="hidden sm:inline">{navMode === 'walk' ? 'Walk' : 'Orbit'}</span>
          </button>

          {/* 360° Cycles Photo View Toggle (Option B ready!) */}
          <button
            onClick={() => setPanoOpen(true)}
            title="360° Cycles Photo Tour"
            className="pointer-events-auto flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-zinc-950/70 px-2.5 text-xs font-medium text-zinc-200 backdrop-blur-xl shadow-lg transition hover:border-amber-300/50 hover:text-amber-200 sm:h-auto sm:px-3 sm:py-2"
          >
            <Compass className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden md:inline">360°</span>
          </button>

          {/* Fullscreen + Landscape Rotate Button */}
          <button
            onClick={enterFullscreenRotate}
            title="Fullscreen & Rotate to Landscape"
            className="pointer-events-auto flex h-9 items-center gap-1.5 rounded-xl border border-amber-300/50 bg-zinc-950/75 px-2.5 text-xs font-medium text-amber-200 backdrop-blur-xl shadow-lg transition hover:border-amber-300 hover:bg-zinc-900/90 sm:h-auto sm:px-3 sm:py-2"
          >
            <Maximize2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden md:inline">Fullscreen</span>
          </button>

          {/* Customer Quick Guide Button */}
          <button
            onClick={() => setGuideOpen((g) => !g)}
            title="How to Explore"
            className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-zinc-950/70 text-zinc-200 backdrop-blur-xl shadow-lg transition hover:border-amber-300/50 hover:text-amber-200 sm:h-auto sm:w-auto sm:px-2.5 sm:py-2"
          >
            <HelpCircle className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>
        </header>
      )}

      {/* Sleek Customer Mobile Guide Modal */}
      {!isFullscreen && guideOpen && (
        <div
          onClick={() => setGuideOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-amber-300/30 bg-zinc-950/92 p-4 text-zinc-100 shadow-2xl backdrop-blur-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-5 w-[3px] rounded-full bg-amber-300" />
                <h3 className="text-sm font-semibold tracking-wide">How to Explore</h3>
              </div>
              <button
                onClick={() => setGuideOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2.5 text-xs text-zinc-300">
              <li className="flex items-start gap-2.5">
                <Play className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span><strong className="text-white">Auto Tour:</strong> Plays automatically through all 4 flats (halls, kitchens, bedrooms &amp; washrooms). Drag the bottom bar anytime to skip ahead.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <ChevronUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span><strong className="text-white">Rooms Menu:</strong> Tap <strong className="text-amber-200">Rooms</strong> at the bottom right to jump straight to <strong className="text-white">Plan</strong>, <strong className="text-white">Lobby</strong>, or any flat (<strong className="text-white">101–104</strong>) &amp; room.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Footprints className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span><strong className="text-white">Walk Joystick:</strong> Tap the <strong className="text-amber-200">Camera/Footprints</strong> icon (top-right). Use the left thumb joystick to walk &amp; swipe anywhere else to look around.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span><strong className="text-white">Floor Plan View:</strong> Tap the <strong className="text-amber-200">Eye</strong> icon or <strong className="text-white">Plan</strong> to lift the ceiling &amp; tap any flat badge from above.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Sunrise className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span><strong className="text-white">Lighting Mood:</strong> Tap the <strong className="text-amber-200">Sun/Moon</strong> icon to switch between Golden Hour, Bright Day &amp; Warm Evening.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Maximize2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span><strong className="text-white">Fullscreen &amp; Rotate:</strong> Tap the <strong className="text-amber-200">Expand</strong> icon to rotate sideways and hide all buttons for a pure walkthrough view.</span>
              </li>
            </ul>
            <button
              onClick={() => setGuideOpen(false)}
              className="mt-4 w-full rounded-xl bg-amber-300 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-200"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Virtual Joystick for Touch / Free Walk Mode (visible bottom-left whenever Walk mode is active!) */}
      {navMode === 'walk' && (
        <div
          className={`pointer-events-none fixed left-3 z-30 flex items-end gap-3 transition-all sm:left-5 ${
            isFullscreen
              ? 'bottom-5'
              : drawerOpen
                ? 'bottom-[118px] sm:bottom-[148px]'
                : 'bottom-[68px] sm:bottom-[86px]'
          }`}
        >
          <VirtualJoystick
            onMove={(fwd, right) => {
              walkMoveRef.current = { ...walkMoveRef.current, fwd, right }
            }}
          />
          <span className="mb-2 hidden rounded-lg border border-white/10 bg-zinc-950/65 px-2.5 py-1 text-[10px] text-zinc-300 backdrop-blur-md sm:inline-block">
            Joystick / WASD to walk · Drag scene to look
          </span>
        </div>
      )}

      {/* Minimalist Room Caption (hidden during Walk joystick & mobile drawer to save space!) */}
      {!isFullscreen && navMode !== 'walk' && (
        <div
          className={`pointer-events-none fixed left-2 z-20 rounded-lg border border-white/10 bg-zinc-950/65 px-2.5 py-1 backdrop-blur-xl transition-all sm:left-4 sm:rounded-xl sm:px-4 sm:py-2.5 ${
            drawerOpen ? 'hidden sm:block sm:bottom-[142px]' : 'bottom-[58px] sm:bottom-20'
          }`}
        >
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="h-5 w-[2.5px] rounded-full bg-amber-300/95 sm:h-8 sm:w-[3px]" />
            <div>
              <p className="text-[11px] font-medium tracking-wide text-white sm:text-sm">{activeTitle}</p>
              <p className="hidden text-[11px] text-amber-200/80 sm:block">{activeSub}</p>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Dock: Safe-Area Aware, Extra-Slim on Mobile, Full Bar on Desktop */}
      {!isFullscreen && (
        <footer
          style={{
            paddingBottom: 'max(0.375rem, env(safe-area-inset-bottom))',
            paddingLeft: 'max(0.375rem, env(safe-area-inset-left))',
            paddingRight: 'max(0.375rem, env(safe-area-inset-right))',
          }}
          className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col sm:p-4"
        >
          <div className="pointer-events-auto mx-auto flex w-full max-w-6xl flex-col gap-1.5 rounded-2xl border border-white/12 bg-zinc-950/82 p-1.5 shadow-2xl backdrop-blur-md sm:rounded-2xl sm:p-2.5 sm:backdrop-blur-xl">
            {/* Collapsible Flat & Room Selectors */}
            {drawerOpen && meta && (
              <>
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none sm:flex-wrap sm:gap-1.5 sm:overflow-visible">
                  {/* Unified Building & Floor Selector (Bldg / 1F / 2F / 3F) */}
                  <button
                    onClick={goBuildingView}
                    className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-[11px] ${
                      viewScope === 'building' && !tourPlaying
                        ? 'border-amber-300/70 bg-amber-300/22 text-amber-200'
                        : 'border-white/10 bg-white/5 text-zinc-300 hover:border-white/20 hover:text-white'
                    }`}
                    title="Full Building View"
                  >
                    <Building2 className="h-3 w-3" />
                    <span>Bldg</span>
                  </button>
                  {([1, 2, 3] as const).map((fl) => (
                    <button
                      key={fl}
                      onClick={() => selectFloor(fl)}
                      className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-medium transition sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-[11px] ${
                        viewScope !== 'building' && activeFloor === fl && activeView === 'cutaway' && !tourPlaying
                          ? 'border-amber-300/70 bg-amber-300/22 text-amber-200'
                          : viewScope !== 'building' && activeFloor === fl
                            ? 'border-amber-300/40 bg-amber-300/10 text-amber-100'
                            : 'border-white/10 bg-white/5 text-zinc-300 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      {fl}F
                    </button>
                  ))}
                  <div className="mx-0.5 hidden h-4 w-px bg-white/12 sm:block" />
                  {meta.viewpoints
                    .filter((v) => v.group === 'core' && v.id !== 'cutaway')
                    .map((vp) => (
                      <button
                        key={vp.id}
                        onClick={() => selectViewpoint(vp)}
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-medium transition sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-[11px] ${
                          activeView === vp.id && !tourPlaying
                            ? 'border-amber-300/60 bg-amber-300/20 text-amber-200'
                            : 'border-white/10 bg-white/5 text-zinc-300 hover:border-white/20 hover:text-white'
                        }`}
                      >
                        {vp.label}
                      </button>
                    ))}
                  <div className="mx-0.5 hidden h-4 w-px bg-white/12 sm:block" />
                  {[
                    ['101', `${activeFloor}01 · Scandinavian`, `${activeFloor}01`],
                    ['104', `${activeFloor}04 · Luxury`, `${activeFloor}04`],
                    ['102', `${activeFloor}02 · Traditional`, `${activeFloor}02`],
                    ['103', `${activeFloor}03 · Modern`, `${activeFloor}03`],
                  ].map(([grp, label, shortLabel]) => (
                    <button
                      key={grp}
                      onClick={() => selectFlatGroup(grp)}
                      className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-medium transition sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-[11px] ${
                        activeGroup === grp && viewScope !== 'building' && !tourPlaying
                          ? 'border-amber-300/70 bg-amber-300/22 text-amber-200'
                          : 'border-white/10 bg-white/5 text-zinc-300 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      <span className="sm:hidden">{shortLabel}</span>
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>

                {/* Room Chips for Active Flat */}
                {flatRooms.length > 0 && !tourPlaying && (
                  <div className="flex items-center gap-1 overflow-x-auto scrollbar-none sm:gap-1.5 sm:pt-0.5">
                    {flatRooms.map((vp) => (
                      <button
                        key={vp.id}
                        onClick={() => selectViewpoint(vp)}
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-medium transition sm:px-2.5 sm:text-[11px] ${
                          activeView === vp.id
                            ? 'border-amber-300/70 bg-amber-300/20 text-amber-100'
                            : 'border-white/8 bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {vp.label.replace(/^\d+\s*·\s*/, '')}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Ultra-Slim Playback Bar (zero-re-render ref-driven scrubber!) */}
            <div className="flex items-center gap-2 px-0.5 sm:gap-2.5">
              <button
                onClick={toggleTour}
                className="flex h-8 shrink-0 items-center gap-1 rounded-xl bg-amber-300 px-2.5 text-[11px] font-semibold text-zinc-950 shadow-sm transition hover:bg-amber-200 active:scale-95 sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs"
              >
                {tourPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{tourPlaying ? 'Pause' : 'Tour'}</span>
              </button>

              <input
                ref={scrubberRef}
                type="range"
                min={0}
                max={1}
                step={0.001}
                defaultValue={0}
                onChange={(e) => {
                  const val = parseFloat(e.target.value)
                  tourProgressRef.current = val
                  updateTourDom(val)
                  if (!tourPlaying) {
                    setShowCeiling(true)
                    setNavMode('orbit')
                    setTourPlaying(true)
                  }
                }}
                className="tour-slider flex-1"
              />

              <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-300 sm:text-[10px]">
                <span ref={timeLabelRef}>0:00</span>
                <span className="hidden text-zinc-500 sm:inline"> / {fmtTime(tourDurSec)}</span>
              </span>

              <button
                onClick={() =>
                  setTourSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : s === 2 ? 0.5 : 1))
                }
                className="hidden w-10 shrink-0 rounded-md border border-white/10 bg-white/5 py-1 font-mono text-[10px] text-zinc-300 hover:text-white sm:block"
                title="Playback Speed"
              >
                {tourSpeed}×
              </button>

              <button
                onClick={() => setDrawerOpen((o) => !o)}
                className="flex h-8 shrink-0 items-center gap-1 rounded-xl border border-white/12 bg-white/5 px-2.5 text-[11px] font-medium text-zinc-200 transition hover:text-white active:scale-95 sm:h-8 sm:px-2.5 sm:text-[11px]"
                title={drawerOpen ? 'Hide Flats & Rooms' : 'Show Flats & Rooms'}
              >
                <span>Rooms</span>
                {drawerOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
              </button>

              <button
                onClick={() => {
                  setTourPlaying(false)
                  tourProgressRef.current = 0
                  lastSecRef.current = -1
                  updateTourDom(0)
                  setActiveGroup('core')
                  const lobby = meta?.viewpoints.find((v) => v.id === 'lobby')
                  if (lobby) selectViewpoint(lobby)
                }}
                className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 hover:text-white sm:flex"
                title="Reset to Lobby"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <a
            href="https://aureonn-studio.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="pointer-events-auto mr-1 mt-0.5 self-end text-[9px] tracking-wide text-zinc-500/65 transition hover:text-zinc-300"
          >
            Made by Aureonn Studio
          </a>
        </footer>
      )}
      {/* Option B: 360° Cycles Equirectangular Panorama Viewer */}
      {panoOpen && (
        <PanoramaViewer
          onClose={() => setPanoOpen(false)}
          initialId={activeView.startsWith('10') ? activeView : 'lobby'}
        />
      )}
    </div>
  )
}
export default PremiumWalkthrough
