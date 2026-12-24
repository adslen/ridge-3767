import { clock } from './config'
import type { Outcome } from './survival/SurvivalModel'

export type Phase = 'menu' | 'running' | 'paused' | 'camping' | 'event' | 'ended'
export type Ending = Outcome | 'summit' | 'retreat' | 'rescue'

export class Session {
  private current: Phase = 'menu'
  private previous: 'running' | 'camping' = 'running'
  private cause: Ending | null = null
  survivedMinutes = 0
  playedSeconds = 0
  maxAltitude = 0

  get phase() { return this.current }
  get outcome() { return this.cause }
  get hour() { return (clock.startHour+this.survivedMinutes/60)%24 }
  get day() { return 1+Math.floor((clock.startHour+this.survivedMinutes/60)/24) }

  start() {
    if (this.current==='menu') this.current = 'running'
  }

  pause() {
    if (this.current!=='running' && this.current!=='camping') return
    this.previous = this.current
    this.current = 'paused'
  }

  resume() {
    if (this.current==='paused') this.current = this.previous
  }

  openEvent() {
    if (this.current!=='running' && this.current!=='camping') return
    this.previous = this.current
    this.current = 'event'
  }

  closeEvent() {
    if (this.current==='event') this.current = this.previous
  }

  skip(minutes: number) {
    if (this.current==='event') this.survivedMinutes += minutes
  }

  startCamp() {
    if (this.current==='running') this.current = 'camping'
  }

  breakCamp() {
    if (this.current==='camping') this.current = 'running'
  }

  end(outcome: Ending) {
    const choice = outcome==='retreat' || outcome==='rescue'
    if (this.current!=='running' && !(choice && this.current==='event')) return
    this.cause = outcome
    this.current = 'ended'
  }

  advance(realSeconds: number, altitude: number) {
    if (this.current!=='running' && this.current!=='camping') return 0
    const secondsPerHour = this.current==='camping' ? clock.campSecondsPerHour : clock.secondsPerHour
    const minutes = realSeconds*60/secondsPerHour
    this.survivedMinutes += minutes
    this.playedSeconds += realSeconds
    this.maxAltitude = Math.max(this.maxAltitude,altitude)
    return minutes
  }

  reset() {
    this.current = 'menu'
    this.previous = 'running'
    this.cause = null
    this.survivedMinutes = this.playedSeconds = this.maxAltitude = 0
  }
}
