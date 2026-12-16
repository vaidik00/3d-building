import React from 'react'
import {
  Box,
  Home,
  Layers,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useExplorerStore, type CameraPreset } from '../store/useExplorerStore'

const PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'perspective', label: '3D' },
  { id: 'dollhouse', label: 'Dollhouse' },
  { id: 'top', label: 'Top' },
  { id: 'front', label: 'North' },
  { id: 'back', label: 'South' },
  { id: 'left', label: 'West' },
  { id: 'right', label: 'East' },
  { id: 'exterior', label: 'Exterior' },
]

export const ViewerToolbar: React.FC = () => {
  const mode = useExplorerStore((s) => s.mode)
  const cameraPreset = useExplorerStore((s) => s.cameraPreset)
  const dollhouseMode = useExplorerStore((s) => s.dollhouseMode)
  const triggerCameraPreset = useExplorerStore((s) => s.triggerCameraPreset)
  const triggerZoom = useExplorerStore((s) => s.triggerZoom)
  const resetAllView = useExplorerStore((s) => s.resetAllView)
  const setDollhouseMode = useExplorerStore((s) => s.setDollhouseMode)

  if (mode !== 'orbit') return null

  return (
    <div className="pointer-events-auto absolute bottom-2.5 sm:bottom-4 left-1/2 z-20 -translate-x-1/2 flex flex-nowrap items-center gap-1 sm:gap-1.5 rounded-xl sm:rounded-2xl border border-white/10 bg-zinc-950/80 px-2 py-1.5 sm:px-3 sm:py-2 backdrop-blur-xl shadow-2xl max-w-[96vw] overflow-x-auto">
      {/* Zoom & Reset */}
      <div className="flex items-center gap-0.5 sm:gap-1 pr-1.5 sm:pr-2 border-r border-white/10 shrink-0">
        <button
          onClick={() => triggerZoom(-4.5)}
          className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white transition"
          title="Zoom In"
          aria-label="Zoom In"
        >
          <ZoomIn className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>
        <button
          onClick={() => triggerZoom(4.5)}
          className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white transition"
          title="Zoom Out"
          aria-label="Zoom Out"
        >
          <ZoomOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>
        <button
          onClick={resetAllView}
          className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white transition"
          title="Reset Camera & Visibility"
          aria-label="Reset View"
        >
          <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>
      </div>

      {/* Camera Presets */}
      <div className="flex flex-nowrap items-center gap-0.5 sm:gap-1 shrink-0">
        {PRESETS.map((p) => {
          const active = cameraPreset === p.id
          return (
            <button
              key={p.id}
              onClick={() => triggerCameraPreset(p.id)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap transition ${
                active
                  ? 'bg-amber-400 text-zinc-950'
                  : 'text-zinc-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {p.id === 'dollhouse' && <Layers className="h-3 w-3" />}
              {p.id === 'exterior' && <Home className="h-3 w-3" />}
              {p.id === 'perspective' && <Box className="h-3 w-3" />}
              <span>{p.label}</span>
            </button>
          )
        })}
      </div>

      {/* Quick Dollhouse Toggle */}
      <button
        onClick={() => setDollhouseMode(!dollhouseMode)}
        className={`hidden md:flex items-center gap-1.5 ml-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
          dollhouseMode
            ? 'border-sky-400/50 bg-sky-400/15 text-sky-300'
            : 'border-white/10 text-zinc-400 hover:text-white'
        }`}
      >
        <span>Cutaway</span>
      </button>
    </div>
  )
}
