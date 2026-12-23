import { expect, test } from 'vitest'
import { quality, weather } from '../src/config'
import { daylight } from '../src/weather/daylight'
import { fogDensity, kinds, Weather, weights, type WeatherKind } from '../src/weather/Weather'

test('the opening stays clear, then distinct targets hold for 25–60 game minutes', () => {
  const w = new Weather(1)
  expect(fogDensity(w.state.visibility)).toBeCloseTo(quality.fog,12)
  w.update(119,23.8,3600,14)
  expect(w.kind).toBe('clear')
  w.update(1,.2,3600,14)
  expect(w.kind).not.toBe('clear')
  expect(w.progress).toBeCloseTo(0,12)
  for (let n=0;n<20;n++) {
    const kind = w.kind
    w.update(25,5,3600,14)
    expect(w.progress).toBe(1)
    let minutes = 0
    while (kind===w.kind && minutes<=60) {
      w.update(5,1,3600,14)
      minutes++
    }
    expect(minutes).toBeGreaterThanOrEqual(25)
    expect(minutes).toBeLessThanOrEqual(60)
  }
})

test('seed and reset reproduce targets, holds, visibility and gusts in place', () => {
  function sequence(w: Weather) {
    const samples = []
    for (let i=0;i<180;i++) {
      w.update(30,6,3500,15)
      samples.push([w.kind,w.progress,w.state.visibility,w.state.wind])
    }
    return samples
  }
  const w = new Weather(17), state = w.state, first = sequence(w)
  expect(sequence(new Weather(17))).toEqual(first)
  expect(sequence(new Weather(18))).not.toEqual(first)
  w.reset(17)
  expect(w.state).toBe(state)
  expect(w.state).toEqual(weather.targets.clear)
  expect(sequence(w)).toEqual(first)
})

test('altitude and afternoon weights affect long-run weather shares', () => {
  function share(kind: WeatherKind, altitude: number, hour: number) {
    const w = new Weather(3767)
    let hits = 0
    for (let i=0;i<12000;i++) {
      w.update(30,6,altitude,hour)
      if (w.kind===kind) hits++
    }
    return hits/12000
  }
  for (const k of kinds) expect(weights(k,3600,15)[k]).toBe(0)
  expect(weights('clear',3600,9).wind).toBeGreaterThan(weights('clear',2700,9).wind)
  const low = share('blizzard',2000,8), mid = share('blizzard',2700,8)
  expect(low).toBe(0)
  expect(mid).toBeGreaterThan(low)
  expect(share('blizzard',3600,8)).toBeGreaterThan(mid)
  expect(share('fog',3400,15)).toBeGreaterThan(share('fog',3400,9))
})

test('log visibility and all other fields stay continuous through interruptions', () => {
  const w = new Weather(23), state = w.state
  w.set('rain')
  w.update(12.5,2.5,3000,12)
  expect(state.visibility).toBeCloseTo(Math.sqrt(weather.targets.clear.visibility*120),8)
  let logStep = 0, windStep = 0, chillStep = 0, fractionStep = 0
  for (const kind of ['blizzard','clear','fog','wind','rain'] as const) {
    const prev = {...state}
    w.set(kind)
    expect(state).toEqual(prev)
    const steps = kind==='clear' ? 170 : 500
    for (let i=0;i<steps;i++) {
      w.update(.05,.01,3000,12)
      logStep = Math.max(logStep,Math.abs(Math.log(state.visibility/prev.visibility)))
      windStep = Math.max(windStep,Math.abs(state.wind-prev.wind))
      chillStep = Math.max(chillStep,Math.abs(state.chill-prev.chill))
      for (const key of ['rain','snow','overcast'] as const)
        fractionStep = Math.max(fractionStep,Math.abs(state[key]-prev[key]))
      Object.assign(prev,state)
    }
  }
  expect(logStep).toBeLessThan(.026)
  expect(windStep).toBeLessThan(.15)
  expect(chillStep).toBeLessThan(.04)
  expect(fractionStep).toBeLessThan(.004)
  expect(w.progress).toBe(1)
})

test('manual cycle, breathing visibility and smooth gusts at full strength', () => {
  const w = new Weather(2)
  for (const kind of [...kinds.slice(1),'clear']) {
    w.next(0)
    expect(w.kind).toBe(kind)
    expect(w.progress).toBe(1)
    const {wind,chill,rain,snow,overcast} = weather.targets[w.kind]
    expect(w.state).toMatchObject({chill,rain,snow,overcast})
    let min = Infinity, max = 0, gust = 0
    for (let i=0;i<600;i++) {
      w.update(.1,.02,3200,9)
      min = Math.min(min,w.state.visibility)
      max = Math.max(max,w.state.visibility)
      gust = Math.max(gust,Math.abs(w.state.wind-wind))
    }
    expect(gust).toBeGreaterThan(0)
    expect(gust).toBeLessThan(wind*.13)
    if (kind==='fog' || kind==='blizzard') {
      const [lo,hi] = kind==='fog' ? [8,15] : [5,7.9]
      expect(min).toBeGreaterThanOrEqual(lo)
      expect(min).toBeCloseTo(lo,2)
      expect(max).toBeLessThanOrEqual(hi)
      expect(max).toBeCloseTo(hi,2)
    } else expect(min).toBe(weather.targets[w.kind].visibility)
  }
})

test('camp-scaled seconds cross holds and transitions like normal simulation', () => {
  const a = new Weather(32), b = new Weather(32)
  a.update(900,180,3200,12)
  for (let i=0;i<180;i++) b.update(5,1,3200,12)
  expect(a.kind).toBe(b.kind)
  expect(a.progress).toBeCloseTo(b.progress)
  expect(a.state.wind).toBeCloseTo(b.state.wind)
  expect(a.state.visibility).toBeCloseTo(b.state.visibility)
})

test('daylight reuses the output, with symmetric twilight and moonlit midnight', () => {
  const out = {sun:0,ambient:0,warmth:0,chill:0}
  const night = {...daylight(0,out)}
  expect(night.sun).toBe(0)
  expect(night.ambient).toBeGreaterThan(0)
  expect(night.ambient).toBeLessThan(.2)
  expect(night.chill).toBeGreaterThan(0)
  for (const h of [5.5,19.75,23.999]) expect(daylight(h,out)).toEqual(night)
  for (const h of [6.75,12,18.5]) {
    expect(daylight(h,out)).toBe(out)
    expect(out).toEqual({sun:1,ambient:1,warmth:0,chill:0})
  }
  for (const h of [6.125,19.125]) {
    expect(daylight(h,out)).toMatchObject({sun:.5,warmth:1})
    expect(out.chill).toBeCloseTo(night.chill/2)
  }
})
