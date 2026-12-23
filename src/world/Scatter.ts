import {
  Box3, BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, type Frustum,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, Object3D, Scene, Sphere, Vector3,
} from 'three'
import { quality as q, weather, world } from '../config'
import { hash, noise, random, smooth } from './noise'
import { trailDistance, worldYToAltitude } from './route'
import { rockBound, rockFaces, rockMatrix, rockShapes } from './rock'
import { meadowColor } from './terrainMaterial'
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
      ring.push(Math.cos(a)*r, y+(trunk ? 0 : radius*(i%2 ? .29 : -.21)*rand()), Math.sin(a)*r)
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

type Kind = 'grass' | 'rock' | 'forest'
interface Cell { i: number; j: number; kind: Kind; variant: number; distance: number; key: number }
interface Batch {
  kind: Kind; mesh: InstancedMesh; cells: Set<number>; needed: boolean
  full: number; mid: number; far: number
}
interface Job {
  cell: Cell; batch: Batch; cursor: number; rand: () => number
  stones?: Boulder[]; tint: number
}

// Even the nearest corner must be outside the fade at the next re-plan.
const nearRadius = q.grassRange + world.cell*Math.SQRT1_2
const grassRadius = nearRadius + q.streamStep + q.grassLead
const rockRadius = q.rockRange + 21

