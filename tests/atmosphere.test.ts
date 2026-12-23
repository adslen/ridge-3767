import { expect, test, vi } from 'vitest'
import {
  Color, DataTexture, Mesh, NormalBlending, PerspectiveCamera, Points, Raycaster, Scene, ShaderMaterial,
  Vector2, Vector3,
} from 'three'
import { motion, precipitation, quality, weather } from '../src/config'
import { PlayerMotor } from '../src/player/PlayerMotor'
import { PlayerView } from '../src/player/PlayerView'
import { daylight } from '../src/weather/daylight'
import { Precipitation } from '../src/weather/Precipitation'
import { Weather } from '../src/weather/Weather'
import { CampTent } from '../src/world/CampTent'
import { Environment } from '../src/world/Environment'
import { TerrainField } from '../src/world/TerrainField'

const {clear,rain,blizzard} = weather.targets
const noon = daylight(12,{sun:0,ambient:0,warmth:0,chill:0})
const night = daylight(0,{...noon})

function setup() {
  const scene = new Scene(), camera = new PerspectiveCamera(motion.fov,16/9,.065,6000)
  const env = new Environment(scene,new DataTexture())
  const sky = scene.children.find(o => o instanceof Mesh && o.material instanceof ShaderMaterial) as Mesh
  return {env,scene,camera,sky,uniforms:(sky.material as ShaderMaterial).uniforms}
}

test('clear noon restores the original lighting and shares one horizon with fog and background', () => {
  const {env,scene,camera,uniforms} = setup()
  env.apply(blizzard,night,camera)
  env.apply(clear,noon,camera)
  expect(scene.fog).toBe(env.fog)
  expect(scene.background).toBe(env.fog.color)
  expect(uniforms.horizon.value).toBe(env.fog.color)
  expect(env.fog.density).toBe(quality.fog)
  expect(env.fog.color.getHex()).toBe(0xc8d9dc)
  expect(env.sun.intensity).toBe(2.45)
  expect(env.sun.color.getHex()).toBe(0xffe2b6)
  expect(env.hemisphere.intensity).toBe(1.42)
  expect(env.hemisphere.color.getHex()).toBe(0xdcecff)
  expect(env.hemisphere.groundColor.getHex()).toBe(0xc5ab89)
  expect(uniforms.zenith.value).toEqual(new Color(.069,.255,.49))
  expect(uniforms.cloudAmount.value).toBe(1)
  expect(uniforms.glow.value).toBe(1)
  expect(uniforms.veil.value).toBe(0)
})

test('fog, dome and sun change continuously from clear to a fully veiled whiteout', () => {
  const {env,camera,uniforms} = setup()
  const front = new Weather(8)
  front.set('blizzard',10)
  env.apply(front.state,noon,camera)
  for (let i=0;i<500;i++) {
    const {r,g,b} = env.fog.color, {density} = env.fog
    const veil = uniforms.veil.value, sun = env.sun.intensity
    front.update(.02,0,3400,12)
    env.apply(front.state,noon,camera)
    expect(Math.abs(env.fog.density-density)).toBeLessThan(.01)
    expect(Math.abs(uniforms.veil.value-veil)).toBeLessThan(.02)
    expect(Math.abs(env.sun.intensity-sun)).toBeLessThan(.02)
    expect(Math.hypot(r-env.fog.color.r,g-env.fog.color.g,b-env.fog.color.b)).toBeLessThan(.01)
  }
  expect(uniforms.veil.value).toBe(1)
  expect(env.fog.color.r).toBeGreaterThan(.8)
})

