import { clock, events as cfg, gear, motion, needs, ui, weather as weatherCfg } from './config'
import { Session } from './Session'
import type { EventDirector } from './events/EventDirector'
import { Journal } from './events/Journal'
import { applyEffects, available } from './events/effects'
import type { EventResult, WildEvent } from './events/types'
import { Input, isMovement } from './player/Input'
import { PlayerMotor } from './player/PlayerMotor'
import { Equipment } from './survival/Equipment'
import { campIssue, campLabels, pitch, recover } from './survival/camp'
import { celestial, type Celestial } from './weather/celestial'
import { daylight } from './weather/daylight'
import { Weather } from './weather/Weather'
import { clamp } from './world/noise'
import { worldYToAltitude } from './world/route'
import { summit } from './world/sites'
import type { TerrainField } from './world/TerrainField'

export class Expedition {
  readonly session = new Session()
  readonly journal = new Journal()
  readonly weather: Weather
  readonly equipment = new Equipment()
  readonly input = new Input()
  readonly motor: PlayerMotor
  readonly light = {sun:0,ambient:0,warmth:0,chill:0}
  readonly sky: Celestial = {sunX:0,sunY:0,sunZ:0,moonX:0,moonY:0,moonZ:0,moon:0,dawn:0,dusk:0,noon:0}
  private conditions = {wind:0,chill:0,rain:0,snow:0,nightChill:0,shell:false,down:false,shellCondition:1,downCondition:1}
  private current: WildEvent | null = null
  private result: EventResult | null = null
  private statuses = {injury:0,navigation:0}
  private summitTime = 0
  private inRefuge = false
  private nextReminder = 0
  private cue = ''
  declare hourOffset?: number
  headlamp = false
  muted = false
  panel = false

  constructor(field: TerrainField, seed: number, private readonly director?: EventDirector) {
    this.weather = new Weather(seed)
    this.motor = new PlayerMotor(field,undefined,this.conditions)
    this.updateLight()
    this.updateConditions()
  }

  get active() { return this.session.phase==='running' || this.camping }
  get camping() { return this.session.phase==='camping' }
  get event() { return this.current }
  get eventResult() { return this.result }
  get injury() { return this.statuses.injury }
  get navigation() { return this.statuses.navigation }
  get hour() {
    const hour = this.session.hour
    return import.meta.env.DEV ? (hour+(this.hourOffset ?? 0)+24)%24 : hour
  }
  get seated() { return Number(this.camping) }
  get shiver() {
    return clamp((needs.mild-this.motor.survival.temperature)/(needs.mild-motion.fullShiver))
  }

  reset(seed: number) {
    this.session.reset()
    this.motor.reset()
    this.weather.reset(seed)
    this.equipment.reset()
    this.director?.reset(seed)
    this.journal.reset()
    this.current = this.result = null
    this.statuses.injury = this.statuses.navigation = this.summitTime = 0
    this.input.clear()
    this.inRefuge = this.headlamp = this.panel = false
    this.nextReminder = 0
    if (import.meta.env.DEV) this.hourOffset = 0
    this.cue = ''
    this.updateLight()
    this.updateConditions()
  }

  updateLight() {
    const hour = this.hour
    daylight(hour,this.light)
    celestial(hour,this.sky)
  }

  pause() {
    this.session.pause()
    this.input.clear()
  }

  step(dt: number, yaw = 0) {
    if (!this.active) return
    const {motor,session} = this
    const altitude = worldYToAltitude(motor.position.y)
    const minutes = session.advance(dt,altitude)
    const battery = this.equipment.battery
    this.advanceTime(minutes,altitude)
    if (this.camping) {
      if (recover(motor.survival,dt)) {
        session.breakCamp()
        this.cue = '水分不足，已收营'
      }
    } else {
      this.walk(dt,yaw)
    }
    this.checkBattery(battery)
    if (this.director && this.active) {
      const event = this.director.update(dt,this.canEncounter() ? this : null)
      if (event) this.openEvent(event)
    }
  }

  triggerEvent(id?: string) {
    if (!this.active || !this.director) return false
    const event = id===undefined ? this.director.draw(this) : this.director.byId(id)
    if (!event) return false
    this.openEvent(event)
    return true
  }

  choose(index: number) {
    if (this.session.phase!=='event' || !this.current || this.result) return
    const {id,title,options} = this.current, option = options[index]
    if (!option || available(option,this.equipment)) return
    const battery = this.equipment.battery
    const deltas = applyEffects(option.effects,{
      survival:this.motor.survival, equipment:this.equipment, weather:this.weather, statuses:this.statuses,
      skip: minutes => {
        this.session.skip(minutes)
        this.advanceTime(minutes,worldYToAltitude(this.motor.position.y))
      },
    })
    this.motor.injured = this.injury>0
    this.checkBattery(battery)
    this.result = {option,deltas}
    this.journal.entries.push({id,title,option:option.label})
  }

  continueEvent() {
    if (!this.result) return
    const {option} = this.result
    this.current = this.result = null
    if (option.ending) this.session.end(option.ending)
    else {
      this.session.closeEvent()
      if (option.effects.breakCamp || this.equipment.tentCondition<cfg.minTent) this.session.breakCamp()
    }
  }

