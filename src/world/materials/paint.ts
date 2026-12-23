import { surfaces } from '../../config'
import { hash, mix, random, smooth } from '../noise'

type Pixels = Uint8ClampedArray<ArrayBuffer>
type Context = OffscreenCanvasRenderingContext2D
type Paint = 'albedo' | 'height' | 'roughness'

export function normals(height: Pixels,size: number,gain: number) {
  const data = new Uint8ClampedArray(height.length)
  const row = size*4
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const i = y*row+x*4
    const dx = height[x ? i-4 : i+row-4]-height[x+1<size ? i+4 : i-row+4]
    // Canvas rows run down, positive OpenGL V runs up.
    const dy = height[y+1<size ? i+row : i+row-height.length]-height[y ? i-row : i-row+height.length]
    const z = 510/gain, scale = 127.5/Math.sqrt(dx*dx+dy*dy+z*z)
    data[i] = 127.5+dx*scale
    data[i+1] = 127.5+dy*scale
    data[i+2] = 127.5+z*scale
    data[i+3] = 255
  }
  return data
}

const linear = Float64Array.from({length:256},(_,i) => {
  const c = i/255
  return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4
})

export function average(color: Uint8Array) {
  let r = 0, g = 0, b = 0, a = 0
  for (let i=0;i<color.length;i+=4) {
    r+=linear[color[i]]
    g+=linear[color[i+1]]
    b+=linear[color[i+2]]
    a+=color[i+3]
  }
  const count = color.length/4
  return [r/count,g/count,b/count,a/(255*count)]
}

export function packLayer(color: Uint8Array,normal: Uint8Array,size: number,
                          maps: {albedo: Pixels; roughness: Pixels; normal: Pixels}) {
  const row = size*4
  for (let y=0;y<size;y++) {
    const start = y*row, dest = (size-y-1)*row
    normal.set(maps.normal.subarray(start,start+row),dest)
    for (let x=0;x<row;x+=4) {
      const i = start+x, k = dest+x
      color[k] = maps.albedo[i]
      color[k+1] = maps.albedo[i+1]
      color[k+2] = maps.albedo[i+2]
      color[k+3] = maps.roughness[i]
    }
  }
}

function rgb(r: number,g=r,b=r) {
  return 'rgb('+Math.round(r)+','+Math.round(g)+','+Math.round(b)+')'
}

