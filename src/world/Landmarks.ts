import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture, InstancedBufferAttribute, InstancedMesh,
  Mesh, MeshLambertMaterial, Object3D, PlaneGeometry, Scene, SRGBColorSpace, Vector3,
  type BufferGeometry,
} from 'three'
import { hash, random } from './noise'
import {
  barrel, blocks, cairn, crate, fire, gate, markers, onTrail, poles, shrine, signs,
  tents, tower, tripod, walls,
} from './sites'
import { angleIron, campFabric, nylon, pennant, quartz, slab, stele } from './landmarkShapes'
import { rockShape } from './Scatter'
import { rockMaterial } from './materials/rockMaterial'
import { SurfaceTextures } from './materials/SurfaceTextures'
import type { TerrainField } from './TerrainField'

type Site = {x: number; z: number}
const wood = 0x897c69, timber = 0x5f574d, rust = 0x663b32, iron = 0x737675, blue = 0x557888, red = 0xb53220
const barrierRed = 0xb94c3c, barrierWhite = 0xddd6bf
const flags = [0x456e9e,0xe9ddbe,red,0x54805c,0xdba438]
const up = new Vector3(0,1,0)

function weathered(mineral: DataTexture) {
  const material = new MeshLambertMaterial()
  material.onBeforeCompile = shader => {
    shader.uniforms.patina = {value:mineral}
    const varyings = 'varying vec4 grain; flat varying vec3 exposed;\n'
    shader.vertexShader = varyings+'attribute float finish;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      mat3 m = mat3(instanceMatrix);
      vec3 size = vec3(length(m[0]),length(m[1]),length(m[2]));
      vec3 p = position*size;
      if (size.x>max(size.y,size.z)) p = p.yxz;
      else if (size.z>size.y) p = p.xzy;
      vec2 scale = finish<0. ? vec2(.83) : vec2(3.8,.19);
      grain.xy = vec2(p.x+p.z*.87,p.y)*scale+instanceMatrix[3].xz;
      grain.zw = finish>0. ? uv-.5 : vec2(finish<0. ? .478 : 0.);
      if (finish==2.) grain.zw = vec2(0.,position.y);
      exposed = finish>0. ? vec3(.45,.405,.33)
        : finish==-2. ? vec3(.21,.22,.22) : vec3(.115,.045,.032);
    `)
    shader.fragmentShader = varyings+'uniform sampler2D patina;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 wear = texture2D(patina,grain.xy).rg;
        float edge = max(abs(grain.z),abs(grain.w));
        diffuseColor.rgb *= .12+1.33*wear.r+.45*wear.g;
        diffuseColor.rgb = mix(diffuseColor.rgb,exposed,clamp(30.*edge+3.6*wear.r-16.2,0.,1.));
      `)
  }
  return material
}

export class Landmarks {
  private box = new BoxGeometry()
  private round = new CylinderGeometry(.5,.5,1,9)
  private rock = rockShape(0)
  private slab = slab()
  private tip = quartz()
  private tablet = stele()
  private flag = pennant()
  private cloth = nylon()
  private pieces = new Map<BufferGeometry,{obj: Object3D; color: number}[]>()
  // Keep the original sequence from the first route board onward, independent of trailhead wear.
  private sample = 4936
  private rand = () => hash(++this.sample,2026)

  constructor(private scene: Scene,private field: TerrainField,mineral: DataTexture,surfaces = new SurfaceTextures()) {
    this.trailhead()
    this.board(0,'塘口起点','海拔 1740 m')
    this.camp()
    this.board(1,'2800营地','前方 · 导航架')
    this.frame()
    this.stoneSea()
    this.board(2,'石海区','碎石易滑 · 慢行')
    this.peak()
    for (const p of markers) this.pile(p,.94+.12*hash(p.x,p.z))
    this.flush(weathered(mineral),rockMaterial(mineral,surfaces))
  }

  private at(site: Site,height = 0) {
    return new Vector3(site.x,this.field.groundHeight(site.x,site.z)+height,site.z)
  }

  private part(geo: BufferGeometry,p: Vector3,x: number,y: number,z: number,color: number,yaw = 0) {
    const obj = new Object3D()
    obj.position.copy(p)
    obj.scale.set(x,y,z)
    obj.rotation.y = yaw
    const pieces = this.pieces.get(geo) ?? []
    pieces.push({obj,color})
    this.pieces.set(geo,pieces)
    return obj
  }

  private beam(a: Vector3,b: Vector3,w: number,color: number,geo: BufferGeometry = this.box) {
    const dir = b.clone().sub(a)
    const obj = this.part(geo,a.clone().lerp(b,.5),w,dir.length(),w,color)
    obj.quaternion.setFromUnitVectors(up,dir.normalize())
    return obj
  }