test('far plane stays behind opaque fog without recomputing for tiny changes', () => {
  const {env,camera,sky} = setup()
  const projection = vi.spyOn(camera,'updateProjectionMatrix')
  camera.position.set(3400,501,-68)
  env.apply(clear,noon,camera)
  expect(projection).not.toHaveBeenCalled()
  env.apply(blizzard,noon,camera)
  expect(camera.far).toBeLessThan(20)
  expect(Math.exp(-((env.fog.density*camera.far)**2))).toBeLessThan(.00001)
  expect(sky.position).toEqual(camera.position)
  expect(sky.frustumCulled).toBe(false)
  env.apply({...blizzard,visibility:blizzard.visibility+.001},noon,camera)
  expect(projection).toHaveBeenCalledTimes(1)
  env.apply(clear,noon,camera)
  expect(camera.far).toBe(6000)
  expect(projection).toHaveBeenCalledTimes(2)
})

test('moonlight gives cool fill, dims under cloud and pauses shadows until daylight returns', () => {
  const {env,camera} = setup()
  env.apply(clear,noon,camera)
  const day = env.hemisphere.intensity
  env.apply(clear,night,camera)
  const moon = env.hemisphere.intensity
  expect(moon).toBeGreaterThan(day*.3)
  expect(moon).toBeLessThan(day*.55)
  expect(env.hemisphere.color.b).toBeGreaterThan(env.hemisphere.color.r*2)
  for (const state of [clear,blizzard]) {
    env.apply(state,night,camera,true)
    expect(env.sun.castShadow).toBe(true)
    expect(env.sun.shadow.needsUpdate).toBe(false)
    expect(env.sun.intensity).toBe(0)
    expect(env.hemisphere.intensity).toBeGreaterThan(0)
    expect(Math.max(...env.fog.color.toArray())).toBeLessThan(.04)
  }
  expect(env.hemisphere.intensity).toBeLessThan(moon)
  env.apply(blizzard,noon,camera,true)
  expect(env.sun.shadow.needsUpdate).toBe(false)
  env.apply(clear,noon,camera)
  expect(env.sun.shadow.needsUpdate).toBe(true)
})

test('dusk keeps cool shadows under a warm sun at 19:12', () => {
  const {env,camera} = setup()
  env.apply(clear,daylight(19.2,{...noon}),camera)
  const {r,g,b} = env.sun.color
  expect(r).toBeGreaterThan(g)
  expect(g).toBeGreaterThan(b)
  expect(g).toBeGreaterThan(.5*r)
  expect(env.hemisphere.color.b).toBeGreaterThan(env.hemisphere.color.r)
  expect(env.hemisphere.intensity).toBeGreaterThan(1)
})

test('the level camera beam covers the trail and brightens nearby fog without changing visibility', () => {
  const {env,camera} = setup(), lamp = env.headlamp
  env.apply(clear,night,camera)
  expect(lamp.visible).toBe(false)
  expect(lamp.castShadow).toBe(false)
  expect(lamp.distance).toBe(35)
  for (const meters of [1.5,20]) {
    expect(lamp.target.position.angleTo(new Vector3(0,-motion.eye,-meters))).toBeLessThan(lamp.angle)
  }
  const power = lamp.intensity
  for (const state of [weather.targets.fog,blizzard]) {
    env.apply(state,night,camera)
    const color = env.fog.color.clone(), density = env.fog.density
    lamp.visible = true
    env.apply(state,night,camera)
    expect(env.fog.density).toBe(density)
    expect(env.fog.color.r).toBeGreaterThan(color.r)
    expect(lamp.intensity).toBeGreaterThan(power*.3)
    expect(lamp.intensity).toBeLessThan(power)
    expect(lamp.distance).toBeGreaterThan(4)
    lamp.visible = false
    env.apply(state,night,camera)
    expect(env.fog.color).toEqual(color)
  }
})

