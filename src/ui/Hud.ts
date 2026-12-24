import { events, needs, ui } from '../config'
import type { Expedition } from '../Expedition'
import { weatherLabels } from '../weather/Weather'
import { el, label, timeOfDay } from './Overlays'
import { clamp } from '../world/noise'
import { landmarks, routeY, worldYToAltitude } from '../world/route'
import './style.css'

const directions = ['北','东北','东','东南','南','西南','西','西北']
const icons = [
  'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 8v10',
  'M14 2 4 14h7l-1 8 10-13h-7Z',
  'M12 2Q4 12 5 16a7 7 0 0 0 14 0Q20 12 12 2ZM9 15q0 3 3 3',
  'M8 2Q2 10 3 13a5 5 0 0 0 10 0Q14 10 8 2ZM17 6q5 6 4 9a4 4 0 0 1-6 2M3 21h18',
]

export function compassHeading(yaw: number,playedSeconds: number,navigation: number) {
  let degrees = -yaw*180/Math.PI
  if (navigation>0) {
    for (const wave of ui.compassDrift) degrees+=wave.amplitude*Math.sin(wave.rate*playedSeconds)
  }
  return (degrees%360+360)%360
}

export function statusLine(injury: number,navigation: number,battery: number) {
  let text = injury>0 ? '受伤 '+Math.ceil(injury)+' 分钟' : ''
  if (navigation>0) text+=(text ? ' · ' : '')+'导航失灵 '+Math.ceil(navigation)+' 分钟'
  if (battery<=events.lowBattery) text+=(text ? ' · ' : '')+'头灯电量 '+Math.round(battery)+'%'
  return text
}

function drawProfile() {
  const py = (x: number) => 76-routeY(x)*.091
  let line = 'M0 76'
  for (let x = 10; x<=3800; x+=10) line+=' L'+x/9.5+' '+py(x)
  let plot = `<path d="${line} V94 H0Z" fill="url(#fade)"/><path d="${line}" stroke="#ffc477" fill="none" stroke-width="2"/>`
  for (const p of landmarks) {
    const x=p.x/9.5, y=py(p.x)
    const align = p.x===0 ? 'start' : p.x===3800 ? 'end' : 'middle'
    plot+=`<path d="M${x} ${y} V91" stroke="#f9ecd280" stroke-dasharray="2 3"/>
      <circle cx="${x}" cy="${y}" r="3.7" fill="#ffbe71" stroke="#363329" stroke-width="1.5"/>
      <text x="${x}" y="111" text-anchor="${align}">${p.name}</text>`
    if (p.x===0 || p.x===3800) plot+=`<text class="height" x="${x}" y="${y-13}" text-anchor="${align}">${p.altitude} m</text>`
  }
  el('plot').innerHTML=plot
}

function cue(id: string,text: string,duration: number) {
  for (const a of el(id).getAnimations()) a.cancel()
  label(id,text)
  el(id).animate([{opacity:0},{opacity:1,offset:.16},{opacity:1,offset:.62},{opacity:0}],duration)
}

export class Hud {
  private visited = new Set<number>()
  private lastSlip = false
  private width = 0
  private strip = el('strip')
  private marker = el('target')
  private bearing = 0
  private values = [-1,-1,-1,-1]
  private lastOffset = Infinity
  private lastHeading = -1
  private stats: Element[]

  constructor() {
    drawProfile()
    for (let deg=-90; deg<=450; deg+=5) {
      const offset = deg*4
      const major = deg%45===0
      this.strip.insertAdjacentHTML('beforeend',`<i style="left:${offset}px" class="${major?'major':''}"></i>`)
      if (major) this.strip.insertAdjacentHTML('beforeend',`<span style="left:${offset}px">${directions[(deg/45+8)%8]}</span>`)
    }
    this.stats = ['体温','体力','水分','潮湿'].map((title,i) => {
      const row = document.createElement('div')
      row.className='stat'
      row.style.setProperty('--bar',['#ffbc7a','#e6eac1','#9ddbf5','#bdd0f9'][i])
      row.innerHTML=`<svg viewBox="0 0 24 24"><path d="${icons[i]}"/></svg>${title}<div><b></b></div><span></span>`
      el('vitals').append(row)
      return row
    })
  }

