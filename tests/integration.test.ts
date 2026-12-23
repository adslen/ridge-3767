import { expect, test } from 'vitest'
import { Expedition } from '../src/Expedition'
import { motion } from '../src/config'
import { TerrainField } from '../src/world/TerrainField'
import { landmarks } from '../src/world/route'

function onRidge() {
  const game = new Expedition(new TerrainField(),3767)
  game.session.start()
  game.motor.teleport(landmarks[2].x,landmarks[2].z)
  return game
}

function advance(game: Expedition, seconds: number) {
  for (let i=0;i<Math.round(seconds/motion.dt);i++) game.step(motion.dt)
}

test('a blizzard on the ridge causes hypothermia, shelter warms and dries before walking on', () => {
  const g = onRidge(), s = g.motor.survival
  g.weather.set('blizzard',0)
  advance(g,140)
  expect(s.stage).toBe(1)
  expect(s.wetness).toBeGreaterThan(70)
  expect(g.shiver).toBeGreaterThan(0)
  g.key('KeyC')
  expect(g.takeCue()).toBe('已扎营')
  expect(g.camping).toBe(true)
  g.key('Digit1')
  g.key('Digit2')
  g.key('Digit3')
  g.key('Digit4')
  expect(g.equipment).toMatchObject({shell:true,down:true,flask:2,gel:2})
  advance(g,80)
  expect(s.stage).toBe(0)
  expect(s.temperature).toBeGreaterThan(36)
  expect(s.wetness).toBe(0)
  expect(g.shiver).toBe(0)
  g.key('KeyC')
  expect(g.session.phase).toBe('running')
  g.key('KeyW')
  advance(g,1)
  expect(g.motor.speed).toBeGreaterThan(0)
  expect(g.motor.conditions).toMatchObject({shell:true,down:true,wind:g.weather.state.wind})
})

test('eight hours of camp cost 15–20 hydration including setup', () => {
  const g = onRidge(), s = g.motor.survival
  const before = s.hydration
  g.key('KeyC')
  advance(g,80)
  expect(g.camping).toBe(true)
  expect(g.session.survivedMinutes).toBeCloseTo(480)
  expect(before-s.hydration).toBeGreaterThanOrEqual(15)
  expect(before-s.hydration).toBeLessThanOrEqual(20)
})

test('camping freezes motion and interpolation, advances time and weather at 30x and limits reminders', () => {
  const g = onRidge(), m = g.motor
  g.key('KeyW')
  g.step(motion.dt)
  const position = {...m.position}, before = g.session.survivedMinutes
  g.weather.set('rain',60)
  g.key('KeyC')
  g.key('Space')
  expect(g.takeCue()).toBe('按 C 收营')
  g.key('KeyW')
  expect(g.takeCue()).toBe('')
  advance(g,1)
  expect(g.weather.progress).toBeCloseTo(.5)
  expect(g.session.survivedMinutes-before).toBeCloseTo(6)
  expect(m.previous).toEqual(position)
  expect(m.position).toEqual(position)
  expect(m.velocity).toEqual({x:0,y:0,z:0})
  advance(g,5)
  g.key('KeyD')
  expect(g.takeCue()).toBe('按 C 收营')
  m.survival.hydration = 10
  g.step(motion.dt)
  expect(g.takeCue()).toBe('水分不足，已收营')
  expect(g.session.phase).toBe('running')
  g.step(motion.dt)
  expect(m.position).toEqual(position)
  expect(m.grounded).toBe(true)
})

test('pause freezes camp, weather and recovery, then resumes the same camp', () => {
  const g = onRidge()
  g.weather.set('fog',60)
  g.key('KeyC')
  advance(g,1)
  g.pause()
  const state = {...g.weather.state}, survival = {...g.motor.survival}
  advance(g,10)
  expect(g.session.phase).toBe('paused')
  expect(g.session.playedSeconds).toBeCloseTo(1)
  expect(g.session.survivedMinutes).toBeCloseTo(6)
  expect(g.weather.state).toEqual(state)
  expect(g.motor.survival).toMatchObject(survival)
  g.session.resume()
  expect(g.camping).toBe(true)
  advance(g,1)
  expect(g.weather.progress).toBeCloseTo(1)
})

test('gear, light, sound and panel remain usable from the tent without interrupting camp', () => {
  const g = onRidge()
  g.key('KeyC')
  for (const key of ['KeyF','KeyM','Tab']) g.key(key)
  expect(g).toMatchObject({headlamp:true,muted:true,panel:true,camping:true})
  g.key('Digit1')
  expect(g.takeCue()).toBe('已穿上冲锋衣')
  g.key('Digit2')
  g.key('Digit2')
  expect(g.takeCue()).toBe('已脱下羽绒服')
  for (let remaining=2;remaining>=0;remaining--) {
    g.motor.survival.hydration = 50
    g.key('Digit3')
    expect(g.takeCue()).toBe('保温水壶 剩余 '+remaining)
  }
  g.key('Digit3')
  expect(g.takeCue()).toBe('水壶已空')
  advance(g,1)
  expect(g.session.survivedMinutes).toBeCloseTo(6)
})

