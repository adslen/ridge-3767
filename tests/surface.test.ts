import { afterEach, expect, test, vi } from 'vitest'
import { DataTexture, NoColorSpace, ShaderLib, SRGBColorSpace, type WebGLProgramParametersWithUniforms } from 'three'
import { surfaces } from '../src/config'
import { average, finishLayer, normals, packLayer, paint } from '../src/world/materials/paint'
import { SurfaceTextures } from '../src/world/materials/SurfaceTextures'
import { terrainMaterial } from '../src/world/terrainMaterial'
import files from 'virtual:surface-files'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('the twelve override names address one map of one array layer',() => {
  expect(surfaces.maps).toHaveLength(12)
  for (const [layer,name] of ['meadow','scree','stone','snow'].entries())
    for (const map of ['albedo','normal','roughness'])
      expect(surfaces.maps).toContainEqual({name:name+'_'+map+'.jpg',layer,map})
  for (const file of files) expect(surfaces.maps.some(m => m.name===file)).toBe(true)
})

test('flat height yields a neutral OpenGL normal',() => {
  const flat = normals(new Uint8ClampedArray(36).fill(100),3,2)
  for (let i=0;i<36;i+=4) expect([...flat.slice(i,i+3)]).toEqual([128,128,255])
})

test('height increasing right and down tilts left and up, wrapping both seams',() => {
  const height = new Uint8ClampedArray(36)
  height[5*4] = height[7*4] = 255
  const data = normals(height,3,2)
  expect([...data.slice(16,19)]).toEqual([54,201,201])
  expect(data[3*4]).toBeGreaterThan(128)
  expect(data[1*4+1]).toBeLessThan(128)
})

test('packing flips both maps to GL rows and preserves albedo even at zero roughness',() => {
  const color = new Uint8Array(16), normal = new Uint8Array(16)
  const albedo = new Uint8ClampedArray([41,83,197,255, 9,8,7,255, 1,2,3,255, 4,5,6,255])
  const roughness = new Uint8ClampedArray([0,8,9,255, 1,0,0,255, 243,0,0,255, 99,0,0,255])
  packLayer(color,normal,2,{albedo,roughness,normal:albedo})
  expect([...color]).toEqual([1,2,3,243, 4,5,6,99, 41,83,197,0, 9,8,7,1])
  expect([...normal.slice(8,12)]).toEqual([41,83,197,255])
})

test('the mean decodes each sRGB channel before averaging and keeps roughness linear',() => {
  const [r,g,b,a] = average(new Uint8Array([0,128,10,64, 255,128,0,192]))
  expect(r).toBe(.5)
  expect(g).toBeCloseTo(.215861,6)
  expect(b).toBeCloseTo(.001518,6)
  expect(a).toBeCloseTo(128/255,6)
})

test('granite has dense fine grain with sparse dark and coloured crusts',() => {
  const count = surfaces.size**2
  const flat = (tone: number) => new Uint8ClampedArray(count*4).fill(tone)
  const {albedo} = finishLayer(2,flat(168),flat(128),flat(218))
  let contrast = 0, dark = 0, green = 0, ochre = 0
  for (let i=4;i<albedo.length;i+=4) {
    contrast += Math.abs(albedo[i]-albedo[i-4])
    if (albedo[i]<92) dark++
    if (albedo[i+1]>albedo[i+2]+5) green++
    if (albedo[i]>albedo[i+1]+10) ochre++
  }
  expect(contrast/count).toBeGreaterThan(10)
  expect(contrast/count).toBeLessThan(21)
  expect(dark/count).toBeLessThan(.01)
  expect(green/count).toBeLessThan(.04)
  expect(ochre).toBeGreaterThan(0)
  expect(ochre).toBeLessThan(green)
})

