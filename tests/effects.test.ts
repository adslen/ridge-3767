import { expect, test } from 'vitest'
import { Expedition } from '../src/Expedition'
import { events as cfg, gear, motion, needs, weather } from '../src/config'
import { EventDirector } from '../src/events/EventDirector'
import { available } from '../src/events/effects'
import { events, type Effects } from '../src/events/types'
import { Equipment } from '../src/survival/Equipment'
import { SurvivalModel } from '../src/survival/SurvivalModel'
import { TerrainField } from '../src/world/TerrainField'

const field = new TerrainField()

function game() {
  const g = new Expedition(field,7,new EventDirector(events,7))
  g.session.start()
  return g
}

function resolve(effects: Effects, setup: (g: Expedition) => void) {
  const event = {...events[0],options:[{label:'测试',result:'',effects}]}
  const g = new Expedition(field,1,new EventDirector([event],1))
  g.session.start()
  setup(g)
  g.triggerEvent()
  g.choose(0)
  const changes = Object.fromEntries(g.eventResult!.deltas.map(d => [d.label,d.value]))
  return {s:g.motor.survival,e:g.equipment,changes}
}

test('vital deltas use real clamped values and stamina exhaustion', () => {
  const {s,changes} = resolve({stamina:'-heavy',hydration:'-medium',temperature:'-heavy',wetness:'+heavy'},g => {
    Object.assign(g.motor.survival,{stamina:9,hydration:7,temperature:31,wetness:90})
  })
  expect(s).toMatchObject({temperature:30.6,hydration:4,wetness:100,stamina:0,canSprint:false,outcome:null})
  expect(changes).toEqual({体力:-9,水分:-3,体温:expect.closeTo(-.4),潮湿:10})
  const low = resolve({temperature:'-light',hydration:'-heavy'},g => {
    Object.assign(g.motor.survival,{temperature:30.1,hydration:2,stamina:30})
  })
  expect(low.s).toMatchObject({temperature:30.1,hydration:2})
  expect(low.changes).toEqual({体温:0,水分:0})
})

test('restoration obeys maxima and hydration-dependent stamina ceiling', () => {
  const {s,changes} = resolve({temperature:'+medium',hydration:'+heavy',wetness:'-medium',stamina:'+heavy'},g => {
    g.motor.survival.spend(100)
    Object.assign(g.motor.survival,{hydration:98,wetness:6,temperature:38.9})
  })
  expect(s).toMatchObject({temperature:needs.maximum,stamina:35,canSprint:true,wetness:0,hydration:100})
  expect(changes).toEqual({体力:35,水分:2,体温:expect.closeTo(.1),潮湿:-6})
  const dry = resolve({stamina:'+heavy'},g => Object.assign(g.motor.survival,{stamina:55,hydration:5}))
  expect(dry.s.stamina).toBe(dry.s.ceiling)
  expect(dry.changes.体力).toBeCloseTo(dry.s.ceiling-55)
})

test('found gels exceed starting stock, flask, battery and gear clamp in both directions', () => {
  const {e,changes} = resolve({flask:2,gel:1,shell:'+medium',down:'-heavy',tent:'-light',battery:'-heavy'},g => {
    Object.assign(g.equipment,{flask:gear.flask-1,shellCondition:95,downCondition:20,battery:40})
  })
  expect(e).toMatchObject({flask:gear.flask,gel:gear.gel+1,shellCondition:100,downCondition:0,tentCondition:90,battery:0})
  expect(changes).toEqual({水壶:1,能量胶:1,冲锋衣:5,羽绒服:-20,帐篷:-10,头灯电量:-40})
  const next = resolve({flask:-2,gel:-2,shell:'-medium',down:'+light',tent:'+heavy',battery:'+medium'},g => {
    Object.assign(g.equipment,{flask:1,gel:1,battery:80,tentCondition:62,downCondition:75})
  })
  expect(next.changes).toEqual({水壶:-1,能量胶:-1,冲锋衣:-25,羽绒服:10,帐篷:38,头灯电量:20})
})

