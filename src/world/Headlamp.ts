import { SpotLight, type Color } from 'three'
import { atmosphere, headlamp as cfg } from '../config'
import { mix, smooth } from './noise'

export class Headlamp extends SpotLight {
  constructor() {
    super(cfg.color,cfg.intensity,cfg.range,cfg.angle,cfg.penumbra,cfg.decay)
    this.position.set(0,0,0)
    this.target.position.set(0,-Math.sin(cfg.tilt),-Math.cos(cfg.tilt))
    this.add(this.target)
    this.visible = false
  }

  update(visibility: number, sun: number, fog: Color) {
    const clear = smooth(atmosphere.veilFull,cfg.fullVisibility,visibility)
    this.intensity = cfg.intensity*mix(cfg.whiteoutPower,1,clear)
    this.distance = Math.max(cfg.minRange,Math.min(cfg.range,visibility))
    if (this.visible) fog.lerp(this.color,cfg.fogTint*(1-sun)*(1-clear))
  }
}
