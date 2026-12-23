import { DataTexture, Light, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { clock, daylight as times, quality, weather } from '../src/config'
import { debugKey } from '../src/dev'
import { Expedition } from '../src/Expedition'
import { celestial, type Celestial } from '../src/weather/celestial'
import { daylight } from '../src/weather/daylight'
import { Precipitation } from '../src/weather/Precipitation'
import { Environment } from '../src/world/Environment'
import { TerrainField } from '../src/world/TerrainField'

const {clear,fog,blizzard} = weather.targets
const noon = (times.dawnStart+times.duskEnd)/2
const skyAt = (hour: number) => celestial(hour,{} as Celestial)
const lightAt = (hour: number) => daylight(hour,{sun:0,ambient:0,warmth:0,chill:0})

function setup() {
  const scene = new Scene(), camera = new PerspectiveCamera()
  const env = new Environment(scene,new DataTexture())
  const dome = scene.children.find(o => o instanceof Mesh)!
  function apply(hour: number,state = clear,sky = skyAt(hour)) {
    env.apply(state,lightAt(hour),camera,false,sky)
  }
  return {env,scene,camera,apply,uniforms:dome.material.uniforms}
}

test('sun crosses the southern sky from east to west and the moon takes the night arc', () => {
  const rise = skyAt(times.dawnStart), high = skyAt(noon), set = skyAt(times.duskEnd)
  expect(rise.sunX).toBeCloseTo(1)
  expect(rise.sunY).toBeCloseTo(0)
  expect(high.sunX).toBeCloseTo(0)
  expect(high.sunZ).toBeGreaterThan(0)
  expect(Math.asin(high.sunY)*180/Math.PI).toBeCloseTo(52)
  expect(set.sunX).toBeCloseTo(-1)
  expect(set.sunY).toBeCloseTo(0)
  expect(high.moon).toBe(0)
  const night = skyAt(0)
  expect(night.sunY).toBeLessThan(0)
  expect(night.moonY).toBeGreaterThan(.7)
  expect(night.moonZ).toBeGreaterThan(0)
  expect(night.moon).toBeGreaterThan(.9)
})

test('unit directions and all four weights stay continuous minute by minute through midnight', () => {
  const sky = skyAt(0), keys = Object.keys(sky) as (keyof Celestial)[]
  const high = skyAt(noon)
  let jump = 0, error = 0
  for (let i=1;i<=1440;i++) {
    const prev = {...sky}
    celestial(i%1440/60,sky)
    for (const k of keys) jump = Math.max(jump,Math.abs(sky[k]-prev[k]))
    error = Math.max(error,Math.abs(Math.hypot(sky.sunX,sky.sunY,sky.sunZ)-1),
      Math.abs(Math.hypot(sky.moonX,sky.moonY,sky.moonZ)-1),sky.sunY-high.sunY)
    for (const w of [sky.dawn,sky.dusk,sky.noon,sky.moon]) error = Math.max(error,-w,w-1)
  }
  expect(error).toBeLessThan(1e-12)
  expect(jump).toBeLessThan(.05)
  expect(celestial(24,sky)).toBe(sky)
  expect(sky).toEqual(skyAt(0))
})

test('blue and golden hours linger into daylight with a cooler dawn and a whiter noon', () => {
  const {apply,env} = setup()
  const {color} = env.sun
  apply(19.125)
  const dusk = color.b/color.r
  apply(6.125)
  expect(color.b/color.r).toBeGreaterThan(dusk)
  apply(noon)
  expect(color.b/color.r).toBeGreaterThan(.9)
  expect(Math.abs(1-color.b/color.r)).toBeLessThan(Math.abs(1-dusk))
  expect(skyAt(8).dawn).toBeGreaterThan(0)
  expect(skyAt(17).dusk).toBeGreaterThan(0)
  expect(skyAt(noon)).toMatchObject({dawn:0,dusk:0,noon:1})
})

test('moon tilts the same fill light and barely lights the ground, cloud hides both discs', () => {
  const {apply,env,scene,uniforms} = setup()
  const lights = () => scene.children.filter(o => o instanceof Light)
  const initial = lights(), fill = env.hemisphere
  apply(noon)
  const day = fill.intensity
  expect(fill.position.toArray()).toEqual([0,1,0])
  apply(0)
  const night = fill.intensity
  expect(night).toBeGreaterThan(0)
  expect(night).toBeLessThan(day*.05)
  expect(fill.position.z).toBeGreaterThan(0)
  expect(env.sun.intensity).toBe(0)
  expect(env.sun.shadow.needsUpdate).toBe(false)
  expect(uniforms.moonGlow.value).toBeGreaterThan(0)
  for (const state of [fog,blizzard]) {
    apply(0,state)
    expect(fill.intensity).toBeLessThan(night*.1)
    expect(env.fog.color.b).toBeLessThan(.001)
    expect(uniforms.moonGlow.value).toBe(0)
    apply(noon,state)
    expect(uniforms.glow.value).toBe(0)
    expect(lights()).toEqual(initial)
  }
  apply(0,clear,{...skyAt(0),moon:0})
  expect(fill.intensity).toBeLessThan(night*.1)
  expect(env.fog.color.b).toBeLessThan(.001)
  expect(env.sun.castShadow).toBe(true)
})

test('dropping the optional sky restores the fixed sun and upright fill after moonlight', () => {
  const {apply,env,camera,uniforms} = setup()
  env.apply(clear,lightAt(noon),camera)
  const direction = env.sun.position.clone()
  apply(0)
  env.apply(clear,lightAt(noon),camera)
  expect(env.sun.position).toEqual(direction)
  expect(env.hemisphere.position.toArray()).toEqual([0,1,0])
  expect(uniforms.moonGlow.value).toBe(0)
  expect(env.sun.shadow.needsUpdate).toBe(true)
})

test('snow stays dark outside the headlamp beam at night', () => {
  const storm = new Precipitation(new Scene())
  storm.update(blizzard,lightAt(0),0,720,true,false)
  const u = storm.points.material.uniforms
  expect(u.brightness.value).toBeLessThan(.001)
  expect(u.lamp.value).toBeGreaterThan(0)
})

test('shadow and shading hold their direction until a quarter degree accumulates or time jumps', () => {
  const {apply,env,uniforms} = setup()
  const {shadow,position} = env.sun
  apply(12)
  const start = position.clone()
  shadow.needsUpdate = false
  apply(12.01)
  expect(shadow.needsUpdate).toBe(false)
  expect(position).toEqual(start)
  expect(uniforms.sun.value.x).toBeCloseTo(skyAt(12.01).sunX,10)
  apply(12.02)
  expect(shadow.needsUpdate).toBe(true)
  expect(position).not.toEqual(start)
  shadow.needsUpdate = false
  apply(16)
  expect(shadow.needsUpdate).toBe(true)
  expect(position.x).toBeLessThan(0)
})

test('low light keeps azimuth and covers depth on steep slopes while the disc follows true elevation', () => {
  const {apply,env,scene,camera,uniforms} = setup()
  camera.position.set(2300,480,50)
  apply(6)
  const {shadow,position,target} = env.sun
  const dir = position.clone().sub(target.position).normalize()
  expect(Math.asin(dir.y)*180/Math.PI).toBeCloseTo(9)
  expect(dir.x/dir.z).toBeCloseTo(skyAt(6).sunX/skyAt(6).sunZ)
  expect(uniforms.sun.value.y).toBeCloseTo(skyAt(6).sunY)
  scene.updateMatrixWorld()
  shadow.updateMatrices(env.sun)
  for (const x of [-quality.shadowWidth/2,quality.shadowWidth/2]) {
    for (const y of [-x,x]) {
      const p = new Vector3(x,y,0).add(camera.position).project(shadow.camera)
      expect(Math.abs(p.z)).toBeLessThan(1)
    }
  }
  apply(0)
  expect(uniforms.sun.value.y).toBeLessThan(0)
})

test('F10 wraps only the displayed clock and refreshes both light and sky before stepping', () => {
  const game = new Expedition(new TerrainField(),3767)
  game.session.start()
  game.hourOffset = 23-clock.startHour
  game.weather.set('rain',60)
  game.step(1)
  const {session,weather,motor} = game
  const survival = {...motor.survival}, {playedSeconds,survivedMinutes} = session
  const {progress} = weather
  expect(debugKey(game,'F10')).toBe(true)
  expect(game.hour).toBeCloseTo(1)
  expect(game.sky).toEqual(skyAt(game.hour))
  for (let i=0;i<3;i++) debugKey(game,'F10')
  expect(game.light.sun).toBe(1)
  expect(game.sky).toEqual(skyAt(game.hour))
  expect(weather.progress).toBe(progress)
  expect(motor.survival).toMatchObject(survival)
  expect(session).toMatchObject({playedSeconds,survivedMinutes})
  game.session.startCamp()
  game.step(clock.campSecondsPerHour)
  expect(game.sky).toEqual(skyAt(game.hour))
  game.reset(3767)
  expect(game.sky).toEqual(skyAt(clock.startHour))
})
