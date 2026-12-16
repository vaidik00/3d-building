import React, { useRef, useState } from 'react'
import { LogOut, MapPin, MousePointerClick } from 'lucide-react'
import { useExplorerStore } from '../store/useExplorerStore'

export const WalkthroughHUD: React.FC = () => {
  const mode = useExplorerStore((s) => s.mode)
  const isPointerLocked = useExplorerStore((s) => s.isPointerLocked)
  const floorLabel = useExplorerStore((s) => s.walkthroughFloorLabel)
  const roomLabel = useExplorerStore((s) => s.walkthroughRoomLabel)
  const triggerCameraPreset = useExplorerStore((s) => s.triggerCameraPreset)
  const setMobileMove = useExplorerStore((s) => s.setMobileMove)
  const addMobileLook = useExplorerStore((s) => s.addMobileLook)

  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 })
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null)
  const lookTouchRef = useRef<{ x: number; y: number } | null>(null)

  if (mode !== 'walkthrough') return null

  const handleJoyStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    joyOriginRef.current = { x: t.clientX, y: t.clientY }
  }

  const handleJoyMove = (e: React.TouchEvent) => {
    if (!joyOriginRef.current) return
    const t = e.touches[0]
    const maxR = 38
    const dx = Math.max(-maxR, Math.min(maxR, t.clientX - joyOriginRef.current.x))
    const dy = Math.max(-maxR, Math.min(maxR, t.clientY - joyOriginRef.current.y))
    setKnobOffset({ x: dx, y: dy })
    setMobileMove(dx / maxR, -dy / maxR)
  }

  const handleJoyEnd = () => {
    joyOriginRef.current = null
    setKnobOffset({ x: 0, y: 0 })
    setMobileMove(0, 0)
  }

  const handleLookStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    lookTouchRef.current = { x: t.clientX, y: t.clientY }
  }

  const handleLookMove = (e: React.TouchEvent) => {
    if (!lookTouchRef.current) return
    const t = e.touches[0]
    const dx = t.clientX - lookTouchRef.current.x
    const dy = t.clientY - lookTouchRef.current.y
    lookTouchRef.current = { x: t.clientX, y: t.clientY }
    addMobileLook(dx, dy)
  }

  const handleLookEnd = () => {
    lookTouchRef.current = null
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      {/* Top Location Indicator + Exit Button */}
      <div className="absolute top-20 left-1/2 -translate-x-1/2 flex items-center gap-3">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-zinc-950/80 px-4 py-1.5 backdrop-blur-xl shadow-xl">
          <MapPin className="h-3.5 w-3.5 text-amber-400" />
          <span className="text-xs font-medium text-zinc-200">
            {floorLabel} · <span className="text-amber-300">{roomLabel}</span>
          </span>
        </div>

        <button
          onClick={() => triggerCameraPreset('perspective')}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/35 backdrop-blur-xl transition"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Exit Walkthrough</span>
        </button>
      </div>

      {/* Center Reticle when pointer-locked */}
      {isPointerLocked ? (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-2 w-2 rounded-full bg-white/80 ring-2 ring-black/40" />
      ) : (
        <div className="hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 rounded-2xl border border-white/15 bg-zinc-950/85 px-6 py-4 backdrop-blur-xl text-center shadow-2xl">
          <MousePointerClick className="h-6 w-6 text-amber-400" />
          <div className="text-sm font-semibold text-zinc-100">Click anywhere in 3D view to look around</div>
          <div className="text-xs text-zinc-400">
            <span className="font-mono-tech text-zinc-200">W A S D</span> or Arrow Keys to walk ·{' '}
            <span className="font-mono-tech text-zinc-200">Shift</span> Sprint ·{' '}
            <span className="font-mono-tech text-zinc-200">ESC</span> Release cursor
          </div>
        </div>
      )}

      {/* Bottom Desktop Controls Hint */}
      <div className="hidden md:flex absolute bottom-4 left-1/2 -translate-x-1/2 items-center gap-4 rounded-xl border border-white/10 bg-zinc-950/75 px-4 py-2 text-[11px] text-zinc-300 backdrop-blur-xl">
        <span><strong className="text-amber-400">WASD / Arrows</strong> Move</span>
        <span><strong className="text-amber-400">Mouse</strong> Look</span>
        <span><strong className="text-amber-400">Staircase</strong> Walk up/down floors</span>
      </div>

      {/* Mobile Touch Virtual Joystick (Left) & Look Pad (Right) */}
      <div
        onTouchStart={handleJoyStart}
        onTouchMove={handleJoyMove}
        onTouchEnd={handleJoyEnd}
        className="pointer-events-auto md:hidden absolute bottom-6 left-6 flex h-28 w-28 items-center justify-center rounded-full border border-white/20 bg-zinc-950/60 backdrop-blur-md touch-none"
      >
        <div
          style={{ transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)` }}
          className="h-11 w-11 rounded-full bg-amber-400/90 shadow-lg"
        />
      </div>

      <div
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        className="pointer-events-auto md:hidden absolute bottom-6 right-6 flex h-28 w-36 items-center justify-center rounded-2xl border border-white/15 bg-zinc-950/50 backdrop-blur-md text-[11px] text-zinc-300 touch-none"
      >
        Drag to Look
      </div>
    </div>
  )
}
