import { world } from '../config'

const { seed: worldSeed } = world

export function hash(x: number, z: number, seed = worldSeed) {
  let n = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(z, 0x5bd1e995) ^ seed
  n = Math.imul(n ^ n >>> 16, 0x7feb352d)
  n = Math.imul(n ^ n >>> 15, 0x846ca68b)
  return ((n ^ n >>> 16) >>> 0) / 4294967296
}

export function random(seed: number) {
  let i = 0
  return () => hash(++i, seed)
}

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a: number, b: number, t: number) => a + t * (b - a)
export function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z)
  const u = smooth(0, 1, x - i), v = smooth(0, 1, z - j)
  return 2 * mix(mix(hash(i,j), hash(i+1,j), u), mix(hash(i,j+1), hash(i+1,j+1), u), v) - 1
}

export function fbm(x: number, z: number) {
  return noise(x,z) + 0.48 * noise(2.1*x,2.1*z) + 0.21 * noise(4.4*x,4.4*z)
}

export function ridges(x: number, z: number) {
  let weight = 1, value = 0, amplitude = 1
  for (let i = 0; i < 5; i++) {
    const crest = 1 - Math.abs(noise(x,z))
    const signal = crest * crest * weight
    value += amplitude * signal
    weight = Math.min(1, 2 * signal)
    amplitude *= 0.47
    x = x * 2.07 + 19
    z = z * 2.07 - 11
  }
  return value
}
