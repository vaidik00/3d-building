import React, { useMemo } from 'react'
import { BUILDING_FLOORS, STRUCTURAL_COLUMNS } from '../architecture/buildingSpec'
import type { BalconySpec, FloorSpec, RoomSpec } from '../architecture/types'
import { useExplorerStore } from '../store/useExplorerStore'
import { FurnitureMesh } from './FurnitureMesh'
import { LiftCore, StaircaseFlight } from './StaircaseAndLift'
import { WallWithOpenings } from './WallWithOpenings'
import { getBuildingMaterials } from './materials'

export const BuildingModel: React.FC = () => {
  const visibleFloors = useExplorerStore((s) => s.visibleFloors)
  const hiddenWallGroups = useExplorerStore((s) => s.hiddenWallGroups)
  const showFurniture = useExplorerStore((s) => s.showFurniture)
  const showRoofsAndCeilings = useExplorerStore((s) => s.showRoofsAndCeilings)
  const selectedRoomId = useExplorerStore((s) => s.selectedRoomId)
  const selectedFlatId = useExplorerStore((s) => s.selectedFlatId)
  const selectRoom = useExplorerStore((s) => s.selectRoom)
  const mode = useExplorerStore((s) => s.mode)

  const mats = useMemo(() => getBuildingMaterials(), [])

  const highestVisibleElevation = useMemo(() => {
    let maxE = 0
    for (const f of BUILDING_FLOORS) {
      if (visibleFloors[f.id] && f.elevation > maxE) {
        maxE = f.elevation
      }
    }
    return maxE
  }, [visibleFloors])

  return (
    <group name="rudani-residency-building">
      {/* Ground Floor Stilt RCC Columns (0.30 x 0.30 m) */}
      {visibleFloors.ground &&
        STRUCTURAL_COLUMNS.map(([cx, cz], idx) => (
          <mesh
            key={`col-${idx}`}
            position={[cx, 1.5, cz]}
            material={mats.extWall}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.28, 3.0, 0.28]} />
          </mesh>
        ))}

      {BUILDING_FLOORS.map((floor) => {
        const isVisible = visibleFloors[floor.id]
        if (!isVisible) return null
        if (floor.id === 'terrace' && !showRoofsAndCeilings) return null

        return (
          <FloorAssembly
            key={floor.id}
            floor={floor}
            hiddenWallGroups={hiddenWallGroups}
            showFurniture={showFurniture}
            selectedRoomId={selectedRoomId}
            selectedFlatId={selectedFlatId}
            onSelectRoom={(room) => {
              if (mode === 'orbit') {
                selectRoom(room.id, floor.id)
              }
            }}
          />
        )
      })}

      {/* Lift Core + Terrace Machine Room & OHT */}
      <LiftCore
        visibleTopElevation={highestVisibleElevation}
        showRoofElements={showRoofsAndCeilings && visibleFloors.terrace}
      />
    </group>
  )
}

interface FloorAssemblyProps {
  floor: FloorSpec
  hiddenWallGroups: Record<'north' | 'south' | 'west' | 'east' | 'interior', boolean>
  showFurniture: boolean
  selectedRoomId: string | null
  selectedFlatId: string | null
  onSelectRoom: (room: RoomSpec) => void
}

