import { Scene, Vector3, WebGLRenderer } from 'three'
import { Ambience } from './audio/Ambience'
import { motion, quality, ui, weather as weatherConfig } from './config'
import { debugGame, debugKey } from './dev'
import { EventDirector } from './events/EventDirector'
import { events } from './events/types'
import { Expedition } from './Expedition'
import { Resolution } from './Resolution'
import { FixedStep } from './player/FixedStep'
import { PlayerView } from './player/PlayerView'
import { EventCard } from './ui/EventCard'
import { Hud } from './ui/Hud'
import { Overlays } from './ui/Overlays'
import { Precipitation } from './weather/Precipitation'
import { CampTent } from './world/CampTent'
import { Environment } from './world/Environment'
import { Landmarks } from './world/Landmarks'
import { SurfaceTextures } from './world/materials/SurfaceTextures'
import { Scatter } from './world/Scatter'
import { TerrainField } from './world/TerrainField'
import { mineralTexture } from './world/terrainMaterial'
import { TerrainRenderer } from './world/TerrainRenderer'

const canvas = document.querySelector('canvas')!
const renderer = new WebGLRenderer({canvas,antialias:devicePixelRatio<quality.antialiasBelow,powerPreference:'high-performance'})
const resolution = new Resolution()
const scene = new Scene()
const surfaces = new SurfaceTextures()
const texturesReady = surfaces.load()
const mineral = mineralTexture()
const field = new TerrainField()
const terrain = new TerrainRenderer(scene,mineral,surfaces)
const environment = new Environment(scene,mineral)
environment.configure(renderer)
const tent = new CampTent(scene,environment.sun.shadow)
const precipitation = new Precipitation(scene)
const scatter = new Scatter(scene,field,mineral,environment.sun.shadow.getFrustum(),undefined,surfaces)
new Landmarks(scene,field,mineral,surfaces)
const seed = Date.now()>>>0
const game = new Expedition(field,seed,new EventDirector(events,seed))
const {motor,session,weather,light} = game
const ambience = new Ambience()
const hud = new Hud()
const overlays = new Overlays()
const card = new EventCard(choose,() => continueEvent(true))
const view = new PlayerView(canvas,locked,pause,lockFailed)
const camera = view.camera
let clock = new FixedStep()
let last = performance.now(), nextRefresh = 0
let progress = 0
let pending: 'locking' | 'play' | null = null
const record = import.meta.env.DEV ? debugGame(game,view,terrain,scene,renderer,resolution,resize,key,
  () => start(false),() => { reset(); start(false) },choose,() => continueEvent(false)) : undefined

function resize() {
  renderer.setDrawingBufferSize(innerWidth,innerHeight,Math.min(devicePixelRatio,quality.pixelRatio)*resolution.scale)
  camera.aspect = innerWidth/innerHeight
  camera.updateProjectionMatrix()
  hud.resize()
}

function reset() {
  game.reset(Date.now()>>>0)
  card.hide()
  view.reset(0)
  tent.hide()
  environment.headlamp.visible = false
  hud.reset()
  overlays.update(game)
  overlays.show(game)
  ambience.update(weather.state,game)
  pending = null
  progress = 0
  overlays.loading(progress,false)
}

function start(lock: boolean) {
  if (game.active || session.phase==='event' || pending) return
  if (session.phase==='ended') reset()
  if (!lock) return resume()
  pending = 'locking'
  overlays.loading(progress,true)
  void view.lock()
  ambience.start()
  ambience.update(weather.state,game)
}

function locked() {
  if (pending==='locking') resume()
  else document.exitPointerLock()
}

function resume() {
  if (session.phase==='menu' && progress<1) {
    pending = 'play'
    return
  }
  pending = null
  view.start()
  if (session.phase==='paused') session.resume()
  else session.start()
  clock = new FixedStep()
  last = performance.now()
  nextRefresh = last+ui.refreshMs
  overlays.resume()
  hud.resize()
  refreshUI()
}

function refreshUI() {
  ambience.update(weather.state,game)
  overlays.update(game)
  hud.update(game,camera.rotation.y,true,game.takeCue())
}

function openEvent() {
  pending = null
  if (document.pointerLockElement===canvas) document.exitPointerLock()
  refreshUI()
  card.show(game)
}

function choose(index: number) {
  if (game.eventResult) return
  game.choose(index)
  if (game.eventResult && card.open) {
    card.showResult(game.eventResult)
    refreshUI()
  }
}

