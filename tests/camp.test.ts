import { expect, test } from 'vitest'
import { PlayerMotor } from '../src/player/PlayerMotor'
import { campIssue, pitch, recover } from '../src/survival/camp'
import { SurvivalModel } from '../src/survival/SurvivalModel'
import { landmarks } from '../src/world/route'
import { onTrail, tower } from '../src/world/sites'
import { TerrainField, type Boulder } from '../src/world/TerrainField'

class Flat extends TerrainField {
  rawHeight() { return 0 }
  boulders(): Boulder[] { return [] }
}

test('standing, grade and resource thresholds guard pitch costs', () => {
  const field = new Flat(), s = new SurvivalModel()
  const motor = {position:{x:0,z:0},grounded:false,slipping:false,slope:0}
  const issue = () => campIssue(field,motor,s)
  expect(issue()).toBe('moving')
  motor.grounded = true
  motor.slipping = true
  expect(issue()).toBe('moving')
  motor.slipping = false
  motor.slope = 12.1
  expect(issue()).toBe('slope')
  motor.slope = 12
  s.stamina = 9
  expect(issue()).toBe('stamina')
  s.stamina = 10
  s.hydration = 13
  expect(issue()).toBe('water')
  s.hydration = 14
  expect(issue()).toBeNull()
  pitch(s)
  expect(s.stamina).toBe(0)
  expect(s.hydration).toBe(10)
  expect(recover(s,.1)).toBe(true)
  expect(s.hydration).toBeLessThan(10)
  expect(s.outcome).toBeNull()
})

test('uneven ground, a boulder across a cell boundary and landmark obstacles block a tent', () => {
  class Hump extends TerrainField {
    rawHeight(x: number) { return x===0 ? .6 : 0 }
  }
  class Rocks extends Flat {
    boulders(i=0,j=0) {
      return i===1 && j===0 ? [{id:1,x:32.2,y:0,z:16,rx:.7,ry:.5,rz:.6,rotation:0}] : []
    }
  }
  const s = new SurvivalModel()
  const motor = {position:{x:0,z:0},grounded:true,slipping:false,slope:0}
  expect(campIssue(new Hump(),motor,s)).toBe('uneven')
  motor.position = {x:31,z:16}
  expect(campIssue(new Rocks(),motor,s)).toBe('blocked')
  motor.position = tower
  expect(campIssue(new Flat(),motor,s)).toBe('blocked')
})

test('camp warms and dries in 60–90 seconds, restores stamina and forces a safe exit', () => {
  const s = new SurvivalModel()
  s.temperature = 33
  s.wetness = 100
  pitch(s)
  s.spend(100)
  let seconds = 0, exit = false
  while (!exit && seconds<200 && (s.temperature<36 || s.wetness>10)) {
    exit = recover(s,1)
    seconds++
  }
  expect(seconds).toBeGreaterThanOrEqual(60)
  expect(seconds).toBeLessThanOrEqual(90)
  expect(s.temperature).toBeGreaterThanOrEqual(36)
  expect(s.wetness).toBeLessThanOrEqual(10)
  expect(s.stamina).toBe(s.ceiling)
  expect(s.canSprint).toBe(true)
  expect(exit).toBe(false)
  s.hydration = 10.1
  expect(recover(s,1)).toBe(true)
  expect(s.hydration).toBeGreaterThan(0)
  expect(s.hydration).toBeLessThan(10)
  expect(s.outcome).toBeNull()
})

test('real trail shoulders offer camps near 导航架 and outside the stone sea', () => {
  const field = new TerrainField(), motor = new PlayerMotor(field)
  const frame = landmarks[2]
  let total = 0, valid = 0, nearFrame = 0
  for (let x=1200;x<=3700;x+=10) {
    if (x>=2330 && x<=3270) continue
    for (const side of [-4,4]) {
      const p = onTrail(x,side)
      motor.teleport(p.x,p.z)
      total++
      if (campIssue(field,motor,motor.survival)) continue
      valid++
      if (Math.hypot(p.x-frame.x,p.z-frame.z)<=60) nearFrame++
    }
  }
  expect(nearFrame).toBeGreaterThan(0)
  expect(valid/total).toBeGreaterThanOrEqual(.25)
})
