import {
  BufferGeometry, Color, DoubleSide, ExtrudeGeometry, Float32BufferAttribute,
  MeshLambertMaterial, Shape, Vector3,
} from 'three'
import { random, smooth } from './noise'
import { tents } from './sites'
import type { TerrainField } from './TerrainField'

export function angleIron() {
  const section = new Shape()
  section.moveTo(-.5,-.5)
  for (const [x,y] of [[.5,-.5],[.5,-.37],[-.37,-.37],[-.37,.5],[-.5,.5]]) section.lineTo(x,y)
  return new ExtrudeGeometry(section,{depth:1,bevelEnabled:false}).translate(0,0,-.5).rotateX(-Math.PI/2)
}

function facets(points: number[][],indices: number[]) {
  const geo = new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(points.flat(),3))
  geo.setIndex(indices)
  const flat = geo.toNonIndexed()
  flat.computeVertexNormals()
  return flat
}

export function quartz() {
  return facets([[-1,0,-.7],[.6,0,-1],[1,0,.42],[-.36,0,1],[-.82,.38,.43],[.22,1,-.1]],
    [0,1,2, 0,2,3, 0,5,1, 1,5,2, 2,5,3, 3,5,4, 4,5,0, 0,3,4])
}

export function slab() {
  const rim = [[-1,-.53],[-.12,-1],[1,-.6],[.78,.79],[-.65,1]]
  const base = rim.map(([x,z]) => [x,-1,z])
  const top = rim.map(([x,z],i) => [x*.91,[1,.59,.96,.8,1][i],z*.94])
  const faces = [0,1,2, 0,2,3, 0,3,4, 5,7,6, 5,8,7, 5,9,8]
  for (let i=0;i<5;i++) {
    const j = (i+1)%5
    faces.push(i,i+5,j,j,i+5,j+5)
  }
  return facets([...base,...top],faces)
}

export function stele() {
  const rim = [[-1,-.68,.82],[-.65,-1,1],[.83,-1,.94],[1,-.73,.76],
    [1,.66,.69],[.89,1,.88],[-.76,1,.97],[-1,.65,.91]]
  const base = rim.map(([x,z]) => [x,-1,z])
  const shoulder = rim.map(([x,z]) => [x*.86,.64,z])
  const crown = rim.map(([x,z,y]) => [x*(y>.9 ? .8 : .84),y,z*.8])
  const faces = []
  for (let i=0;i<8;i++) {
    const j = (i+1)%8
    for (const k of [0,8]) faces.push(k+i,k+i+8,k+j,k+j,k+i+8,k+j+8)
    faces.push(i,j,24,i+16,25,j+16)
  }
  return facets([...base,...shoulder,...crown,[0,-1,0],[.32,.94,0]],faces)
}

class Cloth {
  private vertices: number[] = []
  private colors: number[] = []
  private flutter: number[] = []

  panel(tint: number,points: Vector3[],loose = 0) {
    const color = new Color(tint)
    for (let i=2;i<points.length;i++) for (const j of [0,i-1,i]) {
      const p = points[j]
      this.vertices.push(p.x,p.y,p.z)
      this.colors.push(color.r,color.g,color.b)
      this.flutter.push(j<2 ? 0 : loose)
    }
  }

  geometry(field?: TerrainField) {
    const geo = new BufferGeometry()
    if (field) {
      const soil = new Color(0x514638), color = new Color()
      for (let i=0;i<this.vertices.length;i+=3) {
        const h = this.vertices[i+1]-field.groundHeight(this.vertices[i],this.vertices[i+2])
        color.fromArray(this.colors,i).lerp(soil,.58*smooth(.4,0,h)).toArray(this.colors,i)
      }
    }
    geo.setAttribute('position',new Float32BufferAttribute(this.vertices,3))
    geo.setAttribute('color',new Float32BufferAttribute(this.colors,3))
    geo.setAttribute('flutter',new Float32BufferAttribute(this.flutter,1))
    geo.computeVertexNormals()
    return geo
  }
}

export function nylon() {
  const cloth = new MeshLambertMaterial({side:DoubleSide,vertexColors:true})
  const time = {value:0}
  cloth.onBeforeRender = () => { time.value = performance.now()*.006 }
  cloth.onBeforeCompile = shader => {
    shader.uniforms.gust = time
    shader.vertexShader = 'attribute float flutter; uniform float gust;\n'+shader.vertexShader
      .replace('#include <project_vertex>',`
        float phase = gust + position.x*5. + position.y*3.;
        #ifdef USE_INSTANCING
          phase += instanceMatrix[3].x;
        #endif
        transformed.z += flutter*sin(phase);
        transformed.y += flutter*.44*cos(phase*1.4);
        #include <project_vertex>
      `)
  }
  return cloth
}