  private flush(worn: MeshLambertMaterial,stone: MeshLambertMaterial) {
    for (const [geometry,parts] of this.pieces) {
      const granite = geometry===this.rock || geometry===this.slab || geometry===this.tip || geometry===this.tablet
      const material = granite ? stone : geometry===this.flag ? this.cloth : worn
      const mesh = new InstancedMesh(geometry,material,parts.length)
      if (material===worn) {
        // Positive values wear at wood edges, negative values expose oxide or steel across the face.
        const finish = Float32Array.from(parts,({color}) => {
          if (color===wood || color===timber) return geometry===this.round ? 2 : 1
          if (color===rust) return -2
          return color===iron || color===blue || color===barrierRed || color===barrierWhite ? -1 : 0
        })
        geometry.setAttribute('finish',new InstancedBufferAttribute(finish,1))
      }
      parts.forEach(({obj,color},i) => {
        obj.updateMatrix()
        mesh.setMatrixAt(i,obj.matrix)
        mesh.setColorAt(i,new Color(color))
      })
      mesh.castShadow = geometry!==this.flag && geometry!==this.tip
      mesh.receiveShadow = true
      this.scene.add(mesh)
    }
    this.pieces.clear()
  }

  private plaque(center: Vector3,yaw: number,width: number,height: number,title: string,sub = '',engraved = false) {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = Math.round(canvas.width*height/width)
    const ctx = canvas.getContext('2d')!, h = canvas.height
    ctx.fillStyle = engraved ? '#aba698' : '#403a32'
    ctx.fillRect(0,0,1024,h)
    for (let i = 0; i<950; i++) {
      ctx.fillStyle = this.rand()>.5 ? '#ebdfc710' : '#18161033'
      ctx.fillRect(this.rand()*1024,this.rand()*h,this.rand()*(engraved ? 22 : 310),1+this.rand()*4)
    }
    ctx.strokeStyle = engraved ? '#665e52' : '#bdb09b'
    ctx.lineWidth = 5
    ctx.strokeRect(19,19,986,h-38)
    ctx.fillStyle = '#fff0c6'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold '+Math.min(202,h*(sub ? .37 : .64))+'px "Songti SC",serif'
    if (engraved) {
      ctx.fillText(title,515,h*.36+5,885)
      ctx.fillStyle = '#71291d'
    }
    ctx.fillText(title,512,h*(sub ? .36 : .51),885)
    if (sub) {
      ctx.font = '500 '+Math.min(h*.19,107)+'px sans-serif'
      ctx.fillStyle = engraved ? '#423932' : '#efc27c'
      ctx.fillText(sub,512,h*.75,850)
    }
    const text = this.signFace(canvas,center,yaw,width,height)
    if (!engraved) {
      text.translateZ(.084)
      this.part(this.box,center,width+.05,height+.05,.16,timber,yaw)
    }
  }

  private signFace(canvas: HTMLCanvasElement,center: Vector3,yaw: number,width: number,height: number) {
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 2
    const text = new Mesh(new PlaneGeometry(width,height),new MeshLambertMaterial({map}))
    text.rotation.y = yaw
    text.position.copy(center)
    this.scene.add(text)
    return text
  }

  private board(index: number,title: string,sub: string) {
    const s = signs[index]
    const yaw = s.yaw+(index===1 ? .8 : -.8)
    const face = new Vector3(Math.sin(yaw),0,Math.cos(yaw))
    this.part(this.box,this.at(s,.85),.18,2,.18,wood,yaw)
    if (index===2) for (let i=0;i<4;i++) {
      this.part(this.box,this.at(s,.48+i*.17),.19,.17,.19,i%2 ? red : 0xe4d7b8,yaw)
    }
    this.plaque(this.at(s,1.6).addScaledVector(face,.17),yaw,1.62,.76,title,sub)
  }

  private trailhead() {
    this.warningSign()
    this.barrier()
    this.pile(onTrail(3.7,-1.98),.32)
    this.pile(onTrail(8.6,1.86),.43)
    this.pile(onTrail(10.1,2.36),.27)
    this.pile(onTrail(13.4,-2.18),.38)
  }

