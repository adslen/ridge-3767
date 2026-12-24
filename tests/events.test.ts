import { expect, test } from 'vitest'
import { Expedition } from '../src/Expedition'
import { events as cfg, motion } from '../src/config'
import { EventDirector, matches } from '../src/events/EventDirector'
import { events, type Condition, type WildEvent } from '../src/events/types'
import { kinds } from '../src/weather/Weather'
import { TerrainField } from '../src/world/TerrainField'
import { altitudeToWorldY, landmarks, routeYaw, routeZ } from '../src/world/route'

const field = new TerrainField()
const open: WildEvent = {...events[0],when:[{}]}
const camp: WildEvent = {...events[1],when:[{camping:true}]}

test('the authored library has valid conditions, choices, levels and sources', () => {
  expect(events.length).toBeGreaterThanOrEqual(15)
  expect(new Set(events.map(e => e.id)).size).toBe(events.length)
  expect(new Set(events.map(e => e.category))).toEqual(new Set(['route','sudden','encounter','wild']))
  for (const e of events) {
    expect(e.weight).toBeGreaterThan(0)
    expect(e.when.length).toBeGreaterThan(0)
    if (e.basis.kind==='reported') expect(e.basis.note?.trim() || e.basis.urls?.length).toBeTruthy()
    for (const c of e.when) {
      for (const kind of c.weather ?? []) expect(kinds).toContain(kind)
      for (const surface of c.surface ?? []) expect(['stone','scree','meadow']).toContain(surface)
      if (c.altitude) expect(c.altitude[0]).toBeLessThanOrEqual(c.altitude[1])
      if (c.light) expect(['day','night']).toContain(c.light)
      if (c.camping) expect([true,'any']).toContain(c.camping)
    }
    expect([2,3]).toContain(e.options.length)
    expect(e.options.some(o => !o.requires)).toBe(true)
    for (const o of e.options) {
      if (o.ending) expect(['retreat','rescue']).toContain(o.ending)
      for (const [key,value] of Object.entries(o.requires ?? {})) {
        if (['flask','gel'].includes(key)) expect(Number.isInteger(value)).toBe(true)
        else {
          expect(['battery','tent','shell','down']).toContain(key)
          expect(value).toBe(true)
        }
      }
      for (const [key,value] of Object.entries(o.effects)) {
        if (['time','injury','navigation'].includes(key)) expect(['light','medium','heavy']).toContain(value)
        else if (['flask','gel'].includes(key)) expect(Number.isInteger(value)).toBe(true)
        else if (key==='weather') expect(kinds).toContain(value)
        else if (key==='breakCamp') expect(value).toBe(true)
        else {
          expect(['stamina','temperature','hydration','wetness','battery','shell','down','tent']).toContain(key)
          expect(value).toMatch(/^[+-](light|medium|heavy)$/)
        }
      }
    }
  }
})

test('conditions combine inclusive altitude, dominant surface, settled weather, light and strict vitals', () => {
  const g = new Expedition(field,1)
  g.motor.position.y = altitudeToWorldY(3000)
  Object.assign(g.motor.surface,{meadow:.2,scree:.35,stone:.45})
  Object.assign(g.motor.survival,{temperature:35,stamina:40,wetness:65})
  g.weather.set('fog',10)
  g.light.sun = .5
  const condition: Condition = {altitude:[3000,3000],surface:['stone'],weather:['fog'],light:'day',
    staminaBelow:41,temperatureBelow:36,wetnessAbove:64}
  expect(matches(condition,g)).toBe(false)
  g.weather.update(10*cfg.weatherReady,0,3000,8)
  expect(matches(condition,g)).toBe(true)
  const failures: Condition[] = [{altitude:[2000,2999]},{altitude:[3001,3700]},{surface:['scree','meadow']},
    {light:'night'},{camping:true},{weather:['rain']},{staminaBelow:40},{temperatureBelow:35},{wetnessAbove:65}]
  for (const failure of failures) expect(matches({...condition,...failure},g)).toBe(false)
  expect(matches({camping:'any'},g)).toBe(true)
  g.session.start()
  g.session.startCamp()
  g.light.sun = .49
  expect(matches({},g)).toBe(false)
  expect(matches({camping:'any'},g)).toBe(true)
  expect(matches({camping:true,light:'night'},g)).toBe(true)
  const d = new EventDirector([{...open,when:[condition,{camping:true}]}],1)
  expect(d.update(1000,g)?.id).toBe(open.id)
})

test('automatic checks respect grace, cooldown, no repeats, no matches and reset determinism', () => {
  const g = new Expedition(field,1)
  const library = events.map(e => ({...e,when:[{}]}))
  const d = new EventDirector(library,12)
  function sequence() {
    expect(d.update(cfg.graceSeconds-1,g)).toBeNull()
    const ids = []
    for (let i=0;i<library.length;i++) {
      const next = d.update(1000,g)
      expect(next).toBeTruthy()
      ids.push(next?.id)
      expect(d.update(cfg.cooldownSeconds-1,g)).toBeNull()
    }
    expect(new Set(ids).size).toBe(library.length)
    expect(d.update(1000,g)).toBeNull()
    return ids
  }
  const ids = sequence()
  d.reset(12)
  expect(sequence()).toEqual(ids)
  expect(new EventDirector([camp],1).update(1000,g)).toBeNull()
})

