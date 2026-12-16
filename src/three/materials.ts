import * as THREE from 'three'

function makeCanvasTexture(
  size: number,
  repeatX: number,
  repeatY: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  srgb = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  draw(ctx, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace
  }
  tex.anisotropy = 8
  return tex
}

export interface BuildingMaterialSet {
  extWall: THREE.MeshStandardMaterial
  intWall: THREE.MeshStandardMaterial
  accentWall: THREE.MeshStandardMaterial
  marbleFloor: THREE.MeshStandardMaterial
  woodFloor: THREE.MeshStandardMaterial
  tileFloor: THREE.MeshStandardMaterial
  concreteFloor: THREE.MeshStandardMaterial
  terraceFloor: THREE.MeshStandardMaterial
  teakWood: THREE.MeshStandardMaterial
  aluminum: THREE.MeshStandardMaterial
  darkMetal: THREE.MeshStandardMaterial
  glass: THREE.MeshPhysicalMaterial
  fabricSofa: THREE.MeshStandardMaterial
  fabricBed: THREE.MeshStandardMaterial
  ceramicWhite: THREE.MeshStandardMaterial
  graniteCounter: THREE.MeshStandardMaterial
  chajja: THREE.MeshStandardMaterial
}

let cachedMaterials: BuildingMaterialSet | null = null