  private warningSign() {
    const foot = gate[0], yaw = Math.atan2(-foot.x,-foot.z), lean = .05
    const base = this.at(foot)
    this.part(this.slab,base,.41,.18,.23,0x979183,yaw)
    for (const x of [-.295,.295]) {
      this.part(this.round,base,.054,1.84,.054,iron,yaw).rotateZ(lean).translateX(x).translateY(.88)
    }
    const sheet = this.part(this.box,base,1.25,.85,.026,rust,yaw).rotateZ(lean).translateY(1.45).translateZ(.036)
    this.signFace(this.warningEnamel(),sheet.position,yaw,1.24,.84).rotateZ(lean).translateZ(.015)
  }

  private warningEnamel() {
    const canvas = document.createElement('canvas'), rand = random(1740)
    canvas.width = 1024
    canvas.height = 694
    const ctx = canvas.getContext('2d')!, h = canvas.height
    ctx.fillStyle = '#e3decb'
    ctx.fillRect(0,0,1024,h)
    ctx.fillStyle = '#365b46'
    ctx.fillRect(0,0,1024,248)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#f2efda'
    ctx.font = 'bold 130px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.fillText('秦岭自然保护区',512,132,940)
    ctx.fillStyle = '#a83728'
    ctx.font = 'bold 156px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.fillText('禁止非法穿越',512,442,948)

    for (let i=0;i<1600;i++) {
      ctx.fillStyle = rand()<.5 ? '#fff7d91a' : '#66472e14'
      ctx.fillRect(rand()*1024,rand()*h,2+rand()*13,1+rand()*5)
    }
    for (let i=0;i<130;i++) {
      ctx.fillStyle = rand()<.5 ? '#653a2cbd' : '#ae5c31a8'
      const chip = 1+rand()**3*12
      ctx.fillRect(rand()<.5 ? 0 : 1024-chip,rand()*h,chip,2+rand()*17)
      ctx.fillRect(rand()*1024,0,3+rand()*21,chip*.55)
      const x = rand()*1024
      ctx.fillRect(x,h-chip,4+rand()*30,chip)
      ctx.fillStyle = '#a04c2040'
      ctx.fillRect(x,h-chip*4,3+rand()*12,chip*4)
    }
    for (const x of [268,756]) for (const y of [28,h-87]) {
      for (let i=0;i<18;i++) {
        ctx.fillStyle = '#99461e23'
        ctx.fillRect(x+rand()*26-15,y-8,2+rand()*6,15+rand()**2*90)
      }
      ctx.fillStyle = '#713c29'
      ctx.fillRect(x-10,y-6,20,12)
      ctx.fillRect(x-6,y-10,12,20)
      ctx.fillStyle = '#938574'
      ctx.fillRect(x-6,y-7,12,11)
    }
    return canvas
  }

  private barrier() {
    const foot = gate[1], yaw = foot.yaw, pivot = this.at(foot,1)
    this.part(this.slab,this.at(foot),.36,.23,.32,0x948e81,yaw)
    this.part(this.round,this.at(foot,.53),.17,1.16,.17,rust)
    this.part(this.round,pivot,.095,.34,.095,iron,yaw).rotateX(Math.PI/2)
    const arm = pivot.clone().addScaledVector(new Vector3(Math.sin(yaw),0,Math.cos(yaw)),.12)
    const angle = -55*Math.PI/180, length = .46
    for (let i=-1;i<10;i++) {
      this.part(this.box,arm,length,.115,.078,i%2 ? barrierRed : barrierWhite,yaw)
        .rotateZ(angle).translateX(-(i+.5)*length)
    }
    this.part(this.box,arm,.36,.24,.16,rust,yaw).rotateZ(angle).translateX(.57)
  }

  private camp() {
    const {fabric,poles,corners} = campFabric(this.field)
    const fly = new Mesh(fabric,this.cloth)
    fly.castShadow = fly.receiveShadow = true
    this.scene.add(fly)
    poles.forEach((arch,i) => {
      for (let j=1;j<arch.length;j++) this.beam(arch[j-1],arch[j],.033,j%3 ? iron : rust)
      const center = tents[Math.floor(i/2)]
      for (const p of [arch[2],arch.at(-3)!]) {
        const foot = this.at({x:center.x+(p.x<center.x ? -1.84 : 1.84),z:center.z+(i%2 ? -1.93 : 1.93)})
        const peg = foot.clone().add(new Vector3(.04,.18,.02))
        this.beam(foot,peg,.038,rust)
        this.beam(peg,p,.016,0xcbb995)
      }
    })
    for (const p of corners) this.part(this.rock,this.at(p,.06),.24,.17,.22,0x8a857c,this.rand()*6)
    for (let i=0;i<12;i++) {
      const p = {x:fire.x+.64*Math.cos(i*.524),z:fire.z+.64*Math.sin(i*.524)}
      this.part(this.rock,this.at(p,.06),.22,.14+this.rand()*.09,.2,0x69645e,i)
    }
    this.part(this.round,this.at(fire),1.08,.09,1.08,0x393632)
    for (let i=0;i<5;i++) this.part(this.box,this.at(fire,.06+i*.025),.85,.1,.12,0x28201b,i)
    this.gear()
  }

