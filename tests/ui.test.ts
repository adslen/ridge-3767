import { expect, test } from 'vitest'
import { events as cfg, headlamp } from '../src/config'
import { events } from '../src/events/types'
import { formatDelta, optionHint } from '../src/ui/EventCard'
import { compassHeading, statusLine } from '../src/ui/Hud'
import { timeOfDay } from '../src/ui/Overlays'
import { lampPower } from '../src/world/Headlamp'

test('delta chips use the units and precision of each reading', () => {
  expect(formatDelta({label:'体温',value:-.899999})).toBe('体温 -0.9 °C')
  expect(formatDelta({label:'体温',value:1})).toBe('体温 +1.0 °C')
  for (const label of ['体力','水分','潮湿','头灯电量','冲锋衣','羽绒服','帐篷']) {
    expect(formatDelta({label,value:-12.7})).toBe(label+' -13%')
    expect(formatDelta({label,value:8})).toBe(label+' +8%')
  }
  expect(formatDelta({label:'水壶',value:-1})).toBe('水壶 -1')
  expect(formatDelta({label:'能量胶',value:1})).toBe('能量胶 +1')
  expect(formatDelta({label:'时间',value:45})).toBe('时间 +45 分钟')
  expect(formatDelta({label:'受伤',value:40})).toBe('受伤 40 分钟')
  expect(formatDelta({label:'导航失灵',value:14.9})).toBe('导航失灵 15 分钟')
  expect(formatDelta({label:'天气',value:'暴风雪'})).toBe('天气转为暴风雪')
})

test('zero and sub-precision changes produce no chips', () => {
  expect(formatDelta({label:'体温',value:-.049})).toBeNull()
  expect(formatDelta({label:'头灯电量',value:-.49})).toBeNull()
  expect(formatDelta({label:'受伤',value:.2})).toBeNull()
  expect(formatDelta({label:'水壶',value:0})).toBeNull()
})

test('option hints disclose only time, spent supplies and final choices', () => {
  const stranger = events.find(e => e.id==='cold-stranger')!
  expect(stranger.options.map(optionHint)).toEqual([
    '约 45 分钟 · 水壶 -1 · 能量胶 -1','约 90 分钟 · 行程到此为止','',
  ])
  expect(optionHint(events.find(e => e.id==='frozen-spring')!.options[0])).toBe('')
  expect(optionHint(events.find(e => e.id==='abandoned-pack')!.options[0])).toBe('约 15 分钟')
  expect(events).toHaveLength(18)
  for (const event of events) {
    for (const option of event.options) expect(optionHint(option)).not.toMatch(/undefined|NaN/)
  }
})

test('the status line counts down whole minutes and warns only at low power', () => {
  expect(statusLine(0,0,cfg.lowBattery+.01)).toBe('')
  expect(statusLine(0,0,cfg.lowBattery)).toBe('头灯电量 '+cfg.lowBattery+'%')
  expect(statusLine(31.2,12,17.8)).toBe('受伤 32 分钟 · 导航失灵 12 分钟 · 头灯电量 18%')
  expect(statusLine(0,.1,0)).toBe('导航失灵 1 分钟 · 头灯电量 0%')
})

test('compass drift follows play time only while navigation is lost', () => {
  const yaw = -Math.PI/2
  const lost = compassHeading(yaw,1,15)
  expect(lost).not.toBe(90)
  expect(compassHeading(yaw,1,1)).toBe(lost)
  expect(compassHeading(yaw,2,1)).not.toBe(lost)
  expect(compassHeading(yaw,2,0)).toBe(90)
  expect(compassHeading(Math.PI/2,2,0)).toBe(270)
})

test('journal and HUD share the same minute of day', () => {
  expect(timeOfDay(0)).toBe('00:00')
  expect(timeOfDay(8.09)).toBe('08:05')
  expect(timeOfDay(14+32/60)).toBe('14:32')
})

test('the lamp dims only below the low battery threshold', () => {
  expect(lampPower(100)).toBe(1)
  expect(lampPower(cfg.lowBattery)).toBe(1)
  expect(lampPower(0)).toBe(headlamp.lowPower)
  const half = lampPower(cfg.lowBattery/2)
  expect(half).toBeGreaterThan(headlamp.lowPower)
  expect(half).toBeLessThan(1)
  expect(lampPower(cfg.lowBattery-.01)).toBeCloseTo(1,5)
  expect(lampPower(.01)).toBeCloseTo(headlamp.lowPower,5)
})
