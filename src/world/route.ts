import { world } from '../config'
import { mix } from './noise'

export const altitudeToWorldY = (alt: number) => (alt - world.base) * world.compression
export const worldYToAltitude = (y: number) => y / world.compression + world.base

export const landmarks = [
  { name: '塘口起点', x: 0, z: 0, altitude: 1740 },
  { name: '2800营地', x: 1200, z: -160, altitude: 2800 },
  { name: '导航架', x: 1800, z: 60, altitude: 3400 },
  { name: '石海区', x: 2800, z: -140, altitude: 3480 },
  { name: '拔仙台', x: 3800, z: 80, altitude: 3767 },
]
const stops = landmarks.map(p => [p.x,p.z,p.altitude])
const points = [
  [-400,75,1570], [-110,22,1700], stops[0], [49,-9,1750],
  [170,-60,1835], [360,-42,2040], [650,-168,2300], [905,-110,2540],
  [1130,-158,2760], stops[1], [1270,-146,2840], [1480,-12,3060],
  [1700,48,3330], stops[2], [1960,24,3330], [2180,-60,3520],
  [2310,-44,3460], [2440,-52,3540], [2640,-118,3420], stops[3],
  [2940,-95,3545], [3100,-80,3470], [3290,-110,3640], [3450,-30,3580],
  [3600,69,3700], [3700,85,3720], stops[4], [3990,42,3620], [4300,96,3740],
]

// Monotone Hermite tangents flatten at each summit and saddle.
function spline(column: number) {
  const slopes = points.slice(1).map((p,i) => (p[column]-points[i][column])/(p[0]-points[i][0]))
  const segments = slopes.map((s,i) => {
    const tangent = (other: number) => s * other > 0 ? 2*s*other/(s+other) : 0
    const a = tangent(slopes[i-1]), b = tangent(slopes[i+1])
    return { x: points[i][0], y: points[i][column], width: points[i+1][0]-points[i][0],
      a, b: 3*s-2*a-b, c: a+b-2*s }
  })
  return (x: number) => {
    if (x <= points[0][0]) return points[0][column]
    if (x >= points.at(-1)![0]) return points.at(-1)![column]
    let lo = 0, hi = segments.length
    while (hi-lo > 1) {
      const mid = (lo+hi) >> 1
      if (x < segments[mid].x) hi = mid
      else lo = mid
    }
    const p = segments[lo], t = (x-p.x)/p.width
    return p.y + (x-p.x)*(p.a+t*(p.b+t*p.c))
  }
}
export const routeZ = spline(1)
const altitude = spline(2)
export const routeY = (x: number) => altitudeToWorldY(altitude(x))
export const routeYaw = (x: number) => Math.atan2(-1, (routeZ(x-1)-routeZ(x+1))/2)
export function trailDistance(x: number, z: number) {
  const dz = z-routeZ(x)
  const tangent = (routeZ(x+1)-routeZ(x-1))/2
  return Math.hypot(dz / Math.sqrt(1+tangent*tangent), Math.max(0,-x,x-3800))
}

// Fixed overlapping kernels keep the ridge continuous even across the inside of bends.
export function ridgeHeight(x: number, z: number, distance: number) {
  const y = routeY(x)
  if (distance <= world.corridor) return y
  const span = Math.min(180, distance*0.65)
  let sum = 0, weight = 0
  for (let i = -2; i <= 2; i++) {
    const u = i*span*0.5, v = z-routeZ(x+u)
    const w = 1/(1+(u*u+v*v)/(span*span))
    sum += routeY(x+u)*w*w
    weight += w*w
  }
  return mix(y, sum/weight, Math.min(1, (distance-world.corridor)/80))
}
