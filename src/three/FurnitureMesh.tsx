import React, { useMemo } from 'react'
import type { FurnitureItem } from '../architecture/types'
import { getBuildingMaterials } from './materials'

interface FurnitureMeshProps {
  item: FurnitureItem
  floorElevation: number
}

export const FurnitureMesh: React.FC<FurnitureMeshProps> = ({ item, floorElevation }) => {
  const mats = useMemo(() => getBuildingMaterials(), [])
  const [x, z] = item.position

  return (
    <group position={[x, floorElevation, z]} rotation={[0, item.rotationY, 0]}>
      {item.kind === 'bed-double' && (
        <group>
          {/* Wooden Frame */}
          <mesh position={[0, 0.18, 0]} material={mats.teakWood} castShadow receiveShadow>
            <boxGeometry args={[1.8, 0.24, 2.05]} />
          </mesh>
          {/* Headboard */}
          <mesh position={[0, 0.55, -0.98]} material={mats.teakWood} castShadow>
            <boxGeometry args={[1.85, 0.9, 0.08]} />
          </mesh>
          {/* Mattress */}
          <mesh position={[0, 0.36, 0.03]} material={mats.fabricBed} castShadow receiveShadow>
            <boxGeometry args={[1.7, 0.18, 1.92]} />
          </mesh>
          {/* Pillows */}
          <mesh position={[-0.45, 0.48, -0.7]} material={mats.ceramicWhite} castShadow>
            <boxGeometry args={[0.65, 0.1, 0.4]} />
          </mesh>
          <mesh position={[0.45, 0.48, -0.7]} material={mats.ceramicWhite} castShadow>
            <boxGeometry args={[0.65, 0.1, 0.4]} />
          </mesh>
        </group>
      )}

      {item.kind === 'wardrobe' && (
        <group>
          <mesh position={[0, 1.05, 0]} material={mats.teakWood} castShadow receiveShadow>
            <boxGeometry args={[0.58, 2.1, 1.65]} />
          </mesh>
          <mesh position={[-0.3, 1.05, -0.4]} material={mats.aluminum}>
            <boxGeometry args={[0.02, 0.3, 0.03]} />
          </mesh>
          <mesh position={[-0.3, 1.05, 0.4]} material={mats.aluminum}>
            <boxGeometry args={[0.02, 0.3, 0.03]} />
          </mesh>
        </group>
      )}

      {item.kind === 'sofa-l' && (
        <group>
          {/* Base Seat */}
          <mesh position={[0, 0.22, 0]} material={mats.fabricSofa} castShadow receiveShadow>
            <boxGeometry args={[2.1, 0.36, 0.85]} />
          </mesh>
          {/* Chaise Extension */}
          <mesh position={[-0.65, 0.22, 0.7]} material={mats.fabricSofa} castShadow receiveShadow>
            <boxGeometry args={[0.8, 0.36, 0.75]} />
          </mesh>
          {/* Backrest */}
          <mesh position={[0, 0.55, -0.34]} material={mats.fabricSofa} castShadow>
            <boxGeometry args={[2.1, 0.5, 0.18]} />
          </mesh>
          {/* Armrests */}
          <mesh position={[0.97, 0.42, 0]} material={mats.fabricSofa} castShadow>
            <boxGeometry args={[0.16, 0.4, 0.85]} />
          </mesh>
        </group>
      )}

      {item.kind === 'coffee-table' && (
        <group>
          <mesh position={[0, 0.34, 0]} material={mats.teakWood} castShadow receiveShadow>
            <boxGeometry args={[0.75, 0.05, 1.1]} />
          </mesh>
          <mesh position={[0, 0.17, 0]} material={mats.darkMetal} castShadow>
            <boxGeometry args={[0.55, 0.32, 0.85]} />
          </mesh>
        </group>
      )}

      {item.kind === 'tv-unit' && (
        <group>
          <mesh position={[0, 0.25, 0]} material={mats.teakWood} castShadow receiveShadow>
            <boxGeometry args={[1.7, 0.45, 0.42]} />
          </mesh>
          <mesh position={[0, 0.95, -0.14]} material={mats.darkMetal} castShadow>
            <boxGeometry args={[1.35, 0.78, 0.05]} />
          </mesh>
        </group>
      )}

      {item.kind === 'dining-set' && (
        <group>
          <mesh position={[0, 0.74, 0]} material={mats.teakWood} castShadow receiveShadow>
            <boxGeometry args={[1.4, 0.05, 0.9]} />
          </mesh>
          {[
            [-0.55, -0.35],
            [0.55, -0.35],
            [-0.55, 0.35],
            [0.55, 0.35],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 0.37, lz]} material={mats.darkMetal} castShadow>
              <boxGeometry args={[0.05, 0.72, 0.05]} />
            </mesh>
          ))}
          {/* 4 Chairs */}
          {[
            [-0.4, -0.62],
            [0.4, -0.62],
            [-0.4, 0.62],
            [0.4, 0.62],
          ].map(([cx, cz], i) => (
            <group key={`chair-${i}`} position={[cx, 0, cz]}>
              <mesh position={[0, 0.44, 0]} material={mats.fabricSofa} castShadow>
                <boxGeometry args={[0.42, 0.06, 0.42]} />
              </mesh>
              <mesh position={[0, 0.22, 0]} material={mats.teakWood}>
                <boxGeometry args={[0.36, 0.42, 0.36]} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {item.kind === 'kitchen-counter' && (
        <group>
          {/* Base Cabinet */}
          <mesh position={[0, 0.42, 0]} material={mats.teakWood} castShadow receiveShadow>
            <boxGeometry args={[2.1, 0.84, 0.62]} />
          </mesh>
          {/* Black Granite Top */}
          <mesh position={[0, 0.86, 0]} material={mats.graniteCounter} castShadow receiveShadow>
            <boxGeometry args={[2.14, 0.04, 0.66]} />
          </mesh>
          {/* Sink Basin */}
          <mesh position={[-0.55, 0.885, 0]} material={mats.aluminum}>
            <boxGeometry args={[0.55, 0.02, 0.42]} />
          </mesh>
          {/* Gas Hob */}
          <mesh position={[0.55, 0.89, 0]} material={mats.darkMetal}>
            <boxGeometry args={[0.62, 0.02, 0.44]} />
          </mesh>
        </group>
      )}

      {item.kind === 'fridge' && (
        <mesh position={[0, 0.88, 0]} material={mats.aluminum} castShadow receiveShadow>
          <boxGeometry args={[0.65, 1.76, 0.65]} />
        </mesh>
      )}

      {item.kind === 'toilet-wc' && (
        <group>
          <mesh position={[0, 0.22, 0.08]} material={mats.ceramicWhite} castShadow>
            <boxGeometry args={[0.38, 0.4, 0.52]} />
          </mesh>
          <mesh position={[0, 0.58, -0.18]} material={mats.ceramicWhite} castShadow>
            <boxGeometry args={[0.4, 0.42, 0.18]} />
          </mesh>
        </group>
      )}

      {item.kind === 'washbasin' && (
        <group>
          <mesh position={[0, 0.82, 0]} material={mats.ceramicWhite} castShadow>
            <boxGeometry args={[0.52, 0.14, 0.42]} />
          </mesh>
          <mesh position={[0, 0.42, -0.08]} material={mats.ceramicWhite}>
            <boxGeometry args={[0.18, 0.8, 0.18]} />
          </mesh>
        </group>
      )}

      {item.kind === 'car-parked' && (
        <group>
          {/* Sedan Body */}
          <mesh position={[0, 0.48, 0]} material={mats.aluminum} castShadow receiveShadow>
            <boxGeometry args={[1.78, 0.58, 4.2]} />
          </mesh>
          {/* Cabin */}
          <mesh position={[0, 0.96, -0.15]} material={mats.glass} castShadow>
            <boxGeometry args={[1.52, 0.46, 2.1]} />
          </mesh>
          {/* Wheels */}
          {[
            [-0.86, 1.3],
            [0.86, 1.3],
            [-0.86, -1.3],
            [0.86, -1.3],
          ].map(([wx, wz], idx) => (
            <mesh
              key={idx}
              position={[wx, 0.28, wz]}
              rotation={[0, 0, Math.PI / 2]}
              material={mats.darkMetal}
            >
              <cylinderGeometry args={[0.28, 0.28, 0.2, 16]} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  )
}
