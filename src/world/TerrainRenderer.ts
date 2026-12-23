import { BufferAttribute, BufferGeometry, DataTexture, Mesh, Scene } from 'three'
import { quality as q, world } from '../config'
import type { Chunk, MeshData } from './terrainMesh'
import type { SurfaceTextures } from './materials/SurfaceTextures'
import { terrainMaterial } from './terrainMaterial'

interface Tile extends Chunk {
  id: number
  mesh?: Mesh
  children?: Tile[]
  queued: boolean
  distance: number
}

export class TerrainRenderer {
  private worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), {type:'module'})
  private material
  private roots: Tile[] = []
  private tiles = new Map<number, Tile>()
  private requests: Tile[] = []
  private ready: { id: number; mesh: MeshData }[] = []
  private busy = 0
  private lastX = Infinity
  private lastZ = Infinity
  private changed = false
  progress = 0
  pending = 0

  constructor(private scene: Scene, mineral: DataTexture, surfaces?: SurfaceTextures) {
    this.material = terrainMaterial(mineral,surfaces)
    this.worker.onmessage = e => {
      this.ready.push(e.data)
      this.busy--
      this.request()
    }
  }

  update(x: number,z: number) {
    if (Math.hypot(x-this.lastX,z-this.lastZ)>16) this.plan(x,z)
    for (let i = 0; i < q.uploads && this.ready.length; i++) {
      const { id,mesh } = this.ready.shift()!
      const tile = this.tiles.get(id)
      if (tile) this.upload(tile,mesh)
    }
    this.request()
    if (this.changed) for (const root of this.roots) this.show(root,true)
    for (const tile of this.tiles.values()) {
      if (!tile.mesh?.visible) continue
      const dx = Math.max(0,tile.x-x,x-tile.x-tile.size)
      const dz = Math.max(0,tile.z-z,z-tile.z-tile.size)
      tile.mesh.renderOrder = -1/(1+dx*dx+dz*dz)
    }
    if (!this.changed) return
    let total = 0, missing = 0
    this.pending = 0
    for (const tile of this.tiles.values()) {
      if (!tile.mesh) this.pending++
      if (tile.distance<q.root/2) {
        total++
        if (!tile.mesh) missing++
      }
    }
    this.progress = 1-missing/total
    this.changed = false
  }

  private plan(x: number,z: number) {
    this.lastX = x
    this.lastZ = z
    const previous = this.tiles
    this.tiles = new Map()
    this.requests.length = this.roots.length = 0
    const visit = (tx: number,tz: number,size: number,parent?: Tile): Tile | undefined => {
      const distance = Math.hypot(Math.max(0,tx-x,x-tx-size),Math.max(0,tz-z,z-tz-size))
      if (!parent && distance>q.range) return
      const id = (tx*65536+tz)*2048+size
      const tile: Tile = previous.get(id) ?? { x: tx,z: tz,size,id,queued: false,distance }
      tile.distance = parent ? parent.distance : distance
      previous.delete(id)
      this.tiles.set(id,tile)
      if (!tile.queued && !tile.mesh) this.requests.push(tile)
      const h = size/2
      if (size>world.grid*q.segments && distance<size*q.split) {
        tile.children = [visit(tx,tz,h,tile)!,visit(tx+h,tz,h,tile)!,
          visit(tx,tz+h,h,tile)!,visit(tx+h,tz+h,h,tile)!]
      } else tile.children = undefined
      return tile
    }
    const reach = Math.ceil(q.range/q.root)
    for (let i = -reach; i<=reach; i++) for (let j = -reach; j<=reach; j++) {
      const root = visit((Math.floor(x/q.root)+i)*q.root,(Math.floor(z/q.root)+j)*q.root,q.root)
      if (root) this.roots.push(root)
    }
    for (const tile of previous.values()) {
      if (tile.mesh) {
        this.scene.remove(tile.mesh)
        tile.mesh.geometry.dispose()
      }
    }
    this.requests.sort((a,b) => a.distance-b.distance || b.size-a.size)
    this.changed = true
  }

  private request() {
    while (this.busy+this.ready.length<5 && this.requests.length) {
      const tile = this.requests.shift()!
      tile.queued = true
      this.busy++
      this.worker.postMessage({id: tile.id,x: tile.x,z: tile.z,size: tile.size})
    }
  }

  private show(tile: Tile,visible: boolean) {
    const split = tile.children?.every(child => child.mesh)
    if (tile.mesh) tile.mesh.visible = visible && !split
    if (tile.children) for (const child of tile.children) this.show(child,visible && !!split)
  }

  private upload(tile: Tile,data: MeshData) {
    const geometry = new BufferGeometry()
    geometry.setIndex(new BufferAttribute(data.index,1))
    for (const attr of ['position','normal','biome','trail'] as const)
      geometry.setAttribute(attr,new BufferAttribute(data[attr],attr==='trail' ? 1 : 3))
    geometry.computeBoundingSphere()
    const mesh = new Mesh(geometry,this.material)
    mesh.receiveShadow = true
    this.scene.add(mesh)
    tile.mesh = mesh
    this.changed = true
  }
}
