import { expect, test } from 'vitest'
import { weather } from '../src/config'
import { Equipment } from '../src/survival/Equipment'
import { type Conditions, SurvivalModel } from '../src/survival/SurvivalModel'

const storm = weather.targets.blizzard

function exposure(speed: number, equipped: boolean) {
  const s = new SurvivalModel()
  const conditions = {...storm,shell:equipped,down:equipped}
  let mild = Infinity, severe = Infinity, seconds = 0
  while (!s.outcome && seconds<1200) {
    s.update(1,3400,speed,0,false,false,conditions)
    seconds++
    if (s.stage>=1) mild = Math.min(mild,seconds)
    if (s.stage===2) severe = Math.min(severe,seconds)
  }
  return {mild,severe,seconds,outcome:s.outcome}
}

test('3400 m blizzard: unprotected hikers cool in minutes, walking buys time', () => {
  const standing = exposure(0,false), walking = exposure(2.8,false)
  expect(standing.mild).toBeGreaterThan(90)
  expect(standing.mild).toBeLessThan(162)
  expect(standing.outcome).toBe('hypothermia')
  expect(standing.seconds).toBeGreaterThan(300)
  expect(standing.seconds).toBeLessThan(420)
  expect(walking.seconds).toBeGreaterThan(standing.seconds)
  expect(walking.severe).toBeLessThan(900)
})

test('3400 m blizzard: shell and down protect for at least 20 minutes', () => {
  for (const speed of [0,2.8]) {
    const result = exposure(speed,true)
    expect(result.seconds).toBe(1200)
    expect(result.outcome).toBeNull()
  }
})

test('clear weather preserves the original dry daytime and refuge behavior', () => {
  const a = new SurvivalModel(), b = new SurvivalModel()
  for (const speed of [2.8,0,5.2]) {
    a.update(60,3400,speed,0,speed>3,false)
    b.update(60,3400,speed,0,speed>3,false,weather.targets.clear)
    expect(b).toEqual(a)
  }
  a.wetness = b.wetness = 100
  a.update(60,2800,0,0,false,true)
  b.update(60,2800,0,0,false,true,storm)
  expect(b).toEqual(a)
  expect(b.wetness).toBe(0)
  expect(b.temperature).toBeCloseTo(36.8,1)
})

test('rain, snow, shell, natural drying and down sweat change wetness', () => {
  const s = new SurvivalModel()
  for (const [conditions,seconds] of [[weather.targets.rain,100],[storm,180]] as const) {
    s.reset()
    s.update(seconds/2,3400,0,0,false,false,conditions)
    expect(s.wetness).toBeCloseTo(50)
    s.update(seconds/2,3400,0,0,false,false,conditions)
    expect(s.wetness).toBeCloseTo(100)
    s.reset()
    s.update(seconds,3400,0,0,false,false,{...conditions,shell:true})
    expect(s.wetness).toBeCloseTo(15)
  }
  s.update(10,3400,0,0,false,false)
  expect(s.wetness).toBeLessThan(15)
  s.reset()
  s.update(60,3400,0,0,false,false,{down:true})
  expect(s.wetness).toBe(0)
  s.update(60,3400,1,0,false,false,{down:true})
  const walking = s.wetness
  expect(walking).toBeGreaterThan(0)
  s.update(60,3400,5.2,0,true,false,{down:true})
  expect(s.wetness).toBeGreaterThan(walking)
  expect(s.wetness).toBeLessThan(10)
})

test('wetness accelerates cooling and weakens down, shell reduces wind chill', () => {
  function temperature(wetness: number, conditions: Conditions) {
    const s = new SurvivalModel()
    s.wetness = wetness
    s.update(30,3400,0,0,false,false,conditions)
    return s.temperature
  }
  const dry = temperature(0,{}), wet = temperature(100,{})
  expect(wet).toBeLessThan(dry)
  const dryGain = temperature(0,{down:true})-dry
  const wetGain = temperature(100,{down:true})-wet
  expect(dryGain).toBeGreaterThan(.15)
  expect(wetGain).toBeLessThan(dryGain*.35)
  expect(temperature(0,{nightChill:5})).toBeLessThan(dry)
  const shell = temperature(0,{wind:22,shell:true})
  expect(shell).toBeLessThan(dry)
  expect(shell).toBeGreaterThan(temperature(0,{wind:22}))
})

test('stage thresholds are strict and pace changes smoothly', () => {
  const s = new SurvivalModel()
  for (const [temp,stage,pace] of [[35.3,0,1],[35,0,.8],[34.999,1,.8],[33,1,.55],[32.999,2,.55]]) {
    s.temperature = temp
    expect(s.stage).toBe(stage)
    expect(s.speedFactor).toBeCloseTo(pace,4)
  }
})

test('both outcomes latch until reset, with a temperature floor of 28', () => {
  const s = new SurvivalModel()
  s.temperature = 30
  s.update(0,3400,0,0,false,false)
  expect(s.outcome).toBe('hypothermia')
  s.update(1000,3800,0,0,false,false,{...storm,nightChill:5})
  expect(s.temperature).toBe(28)
  s.hydration = 0
  s.update(100,2800,0,0,false,true)
  expect(s.outcome).toBe('hypothermia')
  s.reset()
  s.hydration = .01
  s.update(1,3400,0,0,false,false)
  expect(s.outcome).toBe('dehydration')
  s.update(1,2800,0,0,false,true)
  expect(s.outcome).toBe('dehydration')
  s.spend(100)
  s.reset()
  expect(s).toEqual(new SurvivalModel())
})

test('equipment respects capacity, clears exhaustion, refills and resets', () => {
  const e = new Equipment(), s = new SurvivalModel()
  e.toggleShell()
  e.toggleDown()
  expect(e.shell && e.down).toBe(true)
  expect(e.drink(s)).toBe(false)
  expect(e.eat(s)).toBe(false)
  for (let i=0;i<3;i++) {
    s.hydration = 50
    s.spend(100)
    expect(e.drink(s)).toBe(true)
    expect(s.hydration).toBe(85)
    expect(e.eat(s)).toBe(true)
    expect(s.stamina).toBe(45)
    expect(s.canSprint).toBe(true)
  }
  expect(e.drink(s)).toBe(false)
  expect(e.eat(s)).toBe(false)
  e.refillFlask()
  expect(e.flask).toBe(3)
  expect(e.drink(s)).toBe(true)
  expect(s.hydration).toBe(100)
  e.reset()
  expect(e).toEqual(new Equipment())
  s.hydration = 5
  s.stamina = s.ceiling
  expect(e.eat(s)).toBe(false)
})
