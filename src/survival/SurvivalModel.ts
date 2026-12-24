import { gear, needs as cfg, weather, world } from '../config'
import { clamp, mix, smooth } from '../world/noise'

export interface Conditions {
  wind?: number
  chill?: number
  rain?: number
  snow?: number
  nightChill?: number
  shell?: boolean
  down?: boolean
  shellCondition?: number
  downCondition?: number
}

export type Outcome = 'hypothermia' | 'dehydration'
const calm: Conditions = {}
const calmWind = weather.targets.clear.wind*(1+weather.gust)

export class SurvivalModel {
  stamina = 100
  hydration = 100
  temperature = cfg.normal
  wetness = 0
  private cause: Outcome | null = null
  private exhausted = false

  get outcome() { return this.cause }
  get stage(): 0 | 1 | 2 {
    return this.temperature<cfg.severe ? 2 : this.temperature<cfg.mild ? 1 : 0
  }
  get canSprint() { return !this.exhausted && this.stamina > 0 }
  get ceiling() { return cfg.dehydratedCeiling + (100-cfg.dehydratedCeiling)*smooth(0,cfg.recoveryWater,this.hydration) }
  get speedFactor() {
    const pace = mix(cfg.severePace,cfg.mildPace,smooth(cfg.severe,cfg.mild,this.temperature))
      + (1-cfg.mildPace)*smooth(cfg.mild,cfg.comfortable,this.temperature)
    return pace*(0.83+0.17*smooth(0,22,this.hydration))*(0.86+0.14*smooth(0,12,this.stamina))
  }

  reset() {
    this.stamina = this.hydration = 100
    this.temperature = cfg.normal
    this.wetness = 0
    this.cause = null
    this.exhausted = false
  }

  spend(amount: number) {
    this.stamina = Math.max(0,this.stamina-amount)
    if (!this.stamina) this.exhausted = true
  }

  restoreStamina(amount: number) {
    this.stamina = Math.min(this.ceiling,this.stamina+amount)
    if (this.stamina >= cfg.restart) this.exhausted = false
  }

  update(dt: number, altitude: number, speed: number, climbing: number, sprint: boolean,
         refuge: boolean, conditions: Conditions = calm) {
    // 进入庇护所时，回温和补水不能抹去已经达到的死亡阈值。
    this.checkOutcome()
    const exposure = smooth(2700,3400,altitude)
    const walking = clamp(speed/1.8)
    const effort = walking + clamp(climbing) + Number(sprint)
    const drain = (0.61+0.27*effort+0.21*exposure)*100/cfg.waterSeconds
    this.hydration = clamp(this.hydration+dt*(refuge ? cfg.refill : -drain),0,100)
    this.updateWetness(dt,walking,refuge,conditions)
    this.updateTemperature(dt,altitude,exposure,effort,refuge,conditions)

    const recovery = sprint ? -cfg.sprintDrain :
      (cfg.rest+(cfg.walkRecovery-cfg.rest)*walking)*this.speedFactor
    this.spend(dt*(climbing*cfg.uphillDrain-recovery))
    this.stamina = Math.min(this.stamina,this.ceiling)
    if (this.stamina >= cfg.restart) this.exhausted = false
    this.checkOutcome()
  }

  private checkOutcome() {
    this.cause ??= this.temperature<=cfg.lethal ? 'hypothermia' : this.hydration<=0 ? 'dehydration' : null
  }

  private updateWetness(dt: number, walking: number, refuge: boolean,
                        {rain=0,snow=0,shell,down,shellCondition=1}: Conditions) {
    const soak = 100*(rain/cfg.rainSeconds+snow/cfg.snowSeconds)*(shell ? 1-gear.shellRainBlock*shellCondition : 1)
    const sweat = down ? gear.sweat*walking : 0
    const dry = sweat ? 0 : (1-rain-snow)*100/cfg.drySeconds
    const rate = refuge ? -100/cfg.refugeDrySeconds : soak+sweat-dry
    this.wetness = clamp(this.wetness+dt*rate,0,100)
  }

  private updateTemperature(dt: number, altitude: number, exposure: number, effort: number,
                            refuge: boolean, conditions: Conditions) {
    const {wind=0,chill=0,nightChill=0,shell,down,shellCondition=1,downCondition=1} = conditions
    const ambient = cfg.ambient - cfg.lapse*(altitude-world.base) - cfg.wind*exposure
    const windLoss = Math.max(0,wind-calmWind)*cfg.windChill*(shell ? 1-gear.shellWindBlock*shellCondition : 1)
    const wet = this.wetness/100
    const insulation = down ? mix(gear.insulation,gear.wetInsulation,wet)*downCondition : 0
    const loss = (cfg.ambient-ambient+chill+windLoss+nightChill)*cfg.chill*(1+cfg.wetLoss*wet*wet)*(1-insulation)
    const target = refuge ? cfg.normal : cfg.normal-loss+effort*cfg.heatGain
    const cooling = target<this.temperature ? 1+cfg.wetCooling*wet : 1
    const time = refuge ? cfg.refugeTime : cfg.heatTime/cooling
    this.temperature = clamp(this.temperature+(target-this.temperature)*(1-Math.exp(-dt/time)),cfg.minimum,cfg.maximum)
  }
}