  private gear() {
    const drum = this.at(barrel,.28)
    this.part(this.round,drum,.61,.87,.61,blue).rotateZ(1.43)
    for (const d of [-.42,-.17,.19,.42]) {
      const p = drum.clone().add(new Vector3(d,-d*.14,0))
      this.part(this.round,p,.64,.04,.64,iron).rotateZ(1.43)
    }
    this.part(this.box,this.at(crate,.22),.72,.55,.54,wood)
    for (const side of [-1,1]) {
      this.part(this.box,this.at(crate,.25).add(new Vector3(side*.28,0,0)),.05,.56,.56,timber)
      this.part(this.box,this.at(crate,.25).add(new Vector3(0,0,side*.28)),.75,.075,.035,timber).rotateZ(.52)
    }
    for (const i of [0,1]) {
      const p = this.at(onTrail(1201.6+i*.4,5.1-i*.46),.105)
      const axis = new Vector3(Math.cos(i),0,Math.sin(i))
      this.beam(p.clone().addScaledVector(axis,-.39),p.clone().addScaledVector(axis,.39),.28,
        i ? 0x48777a : 0xa77c48,this.round)
      for (const d of [-.23,.23]) {
        this.part(this.round,p.clone().addScaledVector(axis,d),.29,.042,.29,timber,-i).rotateZ(Math.PI/2)
      }
    }
    const rope = onTrail(1197.7,2.77)
    let last = this.at(rope,.015).add(new Vector3(.12,0,0))
    for (let i=1;i<=40;i++) {
      const r = .12+i*.004, a = i*Math.PI/5
      const next = this.at({x:rope.x+r*Math.cos(a),z:rope.z+r*Math.sin(a)},.015)
      this.beam(last,next,.039,0xb19463)
      last = next
    }
    const pot = onTrail(1204,2.38)
    this.part(this.round,this.at(pot,.075),.32,.21,.32,0x3a4141)
    this.part(this.round,this.at(pot,.18),.355,.031,.355,iron)
    this.part(this.round,this.at(pot,.21),.08,.055,.08,0x242322)
    this.part(this.box,this.at(pot,.13).add(new Vector3(.26,0,0)),.29,.045,.065,0x302f2a)
  }

  private frame() {
    const leg = angleIron(), tip = this.at(tower,5.62)
    const feet = tripod.map(({foot}) => this.at(foot))
    for (let i=0;i<3;i++) {
      const a = feet[i], b = feet[(i+1)%3], anchor = tripod[i].anchor
      this.beam(a,tip,.145,rust,leg).rotateY(i*2.094)
      this.part(this.box,a,.38,.1,.38,iron)
      for (let k=0;k<5;k++) {
        const p = {x:a.x+.29*Math.cos(k*1.257),z:a.z+.29*Math.sin(k*1.257)}
        this.part(this.rock,this.at(p,.06),.24,.17,.22,0x93897a,k+i)
      }
      this.part(this.rock,this.at(anchor,.04),.25,.19,.21,0x95938b,i)
      this.beam(this.at(anchor),this.at(anchor,.32),.06,iron)
      this.beam(this.at(anchor,.27),a.clone().lerp(tip,.82),.018,iron)
      for (let j=0;j<=5;j++) {
        const t = .1+.15*j, left = a.clone().lerp(tip,t), right = b.clone().lerp(tip,t)
        const yaw = Math.atan2(left.z-right.z,right.x-left.x)
        this.beam(left,right,.065,j%2 ? rust : iron)
        this.part(this.box,left,.24,.23,.18,j%2 ? rust : iron,yaw)
        for (const d of [-.065,.065]) {
          const bolt = left.clone().add(new Vector3(d*Math.cos(yaw),d,-d*Math.sin(yaw)))
          this.part(this.round,bolt,.047,.22,.047,iron,yaw).rotateX(Math.PI/2)
        }
        if (j===5) continue
        this.beam(left,b.clone().lerp(tip,t+.15),.049,rust)
        this.beam(right,a.clone().lerp(tip,t+.15),.043,iron)
        if (j===2) for (let k=1;k<=5;k++) {
          const p = left.clone().lerp(right,k/6)
          this.part(this.flag,p,.09+this.rand()*.12,.38+this.rand()*.58,.52,flags[(k+i)%5],yaw).rotateZ(.42)
        }
      }
    }
    this.part(this.box,tip,.38,1.12,.38,0x52443b)
    for (const yaw of [.18,1.75]) for (let i=0;i<5;i++) {
      this.part(this.box,this.at(tower,5.47+i*.18),1.39,.14,.065,i%2 ? red : 0xd7cfb5,yaw)
    }
  }

