import { mineralTexture } from '../src/world/terrainMaterial'
import { expect, test, vi } from 'vitest'
import { DataTexture, Frustum, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, Vector3 } from 'three'
import { PlayerMotor } from '../src/player/PlayerMotor'
import { TerrainRenderer } from '../src/world/TerrainRenderer'
import { TerrainField } from '../src/world/TerrainField'
import { generateMesh, type Chunk, type MeshData } from '../src/world/terrainMesh'
import { Landmarks } from '../src/world/Landmarks'
import { Environment } from '../src/world/Environment'
import { Scatter } from '../src/world/Scatter'
import { motion, quality, world } from '../src/config'
import * as route from '../src/world/route'

class LocalWorker {
  private jobs: (Chunk & { id: number })[] = []
  private field = new TerrainField()
  onmessage!: (e: {data:{id: number; mesh: MeshData}}) => void
  postMessage(job: Chunk & { id: number }) { this.jobs.push(job) }
  process() {
    const job = this.jobs.shift()!
    this.onmessage({ data: { id:job.id,mesh:generateMesh(this.field,job) } })
  }
}

function addLandmarks(scene: Scene,field: TerrainField,mineral: DataTexture) {
  // Node has no canvas. Keep all landmark geometry, replacing only text rasterisation.
  const context = {fillRect() {},strokeRect() {},fillText() {}}
  vi.stubGlobal('document',{createElement: () => ({ getContext: () => context })})
  new Landmarks(scene,field,mineral)
  vi.unstubAllGlobals()
}

test('the face of every sign is in front of its supports', () => {
  const scene = new Scene()
  addLandmarks(scene,new TerrainField(),mineralTexture())
  scene.updateMatrixWorld()
  const signs = scene.children.filter(mesh => mesh instanceof Mesh && mesh.geometry instanceof PlaneGeometry)
  expect(signs).toHaveLength(5)
  for (const sign of signs) {
    const front = sign.getWorldDirection(new Vector3())
    const origin = sign.position.clone().addScaledVector(front,1)
    const ray = new Raycaster(origin,front.negate())
    expect(ray.intersectObjects(scene.children)[0].object).toBe(sign)
  }
})

test('shadow projection stays fixed between steps and refreshes for new casters', () => {
  const scene = new Scene(), mineral = mineralTexture()
  const env = new Environment(scene,mineral)
  const {shadow,target} = env.sun
  const eye = new Vector3(0,1.7,0)
  env.update(eye)
  expect(shadow.autoUpdate).toBe(false)
  expect(shadow.needsUpdate).toBe(true)
  scene.updateMatrixWorld()
  shadow.updateMatrices(env.sun)
  shadow.needsUpdate = false
  const start = target.position.clone()
  eye.x += 1
  env.update(eye)
  expect(shadow.needsUpdate).toBe(false)
  expect(target.position).toEqual(start)
  const scatter = new Scatter(scene,new TerrainField(),mineral,shadow.getFrustum())
  for (let i=0;i<30 && !shadow.needsUpdate;i++) env.update(eye,scatter.update(eye.x,eye.z,0))
  expect(shadow.needsUpdate).toBe(true)
  shadow.needsUpdate = false
  eye.x += quality.shadowStep
  env.update(eye)
  expect(shadow.needsUpdate).toBe(true)
  expect(target.position).not.toEqual(start)
})

test('scatter stops at the first slice after expiry and resumes the same grass cell across a re-plan', () => {
  const distance = vi.spyOn(route,'trailDistance')
  const slice = quality.streamSlice
  const center = world.cell/2
  // The first candidate exhausts the budget on every update.
  const now = () => distance.mock.calls.length*quality.streamMs
  try {
    const scene = new Scene()
    const scatter = new Scatter(scene,new TerrainField(),new DataTexture(),undefined,now)
    scatter.update(center+world.cell*4,center,0)
    const abandoned = scene.children[0]
    distance.mockClear()
    for (let cursor=0;cursor<quality.grassCount;cursor+=slice) {
      scatter.update(cursor ? center+quality.streamStep+1 : center,center,0)
      const end = Math.min(cursor+slice,quality.grassCount)
      expect(distance).toHaveBeenCalledTimes(end)
      if (end<quality.grassCount) {
        expect(scatter.nearReady).toBe(false)
        expect(scene.children.some(mesh => mesh.visible)).toBe(false)
      }
    }
    const sliced = scene.children[0] as InstancedMesh
    expect(sliced).toBe(abandoned)
    expect(sliced.visible).toBe(true)
    expect(sliced.count).toBeGreaterThan(0)

    distance.mockClear()
    quality.streamSlice = quality.grassCount
    const reference = new Scene()
    const unsliced = new Scatter(reference,new TerrainField(),new DataTexture(),undefined,now)
    unsliced.update(center,center,0)
    const whole = reference.children[0] as InstancedMesh
    expect(sliced.count).toBe(whole.count)
    expect(sliced.instanceMatrix.array.subarray(0,sliced.count*16)).toEqual(whole.instanceMatrix.array.subarray(0,whole.count*16))
    expect(sliced.instanceColor!.array.subarray(0,sliced.count*3)).toEqual(whole.instanceColor!.array.subarray(0,whole.count*3))
  } finally {
    quality.streamSlice = slice
    distance.mockRestore()
  }
})

