import {
  Box3, BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, type Frustum,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, Object3D, Scene, Sphere, Vector3,
} from 'three'
import { quality as q, surfaces, vegetation as v, weather, world } from '../config'
import { hash, noise, random, smooth } from './noise'
import { trailDistance, worldYToAltitude } from './route'
import { obstacles } from './sites'
import { rockBound, rockFaces, rockMatrix, rockShapes } from './rock'
import { SurfaceTextures } from './materials/SurfaceTextures'
import { rockMaterial } from './materials/rockMaterial'
import { meadowColor } from './materials/surfaceShader'
import type { Boulder, TerrainField } from './TerrainField'

function tuft() {
  const geo = new BufferGeometry(), vertices: number[] = [], colors: number[] = []
  const rand = random(392)
  for (let i = 0; i < 10; i++) {
    const a = i*2.4, x = Math.cos(a), z = Math.sin(a), r = rand()*.21
    const h = 0.09+rand()*.135, w = .007+rand()*.008, lean = .025+rand()*.085
    vertices.push(x*r-z*w,0,z*r+x*w,x*r+z*w,0,z*r-x*w,x*(r+lean)+.07,h,z*(r+lean))
    colors.push(.83,.83,.78,.93,.93,.86,1.45,1.42,1.25)
  }
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geo.setAttribute('color',new Float32BufferAttribute(colors,3))
  const normals = new Float32Array(vertices.length)
  for (let i = 1; i<normals.length; i+=3) normals[i] = 1
  geo.setAttribute('normal',new Float32BufferAttribute(normals,3))
  return geo
}

