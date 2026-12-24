import { expect, test } from 'vitest'
import { Expedition } from '../src/Expedition'
import { Session } from '../src/Session'
import { events as cfg, motion } from '../src/config'
import { EventDirector } from '../src/events/EventDirector'
import { Journal } from '../src/events/Journal'
import { events } from '../src/events/types'
import { TerrainField } from '../src/world/TerrainField'
import { obstacles, onTrail, summit } from '../src/world/sites'

const field = new TerrainField()
const front = onTrail(summit.x-3,0)

function game() {
  const g = new Expedition(field,4,new EventDirector(events,4))
  g.session.start()
  g.motor.teleport(1800,60)
  return g
}

function frames(g: Expedition, count: number) {
  for (let i=0;i<count;i++) g.step(motion.dt)
}

test('event phase remembers the active phase, skips only game time and ignores unrelated commands', () => {
  const s = new Session()
  s.openEvent()
  s.skip(3)
  expect(s).toEqual(new Session())
  s.start()
  s.skip(5)
  s.pause()
  s.openEvent()
  expect(s.phase).toBe('paused')
  s.resume()
  for (const phase of ['running','camping']) {
    if (phase==='camping') s.startCamp()
    s.openEvent()
    s.openEvent()
    s.startCamp()
    s.pause()
    s.resume()
    s.breakCamp()
    s.end('hypothermia')
    expect(s.phase).toBe('event')
    expect(s.advance(60,3000)).toBe(0)
    s.skip(30)
    s.closeEvent()
    expect(s.phase).toBe(phase)
  }
  expect(s.survivedMinutes).toBe(60)
  expect(s.playedSeconds).toBe(0)
  s.end('dehydration')
  expect(s.phase).toBe('camping')
  s.openEvent()
  s.end('rescue')
  s.reset()
  expect(s).toEqual(new Session())
})

test('an open card freezes play before and after the single recorded choice', () => {
  const g = game()
  g.key('KeyF')
  g.key('KeyW')
  frames(g,30)
  g.weather.set('rain',10)
  expect(g.triggerEvent('missing')).toBe(false)
  expect(g.triggerEvent('twisted-ankle')).toBe(true)
  expect(g.triggerEvent()).toBe(false)
  g.continueEvent()
  expect(g.session.phase).toBe('event')
  function snapshot() {
    return {
      session:{...g.session},position:{...g.motor.position},survival:{...g.motor.survival},
      equipment:{...g.equipment},weather:{...g.weather.state},progress:g.weather.progress,
      light:{...g.light},sky:{...g.sky},headlamp:g.headlamp,injury:g.injury,navigation:g.navigation,
      journal:g.journal.entries.slice(),extremes:g.journal.extremes,result:g.eventResult,
    }
  }
  const before = snapshot()
  g.pause()
  g.key('Digit1')
  g.key('KeyC')
  g.key('KeyF')
  frames(g,20000)
  expect(snapshot()).toEqual(before)
  g.choose(0)
  const after = snapshot()
  expect(g.journal.entries).toEqual([{id:g.event!.id,title:g.event!.title,option:g.event!.options[0].label}])
  g.choose(1)
  frames(g,20000)
  expect(snapshot()).toEqual(after)
  g.continueEvent()
  g.continueEvent()
  expect(g.session.phase).toBe('running')
  expect(g.event).toBeNull()
  expect(g.eventResult).toBeNull()
  g.step(1)
  expect(g.injury).toBeLessThan(after.injury)
})

test('extremes are counted once per settled occurrence including returns to the same weather', () => {
  const g = game()
  g.weather.set('fog',10)
  g.step(cfg.weatherReady*10-.1)
  expect(g.journal.extremes).toBe(0)
  g.step(.1)
  expect(g.journal.extremes).toBe(1)
  g.step(3)
  g.weather.set('rain',10)
  g.step(.1)
  g.weather.set('fog',0)
  g.step(.1)
  expect(g.journal.extremes).toBe(2)
  for (const kind of ['wind','clear','blizzard','rain'] as const) {
    g.weather.set(kind,0)
    frames(g,60)
  }
  expect(g.journal.extremes).toBe(4)
})

