import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, RepeatWrapping } from 'three'
import { surfaces as s } from '../config'
import { SurfaceTextures } from './materials/SurfaceTextures'
import { surfaceShader } from './materials/surfaceShader'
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

const varyings = `
  varying vec3 vLand;
  varying vec3 vBiome;
  varying float vTrail;
`

const layers = `
  const float secondary = ${s.secondary};
  vec3 p, dx, dy, slope;
  float wallBlend, macroFade, extraFade;
  bool side;

  vec4 projection(int layer, float scale, float dominant, vec2 pos, vec2 x, vec2 y, out vec2 n) {
    vec2 uv = pos*scale;
    x *= scale;
    y *= scale;
    vec4 texel = textureGrad(surfaceColor,vec3(uv,float(layer)),x,y);
    n = vec2(0.);
    if (dominant>0.) {
      if (nearFade>0.) n = surfaceSlope(layer,uv,x,y)*dominant;
      else if (macroFade>0.) {
        mat2 turn = mat2(.8,.6,-.6,.8)/float(${s.macroScale});
        vec4 large = textureGrad(surfaceColor,vec3(turn*uv,float(layer)),turn*x,turn*y);
        texel = mix(texel,large,macroFade*dominant);
      }
    }
    return texel;
  }

  vec4 detail(int layer, float tile, float weight) {
    if (weight<=secondary || colorFade<=0.) return vec4(0.);
    float dominant = smoothstep(.5,.72,weight)*extraFade;
    vec2 n;
    vec4 texel = projection(layer,1./tile,dominant,p.xz,dx.xz,dy.xz,n);
    vec3 gradient = vec3(n.x,0.,n.y);
    if (wallBlend>0.) {
      vec4 wall = projection(layer,1./tile,dominant,side ? p.zy : p.xy,
        side ? dx.zy : dx.xy,side ? dy.zy : dy.xy,n);
      texel = mix(texel,wall,wallBlend);
      gradient = mix(gradient,side ? vec3(0.,n.y,n.x) : vec3(n,0.),wallBlend);
    }
    slope += gradient;
    return (texel-surfaceMean[layer])*(colorFade*smoothstep(secondary,2.*secondary,weight));
  }
`

export function terrainMaterial(mineral: DataTexture,maps = new SurfaceTextures()) {
  const material = new MeshLambertMaterial()
  material.onBeforeCompile = shader => {
    shader.vertexShader = varyings+'attribute vec3 biome; attribute float trail;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vLand = position;
        vTrail = trail;
        vBiome = biome;
      `)
    surfaceShader(shader,mineral,maps,varyings+layers,`
      vec2 st = vLand.xz + vLand.y*vec2(.12,-.21);
      vec3 patches = macroNoise(st);
      float broad = patches.x;
      vec2 mid = patches.yz;
      float worn = 0.;
      if (abs(vTrail)<1.6 && rangeM<float(${s.trailEnd})) {
        float lateral = abs(vTrail+.53*(mid.r-.5))+.38*(mid.g-.46);
        worn = (1.-smoothstep(.4,1.14,lateral))*(1.-smoothstep(float(${s.trailFade}),float(${s.trailEnd}),rangeM));
        worn *= smoothstep(-4.,0.,vLand.x)*(1.-smoothstep(3800.,3802.,vLand.x));
      }
      float snow = 0.;
      if (vLand.y>snowStart) snow = snowCover(vLand.y,worldNormal,broad,mid.r,worn);
      float grass = smoothstep(.025,.975,vBiome.x+${s.borderNoise}*(.5-mid.r)*4.*vBiome.x*(1.-vBiome.x));
      vec3 weights = vec3(grass*(1.-worn),(1.-grass)*(1.-worn),worn)*(1.-snow);

      p = vLand;
      p.xz += vec2(mid.r-.5,broad-.5)*float(${s.warp});
      dx = dFdx(p);
      dy = dFdy(p);
      wallBlend = 1.-smoothstep(${s.lateralFull},${s.lateralStart},worldNormal.y);
      side = abs(worldNormal.x)>abs(worldNormal.z);
      macroFade = ${s.macroBlend}*smoothstep(float(${s.normalEnd}),float(${s.macroFull}),rangeM);
      // Four color samples leave no slot for a normal or rotated macro sample.
      extraFade = 1.;
      if (snow>0. && worn>0.) {
        float smallest = min(min(weights.x,weights.y),min(weights.z,snow));
        extraFade -= smoothstep(.5*secondary,secondary,smallest);
      }
      slope = vec3(0.);
      vec4 blades = detail(0,tileSize.x,weights.x);
      vec4 ground = vec4(meadowColor(broad,mid.r,blades.rgb),surfaceMean[0].a+blades.a);
      vec3 relief = blades.rgb;
      if (grass<1. || worn>0.) {
        vec4 rubble = detail(1,tileSize.y,weights.y);
        float granite = vBiome.z/max(.001,vBiome.y+vBiome.z);
        vec4 gravel = surfaceMean[1];
        gravel.rgb = mix(gravel.rgb,surfaceMean[2].rgb,.82*granite);
        vec3 tint = vec3(1.+.47*(broad-.5)+.3*(mid.r-.5)+.23*(mid.g-.46));
        tint += vec3(.09,0.,-.12)*(mid.r-.5);
        vec4 rock = gravel+rubble;
        rock.rgb *= tint;
        ground = mix(rock,ground,grass);
        relief = mix(rubble.rgb,relief,grass);
        if (worn>0.) {
          vec4 grit = detail(1,${s.trailTile},weights.z);
          vec3 earth = mix(vec3(.135,.098,.069),vec3(.245,.182,.125),mid.r);
          vec3 path = mix(gravel.rgb*tint*1.09,earth,smoothstep(.3,.85,grass));
          path += grit.rgb*mix(.66,.36,grass);
          ground = mix(ground,vec4(path,gravel.a+grit.a),worn);
          relief = mix(relief,grit.rgb,worn);
        }
      }
      if (snow>0.) {
        vec4 cover = surfaceMean[3]+detail(3,tileSize.w,snow);
        cover.rgb *= 1.+.13*(broad-.5)+.084*(mid.r-.5);
        snow = snowEdge(snow,relief,rangeM);
        ground = mix(ground,cover,snow);
      }
      diffuseColor.rgb = ground.rgb;
      surfaceRoughness = ground.a;
      if (nearFade>0.) {
        specularFade *= 1.-smoothstep(.26,.5,grass*(1.-snow));
        slope -= worldNormal*dot(worldNormal,slope);
        normal = normalize(normal+mat3(viewMatrix)*slope*(1.-.65*worn));
      }
    `)
  }
  return material
}
