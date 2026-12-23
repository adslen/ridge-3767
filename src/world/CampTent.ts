import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  InstancedMesh, Mesh, MeshLambertMaterial, Object3D, Vector3, type DirectionalLightShadow, type Scene,
} from 'three'
import { tent as cfg } from '../config'

const up = new Vector3(0,1,0)

export class CampTent extends Group {
  constructor(scene: Scene, private shadow: DirectionalLightShadow) {
    super()
    this.visible = false
    const w = cfg.halfWidth, d = cfg.halfLength, door = cfg.doorHalfWidth
    const arch = [
      [-w,-cfg.skirt], [-w,cfg.eave], [-cfg.hipWidth,cfg.hipHeight], [0,cfg.ridge],
      [cfg.hipWidth,cfg.hipHeight], [w,cfg.eave], [w,-cfg.skirt],
    ]
    const opening = [
      [-door,cfg.sill], [-door,cfg.doorShoulder], [-cfg.doorTopWidth,cfg.doorTopHeight], [0,cfg.doorPeak],
      [cfg.doorTopWidth,cfg.doorTopHeight], [door,cfg.doorShoulder], [door,cfg.sill],
    ]
    const front = arch.map(([x,y]) => new Vector3(x,y,-d))
    const back = arch.map(([x,y]) => new Vector3(x,y,d))
    const rim = opening.map(([x,y]) => new Vector3(x,y,-d))
    const fabric = new Color(cfg.fabric), trim = new Color(cfg.trim)
    const positions: number[] = [], colors: number[] = []
    function panel(color: Color, ...corners: Vector3[]) {
      for (let i=2;i<corners.length;i++) {
        for (const p of [corners[0],corners[i-1],corners[i]]) {
          positions.push(p.x,p.y,p.z)
          colors.push(color.r,color.g,color.b)
        }
      }
    }
    panel(fabric,...back)
    const last = arch.length-1
    for (let i=0;i<last;i++) {
      panel(i===0 || i===last-1 ? trim : fabric,front[i],front[i+1],back[i+1],back[i])
      panel(fabric,front[i],rim[i],rim[i+1],front[i+1])
    }
    panel(trim,front[last],rim[last],rim[0],front[0])
    const shell = new BufferGeometry()
    shell.setAttribute('position',new Float32BufferAttribute(positions,3))
    shell.setAttribute('color',new Float32BufferAttribute(colors,3))
    shell.computeVertexNormals()
    const fly = new Mesh(shell,new MeshLambertMaterial({side:DoubleSide,vertexColors:true}))
    fly.castShadow = fly.receiveShadow = true

    const poles = new InstancedMesh(new CylinderGeometry(cfg.poleRadius,cfg.poleRadius,1,6),
      new MeshLambertMaterial({color:cfg.pole}),2*last+1)
    const pole = new Object3D(), axis = new Vector3()
    let index = 0
    function connect(a: Vector3,b: Vector3) {
      pole.position.lerpVectors(a,b,.5)
      pole.scale.y = axis.subVectors(b,a).length()
      pole.quaternion.setFromUnitVectors(up,axis.normalize())
      pole.updateMatrix()
      poles.setMatrixAt(index++,pole.matrix)
    }
    for (const end of [front,back]) for (let i=0;i<last;i++) connect(end[i],end[i+1])
    connect(front[3],back[3])
    poles.castShadow = poles.receiveShadow = true
    this.add(fly,poles)
    scene.add(this)
  }

  place(x: number,y: number,z: number,yaw: number,normal: Vector3 = up) {
    this.position.set(x,y,z)
    this.quaternion.setFromUnitVectors(up,normal)
    this.rotateY(yaw)
    this.visible = true
    this.shadow.needsUpdate = true
  }

  hide() {
    this.visible = false
    this.shadow.needsUpdate = true
  }
}
