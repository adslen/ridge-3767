import { landmarks, routeYaw, routeZ } from './route'
import type { Circle } from './TerrainField'

export function onTrail(x: number, side: number) {
  const yaw = routeYaw(x)
  return { x: x + Math.cos(yaw)*side, z: routeZ(x)-Math.sin(yaw)*side, yaw }
}

export const gate = [onTrail(7,-2.45),onTrail(7,2.45)]
export const signs = [onTrail(5.5,3.45),onTrail(1197,-3),onTrail(2798,3),onTrail(3800,-3)]
export const tents = [onTrail(1199,6),onTrail(1204,8),onTrail(1208,5)]
export const fire = onTrail(1203,4)
export const tower = onTrail(1805,-5)
export const cairn = onTrail(2802,4)
export const summit = landmarks[4]
export const walls = [onTrail(3802,4),onTrail(3805,-4)]

export const obstacles: Circle[] = []
for (const p of gate) obstacles.push({...p, radius: 0.19})
for (const p of signs) obstacles.push({...p, radius: p===signs[3] ? .86 : .14})
for (const p of tents) obstacles.push({...p, radius: 1.18})
obstacles.push({...tower,radius: 1.55}, {...cairn,radius: 0.85})
for (const p of walls) {
  for (let i = -2; i <= 2; i++) obstacles.push({ x: p.x+i, z: p.z, radius: 0.58 })
}