function continueEvent(lock: boolean) {
  if (!game.eventResult) return
  game.continueEvent()
  card.hide()
  if (!game.camping && tent.visible) tent.hide()
  if (session.phase==='ended') return finish()
  game.pause()
  start(lock)
}

function finish() {
  overlays.update(game)
  stop()
}

function lockFailed() {
  if (pending==='locking') stop('无法锁定鼠标，请允许浏览器使用鼠标锁定后重试。')
}

function pause() {
  if (!game.active && !pending) return
  game.pause()
  stop()
}

function stop(message = '') {
  pending = null
  ambience.update(weather.state,game)
  if (document.pointerLockElement===canvas) document.exitPointerLock()
  overlays.show(game,message)
  if (session.phase==='menu') overlays.loading(progress,false)
}

function key(code: string) {
  if (code==='Escape') return pause()
  if (!game.active) return
  if (import.meta.env.DEV && debugKey(game,code)) return
  game.key(code)
  if (game.camping && !tent.visible) {
    const {x,y,z} = motor.position, n = motor.normal
    tent.place(x,y,z,camera.rotation.y,new Vector3(n.x,n.y,n.z))
    camera.rotation.x = 0
  } else if (!game.camping && tent.visible) tent.hide()
}

document.getElementById('start')!.onclick = () => start(true)
window.addEventListener('resize',resize)
window.addEventListener('keydown',e => {
  if (import.meta.env.DEV && (e.code==='F11' || e.code==='F7' ||
    (game.active && (e.code==='F8' || e.code==='F9' || e.code==='F10')))) e.preventDefault()
  if (session.phase==='event') return card.keydown(e)
  if (game.active && e.code==='Tab') e.preventDefault()
  if (!e.repeat) key(e.code)
})
window.addEventListener('keyup',e => game.input.setKey(e.code,false))
window.addEventListener('blur',pause)

async function prepare() {
  const {x,z} = motor.position
  terrain.update(x,z)
  while (!terrain.progress) {
    await new Promise(requestAnimationFrame)
    terrain.update(x,z)
  }
  view.update(motor,0,0)
  environment.apply(weather.state,light,camera,false,game.sky)
  // A nonempty draw uploads the points buffer during the 1px warmup.
  precipitation.update(weatherConfig.targets.rain,light,0,canvas.height,false,false)
  await texturesReady
  await environment.warmup(renderer,scene,camera,scatter.warmupMeshes(),tent)
  requestAnimationFrame(render)
}

function tick() { game.step(motion.dt,camera.rotation.y) }

function render(now: number) {
  const elapsed = Math.min(motion.frameCap,Math.max(0,(now-last)/1000))
  if (resolution.sample(now-last,game.active && !document.hidden)) resize()
  record?.(now-last)
  last = now
  const dt = game.active ? elapsed : 0
  const alpha = clock.advance(dt,tick)
  if (session.phase==='event' && !card.open) openEvent()
  if (dt && session.phase==='ended') finish()
  if (session.phase==='running' && tent.visible) tent.hide()
  if (session.phase!=='event') view.update(motor,alpha,dt,game)
  const {x,z} = motor.position
  terrain.update(x,z)
  const castersChanged = scatter.update(x,z,dt,weather.state.wind)
  environment.headlamp.visible = game.headlamp
  environment.headlamp.battery = game.equipment.battery
  environment.apply(weather.state,light,camera,castersChanged,game.sky)
  precipitation.update(weather.state,light,dt,canvas.height,game.headlamp,tent.visible)
  renderer.shadowMap.needsUpdate = environment.sun.shadow.needsUpdate
  if (game.active) {
    const refresh = now>=nextRefresh
    if (refresh) {
      nextRefresh = now+ui.refreshMs
      ambience.update(weather.state,game)
      overlays.update(game)
    }
    hud.update(game,camera.rotation.y,refresh,game.takeCue())
  } else if (session.phase==='menu') {
    progress = terrain.progress*(scatter.nearReady ? 1 : .94)
    if (progress===1 && pending==='play') resume()
    else overlays.loading(progress,pending==='locking')
  }
  renderer.render(scene,camera)
  requestAnimationFrame(render)
}

resize()
camera.rotation.y+=Math.min(.46,camera.aspect*.32)
camera.rotation.x=.105
void prepare()
