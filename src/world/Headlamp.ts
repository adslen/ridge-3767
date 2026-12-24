import { SpotLight, type Color } from 'three'
import { atmosphere, events, headlamp as cfg } from '../config'
import { mix, smooth } from './noise'

export function lampPower(battery: number) {
  return mix(cfg.lowPower,1,smooth(0,events.lowBattery,battery))
}

export class Headlamp extends SpotLight {
  battery = 100

  constructor() {
    super(cfg.color,cfg.intensity,cfg.range,cfg.angle,cfg.penumbra,cfg.decay)
    this.position.set(0,0,0)
    this.target.position.set(0,-Math.sin(cfg.tilt),-Math.cos(cfg.tilt))
    this.add(this.target)
    this.visible = false
  }

  update(visibility: number, sun: number, fog: Color) {
    const clear = smooth(atmosphere.veilFull,cfg.fullVisibility,visibility)
    const power = lampPower(this.battery)
    this.intensity = cfg.intensity*mix(cfg.whiteoutPower,1,clear)*power
    this.distance = Math.max(cfg.minRange,Math.min(cfg.range,visibility))
    if (this.visible) fog.lerp(this.color,cfg.fogTint*power*(1-sun)*(1-clear))
  }
}