test('reset clears an unresolved result, injury, navigation, equipment damage and director history', () => {
  const g = game()
  g.weather.set('blizzard',0)
  g.step(1)
  g.triggerEvent('compass-drift')
  g.choose(0)
  g.continueEvent()
  g.triggerEvent('rockfall')
  g.choose(2)
  expect(g.motor.injured).toBe(true)
  expect(g.navigation).toBe(30)
  expect(g.journal.entries).toHaveLength(2)
  g.reset(5)
  expect(g.journal).toEqual(new Journal())
  expect(g.session).toEqual(new Session())
  expect(g).toMatchObject({injury:0,navigation:0,event:null,eventResult:null})
  expect(g.motor.injured).toBe(false)
  const fresh = new Expedition(field,5,new EventDirector(events,5))
  expect(g.equipment).toEqual(fresh.equipment)
  for (const run of [g,fresh]) {
    run.session.start()
    run.motor.teleport(1800,60)
    run.triggerEvent()
  }
  expect(g.event).toBe(fresh.event)
})

test('the trail in front of the stele is accessible and requires continuous stationary dwell', () => {
  const g = game()
  expect(Math.hypot(front.x-summit.x,front.z-summit.z)).toBeLessThan(cfg.summitRadius)
  for (const c of obstacles) expect(Math.hypot(front.x-c.x,front.z-c.z)).toBeGreaterThan(c.radius+motion.radius)
  g.motor.teleport(front.x,front.z)
  frames(g,90)
  expect(g.motor.position).toMatchObject({x:front.x,z:front.z})
  expect(g.motor.grounded).toBe(true)
  g.key('KeyW')
  frames(g,10)
  expect(g.motor.speed).toBeGreaterThan(cfg.summitSpeed)
  g.input.clear()
  g.motor.teleport(front.x,front.z)
  frames(g,90)
  expect(g.session.phase).toBe('running')
  g.motor.teleport(1800,60)
  g.step(motion.dt)
  g.motor.teleport(front.x,front.z)
  frames(g,119)
  expect(g.session.phase).toBe('running')
  g.step(motion.dt)
  expect(g.session.outcome).toBe('summit')
  expect(g.triggerEvent()).toBe(false)
})

test('reset clears summit dwell and lethal outcomes take precedence on the last frame', () => {
  const g = game()
  for (const [key,outcome] of [['temperature','hypothermia'],['hydration','dehydration']] as const) {
    g.motor.teleport(front.x,front.z)
    frames(g,100)
    g.reset(12)
    g.session.start()
    g.motor.teleport(front.x,front.z)
    frames(g,119)
    expect(g.session.phase).toBe('running')
    g.motor.survival[key] = key==='temperature' ? 30 : 0
    g.step(motion.dt)
    expect(g.session.outcome).toBe(outcome)
    expect(g.triggerEvent()).toBe(false)
    g.reset(4)
    g.session.start()
  }
})

test('retreat and rescue end only on continue and prevent further cards', () => {
  for (const [id,index,ending] of [['turn-back-call',0,'retreat'],['twisted-ankle',2,'rescue']] as const) {
    const g = game()
    if (ending==='rescue') g.key('KeyC')
    g.triggerEvent(id)
    g.choose(index)
    expect(g.session.phase).toBe('event')
    expect(g.session.outcome).toBeNull()
    g.continueEvent()
    expect(g.session.phase).toBe('ended')
    expect(g.session.outcome).toBe(ending)
    expect(g.triggerEvent(id)).toBe(false)
    g.step(1000)
    expect(g.event).toBeNull()
    expect(g.eventResult).toBeNull()
    expect(g.session.playedSeconds).toBe(0)
    expect(g.journal.entries).toHaveLength(1)
  }
})