test('requirements refuse missing items and damaged gear without consuming the choice', () => {
  const e = new Equipment(), option = events[0].options[0]
  const requirements = [{flask:2},{gel:2},{battery:true},{shell:true},{down:true},{tent:true}] as const
  for (const requires of requirements) expect(available({...option,requires},e)).toBeNull()
  Object.assign(e,{flask:1,gel:1,battery:0,shellCondition:0,downCondition:0,tentCondition:cfg.minTent-1})
  for (const requires of requirements) expect(available({...option,requires},e)).toBeTruthy()
  const g = game()
  g.equipment.gel = 0
  g.triggerEvent('cold-stranger')
  expect(available(g.event!.options[0],g.equipment)).toBe('能量胶不足')
  g.choose(-1)
  g.choose(0)
  expect(g.eventResult).toBeNull()
  expect(g.journal.entries).toHaveLength(0)
  expect(g.equipment.flask).toBe(gear.flask)
  g.choose(2)
  expect(g.eventResult?.option).toBe(g.event!.options[2])
})

test('a skip ages existing statuses, starts new ones at full length and updates sky and weather', () => {
  const g = game()
  g.hourOffset = 10.5
  g.updateLight()
  expect(g.light.sun).toBe(1)
  g.triggerEvent('twisted-ankle')
  g.choose(1)
  g.continueEvent()
  expect(g.injury).toBe(75)
  g.weather.set('fog',15)
  g.triggerEvent('compass-drift')
  g.choose(1)
  expect(g.session.survivedMinutes).toBe(45)
  expect(g.session.playedSeconds).toBe(0)
  expect(g.light.sun).toBeLessThan(.5)
  expect(g.journal.extremes).toBeGreaterThanOrEqual(1)
  expect(g.weather.progress).toBeGreaterThan(0)
  expect(g.injury).toBe(30)
  expect(g.navigation).toBe(15)
  expect(g.eventResult?.deltas).toEqual(expect.arrayContaining([
    {label:'时间',value:45},{label:'导航失灵',value:15},{label:'头灯电量',value:-12},
  ]))
  g.continueEvent()
  g.triggerEvent('missed-cairn')
  g.choose(1)
  expect(g.injury).toBe(0)
  expect(g.navigation).toBe(0)
  expect(g.weather.kind).toBe('wind')
  expect(g.weather.progress).toBe(0)
  expect(g.eventResult?.deltas).toContainEqual({label:'天气',value:'大风'})
})

test('injury reduces walking speed, blocks sprint, expires faster in camp', () => {
  const g = game(), healthy = game()
  g.triggerEvent('twisted-ankle')
  g.choose(0)
  expect(g.eventResult?.deltas).toContainEqual({label:'受伤',value:20})
  g.continueEvent()
  g.key('ShiftLeft')
  for (const run of [g,healthy]) {
    run.key('KeyW')
    for (let i=0;i<30;i++) run.step(motion.dt)
  }
  expect(g.motor.sprinting).toBe(false)
  expect(g.motor.speed/healthy.motor.speed).toBeCloseTo(cfg.injuryPace,1)
  expect(g.injury).toBeCloseTo(19.9)
  g.motor.teleport(1800,60)
  g.key('KeyC')
  g.step(3)
  expect(g.injury).toBeCloseTo(1.9)
  g.step(1)
  expect(g.injury).toBe(0)
  g.key('KeyC')
  g.key('KeyW')
  g.key('ShiftLeft')
  g.step(motion.dt)
  expect(g.motor.sprinting).toBe(true)
})

