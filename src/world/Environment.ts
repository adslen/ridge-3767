import {
  ACESFilmicToneMapping, BackSide, PCFShadowMap, Color, DataTexture, DirectionalLight, FogExp2,
  HemisphereLight, InstancedMesh, Mesh, MeshDepthMaterial, Scene, ShaderMaterial, SphereGeometry,
  Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type BufferGeometry, type PerspectiveCamera, type MeshLambertMaterial,
} from 'three'
import { atmosphere as cfg, quality as q } from '../config'
import type { Celestial } from '../weather/celestial'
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
const dawnSun = new Color(cfg.dawnSun), daySun = new Color(cfg.daySun)
const noonSun = new Color(cfg.noonSun), sunset = new Color(cfg.sunset)
const dawnFill = new Color(cfg.dawnFill), noonFill = new Color(cfg.noonFill)
const duskFill = new Color(cfg.duskFillColor), nightFill = new Color(cfg.nightFill)
const dawnHorizon = new Color(cfg.dawnHorizon), duskHorizon = new Color(cfg.duskHorizon)
const sunsetGlow = new Color(cfg.sunsetGlow)
const dawnZenith = new Color(cfg.dawnZenith), noonZenith = new Color(cfg.noonZenith), duskZenith = new Color(cfg.duskZenith)
const fixedSun = new Vector3(.43,.73,.9).normalize(), vertical = new Vector3(0,1,0)
const minElevation = q.minSunElevation*Math.PI/180
const minY = Math.sin(minElevation), minXZ = Math.cos(minElevation)
const shadowCos = Math.cos(q.shadowAngle*Math.PI/180)

