import type { Boulder } from './TerrainField'

// Each pair of rings describes the fracture line and the inset crown.
export const rockShapes = [
  [
    [-1,.75,-.72],[.56,.39,-.81],[1,.7,-.46],[.95,.42,.45],[-.54,.81,.84],[-1,.54,.39],
    [-.94,1,-.63],[.52,.85,-.57],[.91,.87,-.35],[.74,1,.41],[-.49,1,.76],[-.85,.92,.33],
  ],[
    [-.96,.84,-.38],[-.61,.65,-1],[.74,.06,-.62],[1,-.28,.26],[.13,.11,.93],[-.86,.68,.71],
    [-.84,1,-.35],[-.47,.94,-.76],[.66,.22,-.5],[.9,-.08,.21],[.03,.43,.66],[-.79,.9,.65],
  ],[
    [-1,.76,-.86],[.42,.69,-1],[.98,.42,-.46],[.92,.71,.82],[-.54,.44,1],[-.97,.25,.58],
    [-.9,.94,-.79],[.36,1,-.92],[.69,.89,-.33],[.81,.82,.77],[-.44,.9,.73],[-.85,.74,.24],
  ],[
    [-.97,.35,-.23],[-.51,.51,-.94],[.65,.26,-.77],[1,.62,.12],[.39,.31,1],[-.76,.56,.78],
    [-.68,.63,-.19],[-.47,.79,-.76],[.54,.69,-.48],[.89,.78,.06],[.17,.71,.73],[-.64,.66,.66],
  ],[
    [-.12,.16,-.64],[.42,.58,-.46],[.58,.36,.22],[.08,.08,.56],[-.44,.41,.42],[-.57,.72,-.32],
    [-.04,.4,-.45],[.29,.86,-.34],[.41,.71,.11],[.06,.28,.32],[-.24,.91,.29],[-.41,1,-.3],
  ],
].map(rings => [...rings.slice(0,6).map(([x,,z]) => [x*.91,-1,z*.91]), ...rings])

export const rockBound = Math.max(...rockShapes.flat().map(p => Math.hypot(...p)))
export const rockFaces = [
  12,14,13, 12,15,14, 12,16,15, 12,17,16,
  0,1,2, 0,2,3, 0,3,4, 0,4,5,
]
for (let i=0;i<12;i++) {
  const j = i%6===5 ? i-5 : i+1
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
