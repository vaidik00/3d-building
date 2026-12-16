import React, { Component, Suspense, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import { useExplorerStore } from '../store/useExplorerStore'
import { BuildingModel } from './BuildingModel'
import { CameraRig } from './CameraRig'
import { SiteEnvironment } from './SiteEnvironment'

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

class SceneErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'WebGL rendering error' }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-zinc-950 text-zinc-200 p-6">
          <div className="max-w-md rounded-2xl border border-white/10 bg-zinc-900/90 p-6 text-center">
            <h2 className="text-lg font-semibold text-amber-400">3D Viewport Unavailable</h2>
            <p className="mt-2 text-sm text-zinc-400">{this.state.message}</p>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export const SceneViewport: React.FC = () => {
  const graphicsQuality = useExplorerStore((s) => s.graphicsQuality)
  const mode = useExplorerStore((s) => s.mode)
  const canvasWrapperRef = useRef<HTMLDivElement>(null)

  const dpr: [number, number] =
    graphicsQuality === 'high' ? [1, 2] : graphicsQuality === 'medium' ? [1, 1.5] : [0.75, 1]

  const handleViewportClick = () => {
    if (mode !== 'walkthrough') return
    const canvas = canvasWrapperRef.current?.querySelector('canvas')
    if (canvas && document.pointerLockElement !== canvas) {
      canvas.requestPointerLock?.()
    }
  }

  return (
    <div
      ref={canvasWrapperRef}
      onClick={handleViewportClick}
      className="relative h-full w-full bg-zinc-950"
    >
      <SceneErrorBoundary>
        <Canvas
          shadows={graphicsQuality !== 'performance'}
          dpr={dpr}
          camera={{ position: [24, 18, 24], fov: 45, near: 0.1, far: 250 }}
          gl={{
            antialias: graphicsQuality !== 'performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.05,
            powerPreference: 'high-performance',
          }}
        >
          <Suspense fallback={null}>
            <SiteEnvironment />
            <BuildingModel />
            <CameraRig />
          </Suspense>
        </Canvas>
      </SceneErrorBoundary>
    </div>
  )
}