export class Environment {
  readonly sun = new DirectionalLight(sun,cfg.sunPower)
  readonly hemisphere = new HemisphereLight(skyLight,groundLight,cfg.ambientPower)
  readonly fog = new FogExp2(horizon,q.fog)
  readonly headlamp = new Headlamp()
  private shade = {
    horizon: {value:this.fog.color}, zenith: {value:zenith.clone()},
    cloudAmount: {value:1}, glow: {value:1}, veil: {value:0},
    sun: {value:fixedSun.clone()}, sunTint: {value:this.sun.color},
    moon: {value:new Vector3()}, moonTint: {value:new Color(cfg.moonDisc)}, moonGlow: {value:0},
    horizonTint: {value:new Color()}, horizonGlow: {value:0}, moving: {value:false},
  }
  private shadowsPaused = false
  private direction = fixedSun.clone()
  private desired = new Vector3()
  private right = new Vector3().crossVectors(this.direction,vertical).normalize()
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
      uniforms: {...this.shade, clouds:{value:mineral}},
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
        uniform vec3 sun, sunTint, moon, moonTint, horizonTint;
        uniform float moonGlow, horizonGlow;
        uniform bool moving;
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
          float cloud=smoothstep(.54,.78,w)*smoothstep(.03,.26,h);
          if (horizonGlow>0.) {
            float facing=dot(d.xz,normalize(sun.xz));
            float band=smoothstep(-.14,.02,d.y)*(1.-smoothstep(0.,.4,h));
            sky=mix(sky,horizonTint,horizonGlow*smoothstep(.4,1.,facing)*band);
          }
          vec3 cloudTint=vec3(1.,.96,.89);
          if (moving) cloudTint=mix(cloudTint,sunTint,1.-smoothstep(.04,.48,sun.y));
          sky=mix(sky,cloudTint,cloud*.73*cloudAmount);
          float visible=(1.-cloud)*smoothstep(0.,.012,h);
          float disc=smoothstep(.99984,.99995,light);
          if (!moving) {
            sky+=vec3(1.,.79,.54)*(smoothstep(.68,1.,light)*.26+smoothstep(.965,1.,light)*.69+disc)*glow;
          } else if (glow>0.) {
            float halo=.34*smoothstep(0.,.12,h)/(1.+160.*(1.-light));
            sky+=sunTint*(halo+disc*1.6)*glow*visible;
          } else if (moonGlow>0.) {
            float m=dot(d,moon);
            float halo=.018*smoothstep(.994,1.,m)/(1.+1200.*(1.-m));
            disc=smoothstep(.99983,.99991,m);
            if (disc>0.) disc*=.76+.4*texture2D(clouds,(d-moon).xy*9.).r;
            sky+=moonTint*(disc+halo)*moonGlow*visible;
          }
          gl_FragColor=vec4(mix(sky,horizon,veil),1.);
          #include <colorspace_fragment>
        }
      `,
    }))
    this.sky.renderOrder = 3
    this.sky.frustumCulled = false
    this.sun.castShadow = true
    const r = q.shadowWidth/2, shadow = this.sun.shadow
    Object.assign(shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:1,far:q.shadowFar})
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

  apply(state: WeatherState, light: Daylight, camera: PerspectiveCamera, castersChanged = false, sky?: Celestial) {
    const {visibility,overcast} = state
    const clear = 1-smooth(0,cfg.sunOut,overcast)
    const direct = light.sun*clear
    this.fog.density = fogDensity(visibility)
    this.shade.glow.value = direct
    this.shade.veil.value = 1-(1-overcast)*smooth(cfg.veilFull,cfg.veilStart,visibility)
    this.sun.intensity = cfg.sunPower*direct
    if (sky) this.movingSky(state,light,sky,clear)
    else this.fixedSky(state,light)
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

  private movingSky(state: WeatherState, light: Daylight, sky: Celestial, clear: number) {
    const {overcast,snow} = state, {dawn,dusk,noon} = sky
    const u = this.shade, fill = this.hemisphere
    const moon = sky.moon*clear, day = light.sun
    u.moving.value = true
    u.sun.value.set(sky.sunX,sky.sunY,sky.sunZ)
    this.desired.copy(u.sun.value)
    if (sky.sunY<minY) this.desired.setY(0).setLength(minXZ).setY(minY)
    if (this.direction.dot(this.desired)<=shadowCos) this.turnSun(this.desired)
    u.moon.value.set(sky.moonX,sky.moonY,sky.moonZ)
    u.moonGlow.value = cfg.moonBrightness*moon

    this.sun.color.copy(daySun).lerp(dawnSun,dawn).lerp(sunset,dusk).lerp(noonSun,noon)
    u.horizonTint.value.copy(dawnSun).lerp(sunsetGlow,dusk)
    u.horizonGlow.value = (dawn+dusk)*u.glow.value
    this.fog.color.copy(horizon).lerp(dawnHorizon,dawn).lerp(duskHorizon,dusk)
      .lerp(grey,overcast).lerp(white,snow).multiplyScalar(day*day).lerp(moonSky,cfg.nightHorizon*moon)
    u.zenith.value.copy(zenith).lerp(dawnZenith,dawn).lerp(duskZenith,dusk).lerp(noonZenith,noon)
      .multiplyScalar(day*day).lerp(moonSky,cfg.nightZenith*moon)
    u.cloudAmount.value = day*day*(1-overcast)

    fill.position.copy(vertical).lerp(u.moon.value,sky.moon).normalize()
    fill.intensity = (cfg.ambientPower*day+cfg.duskFill*light.warmth)*mix(1,cfg.cloudyPower,overcast)+cfg.nightPower*moon
    fill.color.copy(skyLight).lerp(dawnFill,dawn).lerp(duskFill,dusk).lerp(noonFill,noon)
      .lerp(diffuse,overcast).lerp(nightFill,sky.moon)
    fill.groundColor.copy(groundLight).lerp(dawnFill,dawn).lerp(noonFill,noon)
      .lerp(diffuse,overcast).lerp(moonGround,sky.moon)
  }

  private fixedSky(state: WeatherState, light: Daylight) {
    const u = this.shade
    if (u.moving.value) {
      u.moving.value = false
      u.sun.value.copy(fixedSun)
      u.horizonGlow.value = u.moonGlow.value = 0
      this.hemisphere.position.copy(vertical)
      this.turnSun(fixedSun)
    }
    const {overcast,snow} = state
    const brightness = light.ambient*light.ambient
    const warmth = light.warmth*(1-overcast)
    this.fog.color.copy(horizon).lerp(moonSky,1-light.sun).lerp(grey,overcast).lerp(white,snow).lerp(twilight,warmth)
      .multiplyScalar(brightness)
    u.zenith.value.copy(zenith).lerp(duskSky,warmth).multiplyScalar(brightness)
    u.cloudAmount.value = brightness*(1-overcast)

    this.sun.color.copy(sun).lerp(duskSun,light.warmth)
    const fill = mix(cfg.moonPower,cfg.ambientPower,light.sun)+cfg.duskFill*light.warmth
    this.hemisphere.intensity = fill*mix(1,cfg.cloudyPower,overcast)
    this.hemisphere.color.copy(skyLight).lerp(diffuse,overcast).lerp(moonSky,1-light.sun)
    this.hemisphere.groundColor.copy(groundLight).lerp(diffuse,overcast).lerp(moonGround,1-light.sun)
  }

  private turnSun(direction: Vector3) {
    this.direction.copy(direction)
    this.right.crossVectors(direction,vertical).normalize()
    this.up.crossVectors(this.right,direction)
    // New axes invalidate the texel snap even when the eye hasn't moved.
    this.center.x = Infinity
    this.sun.position.copy(this.sun.target.position).addScaledVector(direction,q.shadowDistance)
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
    this.sun.position.copy(p).addScaledVector(this.direction,q.shadowDistance)
  }
}