  key(code: string) {
    if (!this.active) return
    const e = this.equipment, s = this.motor.survival
    switch (code) {
      case 'Digit1':
        e.toggleShell()
        this.cue = e.shell ? '已穿上冲锋衣' : '已脱下冲锋衣'
        break
      case 'Digit2':
        e.toggleDown()
        this.cue = e.down ? '已穿上羽绒服' : '已脱下羽绒服'
        break
      case 'Digit3':
        this.cue = e.drink(s) ? '保温水壶 剩余 '+e.flask : e.flask ? '水分已满' : '水壶已空'
        break
      case 'Digit4':
        this.cue = e.eat(s) ? '能量胶 剩余 '+e.gel : e.gel ? '体力已满' : '能量胶已用完'
        break
      case 'KeyC':
        this.toggleCamp()
        break
      case 'KeyF':
        if (!e.battery) {
          this.headlamp = false
          this.cue = '头灯电量耗尽'
          break
        }
        this.headlamp = !this.headlamp
        this.cue = this.headlamp ? '已开启头灯' : '已关闭头灯'
        break
      case 'KeyM':
        this.muted = !this.muted
        this.cue = this.muted ? '已静音' : '已恢复声音'
        break
      case 'Tab':
        this.panel = !this.panel
        break
      default:
        if (!isMovement(code)) return
        if (!this.camping) this.input.setKey(code,true)
        else if (this.session.playedSeconds>=this.nextReminder) {
          this.cue = '按 C 收营'
          this.nextReminder = this.session.playedSeconds+ui.reminderSeconds
        }
    }
  }

  takeCue() {
    const cue = this.cue
    this.cue = ''
    return cue
  }

  private advanceTime(minutes: number, altitude: number) {
    this.statuses.injury = this.injury-minutes>cfg.epsilon ? this.injury-minutes : 0
    this.statuses.navigation = this.navigation-minutes>cfg.epsilon ? this.navigation-minutes : 0
    this.motor.injured = this.injury>0
    // 跳时可能跨过整段极端天气，按最短天气持续时间分段记入日志。
    let left = minutes
    while (left>0) {
      const step = Math.min(left,weatherCfg.minMinutes)
      left -= step
      this.weather.update(step*clock.secondsPerHour/60,step,altitude,(this.hour+24-left/60)%24)
      this.journal.observe(this.weather)
      if (this.headlamp) {
        const cold = this.motor.survival.stage>0 || this.weather.kind==='blizzard'
        this.equipment.drainBattery(step,cold)
      }
    }
    this.updateLight()
  }

  private checkBattery(before: number) {
    const {battery} = this.equipment
    if (!battery && (before>0 || this.headlamp)) {
      this.headlamp = false
      this.cue = '头灯电量耗尽'
    } else if (before>cfg.lowBattery+cfg.epsilon && battery<=cfg.lowBattery+cfg.epsilon) this.cue = '头灯电量不足'
  }

  private walk(dt: number, yaw: number) {
    const {motor,session} = this
    this.updateConditions()
    motor.tick(this.input,yaw)
    if (motor.survival.outcome) {
      session.end(motor.survival.outcome)
      this.input.clear()
      return
    }
    const refuge = motor.refuge
    if (refuge && !this.inRefuge && this.equipment.flask<gear.flask) {
      this.equipment.refillFlask()
      this.cue = '保温水壶已补满'
    }
    this.inRefuge = refuge
    const {x,z} = motor.position
    const dwelling = motor.grounded && motor.speed<cfg.summitSpeed &&
      Math.hypot(x-summit.x,z-summit.z)<=cfg.summitRadius
    this.summitTime = dwelling ? this.summitTime+dt : 0
    if (this.summitTime>=cfg.summitSeconds-cfg.epsilon) {
      session.end('summit')
      this.input.clear()
    }
  }

  private canEncounter() {
    const {grounded,slipping,survival} = this.motor
    return grounded && !slipping && !this.summitTime &&
      survival.temperature>cfg.minTemperature && survival.hydration>cfg.minHydration
  }

  private openEvent(event: WildEvent) {
    this.stop()
    this.current = event
    this.session.openEvent()
  }

  private updateConditions() {
    const c = this.conditions, w = this.weather.state
    c.wind = w.wind
    c.chill = w.chill
    c.rain = w.rain
    c.snow = w.snow
    c.nightChill = this.light.chill
    c.shell = this.equipment.shell
    c.down = this.equipment.down
    c.shellCondition = this.equipment.shellCondition/100
    c.downCondition = this.equipment.downCondition/100
  }

  private toggleCamp() {
    if (this.camping) {
      this.session.breakCamp()
      this.cue = '已收营'
      return
    }
    const m = this.motor
    const issue = campIssue(m.terrain,m,m.survival,this.equipment.tentCondition)
    if (issue) {
      this.cue = campLabels[issue]
      return
    }
    pitch(m.survival)
    this.stop()
    this.session.startCamp()
    this.cue = '已扎营'
  }

  private stop() {
    const m = this.motor
    this.summitTime = 0
    this.input.clear()
    Object.assign(m.previous,m.position)
    m.velocity.x = m.velocity.y = m.velocity.z = m.speed = m.landing = 0
    m.sprinting = false
  }
}
