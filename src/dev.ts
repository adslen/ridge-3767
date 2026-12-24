import type { Scene, WebGLRenderer } from 'three'
import type { Expedition } from './Expedition'
import type { Resolution } from './Resolution'
import { ambienceLevels } from './audio/Ambience'
import { debug, needs } from './config'
import type { PlayerView } from './player/PlayerView'
import { kinds, type WeatherKind } from './weather/Weather'
import type { TerrainRenderer } from './world/TerrainRenderer'
import { landmarks } from './world/route'
import { clamp } from './world/noise'

const gearFields = ['flask','gel','battery','shellCondition','downCondition','tentCondition'] as const

export function debugKey(game: Expedition, code: string) {
  if (code==='F11' || code==='F7') game.triggerEvent()
  else if (code==='F8') game.weather.next(debug.weatherSeconds)
  else if (code==='F9') game.motor.survival.temperature--
  else if (code==='F10') setTime(game,game.hour+debug.skipHours)
  else return false
  return true
}

function setTime(game: Expedition,hour: number) {
  game.hourOffset = (hour%24+24)%24-game.session.hour
  game.updateLight()
}

export function debugGame(run: Expedition,view: PlayerView,terrain: TerrainRenderer,
                          scene: Scene,renderer: WebGLRenderer,resolution: Resolution,resize: () => void,
                          key: (code: string) => void,start: () => void,restart: () => void,
                          choose: (index: number) => void,continueEvent: () => void) {
  const {motor,session,weather} = run
  const times = new Float32Array(180)
  let frame = 0
  const game = {
    scene, renderer, start, restart, key, choose, continueEvent,
    triggerEvent(id?: string) { return run.triggerEvent(id) },
    setGear(values: Partial<Record<typeof gearFields[number],number>>) {
      for (const key of gearFields) {
        const value = values[key]
        if (value===undefined) continue
        if (!Number.isFinite(value)) throw new RangeError('Invalid '+key)
        run.equipment[key] = value
      }
    },
    camp() { key('KeyC') },
    setWeather(kind: WeatherKind,seconds = 0) {
      if (!kinds.includes(kind) || !Number.isFinite(seconds) || seconds<0) throw new RangeError('Invalid weather or duration')
      weather.set(kind,seconds)
    },
    setTime(hour: number) {
      if (!Number.isFinite(hour)) throw new RangeError('Invalid hour')
      setTime(run,hour)
    },
    setTemperature(c: number) { motor.survival.temperature = clamp(c,needs.minimum,needs.maximum) },
    setWetness(n: number) { motor.survival.wetness = clamp(n,0,100) },
    setHydration(n: number) { motor.survival.hydration = clamp(n,0,100) },
    get resolutionScale() { return resolution.scale },
    setResolutionScale(n: number | null) {
      if (n !== null && (!Number.isFinite(n) || n<=0 || n>1)) throw new RangeError('Expected a scale in (0, 1] or null')
      resolution.set(n)
      resize()
    },
    teleport(x: number,z?: number) {
      if (z===undefined) {
        const site=landmarks[x]
        x=site.x
        z=site.z
      }
      if (run.camping) key('KeyC')
      motor.teleport(x,z)
      view.reset(x)
      terrain.update(x,z)
    },
    setKey(code: string,down: boolean) {
      if (down) key(code)
      else run.input.setKey(code,false)
    },
    setYaw(rad: number) {
      view.start()
      view.camera.rotation.y=rad
    },
    setPitch(rad: number) {
      view.start()
      view.camera.rotation.x=clamp(rad,-Math.PI/2,Math.PI/2)
    },
    getState() {
      const sample = times.slice(0,Math.min(frame,times.length)).sort()
      const { position,velocity,speed,grounded,slipping,surface,slope,survival } = motor
      const {stamina,temperature,hydration,canSprint,wetness,stage} = survival
      const {calls,triangles} = renderer.info.render
      return {
        position:{...position}, velocity:{...velocity}, speed,grounded,slipping,
        surface:{...surface},slope,survival:{stamina,temperature,hydration,canSprint,wetness,stage},
        phase:session.phase,outcome:session.outcome,weather:weather.kind,progress:weather.progress,
        event:run.event?.id ?? null,eventResult:run.eventResult?.deltas ?? null,
        injury:run.injury,navigation:run.navigation,
        journal:{entries:run.journal.entries.slice(),extremes:run.journal.extremes},
        visibility:weather.state.visibility,wind:weather.state.wind,hour:run.hour,wetness,stage,
        sunElevation:Math.asin(run.sky.sunY)*180/Math.PI,
        survivedMinutes:session.survivedMinutes,playedSeconds:session.playedSeconds,maxAltitude:session.maxAltitude,
        gear:{...run.equipment},camping:run.camping,headlamp:run.headlamp,muted:run.muted,panel:run.panel,
        audio:ambienceLevels(weather.state,run),
        resolutionScale:resolution.scale,fps:1000*sample.length/sample.reduce((a,b)=>a+b,0),
        frameTimeP95:sample[Math.floor(sample.length*.95)],drawCalls:calls,triangles,pendingChunks:terrain.pending,
      }
    },
  }
  Object.assign(window,{__game:game})
  return (ms: number) => { times[frame++%times.length]=ms }
}