const FloorAssembly: React.FC<FloorAssemblyProps> = ({
  floor,
  hiddenWallGroups,
  showFurniture,
  selectedRoomId,
  selectedFlatId,
  onSelectRoom,
}) => {
  const mats = useMemo(() => getBuildingMaterials(), [])

  const getSlabMaterial = (finish: 'marble' | 'concrete' | 'terrace-tile') => {
    if (finish === 'concrete') return mats.concreteFloor
    if (finish === 'terrace-tile') return mats.terraceFloor
    return mats.marbleFloor
  }

  const getRoomFinishMaterial = (finish: RoomSpec['floorFinish']) => {
    switch (finish) {
      case 'wood':
        return mats.woodFloor
      case 'tile':
        return mats.tileFloor
      case 'concrete':
        return mats.concreteFloor
      case 'terrace-tile':
        return mats.terraceFloor
      default:
        return mats.marbleFloor
    }
  }

  return (
    <group name={`floor-${floor.id}`}>
      {/* Structural Floor Slabs */}
      {floor.slabs.map((slab) => {
        const [minX, minZ, maxX, maxZ] = slab.bounds
        const w = maxX - minX
        const d = maxZ - minZ
        const cx = (minX + maxX) / 2
        const cz = (minZ + maxZ) / 2
        return (
          <mesh
            key={slab.id}
            position={[cx, floor.elevation - slab.thickness / 2, cz]}
            material={getSlabMaterial(slab.finish)}
            receiveShadow
            castShadow
          >
            <boxGeometry args={[w, slab.thickness, d]} />
          </mesh>
        )
      })}

      {/* Room-specific Finish Overlays & Interactive Selection Highlights */}
      {floor.rooms.map((room) => {
        const [minX, minZ, maxX, maxZ] = room.bounds
        const w = maxX - minX
        const d = maxZ - minZ
        const cx = (minX + maxX) / 2
        const cz = (minZ + maxZ) / 2
        const isSelectedRoom = selectedRoomId === room.id
        const isSelectedFlat = selectedFlatId !== null && room.flatId === selectedFlatId

        return (
          <group key={room.id}>
            {floor.id !== 'ground' && floor.id !== 'terrace' && room.floorFinish !== 'marble' && (
              <mesh
                position={[cx, floor.elevation + 0.004, cz]}
                rotation={[-Math.PI / 2, 0, 0]}
                material={getRoomFinishMaterial(room.floorFinish)}
                receiveShadow
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectRoom(room)
                }}
              >
                <planeGeometry args={[w, d]} />
              </mesh>
            )}

            {(isSelectedRoom || isSelectedFlat) && (
              <mesh
                position={[cx, floor.elevation + 0.015, cz]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <planeGeometry args={[w - 0.06, d - 0.06]} />
                <meshBasicMaterial
                  color={isSelectedRoom ? '#38bdf8' : '#f59e0b'}
                  transparent
                  opacity={isSelectedRoom ? 0.28 : 0.14}
                />
              </mesh>
            )}
          </group>
        )
      })}

      {/* Balconies (0.90 m wide) with Glass & Aluminum Railings */}
      {floor.balconies.map((balc) => (
        <BalconyAssembly key={balc.id} balcony={balc} elevation={floor.elevation} />
      ))}

      {/* Walls (with Door & Window Openings) */}
      {floor.walls.map((wall) => {
        if (wall.group && wall.group !== 'core' && hiddenWallGroups[wall.group]) {
          return null
        }
        return <WallWithOpenings key={wall.id} wall={wall} floorElevation={floor.elevation} />
      })}

      {/* Staircase Flight connecting this floor to the next */}
      {floor.id !== 'terrace' && <StaircaseFlight elevation={floor.elevation} />}

      {/* Interior Furniture */}
      {showFurniture &&
        floor.furniture.map((item) => (
          <FurnitureMesh key={item.id} item={item} floorElevation={floor.elevation} />
        ))}
    </group>
  )
}

const BalconyAssembly: React.FC<{ balcony: BalconySpec; elevation: number }> = ({
  balcony,
  elevation,
}) => {
  const mats = useMemo(() => getBuildingMaterials(), [])
  const [minX, minZ, maxX, maxZ] = balcony.bounds
  const w = maxX - minX
  const d = maxZ - minZ
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  const railH = 1.05

  return (
    <group position={[cx, elevation, cz]}>
      {/* Balcony Slab */}
      <mesh position={[0, -0.075, 0]} material={mats.tileFloor} castShadow receiveShadow>
        <boxGeometry args={[w, 0.15, d]} />
      </mesh>

      {/* Glass + Aluminum Railings */}
      {balcony.railingSides.map((side) => {
        const isNS = side === 'north' || side === 'south'
        const len = isNS ? w : d
        const px = side === 'west' ? -w / 2 + 0.03 : side === 'east' ? w / 2 - 0.03 : 0
        const pz = side === 'north' ? -d / 2 + 0.03 : side === 'south' ? d / 2 - 0.03 : 0
        const rotY = isNS ? 0 : Math.PI / 2

        return (
          <group key={side} position={[px, 0, pz]} rotation={[0, rotY, 0]}>
            {/* Glass Balustrade */}
            <mesh position={[0, railH / 2, 0]} material={mats.glass}>
              <boxGeometry args={[len - 0.04, railH - 0.1, 0.02]} />
            </mesh>
            {/* Top Handrail */}
            <mesh position={[0, railH, 0]} material={mats.aluminum} castShadow>
              <boxGeometry args={[len, 0.05, 0.06]} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}
