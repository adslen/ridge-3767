import { Color, type DataTexture, MeshLambertMaterial } from 'three'
import { surfaces as s } from '../../config'
import type { SurfaceTextures } from './SurfaceTextures'
import { surfaceShader } from './surfaceShader'

export function rockMaterial(mineral: DataTexture,maps: SurfaceTextures): MeshLambertMaterial {
  const stone = new MeshLambertMaterial({flatShading:true})
  stone.onBeforeCompile = shader => {
    const tint = new Color(s.rockTint)
    const varyings = `
      varying vec4 rockPos;
      varying vec2 rockUv;
      varying vec3 rockU, rockV;
    `
    shader.vertexShader = varyings+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      vColor.rgb *= vec3(${1/tint.r},${1/tint.g},${1/tint.b});
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 center = instanceMatrix[3].xyz;
      mat3 axes = mat3(instanceMatrix);
      vec3 scale = vec3(length(axes[0]),length(axes[1]),length(axes[2]));
      rockPos.xyz = (instanceMatrix*vec4(position,1.)).xyz;
      rockPos.w = (rockPos.y-center.y)/scale.y;
      vec3 face = abs(normal/scale);
      int axis = face.x>face.y && face.x>face.z ? 0 : face.y>face.z ? 1 : 2;
      vec3 h = fract(center*vec3(.1031,.1030,.0973));
      h += dot(h,h.yxz+33.33);
      h = fract((h.xxy+h.yzz)*h.zyx);
      // Swapping axes and signing both gives all eight tile orientations.
      ivec2 plane = ivec2(axis==0 ? 2 : 0,axis==1 ? 2 : 1);
      if (h.z<.5) plane = plane.yx;
      vec2 flip = step(vec2(.5),fract(h.z*vec2(2.,4.)))*2.-1.;
      int u = plane.x, v = plane.y;
      vec3 local = position*scale;
      rockUv = vec2(local[u],local[v])*flip/float(${s.tile[2]})+h.xy;
      rockU = axes[u]*(flip.x/scale[u]);
      rockV = axes[v]*(flip.y/scale[v]);
    `)
    surfaceShader(shader,mineral,maps,varyings,`
      vec2 stains = texture2D(mineral,(rockPos.xz+rockPos.y*vec2(.58,.74))/float(${s.mossScale})).rg;
      float moss = smoothstep(.69,.83,stains.r*.64+stains.g*.36);
      vec2 uv = rockUv;
      vec2 dx = dFdx(uv), dy = dFdy(uv);
      vec4 stone = surfaceMean[2];
      if (colorFade>0.) stone = mix(stone,textureGrad(surfaceColor,vec3(uv,2.),dx,dy),colorFade);
      float snow = 0.;
      if (rockPos.y>snowStart) {
        vec3 patches = macroNoise(rockPos.xz+rockPos.y*vec2(.12,-.21));
        snow = snowCover(rockPos.y,worldNormal,patches.x,patches.y,0.);
        snow = snowEdge(snow,stone.rgb-surfaceMean[2].rgb,rangeM);
      }
      if (nearFade>0. && snow<1.) {
        vec2 n = surfaceSlope(2,uv,dx,dy);
        vec3 slope = n.x*rockU+n.y*rockV;
        slope -= worldNormal*dot(slope,worldNormal);
        normal = normalize(normal+mat3(viewMatrix)*slope*(1.65*(1.-snow)));
      }
      stone.rgb *= diffuseColor.rgb*mix(.56,1.,smoothstep(-.12,.74,rockPos.w));
      stone.rgb *= mix(vec3(.62+stains.r*.48+stains.g*.32),vec3(.62,.68,.57),moss);
      diffuseColor.rgb = mix(stone.rgb,surfaceMean[3].rgb,snow);
      surfaceRoughness = mix(stone.a,surfaceMean[3].a,snow);
    `)
  }
  return stone
}
