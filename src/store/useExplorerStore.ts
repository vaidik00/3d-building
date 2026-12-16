import { create } from 'zustand'
import type { FloorId } from '../architecture/types'

export type ExplorerMode = 'orbit' | 'walkthrough'
export type CameraPreset =
  | 'perspective'
  | 'dollhouse'
  | 'top'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'exterior'

export type GraphicsQuality = 'high' | 'medium' | 'performance'
export type WallGroupKey = 'north' | 'south' | 'west' | 'east' | 'interior'

interface ExplorerState {
  mode: ExplorerMode
  cameraPreset: CameraPreset
  cameraTrigger: number
  zoomDelta: number
  zoomTrigger: number

  activeFloorId: FloorId | 'all'
  visibleFloors: Record<FloorId, boolean>
  hiddenWallGroups: Record<WallGroupKey, boolean>
  dollhouseMode: boolean
  showFurniture: boolean
  showRoofsAndCeilings: boolean

  selectedFlatId: string | null
  selectedRoomId: string | null

  graphicsQuality: GraphicsQuality
  sunTimeHours: number // 6 to 19 (daylight simulation)
  isPointerLocked: boolean
  walkthroughRoomLabel: string
  walkthroughFloorLabel: string

  // Mobile virtual joystick & look deltas
  mobileMove: { x: number; y: number }
  mobileLook: { dx: number; dy: number }

  // Actions
  setMode: (mode: ExplorerMode) => void
  triggerCameraPreset: (preset: CameraPreset) => void
  triggerZoom: (delta: number) => void
  setActiveFloor: (floorId: FloorId | 'all') => void
  toggleFloorVisibility: (floorId: FloorId) => void
  toggleWallGroup: (group: WallGroupKey) => void
  setDollhouseMode: (enabled: boolean) => void
  setShowFurniture: (show: boolean) => void
  setShowRoofsAndCeilings: (show: boolean) => void
  selectFlat: (flatId: string | null, floorId?: FloorId) => void
  selectRoom: (roomId: string | null, floorId?: FloorId) => void
  setGraphicsQuality: (quality: GraphicsQuality) => void
  setSunTimeHours: (hours: number) => void
  setPointerLocked: (locked: boolean) => void
  setWalkthroughLocation: (floorLabel: string, roomLabel: string) => void
  setMobileMove: (x: number, y: number) => void
  addMobileLook: (dx: number, dy: number) => void
  consumeMobileLook: () => { dx: number; dy: number }
  resetAllView: () => void
}

