import { clock, gear, motion, needs, ui } from './config'
import { Session } from './Session'
import { Input, isMovement } from './player/Input'
import { PlayerMotor } from './player/PlayerMotor'
import { Equipment } from './survival/Equipment'
import { campIssue, campLabels, pitch, recover } from './survival/camp'
import { celestial, type Celestial } from './weather/celestial'
import { daylight } from './weather/daylight'
import { Weather } from './weather/Weather'
import { clamp } from './world/noise'
import { worldYToAltitude } from './world/route'
import type { TerrainField } from './world/TerrainField'

const campRate = clock.secondsPerHour/clock.campSecondsPerHour

export class Expedition {
  readonly session = new Session()
  readonly weather: Weather
  readonly equipment = new Equipment()
  readonly input = new Input()
  readonly motor: PlayerMotor
  readonly light = {sun:0,ambient:0,warmth:0,chill:0}
  readonly sky: Celestial = {sunX:0,sunY:0,sunZ:0,moonX:0,moonY:0,moonZ:0,moon:0,dawn:0,dusk:0,noon:0}
  private conditions = {wind:0,chill:0,rain:0,snow:0,nightChill:0,shell:false,down:false}
  private inRefuge = false
  private nextReminder = 0
  private cue = ''
  declare hourOffset?: number
  headlamp = false
  muted = false
  panel = false

  constructor(field: TerrainField, seed: number) {
    this.weather = new Weather(seed)
    this.motor = new PlayerMotor(field,undefined,this.conditions)
    this.updateLight()
    this.updateConditions()
  }

  get active() { return this.session.phase==='running' || this.camping }
  get camping() { return this.session.phase==='camping' }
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
    this.weather.update(this.camping ? dt*campRate : dt,minutes,altitude,this.hour)
    this.updateLight()
    if (this.camping) {
      if (recover(motor.survival,dt)) {
        session.breakCamp()
        this.cue = '水分不足，已收营'
      }
      return
    }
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

  private updateConditions() {
    const c = this.conditions, w = this.weather.state
    c.wind = w.wind
    c.chill = w.chill
    c.rain = w.rain
    c.snow = w.snow
    c.nightChill = this.light.chill
    c.shell = this.equipment.shell
    c.down = this.equipment.down
  }

  private toggleCamp() {
    if (this.camping) {
      this.session.breakCamp()
      this.cue = '已收营'
      return
    }
    const m = this.motor
    const issue = campIssue(m.terrain,m,m.survival)
    if (issue) {
      this.cue = campLabels[issue]
      return
    }
    pitch(m.survival)
    this.input.clear()
    Object.assign(m.previous,m.position)
    m.velocity.x = m.velocity.y = m.velocity.z = m.speed = m.landing = 0
    m.sprinting = false
    this.session.startCamp()
    this.cue = '已扎营'
  }
}
