import { motion } from '../config'

export class FixedStep {
  private remaining = 0

  advance(seconds: number, tick: () => void) {
    this.remaining += Math.min(seconds,motion.frameCap)
    while (this.remaining + 1e-12 >= motion.dt) {
      tick()
      this.remaining -= motion.dt
    }
    return this.remaining/motion.dt
  }
}
