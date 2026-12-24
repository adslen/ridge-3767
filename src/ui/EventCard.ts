import { events, ui } from '../config'
import type { Expedition } from '../Expedition'
import { available } from '../events/effects'
import type { Delta, EventOption, EventResult } from '../events/types'
import { weatherLabels } from '../weather/Weather'
import { worldYToAltitude } from '../world/route'
import { el, label, timeOfDay } from './Overlays'

const categories = {route:'路线与地貌',sudden:'极端突发',encounter:'遇险与抉择',wild:'野生动物与环境'}

export function formatDelta({label,value}: Delta): string | null {
  if (typeof value==='string') return '天气转为'+value
  const amount = Math.abs(value).toFixed(label==='体温' ? 1 : 0)
  if (Number(amount)===0) return null
  if (label==='受伤' || label==='导航失灵') return label+' '+amount+' 分钟'
  const change = label+' '+(value>0 ? '+' : '-')+amount
  switch (label) {
    case '体温': return change+' °C'
    case '时间': return change+' 分钟'
    case '水壶':
    case '能量胶': return change
    default: return change+'%'
  }
}

export function optionHint({effects,ending}: EventOption) {
  const {time,flask,gel} = effects
  const hints = []
  if (time) hints.push('约 '+events.levels.time[time]+' 分钟')
  if (flask && flask<0) hints.push('水壶 '+flask)
  if (gel && gel<0) hints.push('能量胶 '+gel)
  if (ending) hints.push('行程到此为止')
  return hints.join(' · ')
}

export class EventCard {
  private root = el('event')
  private card = el('event-card')
  private options = el('options')
  private result = el('event-result')
  private next = el('continue')
  private readyAt = 0

  constructor(private choose: (index: number) => void, proceed: () => void) {
    this.root.style.setProperty('--fade',ui.eventFadeMs+'ms')
    this.next.onclick = () => {
      if (performance.now()>=this.readyAt) proceed()
    }
  }

  get open() { return !this.root.hidden }

  show(game: Expedition) {
    const event = game.event!
    const altitude = Math.round(worldYToAltitude(game.motor.position.y))
    label('event-category',categories[event.category])
    label('event-meta',`第 ${game.session.day} 天 ${timeOfDay(game.hour)} · 海拔 ${altitude} m · ${weatherLabels[game.weather.kind]}`)
    label('event-title',event.title)
    label('event-body',event.text)
    this.root.hidden = false
    this.card.scrollTop = 0
    if (game.eventResult) return this.showResult(game.eventResult)
    this.result.hidden = true
    this.options.hidden = false
    this.options.replaceChildren(...event.options.map((option,i) =>
      this.optionButton(option,i,available(option,game.equipment))))
    this.focus(this.card)
  }

  showResult({option,deltas}: EventResult) {
    this.options.hidden = true
    this.result.hidden = false
    label('chosen',option.label)
    label('event-text',option.result)
    const chips = el('deltas')
    chips.replaceChildren()
    for (const delta of deltas) {
      const text = formatDelta(delta)
      if (!text) continue
      const chip = document.createElement('span')
      chip.textContent = text
      chips.append(chip)
    }
    label('continue',option.ending ? '结束行程' : '继续')
    this.focus(this.next)
  }

  hide() { this.root.hidden = true }

  keydown(e: KeyboardEvent) {
    if (!this.open || e.repeat || performance.now()<this.readyAt) {
      e.preventDefault()
      return
    }
    if (!this.result.hidden && e.key==='Enter') {
      e.preventDefault()
      this.next.click()
    } else if (this.result.hidden && /^[1-3]$/.test(e.key)) {
      e.preventDefault()
      this.options.querySelectorAll('button')[Number(e.key)-1]?.click()
    }
  }

  private focus(target: HTMLElement) {
    this.readyAt = performance.now()+ui.eventGuardMs
    target.focus()
  }

  private optionButton(option: EventOption,index: number,reason: string | null) {
    const button = document.createElement('button')
    const key = document.createElement('kbd')
    key.textContent = String(index+1)
    const text = document.createElement('span')
    text.textContent = option.label
    const hint = [optionHint(option),reason].filter(Boolean).join(' · ')
    if (hint) {
      const line = document.createElement('small')
      line.textContent = hint
      text.append(line)
    }
    button.append(key,text)
    button.disabled = !!reason
    button.onclick = () => {
      if (performance.now()>=this.readyAt) this.choose(index)
    }
    return button
  }
}
