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
    <header className="pointer-events-auto absolute top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-zinc-950/75 px-4 py-2.5 backdrop-blur-xl shadow-2xl">
      {/* Brand / Property Title */}
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
          <Building2 className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-sm font-semibold tracking-tight text-zinc-100 leading-tight">
            Rudani Residency
          </h1>
          <p className="text-[11px] text-zinc-400 leading-tight">
            SRV No. 104/32 · Malyan, Dahanu · 18.51 × 19.91 m
          </p>
        </div>
      </div>

      {/* Primary Experience Mode Switcher */}
      <div className="flex items-center gap-1 rounded-xl bg-zinc-900/90 p-1 border border-white/5">
        <button
          onClick={() => triggerCameraPreset('perspective')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
            mode === 'orbit'
              ? 'bg-zinc-100 text-zinc-950 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>3D Explorer</span>
        </button>
        <button
          onClick={() => setMode('walkthrough')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
            mode === 'walkthrough'
              ? 'bg-amber-400 text-zinc-950 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Footprints className="h-3.5 w-3.5" />
          <span>Walkthrough</span>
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
