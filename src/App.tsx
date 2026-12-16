import { useState } from 'react'
import { HeaderBar } from './components/HeaderBar'
import { SidePanel } from './components/SidePanel'
import { ViewerToolbar } from './components/ViewerToolbar'
import { WalkthroughHUD } from './components/WalkthroughHUD'
import { useExplorerStore } from './store/useExplorerStore'
import { SceneViewport } from './three/SceneViewport'

export function App() {
  const [sidePanelOpen, setSidePanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  )
  const mode = useExplorerStore((s) => s.mode)

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Main 3D Architectural Viewport */}
      <SceneViewport />

      {/* Glassmorphic Header */}
      <HeaderBar
        sidePanelOpen={sidePanelOpen}
        onToggleSidePanel={() => setSidePanelOpen((o) => !o)}
      />

      {/* Side Inspector (hidden automatically during Walkthrough for unobstructed immersion) */}
      {mode === 'orbit' && (
        <SidePanel open={sidePanelOpen} onClose={() => setSidePanelOpen(false)} />
      )}

      {/* Orbit Mode Bottom Toolbar */}
      <ViewerToolbar />

      {/* First-Person Walkthrough HUD & Mobile Controls */}
      <WalkthroughHUD />
    </main>
  )
}

export default App
