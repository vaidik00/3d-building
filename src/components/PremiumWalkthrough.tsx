import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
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
  Sparkles,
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
    sunColor: '#ffe0b3',
    sunIntensity: 2.8,
    hemiSky: '#c7d9ed',
    hemiGround: '#b59d82',
    hemiIntensity: 0.76,
    envIntensity: 0.7,
    interiorMult: 1.0,
    emissiveMult: 1.85,
    exposure: 1.08,
    bg: '#c8d6e3',
    skyTurbidity: 4.8,
    skyRayleigh: 1.5,
    fogColor: '#d9d4c7',
  },
  day: {
    label: 'Bright Day',
    sunPos: [6, 38, 12],
    sunColor: '#fff9ef',
    sunIntensity: 3.1,
    hemiSky: '#d9ebff',
    hemiGround: '#c4b8a8',
    hemiIntensity: 0.88,
    envIntensity: 0.82,
    interiorMult: 0.65,
    emissiveMult: 1.0,
    exposure: 1.02,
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
const LuxuryFirstFloorModel: React.FC<{
  showCeiling: boolean
  emissiveMult: number
  activeFloor: 1 | 2 | 3
  viewScope: 'building' | 'floor' | 'room'
  hoveredFloor: 1 | 2 | 3 | null
  onHoverFloor: (f: 1 | 2 | 3 | null) => void
  onSelectFloor: (f: 1 | 2 | 3) => void
  evening: boolean
}> = ({
  showCeiling,
  emissiveMult,
  activeFloor,
  viewScope,
  hoveredFloor,
  onHoverFloor,
  onSelectFloor,
  evening,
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

      obj.castShadow = !isGlass && !isLED && !isRugOrFloor && !obj.name.startsWith('BalDeck')
      obj.receiveShadow = !isLED

      if (processedMats.has(mname)) return
      processedMats.add(mname)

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
          color: rawMat.color,
          roughness: mname === 'Floor_104' || mname === 'Counter_104' ? 0.11 : 0.16,
          metalness: 0.0,
          clearcoat: 0.72,
          clearcoatRoughness: 0.09,
          envMapIntensity: 1.25,
        })
        if (pm.map) {
          pm.map.colorSpace = THREE.SRGBColorSpace
          pm.map.anisotropy = 8
        }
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
          color: rawMat.color,
          roughness: rawMat.roughness,
          metalness: mname === 'Cab_103' ? 0.18 : 0.0,
          clearcoat: isTile ? 0.36 : 0.24,
          clearcoatRoughness: 0.2,
          envMapIntensity: 0.85,
        })
        if (pm.map) {
          pm.map.colorSpace = THREE.SRGBColorSpace
          pm.map.anisotropy = 8
        }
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
      } else if (mname === 'Fab_104' || mname === 'Drp_104' || mname === 'Acc_104') {
        const pm = new THREE.MeshPhysicalMaterial({
          name: mname,
          map: rawMat.map,
          color: rawMat.color,
          roughness: 0.72,
          metalness: 0.0,
          sheen: 0.75,
          sheenRoughness: 0.45,
          sheenColor: new THREE.Color('#c8e1e6'),
          envMapIntensity: 0.55,
          side: mname.startsWith('Drp_') ? THREE.DoubleSide : THREE.FrontSide,
        })
        if (pm.map) pm.map.colorSpace = THREE.SRGBColorSpace
        replaceMaterialInScene(scene, mname, pm)
      } else if (mname.startsWith('Drp_')) {
        rawMat.side = THREE.DoubleSide
        rawMat.envMapIntensity = 0.45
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
        rawMat.map.anisotropy = 4
        rawMat.envMapIntensity = 0.45
      }
    })

    // Collect emissive materials cleanly (after possible replacements)
    emissiveMatsRef.current = emList
    ceilingObjsRef.current = ceilList
    // Clone upgraded typical floor for 2nd & 3rd floors (shares GPU geometries/textures — 0 extra download!)
    if (!extraFloorsRef.current) {
      extraFloorsRef.current = {
        f2: scene.clone(true),
        f3: scene.clone(true),
      }
    }
    setUpgraded(true)
  }, [scene])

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
}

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
  tourProgress: number
  tourSpeed: number
  onTourProgress: (p: number) => void
  onTourStopChange: (stop: { room: string; flat: string } | null) => void
  flyTarget: Viewpoint | null
  onFlyDone: () => void
  walkMoveRef: React.MutableRefObject<{ fwd: number; right: number; sprint: boolean }>
  yOffset: number
}> = ({
  meta,
  navMode,
  tourPlaying,
  tourProgress,
  tourSpeed,
  onTourProgress,
  onTourStopChange,
  flyTarget,
  onFlyDone,
  walkMoveRef,
  yOffset,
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
  const progressRef = useRef(tourProgress)
  progressRef.current = tourProgress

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
    // Soft sine-in-out ease keeps doorway transit crisp while lingering gently at corners
    const posEase = u * 0.65 + (u * u * (3 - 2 * u)) * 0.35
    const pos = new THREE.Vector3().lerpVectors(
      new THREE.Vector3(...a.pos),
      new THREE.Vector3(...b.pos),
      posEase
    )
    pos.y += yOffset
    // Smooth look-ahead blend prevents sudden head snaps at turn points
    const tgtEase = u * u * (3 - 2 * u)
    const tgtAB = new THREE.Vector3().lerpVectors(
      new THREE.Vector3(...a.target),
      new THREE.Vector3(...b.target),
      tgtEase
    )
    const tgt = tgtAB.lerp(new THREE.Vector3(...c.target), tgtEase * 0.22)
    tgt.y += yOffset
    return { pos, tgt, stop: a }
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

    // 1. Slow, silky-smooth Auto Tour glide (cinema gimbal damping, zero wall clipping!)
    if (tourPlaying && meta?.tour?.length) {
      const tourDur = (meta.tourDurationSec || 130.0) * 1.5 // calm ~3:15 pace
      let next = progressRef.current + (dt * tourSpeed) / tourDur
      if (next >= 1.0) next = 0.0
      progressRef.current = next
      onTourProgress(next)

      const sample = sampleTour(next)
      if (!sample) return
      // Ultra-smooth critically damped gimbal feel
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

    // 3. Free Walk FPS controls
    if (navMode === 'walk') {
      const euler = new THREE.Euler(pitchRef.current, yawRef.current, 0, 'YXZ')
      camera.quaternion.setFromEuler(euler)
      const { fwd, right, sprint } = walkMoveRef.current
      if (fwd !== 0 || right !== 0) {
        const speed = (sprint ? 4.4 : 2.3) * dt
        const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(0, yawRef.current, 0))
        const strafe = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, yawRef.current, 0))
        camera.position.addScaledVector(forward, fwd * speed)
        camera.position.addScaledVector(strafe, right * speed)
        // Soft floor bounding clamp so users stay inside the active floor footprint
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
      dampingFactor={0.055}
      rotateSpeed={0.78}
      zoomSpeed={0.9}
      maxPolarAngle={Math.PI * 0.52}
      minDistance={0.8}
      maxDistance={64}
      target={[0, 1.4, -2.1]}
    />
  )
}

