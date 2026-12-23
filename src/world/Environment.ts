import {
  ACESFilmicToneMapping, BackSide, PCFShadowMap, Color, DataTexture, DirectionalLight, FogExp2,
  HemisphereLight, InstancedMesh, Mesh, MeshDepthMaterial, Scene, ShaderMaterial, SphereGeometry,
  Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type BufferGeometry, type PerspectiveCamera, type MeshLambertMaterial,
} from 'three'
import { atmosphere as cfg, quality as q } from '../config'
import { fogDensity, type WeatherState } from '../weather/Weather'
import type { Daylight } from '../weather/daylight'
import type { CampTent } from './CampTent'
import { Headlamp } from './Headlamp'
import { clamp, mix, smooth } from './noise'

const horizon = new Color(cfg.horizon), grey = new Color(cfg.grey), white = new Color(cfg.whiteout)
const zenith = new Color().fromArray(cfg.zenith), twilight = new Color(cfg.twilight)
const duskSky = new Color(cfg.duskSky), moonSky = new Color(cfg.moonSky), moonGround = new Color(cfg.moonGround)
const sun = new Color(cfg.sun), duskSun = new Color(cfg.duskSun)
const skyLight = new Color(cfg.skyLight), groundLight = new Color(cfg.groundLight)
const diffuse = new Color(cfg.diffuse)

export class Environment {
  readonly sun = new DirectionalLight(sun,cfg.sunPower)
  readonly hemisphere = new HemisphereLight(skyLight,groundLight,cfg.ambientPower)
  readonly fog = new FogExp2(horizon,q.fog)
  readonly headlamp = new Headlamp()
  private shade = {
    horizon: {value:this.fog.color}, zenith: {value:zenith.clone()},
    cloudAmount: {value:1}, glow: {value:1}, veil: {value:0},
  }
  private shadowsPaused = false
  private direction = new Vector3(0.43,0.73,0.9).normalize()
  private right = new Vector3().crossVectors(this.direction,new Vector3(0,1,0)).normalize()
  private up = new Vector3().crossVectors(this.right,this.direction)
  private axes = [this.right,this.up]
  private center = new Vector3(Infinity,0,0)
  private sky: Mesh

  configure(renderer: WebGLRenderer) {
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = q.exposure
    renderer.shadowMap.enabled = true
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.type = PCFShadowMap
  }

