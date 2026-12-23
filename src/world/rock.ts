import type { Boulder } from './TerrainField'

// Six uneven rim points (x, height, z). Alternate corners break away from the crown.
const rims = [
  [[-1,1,-.86],[.52,.58,-1],[1,1,-.38],[.91,.79,1],[-.48,1,1],[-1,.64,.48]],
  [[-.91,.76,-.42],[-.56,.43,-1],[.83,1,-.93],[1,.51,.36],[.14,.93,1],[-1,.62,.78]],
  [[-1,.93,-.61],[-.34,.67,-1],[1,.81,-.84],[.82,.36,.63],[.49,1,1],[-.86,.5,.91]],
]

export const rockShapes = rims.map(rim => [
  ...rim.map(([x,,z]) => [x,-1,z]), ...rim,
])

export const rockBound = Math.sqrt(3)
export const rockFaces = [
  6,10,8, 6,8,7, 8,10,9, 10,6,11,
  0,1,2, 0,2,3, 0,3,4, 0,4,5,
]
for (let i=0;i<6;i++) {
  const j = (i+1)%6
  rockFaces.push(i,i+6,j, j,i+6,j+6)
}

// Yaw around world Y after tilting around local X. The same column-major
// transform feeds the instance buffer and the motor's vertical ray.
export function rockMatrix(b: Boulder, m: number[]) {
  const c = Math.cos(b.rotation), s = Math.sin(b.rotation)
  const ct = Math.cos(b.tilt ?? 0), st = Math.sin(b.tilt ?? 0)
  m[0] = c*b.rx; m[1] = 0; m[2] = -s*b.rx; m[3] = 0
  m[4] = s*st*b.ry; m[5] = ct*b.ry; m[6] = c*st*b.ry; m[7] = 0
  m[8] = s*ct*b.rz; m[9] = -st*b.rz; m[10] = c*ct*b.rz; m[11] = 0
  m[12] = b.x; m[13] = b.y; m[14] = b.z; m[15] = 1
}

export class RockContact {
  private matrix: number[] = []
  private vertices = rockShapes[0].map(() => ({x:0,y:0,z:0}))
  private cuts = [{x:0,y:0,z:0},{x:0,y:0,z:0}]
  private count = 0
  height = 0
  distance = 0
  nx = 0
  nz = 0

  sample(rock: Boulder, x: number, z: number, reach = Infinity) {
    const m = this.matrix, vertices = this.vertices
    rockMatrix(rock,m)
    const shape = rockShapes[rock.variant ?? 0]
    for (let i=0;i<shape.length;i++) {
      const u = shape[i][0], v = shape[i][1], w = shape[i][2], p = vertices[i]
      p.x = m[0]*u+m[4]*v+m[8]*w+rock.x-x
      p.y = m[5]*v+m[9]*w+rock.y
      p.z = m[2]*u+m[6]*v+m[10]*w+rock.z-z
    }
    this.distance = Infinity
    this.height = -Infinity
    for (let i=0;i<rockFaces.length;i+=3) {
      const a = vertices[rockFaces[i]], b = vertices[rockFaces[i+1]], c = vertices[rockFaces[i+2]]
      const u = b.z*c.x-b.x*c.z, v = c.z*a.x-c.x*a.z, w = a.z*b.x-a.x*b.z
      const area = u+v+w
      if (area<=0) continue
      if (u>=0 && v>=0 && w>=0) {
        const y = (u*a.y+v*b.y+w*c.y)/area
        this.height = Math.max(this.height,y)
        if (y>reach) {
          this.distance = 0
          return
        }
      }
      if (Math.max(a.y,b.y,c.y)<=reach) continue
      // Clip at step height so the buried foot of an inclined wall cannot act as a ramp.
      this.count = 0
      this.clip(a,b,reach)
      this.clip(b,c,reach)
      this.clip(c,a,reach)
      if (this.count===2) this.edge(this.cuts[0],this.cuts[1])
    }
  }

  private clip(a: Point,b: Point,reach: number) {
    if (a.y<=reach && b.y<=reach) return
    if (a.y>reach && b.y>reach) return this.edge(a,b)
    const p = this.cuts[this.count++], t = (reach-a.y)/(b.y-a.y)
    p.x = a.x+t*(b.x-a.x)
    p.z = a.z+t*(b.z-a.z)
    this.edge(p,a.y>reach ? a : b)
  }

  private edge(a: Point,b: Point) {
    const dx = b.x-a.x, dz = b.z-a.z
    const t = Math.max(0,Math.min(1,-(a.x*dx+a.z*dz)/(dx*dx+dz*dz || 1)))
    const x = a.x+t*dx, z = a.z+t*dz
    const d = Math.sqrt(x*x+z*z)
    if (d>=this.distance) return
    this.distance = d
    if (d===0) return
    this.nx = -x/d
    this.nz = -z/d
  }
}

interface Point { x: number; y: number; z: number }