test('damage reduces rain, wind and down protection while intact gear is identical', () => {
  function exposed(condition?: number) {
    const s = new SurvivalModel()
    s.update(30,3400,0,0,false,false,{...weather.targets.rain,shell:true,down:true,
      shellCondition:condition,downCondition:condition})
    return s
  }
  const intact = exposed(), worn = exposed(.5), broken = exposed(0)
  expect(exposed(1)).toEqual(intact)
  expect(worn.wetness).toBeGreaterThan(intact.wetness)
  expect(worn.wetness).toBeLessThan(broken.wetness)
  expect(worn.temperature).toBeGreaterThan(broken.temperature)
  expect(worn.temperature).toBeLessThan(intact.temperature)
  const g = game()
  g.key('Digit1')
  g.key('Digit2')
  g.equipment.shellCondition = 30
  g.equipment.downCondition = 65
  g.weather.set('blizzard',0)
  g.step(5)
  expect(g.motor.conditions).toMatchObject({shellCondition:.3,downCondition:.65})
})

test('fixed steps expire navigation and switch off a depleted lamp on the boundary frame', () => {
  const g = game()
  g.triggerEvent('compass-drift')
  g.choose(1)
  g.continueEvent()
  g.motor.teleport(1800,60)
  g.key('KeyC')
  g.key('KeyF')
  g.equipment.battery = 100*15/(60*cfg.batteryHours)
  for (let i=0;i<149;i++) g.step(motion.dt)
  expect(g.navigation).toBeCloseTo(.1)
  expect(g.headlamp).toBe(true)
  g.step(motion.dt)
  expect(g.navigation).toBe(0)
  expect(g.headlamp).toBe(false)
  expect(g.takeCue()).toBe('头灯电量耗尽')
})

test('the headlamp drains by game minutes including cold, camp and skipped time', () => {
  const g = game()
  g.step(10)
  expect(g.equipment.battery).toBe(100)
  g.key('KeyF')
  g.step(5)
  const perMinute = 100/(cfg.batteryHours*60)
  expect(g.equipment.battery).toBeCloseTo(100-perMinute)
  g.motor.survival.temperature = 34
  g.step(5)
  expect(g.equipment.battery).toBeCloseTo(100-perMinute*(1+cfg.coldMultiplier))
  g.motor.survival.temperature = 36
  g.motor.teleport(1800,60)
  g.key('KeyC')
  const before = g.equipment.battery
  g.step(1)
  expect(g.equipment.battery).toBeCloseTo(before-6*perMinute)
  g.triggerEvent('abandoned-pack')
  g.choose(0)
  expect(g.equipment.battery).toBeCloseTo(before-21*perMinute)
})

test('low battery warns once, depletion switches off and forbids relighting', () => {
  const g = game()
  g.key('KeyF')
  g.equipment.battery = cfg.lowBattery+.01
  g.step(1)
  expect(g.takeCue()).toBe('头灯电量不足')
  g.step(1)
  expect(g.takeCue()).toBe('')
  g.equipment.battery = .01
  g.step(1)
  expect(g.takeCue()).toBe('头灯电量耗尽')
  expect(g.headlamp).toBe(false)
  expect(g.equipment.battery).toBe(0)
  g.key('KeyF')
  expect(g.takeCue()).toBe('头灯电量耗尽')
  expect(g.headlamp).toBe(false)
  g.equipment.battery = 40
  g.key('KeyF')
  g.triggerEvent('battery-cold')
  g.choose(1)
  expect(g.headlamp).toBe(false)
  expect(g.takeCue()).toBe('头灯电量耗尽')
})

test('camp resumes unless explicitly abandoned or damaged beyond use', () => {
  for (const [condition,index,stays] of [[40,0,true],[39,0,false],[100,2,false]] as const) {
    const g = game()
    g.motor.teleport(1800,60)
    g.equipment.tentCondition = condition
    g.key('KeyC')
    expect(g.camping).toBe(true)
    g.triggerEvent('tent-collapse')
    g.choose(index)
    expect(g.session.phase).toBe('event')
    g.continueEvent()
    expect(g.camping).toBe(stays)
    if (condition===39) {
      g.key('KeyC')
      expect(g.takeCue()).toBe('帐篷损坏，无法搭建')
      expect(g.camping).toBe(false)
    }
  }
})
