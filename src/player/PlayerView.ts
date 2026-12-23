import { PerspectiveCamera } from 'three'
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js'
import { atmosphere, motion as cfg } from '../config'
import { clamp, mix } from '../world/noise'
import { routeYaw } from '../world/route'
import type { PlayerMotor } from './PlayerMotor'

export interface ViewState {
  shiver: number
  seated: number
}

export class PlayerView {
  readonly camera = new PerspectiveCamera(cfg.fov,1,.065,atmosphere.maxFar)
  private controls: PointerLockControls
  private bob = 0
  private slip = 0
  private seated = 0
  private tremor = 0
  private foot = 0
  private fresh = true
  private overview = false

  constructor(private canvas: HTMLCanvasElement,resume: () => void,pause: () => void,private failed: () => void) {
    this.camera.rotation.order='YXZ'
    this.controls=new PointerLockControls(this.camera,canvas)
    this.controls.pointerSpeed=.78
    this.controls.addEventListener('lock',resume)
    this.controls.addEventListener('unlock',pause)
    document.addEventListener('pointerlockerror',failed)
    this.reset(0)
    this.overview=true
  }

  start() {
    if (this.overview) this.reset(0)
  }

  async lock() {
    try {
      await this.canvas.requestPointerLock()
    } catch {
      this.failed()
    }
  }

  reset(x: number) {
    this.overview=false
    this.camera.rotation.set(.065,routeYaw(x),0)
    this.bob = this.slip = this.seated = this.tremor = 0
    this.camera.fov = cfg.fov
    this.camera.updateProjectionMatrix()
    this.fresh=true
  }

  update(m: PlayerMotor,alpha: number,dt: number,state?: ViewState) {
    const c = this.camera, prev = m.previous, p = m.position
    const target = mix(prev.y,p.y,alpha)
    const eased = 1-Math.exp(-dt*9)
    this.foot = this.fresh || !m.grounded ? target : mix(this.foot,target,1-Math.exp(-dt*20))
    this.fresh=false
    this.bob = mix(this.bob,m.grounded ? clamp(m.speed/cfg.walk,0,1.35) : 0,eased)
    this.slip = mix(this.slip,m.slipping ? 1 : 0,eased)
    const phase = m.distance*Math.PI*2/cfg.stride
    this.seated = mix(this.seated,state?.seated ?? 0,1-Math.exp(-dt*cfg.seatRate))
    const eye = mix(cfg.eye,cfg.seatedEye,this.seated)
    const height = this.foot+eye+this.bob*cfg.bob*Math.sin(phase*2)-m.landing-this.slip*cfg.slipDip
    c.position.set(mix(prev.x,p.x,alpha),height,mix(prev.z,p.z,alpha))
    c.rotation.z = Math.sin(phase)*.0025*this.bob+this.slip*cfg.slipRoll*m.slipDirection
    if (state?.shiver) {
      this.tremor += dt*cfg.shiverRate
      const t = this.tremor, overtone = t*cfg.shiverOvertone
      const shake = state.shiver*(Math.sin(t)+cfg.shiverBlend*Math.sin(overtone))
      c.position.x += cfg.shiverPosition*shake
      c.position.y += cfg.shiverPosition*state.shiver*(Math.sin(t*cfg.shiverVertical)+cfg.shiverBlend*Math.cos(overtone))
      c.rotation.z += cfg.shiverRoll*shake
    }
    const fov = cfg.fov+(m.sprinting ? cfg.sprintFov : 0)
    if (Math.abs(c.fov-fov)>.002) {
      c.fov = mix(c.fov,fov,eased)
      c.updateProjectionMatrix()
    }
  }
}
