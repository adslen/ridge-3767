import { events as cfg } from '../config'
import type { Weather, WeatherKind } from '../weather/Weather'

export class Journal {
  readonly entries: {id:string, title:string, option:string}[] = []
  extremes = 0
  private counted: WeatherKind | null = null

  observe(weather: Weather) {
    if (this.counted!==weather.kind) this.counted = null
    if (!this.counted && weather.progress>=cfg.weatherReady && cfg.extreme.includes(weather.kind)) {
      this.counted = weather.kind
      this.extremes++
    }
  }

  reset() {
    this.entries.length = this.extremes = 0
    this.counted = null
  }
}
