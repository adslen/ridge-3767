import { celestial as cfg, daylight } from '../config'
import { smooth } from '../world/noise'

export interface Celestial {
  sunX: number
  sunY: number
  sunZ: number
  moonX: number
  moonY: number
  moonZ: number
  moon: number
  dawn: number
  dusk: number
  noon: number
}

const {dawnStart,dawnEnd,duskStart,duskEnd} = daylight
const day = duskEnd-dawnStart, midday = dawnStart+day/2
const sun = cfg.sunElevation*Math.PI/180, moon = cfg.moonElevation*Math.PI/180
const sunY = Math.sin(sun), sunZ = Math.cos(sun), moonY = Math.sin(moon), moonZ = Math.cos(moon)

export function celestial(hour: number, out: Celestial) {
  const elapsed = (hour-dawnStart+24)%24
  const angle = Math.PI*(elapsed<day ? elapsed/day : 1+(elapsed-day)/(24-day))
  const arc = Math.sin(angle)
  out.sunX = Math.cos(angle)
  out.sunY = arc*sunY
  out.sunZ = arc*sunZ
  out.moonX = -out.sunX
  out.moonY = -arc*moonY
  out.moonZ = -arc*moonZ
  out.moon = smooth(0,1,-arc)
  out.dawn = twilight(hour,dawnStart,dawnEnd)
  out.dusk = twilight(hour,duskEnd,duskStart)
  out.noon = smooth(cfg.noonRadius,0,Math.abs(hour-midday))
  return out
}

function twilight(hour: number, horizon: number, daylight: number) {
  const peak = (horizon+daylight)/2
  const end = daylight+Math.sign(daylight-horizon)*cfg.twilightTail
  const tail = smooth(end,peak,hour)
  return smooth(horizon,peak,hour)*tail*tail
}