test('one points draw handles mixed precipitation with fixed buffers and bounded offsets', () => {
  const scene = new Scene(), storm = new Precipitation(scene)
  const {points} = storm, {material,geometry} = points
  const u = material.uniforms, base = geometry.getAttribute('position')
  expect(scene.children).toEqual([points])
  expect(points).toBeInstanceOf(Points)
  expect(material).toBeInstanceOf(ShaderMaterial)
  expect(material.transparent && material.depthTest && !material.depthWrite).toBe(true)
  expect(material.blending).toBe(NormalBlending)
  expect(geometry.groups).toHaveLength(0)
  expect(base.count).toBeLessThanOrEqual(2500)
  storm.update(rain,noon,.2,900,false,false)
  expect(points.visible).toBe(true)
  expect(geometry.drawRange.count).toBe(base.count)
  const offset = u.rainOffset.value.clone()
  storm.update({...rain,wind:22,rain:.25,snow:.5},noon,0,900,true,true)
  expect(u.rainOffset.value).toEqual(offset)
  expect(u.snowCount.value).toBe(base.count/2)
  expect(geometry.drawRange.count).toBe(base.count*.75)
  expect(u.shelter.value).toBeGreaterThan(1)
  expect(u.lamp.value).toBeGreaterThan(0)
  storm.update(blizzard,night,5000,720,false,false)
  expect(u.shelter.value).toBe(0)
  expect(u.renderHeight.value).toBe(720)
  expect(u.snowCount.value).toBe(base.count)
  for (const [name,box] of [['rainOffset',precipitation.rain],['snowOffset',precipitation.snow]] as const) {
    const v: Vector3 = u[name].value
    expect(Math.min(v.x,v.y,v.z)).toBeGreaterThanOrEqual(0)
    expect(Math.max(v.x,v.z)).toBeLessThan(box.width)
    expect(v.y).toBeLessThan(box.height)
    expect(v.length()).toBeGreaterThan(0)
  }
  expect(geometry.getAttribute('position')).toBe(base)
  storm.update(clear,noon,.1,720,false,false)
  expect(points.visible).toBe(false)
  expect(geometry.drawRange.count).toBe(0)
})

test('seated camera faces out through the opening with fabric on both sides and overhead', () => {
  const {scene,env,camera} = setup()
  const tent = new CampTent(scene,env.sun.shadow)
  expect(tent.visible).toBe(false)
  const yaw = -1.37
  tent.place(30,12,-5,yaw)
  expect(env.sun.shadow.needsUpdate).toBe(true)
  camera.position.set(30,12+motion.seatedEye,-5)
  camera.rotation.y = yaw
  scene.add(camera)
  scene.updateMatrixWorld()
  const ray = new Raycaster()
  function hits(x: number,y: number) {
    ray.setFromCamera(new Vector2(x,y),camera)
    return ray.intersectObject(tent)
  }
  expect(hits(0,0)).toHaveLength(0)
  for (const [x,y] of [[-.8,0],[.8,0],[0,.8],[0,-.98]]) {
    expect(hits(x,y)[0].distance).toBeGreaterThan(camera.near)
  }
  env.sun.shadow.needsUpdate = false
  tent.hide()
  expect(tent.visible).toBe(false)
  expect(env.sun.shadow.needsUpdate).toBe(true)
})

test('shivering while sitting moves the eye and roll without changing pitch or yaw', () => {
  vi.stubGlobal('document',new EventTarget())
  try {
    const canvas = {ownerDocument:document} as HTMLCanvasElement
    const view = new PlayerView(canvas,() => {},() => {},() => {})
    const motor = new PlayerMotor(new TerrainField())
    const {position,rotation} = view.camera
    rotation.set(.22,-1.4,0)
    const state = {shiver:1,seated:1}
    for (let i=0;i<120;i++) view.update(motor,1,1/60,state)
    expect(rotation.x).toBe(.22)
    expect(rotation.y).toBe(-1.4)
    expect(rotation.z).not.toBe(0)
    expect(position.x).not.toBe(motor.position.x)
    state.shiver = 0
    view.update(motor,1,1/60,state)
    expect(position.y-motor.position.y).toBeCloseTo(.85,3)
    expect(position.x).toBe(motor.position.x)
    expect(rotation.z).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})
