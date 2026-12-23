import { expect, test } from 'vitest'
import { DataTexture, InstancedMesh, Matrix4, MeshLambertMaterial, Raycaster, Scene, Vector3 } from 'three'
import { world } from '../src/config'
import { RockContact, rockBound, rockMatrix, rockShapes } from '../src/world/rock'
import { altitudeToWorldY, routeZ, trailDistance } from '../src/world/route'
import { rockShape, Scatter } from '../src/world/Scatter'
import { obstacles } from '../src/world/sites'
import { TerrainField } from '../src/world/TerrainField'

test('every bottom rim is buried on the route and its sloping flanks',() => {
  const field = new TerrainField(), matrix = new Matrix4(), p = new Vector3()
  const counts = [0,0,0,0,0]
  let least = Infinity
  for (let i=0;i*world.cell<3800;i+=2) {
    const j = Math.floor(routeZ((i+.5)*world.cell)/world.cell)
    for (const row of [j-2,j,j+2]) for (const b of field.boulders(i,row)) {
      rockMatrix(b,matrix.elements)
      for (const vertex of rockShapes[b.variant!]) {
        if (vertex[1]!==-1) continue
        p.fromArray(vertex).applyMatrix4(matrix)
        least = Math.min(least,field.groundHeight(p.x,p.z)-p.y)
        counts[b.variant!]++
      }
    }
  }
  expect(Math.min(...counts)).toBeGreaterThan(100)
  expect(least).toBeGreaterThan(0)
})

test.each([0,1,2,3,4])('contact matches the rendered faces of variant %i',variant => {
  const rock = {id:1,variant,x:3,y:5,z:-2,rx:.93,ry:.68,rz:.76,rotation:1.3,tilt:.57}
  const mesh = new InstancedMesh(rockShape(variant),new MeshLambertMaterial(),1)
  const matrix = new Matrix4(), contact = new RockContact()
  rockMatrix(rock,matrix.elements)
  mesh.setMatrixAt(0,matrix)
  const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0))
  let hits = 0, error = 0
  for (let i=-15;i<=15;i++) for (let j=-15;j<=15;j++) {
    const x = rock.x+i*.085, z = rock.z+j*.085
    ray.ray.origin.set(x,7,z)
    const [hit] = ray.intersectObject(mesh)
    contact.sample(rock,x,z)
    if (!hit && contact.height===-Infinity) continue
    hits++
    error = Math.max(error,Math.abs(hit.point.y-contact.height))
  }
  expect(hits).toBeGreaterThan(50)
  expect(error).toBeLessThan(.0001)
  for (const p of rockShapes[variant]) expect(Math.hypot(...p)).toBeLessThanOrEqual(rockBound)
})

function vegetationAt(altitude: number) {
  class Plateau extends TerrainField {
    rawHeight() { return altitudeToWorldY(altitude) }
  }
  const scene = new Scene(), scatter = new Scatter(scene,new Plateau(),new DataTexture(),undefined,()=>0)
  const x = 1200, z = routeZ(x)
  do scatter.update(x,z,0)
  while (!scatter.nearReady)
  const p = new Vector3(), matrix = new Matrix4()
  let grass = 0, shrub = 0, grassGap = Infinity, shrubGap = Infinity, obstacleGap = Infinity
  for (const mesh of scene.children) {
    if (!(mesh instanceof InstancedMesh) || !mesh.visible || !['grass','shrub'].includes(mesh.name)) continue
    for (let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix)
      p.setFromMatrixPosition(matrix)
      if (Math.hypot(x-p.x,z-p.z)>30) continue
      const d = trailDistance(p.x,p.z)
      if (mesh.name==='grass') {
        grass++
        grassGap = Math.min(grassGap,d)
      } else {
        shrub++
        shrubGap = Math.min(shrubGap,d)
        for (const o of obstacles) obstacleGap = Math.min(obstacleGap,Math.hypot(o.x-p.x,o.z-p.z)-o.radius)
      }
    }
  }
  expect(grassGap).toBeGreaterThanOrEqual(.88)
  expect(shrubGap).toBeGreaterThanOrEqual(1.6)
  expect(obstacleGap).toBeGreaterThan(0)
  return {grass,shrub}
}

test('grass and shrubs clear trails and camps, thin at altitude and disappear above 3500 m',() => {
  const low = vegetationAt(2900), high = vegetationAt(3400)
  expect(low.grass).toBeGreaterThan(3000)
  expect(low.shrub).toBeGreaterThan(100)
  expect(high.grass).toBeGreaterThan(0)
  expect(high.grass).toBeLessThan(low.grass/2)
  expect(high.shrub).toBeGreaterThan(0)
  expect(high.shrub).toBeLessThan(low.shrub/2)
  expect(vegetationAt(3560)).toEqual({grass:0,shrub:0})
})
