import React, { useEffect, useRef } from 'react'
import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { BUILDING_FLOORS } from '../architecture/buildingSpec'
import { useExplorerStore, type CameraPreset } from '../store/useExplorerStore'
import { identifyRoomAt, resolveWalkthroughMovement } from './collision'

const PRESET_VIEWS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  perspective: { pos: [24, 18, 24], target: [0, 5.5, 0] },
  exterior: { pos: [26, 14, -24], target: [0, 6.0, 0] },
  dollhouse: { pos: [18, 22, 18], target: [0, 3.5, 0] },
  top: { pos: [0, 36, 0.01], target: [0, 4.5, 0] },
  front: { pos: [0, 7.5, -30], target: [0, 6.5, 0] },
  back: { pos: [0, 7.5, 30], target: [0, 6.5, 0] },
  left: { pos: [-30, 7.5, 0], target: [0, 6.5, 0] },
  right: { pos: [30, 7.5, 0], target: [0, 6.5, 0] },
}

const EYE_HEIGHT = 1.62
const WALK_SPEED = 4.2
const SPRINT_MULTIPLIER = 1.65

export const CameraRig: React.FC = () => {
  const orbitRef = useRef<OrbitControlsImpl | null>(null)
  const { camera, gl } = useThree()

  const mode = useExplorerStore((s) => s.mode)
  const cameraPreset = useExplorerStore((s) => s.cameraPreset)
  const cameraTrigger = useExplorerStore((s) => s.cameraTrigger)
  const zoomDelta = useExplorerStore((s) => s.zoomDelta)
  const zoomTrigger = useExplorerStore((s) => s.zoomTrigger)
  const selectedFlatId = useExplorerStore((s) => s.selectedFlatId)
  const selectedRoomId = useExplorerStore((s) => s.selectedRoomId)
  const activeFloorId = useExplorerStore((s) => s.activeFloorId)
  const setPointerLocked = useExplorerStore((s) => s.setPointerLocked)
  const setWalkthroughLocation = useExplorerStore((s) => s.setWalkthroughLocation)
  const consumeMobileLook = useExplorerStore((s) => s.consumeMobileLook)

  // Smooth camera transition targets for Orbit mode
  const animRef = useRef<{
    active: boolean
    targetPos: THREE.Vector3
    targetLook: THREE.Vector3
  }>({
    active: false,
    targetPos: new THREE.Vector3(24, 18, 24),
    targetLook: new THREE.Vector3(0, 5.5, 0),
  })

  // First-person walkthrough state
  const keysRef = useRef<Record<string, boolean>>({})
  const playerRef = useRef({ x: 0, y: 3.0, z: 0.5, yaw: Math.PI, pitch: 0 })
  const lastRoomCheckRef = useRef(0)

  // Trigger camera preset / room / flat transitions in Orbit mode
  useEffect(() => {
    if (mode !== 'orbit') return

    // If a specific room is selected, fly directly to inspect it
    if (selectedRoomId) {
      for (const floor of BUILDING_FLOORS) {
        const room = floor.rooms.find((r) => r.id === selectedRoomId)
        if (room) {
          const [minX, minZ, maxX, maxZ] = room.bounds
          const cx = (minX + maxX) / 2
          const cz = (minZ + maxZ) / 2
          animRef.current = {
            active: true,
            targetPos: new THREE.Vector3(cx + 4.8, floor.elevation + 6.2, cz + 4.8),
            targetLook: new THREE.Vector3(cx, floor.elevation + 1.0, cz),
          }
          return
        }
      }
    }

    // If a specific flat is selected, focus on that flat
    if (selectedFlatId) {
      for (const floor of BUILDING_FLOORS) {
        const flat = floor.apartments.find((a) => a.id === selectedFlatId)
        if (flat && flat.rooms.length > 0) {
          const cx =
            flat.rooms.reduce((acc, r) => acc + (r.bounds[0] + r.bounds[2]) / 2, 0) /
            flat.rooms.length
          const cz =
            flat.rooms.reduce((acc, r) => acc + (r.bounds[1] + r.bounds[3]) / 2, 0) /
            flat.rooms.length
          animRef.current = {
            active: true,
            targetPos: new THREE.Vector3(cx + (cx < 0 ? -9 : 9), floor.elevation + 10.5, cz + (cz < 0 ? -9 : 9)),
            targetLook: new THREE.Vector3(cx, floor.elevation + 1.2, cz),
          }
          return
        }
      }
    }

    const view = PRESET_VIEWS[cameraPreset]
    const floorElev =
      activeFloorId !== 'all'
        ? (BUILDING_FLOORS.find((f) => f.id === activeFloorId)?.elevation ?? 0)
        : 0

    animRef.current = {
      active: true,
      targetPos: new THREE.Vector3(view.pos[0], view.pos[1] + (activeFloorId !== 'all' ? floorElev * 0.5 : 0), view.pos[2]),
      targetLook: new THREE.Vector3(view.target[0], activeFloorId !== 'all' ? floorElev + 1.2 : view.target[1], view.target[2]),
    }
  }, [cameraTrigger, cameraPreset, selectedRoomId, selectedFlatId, activeFloorId, mode])

  // Zoom button triggers
  useEffect(() => {
    if (mode !== 'orbit' || zoomTrigger === 0 || !orbitRef.current) return
    const controls = orbitRef.current
    const dir = new THREE.Vector3().subVectors(camera.position, controls.target)
    const dist = dir.length()
    const nextDist = Math.max(4, Math.min(65, dist + zoomDelta))
    dir.normalize().multiplyScalar(nextDist)
    camera.position.copy(controls.target).add(dir)
    controls.update()
  }, [zoomTrigger, zoomDelta, camera, mode])

  // Initialize Walkthrough spawn point when switching to Mode B
  useEffect(() => {
    if (mode !== 'walkthrough') {
      if (document.pointerLockElement) {
        document.exitPointerLock()
      }
      return
    }

    // Spawn in the active floor's Central Lobby (or First Floor Central Lobby by default)
    const targetFloor =
      BUILDING_FLOORS.find((f) => f.id === activeFloorId) ??
      BUILDING_FLOORS.find((f) => f.id === 'floor-1')!

    let spawnX = 0
    let spawnZ = 0.0
    if (targetFloor.id === 'ground') {
      spawnX = 0
      spawnZ = -11.5 // Outside North Entrance facing Stilt & Staircase
    }

    playerRef.current = {
      x: spawnX,
      y: targetFloor.elevation,
      z: spawnZ,
      yaw: targetFloor.id === 'ground' ? Math.PI : Math.PI / 2,
      pitch: 0,
    }
    camera.position.set(spawnX, targetFloor.elevation + EYE_HEIGHT, spawnZ)
    camera.rotation.order = 'YXZ'
    camera.rotation.set(0, playerRef.current.yaw, 0)

    const loc = identifyRoomAt(spawnX, targetFloor.elevation, spawnZ)
    setWalkthroughLocation(loc.floorLabel, loc.roomLabel)
  }, [mode, activeFloorId, camera, setWalkthroughLocation])

  // Keyboard & Pointer Lock listeners for Walkthrough mode
  useEffect(() => {
    if (mode !== 'walkthrough') return

    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true
    }
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false
    }
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== gl.domElement) return
      playerRef.current.yaw -= e.movementX * 0.0022
      playerRef.current.pitch = Math.max(
        -Math.PI / 2.2,
        Math.min(Math.PI / 2.2, playerRef.current.pitch - e.movementY * 0.0022)
      )
    }
    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === gl.domElement)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousemove', onMouseMove)
    document.addEventListener('pointerlockchange', onPointerLockChange)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('pointerlockchange', onPointerLockChange)
      keysRef.current = {}
    }
  }, [mode, gl.domElement, setPointerLocked])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)

    if (mode === 'orbit') {
      if (animRef.current.active && orbitRef.current) {
        camera.position.lerp(animRef.current.targetPos, 0.1)
        orbitRef.current.target.lerp(animRef.current.targetLook, 0.1)
        orbitRef.current.update()
        if (
          camera.position.distanceTo(animRef.current.targetPos) < 0.08 &&
          orbitRef.current.target.distanceTo(animRef.current.targetLook) < 0.08
        ) {
          animRef.current.active = false
        }
      }
      return
    }

    // Walkthrough Mode Update
    const mobileLook = consumeMobileLook()
    if (mobileLook.dx !== 0 || mobileLook.dy !== 0) {
      playerRef.current.yaw -= mobileLook.dx * 0.004
      playerRef.current.pitch = Math.max(
        -Math.PI / 2.2,
        Math.min(Math.PI / 2.2, playerRef.current.pitch - mobileLook.dy * 0.004)
      )
    }

    const keys = keysRef.current
    const mobileMove = useExplorerStore.getState().mobileMove

    let forward = 0
    let strafe = 0
    if (keys['KeyW'] || keys['ArrowUp']) forward += 1
    if (keys['KeyS'] || keys['ArrowDown']) forward -= 1
    if (keys['KeyD'] || keys['ArrowRight']) strafe += 1
    if (keys['KeyA'] || keys['ArrowLeft']) strafe -= 1

    forward += mobileMove.y
    strafe += mobileMove.x

    if (Math.abs(forward) > 0.01 || Math.abs(strafe) > 0.01) {
      const len = Math.hypot(forward, strafe)
      if (len > 1) {
        forward /= len
        strafe /= len
      }
      const speed =
        WALK_SPEED * (keys['ShiftLeft'] || keys['ShiftRight'] ? SPRINT_MULTIPLIER : 1) * dt
      const yaw = playerRef.current.yaw
      const sinY = Math.sin(yaw)
      const cosY = Math.cos(yaw)

      // Forward vector in Three.js is (-sin(yaw), 0, -cos(yaw)); right is (cos(yaw), 0, -sin(yaw))
      const dx = (-sinY * forward + cosY * strafe) * speed
      const dz = (-cosY * forward - sinY * strafe) * speed

      const next = resolveWalkthroughMovement(
        playerRef.current.x,
        playerRef.current.y,
        playerRef.current.z,
        playerRef.current.x + dx,
        playerRef.current.z + dz
      )
      playerRef.current.x = next.x
      playerRef.current.y = THREE.MathUtils.lerp(playerRef.current.y, next.y, 0.35)
      playerRef.current.z = next.z
    }

    camera.position.set(
      playerRef.current.x,
      playerRef.current.y + EYE_HEIGHT,
      playerRef.current.z
    )
    camera.rotation.order = 'YXZ'
    camera.rotation.set(playerRef.current.pitch, playerRef.current.yaw, 0)

    // Periodically update current room indicator
    lastRoomCheckRef.current += dt
    if (lastRoomCheckRef.current > 0.2) {
      lastRoomCheckRef.current = 0
      const loc = identifyRoomAt(playerRef.current.x, playerRef.current.y, playerRef.current.z)
      setWalkthroughLocation(loc.floorLabel, loc.roomLabel)
    }
  })

  if (mode === 'orbit') {
    return (
      <OrbitControls
        ref={orbitRef}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        minDistance={3.5}
        maxDistance={65}
        maxPolarAngle={Math.PI * 0.495}
        onStart={() => {
          animRef.current.active = false
        }}
      />
    )
  }

  return null
}