// -----------------------------------------------------------------------------
// LIGHTING & ENVIRONMENT RIG
// -----------------------------------------------------------------------------
const LightingRig: React.FC<{
  mood: LightingMood
  meta: SceneMeta | null
  showCeiling: boolean
  yOffset: number
}> = ({ mood, meta, showCeiling, yOffset }) => {
  const m = MOODS[mood]
  const { gl } = useThree()

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = m.exposure
  }, [gl, m.exposure])

  // Keep ALL rooms warmly lit (all 16 Fill lights + Lobby + gentle camera fill for toilets/corridors!)
  const interiorLights = useMemo(() => {
    if (!meta?.lights) return []
    return meta.lights.filter((l) => l.name.startsWith('Fill_') || l.name.startsWith('Lobby_Spot_'))
  }, [meta])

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
      <Environment resolution={256} frames={1} environmentIntensity={m.envIntensity}>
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
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={1}
        shadow-camera-far={95}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />

      {/* Subtle warm fill inside smaller enclosed rooms/toilets along camera */}
      <CameraFillLight mood={mood} />

      {/* Warm interior cove/room bounce lights (tracks active floor height!) */}
      {interiorLights.map((l) => (
        <pointLight
          key={l.name}
          position={[l.pos[0], Math.min(l.pos[1], 2.38) + yOffset, l.pos[2]]}
          color="#ffebd0"
          intensity={(l.name.startsWith('Lobby_') ? 4.2 : 6.2) * m.interiorMult * (showCeiling ? 1.0 : 0.35)}
          distance={9.5}
          decay={2}
        />
      ))}

      {/* Lush trees, palms, shrubs, garden lawn & compound anchoring the 1st floor */}
      <Surroundings mood={mood} />
    </>
  )
}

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
      intensity={mood === 'evening' ? 3.2 : 1.75}
      distance={6.5}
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
// TOUCH VIRTUAL JOYSTICK (for smooth thumb-driven Free Walk on mobile & touch)
// -----------------------------------------------------------------------------
const VirtualJoystick: React.FC<{
  onMove: (fwd: number, right: number) => void
}> = ({ onMove }) => {
  const baseRef = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const activeIdRef = useRef<number | null>(null)
  const MAX_R = 30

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
    setKnob({ x: kx, y: ky })
    onMove(-ky / MAX_R, kx / MAX_R)
  }

  const reset = () => {
    activeIdRef.current = null
    setKnob({ x: 0, y: 0 })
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
      className="pointer-events-auto relative flex h-24 w-24 touch-none items-center justify-center rounded-full border border-amber-300/40 bg-zinc-950/50 backdrop-blur-md shadow-2xl"
      aria-label="Walk Joystick"
    >
      <div className="h-14 w-14 rounded-full border border-white/10" />
      <div
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        className="absolute h-10 w-10 rounded-full border border-amber-200/80 bg-amber-300/75 shadow-lg transition-transform duration-75"
      />
    </div>
  )
}