export function pennant() {
  const cloth = new Cloth()
  const hems = [.92,1,.56,.87,.75,.98,.69]
  const hem = hems.map((h,i) => new Vector3(i/6-.5,-h,.27+h*.26+Math.sin(i*2)*.09))
  for (let i=0;i<6;i++) {
    cloth.panel(0xffffff,[new Vector3(i/6-.5,0,0),new Vector3((i+1)/6-.5,0,0),hem[i+1],hem[i]],.16)
  }
  return cloth.geometry()
}

export function campFabric(field: TerrainField) {
  const cloth = new Cloth(), rand = random(2800)
  const poles: Vector3[][] = [], corners: Vector3[] = []
  const trim = 0x393f42
  function point(i: number,x: number,h: number,z: number) {
    x+=tents[i].x
    z+=tents[i].z
    return new Vector3(x,field.groundHeight(x,z)+h,z)
  }
  for (const i of [0,1]) {
    const fly = i ? 0x6a8290 : 0xc78654, seam = i ? 0x47565e : 0x915b40
    const rows = []
    for (let k=0;k<=6;k++) {
      const z = (k-3)*.43, sag = Math.sin(k*Math.PI/6)
      const row = [-1.22,-1.15,-.76,0,.76,1.15,1.22].map((x,j) => {
        const h = [-.07,.29,1.14,1.57,1.14,.29,-.07][j]
        const fold = sag*(rand()-.5)
        const drop = i ? .88*(1-k/6)+.13*sag : .22*sag
        return point(i,x+h*(i ? -.28 : -.045)+fold*.15,h*(1-drop)+fold*.13,z+fold*.14)
      })
      if (k) for (let j=0;j<6;j++) {
        if (i && k<=3 && (j===3 || j===4 && k<3)) continue
        const a = rows[k-1]
        cloth.panel(j===0 || j===5 ? trim : k===4 ? seam : fly,[a[j],a[j+1],row[j+1],row[j]])
      }
      rows.push(row)
    }
    const front = rows[0], back = rows[6]
    poles.push(back)
    cloth.panel(seam,back)
    if (i) {
      const broken = [front[0],point(i,-1.3,.86,-1.4),point(i,-.62,1.23,-1.22),
        point(i,.14,.66,-.89),point(i,.86,.91,-1),front[6]]
      poles.push(broken)
      cloth.panel(seam,[broken[1],broken[2],point(i,-.34,.73,-1.56),point(i,-.82,.37,-1.73)],.12)
      cloth.panel(fly,[broken[2],broken[3],point(i,.33,.34,-1.48)],.16)
      cloth.panel(fly,[broken[4],front[6],point(i,.65,.34,-1.52),point(i,.75,.42,-1.59)],.09)
      for (let k=0;k<3;k++) {
        const a = rows[k][3], b = rows[k+1][3]
        cloth.panel(fly,[a,b,b.clone().add(new Vector3(.58,.2,-.08)),
          a.clone().add(new Vector3(.28,.08,.05))],.14)
      }
    } else {
      poles.push(front)
      cloth.panel(0x24221f,[point(i,-1.17,.04,-1.28),point(i,1.17,.04,-1.28),
        point(i,1.17,.04,1.28),point(i,-1.17,.04,1.28)])
      const door = [front[0],point(i,-.48,.06,-1.32),point(i,-.44,.73,-1.36),
        point(i,-.06,1.13,-1.34),point(i,.45,.76,-1.35),point(i,.57,.06,-1.32),front[6]]
      for (let j=1;j<5;j++) cloth.panel(j===2 ? seam : fly,[front[j],front[j+1],door[j+1],door[j]])
      cloth.panel(trim,[front[0],front[1],door[1]])
      cloth.panel(trim,[front[0],door[1],door[5],front[6]])
      cloth.panel(trim,[front[6],door[5],front[5]])
      cloth.panel(seam,[door[3],door[4],door[5],point(i,.17,.28,-1.54)],.055)
    }
  }
  const tarp = Array.from({length:7},(_,k) => Array.from({length:6},(_,j) =>
    point(2,(k-3)*.42+rand()*.16,k%6 || j%5 ? .014+rand()**3*.17 : -.012,(j-2.5)*.39+rand()*.17)))
  for (let k=1;k<7;k++) for (let j=1;j<6;j++) {
    const a = tarp[k-1], b = tarp[k]
    cloth.panel(j===1 ? 0x525849 : 0x818665,[a[j-1],b[j-1],b[j],a[j]])
  }
  for (const k of [0,6]) corners.push(tarp[k][0],tarp[k][5])
  return {fabric:cloth.geometry(field),poles,corners}
}