export function paint(ctx: Context,layer: number,map: Paint,size: number,seed: number) {
  const rand = random(seed+layer)
  const scale = size/1024
  const color = (albedo: string,height: number,rough: number) =>
    map==='albedo' ? albedo : rgb(map==='height' ? height : rough)
  ctx.fillStyle = color(['#433827','#675e53','#a8a8a7','#e4e9ef'][layer],layer<2 ? 24 : 128,218)
  ctx.fillRect(0,0,size,size)

  function polygon(points: number[],tone: string) {
    let left=size, right=0, top=size, bottom=0
    for (let i=0;i<points.length;i+=2) {
      left=Math.min(left,points[i])
      right=Math.max(right,points[i])
      top=Math.min(top,points[i+1])
      bottom=Math.max(bottom,points[i+1])
    }
    ctx.fillStyle = tone
    ctx.beginPath()
    for (let x=right>size ? -size : 0;x<=(left<0 ? size : 0);x+=size)
      for (let y=bottom>size ? -size : 0;y<=(top<0 ? size : 0);y+=size) {
        ctx.moveTo(points[0]+x,points[1]+y)
        for (let k=2;k<points.length;k+=2) ctx.lineTo(points[k]+x,points[k+1]+y)
        ctx.closePath()
      }
    ctx.fill()
  }

  function blade(x: number,y: number,a: number,len: number,w: number,bend: number,tone: string) {
    const c = Math.cos(a), s = Math.sin(a)
    const u = x+c*len*.52-s*bend, v = y+s*len*.52+c*bend
    polygon([x-s*w,y+c*w,u-s*w,v+c*w,x+c*len,y+s*len,u+s*w*.55,v-c*w*.55,x+s*w,y-c*w],tone)
  }

  function grit(count: number,radius: number) {
    for (let i=0;i<count*scale*scale;i++) {
      const x=rand()*size, y=rand()*size, t=rand(), r=(.6+rand()**3*radius)*scale
      const shade = layer===1 ? 82+t*83 : 54+t*114
      const tint = layer===2 ? rgb(t<.65 ? 87+t*61 : 160+t*57) : rgb(shade+6,shade,shade-8-rand()*13)
      const tone = color(tint,80+t*88,225-t*46)
      polygon([x-r,y,x-r*.4,y-r*.65,x+r*.6,y-r*rand(),x+r,y+r*.4,x+r*.2,y+r*rand()],tone)
    }
  }

  if (layer===0) {
    grit(9600,3)
    for (let i=0;i<7200*scale*scale;i++) {
      const x=rand()*size, y=rand()*size, a=rand()*Math.PI*2
      const dead = rand()<.34
      for (let j=0;j<7;j++) {
        const t = (rand()*.76+.24*i/(7200*scale*scale))
        const tone = dead ? rgb(78+t*111,55+t*103,32+t*68) : rgb(49+t*94,59+t*91,23+t*51)
        blade(x+(rand()-.5)*14*scale,y+(rand()-.5)*14*scale,a+(rand()-.5)*2.3,
          (8+rand()*53)*scale,(.36+rand()*1.32)*scale,(rand()-.5)*14*scale,
          color(tone,65+t*130,232-t*43))
      }
    }
    for (let i=0;i<1500*scale*scale;i++) {
      const t = 80+rand()*115
      blade(rand()*size,rand()*size,rand()*6.28,(3+rand()*22)*scale,(.4+rand()**4*3)*scale,
        rand()*3*scale,color(rgb(t,t*.79,t*.49),t,209))
    }
  }
  if (layer===1) {
    grit(38000,3.6)
    for (const [count,min,max] of [[13000,2,9],[2600,8,20],[580,17,46]]) {
      for (let i=0;i<count*scale*scale;i++) {
        const x=rand()*size, y=rand()*size, a=rand()*Math.PI, c=Math.cos(a), s=Math.sin(a)
        const r=mix(min,max,rand()**1.6)*scale, aspect=.38+rand()*.56
        const points: number[] = []
        const n = 4+Math.floor(rand()*4)
        for (let k=0;k<n;k++) {
          const angle = (k+rand()*.58)*2*Math.PI/n
          const u=Math.cos(angle)*r*(.65+.42*rand()), v=Math.sin(angle)*r*aspect
          points.push(x+c*u-s*v,y+s*u+c*v)
        }
        const t = 107+rand()*63, warm=8+rand()*13, h=75+rand()*90+max
        const rim = t*(.73+rand()*.19)
        polygon(points,color(rgb(rim+5,rim,rim-5),45,232))
        const inset = points.map((v,k) => mix(v,k%2 ? y : x,.015+rand()*.14))
        polygon(inset,color(rgb(t+warm*.56,t,t-warm),h,231-(t-86)*.5))
        const facet = t-15+rand()*27
        polygon([x,y,...inset.slice(0,6)],color(rgb(facet+warm*.45,facet,facet-warm),h-27,199))
        if (max>9) {
          for (let j=0;j<inset.length;j+=2) {
            const k=(j+2)%inset.length, chip=t*(.8+rand()*.31)
            const u=inset[j], v=inset[j+1]
            polygon([u,v,inset[k],inset[k+1],mix(u,x,.12+rand()*.38),mix(v,y,.12+rand()*.38)],
              color(rgb(chip+6,chip,chip-warm*.7),h-15-rand()*39,209))
          }
        }
      }
    }
  }
  if (layer===2) {
    grit(4800,4.5)
    function crack(x: number,y: number,a: number,n: number,w: number) {
      for (let i=0;i<n;i++) {
        a+=(rand()-.5)*.66
        const d=(6+rand()*18)*scale
        const width = w*(1-i/n)*(.6+rand()*.8)
        blade(x,y,a,d+width,width*2.6,0,color('#898783',92,233))
        blade(x,y,a,d+width,width,0,color('#383837',48,241))
        x+=Math.cos(a)*d
        y+=Math.sin(a)*d
        if (w>1.2*scale && rand()<.12) crack(x,y,a+rand()*2-1,7,w*.48)
      }
    }
    for (let i=0;i<13*scale*scale;i++)
      crack(rand()*size,rand()*size,rand()*6.28,10+Math.floor(rand()*23),(1+rand()*2.2)*scale)
  }
}

