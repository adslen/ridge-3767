import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, RepeatWrapping } from 'three'
import { clamp, hash, mix, random, smooth } from './noise'

// R is cloud/vegetation noise, G is grit and embedded gravel, BA is the baked surface gradient.
export function mineralTexture() {
  const size = 256, data = new Uint8Array(size*size*4)
  const height = new Float32Array(size*size)
  const index = (x: number,z: number) => ((z+size)%size)*size+(x+size)%size
  const tile = (x: number,z: number,n: number) => hash((x+n)%n,(z+n)%n)
  function patch(x: number,z: number,n: number) {
    const i = Math.floor(x), j = Math.floor(z)
    const u = smooth(0,1,x-i), v = smooth(0,1,z-j)
    return mix(mix(tile(i,j,n),tile(i+1,j,n),u),mix(tile(i,j+1,n),tile(i+1,j+1,n),u),v)
  }
  for (let j = 0; j<size; j++) for (let i = 0; i<size; i++) {
    const x = i/16, z = j/16, k = j*size+i
    const grain = hash(i,j)-.5
    data[4*k] = 255*(patch(x/2,z/2,8)*.53+patch(x,z,16)*.27+patch(x*2,z*2,32)*.14+patch(x*4,z*4,64)*.06)
    data[4*k+1] = 255*(.46+.42*grain)
    height[k] = .22*grain
  }
  const rand = random(1407)
  for (let n=0;n<3500;n++) {
    const x = rand()*size, z = rand()*size
    const r = 1+rand()**4*6, aspect = 1+rand()*1.65, angle = rand()*Math.PI
    const c = Math.cos(angle), s = Math.sin(angle), tone = .22+rand()*.61
    for (let j=Math.floor(z-r);j<=z+r;j++) for (let i=Math.floor(x-r);i<=x+r;i++) {
      const u = ((i-x)*c+(j-z)*s)/r, v = ((j-z)*c-(i-x)*s)*aspect/r
      const k = index(i,j)
      const d = Math.max(Math.abs(u),Math.abs(v),.76*Math.abs(u+v),.64*Math.abs(u-v))+.14*height[k]
      if (d>1) continue
      height[k] = Math.min(r*.24,1)*smooth(1,.54,d)
      data[4*k+1] = 255*clamp(tone+.09*u-.17*smooth(.6,1,d)+.12*(hash(i,j)-.5))
    }
  }
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const k = 4*index(i,j)
    data[k+2] = 255*clamp(.5+.48*(height[index(i-1,j)]-height[index(i+1,j)]))
    data[k+3] = 255*clamp(.5+.48*(height[index(i,j-1)]-height[index(i,j+1)]))
  }
  const texture = new DataTexture(data,size,size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = 1
  texture.needsUpdate = true
  return texture
}

export const meadowColor = `
  vec3 meadowColor(float broad, float mid, float grit) {
    float tint = smoothstep(.26,.73,.53*broad+.34*mid+.13*grit);
    return mix(vec3(.085,.107,.037),vec3(.38,.287,.11),tint);
  }
`

export function terrainMaterial(mineral: DataTexture) {
  const material = new MeshLambertMaterial()
  material.onBeforeCompile = shader => {
    shader.uniforms.mineral = { value: mineral }
    const varyings = `
      varying vec3 vLand;
      varying vec3 vBiome;
      varying float vTrail;
    `
    shader.vertexShader = varyings+'attribute vec3 biome; attribute float trail;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vLand = position;
        vTrail = trail;
        vBiome = biome;
      `)
    shader.fragmentShader = meadowColor+varyings+'uniform sampler2D mineral;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`
        vec2 st = vLand.xz + vLand.y*vec2(.12,-.21);
        float broad = texture2D(mineral,st/410.).r;
        vec2 mid = texture2D(mineral,st/37.).rg;
        vec2 uv = st/2.35;
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        float rangeM = length(vViewPosition);
        vec2 grit = vec2(.5,.45);
        float lateral = abs(vTrail+.53*(mid.r-.5));
        float worn = (1.-smoothstep(.4,1.14,lateral))*(1.-smoothstep(65.,180.,rangeM));
        worn *= smoothstep(-4.,0.,vLand.x)*(1.-smoothstep(3800.,3802.,vLand.x));
        if (rangeM<60.) {
          vec4 detail = textureGrad(mineral,uv,dx,dy);
          float fade = 1.-smoothstep(18.,60.,rangeM);
          grit = mix(grit,detail.rg,fade);
          vec2 slope = (detail.ba-.5)*fade*mix(1.28-.98*vBiome.r,.48,worn);
          normal = normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y));
        }
        vec3 grass = meadowColor(broad,mid.r,grit.r);
        grass *= .65+.48*grit.r+.25*grit.g;
        vec3 scree = mix(vec3(.115,.103,.09),vec3(.36,.32,.265),mid.r)*(.36+1.36*grit.g);
        vec3 gaps = mix(vec3(.052,.051,.049),vec3(.23,.218,.19),grit.g);
        gaps += vec3(.055,.065,.018)*smoothstep(.63,.79,grit.r);
        vec3 soil = mix(vec3(.16,.095,.05),vec3(.34,.225,.14),grit.r);
        soil += vec3(.19,.19,.17)*smoothstep(.62,.85,grit.g);
        vec3 ground = grass*vBiome.r + (scree*vBiome.g + gaps*vBiome.b)*(.6+.86*mid.g);
        diffuseColor.rgb = mix(ground,soil*(.79+.46*grit.g),worn*(.94-.37*vBiome.b))
          *(.61+.47*broad+.3*mid.r);
      `)
  }
  return material
}
