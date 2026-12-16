import React, { useMemo } from 'react'
import { ContactShadows, Environment, Sky } from '@react-three/drei'
import { useExplorerStore } from '../store/useExplorerStore'

export const SiteEnvironment: React.FC = () => {
  const graphicsQuality = useExplorerStore((s) => s.graphicsQuality)
  const sunTimeHours = useExplorerStore((s) => s.sunTimeHours)

  const sunPosition = useMemo<[number, number, number]>(() => {
    // Map 6..19h to sun arc across the sky
    const t = Math.max(0, Math.min(1, (sunTimeHours - 6) / 13))
    const angle = t * Math.PI
    const x = Math.cos(angle) * 45
    const y = Math.max(4, Math.sin(angle) * 42)
    const z = 18
    return [x, y, z]
  }, [sunTimeHours])

  const shadowMapSize = graphicsQuality === 'high' ? 2048 : graphicsQuality === 'medium' ? 1024 : 512

  return (
    <>
      <color attach="background" args={['#0b0e14']} />
      <fog attach="fog" args={['#0b0e14', 55, 130]} />

      <Sky
        distance={4500}
        sunPosition={sunPosition}
        inclination={0.48}
        azimuth={0.25}
        turbidity={4}
        rayleigh={1.2}
      />

      {/* Image-Based Lighting for photorealistic PBR reflections */}
      <Environment preset="city" environmentIntensity={0.6} />

      <ambientLight intensity={0.45} color="#f5f3ee" />
      <hemisphereLight args={['#dce8f5', '#423b34', 0.5]} />

      <directionalLight
        position={sunPosition}
        intensity={2.1}
        color="#fff6e6"
        castShadow={graphicsQuality !== 'performance'}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={5}
        shadow-camera-far={120}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-bias={-0.0004}
      />

      {/* Fill light from opposite side for natural architectural bounce */}
      <directionalLight position={[-25, 18, -20]} intensity={0.55} color="#c7d9f0" />

      {graphicsQuality === 'high' && (
        <ContactShadows
          position={[0, 0.01, 0]}
          opacity={0.35}
          scale={45}
          blur={2}
          far={12}
        />
      )}

      {/* Plot Context (SRV No. 104/32, 916 sq.mt.) & 6.0m Approach Road */}
      <group position={[0, -0.02, 0]}>
        {/* Main Plot Ground */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[140, 140]} />
          <meshStandardMaterial color="#1d2228" roughness={0.95} />
        </mesh>

        {/* Paved Compound Apron around Building */}
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[26, 28]} />
          <meshStandardMaterial color="#2f343b" roughness={0.88} />
        </mesh>

        {/* 6.0m Wide Approach Road (North side per Site Plan) */}
        <mesh position={[0, 0.015, -18.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[48, 6.0]} />
          <meshStandardMaterial color="#202328" roughness={0.92} />
        </mesh>

        {/* Road Center Dashed Markings */}
        {Array.from({ length: 8 }).map((_, i) => (
          <mesh
            key={`road-mark-${i}`}
            position={[-17.5 + i * 5, 0.022, -18.5]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[2.2, 0.14]} />
            <meshBasicMaterial color="#cbd5e1" opacity={0.45} transparent />
          </mesh>
        ))}
      </group>
    </>
  )
}