test('debug draws prefer matches, then unseen, then start over and always set cooldown', () => {
  const g = new Expedition(field,1), d = new EventDirector([open,camp],1)
  expect(d.draw(g)).toBe(open)
  expect(d.update(cfg.cooldownSeconds-1,g)).toBeNull()
  expect(d.draw(g)).toBe(camp)
  expect(d.draw(g)).toBe(open)
  expect(d.byId('unknown')).toBeNull()
  expect(d.byId(open.id)).toBe(open)
  g.session.start()
  g.session.startCamp()
  expect(d.update(cfg.cooldownSeconds-1,g)).toBeNull()
  expect(d.update(1000,g)).toBe(camp)
  expect(d.draw(g)).toBe(camp)
  const only = new EventDirector([open],1)
  expect(only.draw(g)).toBe(open)
  expect(only.draw(g)).toBe(open)
})

test('the first eligible frame checks at exactly grace or cooldown, including debug cards', () => {
  const g = new Expedition(field,1)
  const seed = Array.from({length:100},(_,i) => i).find(i =>
    new EventDirector([open],i).update(cfg.graceSeconds,g))
  expect(seed).toBeDefined()
  const d = new EventDirector([open,camp],seed!)
  for (const seconds of [cfg.graceSeconds,cfg.cooldownSeconds]) {
    d.reset(seed!)
    if (seconds===cfg.cooldownSeconds) d.byId(camp.id)
    for (let i=1;i<seconds/motion.dt;i++) {
      if (d.update(motion.dt,g)) throw new Error('Early event')
    }
    expect(d.update(motion.dt,g)).toBe(open)
  }
})

test('a threefold weight gives roughly three times as many draws', () => {
  const g = new Expedition(field,1)
  const d = new EventDirector([{...open,weight:1},{...open,id:'other',weight:3}],1)
  let count = 0
  for (let i=0;i<3000;i++) {
    d.reset(i)
    if (d.draw(g)?.id==='other') count++
  }
  expect(count/3000).toBeCloseTo(.75,1)
})

test('automatic cards stop movement and respect unsafe states and camp play time', () => {
  const g = new Expedition(field,1,new EventDirector([open,camp],1))
  g.session.start()
  g.motor.teleport(1800,60)
  g.motor.survival.hydration = 3
  g.step(600)
  g.motor.survival.hydration = 90
  g.motor.survival.temperature = 30.2
  g.step(600)
  g.motor.survival.temperature = 36
  g.key('Space')
  g.step(600)
  expect(g.motor.grounded).toBe(false)
  g.motor.teleport(1800,60)
  g.motor.slipTime = 1
  g.step(600)
  expect(g.event).toBeNull()
  g.motor.slipTime = 0
  g.key('KeyW')
  g.step(600)
  expect(g.event).toBe(open)
  expect(g.input.forward).toBe(0)
  expect(g.motor.velocity).toEqual({x:0,y:0,z:0})
  expect(g.motor.speed).toBe(0)
  g.choose(0)
  g.continueEvent()
  g.key('KeyC')
  expect(g.camping).toBe(true)
  g.step(cfg.cooldownSeconds-1)
  expect(g.event).toBeNull()
  for (let i=0;i<50 && !g.event;i++) g.step(cfg.checkSeconds)
  expect(g.event).toBe(camp)
})

test('27 minutes along the trail average six to ten cards across 24 weather seeds', () => {
  const runs = Array.from({length:24},(_,i) => {
    const g = new Expedition(field,i+1,new EventDirector(events,i+1))
    g.session.start()
    g.key('Digit1')
    g.key('Digit2')
    return g
  })
  const seconds = 27*60
  for (let t=0;t<seconds;t++) {
    const x = landmarks[4].x*t/seconds, z = routeZ(x), yaw = routeYaw(x)
    for (const g of runs) {
      g.motor.teleport(x,z)
      g.key('KeyW')
      g.step(1,yaw)
      if (g.event) {
        g.choose(g.event.options.findIndex(o => !o.ending && !o.requires))
        g.continueEvent()
      }
    }
  }
  const counts = runs.map(g => g.journal.entries.length)
  const average = counts.reduce((a,b) => a+b)/counts.length
  console.log('Events per run',counts,'mean',average)
  for (const g of runs) expect(g.session.playedSeconds).toBeCloseTo(seconds)
  expect(average).toBeGreaterThanOrEqual(6)
  expect(average).toBeLessThanOrEqual(10)
  expect(Math.max(...counts)).toBeLessThanOrEqual(12)
})