  constructor(scene: Scene, mineral: DataTexture) {
    scene.fog = this.fog
    scene.background = this.fog.color
    this.sky = new Mesh(new SphereGeometry(5200,40,20),new ShaderMaterial({
      side: BackSide, depthTest: true, depthWrite: false, toneMapped: false,
      uniforms: {...this.shade, sun:{value:this.direction}, clouds:{value:mineral}},
      vertexShader: `
        varying vec3 ray;
        void main(){
          ray=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_Position.z=gl_Position.w;
        }
      `,
      fragmentShader: `
        varying vec3 ray;
        uniform vec3 horizon, zenith;
        uniform float cloudAmount, glow, veil;
        uniform vec3 sun;
        uniform sampler2D clouds;
        void main(){
          if (veil>=1.) {
            gl_FragColor=vec4(horizon,1.);
            #include <colorspace_fragment>
            return;
          }
          vec3 d=normalize(ray);
          float h=max(0.,d.y);
          vec3 sky=mix(horizon,zenith,1.-exp(-h*3.9));
          float light=max(dot(d,sun),0.);
          vec2 uv=d.xz/(h+.03)*vec2(.18,.35);
          float w=texture2D(clouds,uv).r;
          sky=mix(sky,vec3(1.,.96,.89),smoothstep(.54,.78,w)*.73*smoothstep(.03,.26,h)*cloudAmount);
          sky+=vec3(1.,.79,.54)*(smoothstep(.68,1.,light)*.26+smoothstep(.965,1.,light)*.69+smoothstep(.99984,.99995,light))*glow;
          gl_FragColor=vec4(mix(sky,horizon,veil),1.);
          #include <colorspace_fragment>
        }
      `,
    }))
    this.sky.renderOrder = 3
    this.sky.frustumCulled = false
    this.sun.castShadow = true
    const r = q.shadowWidth/2, shadow = this.sun.shadow
    Object.assign(shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:1,far:220})
    shadow.camera.updateProjectionMatrix()
    shadow.autoUpdate = false
    shadow.mapSize.set(q.shadowMap,q.shadowMap)
    shadow.radius = q.shadowRadius
    shadow.normalBias = q.shadowNormalBias
    shadow.bias = q.shadowBias
    scene.add(this.sky,this.sun,this.sun.target,this.hemisphere)
  }

  async warmup(renderer: WebGLRenderer,scene: Scene,camera: PerspectiveCamera,
               variants: InstancedMesh<BufferGeometry,MeshLambertMaterial>[],tent: CampTent) {
    const shadow = this.sun.shadow
    scene.add(camera,...variants)
    camera.add(this.headlamp)
    this.headlamp.visible = true
    await renderer.compileAsync(scene,camera)
    this.headlamp.visible = false
    await renderer.compileAsync(scene,camera)

    // WebGLShadowMap uses a linear target, no fog, and separate depth programs for cutouts.
    const depth = new Scene()
    for (const mesh of variants) {
      if (!mesh.castShadow) continue
      const {alphaMap,alphaTest} = mesh.material
      const caster = new InstancedMesh(mesh.geometry,new MeshDepthMaterial({side:BackSide,alphaMap,alphaTest}),1)
      caster.instanceColor = mesh.instanceColor
      depth.add(caster)
    }
    const target = new WebGLRenderTarget(1,1)
    const fog = scene.fog
    scene.fog = null
    renderer.setRenderTarget(target)
    await renderer.compileAsync(depth,shadow.camera,scene)
    renderer.setRenderTarget(null)
    scene.fog = fog
    target.dispose()

    // Compile alone doesn't upload distant landmark buffers or their canvas textures.
    const culled = scene.children.filter(mesh => mesh instanceof Mesh && mesh.frustumCulled)
    for (const mesh of culled) mesh.frustumCulled = false
    const {x,y,z} = camera.position
    tent.place(x,y,z,0)
    renderer.shadowMap.needsUpdate = true
    const viewport = renderer.getViewport(new Vector4())
    renderer.setViewport(0,0,1,1)
    this.headlamp.visible = true
    renderer.render(scene,camera)
    this.headlamp.visible = false
    renderer.render(scene,camera)
    renderer.setViewport(viewport)
    tent.hide()
    for (const mesh of culled) mesh.frustumCulled = true
    scene.remove(...variants)
    for (const mesh of variants) mesh.dispose()
    for (const mesh of depth.children) if (mesh instanceof InstancedMesh) {
      mesh.material.dispose()
      mesh.dispose()
    }
    shadow.needsUpdate = true
  }

  apply(state: WeatherState, light: Daylight, camera: PerspectiveCamera, castersChanged = false) {
    const {visibility,overcast,snow} = state
    const direct = light.sun*(1-smooth(0,cfg.sunOut,overcast))
    const brightness = light.ambient*light.ambient
    const warmth = light.warmth*(1-overcast)
    this.fog.density = fogDensity(visibility)
    this.fog.color.copy(horizon).lerp(moonSky,1-light.sun).lerp(grey,overcast).lerp(white,snow).lerp(twilight,warmth)
      .multiplyScalar(brightness)
    this.shade.zenith.value.copy(zenith).lerp(duskSky,warmth).multiplyScalar(brightness)
    this.shade.cloudAmount.value = brightness*(1-overcast)
    this.shade.glow.value = direct
    this.shade.veil.value = 1-(1-overcast)*smooth(cfg.veilFull,cfg.veilStart,visibility)

    this.sun.color.copy(sun).lerp(duskSun,light.warmth)
    this.sun.intensity = cfg.sunPower*direct
    const fill = mix(cfg.moonPower,cfg.ambientPower,light.sun)+cfg.duskFill*light.warmth
    this.hemisphere.intensity = fill*mix(1,cfg.cloudyPower,overcast)
    this.hemisphere.color.copy(skyLight).lerp(diffuse,overcast).lerp(moonSky,1-light.sun)
    this.hemisphere.groundColor.copy(groundLight).lerp(diffuse,overcast).lerp(moonGround,1-light.sun)
    this.headlamp.update(visibility,light.sun,this.fog.color)

    const far = clamp(visibility*cfg.farFactor,cfg.minFar,cfg.maxFar)
    if (Math.abs(camera.far-far)>far*cfg.farTolerance || (far===cfg.maxFar && camera.far!==far)) {
      camera.far = far
      camera.updateProjectionMatrix()
    }
    if (direct<cfg.shadowSun || visibility<cfg.shadowVisibility) {
      this.sky.position.copy(camera.position)
      this.sun.shadow.needsUpdate = false
      this.shadowsPaused = true
      return
    }
    this.update(camera.position,castersChanged || this.shadowsPaused)
    this.shadowsPaused = false
  }

  update(eye: Vector3, castersChanged = false) {
    this.sky.position.copy(eye)
    const shadow = this.sun.shadow
    if (castersChanged) shadow.needsUpdate = true
    if (eye.distanceToSquared(this.center)<q.shadowStep*q.shadowStep) return
    shadow.needsUpdate = true
    this.center.copy(eye)
    const texel = q.shadowWidth/q.shadowMap
    const p = this.sun.target.position.copy(eye)
    for (const axis of this.axes) {
      const d = p.dot(axis)
      p.addScaledVector(axis,Math.round(d/texel)*texel-d)
    }
    this.sun.position.copy(p).addScaledVector(this.direction,100)
  }
}