function shrub() {
  const geo = new BufferGeometry(), vertices: number[] = [], colors: number[] = []
  const rand = random(815)
  const rim = Array.from({length:9},(_,i) => {
    const a = i*2*Math.PI/9, r = .265+rand()*.085
    return [Math.cos(a)*r,.22+rand()*.19,Math.sin(a)*r]
  })
  for (let i=0;i<rim.length;i++) {
    const a = rim[i], b = rim[(i+1)%rim.length]
    const foot = [a[0]*1.45,-1,a[2]*1.45], next = [b[0]*1.45,-1,b[2]*1.45]
    const dark = [.012,.014,.009], leaf = [.048,.057,.033]
    vertices.push(...foot,...a,...next, ...next,...a,...b, ...b,...a,.035,.635,-.02)
    colors.push(...dark,...leaf,...dark, ...dark,...leaf,...leaf, ...leaf,...leaf,.061,.068,.046)
  }
  for (const [count,r,y] of [[12,.327,.105],[10,.226,.385],[5,.095,.565]]) {
    for (let i=0;i<count;i++) {
      const a = (i+rand()*.77)*2*Math.PI/count+r*11, c = Math.cos(a), s = Math.sin(a)
      const size = [.72,1,1.24][Math.floor(rand()*3)], w = .126*size
      const base = y+rand()*.12-.06, lean = r*(1.25+rand()*.37)
      const angle = a+rand()*.64-.32
      const tip = [Math.cos(angle)*lean,base+.31*size,Math.sin(angle)*lean]
      const ring = [
        [c*(r-w),base+.05,s*(r-w)],
        [c*r+s*w,base-.21,s*r-c*w],
        [c*r-s*w,base-.21,s*r+c*w],
      ]
      const tint = rand()<.13 ? [.19,.127,.071] : rand()<.5 ? [.15,.172,.087] : [.116,.151,.109]
      for (let j=0;j<3;j++) {
        const t = (.73+y*.54)*(.82+rand()*.38)
        vertices.push(...ring[(j+1)%3],...ring[j],...tip)
        colors.push(.037,.044,.025, .049,.057,.034, tint[0]*t,tint[1]*t,tint[2]*t)
      }
    }
  }
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geo.setAttribute('color',new Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  return geo
}

function branches() {
  const size = 128
  const data = new Uint8Array(size*size*4)
  for (let j = 0; j<size; j++) for (let i = 0; i<size; i++) {
    const x = Math.abs(2*i/size-1), y = j/size
    const tips = .14*Math.sin(x*23)+.075*Math.sin(x*72)+hash(i,j)*.08
    const gap = .28*x+tips+.08*noise(i/6,j/6)
    data[(j*size+i)*4+1] = y>gap || x<.07 ? 255 : 0
  }
  const map = new DataTexture(data,size,size)
  map.generateMipmaps = true
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

function fir(near: boolean) {
  const uv: number[] = []
  const geo = new BufferGeometry(), vertices: number[] = [], colors: number[] = []
  const rand = random(234)
  const layers = near ? 7 : 4, sides = near ? 14 : 7
  for (let j = -1; j < layers; j++) {
    const trunk = j<0
    const y = trunk ? -0.12 : 0.12+j*0.85/layers
    const radius = trunk ? .018 : .175*(1-y)**.72
    const height = trunk ? 0.9 : Math.min(1-y,.23+rand()*.105)
    const count = trunk ? 6 : sides
    const ring: number[] = []
    for (let i = 0; i<count; i++) {
      const a = i*2*Math.PI/count+j
      const r = radius*(trunk ? 1 : .68+rand()*.51+(i%2)*.16)
      const drop = trunk ? 0 : radius*(.27-rand()*.18)-.52*r
      ring.push(Math.cos(a)*r,y+drop,Math.sin(a)*r)
    }
    for (let i = 0; i<count; i++) {
      const a = 3*i, b = 3*((i+1)%count)
      vertices.push(ring[b],ring[b+1],ring[b+2],ring[a],ring[a+1],ring[a+2],0,y+height,0)
      if (trunk) uv.push(.5,1,.5,1,.5,1)
      else uv.push(0,0,1,0,.5,1)
      const t = .6+y*.55+rand()*.24
      if (trunk) colors.push(.14,.075,.039,.12,.066,.033,.08,.04,.02)
      else colors.push(.038*t,.084*t,.049*t,.047*t,.087*t,.046*t,.11*t,.17*t,.095*t)
    }
  }
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geo.setAttribute('color',new Float32BufferAttribute(colors,3))
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geo.computeVertexNormals()
  return geo
}

export function rockShape(variant = 0) {
  const geo = new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(rockShapes[variant].flat(),3))
  geo.setIndex(rockFaces)
  const faces = geo.toNonIndexed()
  faces.computeVertexNormals()
  return faces
}

type Kind = 'grass' | 'rock' | 'forest' | 'shrub'
interface Cell { i: number; j: number; kind: Kind; variant: number; distance: number; key: number }
interface Batch {
  kind: Kind; mesh: InstancedMesh; cells: Set<number>; needed: boolean
  full: number; blocks: number; mid: number; far: number
}
interface Job {
  cell: Cell; batch: Batch; cursor: number; rand: () => number
  stones?: Boulder[]; tint: number
}

// Even the nearest corner must be outside the fade at the next re-plan.
const nearRadius = q.grassRange + world.cell*Math.SQRT1_2
const grassRadius = nearRadius + q.streamStep + q.grassLead
const shrubRadius = v.shrubRange + world.cell*Math.SQRT1_2 + q.streamStep
const rockRadius = q.rockRange + 21

export class Scatter {
  private phase = { value: 0 }
  private bend = { value: q.swayBend }
  private grass = new MeshLambertMaterial({side:DoubleSide,vertexColors:true})
  private leaves = new MeshLambertMaterial({vertexColors:true})
  private stone: MeshLambertMaterial
  private tree = new MeshLambertMaterial({vertexColors:true,alphaMap:branches(),alphaTest:.44})
  private distant = new MeshLambertMaterial({vertexColors:true})
  private rocks = rockShapes.map((_,i) => rockShape(i))
  private shadowDirty = false
  private shapes = { grass: tuft(), shrub: shrub(), fir: fir(true), forest: fir(false) }
  private batches = new Map<number,Batch>()
  private pool: Record<Kind,Batch[]> = { grass:[], rock:[], forest:[], shrub:[] }
  private jobs: Cell[] = []
  private active?: Job
  private dummy = new Object3D()
  private color = new Color()
  private extent = new Vector3()
  private lastX = Infinity
  private lastZ = Infinity
  private normal = {x:0,y:1,z:0}
  private weights = {meadow:0,scree:0,stone:0}

  constructor(private scene: Scene,private field: TerrainField,mineral: DataTexture,private shadow?: Frustum,
              private now = () => performance.now(),maps = new SurfaceTextures()) {
    const side = Math.floor(2*grassRadius/world.cell)+1
    for (let i=0;i<side*side;i++) this.pool.grass.push(this.createBatch('grass'))
    this.grass.onBeforeCompile = shader => {
      shader.uniforms.wind = this.phase
      shader.uniforms.bend = this.bend
      shader.uniforms.mineral = {value:mineral}
      shader.uniforms.surfaceMean = maps.average
      shader.vertexShader = 'varying vec2 meadowUv; uniform float wind, bend;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 base = instanceMatrix[3].xyz;
        meadowUv = base.xz + base.y*vec2(.12,-.21);
        float breeze = sin(wind + base.x*.57 + base.z*.81);
        transformed.x += breeze*position.y*position.y*bend;
        transformed *= 1.-smoothstep(float(${q.grassFull}),float(${q.grassRange}),distance(cameraPosition,base));
      `)
      // DoubleSide flips the back faces, but both sides of a blade need sky light.
      shader.fragmentShader = meadowColor+'varying vec2 meadowUv;\n'+shader.fragmentShader
        .replace('#include <normal_fragment_begin>',`
          #include <normal_fragment_begin>
          normal *= faceDirection;
        `)
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          vec3 patches = macroNoise(meadowUv);
          diffuseColor.rgb *= meadowColor(patches.x,patches.y,vec3(0.));
        `)
    }
    this.stone = rockMaterial(mineral,maps)
    this.leaves.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float rangeM = distance(cameraPosition,instanceMatrix[3].xyz);
        transformed *= 1.-smoothstep(float(${v.shrubFull}),float(${v.shrubRange}),rangeM);
      `)
    }
  }

  warmupMeshes() {
    const variants = [
      new InstancedMesh(this.rocks[0],this.stone,1),
      new InstancedMesh(this.shapes.grass,this.grass,1),
      new InstancedMesh(this.shapes.shrub,this.leaves,1),
      new InstancedMesh(this.shapes.fir,this.tree,1),
      new InstancedMesh(this.shapes.forest,this.distant,1),
    ]
    for (const mesh of variants) {
      mesh.setColorAt(0,this.color)
      mesh.castShadow = mesh.material===this.stone || mesh.material===this.tree
      mesh.receiveShadow = mesh.material!==this.distant
    }
    return variants
  }

  get nearReady() {
    return (!this.active || this.active.cell.distance>nearRadius) &&
      (!this.jobs.length || this.jobs.at(-1)!.distance>nearRadius)
  }

  update(x: number,z: number,dt: number,wind = weather.targets.clear.wind) {
    const start = this.now()
    this.shadowDirty = false
    const gust = smooth(weather.targets.clear.wind,weather.targets.blizzard.wind,wind)
    this.phase.value += dt*q.swayRate*(1+q.swaySpeedGain*gust)
    this.bend.value = q.swayBend*(1+q.swayBendGain*gust)
    let uploads = 0, elapsed = 0
    if (Math.hypot(x-this.lastX,z-this.lastZ)>q.streamStep) {
      this.plan(x,z)
      elapsed = this.now()-start
    }
    while (elapsed<q.streamMs && uploads<q.streamUploads && (this.active || this.jobs.length)) {
      if (!this.active) {
        // A cache miss in TerrainField.boulders generates the whole rock cell synchronously.
        if (this.jobs.at(-1)!.kind==='rock' && elapsed>q.rockStartMs) break
        this.active = this.start(this.jobs.pop()!)
      } else if (this.populate(this.active)) {
        if (this.finish(this.active)) uploads++
        this.active = undefined
      }
      elapsed = this.now()-start
    }
    return this.shadowDirty
  }

  private plan(x: number,z: number) {
    this.lastX=x
    this.lastZ=z
    this.jobs.length = 0
    const n = world.cell, stride = 3+this.rocks.length
    for (let i=Math.floor((x-q.treeRange)/n);i<=Math.floor((x+q.treeRange)/n);i++)
      for (let j=Math.floor((z-q.treeRange)/n);j<=Math.floor((z+q.treeRange)/n);j++) {
        const dx = (i+.5)*n-x, dz = (j+.5)*n-z
        const d = Math.sqrt(dx*dx+dz*dz)
        if (d>q.treeRange) continue
        const id = i*65536+j
        const grove = Math.floor(i/3)*65536+Math.floor(j/3)
        this.schedule(i,j,d,'forest',grove*stride+1)
        if (d<=rockRadius) for (let k=0;k<this.rocks.length;k++) {
          const range = k===2 ? rockRadius : k===0 ? q.rockMid : q.rockDetail
          if (d>range+q.streamStep) continue
          this.schedule(i,j,d,'rock',id*stride+3+k,k)
        }
        if (d<=shrubRadius) this.schedule(i,j,d,'shrub',grove*stride+2)
        if (d<=grassRadius) this.schedule(i,j,d,'grass',id*stride)
      }
    for (const [key,b] of this.batches) {
      if (b.needed) {
        b.needed = false
        if (b.kind==='forest') this.treeDetail(b.mesh)
        if (b.kind==='rock' && this.active?.batch!==b) this.rockDetail(b)
        continue
      }
      if (this.active?.batch===b) this.active = undefined
      if (b.mesh.castShadow && b.mesh.visible) this.invalidate(b.mesh)
      this.scene.remove(b.mesh)
      this.batches.delete(key)
      this.pool[b.kind].push(b)
    }
    this.jobs.sort((a,b) => b.distance-a.distance)
  }

  private schedule(i: number,j: number,distance: number,kind: Kind,key: number,variant=0) {
    const batch = this.batches.get(key)
    if (batch) batch.needed = true
    const active = this.active?.cell
    if (active?.key===key && active.i===i && active.j===j) {
      active.distance = distance
    } else if (!batch?.cells.has(i*65536+j)) {
      this.jobs.push({i,j,kind,variant,key,distance})
    }
  }

  private createBatch(kind: Kind): Batch {
    const rock = kind==='rock', grass = kind==='grass'
    const maxRocks = world.rockBase+world.rockScree+world.rockSea+world.rockFill
    const capacity = grass ? q.grassCount : rock ? maxRocks : (kind==='shrub' ? v.shrubCount : q.treeCount)*9
    const mesh = new InstancedMesh(rock ? this.rocks[0] : this.shapes[kind],
      grass ? this.grass : rock ? this.stone : kind==='shrub' ? this.leaves : this.tree,capacity)
    mesh.name = kind
    mesh.setColorAt(0,this.color)
    mesh.renderOrder = rock ? 0 : 1
    mesh.castShadow = rock
    mesh.receiveShadow = kind!=='forest'
    mesh.boundingBox = new Box3()
    mesh.boundingSphere = new Sphere()
    return {kind,mesh,cells:new Set(),needed:false,full:0,blocks:0,mid:0,far:0}
  }

  private start(cell: Cell): Job {
    const {i,j,kind,key,variant} = cell
    let batch = this.batches.get(key)
    if (!batch) {
      batch = this.pool[kind].pop() ?? this.createBatch(kind)
      batch.cells.clear()
      batch.full = batch.blocks = batch.mid = batch.far = 0
      const mesh = batch.mesh
      mesh.count = 0
      mesh.visible = false
      mesh.boundingBox!.makeEmpty()
      mesh.boundingSphere!.makeEmpty()
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceColor!.clearUpdateRanges()
      this.batches.set(key,batch)
      this.scene.add(mesh)
    }
    const rand = random(hash(i,j)*4294967296+(kind==='shrub' ? 53 : 17))
    const job: Job = {cell,batch,rand,cursor:0,tint:0}
    if (kind==='rock') {
      batch.mesh.geometry = this.rocks[variant]
      const biome = this.field.surface((i+.5)*world.cell,(j+.5)*world.cell)
      job.tint = biome.scree>.4 ? 0xb1ada6 : surfaces.rockTint
      // Keep large blocks first so distance changes only touch the instance count.
      job.stones = this.field.boulders(i,j).filter(b => (b.variant ?? 0)===variant).sort((a,b) => b.rx-a.rx)
    }
    return job
  }

  private populate(job: Job) {
    const {cell:{i,j,kind,variant},batch,rand,stones} = job
    const grass = kind==='grass'
    const count = stones ? stones.length : grass ? q.grassCount : kind==='shrub' ? v.shrubCount : q.treeCount
    const end = Math.min(count,job.cursor+q.streamSlice)
    const p = this.dummy
    for (;job.cursor<end;job.cursor++) {
      if (stones) {
        const b = stones[job.cursor]
        if (b.rx>world.smallWidth[1]/2) batch.blocks++
        if ((variant===0 || variant===2) && b.rx>q.midRadius) batch.mid++
        if (variant===2 && b.rx>q.farRadius) batch.far++
        p.position.set(b.x,b.y,b.z)
        p.scale.set(b.rx,b.ry,b.rz)
        rockMatrix(b,p.matrix.elements)
        const tone = hash(b.id,17)
        this.color.setHex(tone<.09 ? 0xaaa7a2 : job.tint).multiplyScalar(.93+tone*.17)
      } else if (kind==='shrub') {
        if (!this.plantShrub(job)) continue
      } else {
        const x = (i+rand())*world.cell, z = (j+rand())*world.cell
        const d = trailDistance(x,z)
        if (d<(grass ? .88 : 5.8)) continue
        // Draw only after the trail cutoff to preserve the cell's random sequence.
        const roll = rand(), patch = noise(x/27,z/22)
        const trail = grass ? smooth(.85,1.34,d) : smooth(5,18,d)
        const density = (grass ? .76+.46*patch : .57+.56*patch)*trail
        if (roll>density) continue
        const y = this.field.groundHeight(x,z)
        const altitude = worldYToAltitude(y)
        if (grass) {
          const dry = smooth(v.grassDry,v.grassStraw,altitude)
          const cover = density*(1-.74*dry)*smooth(v.bare,v.grassStraw,altitude)
          if (roll>=cover) continue
          const up = this.field.normal(x,z,this.normal).y
          if (roll>=cover*this.field.surface(x,z,y,up,this.weights).meadow) continue
          const size = .6+rand()*.72
          p.scale.set(size,size*(1+.69*dry),size)
          this.color.setRGB(.83+1.37*dry,1.06+.39*dry,.86+.52*dry).multiplyScalar(1+rand()*.32)
          p.rotation.set(0,rand()*Math.PI*2,0)
        } else {
          const line = smooth(world.timberline,world.timberline-430,altitude)
          if (roll>=density*line) continue
          p.scale.setScalar((4.8+rand()*8)*(.42+.58*line))
          const tone = rand()
          if (tone<v.deadFir) this.color.setRGB(2.26,1.18,1.98)
          else this.color.setScalar(.61+tone*.6)
          p.rotation.set(0,rand()*Math.PI*2,-v.firLean*(1-line),'ZXY')
        }
        p.position.set(x,y-(grass ? .025 : .045),z)
        p.updateMatrix()
      }
      this.place(batch)
    }
    return job.cursor===count
  }

  private plantShrub({cell:{i,j},cursor,rand}: Job) {
    // Neighbours share a centre and a survival roll even across stream slices.
    const cell = i*65536+j, group = 3*Math.floor(cursor/v.shrubGroup)
    const a = rand()*Math.PI*2, r = rand()*v.shrubSpread
    const x = (i+hash(cell,group))*world.cell+Math.cos(a)*r
    const z = (j+hash(cell,group+1))*world.cell+Math.sin(a)*r
    const y = this.field.groundHeight(x,z), altitude = worldYToAltitude(y)
    const density = smooth(v.shrubStart,v.shrubDense,altitude)*smooth(v.bare,v.shrubThin,altitude)
    if (!density) return false
    const patch = smooth(0,.62,noise(x/8,z/7)+.32*noise(x/3,z/3))
    const roll = hash(cell,group+2)
    if (roll>=density*patch) return false
    const width = (.75+rand()*.8)*(1-.4*smooth(v.shrubThin,v.shrubDwarf,altitude))
    if (trailDistance(x,z)<v.shrubClearance+width*.55) return false
    const up = this.field.normal(x,z,this.normal).y
    if (up<v.shrubMinUp) return false
    const biome = this.field.surface(x,z,y,up,this.weights)
    if (roll>=density*patch*(biome.meadow+.54*biome.scree)) return false
    for (const p of obstacles) if ((p.x-x)**2+(p.z-z)**2<(p.radius+width*.55)**2) return false
    const p = this.dummy
    p.position.set(x,y,z)
    p.scale.set(width,width*(.34+.07*rand()),width*(.78+.22*rand()))
    p.rotation.set(0,rand()*Math.PI*2,0)
    p.updateMatrix()
    this.color.setRGB(.9+rand()*.16,1,.84+rand()*.28).multiplyScalar(.74+rand()*.49)
    return true
  }

  private finish({cell:{i,j,kind},batch}: Job) {
    batch.cells.add(i*65536+j)
    const mesh = batch.mesh, start = mesh.count
    const added = batch.full-start
    if (!added) return false
    mesh.instanceMatrix.addUpdateRange(start*16,added*16)
    mesh.instanceColor!.addUpdateRange(start*3,added*3)
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor!.needsUpdate = true
    mesh.boundingBox!.getBoundingSphere(mesh.boundingSphere!)
    mesh.count = batch.full
    mesh.visible = true
    if (kind==='forest') this.treeDetail(mesh)
    if (kind==='rock') this.rockDetail(batch)
    if (mesh.castShadow && mesh.visible) this.invalidate(mesh)
    return true
  }

  private invalidate(mesh: InstancedMesh) {
    if (this.shadow?.intersectsBox(mesh.boundingBox!)) this.shadowDirty = true
  }

  private rockDetail(batch: Batch) {
    const mesh = batch.mesh, p = mesh.boundingSphere!.center
    const d = Math.hypot(p.x-this.lastX,p.z-this.lastZ)
    const {min,max} = mesh.boundingBox!
    const edge = Math.max(min.x-this.lastX,this.lastX-max.x,min.z-this.lastZ,this.lastZ-max.z)
    const near = d<q.rockDetail
    const count = near ? (edge<world.rockFillRange ? batch.full : batch.blocks)
      : d<q.rockMid ? batch.mid : batch.far
    const cast = near && count>0
    if (mesh.castShadow!==cast || (cast && mesh.count!==count)) this.invalidate(mesh)
    mesh.castShadow = cast
    mesh.count = count
    mesh.visible = count>0
  }

  private treeDetail(mesh: InstancedMesh) {
    const center = mesh.boundingSphere!.center
    const near = Math.hypot(center.x-this.lastX,center.z-this.lastZ)<q.treeDetail
    if (near!==mesh.castShadow) this.invalidate(mesh)
    mesh.material = near ? this.tree : this.distant
    mesh.renderOrder = near ? 2 : 1
    mesh.geometry = near ? this.shapes.fir : this.shapes.forest
    mesh.castShadow = mesh.receiveShadow = near
  }

  private place(batch: Batch) {
    const mesh = batch.mesh
    mesh.setMatrixAt(batch.full,this.dummy.matrix)
    mesh.setColorAt(batch.full++,this.color)
    const {position:p,scale:s} = this.dummy
    const tree = mesh.material===this.tree || mesh.material===this.distant
    const r = s.x*(tree ? .28 : mesh.material===this.stone ? rockBound : 1.3)
    mesh.boundingBox!.expandByPoint(this.extent.set(p.x-r,p.y-r,p.z-r))
    mesh.boundingBox!.expandByPoint(this.extent.set(p.x+r,p.y+(tree ? s.y : r),p.z+r))
  }
}
