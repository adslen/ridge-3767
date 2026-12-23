import {
  BufferAttribute, BufferGeometry, MathUtils, Points, ShaderMaterial, Vector3, type Scene,
} from 'three'
import { headlamp, precipitation as cfg, tent } from '../config'
import { random } from '../world/noise'
import type { Daylight } from './daylight'
import { fogDensity, type WeatherState } from './Weather'

const {rain,snow} = cfg
const shelter = Math.hypot(tent.halfWidth,tent.halfLength)+cfg.shelterMargin
const vertexShader = `
  uniform vec3 rainOffset, snowOffset;
  uniform float wind, snowCount, phase, renderHeight, density, brightness, lamp, shelter;
  varying vec2 axis;
  varying float width, roundBlend;
  varying vec4 tint;

  void main() {
    bool flake = float(gl_VertexID)<snowCount;
    vec3 box = flake ? vec3(${snow.width},${snow.height},${snow.width})
                     : vec3(${rain.width},${rain.height},${rain.width});
    vec3 p = position*box + (flake ? snowOffset : rainOffset);
    vec3 velocity = vec3(${cfg.windX},0.,${cfg.windZ})*wind*(flake ? ${snow.drift} : ${rain.drift});
    velocity.y = flake ? -${snow.fall} : -float(${rain.fall});
    if (flake) {
      float angle = phase + position.y*6.2831853;
      vec2 flutter = vec2(sin(angle),cos(angle))*${cfg.flutter};
      p.xz += flutter;
      velocity.xz += vec2(flutter.y,-flutter.x)*float(${cfg.flutterRate});
    }
    // Wrap in world space. Fade the outgoing and incoming faces of the box.
    vec3 delta = mod(p-cameraPosition+.5*box,box)-.5*box;
    vec3 eye = mat3(viewMatrix)*delta;
    float depth = -eye.z;
    float dist = length(delta);
    if (depth<=0. || dist<${cfg.near} || dot(delta.xz,delta.xz)<shelter*shelter) {
      gl_Position = vec4(2.,2.,2.,1.);
      gl_PointSize = 1.;
      return;
    }
    vec3 edge = abs(delta)*2./box;
    float fade = 1.-smoothstep(${cfg.edgeFade},1.,max(max(edge.x,edge.y),edge.z));
    float haze = density*dist*(flake ? ${cfg.snowFog} : 1.);
    fade *= smoothstep(${cfg.near},${cfg.fadeIn},dist)*exp(-haze*haze);

    vec3 speed = mat3(viewMatrix)*velocity;
    vec2 projected = speed.xy + eye.xy*speed.z/depth;
    float rate = length(projected);
    axis = projected*vec2(1.,-1.)/max(rate,.001);
    width = ${cfg.streakWidth};
    roundBlend = 0.;
    vec3 shade = vec3(1.);
    float size = ${rain.size};
    if (flake) {
      // Sample by ID so the white flakes don't form bands in the wrapping box.
      if (fract(float(gl_VertexID)*.618034) >= ${cfg.whiteFraction}) shade = vec3(${cfg.snowShade.join(',')});
      float diameter = ${snow.size}*(1.+(position.z*2.-1.)*${cfg.sizeVariation});
      size = diameter + rate*${cfg.snowExposure};
      width = diameter/size;
      roundBlend = ${cfg.roundBlend};
    }
    float alignment = (depth*${Math.cos(headlamp.tilt)} - eye.y*${Math.sin(headlamp.tilt)})/dist;
    float beam = smoothstep(${Math.cos(headlamp.angle)},${Math.cos(headlamp.angle*(1-headlamp.penumbra))},alignment);
    vec3 light = brightness*shade + lamp*beam*(1.-smoothstep(0.,float(${cfg.lampFade}),dist));
    tint = vec4(light,fade*(flake ? ${snow.opacity} : ${rain.opacity}));
    gl_Position = projectionMatrix*vec4(eye,1.);
    gl_PointSize = clamp(size*renderHeight*.5*projectionMatrix[1][1]/depth,1.,float(${cfg.maxPixels}));
  }
`
const fragmentShader = `
  varying vec2 axis;
  varying float width, roundBlend;
  varying vec4 tint;

  void main() {
    vec2 p = gl_PointCoord*2.-1.;
    float radius2 = dot(p,p);
    float across = dot(p,vec2(axis.y,-axis.x));
    float streak = (1.-smoothstep(.12,1.,radius2))*(1.-smoothstep(0.,width+fwidth(across),abs(across)));
    float core = 1.-smoothstep(.12,1.,radius2/(width*width));
    float alpha = mix(streak,core,roundBlend);
    if (alpha==0.) discard;
    gl_FragColor = vec4(tint.rgb,tint.a*alpha);
    #include <colorspace_fragment>
  }
`

export class Precipitation {
  private uniforms = {
    rainOffset: {value:new Vector3()}, snowOffset: {value:new Vector3()}, wind: {value:0},
    snowCount: {value:0}, phase: {value:0}, renderHeight: {value:0}, density: {value:0},
    brightness: {value:1}, lamp: {value:0}, shelter: {value:0},
  }
  readonly points: Points<BufferGeometry,ShaderMaterial>

  constructor(scene: Scene) {
    const rand = random(cfg.seed)
    const base = new Float32Array(cfg.count*3)
    for (let i=0;i<base.length;i++) base[i] = rand()
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new BufferAttribute(base,3))
    geometry.setDrawRange(0,0)
    const material = new ShaderMaterial({
      vertexShader,fragmentShader,uniforms:this.uniforms,
      transparent:true,depthWrite:false,depthTest:true,toneMapped:false,
    })
    this.points = new Points(geometry,material)
    this.points.visible = this.points.frustumCulled = false
    scene.add(this.points)
  }

  update(state: WeatherState, light: Daylight, dt: number, renderHeight: number, lampOn: boolean, camping: boolean) {
    const count = Math.min(cfg.count,Math.round((state.rain+state.snow)*cfg.count))
    this.points.geometry.setDrawRange(0,count)
    this.points.visible = count>0
    if (!count) return

    const u = this.uniforms
    u.snowCount.value = Math.round(state.snow*cfg.count)
    u.phase.value = (u.phase.value+dt*cfg.flutterRate)%(2*Math.PI)
    u.density.value = fogDensity(state.visibility)
    u.renderHeight.value = renderHeight
    u.brightness.value = light.ambient
    u.lamp.value = lampOn ? cfg.lampBoost*(1-light.sun*state.snow) : 0
    u.shelter.value = camping ? shelter : 0
    u.wind.value = state.wind
    advance(u.rainOffset.value,rain,state.wind,dt)
    advance(u.snowOffset.value,snow,state.wind,dt)
  }
}

function advance(offset: Vector3, box: typeof rain, wind: number, dt: number) {
  const drift = wind*box.drift*dt
  offset.x = MathUtils.euclideanModulo(offset.x+cfg.windX*drift,box.width)
  offset.y = MathUtils.euclideanModulo(offset.y-box.fall*dt,box.height)
  offset.z = MathUtils.euclideanModulo(offset.z+cfg.windZ*drift,box.width)
}