// -----------------------------------------------------------------------------
// LOADING OVERLAY
// -----------------------------------------------------------------------------
const LoadingScreen: React.FC = () => {
  const { progress, active } = useProgress()
  if (!active && progress >= 100) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950/92 backdrop-blur-md">
      <div className="flex flex-col items-center gap-4 px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/30 bg-amber-300/10">
          <Sparkles className="h-6 w-6 text-amber-300 animate-pulse" />
        </div>
        <h2 className="text-lg font-light tracking-wide text-zinc-100">
          Loading 3D Walkthrough
        </h2>
        <div className="mt-1 h-1 w-56 overflow-hidden rounded-full bg-zinc-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-amber-200 transition-all duration-300"
            style={{ width: `${Math.max(8, Math.round(progress))}%` }}
          />
        </div>
        <p className="font-mono text-xs text-zinc-500">{Math.round(progress)}%</p>
      </div>
    </div>
  )
}

// -----------------------------------------------------------------------------
// MAIN EXPORTED COMPONENT
// -----------------------------------------------------------------------------
export const PremiumWalkthrough: React.FC = () => {
  const [meta, setMeta] = useState<SceneMeta | null>(null)
  const [mood, setMood] = useState<LightingMood>('golden')
  const [showCeiling, setShowCeiling] = useState(true)
  const [navMode, setNavMode] = useState<NavMode>('orbit')
  const [tourPlaying, setTourPlaying] = useState(false)
  const [tourProgress, setTourProgress] = useState(0)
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
  const yOffset = (activeFloor - 1) * 3.0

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

  const fmtTime = (sec: number) => {
    const s = Math.max(0, Math.floor(sec))
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }

  const tourDurSec = (meta?.tourDurationSec || 130.0) * 1.5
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
          dpr={[1, 2]}
          camera={{ position: [0, 1.56, 2.24], fov: 62, near: 0.08, far: 260 }}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: MOODS[mood].exposure,
            powerPreference: 'high-performance',
          }}
        >
          <Suspense fallback={null}>
            <LightingRig mood={mood} meta={meta} showCeiling={showCeiling} yOffset={yOffset} />
            <LuxuryFirstFloorModel
              showCeiling={showCeiling}
              emissiveMult={MOODS[mood].emissiveMult}
              activeFloor={activeFloor}
              viewScope={viewScope}
              hoveredFloor={hoveredFloor}
              onHoverFloor={setHoveredFloor}
              onSelectFloor={selectFloor}
              evening={mood === 'evening'}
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
              tourProgress={tourProgress}
              tourSpeed={tourSpeed}
              onTourProgress={setTourProgress}
              onTourStopChange={setTourStop}
              flyTarget={flyTarget}
              onFlyDone={() => setFlyTarget(null)}
              walkMoveRef={walkMoveRef}
              yOffset={yOffset}
            />
          </Suspense>
        </Canvas>
      </ViewerErrorBoundary>

      <LoadingScreen />

      {/* Pure Fullscreen Exit Pill (only control visible in Fullscreen / Cinema mode!) */}
      {isFullscreen && (
        <>
          <button
            onClick={exitFullscreen}
            className="fixed right-3 top-3 z-40 flex items-center gap-1.5 rounded-full border border-white/20 bg-zinc-950/55 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md transition hover:bg-zinc-900/85"
            title="Exit Fullscreen"
          >
            <Minimize2 className="h-3.5 w-3.5 text-amber-300" />
            <span>Exit</span>
          </button>
          {rotateHint && (
            <div className="pointer-events-none fixed left-1/2 top-1/2 z-40 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-2xl border border-amber-300/40 bg-zinc-950/85 px-4 py-2.5 text-xs text-amber-100 shadow-2xl backdrop-blur-xl">
              <RotateCw className="h-4 w-4 animate-spin text-amber-300" />
              <span>Rotate phone sideways for full landscape view</span>
            </div>
          )}
        </>
      )}

      {/* Compact Top-Right Floating Controls (no heavy title bar, tiny footprint on mobile!) */}
      {!isFullscreen && (
        <header className="pointer-events-none fixed right-2 top-2 z-20 flex items-center gap-1 sm:right-4 sm:top-4 sm:gap-2">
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

      {/* Bottom Dock: Extra-Slim on Mobile, Full Bar on Desktop (hidden in Fullscreen!) */}
      {!isFullscreen && (
        <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col p-1.5 sm:p-4">
          <div className="pointer-events-auto mx-auto flex w-full max-w-6xl flex-col gap-1 rounded-xl border border-white/10 bg-zinc-950/80 p-1 backdrop-blur-xl shadow-2xl sm:gap-1.5 sm:rounded-2xl sm:p-2.5">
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

            {/* Ultra-Slim Playback Bar */}
            <div className="flex items-center gap-1.5 px-0.5 sm:gap-2.5">
              <button
                onClick={toggleTour}
                className="flex h-7 shrink-0 items-center gap-1 rounded-lg bg-amber-300 px-2 text-[10px] font-semibold text-zinc-950 transition hover:bg-amber-200 sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs"
              >
                {tourPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{tourPlaying ? 'Pause' : 'Tour'}</span>
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.001}
                value={tourProgress}
                onChange={(e) => {
                  setTourProgress(parseFloat(e.target.value))
                  if (!tourPlaying) {
                    setShowCeiling(true)
                    setNavMode('orbit')
                    setTourPlaying(true)
                  }
                }}
                className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-zinc-700 accent-amber-300"
              />

              <span className="shrink-0 font-mono text-[9px] text-zinc-400 sm:text-[10px]">
                {fmtTime(tourProgress * tourDurSec)}
                <span className="hidden sm:inline"> / {fmtTime(tourDurSec)}</span>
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
                className="flex h-7 shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-white/5 px-2 text-[10px] font-medium text-zinc-200 hover:text-white sm:h-8 sm:gap-1 sm:px-2.5 sm:text-[11px]"
                title={drawerOpen ? 'Hide Flats & Rooms' : 'Show Flats & Rooms'}
              >
                <span>Rooms</span>
                {drawerOpen ? <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <ChevronUp className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
              </button>

              <button
                onClick={() => {
                  setTourPlaying(false)
                  setTourProgress(0)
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
