import { expect, test } from 'vitest'
import { Input } from '../src/player/Input'
import { PlayerMotor } from '../src/player/PlayerMotor'
import { FixedStep } from '../src/player/FixedStep'
import { TerrainField, type Boulder } from '../src/world/TerrainField'
import { SurvivalModel } from '../src/survival/SurvivalModel'

class Plane extends TerrainField {
  constructor(private grade = 0) { super() }
  rawHeight(x: number) { return x*this.grade }
  boulders(): Boulder[] { return [] }
}

function travel(grade: number, keys: string[], fps = 60) {
  const motor = new PlayerMotor(new Plane(grade)), input = new Input()
  const clock = new FixedStep()
  motor.teleport(100,100)
  for (const k of keys) input.setKey(k,true)
  for (let i = 0; i < fps*3; i++) clock.advance(1/fps,() => motor.tick(input,-Math.PI/2))
  return motor
}

test('directional grade, running, diagonals, downhill contact and loss of traction', () => {
  const walk = travel(0,['KeyW'])
  expect(walk.speed).toBeCloseTo(2.8)
  expect(travel(0.36,['KeyW']).speed).toBeLessThan(walk.speed*0.72)
  expect(travel(0.36,['KeyD']).speed).toBeCloseTo(walk.speed)
  expect(travel(0,['KeyW','ShiftLeft']).speed).toBeCloseTo(5.2)
  expect(travel(0,['KeyW','KeyD']).speed).toBeCloseTo(walk.speed)
  expect(travel(-0.4,['KeyW']).grounded).toBe(true)
  expect(travel(1.2,['KeyD']).position.x).toBeLessThan(100)
})

test('fixed step is independent of display frequency', () => {
  expect(travel(0.2,['KeyW'],30).position).toEqual(travel(0.2,['KeyW'],144).position)
})

test('jump peaks at 60 cm and lands even with Space held', () => {
  const m = new PlayerMotor(new Plane()), input = new Input()
  input.setKey('Space',true)
  let peak = 0
  for (let i = 0; i<120; i++) {
    m.tick(input,0)
    peak = Math.max(peak,m.position.y)
  }
  expect(peak).toBeCloseTo(0.6,2)
  expect(m.grounded).toBe(true)
  expect(m.position.y).toBe(0)
})

test('stationary stone and moving meadow never slip', () => {
  const m = new PlayerMotor(new TerrainField()), input = new Input()
  m.teleport(2800,-140)
  for (let i = 0; i<3600; i++) {
    m.tick(input,0)
    expect(m.slipping).toBe(false)
  }
  m.teleport(0,0)
  input.setKey('KeyW',true)
  for (let i = 0; i<3600; i++) {
    m.tick(input,-Math.PI/2)
    expect(m.slipping).toBe(false)
  }
})

test('sprint drains, rest recovers, exhaustion persists until 20%, dehydration caps recovery', () => {
  const s = new SurvivalModel()
  s.update(5,2000,5,0,true,false)
  expect(s.stamina).toBeLessThan(100)
  s.update(30,2000,5,0,true,false)
  expect(s.canSprint).toBe(false)
  s.update(3,2000,0,0,false,false)
  expect(s.stamina).toBeGreaterThan(0)
  expect(s.canSprint).toBe(false)
  s.update(3,2000,0,0,false,false)
  expect(s.canSprint).toBe(true)
  s.hydration = 5
  s.update(60,3000,0,0,false,false)
  expect(s.stamina).toBe(s.ceiling)
  expect(s.stamina).toBeLessThan(70)
})

test('standing cools on the ridge, walking is stable and camp replenishes', () => {
  const s = new SurvivalModel()
  s.update(300,3650,2.8,0,false,false)
  expect(s.temperature).toBeGreaterThan(36)
  s.update(600,3650,0,0,false,false)
  expect(s.temperature).toBeLessThan(35.5)
  s.update(60,2800,0,0,false,true)
  expect(s.hydration).toBe(100)
  expect(s.temperature).toBeCloseTo(36.8,1)
})