export class Scatter {
  private phase = { value: 0 }
  private bend = { value: q.swayBend }
  private grass = new MeshLambertMaterial({side:DoubleSide,vertexColors:true})
  private stone = new MeshLambertMaterial({flatShading:true})
  private tree = new MeshLambertMaterial({vertexColors:true,alphaMap:branches(),alphaTest:.44})
  private distant = new MeshLambertMaterial({vertexColors:true})
  private rocks = rockShapes.map((_,i) => rockShape(i))
  private shadowDirty = false
  private shapes = { grass: tuft(), fir: fir(true), forest: fir(false) }
  private batches = new Map<number,Batch>()
  private pool: Record<Kind,Batch[]> = { grass:[], rock:[], forest:[] }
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
              private now = () => performance.now()) {
    const side = Math.floor(2*grassRadius/world.cell)+1
    for (let i=0;i<side*side;i++) this.pool.grass.push(this.createBatch('grass'))
    this.grass.onBeforeCompile = shader => {
      shader.uniforms.wind = this.phase
      shader.uniforms.bend = this.bend
      shader.uniforms.mineral = {value:mineral}
      shader.vertexShader = 'varying vec2 meadowUv; uniform float wind, bend;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 base = instanceMatrix[3].xyz;
        meadowUv = base.xz + base.y*vec2(.12,-.21);
        float breeze = sin(wind + base.x*.57 + base.z*.81);
        transformed.x += breeze*position.y*position.y*bend;
        transformed *= 1.-smoothstep(float(${q.grassFull}),float(${q.grassRange}),distance(cameraPosition,base));
      `)
      // DoubleSide flips the back faces, but both sides of a blade need sky light.
      shader.fragmentShader = meadowColor+'varying vec2 meadowUv; uniform sampler2D mineral;\n'+shader.fragmentShader
        .replace('#include <normal_fragment_begin>',`
          #include <normal_fragment_begin>
          normal *= faceDirection;
        `)
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          float broad = texture2D(mineral,meadowUv/410.).r;
          float mid = texture2D(mineral,meadowUv/37.).r;
          diffuseColor.rgb *= meadowColor(broad,mid,.5);
        `)
    }
    this.stone.onBeforeCompile = shader => {
      shader.uniforms.grainMap = {value:mineral}
      shader.vertexShader = 'varying vec4 rockPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        rockPos.xyz = (instanceMatrix*vec4(position,1.)).xyz;
        rockPos.w = (rockPos.y-instanceMatrix[3].y)/length(instanceMatrix[1].xyz);
      `)
      shader.fragmentShader = 'varying vec4 rockPos; uniform sampler2D grainMap;\n'+shader.fragmentShader
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          vec2 st = rockPos.xz + rockPos.y*vec2(.58,.74);
          vec4 stains = texture2D(grainMap,st/2.4);
          vec4 speck = texture2D(grainMap,st/.49);
          float moss = smoothstep(.63,.76,stains.r*.72+speck.r*.28);
          diffuseColor.rgb *= mix(.56,1.,smoothstep(-.12,.74,rockPos.w));
          diffuseColor.rgb *= mix(vec3(.68+stains.r*.28+speck.g*.39),vec3(.72,.79,.53),moss);
        `)
    }
  }

  warmupMeshes() {
    const variants = [
      new InstancedMesh(this.rocks[0],this.stone,1),
      new InstancedMesh(this.shapes.grass,this.grass,1),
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
    const n = world.cell, stride = 2+this.rocks.length
    for (let i=Math.floor((x-q.treeRange)/n);i<=Math.floor((x+q.treeRange)/n);i++)
      for (let j=Math.floor((z-q.treeRange)/n);j<=Math.floor((z+q.treeRange)/n);j++) {
        const dx = (i+.5)*n-x, dz = (j+.5)*n-z
        const d = Math.sqrt(dx*dx+dz*dz)
        if (d>q.treeRange) continue
        const id = i*65536+j
        const grove = Math.floor(i/3)*65536+Math.floor(j/3)
        this.schedule(i,j,d,'forest',grove*stride+1)
        if (d<=rockRadius) for (let v=0;v<this.rocks.length;v++)
          this.schedule(i,j,d,'rock',id*stride+2+v,v)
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
    const capacity = grass ? q.grassCount : rock ? Math.ceil(maxRocks/this.rocks.length) : q.treeCount*9
    const mesh = new InstancedMesh(rock ? this.rocks[0] : this.shapes[kind],
      grass ? this.grass : rock ? this.stone : this.tree,capacity)
    mesh.setColorAt(0,this.color)
    mesh.renderOrder = rock ? 0 : 1
    mesh.castShadow = rock
    mesh.receiveShadow = kind!=='forest'
    mesh.boundingBox = new Box3()
    mesh.boundingSphere = new Sphere()
    return {kind,mesh,cells:new Set(),needed:false,full:0,mid:0,far:0}
  }

  private start(cell: Cell): Job {
    const {i,j,kind,key,variant} = cell
    let batch = this.batches.get(key)
    if (!batch) {
      batch = this.pool[kind].pop() ?? this.createBatch(kind)
      batch.cells.clear()
      batch.full = batch.mid = batch.far = 0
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
    const rand = random(hash(i,j)*4294967296+17)
    const job: Job = {cell,batch,rand,cursor:0,tint:0}
    if (kind==='rock') {
      batch.mesh.geometry = this.rocks[variant]
      const biome = this.field.surface((i+.5)*world.cell,(j+.5)*world.cell)
      job.tint = biome.stone>.4 ? 0xb4b2ad : 0x9c907f
      // Keep large blocks first so distance changes only touch the instance count.
      job.stones = this.field.boulders(i,j).filter(b => (b.variant ?? 0)===variant).sort((a,b) => b.rx-a.rx)
    }
    return job
  }

  private populate(job: Job) {
    const {cell:{i,j,kind,variant},batch,rand,stones} = job
    const grass = kind==='grass'
    const count = stones ? stones.length : grass ? q.grassCount : q.treeCount
    const end = Math.min(count,job.cursor+q.streamSlice)
    const p = this.dummy
    for (;job.cursor<end;job.cursor++) {
      if (stones) {
        const b = stones[job.cursor]
        if (b.rx>q.midRadius) batch.mid++
        if (variant===0 && b.rx>q.farRadius) batch.far++
        p.position.set(b.x,b.y,b.z)
        p.scale.set(b.rx,b.ry,b.rz)
        rockMatrix(b,p.matrix.elements)
        this.color.setHex(job.tint).multiplyScalar(.61+hash(b.id,17)*.62)
      } else {
        const x = (i+rand())*world.cell, z = (j+rand())*world.cell
        const d = trailDistance(x,z)
        if (d<(grass ? .88 : 5.8)) continue
        // Draw only after the trail cutoff to preserve the cell's random sequence.
        const roll = rand(), patch = noise(x/27,z/22)
        const patchDensity = grass ? .76+.46*patch : .57+.56*patch
        const trail = grass ? smooth(.85,1.34,d) : smooth(5,18,d)
        if (roll>patchDensity*trail) continue
        const y = this.field.groundHeight(x,z)
        const density = grass
          ? this.field.surface(x,z,y,this.field.normal(x,z,this.normal).y,this.weights).meadow
          : smooth(world.timberline,world.timberline-430,worldYToAltitude(y))
        if (roll>density*patchDensity*trail) continue
        p.scale.setScalar(grass ? .6+rand()*.72 : 4.8+rand()*8)
        this.color.setScalar(grass ? 1+rand()*.32 : .61+rand()*.6)
        p.position.set(x,y-(grass ? .025 : .045),z)
        p.rotation.y = rand()*Math.PI*2
        p.updateMatrix()
      }
      this.place(batch)
    }
    return job.cursor===count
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
    const count = d<q.rockDetail ? batch.full : d<q.rockMid ? batch.mid : batch.far
    if (mesh.count!==count) this.invalidate(mesh)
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
    const r = s.x*(tree ? .22 : mesh.material===this.stone ? rockBound : 1.3)
    mesh.boundingBox!.expandByPoint(this.extent.set(p.x-r,p.y-r,p.z-r))
    mesh.boundingBox!.expandByPoint(this.extent.set(p.x+r,p.y+(tree ? s.y : r),p.z+r))
  }
}
