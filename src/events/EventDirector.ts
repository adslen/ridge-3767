import { events as cfg } from '../config'
import type { PlayerMotor } from '../player/PlayerMotor'
import type { Weather } from '../weather/Weather'
import { random } from '../world/noise'
import { worldYToAltitude } from '../world/route'
import type { Condition, Surface, WildEvent } from './types'

export interface EventContext {
  motor: Pick<PlayerMotor,'position' | 'surface' | 'survival'>
  weather: Pick<Weather,'kind' | 'progress'>
  light: {sun: number}
  camping: boolean
}

export class EventDirector {
  private seen = new Set<string>()
  private remaining = cfg.graceSeconds
  private rand: () => number

  constructor(private readonly events: readonly WildEvent[], seed: number) {
    this.rand = random(seed+cfg.seedOffset)
  }

  reset(seed: number) {
    this.rand = random(seed+cfg.seedOffset)
    this.remaining = cfg.graceSeconds
    this.seen.clear()
  }

  update(realSeconds: number, context: EventContext | null) {
    this.remaining -= realSeconds
    while (this.remaining<=cfg.epsilon) {
      this.remaining += cfg.checkSeconds
      if (!context || this.rand()>=cfg.chance) continue
      const event = this.pick(context)
      if (event) return this.present(event)
    }
    return null
  }

  draw(context: EventContext) {
    if (this.seen.size===this.events.length) this.seen.clear()
    return this.present(this.pick(context) ?? this.pick())
  }

  byId(id: string) {
    return this.present(this.events.find(event => event.id===id) ?? null)
  }

  private present(event: WildEvent | null) {
    if (event) {
      this.seen.add(event.id)
      this.remaining = cfg.cooldownSeconds
    }
    return event
  }

  private pick(context?: EventContext) {
    const pool = this.events.filter(event => !this.seen.has(event.id) &&
      (!context || event.when.some(condition => matches(condition,context))))
    if (!pool.length) return null
    let draw = this.rand()*pool.reduce((sum,event) => sum+event.weight,0)
    for (const event of pool) {
      draw -= event.weight
      if (draw<0) return event
    }
    return null
  }
}

export function matches(c: Condition, {camping,motor,weather,light}: EventContext) {
  if (c.camping!=='any' && camping!==(c.camping===true)) return false
  if (c.altitude) {
    const altitude = worldYToAltitude(motor.position.y)
    if (altitude<c.altitude[0] || altitude>c.altitude[1]) return false
  }
  if (c.surface && !c.surface.includes(dominant(motor.surface))) return false
  if (c.weather && (weather.progress<cfg.weatherReady || !c.weather.includes(weather.kind))) return false
  if (c.light && c.light!==(light.sun>=cfg.daySun ? 'day' : 'night')) return false
  const s = motor.survival
  return (c.temperatureBelow===undefined || s.temperature<c.temperatureBelow) &&
    (c.staminaBelow===undefined || s.stamina<c.staminaBelow) &&
    (c.wetnessAbove===undefined || s.wetness>c.wetnessAbove)
}

function dominant({meadow,scree,stone}: Record<Surface,number>): Surface {
  if (meadow>=scree && meadow>=stone) return 'meadow'
  return scree>=stone ? 'scree' : 'stone'
}
