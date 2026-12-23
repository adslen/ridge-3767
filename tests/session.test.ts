import { expect, test } from 'vitest'
import { Session } from '../src/Session'
import { Input } from '../src/player/Input'
import { PlayerMotor } from '../src/player/PlayerMotor'
import { TerrainField } from '../src/world/TerrainField'
import { landmarks } from '../src/world/route'

test('only active phases advance play, game time and peak altitude', () => {
  const s = new Session()
  expect(s.phase).toBe('menu')
  expect(s.hour).toBe(8)
  s.startCamp()
  s.pause()
  s.resume()
  s.end('dehydration')
  expect(s.advance(30,3800)).toBe(0)
  expect(s).toEqual(new Session())
  s.start()
  expect(s.advance(300,3000)).toBe(60)
  expect(s.hour).toBe(9)
  s.pause()
  s.start()
  s.startCamp()
  expect(s.advance(300,3800)).toBe(0)
  expect(s.phase).toBe('paused')
  s.resume()
  expect(s.phase).toBe('running')
  s.startCamp()
  expect(s.advance(10,3400)).toBe(60)
  s.pause()
  s.pause()
  s.breakCamp()
  expect(s.advance(500,3900)).toBe(0)
  s.resume()
  expect(s.phase).toBe('camping')
  s.advance(140,3200)
  expect(s.hour).toBe(0)
  expect(s.day).toBe(2)
  s.breakCamp()
  expect(s.phase).toBe('running')
  s.advance(150,2700)
  expect(s.hour).toBe(.5)
  expect(s.survivedMinutes).toBe(990)
  expect(s.playedSeconds).toBe(600)
  expect(s.maxAltitude).toBe(3400)
})

test('an ending freezes the session until reset', () => {
  const s = new Session()
  s.start()
  s.advance(30,2800)
  s.end('hypothermia')
  s.end('dehydration')
  s.pause()
  s.resume()
  s.start()
  s.startCamp()
  expect(s.advance(60,3500)).toBe(0)
  expect(s.phase).toBe('ended')
  expect(s.outcome).toBe('hypothermia')
  expect(s.playedSeconds).toBe(30)
  expect(s.maxAltitude).toBe(2800)
  s.reset()
  expect(s).toEqual(new Session())
  s.start()
  expect(s.phase).toBe('running')
})

test('motor reads live conditions and exposes both refuges', () => {
  const conditions = {rain:1}
  const m = new PlayerMotor(new TerrainField(),undefined,conditions)
  expect(m.refuge).toBe(true)
  m.teleport(landmarks[1].x,landmarks[1].z)
  expect(m.refuge).toBe(true)
  m.teleport(landmarks[2].x,landmarks[2].z)
  expect(m.refuge).toBe(false)
  const input = new Input()
  m.tick(input,0)
  const wet = m.survival.wetness
  expect(wet).toBeGreaterThan(0)
  conditions.rain = 0
  m.tick(input,0)
  expect(m.survival.wetness).toBeLessThan(wet)
})

test('motor reset restores start, survival and the seeded slip sequence', () => {
  const motor = new PlayerMotor(new TerrainField()), input = new Input()
  const start = {...motor.position}
  input.setKey('KeyW',true)
  input.setKey('ShiftLeft',true)
  function traverse() {
    motor.teleport(2800,-140)
    const slips = []
    for (let frame=0;frame<1200;frame++) {
      const slipping = motor.slipping
      motor.tick(input,-Math.PI/2)
      if (!slipping && motor.slipping) slips.push([frame,motor.slipDirection])
    }
    return slips
  }
  const first = traverse()
  expect(first.length).toBeGreaterThan(0)
  motor.survival.hydration = 0
  motor.tick(input,0)
  expect(motor.survival.outcome).toBe('dehydration')
  motor.reset()
  expect(motor.position).toEqual(start)
  expect(motor.previous).toEqual(start)
  expect(motor.velocity).toEqual({x:0,y:0,z:0})
  expect(motor).toMatchObject({distance:0,speed:0,grounded:true,sprinting:false,slipDirection:1,slipTime:0})
  expect(motor.survival).toMatchObject({hydration:100,stamina:100,temperature:36.8,wetness:0,outcome:null})
  expect(traverse()).toEqual(first)
})