test('a load replaces the values already bound by Lambert and disposes both placeholders',async () => {
  const maps = new SurfaceTextures()
  const shader = {...ShaderLib.lambert,uniforms:{}} as WebGLProgramParametersWithUniforms
  terrainMaterial(new DataTexture(),maps).onBeforeCompile(shader,null!)
  const {surfaceMean,surfaceNormal,surfaceColor} = shader.uniforms
  const disposed = vi.fn(), terminate = vi.fn()
  for (const map of [surfaceColor.value,surfaceNormal.value]) {
    expect(map.image).toMatchObject({width:1,height:1,depth:4})
    map.addEventListener('dispose',disposed)
  }
  const data = {color:new Uint8Array(16),normal:new Uint8Array(16),average:Array(4).fill([.11,.12,.13,.88])}
  vi.stubGlobal('Worker',class {
    terminate = terminate
    onmessage!: (event: {data: typeof data}) => void
    postMessage(list: string[]) {
      expect(list).toEqual(files)
      this.onmessage({data})
    }
  })
  await maps.load()
  expect(disposed).toHaveBeenCalledTimes(2)
  expect(terminate).toHaveBeenCalledOnce()
  expect(surfaceMean.value[0].toArray()).toEqual(data.average[0])
  expect(surfaceColor.value.image.data).toBe(data.color)
  expect(surfaceNormal.value.image.data).toBe(data.normal)
  expect(surfaceColor.value.colorSpace).toBe(SRGBColorSpace)
  expect(surfaceNormal.value.colorSpace).toBe(NoColorSpace)
  expect(surfaceColor.value.anisotropy).toBe(2)
  expect(surfaceNormal.value.anisotropy).toBe(2)
})

test('a failed worker resolves with the original placeholders',async () => {
  const warn = vi.spyOn(console,'warn').mockImplementation(() => {})
  const maps = new SurfaceTextures(), terminate = vi.fn()
  const color = maps.color.value, normal = maps.normal.value, mean = maps.average.value
  vi.stubGlobal('Worker',class {
    terminate = terminate
    onerror!: (error: Error) => void
    postMessage() { this.onerror(new Error('no canvas')) }
  })
  await maps.load()
  expect(warn).toHaveBeenCalledOnce()
  expect(terminate).toHaveBeenCalledOnce()
  expect(maps.color.value).toBe(color)
  expect(maps.normal.value).toBe(normal)
  expect(maps.average.value).toBe(mean)
})

function recording(seed: number,size = 64) {
  const calls: (string|number)[][] = []
  const ctx = {
    set fillStyle(tone: string) { calls.push(['color',tone]) },
    fillRect(...args: number[]) { calls.push(['rect',...args]) },
    beginPath() { calls.push(['begin']) },
    moveTo(x: number,y: number) { calls.push(['move',x,y]) },
    lineTo(x: number,y: number) { calls.push(['line',x,y]) },
    closePath() { calls.push(['close']) },
    fill() { calls.push(['fill']) },
  }
  paint(ctx as OffscreenCanvasRenderingContext2D,0,'albedo',size,seed)
  return calls
}

test('paint replays the same paths and tones for a seed',() => {
  expect(recording(43)).toEqual(recording(43))
  expect(recording(43)).not.toEqual(recording(44))
})

test('edge-crossing blades repeat on the opposite edges of the tile',() => {
  const size = 128
  let horizontal = 0, vertical = 0
  let moves: number[][] = []
  for (const [op,x,y] of recording(43,size)) {
    if (op==='begin') moves = []
    if (op!=='move') continue
    for (const [u,v] of moves) {
      if (v===y) {
        expect(Math.abs(Number(x)-u)).toBeCloseTo(size)
        horizontal++
      }
      if (u===x) {
        expect(Math.abs(Number(y)-v)).toBeCloseTo(size)
        vertical++
      }
    }
    moves.push([Number(x),Number(y)])
  }
  expect(horizontal).toBeGreaterThan(0)
  expect(vertical).toBeGreaterThan(0)
})
