import { motion, world } from '../config'
import { clamp, fbm, hash, mix, noise, random, ridges, smooth } from './noise'
import { rockMatrix, rockShapes } from './rock'
import { ridgeHeight, routeZ, trailDistance, worldYToAltitude } from './route'

export interface Weights { meadow: number; scree: number; stone: number }
export interface Boulder {
  id: number
  x: number; y: number; z: number
  rx: number; ry: number; rz: number
  rotation: number
  tilt?: number; variant?: number
  solid?: boolean
}
export interface Circle { x: number; z: number; radius: number }

const { grid, samples, cell } = world

export class TerrainField {
  private keys = new Float64Array(samples).fill(NaN)
  private heights = new Float32Array(samples)
  private cells = new Map<number, Boulder[]>()

  rawHeight(x: number, z: number) {
    const lateral = z-routeZ(x), d = Math.abs(lateral)
    const end = Math.max(0,-x,x-3800)
    const radius = Math.hypot(lateral, end)
    const warp = fbm(x/340,z/350)
    const spur = noise(x/145 + warp,z/330)
    const rough = ridges((x+warp*68)/136,(z+spur*40)/168)-0.78
    const distant = smooth(340,1050,radius)
    let peaks = 0
    if (distant>0) {
      const range = ridges(x/650+warp*0.18,z/740+spur*0.13)
      peaks = 20 + 270*range + 140*fbm(x/1250,z/960) + 29*rough
      if (distant===1) return peaks
    }
    const y = ridgeHeight(x,z,radius)
    const detail = fbm(x/19,z/19)*1.6 + fbm(x/5,z/5)*0.38
    const wild = smooth(world.corridor,world.wild,radius)
    const crest = y + detail * mix(0.038,1,wild)
    if (radius < world.corridor) return crest - lateral*lateral*0.002

    const fall = (Math.sqrt(d*d + 2500)-50) * (0.55 + 0.095*Math.tanh(lateral/70) + spur*0.19)
    const slope = crest - mix(d*d*0.002,fall,smooth(12,60,d))
      + wild*(rough*17 + fbm(x/62,z/56)*5)
    return mix(slope,peaks,distant)
  }

  private vertex(i: number, j: number) {
    const key = i*1048576+j
    const slot = (i*3911+j) & (samples-1)
    if (this.keys[slot] !== key) {
      this.keys[slot] = key
      this.heights[slot] = this.rawHeight(i*grid,j*grid)
    }
    return this.heights[slot]
  }

  groundHeight(x: number, z: number) {
    const i = Math.floor(x/grid), j = Math.floor(z/grid)
    const u = x/grid-i, v = z/grid-j
    const b = this.vertex(i+1,j), c = this.vertex(i,j+1)
    if (u+v <= 1) return (1-u-v)*this.vertex(i,j)+u*b+v*c
    return (u+v-1)*this.vertex(i+1,j+1)+(1-v)*b+(1-u)*c
  }

  normal(x: number, z: number, out = { x: 0, y: 1, z: 0 }) {
    const dx = (this.groundHeight(x+1,z)-this.groundHeight(x-1,z))/2
    const dz = (this.groundHeight(x,z+1)-this.groundHeight(x,z-1))/2
    out.y = 1/Math.sqrt(1+dx*dx+dz*dz)
    out.x = -dx*out.y
    out.z = -dz*out.y
    return out
  }

  slope(x: number, z: number) {
    return Math.acos(this.normal(x,z).y)*180/Math.PI
  }

  surface(x: number, z: number, y = this.groundHeight(x,z), ny = this.normal(x,z).y,
          out: Weights = { meadow: 0, scree: 0, stone: 0 }) {
    const patch = noise(x/46,z/38) + noise(x/9,z/9)*0.32
    const high = smooth(2900,3570,worldYToAltitude(y)+patch*120)
    const steep = smooth(0.96,0.72,ny)
    const sea = smooth(2330,2540,x+patch*90)*smooth(3270,3100,x+patch*90)
    const summit = smooth(3450,3760,x)*smooth(-0.28,0.62,patch)
    out.stone = Math.max(sea,summit)*smooth(2800,3300,worldYToAltitude(y))*(1-steep*0.45)
    const frame = smooth(300,40,Math.abs(x-1800))
    out.scree = (1-out.stone)*clamp(Math.max(steep,frame*0.86,high*(0.49+patch*0.36)))
    out.meadow = 1-out.stone-out.scree
    return out
  }

