import {
  BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DataTexture, InstancedMesh, Matrix4,
  Mesh, MeshLambertMaterial, Object3D, PlaneGeometry, Scene, SRGBColorSpace, Vector3,
  type BufferGeometry,
} from 'three'
import { world } from '../config'
import { random } from './noise'
import { landmarks, routeZ } from './route'
import { cairn, fire, gate, onTrail, signs, summit, tents, tower, walls } from './sites'
import { rockShape } from './Scatter'
import type { TerrainField } from './TerrainField'

type Site = {x: number; z: number}
const wood = 0x694128, timber = 0x43291d, rust = 0x704d3f, iron = 0x737570, red = 0xb53220
const up = new Vector3(0,1,0)

export class Landmarks {
  private box = new BoxGeometry()
  private rock = rockShape()
  private material = new MeshLambertMaterial()
  private pieces = new Map<BufferGeometry,{ matrix: Matrix4; color: Color }[]>()
  private rand = random(2026)

  constructor(private scene: Scene,private field: TerrainField,mineral: DataTexture) {
    this.material.onBeforeCompile = shader => {
      shader.uniforms.patina = {value:mineral}
      shader.vertexShader = 'varying vec3 localPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        localPoint = position;
      `)
      shader.fragmentShader = 'varying vec3 localPoint; uniform sampler2D patina;\n'+shader.fragmentShader
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          vec2 faceUv = localPoint.xy+localPoint.z*vec2(.87,.34);
          float wood = step(diffuseColor.b*1.8,diffuseColor.r);
          vec4 wear = texture2D(patina,faceUv*mix(vec2(1.),vec2(3.,.36),wood));
          diffuseColor.rgb *= .62+.52*wear.r+.23*wear.g;
        `)
    }
    this.trailhead()
    this.board(0,'塘口起点','海拔 1740 m')
    this.flush()
    this.camp()
    this.board(1,'2800营地','前方 · 导航架')
    this.flush()
    this.frame()
    this.flush()
    this.pile(cairn,1.28)
    this.ribbons(this.at(cairn,1.52))
    this.board(2,'石海区','碎石易滑 · 慢行')
    this.flush()
    this.peak()
    this.flush()
    let distance = 0
    for (let x = 1; x<3800; x++) {
      distance+=Math.hypot(1,routeZ(x)-routeZ(x-1))
      if (distance<world.cairnSpacing) continue
      distance-=world.cairnSpacing
      if (landmarks.every(p => Math.abs(p.x-x)>18)) this.pile(onTrail(x,-2.15),.64)
    }
    this.flush()
  }

  private at(site: Site, height = 0) {
    return new Vector3(site.x,this.field.groundHeight(site.x,site.z)+height,site.z)
  }

  private part(geo: BufferGeometry,p: Vector3,x: number,y: number,z: number,color: number,yaw = 0) {
    const obj = new Object3D()
    obj.position.copy(p)
    obj.scale.set(x,y,z)
    obj.rotation.y = yaw
    const pieces = this.pieces.get(geo) ?? []
    pieces.push({matrix:obj.matrix,color:new Color(color)})
    this.pieces.set(geo,pieces)
    obj.updateMatrix()
    return obj
  }

  private beam(a: Vector3,b: Vector3,w: number,color: number) {
    const dir = b.clone().sub(a)
    const obj = this.part(this.box,a.clone().lerp(b,.5),w,dir.length(),w,color)
    obj.quaternion.setFromUnitVectors(up,dir.normalize())
    obj.updateMatrix()
  }

  private flush() {
    for (const [geometry,parts] of this.pieces) {
      const mesh = new InstancedMesh(geometry,this.material,parts.length)
      parts.forEach(({matrix,color},i) => {
        mesh.setMatrixAt(i,matrix)
        mesh.setColorAt(i,color)
      })
      mesh.castShadow = mesh.receiveShadow = true
      this.scene.add(mesh)
    }
    this.pieces.clear()
  }

  private plaque(center: Vector3,yaw: number,width: number,height: number,title: string,sub = '') {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = Math.round(canvas.width*height/width)
    const ctx = canvas.getContext('2d')!, h = canvas.height
    ctx.fillStyle = '#39291e'
    ctx.fillRect(0,0,1024,h)
    for (let i = 0; i<950; i++) {
      ctx.fillStyle = this.rand()>.5 ? '#f6bc7010' : '#1d100922'
      ctx.fillRect(this.rand()*1024,this.rand()*h,this.rand()*310,1+this.rand()*4)
    }
    ctx.strokeStyle = '#b59461'
    ctx.lineWidth = 5
    ctx.strokeRect(19,19,986,h-38)
    ctx.fillStyle = '#fff0c6'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold '+Math.min(202,h*(sub ? .37 : .64))+'px "Songti SC",serif'
    ctx.fillText(title,512,h*(sub ? .36 : .51),885)
    if (sub) {
      ctx.font = '500 '+Math.min(h*.19,107)+'px sans-serif'
      ctx.fillStyle = '#efc27c'
      ctx.fillText(sub,512,h*.75,850)
    }
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 2
    const text = new Mesh(new PlaneGeometry(width,height),new MeshLambertMaterial({map}))
    text.rotation.y = yaw
    text.position.copy(center)
    text.translateZ(.082)
    this.part(this.box,center,width+.05,height+.05,.16,timber,yaw)
    this.scene.add(text)
  }

  private board(index: number,title: string,sub: string) {
    const s = signs[index]
    const yaw = s.yaw+(index===1 ? .36 : -.36)
    const face = new Vector3(Math.sin(yaw),0,Math.cos(yaw))
    this.part(this.box,this.at(s,.85),.18,2,.18,wood,yaw)
    this.plaque(this.at(s,1.6).addScaledVector(face,.17),yaw,1.62,.76,title,sub)
  }

  private trailhead() {
    const mid = onTrail(7,0), yaw = mid.yaw
    const log = new CylinderGeometry(.47,.5,1,12)
    const across = new Vector3(Math.cos(yaw),0,-Math.sin(yaw))
    const face = new Vector3(Math.sin(yaw),0,Math.cos(yaw))
    for (const post of gate) this.part(log,this.at(post,1.72),.41,3.88,.41,wood)
    this.part(this.box,this.at(mid,3.84),5.32,.5,.57,wood,yaw)
    for (const side of [-1,1]) {
      this.part(this.box,this.at(mid,3.53).addScaledVector(across,.81*side),.06,.31,.06,iron,yaw)
      for (let i=-13;i<=13;i++) {
        const p = this.at(mid,4.04).addScaledVector(face,.43*side).addScaledVector(across,i*.22)
        const plank = this.part(this.box,p,.222,.115,.98,i%3 ? 0x51473d : 0x605349,yaw)
        plank.rotateX(side*.46)
        plank.updateMatrix()
      }
    }
    this.part(this.box,this.at(mid,4.27),5.96,.12,.18,timber,yaw)
    this.plaque(this.at(mid,2.99),yaw,2.25,.86,'鳌太线')
  }

  private ribbons(point: Vector3) {
    for (let i = 0; i<5; i++) {
      const p = point.clone()
      p.x += this.rand()*.42-.23
      p.z += this.rand()*.42-.23
      const strip = this.part(this.box,p,.092,.52+this.rand()*.44,.023,i===1 ? 0xd88241 : red)
      strip.rotation.set(this.rand()-.3,this.rand()*2,.22+this.rand()*.42)
      strip.updateMatrix()
    }
  }

  private camp() {
    const tent = new ConeGeometry(1,1,4).toNonIndexed()
    tent.computeVertexNormals()
    tents.forEach((p,i) => {
      const y = this.at(p,.65), angle = Math.PI/4+p.yaw
      this.part(tent,y,2.2,1.85,2.2,[0xe8a027,0xc34922,0x677349][i],angle)
      const door = y.clone()
      door.z-=.65
      door.y-=.18
      this.part(tent,door,1.25,1.48,1.42,0x302f2a,angle)
      for (let j = 0; j<4; j++) {
        const a = angle+j*Math.PI/2
        this.beam(this.at(p,1.6),this.at({x:p.x+Math.sin(a)*2.29,z:p.z+Math.cos(a)*2.29}),.035,timber)
      }
    })
    for (let i = 0; i<12; i++) {
      const p = {x:fire.x+.65*Math.cos(i*.524),z:fire.z+.65*Math.sin(i*.524)}
      this.part(this.rock,this.at(p,.09),.22,.18,.21,0x69645e,i)
    }
    for (let i = 0; i<4; i++) this.part(this.box,this.at(fire,.07+i*.035),.85,.11,.12,0x28201b,i)
  }

  private frame() {
    const tip = this.at(tower,6)
    const legs = [0,1,2].map(i => this.at({x:tower.x+Math.cos(i*2.094)*1.7,z:tower.z+Math.sin(i*2.094)*1.7}))
    for (let i = 0; i<3; i++) {
      const a = legs[i], b = legs[(i+1)%3]
      this.beam(a,tip,.13,rust)
      this.beam(a.clone().lerp(tip,.25+i*.1),a.clone().lerp(tip,.32+i*.1),.137,iron)
      for (let j = 0; j<5; j++) {
        const level = .1+j*.16
        this.beam(a.clone().lerp(tip,level),b.clone().lerp(tip,level),.064,j%3 ? 0x57453d : iron)
        this.beam(a.clone().lerp(tip,level),b.clone().lerp(tip,level+.16),.05,(i+j)%4 ? rust : iron)
      }
    }
    this.part(this.box,tip,.72,.66,.72,0x494540)
    this.ribbons(tip)
  }

  private pile(p: Site,size: number) {
    for (let j = 0; j<6; j++) {
      const r = size*(.66-.084*j)
      this.part(this.rock,this.at(p,size*(.09+j*.185)),r,.153*size,r*.8,0x948c7c,this.rand()*5)
    }
  }

  private peak() {
    for (const p of walls) {
      for (let j = 0; j<3; j++) for (let i = -2; i<=2; i++) {
        if (j===2 && this.rand()<.4) continue
        const a = {x:p.x+i+j%2*.26,z:p.z}
        this.part(this.box,this.at(a,.09+j*.36),.986,.39,.86,0x8e897f,this.rand()*.07)
      }
    }
    const p = signs[3]
    this.part(this.box,this.at(p,.14),3.3,.62,2.8,0x817969)
    const yaw = p.yaw+.63
    this.part(this.box,this.at(p,1.43),1.68,2.08,.73,0xb3aaa0,yaw)
    const face = new Vector3(Math.sin(yaw),0,Math.cos(yaw))
    this.plaque(this.at(p,1.68).addScaledVector(face,.39),yaw,1.5,1,'拔仙台','3767m')
    this.pile({x:summit.x+3,z:summit.z+6},.76)
  }
}
