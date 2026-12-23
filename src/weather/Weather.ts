import { visibilityScale, weather as cfg } from '../config'
import { mix, noise, random, smooth } from '../world/noise'

export const kinds = ['clear','wind','fog','rain','blizzard'] as const
export type WeatherKind = typeof kinds[number]
export type WeatherState = typeof cfg.targets.clear
export const weatherLabels: Record<WeatherKind,string> = {
  clear: '晴朗', wind: '大风', fog: '浓雾', rain: '冻雨', blizzard: '暴风雪',
}

export function fogDensity(visibility: number) {
  return visibilityScale/visibility
}

export function weights(kindOut: WeatherKind, altitude: number, hour: number, out = {...cfg.base}) {
  out.clear = cfg.base.clear
  out.wind = cfg.base.wind*mix(1,cfg.windBoost,smooth(cfg.windStart,cfg.ridge,altitude))
  out.fog = cfg.base.fog*(hour>=cfg.fogStart && hour<cfg.fogEnd ? cfg.fogBoost : 1)
  out.rain = cfg.base.rain
  out.blizzard = cfg.base.blizzard*smooth(cfg.snowLine,cfg.ridge,altitude)
  out[kindOut] = 0
  return out
}

export class Weather {
  private readonly current = {...cfg.targets.clear}
  readonly state: Readonly<WeatherState> = this.current
  private readonly from = {...cfg.targets.clear}
  private readonly chances = {...cfg.base}
  private target: WeatherKind = 'clear'
  private rand: () => number
  private time = 0
  private elapsed = 0
  private duration = 0
  private remaining = cfg.initialMinutes

  constructor(private seed: number) {
    this.rand = random(seed)
  }

  get kind() { return this.target }
  get progress() { return this.duration ? this.elapsed/this.duration : 1 }

  reset(seed: number) {
    this.seed = seed
    this.rand = random(seed)
    this.time = this.elapsed = this.duration = 0
    this.target = 'clear'
    this.remaining = cfg.initialMinutes
    Object.assign(this.current,cfg.targets.clear)
  }

  set(kind: WeatherKind, transitionSeconds = cfg.transitionSeconds) {
    Object.assign(this.from,this.current)
    this.target = kind
    this.elapsed = 0
    this.duration = transitionSeconds
    this.remaining = mix(cfg.minMinutes,cfg.maxMinutes,this.rand())
    if (!transitionSeconds) this.blend()
  }

  next(transitionSeconds = cfg.transitionSeconds) {
    this.set(kinds[(kinds.indexOf(this.kind)+1)%kinds.length],transitionSeconds)
  }

  // 扎营时传入加速后的秒数。跨过切换点时，只有剩余时间计入下一段。
  update(realSeconds: number, gameMinutes: number, altitude: number, hour: number) {
    while (true) {
      const transition = this.duration-this.elapsed
      if (transition>0) {
        const step = Math.min(realSeconds,transition)
        this.time += step
        this.elapsed += step
        this.blend()
        if (step===realSeconds) return
        gameMinutes *= 1-step/realSeconds
        realSeconds -= step
      }
      if (gameMinutes<this.remaining) {
        this.time += realSeconds
        this.remaining -= gameMinutes
        this.blend()
        return
      }
      const step = realSeconds*this.remaining/gameMinutes
      this.time += step
      this.blend()
      gameMinutes -= this.remaining
      realSeconds -= step
      this.set(this.choose(altitude,hour))
    }
  }

  private choose(altitude: number, hour: number) {
    const w = weights(this.kind,altitude,hour,this.chances)
    let draw = this.rand()*(w.clear+w.wind+w.fog+w.rain+w.blizzard)
    for (const kind of kinds) {
      draw -= w[kind]
      if (draw<0) return kind
    }
    return 'blizzard'
  }

  private blend() {
    const a = this.from, b = cfg.targets[this.kind], out = this.current
    const t = smooth(0,1,this.progress)
    if (!t) return
    const range = this.kind==='fog' ? cfg.fogRange : this.kind==='blizzard' ? cfg.blizzardRange : 0
    const visibility = b.visibility+range*Math.sin(2*Math.PI*this.time/cfg.visibilityPeriod+this.seed)
    const gustTime = this.time/cfg.gustPeriod
    const wind = b.wind*(1+cfg.gust*noise(gustTime,this.seed)*smooth(0,1,gustTime))
    if (t===1) {
      Object.assign(out,b)
      out.visibility = visibility
      out.wind = wind
      return
    }
    out.visibility = Math.exp(mix(Math.log(a.visibility),Math.log(visibility),t))
    out.wind = mix(a.wind,wind,t)
    out.chill = mix(a.chill,b.chill,t)
    out.rain = mix(a.rain,b.rain,t)
    out.snow = mix(a.snow,b.snow,t)
    out.overcast = mix(a.overcast,b.overcast,t)
  }
}
