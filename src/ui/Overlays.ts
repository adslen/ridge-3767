import { gear, needs, ui } from '../config'
import type { Expedition } from '../Expedition'
import type { Session } from '../Session'
import { clamp } from '../world/noise'

export const el = (id: string) => document.getElementById(id)!
export const two = (value: number) => String(value).padStart(2,'0')

export function label(id: string,value: string) {
  const node = el(id)
  if (node.textContent!==value) node.textContent=value
}

export class Overlays {
  private button = el('start') as HTMLButtonElement
  private frost = el('frost')
  private opacity = 0
  private percent = -1

  constructor() {
    label('drink','水分 +'+gear.water+'，营地可补满')
    label('eat','体力 +'+gear.stamina+'，解除力竭')
  }

  show(session: Session, message = '') {
    const paused = session.phase==='paused', ended = session.phase==='ended'
    el('overlay').hidden = false
    el('hud').hidden = true
    el('result').hidden = !ended
    el('profile').toggleAttribute('hidden',ended)
    label('error',message)
    this.button.disabled = false
    this.percent = -1
    if (ended) {
      const cold = session.outcome==='hypothermia'
      label('title',cold ? '失温' : '脱水')
      label('subtitle',cold ? '体温降至危险极限，你倒在了山路上。' : '身体严重缺水，你已无力继续前行。')
      const minutes = Math.floor(session.survivedMinutes), seconds = Math.floor(session.playedSeconds)
      label('survived',Math.floor(minutes/60)+' 小时 '+minutes%60+' 分')
      label('played','实际游玩 '+two(Math.floor(seconds/60))+':'+two(seconds%60))
      label('peak',Math.round(session.maxAltitude)+' m')
      label('action','重新开始')
      return
    }
    label('title',paused ? '途中休息' : '鳌太线')
    label('subtitle',paused ? '行程已暂停' : '从塘口出发，沿山脊徒步至拔仙台')
    label('action',paused ? '继续徒步' : '开始徒步')
  }

  loading(ratio: number, locking: boolean) {
    const pct = Math.floor(100*ratio)
    if (pct===this.percent && this.button.disabled===(pct<100 || locking)) return
    this.percent = pct
    this.button.disabled = pct<100 || locking
    this.button.style.setProperty('--loaded',pct+'%')
    label('action',pct<100 ? '准备山野 '+pct+'%' : locking ? '正在锁定鼠标' : '开始徒步')
  }

  resume() {
    el('overlay').hidden = true
    el('hud').hidden = false
  }

  update(game: Expedition) {
    const {equipment:e,headlamp,muted,camping,panel} = game
    const cold = clamp((needs.severe-game.motor.survival.temperature)/(needs.severe-ui.fullFrost))
    const opacity = Math.round(cold*ui.frostSteps)/ui.frostSteps
    if (this.opacity!==opacity) {
      this.opacity = opacity
      this.frost.style.opacity = String(opacity)
      this.frost.style.willChange = opacity ? 'opacity' : ''
    }
    const campLine = el('camp'), list = el('panel')
    if (campLine.hidden===camping) campLine.hidden = !camping
    if (list.hidden===panel) list.hidden = !panel
    const worn = (e.shell ? '冲锋衣 · ' : '')+(e.down ? '羽绒服 · ' : '')
    label('summary',worn+'水壶 '+e.flask+' · 能量胶 '+e.gel+(headlamp ? ' · 头灯' : ''))
    if (!panel) return
    label('shell',e.shell ? '已穿' : '未穿')
    label('down',e.down ? '已穿' : '未穿')
    label('flask','剩余 '+e.flask)
    label('gel','剩余 '+e.gel)
    label('tent',camping ? '已扎营' : '未扎营')
    label('lamp',headlamp ? '已开启' : '已关闭')
    label('sound',muted ? '已静音' : '已开启')
  }
}
