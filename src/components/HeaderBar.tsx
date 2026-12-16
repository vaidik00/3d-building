import React, { useState } from 'react'
import {
  Building2,
  Compass,
  Footprints,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Sun,
} from 'lucide-react'
import { useExplorerStore, type GraphicsQuality } from '../store/useExplorerStore'

interface HeaderBarProps {
  onToggleSidePanel: () => void
  sidePanelOpen: boolean
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  onToggleSidePanel,
  sidePanelOpen,
}) => {
  const mode = useExplorerStore((s) => s.mode)
  const setMode = useExplorerStore((s) => s.setMode)
  const triggerCameraPreset = useExplorerStore((s) => s.triggerCameraPreset)
  const graphicsQuality = useExplorerStore((s) => s.graphicsQuality)
  const setGraphicsQuality = useExplorerStore((s) => s.setGraphicsQuality)
  const sunTimeHours = useExplorerStore((s) => s.sunTimeHours)
  const setSunTimeHours = useExplorerStore((s) => s.setSunTimeHours)

  const [isFullscreen, setIsFullscreen] = useState(false)

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {})
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {})
    }
  }

  const formatTime = (h: number) => {
    const hrs = Math.floor(h)
    const mins = Math.round((h - hrs) * 60)
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
  }

  return (
    <header className="pointer-events-auto absolute top-2 left-2 right-2 sm:top-3 sm:left-3 sm:right-3 z-30 flex items-center justify-between gap-1.5 sm:gap-2 rounded-xl sm:rounded-2xl border border-white/10 bg-zinc-950/75 px-2.5 py-1.5 sm:px-4 sm:py-2.5 backdrop-blur-xl shadow-2xl">
      {/* Brand / Property Title */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
          <Building2 className="h-4 w-4 sm:h-5 sm:w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xs sm:text-sm font-semibold tracking-tight text-zinc-100 leading-tight truncate">
            Rudani Residency
          </h1>
          <p className="hidden sm:block text-[11px] text-zinc-400 leading-tight">
            SRV No. 104/32 · Malyan, Dahanu · 18.51 × 19.91 m
          </p>
        </div>
      </div>

      {/* Primary Experience Mode Switcher */}
      <div className="flex items-center gap-0.5 sm:gap-1 rounded-lg sm:rounded-xl bg-zinc-900/90 p-0.5 sm:p-1 border border-white/5 shrink-0">
        <button
          onClick={() => triggerCameraPreset('perspective')}
          className={`flex items-center gap-1 sm:gap-1.5 rounded-md sm:rounded-lg px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-medium transition ${
            mode === 'orbit'
              ? 'bg-zinc-100 text-zinc-950 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Compass className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          <span className="hidden xs:inline sm:inline">3D</span>
          <span className="hidden sm:inline">Explorer</span>
        </button>
        <button
          onClick={() => setMode('walkthrough')}
          className={`flex items-center gap-1 sm:gap-1.5 rounded-md sm:rounded-lg px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-medium transition ${
            mode === 'walkthrough'
              ? 'bg-amber-400 text-zinc-950 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Footprints className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          <span>Walk</span>
          <span className="hidden sm:inline -ml-1">through</span>
        </button>
      </div>

      {/* Right Controls: Sun, Quality, Panel Toggle, Fullscreen */}
      <div className="flex items-center gap-2">
        <div className="hidden md:flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/70 px-2.5 py-1.5">
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          <input
            type="range"
            min={6.5}
            max={18.5}
            step={0.5}
            value={sunTimeHours}
            onChange={(e) => setSunTimeHours(parseFloat(e.target.value))}
            aria-label="Daylight time"
            className="w-16 accent-amber-400 cursor-pointer"
          />
          <span className="font-mono-tech text-[11px] text-zinc-300 w-10">
            {formatTime(sunTimeHours)}
          </span>
        </div>

        <select
          value={graphicsQuality}
          onChange={(e) => setGraphicsQuality(e.target.value as GraphicsQuality)}
          aria-label="Graphics quality"
          className="hidden sm:block rounded-xl border border-white/10 bg-zinc-900/90 px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-amber-400/50 cursor-pointer"
        >
          <option value="high">High Quality</option>
          <option value="medium">Medium</option>
          <option value="performance">Performance</option>
        </select>

        <button
          onClick={onToggleSidePanel}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
            sidePanelOpen
              ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
              : 'border-white/10 bg-zinc-900/80 text-zinc-300 hover:text-white'
          }`}
          title="Toggle Architectural Inspector"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Inspector</span>
        </button>

        <button
          onClick={toggleFullscreen}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-zinc-900/80 text-zinc-300 hover:text-white transition"
          title="Toggle Fullscreen"
          aria-label="Toggle Fullscreen"
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>
    </header>
  )
}
