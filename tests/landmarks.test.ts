import { expect, test, vi } from 'vitest'
import {
  Box3, DataTexture, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Ray, Raycaster, Scene, Triangle, Vector3,
} from 'three'
import { motion } from '../src/config'
import { Environment } from '../src/world/Environment'
import { Landmarks } from '../src/world/Landmarks'
import { TerrainField } from '../src/world/TerrainField'
import { landmarks, routeYaw, routeZ } from '../src/world/route'
import {
  barrel, blocks, cairn, crate, fire, gate, markers, obstacles, poles, shrine, signs, tents, tripod, walls,
} from '../src/world/sites'

const field = new TerrainField()
const mineral = new DataTexture()

function build() {
  const scene = new Scene()
  const context = {fillRect() {},strokeRect() {},fillText() {}}
  vi.stubGlobal('document',{createElement: () => ({getContext: () => context})})
  try {
    new Landmarks(scene,field,mineral)
  } finally {
    vi.unstubAllGlobals()
  }
  scene.updateMatrixWorld()
  return scene.children.filter((mesh): mesh is Mesh => mesh instanceof Mesh)
}

function geometry(meshes: Mesh[]) {
  const parts = []
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position
    const count = mesh instanceof InstancedMesh ? mesh.count : 1
    for (let i=0;i<count;i++) {
      const matrix = new Matrix4()
      if (mesh instanceof InstancedMesh) mesh.getMatrixAt(i,matrix)
      matrix.premultiply(mesh.matrixWorld)
      const points = Array.from({length:pos.count},(_,j) => new Vector3().fromBufferAttribute(pos,j).applyMatrix4(matrix))
      const index = mesh.geometry.index
      const vertex = (j: number) => points[index ? index.getX(j) : j]
      const triangles = []
      for (let j=0;j<(index?.count ?? pos.count);j+=3) {
        triangles.push(new Triangle(vertex(j),vertex(j+1),vertex(j+2)))
      }
      parts.push({mesh,matrix,points,triangles,box:new Box3().setFromPoints(points)})
    }
  }
  return parts
}

const meshes = build(), parts = geometry(meshes)
const side = (p: {x: number; z: number}) => (routeZ(p.x)-p.z)*Math.sin(routeYaw(p.x))
const height = (p: Vector3) => p.y-field.groundHeight(p.x,p.z)

test('all five plaque faces are clear at the center and near the corners', () => {
  const plaques = meshes.filter((m): m is Mesh<PlaneGeometry> => m.geometry instanceof PlaneGeometry)
  expect(plaques).toHaveLength(5)
  for (const m of plaques) {
    const {width,height} = m.geometry.parameters
    for (const x of [-.45,0,.45]) for (const y of [-.45,0,.45]) {
      const p = m.localToWorld(new Vector3(x*width,y*height,1))
      const ray = new Raycaster(p,m.getWorldDirection(new Vector3()).negate())
      expect(ray.intersectObjects(meshes)[0].object).toBe(m)
    }
  }
})

test('the entire trail corridor has walking clearance, including under the gate', () => {
  for (const {points} of parts) {
    const offsets = points.map(side)
    if (Math.min(...offsets)<.9 && Math.max(...offsets)>-.9) {
      expect(Math.min(...points.map(height))).toBeGreaterThanOrEqual(2.2)
    }
  }
  for (const p of obstacles) expect(Math.abs(side(p))-p.radius-motion.radius).toBeGreaterThan(.9)
})

const feet = [...gate,...signs,...blocks,...poles,...shrine,...markers,cairn,barrel,crate,fire,
  ...tripod.flatMap(p => [p.foot,p.anchor]),
  ...walls.flatMap(p => [-2,-1,0,1,2].map(i => ({x:p.x+i,z:p.z})))]

test('each base and tent corner enters the actual sloping ground', () => {
  const grounded = parts.filter(part => part.mesh instanceof InstancedMesh && part.points.some(p => height(p)<=.001))
  for (const foot of feet) {
    const point = new Vector3(foot.x,field.groundHeight(foot.x,foot.z),foot.z)
    expect(grounded.some(({box}) => box.distanceToPoint(point)<.08),JSON.stringify(foot)).toBe(true)
  }
  const cloth = parts.find(p => !(p.mesh instanceof InstancedMesh) && p.mesh.geometry.attributes.flutter)!
  const corners = cloth.points.filter(p => height(p)<=0)
  for (const tent of tents) for (const x of [-1,1]) for (const z of [-1,1]) {
    expect(corners.some(p => Math.abs(p.x-tent.x-x)<.55 && Math.abs(p.z-tent.z-z)<.55)).toBe(true)
  }
})

function edgesIntersect(from: Triangle[],to: Triangle[]) {
  const ray = new Ray(), hit = new Vector3()
  for (const {a,b,c} of from) for (const [start,end] of [[a,b],[b,c],[c,a]]) {
    ray.origin.copy(start)
    ray.direction.subVectors(end,start).normalize()
    for (const face of to) {
      if (ray.intersectTriangle(face.a,face.b,face.c,false,hit) && hit.distanceTo(start)<=start.distanceTo(end)+.001) return true
    }
  }
  return false
}

test('each structural piece connects to the ground through touching faces', () => {
  const solids = parts.filter(p => !(p.mesh.geometry instanceof PlaneGeometry))
  const supported = new Set(solids.filter(p => p.points.some(v => height(v)<=.001)))
  for (const a of supported) for (const b of solids) {
    if (supported.has(b) || !a.box.intersectsBox(b.box)) continue
    if (edgesIntersect(a.triangles,b.triangles) || edgesIntersect(b.triangles,a.triangles)) supported.add(b)
  }
  expect(solids.filter(p => !supported.has(p)).map(p => p.box.min)).toEqual([])
})

test('all solid landmarks have collision circles', () => {
  for (const p of [...feet,...tents]) {
    expect(obstacles.some(c => Math.hypot(c.x-p.x,c.z-p.z)<c.radius)).toBe(true)
  }
})

test('route cairns reproduce their individual stacks and stand about a metre high', () => {
  const rebuilt = geometry(build()), patterns = new Set<string>()
  expect(markers.length).toBeGreaterThan(20)
  for (const p of markers) {
    const nearby = ({box}: {box: Box3}) => Math.abs(box.min.x-p.x)<1
    const stones = parts.filter(nearby)
    const matrices = stones.map(s => s.matrix.elements)
    expect(matrices).toEqual(rebuilt.filter(nearby).map(s => s.matrix.elements))
    patterns.add(JSON.stringify(matrices.map(m => m.slice(0,12))))
    expect(stones.length).toBeGreaterThanOrEqual(10)
    expect(stones.filter(s => s.points.some(v => height(v)<=0)).length).toBeGreaterThanOrEqual(3)
    const top = Math.max(...stones.map(s => s.box.max.y))-field.groundHeight(p.x,p.z)
    expect(top).toBeGreaterThan(.9)
    expect(top).toBeLessThan(1.1)
  }
  expect(patterns.size).toBe(markers.length)
})

test('all landmark batches plus local shadow passes stay under twenty calls', () => {
  const scene = new Scene(), env = new Environment(scene,mineral)
  for (const {x,z} of landmarks) {
    env.update(new Vector3(x,field.groundHeight(x,z)+motion.eye,z))
    scene.updateMatrixWorld()
    env.sun.shadow.updateMatrices(env.sun)
    const shadow = env.sun.shadow.getFrustum()
    const casters = meshes.filter(m => m.castShadow && shadow.intersectsObject(m))
    expect(meshes.length+casters.length).toBeLessThan(20)
  }
})
