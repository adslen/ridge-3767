import { expect, test } from 'vitest'
import { Resolution } from '../src/Resolution'
import { resolution } from '../src/config'

test('only sustained active frame pressure reduces the scale, with a cooldown between steps', () => {
  const r = new Resolution()
  for (let i=0;i<200;i++) {
    r.sample(32,false)
    r.sample(2000,true)
  }
  expect(r.sample(32,true)).toBe(false)
  expect(r.scale).toBe(1)
  for (let i=1;i<Math.ceil(resolution.cooldownMs/32);i++) r.sample(32,true)
  expect(r.scale).toBeCloseTo(1-resolution.step)
  for (let i=0;i<10;i++) expect(r.sample(32,true)).toBe(false)
  for (let i=0;i<500;i++) r.sample(32,true)
  expect(r.scale).toBe(.65)
})

test('smoothing and hysteresis hold a steady scale, headroom recovers it, overrides lock it', () => {
  const r = new Resolution()
  r.set(.8)
  for (let i=0;i<300;i++) r.sample(30,true)
  expect(r.scale).toBe(.8)
  r.set(null)
  for (let i=0;i<300;i++) r.sample(i%2 ? 15 : 23,true)
  expect(r.scale).toBe(.8)
  for (let i=0;i<600;i++) r.sample(1000/60,true)
  expect(r.scale).toBe(1)
})

test('profiling can force half resolution and returning to adaptive restores its lower bound', () => {
  const r = new Resolution()
  r.set(.5)
  for (let i=0;i<200;i++) r.sample(16,true)
  expect(r.scale).toBe(.5)
  r.set(null)
  expect(r.scale).toBe(.65)
})
