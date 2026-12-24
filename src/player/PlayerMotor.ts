import { motion as cfg, events, needs, world } from '../config'
import { type Conditions, SurvivalModel } from '../survival/SurvivalModel'
import { clamp, random, smooth } from '../world/noise'
import { rockBound, RockContact } from '../world/rock'
import { landmarks, routeZ, worldYToAltitude } from '../world/route'
import { obstacles } from '../world/sites'
import type { Boulder, TerrainField } from '../world/TerrainField'
import type { Input } from './Input'

const dt = cfg.dt

export function gradeFactor(grade: number) {
  const degrees = Math.atan(grade)*180/Math.PI
  if (degrees < 0) return 1+0.1*smooth(0,-12,degrees)-0.55*smooth(-16,-44,degrees)
  return 1-0.77*smooth(0,43,degrees)
}

export class PlayerMotor {
  position = { x: 0, y: 0, z: 0 }
  previous = { x: 0, y: 0, z: 0 }
  velocity = { x: 0, y: 0, z: 0 }
  normal = { x: 0, y: 1, z: 0 }
  surface = { meadow: 1, scree: 0, stone: 0 }
  grounded = true
  sprinting = false
  injured = false
  distance = 0
  speed = 0
  landing = 0
  slipTime = 0
  slipDirection = 1
  private contact = new RockContact()
  private nearby: Boulder[] = []
  private rockX = Infinity
  private rockZ = Infinity
  private cooldown = 0
  private grace = 0
  private buffer = 0
  private rand = random(world.seed)

  constructor(readonly terrain: TerrainField, readonly survival = new SurvivalModel(),
              public conditions?: Conditions) {
    this.teleport(0,0)
  }

  get slipping() { return this.slipTime > 0 }
  get slope() { return Math.acos(this.normal.y)*180/Math.PI }
  get refuge() {
    const {x,z} = this.position
    return Math.hypot(x,z)<needs.refuge || Math.hypot(x-landmarks[1].x,z-landmarks[1].z)<needs.refuge
  }

  reset() {
    this.rand = random(world.seed)
    this.distance = 0
    this.injured = false
    this.slipDirection = 1
    this.survival.reset()
    this.teleport(0,0)
  }

  teleport(x: number, z: number) {
    const p = this.position
    p.x = x
    p.z = z
    p.y = this.terrain.groundHeight(x,z)
    Object.assign(this.velocity,{ x: 0, y: 0, z: 0 })
    p.y = this.resolveGround(Infinity)
    Object.assign(this.previous,p)
    this.landing = this.slipTime = this.cooldown = this.grace = this.buffer = this.speed = 0
    this.grounded = true
    this.sprinting = false
    this.sample()
  }

  tick(input: Input, yaw: number) {
    const p = this.position, v = this.velocity, prev = this.previous
    prev.x = p.x
    prev.y = p.y
    prev.z = p.z
    this.landing *= Math.exp(-dt*10)
    this.slipTime = Math.max(0,this.slipTime-dt)
    this.cooldown -= dt
    this.accelerate(input,yaw)
    this.jump(input.takeJump())
    p.x += v.x*dt
    p.z += v.z*dt
    this.constrain()
    this.integrateHeight()
    this.sample()
    const step = Math.hypot(p.x-prev.x,p.z-prev.z)
    this.speed = step/dt
    if (this.grounded) {
      this.distance += step
      this.trySlip(step)
    }
    this.survival.update(dt,worldYToAltitude(p.y),this.speed,
      this.grounded ? Math.max(0,(p.y-prev.y)/dt) : 0,this.sprinting && this.speed>0.1,this.refuge,this.conditions)
  }

  private sample() {
    const {x,z} = this.position
    this.terrain.normal(x,z,this.normal)
    this.terrain.surface(x,z,this.terrain.groundHeight(x,z),this.normal.y,this.surface)
  }

  private accelerate(input: Input, yaw: number) {
    const f = input.forward, r = input.right, length = Math.hypot(f,r)
    const dx = (r*Math.cos(yaw)-f*Math.sin(yaw))/(length || 1)
    const dz = (-f*Math.cos(yaw)-r*Math.sin(yaw))/(length || 1)
    const n = this.normal, v = this.velocity
    const grade = -(dx*n.x+dz*n.z)/n.y
    this.sprinting = input.sprint && length>0 && this.survival.canSprint && !this.slipping && !this.injured
    const pace = this.injured ? cfg.walk*events.injuryPace : this.sprinting ? cfg.run : cfg.walk
    const speed = pace*gradeFactor(grade)*this.survival.speedFactor*
      (1-0.29*this.surface.stone-0.08*this.surface.scree)
    const slide = smooth(cfg.slideStart,cfg.slideFull,this.slope)
    const friction = 1-0.55*this.surface.scree-0.24*this.surface.stone
    const control = this.grounded ? (this.slipping ? 0.045 : friction)*(1-slide) : cfg.air
    const ax = dx*speed-v.x, az = dz*speed-v.z
    const t = Math.min(1,dt*pace*control/cfg.accelerationTime / (Math.hypot(ax,az)||1))
    v.x += ax*t
    v.z += az*t
    if (this.grounded && slide>0) {
      const force = slide*cfg.gravity*dt
      v.x += (n.x-v.x*0.105)*force
      v.z += (n.z-v.z*0.105)*force
    }
  }

