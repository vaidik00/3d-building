import React, { Suspense, useEffect, useState } from 'react'
import { Canvas, useLoader } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { X, Compass } from 'lucide-react'

export interface PanoItem {
  id: string
  label: string
  subtitle: string
  url: string
}

const PanoSphere: React.FC<{ url: string }> = ({ url }) => {
  const tex = useLoader(THREE.TextureLoader, url)
  useEffect(() => {
    tex.colorSpace = THREE.SRGBColorSpace
    tex.mapping = THREE.EquirectangularReflectionMapping
    tex.needsUpdate = true
  }, [tex])

  return (
    <mesh scale={[-1, 1, 1]}>
      <sphereGeometry args={[50, 64, 40]} />
      <meshBasicMaterial map={tex} side={THREE.BackSide} />
    </mesh>
  )
}

export const PanoramaViewer: React.FC<{
  onClose: () => void
  initialId?: string
}> = ({ onClose, initialId }) => {
  const [items, setItems] = useState<PanoItem[] | null>(null)
  const [activeId, setActiveId] = useState<string>(initialId || 'lobby')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('./panos/manifest.json')
      .then((r) => {
        if (!r.ok) throw new Error('missing')
        return r.json()
      })
      .then((data: { panoramas: PanoItem[] }) => {
        if (!data?.panoramas?.length) throw new Error('empty')
        setItems(data.panoramas)
        if (initialId && data.panoramas.some((p) => p.id === initialId)) {
          setActiveId(initialId)
        } else {
          setActiveId(data.panoramas[0].id)
        }
      })
      .catch(() => setError('missing'))
  }, [initialId])

  if (error) {
    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-2xl border border-amber-300/35 bg-zinc-950/95 p-5 text-zinc-100 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Compass className="h-5 w-5 text-amber-300" />
              <h3 className="text-sm font-semibold tracking-wide">360° Cycles Photo Tour</h3>
            </div>
            <button
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-zinc-300">
            No 4K Cycles panoramas found yet in <code className="rounded bg-white/10 px-1 py-0.5 text-amber-200">public/panos/</code>.
          </p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs text-zinc-400">
            <li>Open <code className="text-amber-200">blender/colab_bake_and_panos.ipynb</code> in Google Colab.</li>
            <li>Select <strong className="text-white">Runtime → T4 GPU</strong> and run all cells.</li>
            <li>Extract <code className="text-amber-200">baked_assets.zip</code> into <code className="text-amber-200">public/</code> (it adds <code className="text-amber-200">panos/</code> + baked lightmaps!).</li>
          </ol>
          <button
            onClick={onClose}
            className="mt-4 w-full rounded-xl bg-amber-300 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-200"
          >
            Back to Live 3D Walkthrough
          </button>
        </div>
      </div>
    )
  }

  const active = items?.find((p) => p.id === activeId) || items?.[0]

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950">
      {active && (
        <Canvas camera={{ position: [0, 0, 0.1], fov: 72 }}>
          <Suspense fallback={null}>
            <PanoSphere url={active.url} />
          </Suspense>
          <OrbitControls
            enableZoom={false}
            enablePan={false}
            rotateSpeed={-0.38}
            enableDamping
            dampingFactor={0.08}
          />
        </Canvas>
      )}

      {/* Top right exit */}
      <button
        onClick={onClose}
        className="fixed right-3 top-3 z-50 flex items-center gap-1.5 rounded-full border border-white/20 bg-zinc-950/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md hover:bg-zinc-900"
      >
        <X className="h-3.5 w-3.5 text-amber-300" />
        <span>Exit 360°</span>
      </button>

      {/* Active room badge */}
      {active && (
        <div className="pointer-events-none fixed left-3 top-3 z-50 rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2 backdrop-blur-md">
          <p className="text-xs font-semibold text-amber-200">{active.label}</p>
          <p className="text-[10px] text-zinc-300">{active.subtitle}</p>
        </div>
      )}

      {/* Bottom panorama hotspot switcher */}
      {items && (
        <div className="fixed inset-x-0 bottom-3 z-50 flex justify-center px-3">
          <div className="flex max-w-4xl items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/12 bg-zinc-950/80 p-1.5 backdrop-blur-xl scrollbar-none">
            {items.map((p) => (
              <button
                key={p.id}
                onClick={() => setActiveId(p.id)}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  p.id === activeId
                    ? 'border-amber-300/70 bg-amber-300/20 text-amber-200'
                    : 'border-white/10 bg-white/5 text-zinc-300 hover:text-white'
                }`}
              >
                {p.label.replace(/^Flat\s*/, '')}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