export const useExplorerStore = create<ExplorerState>((set, get) => ({
  mode: 'orbit',
  cameraPreset: 'perspective',
  cameraTrigger: 0,
  zoomDelta: 0,
  zoomTrigger: 0,

  activeFloorId: 'all',
  visibleFloors: {
    ground: true,
    'floor-1': true,
    'floor-2': true,
    'floor-3': true,
    terrace: true,
  },
  hiddenWallGroups: {
    north: false,
    south: false,
    west: false,
    east: false,
    interior: false,
  },
  dollhouseMode: false,
  showFurniture: true,
  showRoofsAndCeilings: true,

  selectedFlatId: null,
  selectedRoomId: null,

  graphicsQuality: 'high',
  sunTimeHours: 10.5,
  isPointerLocked: false,
  walkthroughRoomLabel: 'Central Lobby',
  walkthroughFloorLabel: 'First Floor',

  mobileMove: { x: 0, y: 0 },
  mobileLook: { dx: 0, dy: 0 },

  setMode: (mode) =>
    set({
      mode,
      isPointerLocked: false,
      // Ensure floors are visible when entering walkthrough
      ...(mode === 'walkthrough'
        ? {
            dollhouseMode: false,
            visibleFloors: {
              ground: true,
              'floor-1': true,
              'floor-2': true,
              'floor-3': true,
              terrace: true,
            },
          }
        : {}),
    }),

  triggerCameraPreset: (preset) =>
    set((s) => ({
      mode: 'orbit',
      cameraPreset: preset,
      cameraTrigger: s.cameraTrigger + 1,
      dollhouseMode: preset === 'dollhouse',
      selectedRoomId: null,
      selectedFlatId: null,
      ...(preset === 'dollhouse'
        ? {
            showRoofsAndCeilings: false,
            visibleFloors: {
              ground: true,
              'floor-1': true,
              'floor-2': true,
              'floor-3': false,
              terrace: false,
            },
          }
        : preset === 'exterior'
          ? {
              showRoofsAndCeilings: true,
              visibleFloors: {
                ground: true,
                'floor-1': true,
                'floor-2': true,
                'floor-3': true,
                terrace: true,
              },
            }
          : {}),
    })),

  triggerZoom: (delta) =>
    set((s) => ({
      zoomDelta: delta,
      zoomTrigger: s.zoomTrigger + 1,
    })),

  setActiveFloor: (floorId) =>
    set(() => {
      if (floorId === 'all') {
        return {
          activeFloorId: 'all',
          visibleFloors: {
            ground: true,
            'floor-1': true,
            'floor-2': true,
            'floor-3': true,
            terrace: true,
          },
          showRoofsAndCeilings: true,
        }
      }
      const order: FloorId[] = ['ground', 'floor-1', 'floor-2', 'floor-3', 'terrace']
      const idx = order.indexOf(floorId)
      return {
        activeFloorId: floorId,
        visibleFloors: {
          ground: idx >= 0,
          'floor-1': idx >= 1,
          'floor-2': idx >= 2,
          'floor-3': idx >= 3,
          terrace: idx >= 4,
        },
        // Hide upper ceiling when inspecting a specific floor so interior is visible from above
        showRoofsAndCeilings: floorId === 'terrace',
      }
    }),

  toggleFloorVisibility: (floorId) =>
    set((s) => ({
      visibleFloors: {
        ...s.visibleFloors,
        [floorId]: !s.visibleFloors[floorId],
      },
    })),

  toggleWallGroup: (group) =>
    set((s) => ({
      hiddenWallGroups: {
        ...s.hiddenWallGroups,
        [group]: !s.hiddenWallGroups[group],
      },
    })),

  setDollhouseMode: (enabled) =>
    set((s) => ({
      dollhouseMode: enabled,
      showRoofsAndCeilings: !enabled,
      cameraPreset: enabled ? 'dollhouse' : 'perspective',
      cameraTrigger: s.cameraTrigger + 1,
      visibleFloors: enabled
        ? {
            ground: true,
            'floor-1': true,
            'floor-2': true,
            'floor-3': false,
            terrace: false,
          }
        : {
            ground: true,
            'floor-1': true,
            'floor-2': true,
            'floor-3': true,
            terrace: true,
          },
    })),

  setShowFurniture: (show) => set({ showFurniture: show }),
  setShowRoofsAndCeilings: (show) => set({ showRoofsAndCeilings: show }),

  selectFlat: (flatId, floorId) =>
    set((s) => ({
      selectedFlatId: flatId,
      selectedRoomId: null,
      ...(floorId
        ? {
            activeFloorId: floorId,
            showRoofsAndCeilings: false,
            visibleFloors: {
              ground: true,
              'floor-1': floorId === 'floor-1' || floorId === 'floor-2' || floorId === 'floor-3',
              'floor-2': floorId === 'floor-2' || floorId === 'floor-3',
              'floor-3': floorId === 'floor-3',
              terrace: false,
            },
          }
        : {}),
      cameraTrigger: s.cameraTrigger + 1,
    })),

  selectRoom: (roomId, floorId) =>
    set((s) => ({
      selectedRoomId: roomId,
      ...(floorId
        ? {
            activeFloorId: floorId,
            showRoofsAndCeilings: false,
            visibleFloors: {
              ground: true,
              'floor-1': floorId === 'floor-1' || floorId === 'floor-2' || floorId === 'floor-3',
              'floor-2': floorId === 'floor-2' || floorId === 'floor-3',
              'floor-3': floorId === 'floor-3',
              terrace: false,
            },
          }
        : {}),
      cameraTrigger: s.cameraTrigger + 1,
    })),

  setGraphicsQuality: (quality) => set({ graphicsQuality: quality }),
  setSunTimeHours: (hours) => set({ sunTimeHours: hours }),
  setPointerLocked: (locked) => set({ isPointerLocked: locked }),
  setWalkthroughLocation: (walkthroughFloorLabel, walkthroughRoomLabel) =>
    set({ walkthroughFloorLabel, walkthroughRoomLabel }),

  setMobileMove: (x, y) => set({ mobileMove: { x, y } }),
  addMobileLook: (dx, dy) =>
    set((s) => ({
      mobileLook: { dx: s.mobileLook.dx + dx, dy: s.mobileLook.dy + dy },
    })),
  consumeMobileLook: () => {
    const current = get().mobileLook
    if (current.dx !== 0 || current.dy !== 0) {
      set({ mobileLook: { dx: 0, dy: 0 } })
    }
    return current
  },

  resetAllView: () =>
    set((s) => ({
      mode: 'orbit',
      cameraPreset: 'perspective',
      cameraTrigger: s.cameraTrigger + 1,
      activeFloorId: 'all',
      dollhouseMode: false,
      showRoofsAndCeilings: true,
      selectedFlatId: null,
      selectedRoomId: null,
      visibleFloors: {
        ground: true,
        'floor-1': true,
        'floor-2': true,
        'floor-3': true,
        terrace: true,
      },
      hiddenWallGroups: {
        north: false,
        south: false,
        west: false,
        east: false,
        interior: false,
      },
    })),
}))