test('visual gravel, climbable steps, tall boulder blocking, sliding and support', () => {
  class RockField extends Plane {
    constructor(private height: number) { super() }
    boulders(i=0,j=0) {
      return i===0 && j===0 ? [{id:1,x:16,y:0,z:16,rx:1,rz:1,ry:this.height,rotation:0}] : []
    }
  }
  const input = new Input()
  input.setKey('KeyW',true)
  function cross(height: number,z: number) {
    const motor = new PlayerMotor(new RockField(height))
    motor.teleport(13,z)
    let peak = 0
    for (let i = 0; i<100; i++) {
      motor.tick(input,-Math.PI/2)
      peak=Math.max(peak,motor.position.y)
    }
    return {motor,peak}
  }
  expect(cross(.28,16).peak).toBe(0)
  expect(cross(.45,16).peak).toBeCloseTo(.45,2)
  const {motor} = cross(1,16)
  expect(motor.position.x).toBeLessThan(15)
  expect(cross(1,16.68).motor.position.z).toBeGreaterThan(17)
  motor.teleport(16,16)
  motor.tick(new Input(),0)
  expect(motor.position.y).toBe(1)
  expect(motor.grounded).toBe(true)
  for (let i=0; i<60 && motor.grounded; i++) motor.tick(input,-Math.PI/2)
  expect(motor.grounded).toBe(false)
  for (let i=0; i<3; i++) motor.tick(input,-Math.PI/2)
  input.setKey('Space',true)
  motor.tick(input,-Math.PI/2)
  expect(motor.velocity.y).toBeGreaterThan(0)
})

test('a press just before landing is buffered for the next takeoff', () => {
  const m = new PlayerMotor(new Plane()), input = new Input()
  input.setKey('Space',true)
  m.tick(input,0)
  input.setKey('Space',false)
  for (let i = 0; i<37; i++) m.tick(input,0)
  expect(m.grounded).toBe(false)
  expect(m.velocity.y).toBeLessThan(0)
  input.setKey('Space',true)
  input.setKey('Space',false)
  for (let i = 0; i<8; i++) m.tick(input,0)
  expect(m.velocity.y).toBeGreaterThan(0)
})

test('sprinting slips more often over equal distances on the stone sea', () => {
  function slipCount(sprint: boolean) {
    const motor = new PlayerMotor(new TerrainField()), input = new Input()
    input.setKey('KeyW',true)
    input.setKey('ShiftLeft',sprint)
    let count = 0
    for (let trial = 0; trial<40; trial++) {
      motor.teleport(2800,-140)
      motor.survival.update(40,2800,0,0,false,true)
      const start = motor.distance
      for (let i=0; i<2400 && motor.distance-start<50; i++) {
        const previous = motor.slipping
        motor.tick(input,-Math.PI/2)
        if (!previous && motor.slipping) count++
      }
      expect(motor.distance-start).toBeGreaterThanOrEqual(50)
    }
    return count
  }
  const walk = slipCount(false)
  expect(walk).toBeGreaterThan(0)
  expect(slipCount(true)).toBeGreaterThan(walk)
})

test('flat stone slip spacing per eligible metre and cooldown', () => {
  class Stone extends Plane {
    rawHeight() { return 540 }
  }
  for (const sprint of [false,true]) {
    const motor = new PlayerMotor(new Stone()), input = new Input()
    input.setKey('KeyW',true)
    input.setKey('ShiftLeft',sprint)
    let metres = 0, slips = 0
    for (let trial=0;trial<20;trial++) {
      motor.teleport(2660,-180)
      let last = -Infinity
      for (let frame=0;frame<6000;frame++) {
        motor.survival.stamina = 100
        const distance = motor.distance, slipping = motor.slipping
        motor.tick(input,-Math.PI/2)
        if (frame-last>=180) metres += motor.distance-distance
        if (motor.slipping && !slipping) {
          expect(frame-last).toBeGreaterThanOrEqual(180)
          last = frame
          slips++
        }
      }
    }
    const spacing = metres/slips
    expect(spacing).toBeGreaterThan(sprint ? 8 : 40)
    expect(spacing).toBeLessThan(sprint ? 12 : 60)
  }
})

test('a tilted block presents a step on the low side and a wall on the high side', () => {
  class Tilted extends Plane {
    boulders(i=0,j=0) {
      return i===0 && j===0 ? [{id:1,x:16,y:-.1,z:16,rx:1,rz:.8,ry:.64,rotation:0,tilt:.32}] : []
    }
  }
  const motor = new PlayerMotor(new Tilted()), input = new Input()
  input.setKey('KeyW',true)
  motor.teleport(16,13)
  for (let i=0;i<65;i++) motor.tick(input,Math.PI)
  expect(motor.position.z).toBeLessThan(15.4)
  expect(motor.position.y).toBe(0)
  motor.teleport(16,19)
  for (let i=0;i<65;i++) motor.tick(input,0)
  expect(motor.position.z).toBeLessThan(16.5)
  expect(motor.position.y).toBeGreaterThan(.4)
})
