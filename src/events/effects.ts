import { events as cfg, gear, needs } from '../config'
import type { Equipment } from '../survival/Equipment'
import type { SurvivalModel } from '../survival/SurvivalModel'
import { weatherLabels, type Weather } from '../weather/Weather'
import { clamp } from '../world/noise'
import type { Delta, Effects, EventOption, Level, SignedLevel } from './types'

const {levels} = cfg
const labels = {
  stamina:'体力', hydration:'水分', temperature:'体温', wetness:'潮湿', flask:'水壶', gel:'能量胶',
  battery:'头灯电量', shell:'冲锋衣', down:'羽绒服', tent:'帐篷', time:'时间',
  injury:'受伤', navigation:'导航失灵', weather:'天气',
}

export function available({requires:r}: EventOption, e: Equipment) {
  if (!r) return null
  if (r.flask && e.flask<r.flask) return '水壶水量不足'
  if (r.gel && e.gel<r.gel) return '能量胶不足'
  if (r.battery && e.battery<=cfg.minBattery) return '电量不足'
  if (r.shell && e.shellCondition<=cfg.minCondition) return '冲锋衣损坏'
  if (r.down && e.downCondition<=cfg.minCondition) return '羽绒服损坏'
  if (r.tent && e.tentCondition<cfg.minTent) return '帐篷损坏'
  return null
}

interface Target {
  survival: SurvivalModel
  equipment: Equipment
  weather: Weather
  statuses: {injury: number, navigation: number}
  skip(minutes: number): void
}

export function applyEffects(f: Effects, {survival:s,equipment:e,weather,statuses,skip}: Target) {
  const deltas: Delta[] = []
  const report = (key: keyof typeof labels, value: number | string) => deltas.push({label:labels[key],value})
  const battery = e.battery, kind = weather.kind
  if (f.time) {
    const minutes = levels.time[f.time]
    skip(minutes)
    report('time',minutes)
  }
  if (f.weather) weather.set(f.weather,cfg.weatherSeconds)
  if (weather.kind!==kind) report('weather',weatherLabels[weather.kind])

  for (const key of ['injury','navigation'] as const) {
    const level = f[key]
    if (!level) continue
    const before = statuses[key]
    statuses[key] = Math.max(before,levels[key][level])
    report(key,statuses[key]-before)
  }

  const stamina = s.stamina
  for (const key of ['hydration','temperature','wetness'] as const) {
    const level = f[key]
    if (!level) continue
    const before = s[key]
    const floor = key==='temperature' ? cfg.minTemperature : key==='hydration' ? cfg.minHydration : 0
    const max = key==='temperature' ? needs.maximum : 100
    s[key] = clamp(before+amount(level,levels[key]),Math.min(before,floor),max)
    report(key,s[key]-before)
  }
  if (f.stamina) {
    const change = amount(f.stamina,levels.stamina)
    if (change<0) s.spend(-change)
    else s.restoreStamina(change)
  }
  if (s.stamina>s.ceiling) s.restoreStamina(0)
  if (f.stamina || s.stamina!==stamina) report('stamina',s.stamina-stamina)

  for (const key of ['flask','gel'] as const) {
    const change = f[key]
    if (!change) continue
    const before = e[key]
    e[key] = clamp(before+change,0,key==='flask' ? gear.flask : Infinity)
    report(key,e[key]-before)
  }
  if (f.battery) e.battery = clamp(e.battery+amount(f.battery,levels.battery),0,100)
  if (f.battery || battery!==e.battery) report('battery',e.battery-battery)
  for (const key of ['shell','down','tent'] as const) {
    const level = f[key]
    if (!level) continue
    const condition = `${key}Condition` as const
    const before = e[condition]
    e[condition] = clamp(before+amount(level,levels.condition),0,100)
    report(key,e[condition]-before)
  }
  return deltas
}

function amount(level: SignedLevel, scale: Record<Level,number>) {
  return (level[0]==='+' ? 1 : -1)*scale[level.slice(1) as Level]
}