  private stoneSea() {
    this.pile(cairn,1.82)
    blocks.forEach((p,i) => {
      const stone = this.part(this.rock,this.at(p,p.height*.4),p.radius,p.height*.62,p.radius*.84,
        i%2 ? 0xaba89e : 0x878687,p.yaw+i*1.23)
      stone.rotateZ(i%2 ? .19 : -.13)
    })
  }

  private pile(p: Site,size: number) {
    const rand = random(hash(p.x,p.z)*4294967296)
    const layers = 7+Math.floor(rand()*6), step = size*.82/layers
    const base = this.at(p), colors = [0x928a79,0xb4b0a5,0x817d74,0xaaa292,0x96989a]
    const lean = (rand()-.5)*.14*size
    for (let j=0;j<layers;j++) {
      const t = j/layers, count = j<2 ? 3 : 1, angle = rand()*6
      const radius = size*(.43-.34*t)*(.91+.16*rand())
      for (let i=0;i<count;i++) {
        const a = angle+i*2*Math.PI/count, d = count===1 ? rand()*.055*size : radius*.5
        const x = p.x+d*Math.cos(a)+lean*t, z = p.z+d*Math.sin(a)
        const bottom = j ? base.y+j*step-step*.2 : this.field.groundHeight(x,z)-size*.06
        const top = base.y+(j+1.14)*step
        const r = count===1 ? radius : radius*.58
        const slab = this.part(this.slab,new Vector3(x,(bottom+top)/2,z),r,(top-bottom)/2,r*(.83+rand()*.32),
          colors[Math.floor(rand()*colors.length)],a+rand())
        slab.rotateX((rand()-.5)*.15)
        slab.rotateZ((rand()-.5)*.12)
      }
    }
    base.x+=lean
    base.y+=size*.79
    this.part(this.tip,base,size*.099,size*.21,size*.1,0xfff9e7,rand()*6)
  }

  private peak() {
    for (const p of walls) {
      for (let j=0;j<4;j++) for (let i=-2;i<=2;i++) {
        if (j>1 && (Math.abs(i)===2 || j===3 && i!==-1)) continue
        const foot = {x:p.x+i+(j%2)*.24,z:p.z+this.rand()*.12}
        const stone = this.part(this.rock,this.at(foot,.06+j*.29),.56,.21+this.rand()*.045,.46,
          this.rand()<.5 ? 0x8e897f : 0xaaa499,this.rand()*.3-.15)
        stone.rotateZ(this.rand()*.12-.06)
      }
    }
    const p = signs[3], yaw = p.yaw+.93
    const face = new Vector3(Math.sin(yaw),0,Math.cos(yaw))
    for (const j of [0,1]) {
      const r = 1.33-j*.26
      for (let i=0;i<10;i++) {
        const a = i*Math.PI/5+j*.31
        const foot = {x:p.x+r*Math.cos(a),z:p.z+r*Math.sin(a)}
        this.part(this.rock,this.at(foot,.04+j*.28),.47,.225,.54,0x908b80,-a)
      }
    }
    this.part(this.rock,this.at(p,.26),1.26,.4,1.14,0xaaa399,yaw)
    this.part(this.tablet,this.at(p,1.71),1.04,1.28,.48,0xbfb7a7,yaw)
    this.plaque(this.at(p,1.7).addScaledVector(face,.49),yaw,1.43,1.19,'拔仙台','3767 m',true)
    for (const site of shrine) this.pile(site,site.size)
    const [a,b] = poles.map((foot,i) => {
      const end = this.at(foot,3.26-i*.48)
      this.beam(this.at(foot,-.11),end,.11,wood,this.round)
      return end
    })
    const angle = Math.atan2(a.z-b.z,b.x-a.x)
    let last = a
    for (let i=1;i<=18;i++) {
      const next = a.clone().lerp(b,i/18)
      next.y-=.72*Math.sin(i*Math.PI/18)
      this.beam(last,next,.027,timber)
      const flag = this.part(this.flag,last.clone().lerp(next,.5),.36,.41+this.rand()*.23,.41,flags[i%5],angle)
      flag.rotateZ(Math.atan2(next.y-last.y,Math.hypot(next.x-last.x,next.z-last.z)))
      last = next
    }
  }
}
