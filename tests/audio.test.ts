import { expect, test } from 'vitest'
import { Ambience, ambienceLevels } from '../src/audio/Ambience'
import { weather } from '../src/config'

const active = {camping:false,muted:false,active:true}
const storm = {...weather.targets.rain,rain:.5,snow:.5}

test('wind grows louder and higher with speed independent of precipitation', () => {
  let last = ambienceLevels({...storm,wind:0},active)
  expect(last.windGain).toBe(0)
  for (let wind=1;wind<=25;wind++) {
    const next = ambienceLevels({...storm,wind},active)
    expect(next.windGain).toBeGreaterThan(last.windGain)
    expect(next.windHz).toBeGreaterThan(last.windHz)
    expect(next.rainGain).toBe(last.rainGain)
    expect(next.snowGain).toBe(last.snowGain)
    last = next
  }
})

test('camping muffles all three chains, pause and mute silence them', () => {
  const outside = ambienceLevels(storm,active)
  const inside = ambienceLevels(storm,{...active,camping:true})
  expect(inside.cutoff).toBeLessThan(outside.cutoff)
  for (const gain of ['windGain','rainGain','snowGain'] as const) {
    expect(inside[gain]).toBeGreaterThan(0)
    expect(inside[gain]).toBeLessThan(outside[gain])
    expect(ambienceLevels(storm,{...active,muted:true})[gain]).toBe(0)
    expect(ambienceLevels(storm,{...active,active:false})[gain]).toBe(0)
  }
  expect(ambienceLevels(weather.targets.clear,active).rainGain).toBe(0)
  expect(ambienceLevels(weather.targets.rain,active).snowGain).toBe(0)
})

test('ambience works as a no-op without Web Audio', () => {
  const sound = new Ambience()
  sound.update(storm,active)
  sound.start()
  sound.update(storm,active)
  sound.update(storm,{...active,active:false})
})