test('death freezes the result and reset keeps mute while restoring input and clock offset', () => {
  const g = onRidge()
  g.hourOffset = 15
  g.weather.set('blizzard',0)
  const conditions = g.motor.conditions
  const s = g.motor.survival
  s.hydration = 40
  s.spend(60)
  for (const key of ['Digit1','Digit2','Digit3','Digit4','KeyF','KeyM','Tab','KeyW']) g.key(key)
  advance(g,1)
  expect(g.hour).toBeCloseTo(23)
  expect(g.session.survivedMinutes).toBeCloseTo(.2)
  expect(g.light.sun).toBe(0)
  expect(conditions?.nightChill).toBeGreaterThan(0)
  s.temperature = 29.9
  s.wetness = 90
  g.step(motion.dt)
  expect(g.session.phase).toBe('ended')
  expect(g.session.outcome).toBe('hypothermia')
  expect(g.session.maxAltitude).toBeGreaterThan(3300)
  const end = g.session.playedSeconds
  advance(g,10)
  expect(g.session.playedSeconds).toBe(end)
  g.reset(99)
  const fresh = new Expedition(new TerrainField(),99)
  expect(g.session).toEqual(fresh.session)
  expect(g.weather.state).toEqual(fresh.weather.state)
  expect(g.motor.conditions).toBe(conditions)
  expect(conditions).toEqual(fresh.motor.conditions)
  expect(g.motor.position).toEqual(fresh.motor.position)
  expect(g.motor.survival).toEqual(fresh.motor.survival)
  expect(g.equipment).toEqual(fresh.equipment)
  expect(g).toMatchObject({camping:false,headlamp:false,muted:true,panel:false,hour:8,shiver:0})
  expect(g.input.forward).toBe(0)
  expect(g.takeCue()).toBe('')
  g.session.start()
  fresh.session.start()
  advance(g,2)
  advance(fresh,2)
  expect(g.weather.state.wind).toBe(fresh.weather.state.wind)
})

test('summit continues the run, dehydration ends it and refuge cannot undo lethal values', () => {
  const g = onRidge()
  g.motor.teleport(landmarks[4].x,landmarks[4].z)
  g.step(motion.dt)
  expect(g.session.phase).toBe('running')
  g.motor.survival.hydration = .01
  advance(g,1)
  expect(g.session.outcome).toBe('dehydration')
  for (const [key,value,outcome] of [['hydration',0,'dehydration'],['temperature',30,'hypothermia']] as const) {
    g.reset(1)
    g.session.start()
    g.motor.survival[key] = value
    g.step(motion.dt)
    expect(g.session.outcome).toBe(outcome)
  }
})

test('actions only work during play and camping, with reasons for rejected actions', () => {
  const g = new Expedition(new TerrainField(),2)
  function inactive() {
    for (const key of ['Digit1','Digit2','Digit3','Digit4','KeyF','KeyM','KeyC','Tab','Space','KeyW']) g.key(key)
    expect(g.takeCue()).toBe('')
    expect(g).toMatchObject({headlamp:false,muted:false,panel:false,camping:false})
    expect(g.equipment).toMatchObject({shell:false,down:false,flask:3,gel:3})
    expect(g.input.forward).toBe(0)
    expect(g.input.takeJump()).toBe(false)
  }
  inactive()
  g.session.start()
  g.key('Digit3')
  expect(g.takeCue()).toBe('水分已满')
  g.motor.survival.hydration = 13
  g.key('KeyC')
  expect(g.takeCue()).toBe('水分不足')
  g.pause()
  inactive()
  g.session.resume()
  g.session.end('dehydration')
  inactive()
})

test('a refuge refills a used flask and announces it once per arrival', () => {
  const g = onRidge()
  const s = g.motor.survival
  g.step(motion.dt)
  for (const p of [landmarks[1],landmarks[0]]) {
    s.hydration = 30
    g.key('Digit3')
    expect(g.takeCue()).toBe('保温水壶 剩余 2')
    g.motor.teleport(p.x,p.z)
    g.step(motion.dt)
    expect(g.equipment.flask).toBe(3)
    expect(g.takeCue()).toBe('保温水壶已补满')
    advance(g,1)
    expect(g.takeCue()).toBe('')
    g.motor.teleport(landmarks[2].x,landmarks[2].z)
    g.step(motion.dt)
    g.motor.teleport(p.x,p.z)
    g.step(motion.dt)
    expect(g.takeCue()).toBe('')
    g.motor.teleport(landmarks[2].x,landmarks[2].z)
    g.step(motion.dt)
  }
})
