import { quality, world } from '../config'
import { TerrainField } from './TerrainField'
import { routeZ, trailDistance } from './route'

const n = quality.segments, row = n+1, padding = row+2
const vertices = row*row+4*row

export interface Chunk { x: number; z: number; size: number }
export function generateMesh(field: TerrainField, { x,z,size }: Chunk) {
  const step = size/n
  const heights = new Float32Array(padding*padding)
  const position = new Float32Array(vertices*3)
  const normal = new Float32Array(vertices*3)
  const biome = new Float32Array(vertices*3)
  const trail = new Float32Array(vertices)
  const index = new Uint16Array((n*n+4*n)*6)
  for (let j = -1; j <= row; j++) for (let i = -1; i <= row; i++) {
    heights[(j+1)*padding+i+1] = field.rawHeight(x+i*step,z+j*step)
  }
  let count = 0
  function quad(a: number, b: number, c: number, d: number) {
    index[count++] = a
    index[count++] = c
    index[count++] = b
    index[count++] = b
    index[count++] = c
    index[count++] = d
  }
  const weights = { meadow: 0, stone: 0, scree: 0 }
  for (let j = 0; j < row; j++) for (let i = 0; i < row; i++) {
    const k = j*row+i, h = (j+1)*padding+i+1
    const px = x+i*step, pz = z+j*step, y = heights[h]
    // Shared boundary vertices use the same stencil even at different LODs.
    const edge = step !== world.grid && (!i || !j || i===n || j===n)
    const dx = edge ? field.rawHeight(px-world.grid,pz)-field.rawHeight(px+world.grid,pz)
      : heights[h-1]-heights[h+1]
    const dz = edge ? field.rawHeight(px,pz-world.grid)-field.rawHeight(px,pz+world.grid)
      : heights[h-padding]-heights[h+padding]
    const dy = 2*(edge ? world.grid : step)
    const inv = 1/Math.hypot(dx,dy,dz)
    position[3*k] = px
    position[3*k+1] = y
    position[3*k+2] = pz
    normal[3*k] = dx*inv
    normal[3*k+1] = dy*inv
    normal[3*k+2] = dz*inv
    field.surface(px,pz,y,dy*inv,weights)
    biome[3*k] = weights.meadow
    biome[3*k+1] = weights.scree
    biome[3*k+2] = weights.stone
    trail[k] = trailDistance(px,pz)*(pz<routeZ(px) ? -1 : 1)
    if (i<n && j<n) quad(k,k+1,k+row,k+row+1)
  }
  let v = row*row
  for (const [start,dir] of [[n,-1],[n*row,1],[0,row],[row*row-1,-row]]) {
    for (let i = 0; i < row; i++,v++) {
      const k = start+i*dir
      for (const a of [position,normal,biome]) a.copyWithin(v*3,k*3,k*3+3)
      position[v*3+1] -= quality.skirt
      trail[v] = trail[k]
      if (i<n) quad(k,k+dir,v,v+1)
    }
  }
  return {position, normal, biome, trail, index}
}
export type MeshData = ReturnType<typeof generateMesh>
