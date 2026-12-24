import { events, gear } from '../config'
import type { SurvivalModel } from './SurvivalModel'

export class Equipment {
  shell = false
  down = false
  flask = gear.flask
  gel = gear.gel
  shellCondition = 100
  downCondition = 100
  tentCondition = 100
  battery = 100

  toggleShell() { this.shell = !this.shell }
  toggleDown() { this.down = !this.down }

  drink(survival: SurvivalModel) {
    if (!this.flask || survival.hydration>=100) return false
    this.flask--
    survival.hydration = Math.min(100,survival.hydration+gear.water)
    return true
  }

  eat(survival: SurvivalModel) {
    if (!this.gel || survival.stamina>=survival.ceiling) return false
    this.gel--
    survival.restoreStamina(gear.stamina)
    return true
  }

  refillFlask() { this.flask = gear.flask }

  drainBattery(minutes: number, cold: boolean) {
    const drain = minutes*100/(60*events.batteryHours)*(cold ? events.coldMultiplier : 1)
    this.battery -= drain
    if (this.battery<events.epsilon) this.battery = 0
  }

  reset() {
    this.shell = this.down = false
    this.shellCondition = this.downCondition = this.tentCondition = this.battery = 100
    this.refillFlask()
    this.gel = gear.gel
  }
}