  reset() {
    this.visited.clear()
    this.lastSlip = false
    for (const id of ['arrival','slip','cue']) {
      for (const a of el(id).getAnimations()) a.cancel()
      label(id,'')
    }
  }

  resize() { this.width=el('nav').clientWidth }

  update(game: Expedition,yaw: number,refresh: boolean,message: string) {
    const heading = compassHeading(yaw,game.session.playedSeconds,game.navigation)
    if (refresh) this.readings(game,heading)
    if (message) cue('cue',message,ui.cueMs)
    const motor = game.motor
    if (heading!==this.lastHeading) {
      this.strip.style.transform=`translateX(${-4*heading}px)`
      this.lastHeading=heading
    }
    const delta = (this.bearing-heading+540)%360-180
    const limit = this.width/2-62
    const offset = Math.round(clamp(delta*4,-limit,limit))
    if (this.lastOffset!==offset) {
      this.marker.style.transform=`translateX(calc(-50% + ${offset}px))`
      this.lastOffset=offset
    }
    if (motor.slipping && !this.lastSlip) cue('slip','脚下打滑',1100)
    this.lastSlip=motor.slipping
  }

  private readings(game: Expedition,heading: number) {
    const {motor,weather} = game
    const time = timeOfDay(game.hour)
    const progress = import.meta.env.DEV && weather.progress<1 ? ' '+Math.floor(weather.progress*100)+'%' : ''
    label('weather',weatherLabels[weather.kind]+progress+' · '+time+' · '+weather.state.wind.toFixed(1)+' m/s')
    const {x,y,z} = motor.position
    const lost = game.navigation>0
    label('heading',lost ? '--' : Math.round(heading)%360+'°')
    label('alt','海拔 '+Math.round(worldYToAltitude(y))+' m')
    el('coords').hidden=lost
    label('coords','E '+Math.round(x)+'   N '+Math.round(-z))
    let target=landmarks.at(-1)!
    for (const p of landmarks) {
      if (Math.hypot(p.x-x,p.z-z)<13 && !this.visited.has(p.x)) {
        this.visited.add(p.x)
        cue('arrival',p.name,3200)
      }
      if (p.x>x+12 && target.x>p.x) target=p
    }
    this.marker.hidden=lost || this.visited.has(landmarks.at(-1)!.x)
    if (!this.marker.hidden) {
      this.bearing=(Math.atan2(target.x-x,z-target.z)*180/Math.PI+360)%360
      label('target',target.name+'  '+Math.round(Math.hypot(target.x-x,target.z-z))+' m')
    }
    const status = statusLine(game.injury,game.navigation,game.equipment.battery)
    el('status').hidden=!status
    label('status',status)
    const s = motor.survival
    const warmth = (s.temperature-needs.lethal)/(ui.warmEnd-needs.lethal)
    this.stat(0,Math.round(s.temperature*10)/10,100*warmth,s.temperature<needs.mild)
    this.stat(1,Math.round(s.stamina),s.stamina,s.stamina<20)
    this.stat(2,Math.round(s.hydration),s.hydration,s.hydration<25)
    this.stat(3,Math.round(s.wetness),s.wetness,s.wetness>ui.wetWarning)
  }

  private stat(i: number,value: number,percent: number,low: boolean) {
    const row=this.stats[i]
    row.classList.toggle('low',low)
    if (value===this.values[i]) return
    this.values[i]=value
    row.querySelector('b')!.style.width=Math.round(clamp(percent,0,100))+'%'
    row.querySelector('span')!.textContent=i===0 ? value.toFixed(1)+' °C' : value+'%'
  }
}
