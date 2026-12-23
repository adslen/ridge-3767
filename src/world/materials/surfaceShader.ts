import { ShaderChunk, type DataTexture, type WebGLProgramParametersWithUniforms } from 'three'
import { surfaces as s } from '../../config'
import { altitudeToWorldY } from '../route'
import type { SurfaceTextures } from './SurfaceTextures'

export const meadowColor = `
  uniform sampler2D mineral;
  uniform vec4 surfaceMean[4];

  vec3 macroNoise(vec2 st) {
    return vec3(texture2D(mineral,st/float(${s.broadScale})).r,texture2D(mineral,st/float(${s.midScale})).rg);
  }

  vec3 meadowColor(float broad, float mid, vec3 detail) {
    float hue = smoothstep(.26,.74,.6*broad+.4*mid);
    vec3 tint = mix(vec3(.63,.89,.68),vec3(1.37,1.11,1.32),hue);
    return (surfaceMean[0].rgb+detail)*tint*(1.+.47*(broad-.5)+.3*(mid-.5));
  }
`

const common = `
  uniform sampler2DArray surfaceColor, surfaceNormal;
  const vec4 tileSize = vec4(${s.tile});
  const vec4 normalStrength = vec4(${s.normalStrength});
  const float snowStart = float(${altitudeToWorldY(s.snowStart)});
  const float snowPatches = float(${altitudeToWorldY(s.snowPatches)});
  const float snowHalf = float(${altitudeToWorldY(s.snowHalf)});
  float nearFade, colorFade, surfaceRoughness, specularFade;

  float snowCover(float y, vec3 up, float broad, float mid, float worn) {
    float drift = mix(broad,mid,.37)-${s.snowCenter} + (up.x-up.z)*${s.snowLee};
    float level = ${s.snowGradient}*(y-snowHalf)/(snowHalf-snowStart);
    float patches = smoothstep(-${s.snowEdge},${s.snowEdge},level+drift);
    return patches*smoothstep(snowStart,snowPatches,y)
      *smoothstep(${s.snowSlope},${s.snowFlat},up.y)*(1.-${s.snowTrail}*worn);
  }

  float snowEdge(float cover, vec3 detail, float rangeM) {
    float height = clamp(dot(detail,vec3(.6,1.2,.2)),-.36,.36);
    float filled = smoothstep(.43,.57,cover-height);
    return mix(filled,cover,smoothstep(float(${s.snowDetailFade}),float(${s.snowDetailEnd}),rangeM));
  }

  vec2 surfaceSlope(int layer, vec2 uv, vec2 dx, vec2 dy) {
    vec2 n = textureGrad(surfaceNormal,vec3(uv,float(layer)),dx,dy).xy*2.-1.;
    return n*normalStrength[layer]*nearFade;
  }
`

const lighting = ShaderChunk.lights_lambert_pars_fragment.replace(
  'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
  `$&
    if (specularFade>0. && dotNL>0.) {
      vec3 halfDir = normalize(directLight.direction+geometryViewDir);
      float gloss = 1.-surfaceRoughness;
      float power = 4.+124.*gloss*gloss;
      float lobe = D_BlinnPhong(power,max(0.,dot(geometryNormal,halfDir)));
      reflectedLight.directSpecular += irradiance*(.25*float(${s.specular})*specularFade*lobe);
    }`)

export function surfaceShader(shader: WebGLProgramParametersWithUniforms,mineral: DataTexture,
                              maps: SurfaceTextures,functions: string,body: string) {
  Object.assign(shader.uniforms,{
    mineral:{value:mineral},surfaceMean:maps.average,surfaceColor:maps.color,surfaceNormal:maps.normal,
  })
  shader.fragmentShader = meadowColor+common+functions+shader.fragmentShader
    .replace('#include <lights_lambert_pars_fragment>',lighting)
    .replace('#include <normal_fragment_maps>',`
      float rangeM = length(vViewPosition);
      nearFade = 1.-smoothstep(float(${s.normalFade}),float(${s.normalEnd}),rangeM);
      specularFade = nearFade;
      colorFade = 1.-smoothstep(float(${s.colorFade}),float(${s.colorEnd}),rangeM);
      vec3 worldNormal = normal*mat3(viewMatrix);
      ${body}
    `)
    .replace('#include <envmap_fragment>',`
      outgoingLight += reflectedLight.directSpecular;
      #include <envmap_fragment>
    `)
}
