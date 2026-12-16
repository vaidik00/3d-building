import React, { useState } from 'react'
import {
  ChevronRight,
  Eye,
  EyeOff,
  Home,
  Info,
  Layers,
  Sofa,
  X,
} from 'lucide-react'
import { BUILDING_FLOORS, BUILDING_METADATA } from '../architecture/buildingSpec'
import { useExplorerStore, type WallGroupKey } from '../store/useExplorerStore'

interface SidePanelProps {
  open: boolean
  onClose: () => void
}

type TabId = 'explore' | 'visibility' | 'info'

export const SidePanel: React.FC<SidePanelProps> = ({ open, onClose }) => {
  const [tab, setTab] = useState<TabId>('explore')

  const activeFloorId = useExplorerStore((s) => s.activeFloorId)
  const visibleFloors = useExplorerStore((s) => s.visibleFloors)
  const hiddenWallGroups = useExplorerStore((s) => s.hiddenWallGroups)
  const showFurniture = useExplorerStore((s) => s.showFurniture)
  const showRoofsAndCeilings = useExplorerStore((s) => s.showRoofsAndCeilings)
  const selectedFlatId = useExplorerStore((s) => s.selectedFlatId)
  const selectedRoomId = useExplorerStore((s) => s.selectedRoomId)

  const setActiveFloor = useExplorerStore((s) => s.setActiveFloor)
  const toggleFloorVisibility = useExplorerStore((s) => s.toggleFloorVisibility)
  const toggleWallGroup = useExplorerStore((s) => s.toggleWallGroup)
  const setShowFurniture = useExplorerStore((s) => s.setShowFurniture)
  const setShowRoofsAndCeilings = useExplorerStore((s) => s.setShowRoofsAndCeilings)
  const selectFlat = useExplorerStore((s) => s.selectFlat)
  const selectRoom = useExplorerStore((s) => s.selectRoom)

  if (!open) return null

  const activeFloor =
    BUILDING_FLOORS.find((f) => f.id === activeFloorId) ??
    BUILDING_FLOORS.find((f) => f.id === 'floor-1')!

  const wallLabels: Array<{ key: WallGroupKey; label: string }> = [
    { key: 'north', label: 'North Exterior Walls' },
    { key: 'south', label: 'South Exterior Walls' },
    { key: 'west', label: 'West Exterior Walls' },
    { key: 'east', label: 'East Exterior Walls' },
    { key: 'interior', label: 'Interior Partition Walls' },
  ]

  return (
    <aside className="pointer-events-auto absolute bottom-16 left-2 right-2 max-h-[52vh] sm:top-20 sm:bottom-20 sm:left-3 sm:right-auto sm:max-h-none sm:w-80 z-20 flex flex-col rounded-2xl border border-white/10 bg-zinc-950/85 backdrop-blur-xl shadow-2xl overflow-hidden">
      {/* Panel Header Tabs */}
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setTab('explore')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              tab === 'explore' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Floors & Rooms
          </button>
          <button
            onClick={() => setTab('visibility')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              tab === 'visibility' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Cutaway
          </button>
          <button
            onClick={() => setTab('info')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              tab === 'info' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Specs
          </button>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white transition"
          aria-label="Close side panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {tab === 'explore' && (
          <>
            {/* Floor Selector */}
            <div>
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-amber-400" />
                  Floor Levels
                </span>
                <button
                  onClick={() => setActiveFloor('all')}
                  className={`text-[11px] font-medium ${
                    activeFloorId === 'all' ? 'text-amber-400' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Show All
                </button>
              </div>
              <div className="space-y-1">
                {BUILDING_FLOORS.map((floor) => {
                  const isActive = activeFloorId === floor.id
                  const isVisible = visibleFloors[floor.id]
                  return (
                    <div
                      key={floor.id}
                      className={`flex items-center justify-between rounded-xl border px-2.5 py-2 transition ${
                        isActive
                          ? 'border-amber-400/50 bg-amber-400/10'
                          : 'border-white/5 bg-zinc-900/50 hover:border-white/15'
                      }`}
                    >
                      <button
                        onClick={() => setActiveFloor(floor.id)}
                        className="flex flex-1 items-center gap-2 text-left"
                      >
                        <span className="font-mono-tech text-[11px] rounded bg-white/10 px-1.5 py-0.5 text-zinc-200">
                          {floor.shortLabel}
                        </span>
                        <span className="text-xs font-medium text-zinc-200 truncate">
                          {floor.label.split(' (')[0]}
                        </span>
                      </button>
                      <button
                        onClick={() => toggleFloorVisibility(floor.id)}
                        className="ml-2 rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                        title={isVisible ? 'Hide floor' : 'Show floor'}
                      >
                        {isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-zinc-600" />}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Apartments on Active Floor */}
            {activeFloor.apartments.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <Home className="h-3.5 w-3.5 text-amber-400" />
                  <span>Apartments · {activeFloor.shortLabel}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {activeFloor.apartments.map((flat) => {
                    const isSelected = selectedFlatId === flat.id
                    return (
                      <button
                        key={flat.id}
                        onClick={() => selectFlat(isSelected ? null : flat.id, activeFloor.id)}
                        className={`rounded-xl border p-2 text-left transition ${
                          isSelected
                            ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                            : 'border-white/5 bg-zinc-900/60 text-zinc-300 hover:border-white/20'
                        }`}
                      >
                        <div className="text-xs font-semibold">Flat {flat.id}</div>
                        <div className="text-[10px] text-zinc-400">C/A {flat.carpetAreaSqm} m²</div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Rooms List */}
            <div>
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <span>
                  Rooms {selectedFlatId ? `· Flat ${selectedFlatId}` : `· ${activeFloor.shortLabel}`}
                </span>
                {selectedRoomId && (
                  <button
                    onClick={() => selectRoom(null)}
                    className="text-[11px] text-amber-400 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="space-y-1">
                {activeFloor.rooms
                  .filter((r) => !selectedFlatId || r.flatId === selectedFlatId)
                  .map((room) => {
                    const isSel = selectedRoomId === room.id
                    return (
                      <button
                        key={room.id}
                        onClick={() => selectRoom(room.id, activeFloor.id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-2 text-left transition ${
                          isSel
                            ? 'border-sky-400 bg-sky-400/15 text-sky-200'
                            : 'border-white/5 bg-zinc-900/40 text-zinc-300 hover:border-white/15'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-medium">
                            {room.flatId ? `${room.flatId} · ` : ''}
                            {room.name}
                          </div>
                          <div className="font-mono-tech text-[10px] text-zinc-400">
                            {room.dimensionsLabel} · {room.areaSqm.toFixed(1)} m²
                          </div>
                        </div>
                        <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
                      </button>
                    )
                  })}
              </div>
            </div>
          </>
        )}

        {tab === 'visibility' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Scene Elements
              </div>
              <button
                onClick={() => setShowRoofsAndCeilings(!showRoofsAndCeilings)}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-200"
              >
                <span>Terrace & Roof Slab</span>
                <span className={showRoofsAndCeilings ? 'text-emerald-400' : 'text-zinc-500'}>
                  {showRoofsAndCeilings ? 'Visible' : 'Hidden'}
                </span>
              </button>
              <button
                onClick={() => setShowFurniture(!showFurniture)}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-200"
              >
                <span className="flex items-center gap-2">
                  <Sofa className="h-3.5 w-3.5 text-amber-400" />
                  Interior Furniture
                </span>
                <span className={showFurniture ? 'text-emerald-400' : 'text-zinc-500'}>
                  {showFurniture ? 'Visible' : 'Hidden'}
                </span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Wall Cutaway Controls
              </div>
              {wallLabels.map((w) => {
                const isHidden = hiddenWallGroups[w.key]
                return (
                  <button
                    key={w.key}
                    onClick={() => toggleWallGroup(w.key)}
                    className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-200 hover:border-white/20"
                  >
                    <span>{w.label}</span>
                    {isHidden ? (
                      <EyeOff className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {tab === 'info' && (
          <div className="space-y-3 text-xs text-zinc-300">
            <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-amber-400">
                <Info className="h-3.5 w-3.5" />
                <span>Verified Drawing Schedule</span>
              </div>
              <div className="grid grid-cols-2 gap-y-1 text-[11px]">
                <span className="text-zinc-400">Plot Area:</span>
                <span className="font-mono-tech">{BUILDING_METADATA.plotAreaSqm} sq.mt.</span>
                <span className="text-zinc-400">Total B/UP Area:</span>
                <span className="font-mono-tech">{BUILDING_METADATA.totalBuiltUpSqm} sq.mt.</span>
                <span className="text-zinc-400">Footprint:</span>
                <span className="font-mono-tech">18.51 × 19.91 m</span>
                <span className="text-zinc-400">Total Height:</span>
                <span className="font-mono-tech">15.90 m (G+3+OHT)</span>
                <span className="text-zinc-400">Architect:</span>
                <span>{BUILDING_METADATA.architect}</span>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-3 space-y-2">
              <div className="font-semibold text-zinc-200">Architectural Assumptions</div>
              <ul className="space-y-1.5 text-[11px] text-zinc-400 list-disc pl-4">
                {BUILDING_METADATA.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
