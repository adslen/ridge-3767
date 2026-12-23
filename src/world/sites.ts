import { world } from '../config'
import { landmarks, routeYaw, routeZ } from './route'
import type { Circle } from './TerrainField'

export function onTrail(x: number, side: number) {
  const yaw = routeYaw(x)
  return { x: x + Math.cos(yaw)*side, z: routeZ(x)-Math.sin(yaw)*side, yaw }
}

export const gate = [onTrail(7,-2.45),onTrail(7,2.45)]
export const signs = [onTrail(5,3.45),onTrail(1197,-3),onTrail(2798,3),onTrail(3800,-3.8)]
export const tents = [onTrail(1199,5.4),onTrail(1204,6.9),onTrail(1208,4.5)]
export const fire = onTrail(1203,3.1)
export const barrel = onTrail(1206,2.7), crate = onTrail(1201,3.5)
export const tower = onTrail(1805,-5)
export const tripod = [0,1,2].map(i => {
  const a = i*2*Math.PI/3+.22
  const radial = (r: number) => ({x:tower.x+r*Math.cos(a),z:tower.z+r*Math.sin(a)})
  return {foot:radial(1.64),anchor:radial(3.53)}
})
export const cairn = onTrail(2802,2.55)
export const blocks = [
  {...onTrail(2797,-4.6),radius:.89,height:2.1}, {...onTrail(2801,-3.7),radius:.77,height:2.68},
  {...onTrail(2803,-5.2),radius:.68,height:1.56}, {...onTrail(2806,4.9),radius:1.12,height:2.36},
]
export const summit = landmarks[4]
export const walls = [onTrail(3802,4),onTrail(3805,-4)]
export const poles = [onTrail(3796,5.8),onTrail(3804,6.2)]
export const shrine = [[3796,3,.85],[3797,4.6,1.32],[3797.6,2.7,.68],[3799,3.6,1.05],[3799,5.4,.62]]
  .map(([x,side,size]) => ({...onTrail(x,side),size}))

export const markers: ReturnType<typeof onTrail>[] = []
let distance = 0
for (let x=1;x<3800;x++) {
  distance+=Math.hypot(1,routeZ(x)-routeZ(x-1))
  if (distance<world.cairnSpacing) continue
  distance-=world.cairnSpacing
  if (landmarks.every(p => Math.abs(p.x-x)>18)) markers.push(onTrail(x,-2.15))
}

export const obstacles: Circle[] = [
  ...blocks, {...tower,radius:1.55}, {...cairn,radius:.92}, {...fire,radius:.69},
  {...barrel,radius:.46}, {...crate,radius:.43},
]
for (const p of gate) obstacles.push({...p,radius:.42})
for (const p of signs) obstacles.push({...p,radius:p===signs[3] ? 1.55 : .18})
for (const p of tents) obstacles.push({...p,radius:p===tents[2] ? 1.12 : 1.46})
for (const {foot,anchor} of tripod) obstacles.push({...foot,radius:.43},{...anchor,radius:.23})
for (const p of poles) obstacles.push({...p,radius:.17})
for (const p of shrine) obstacles.push({...p,radius:p.size*.51})
for (const p of markers) obstacles.push({...p,radius:.48})
for (const p of walls) {
  for (let i = -2; i <= 2; i++) obstacles.push({ x: p.x+i, z: p.z, radius: 0.58 })
}
