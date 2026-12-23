import { daylight as cfg } from '../config'
import { mix, smooth } from '../world/noise'

export interface Daylight {
  sun: number
  ambient: number
  warmth: number
  chill: number
}

export function daylight(hour: number, out: Daylight) {
  const sun = smooth(cfg.dawnStart,cfg.dawnEnd,hour)*smooth(cfg.duskEnd,cfg.duskStart,hour)
  out.sun = sun
  out.ambient = mix(cfg.moonlight,1,sun)
  out.warmth = 4*sun*(1-sun)
  out.chill = cfg.nightChill*(1-sun)
  return out
}