test('standing height matches a tilted instanced block away from its center', () => {
  const field = new TerrainField(), scene = new Scene()
  const scatter = new Scatter(scene,field,mineralTexture())
  const motor = new PlayerMotor(field)
  do scatter.update(2800,-155,0)
  while (!scatter.nearReady)
  for (const x of [2801,2801.5,2802]) {
    const ray = new Raycaster(new Vector3(x,550,-155),new Vector3(0,-1,0))
    const [hit] = ray.intersectObjects(scene.children)
    motor.teleport(x,-155)
    expect(hit.point.y).toBeGreaterThan(field.groundHeight(x,-155)+.4)
    expect(motor.position.y).toBeCloseTo(hit.point.y,3)
  }
})

test('feet follow each rotated crown, chipped corner and exposed side down to the ground', () => {
  const blocks = [0,1,2].map(variant => ({
    id:variant, variant, x:2796+variant*4, y:540, z:-145,
    rx:.88, ry:.63, rz:.72, rotation:.7+variant, tilt:.15+.27*variant,
  }))
  class Outcrop extends TerrainField {
    rawHeight() { return 540 }
    boulders(i: number,j: number) { return i===87 && j===-5 ? blocks : [] }
  }
  const field = new Outcrop(), scene = new Scene(), motor = new PlayerMotor(field)
  const scatter = new Scatter(scene,field,mineralTexture())
  do scatter.update(2800,-145,0)
  while (!scatter.nearReady)
  const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0))
  for (const block of blocks) {
    for (let i=-5;i<=5;i++) for (let j=-5;j<=5;j++) {
      const x = block.x+i*.21, z = block.z+j*.21
      ray.ray.origin.set(x,542,z)
      const [hit] = ray.intersectObjects(scene.children)
      motor.teleport(x,z)
      expect(motor.position.y).toBeCloseTo(Math.max(540,hit?.point.y ?? 540),3)
    }
  }
})

test('parents cover pending children, obsolete chunks are disposed, view stays within geometry budget', () => {
  const worker = new LocalWorker()
  vi.stubGlobal('Worker',class { constructor() { return worker } })
  const scene = new Scene()
  const mineral = mineralTexture()
  const environment = new Environment(scene,mineral)
  const terrain = new TerrainRenderer(scene,mineral)
  const field = new TerrainField()
  addLandmarks(scene,field,mineral)
  const scatter = new Scatter(scene,field,mineral)
  const camera = new PerspectiveCamera(motion.fov+motion.sprintFov,16/9,.065,6000)
  const frustum = new Frustum()
  let disposed = 0
  for (const {x,z} of route.landmarks) {
    terrain.update(x,z)
    let parent: Mesh | undefined
    for (let i = 0; terrain.pending>0 && i<300; i++) {
      worker.process()
      terrain.update(x,z)
      if (i===0 && x===0) {
        parent = scene.children.at(-1) as Mesh
        parent.geometry.addEventListener('dispose',() => disposed++)
        expect(parent.visible).toBe(true)
      }
      if (parent && i<4) expect(parent.visible).toBe(true)
    }
    expect(terrain.pending).toBe(0)
    expect(terrain.progress).toBe(1)
    if (parent) expect(parent.visible).toBe(false)
    for (let i=0;i<300;i++) scatter.update(x,z,0)
    expect(scatter.nearReady).toBe(true)
    camera.position.set(x,field.groundHeight(x,z)+motion.eye,z)
    environment.update(camera.position)
    scene.updateMatrixWorld()
    const sun = environment.sun
    sun.shadow.updateMatrices(sun)
    const shadow = sun.shadow.getFrustum()
    let maxCalls = 0, maxTriangles = 0
    for (let k=0;k<24;k++) {
      camera.rotation.set(-.13,k*Math.PI/12,0,'YXZ')
      camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      let calls = 0, triangles = 0
      for (const mesh of scene.children) {
        if (!(mesh instanceof Mesh) || !mesh.visible) continue
        const passes = Number(frustum.intersectsObject(mesh))+Number(mesh.castShadow && shadow.intersectsObject(mesh))
        calls+=passes
        const geo = mesh.geometry
        triangles+=passes*(geo.index?.count ?? geo.attributes.position.count)/3*(mesh instanceof InstancedMesh ? mesh.count : 1)
      }
      maxCalls=Math.max(maxCalls,calls)
      maxTriangles=Math.max(maxTriangles,triangles)
    }
    console.log(x,maxCalls,maxTriangles)
    expect(maxCalls).toBeLessThan(200)
    expect(maxTriangles).toBeLessThan(1200000)
  }
  terrain.update(quality.range+1,0)
  expect(disposed).toBe(1)
},15000)