  private jump(pressed: boolean) {
    this.buffer = pressed ? cfg.buffer : this.buffer-dt
    this.grace = this.grounded ? cfg.coyote : this.grace-dt
    if (this.buffer>0 && this.grace>0 && this.slope<cfg.slideFull) {
      this.velocity.y = Math.sqrt(2*cfg.gravity*cfg.jump)
      this.survival.spend(needs.jump)
      this.grace = this.buffer = 0
      this.grounded = false
    }
  }

  private integrateHeight() {
    const p = this.position, v = this.velocity
    const floor = this.resolveGround(p.y+(this.grounded ? cfg.step : 0))
    if (this.grounded && floor>=p.y-cfg.snap) {
      p.y = floor
      return
    }
    this.grounded = false
    p.y += (v.y-0.5*cfg.gravity*dt)*dt
    v.y -= cfg.gravity*dt
    if (p.y <= floor && v.y<=0) {
      this.landing = clamp(-v.y*0.018,0,0.115)
      p.y = floor
      v.y = 0
      this.grounded = true
    }
  }

  private constrain() {
    const p = this.position
    const lateral = routeZ(clamp(p.x,world.west,world.east))
    p.x += (clamp(p.x,world.west+world.border,world.east-world.border)-p.x)*dt
    p.z += (clamp(p.z,lateral-world.width+world.border,lateral+world.width-world.border)-p.z)*dt
    for (let i = 0; i < obstacles.length; i++) {
      const c = obstacles[i], dx = p.x-c.x, dz = p.z-c.z
      const d = Math.hypot(dx,dz)
      if (d < c.radius+cfg.radius && d) this.push(dx/d,dz/d,c.radius+cfg.radius-d)
    }
  }

  private push(nx: number, nz: number, amount: number) {
    const v = this.velocity
    this.position.x += amount*nx
    this.position.z += amount*nz
    const inward = Math.min(0,v.x*nx+v.z*nz)
    v.x -= inward*nx
    v.z -= inward*nz
  }

  private collectRocks(x: number,z: number) {
    this.rockX = x
    this.rockZ = z
    this.nearby.length = 0
    const r = 2*world.rockReach
    const minI = Math.floor((x-r)/world.cell), maxI = Math.floor((x+r)/world.cell)
    const minJ = Math.floor((z-r)/world.cell), maxJ = Math.floor((z+r)/world.cell)
    for (let i = minI; i <= maxI; i++) for (let j = minJ; j <= maxJ; j++) {
      const rocks = this.terrain.boulders(i,j)
      for (const b of rocks) {
        const solid = b.solid ?? (b.ry*(1-world.burial)>=world.rockThreshold)
        if (solid && (x-b.x)**2+(z-b.z)**2<=r*r) this.nearby.push(b)
      }
    }
  }

  private resolveGround(reach: number) {
    const p = this.position
    if (Math.hypot(p.x-this.rockX,p.z-this.rockZ)>world.rockReach) this.collectRocks(p.x,p.z)
    if (reach!==Infinity) this.blockSides(reach)
    let top = this.terrain.groundHeight(p.x,p.z)
    for (const b of this.nearby) {
      if ((p.x-b.x)**2+(p.z-b.z)**2>(rockBound*b.rx)**2) continue
      this.contact.sample(b,p.x,p.z)
      top = Math.max(top,this.contact.height)
    }
    return top
  }

  private blockSides(reach: number) {
    const p = this.position, hit = this.contact
    for (const b of this.nearby) {
      if ((p.x-b.x)**2+(p.z-b.z)**2>(rockBound*b.rx+cfg.radius)**2) continue
      if (b.y+b.ry+b.rz*Math.abs(b.tilt ?? 0)<=reach) continue
      hit.sample(b,p.x,p.z,reach)
      if (hit.distance>=cfg.radius) continue
      if (hit.distance>0) this.push(hit.nx,hit.nz,cfg.radius-hit.distance)
      else {
        const dx = this.previous.x-p.x, dz = this.previous.z-p.z
        const step = Math.hypot(dx,dz)
        if (step) this.push(dx/step,dz/step,step)
      }
    }
  }

  private trySlip(step: number) {
    if (!step || this.cooldown>0 || this.surface.stone===0) return
    const rate = cfg.slipRate*this.surface.stone*(this.sprinting ? cfg.sprintRisk : 1)*(1+this.slope/22)
    if (this.rand() >= 1-Math.exp(-rate*step)) return
    this.slipTime = cfg.slipMin+cfg.slipRange*this.rand()
    this.slipDirection = this.rand()>0.5 ? 1 : -1
    this.cooldown = cfg.cooldown
    const v = this.velocity
    v.x = v.x*cfg.slipPush+this.normal.x*cfg.downhillPush
    v.z = v.z*cfg.slipPush+this.normal.z*cfg.downhillPush
    this.survival.spend(needs.slip)
  }
}
