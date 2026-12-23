import { surfaces } from '../../config'
import { average, packLayer, paintLayer } from './paint'
import type { SurfaceData } from './SurfaceTextures'

const {size} = surfaces

async function generate(files: string[]) {
  const ctx = new OffscreenCanvas(size,size).getContext('2d',{willReadFrequently:true})!
  const stride = size*size*4
  const data: SurfaceData = {color:new Uint8Array(4*stride),normal:new Uint8Array(4*stride),average:[]}
  for (let layer=0;layer<4;layer++) {
    const maps = paintLayer(ctx,layer)
    for (const entry of surfaces.maps) {
      if (entry.layer!==layer || !files.includes(entry.name)) continue
      try {
        const response = await fetch(import.meta.env.BASE_URL+'textures/'+entry.name)
        if (!response.ok) throw new Error('HTTP '+response.status)
        const bitmap = await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'})
        ctx.drawImage(bitmap,0,0,size,size)
        bitmap.close()
        maps[entry.map] = ctx.getImageData(0,0,size,size).data
      } catch (error) {
        console.warn('Using procedural '+entry.name,error)
      }
    }
    const color = data.color.subarray(layer*stride,(layer+1)*stride)
    packLayer(color,data.normal.subarray(layer*stride,(layer+1)*stride),size,maps)
    data.average.push(average(color))
  }
  self.postMessage(data,{transfer:[data.color.buffer,data.normal.buffer]})
}

self.onmessage = ({data}: MessageEvent<string[]>) => {
  generate(data).catch(error => self.postMessage({error:String(error)}))
}