export function getBuildingMaterials(): BuildingMaterialSet {
  if (cachedMaterials) return cachedMaterials

  // 1. Marble Floor Texture (subtle veins + 2x2 tile grid)
  const marbleMap = makeCanvasTexture(512, 4, 4, (ctx, s) => {
    ctx.fillStyle = '#ece8df'
    ctx.fillRect(0, 0, s, s)
    ctx.strokeStyle = 'rgba(160, 150, 136, 0.25)'
    ctx.lineWidth = 2
    for (let i = 0; i < 18; i++) {
      ctx.beginPath()
      let x = (i * 73) % s
      let y = (i * 41) % s
      ctx.moveTo(x, y)
      for (let j = 0; j < 6; j++) {
        x += Math.sin(i + j) * 45 + 30
        y += Math.cos(i * 2 + j) * 35 + 25
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(130, 122, 110, 0.35)'
    ctx.lineWidth = 2
    ctx.strokeRect(0, 0, s / 2, s / 2)
    ctx.strokeRect(s / 2, 0, s / 2, s / 2)
    ctx.strokeRect(0, s / 2, s / 2, s / 2)
    ctx.strokeRect(s / 2, s / 2, s / 2, s / 2)
  })

  // 2. Hardwood Plank Texture
  const woodMap = makeCanvasTexture(512, 3, 3, (ctx, s) => {
    ctx.fillStyle = '#8b6240'
    ctx.fillRect(0, 0, s, s)
    const planks = 8
    const ph = s / planks
    for (let i = 0; i < planks; i++) {
      const shade = ((i * 19) % 24) - 12
      ctx.fillStyle = `rgb(${138 + shade}, ${96 + shade}, ${62 + shade})`
      ctx.fillRect(0, i * ph + 1, s, ph - 2)
      ctx.strokeStyle = 'rgba(60, 35, 18, 0.22)'
      ctx.lineWidth = 1
      for (let g = 0; g < 6; g++) {
        ctx.beginPath()
        ctx.moveTo(0, i * ph + 6 + g * 8)
        ctx.bezierCurveTo(s * 0.33, i * ph + 4 + g * 8, s * 0.66, i * ph + 9 + g * 8, s, i * ph + 6 + g * 8)
        ctx.stroke()
      }
      ctx.fillStyle = 'rgba(40, 24, 12, 0.5)'
      ctx.fillRect(0, i * ph, s, 1.5)
    }
  })

  // 3. Ceramic Tile Texture (Kitchen & Bathrooms)
  const tileMap = makeCanvasTexture(512, 5, 5, (ctx, s) => {
    ctx.fillStyle = '#d8dcd9'
    ctx.fillRect(0, 0, s, s)
    const grid = 4
    const cell = s / grid
    for (let x = 0; x < grid; x++) {
      for (let y = 0; y < grid; y++) {
        const delta = ((x + y) % 2) * 5
        ctx.fillStyle = `rgb(${216 - delta}, ${220 - delta}, ${217 - delta})`
        ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4)
      }
    }
  })

  // 4. Exterior Plaster Noise
  const plasterMap = makeCanvasTexture(256, 4, 4, (ctx, s) => {
    ctx.fillStyle = '#e5dfd4'
    ctx.fillRect(0, 0, s, s)
    for (let i = 0; i < 1800; i++) {
      const x = (i * 97) % s
      const y = (i * 53) % s
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(110,100,85,0.06)'
      ctx.fillRect(x, y, 2, 2)
    }
  })

  // 5. Concrete Stilt Floor
  const concreteMap = makeCanvasTexture(256, 6, 6, (ctx, s) => {
    ctx.fillStyle = '#73767a'
    ctx.fillRect(0, 0, s, s)
    for (let i = 0; i < 2000; i++) {
      const x = (i * 131) % s
      const y = (i * 71) % s
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(30,30,30,0.08)'
      ctx.fillRect(x, y, 2, 2)
    }
  })

  cachedMaterials = {
    extWall: new THREE.MeshStandardMaterial({
      map: plasterMap,
      color: '#ebe4d8',
      roughness: 0.85,
      metalness: 0.02,
    }),
    intWall: new THREE.MeshStandardMaterial({
      color: '#f4f1ea',
      roughness: 0.82,
      metalness: 0.0,
    }),
    accentWall: new THREE.MeshStandardMaterial({
      color: '#5a544b',
      roughness: 0.78,
      metalness: 0.04,
    }),
    marbleFloor: new THREE.MeshStandardMaterial({
      map: marbleMap,
      roughness: 0.18,
      metalness: 0.05,
    }),
    woodFloor: new THREE.MeshStandardMaterial({
      map: woodMap,
      roughness: 0.42,
      metalness: 0.02,
    }),
    tileFloor: new THREE.MeshStandardMaterial({
      map: tileMap,
      roughness: 0.28,
      metalness: 0.04,
    }),
    concreteFloor: new THREE.MeshStandardMaterial({
      map: concreteMap,
      roughness: 0.9,
      metalness: 0.04,
    }),
    terraceFloor: new THREE.MeshStandardMaterial({
      map: tileMap,
      color: '#b89f8d',
      roughness: 0.82,
      metalness: 0.02,
    }),
    teakWood: new THREE.MeshStandardMaterial({
      color: '#6b4226',
      roughness: 0.48,
      metalness: 0.04,
    }),
    aluminum: new THREE.MeshStandardMaterial({
      color: '#2c3036',
      roughness: 0.3,
      metalness: 0.82,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: '#1e2024',
      roughness: 0.38,
      metalness: 0.85,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#cce3ec',
      transparent: true,
      opacity: 0.36,
      roughness: 0.06,
      metalness: 0.08,
      reflectivity: 0.9,
      ior: 1.5,
      side: THREE.DoubleSide,
    }),
    fabricSofa: new THREE.MeshStandardMaterial({
      color: '#4f555e',
      roughness: 0.92,
      metalness: 0.0,
    }),
    fabricBed: new THREE.MeshStandardMaterial({
      color: '#ded8ce',
      roughness: 0.88,
      metalness: 0.0,
    }),
    ceramicWhite: new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.16,
      metalness: 0.06,
    }),
    graniteCounter: new THREE.MeshStandardMaterial({
      color: '#1f2328',
      roughness: 0.2,
      metalness: 0.12,
    }),
    chajja: new THREE.MeshStandardMaterial({
      color: '#cfc7b8',
      roughness: 0.78,
      metalness: 0.04,
    }),
  }

  return cachedMaterials
}