// Periodic value noise, interpolated from a small grid for each octave.
function clouds(size: number,n: number,seed: number,rows=n) {
  const grid = Float32Array.from({length:n*rows},(_,i) => hash(i%n,Math.floor(i/n),seed)-.5)
  const field = new Float32Array(size*size)
  for (let y=0;y<size;y++) {
    const v=y*rows/size, j=Math.floor(v), a=j*n, b=(j+1)%rows*n
    const f=smooth(0,1,v-j)
    for (let x=0;x<size;x++) {
      const u=x*n/size, i=Math.floor(u), k=(i+1)%n, t=smooth(0,1,u-i)
      field[y*size+x]=mix(mix(grid[a+i],grid[a+k],t),mix(grid[b+i],grid[b+k],t),f)
    }
  }
  return field
}

export function paintLayer(ctx: Context,layer: number) {
  const {size,seed} = surfaces
  function pixels(map: Paint) {
    paint(ctx,layer,map,size,seed)
    return ctx.getImageData(0,0,size,size).data
  }
  return finishLayer(layer,pixels('albedo'),pixels('height'),pixels('roughness'))
}

export function finishLayer(layer: number,albedo: Pixels,height: Pixels,roughness: Pixels) {
  const {size,seed,heightGain} = surfaces
  const rand=random(seed+80+layer)
  const broad=clouds(size,8,seed+layer), mid=clouds(size,39,seed+layer+4), fine=clouds(size,168,seed+layer+8)
  const crystal=layer===2 ? clouds(size,Math.floor(size*.58),seed+19) : null
  const strata=layer===2 ? clouds(size,5,seed+29,11) : null
  const tau=2*Math.PI/size
  for (let k=0;k<size*size;k++) {
    const i=4*k, grain=rand()-.5, patch=broad[k]+.61*mid[k]+.31*fine[k]
    let tint=patch*38+grain*29, relief=patch*32+grain*26
    if (layer===1) {
      const fleck = grain+fine[k]*.6
      tint=patch*24+grain*26+fine[k]*29+Math.sign(fleck)*smooth(.55,.79,Math.abs(fleck))*32
      relief+=fine[k]*45
    } else if (crystal && strata) {
      const mineral = crystal[k]*.91+grain*.63
      const vein = smooth(.1,0,Math.abs(strata[k]+.34*broad[k]+.08*mid[k]))
      const stain = broad[k]*53+mid[k]*32+fine[k]*22+vein*10+1
      const crust = smooth(.26,.4,mid[k]+fine[k]*.72+broad[k]*.35+mineral*.34)
      const dark = smooth(-.22,-.42,broad[k]), ochre = smooth(.32,.44,broad[k])
      const grey = 130-79*dark
      albedo[i]=mix(albedo[i],grey+43*ochre-9,crust)
      albedo[i+1]=mix(albedo[i+1],grey,crust)
      albedo[i+2]=mix(albedo[i+2],grey-5-38*ochre-11*dark,crust)
      tint=mineral*78+stain*(1-.77*crust)
      relief=stain*.87+mineral*57+crust*48
    } else if (layer===3) {
      const phase = (k%size*3+Math.floor(k/size)*13)*tau+broad[k]*5+mid[k]*.64
      const ridge = Math.sin(phase)+.33*Math.sin(2*phase+.63)+.23*Math.sin(phase*5+mid[k]*3)
      tint=4.3*ridge+patch*8+grain*13
      relief=48*ridge+grain*22+fine[k]*15
    }
    albedo[i]+=tint
    albedo[i+1]+=tint
    albedo[i+2]+=tint
    height[i]+=relief
    roughness[i]+=grain*24-patch*29
  }
  return {albedo,normal:normals(height,size,heightGain[layer]),roughness}
}
