import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Vector4 } from 'three'
import files from 'virtual:surface-files'
import { surfaces } from '../../config'
import { average } from './paint'

export interface SurfaceData {
  color: Uint8Array
  normal: Uint8Array
  average: number[][]
}

function texture(data: Uint8Array,size: number,srgb = false) {
  const map = new DataArrayTexture(data,size,size,4)
  if (srgb) map.colorSpace = SRGBColorSpace
  map.wrapS = map.wrapT = RepeatWrapping
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.generateMipmaps = true
  map.anisotropy = surfaces.anisotropy
  map.needsUpdate = true
  return map
}

const placeholder = new Uint8Array([105,107,58,218, 134,127,115,208, 166,166,165,202, 228,233,239,218])

export class SurfaceTextures {
  readonly color = {value:texture(placeholder,1,true)}
  readonly normal = {value:texture(new Uint8Array(Array(4).fill([128,128,255,255]).flat()),1)}
  readonly average = {value:[0,4,8,12].map(i => new Vector4().fromArray(average(placeholder.subarray(i,i+4))))}

  async load() {
    let worker: Worker | undefined
    try {
      const data = await new Promise<SurfaceData>((resolve,reject) => {
        worker = new Worker(new URL('./surface.worker.ts',import.meta.url),{type:'module'})
        worker.onmessage = ({data}) => data.error ? reject(data.error) : resolve(data)
        worker.onerror = worker.onmessageerror = reject
        worker.postMessage(files)
      })
      const means = data.average.map(a => new Vector4().fromArray(a))
      this.color.value.dispose()
      this.normal.value.dispose()
      this.color.value = texture(data.color,surfaces.size,true)
      this.normal.value = texture(data.normal,surfaces.size)
      this.average.value = means
    } catch (error) {
      console.warn('Surface textures unavailable, keeping placeholders',error)
    } finally {
      worker?.terminate()
    }
  }
}