  boulders(i: number, j: number) {
    const key = i*65536+j
    const existing = this.cells.get(key)
    if (existing) return existing
    const rand = random(hash(i,j)*4294967296)
    const rocks: Boulder[] = []
    const matrix: number[] = []
    const centerX = (i+0.5)*cell, centerZ = (j+0.5)*cell
    const biome = this.surface(centerX,centerZ)
    const count = Math.round(world.rockBase+biome.scree*world.rockScree+biome.stone*world.rockSea)
    const total = count+Math.round(biome.stone*world.rockFill)
    for (let k = 0; k < total; k++) {
      const x = (i+rand())*cell, z = (j+rand())*cell
      const distance = trailDistance(x,z)
      if (distance < 0.85 && rand()>biome.stone*0.65) continue
      const gravel = distance < world.trailClearance
      const size = rand(), aspect = rand()
      const small = mix(world.smallWidth[0],world.smallWidth[1],size)
      const large = mix(world.blockWidth[0],world.blockWidth[1],size)
      const width = k>=count ? small : mix(.22+size**2*1.36,large,biome.stone)
      const rx = gravel ? .08+size*.14 : width/2
      const ratio = aspect<world.slabFraction ? .28+aspect :
        mix(world.thickness[0],world.thickness[1],(aspect-world.slabFraction)/(1-world.slabFraction))
      const ry = rx*ratio, rz = rx*(.63+rand()*.37), rotation = (rand()*2+.5)*Math.PI
      const t = hash(k,key), split = 1-world.steepFraction
      const degrees = t<split ? mix(world.tilt[0],world.tilt[1],t/split) :
        mix(world.tilt[1],world.tilt[2],(t-split)/world.steepFraction)
      const tilt = degrees*Math.PI/180
      const id = key*2048+k
      const variant = rockVariant(rx,ratio,hash(id,29))
      const rock = {id,x,y:0,z,rx,ry,rz,rotation,tilt,variant,solid:!gravel}
      rockMatrix(rock,matrix)
      const burial = hash(key,k)
      const depth = ry*(world.burial+world.burialVariation*(.5-burial))
      const clearance = gravel ? world.gravelRise : motion.step*(.66+.2*burial)
      const wild = smooth(world.corridor,world.corridor*1.25,distance)
      const peak = matrix[5]-matrix[9]
      const y = this.groundHeight(x,z)-mix(Math.max(depth,peak-clearance),depth,wild)
      rock.y = this.buryRim(rockShapes[variant],matrix,y)
      rocks.push(rock)
    }
    if (this.cells.size >= world.rockCells) this.cells.delete(this.cells.keys().next().value!)
    this.cells.set(key, rocks)
    return rocks
  }

  private buryRim(shape: number[][],m: number[],y: number) {
    const x = m[12]-m[4], z = m[14]-m[6]
    for (let i=0;shape[i][1]===-1;i++) {
      const u = shape[i][0], w = shape[i][2]
      const foot = this.groundHeight(x+m[0]*u+m[8]*w,z+m[2]*u+m[10]*w)
      y = Math.min(y,foot+m[5]-m[9]*w-world.rockEmbed)
    }
    return y
  }
}

function rockVariant(radius: number,ratio: number,roll: number) {
  const large = smooth(.3,.8,radius)
  if (ratio<.45) return 0
  if (ratio>.68 && roll<world.rockShardChance*large) return 4
  if (roll<.36-.18*large) return 0
  if (roll<.58-.22*large) return 1
  return roll<.76+.08*large ? 2 : 3
}
