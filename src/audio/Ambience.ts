import { audio as cfg } from '../config'
import type { WeatherState } from '../weather/Weather'
import { random } from '../world/noise'

export interface AmbienceState {
  camping: boolean
  muted: boolean
  active: boolean
}

const silent = {windGain:0,windHz:0,rainGain:0,snowGain:0,cutoff:0}

export function ambienceLevels(state: WeatherState, flags: AmbienceState, out = {...silent}) {
  const gain = flags.muted || !flags.active ? 0 : flags.camping ? cfg.campGain : 1
  out.windGain = gain*cfg.windGain*state.wind
  out.windHz = cfg.windHz+cfg.hzPerSpeed*state.wind
  out.rainGain = gain*cfg.rainGain*state.rain
  out.snowGain = gain*cfg.snowGain*state.snow
  out.cutoff = flags.camping ? cfg.campCutoff : cfg.cutoff
  return out
}

export class Ambience {
  private graph?: ReturnType<typeof createGraph>
  private active = false
  private levels = {...silent}
  private previous = {...silent}

  start() {
    if (!this.graph) {
      if (typeof AudioContext==='undefined') return
      try {
        this.graph = createGraph(new AudioContext())
      } catch {
        return
      }
    }
    this.active = true
    void this.graph.context.resume().catch(ignoreUnavailable)
  }

  update(state: WeatherState, flags: AmbienceState) {
    if (!this.graph) return
    const {context,params} = this.graph
    if (flags.active!==this.active) {
      this.active = flags.active
      const change = this.active ? context.resume() : context.suspend()
      void change.catch(ignoreUnavailable)
    }
    const levels = ambienceLevels(state,flags,this.levels)
    const now = context.currentTime
    for (const key of targets) {
      const next = levels[key]
      const step = key==='windHz' || key==='cutoff' ? cfg.frequencyStep : cfg.gainStep
      if (next===this.previous[key] || (next!==0 && Math.abs(next-this.previous[key])<step)) continue
      params[key].setTargetAtTime(next,now,cfg.smoothing)
      this.previous[key] = next
    }
  }
}

const targets = Object.keys(silent) as (keyof typeof silent)[]
function ignoreUnavailable() {}

function createGraph(context: AudioContext) {
  const noise = context.createBuffer(1,context.sampleRate*cfg.seconds,context.sampleRate)
  const samples = noise.getChannelData(0), rand = random(cfg.seed)
  for (let i=0;i<samples.length;i++) samples[i] = rand()*2-1
  samples[samples.length-1] = samples[0]
  const source = context.createBufferSource()
  source.buffer = noise
  source.loop = true

  function gain(value: number) {
    const node = context.createGain()
    node.gain.value = value
    return node
  }
  function filter(type: BiquadFilterType, hz: number) {
    const node = context.createBiquadFilter()
    node.type = type
    node.frequency.value = hz
    return node
  }

  const master = gain(cfg.master), cover = filter('lowpass',cfg.cutoff)
  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = cfg.threshold
  limiter.ratio.value = cfg.ratio
  cover.connect(master).connect(limiter).connect(context.destination)

  const wind = gain(0), band = filter('bandpass',cfg.windHz)
  const gust = context.createOscillator(), modulation = gain(1)
  band.Q.value = cfg.windQ
  gust.frequency.value = cfg.gustRate
  gust.connect(gain(cfg.gustDepth)).connect(modulation.gain)
  source.connect(band).connect(modulation).connect(wind).connect(cover)

  const rain = gain(0), snow = gain(0)
  source.connect(filter('highpass',cfg.rainHz)).connect(rain).connect(cover)
  source.connect(filter('lowpass',cfg.rumbleHz)).connect(gain(cfg.rumbleGain)).connect(rain)
  source.connect(filter('lowpass',cfg.snowHz)).connect(snow).connect(cover)
  source.start()
  gust.start()
  return {
    context,
    params: {windGain:wind.gain,windHz:band.frequency,rainGain:rain.gain,snowGain:snow.gain,cutoff:cover.frequency},
  }
}
