import { resolution as cfg } from './config'
import { clamp } from './world/noise'

export class Resolution {
  scale = 1
  private fixed = false
  private average = 0
  private elapsed = 0

  set(scale: number | null) {
    this.fixed = scale !== null
    this.scale = scale ?? Math.max(this.scale,cfg.min)
    this.elapsed = this.average = 0
  }

  sample(ms: number, active: boolean) {
    if (this.fixed || !active || ms <= 0 || ms >= cfg.stallMs) return false
    this.average = this.average ? this.average + cfg.smoothing*(ms-this.average) : ms
    this.elapsed += ms
    if (this.elapsed < cfg.cooldownMs) return false
    const step = this.average > cfg.slowMs ? -1 : this.average < cfg.fastMs ? 1 : 0
    if (!step) return false
    const next = clamp(Math.round((this.scale+step*cfg.step)*100)/100,cfg.min,1)
    if (next === this.scale) return false
    this.scale = next
    this.elapsed = this.average = 0
    return true
  }
}
