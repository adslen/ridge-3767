import { gear } from '../config'
import type { SurvivalModel } from './SurvivalModel'

export class Equipment {
  shell = false
  down = false
  flask = gear.flask
  gel = gear.gel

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

  reset() {
    this.shell = this.down = false
    this.refillFlask()
    this.gel = gear.gel
  }
}
