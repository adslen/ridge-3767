import { camp as cfg, clock, events, needs, world } from '../config'
import { rockBound } from '../world/rock'
import { obstacles } from '../world/sites'
import type { TerrainField } from '../world/TerrainField'
import type { SurvivalModel } from './SurvivalModel'

export const campLabels = {
  moving: '请先站稳', slope: '坡度太陡', uneven: '地面不平', blocked: '周围有石块或障碍物',
  stamina: '体力不足', water: '水分不足', tent: '帐篷损坏，无法搭建',
}
export type CampIssue = keyof typeof campLabels

interface CampState {
  position: { x: number; z: number }
  grounded: boolean
  slipping: boolean
  slope: number
}

export function campIssue(field: TerrainField, motor: CampState, survival: SurvivalModel, tentCondition = 100): CampIssue | null {
  if (tentCondition<events.minTent) return 'tent'
  if (!motor.grounded || motor.slipping) return 'moving'
  if (motor.slope>cfg.maxSlope) return 'slope'
  const {x,z} = motor.position
  if (uneven(field,x,z)) return 'uneven'
  if (blocked(field,x,z)) return 'blocked'
  if (survival.stamina<cfg.stamina) return 'stamina'
  if (survival.hydration<cfg.water+cfg.breakWater) return 'water'
  return null
}

function uneven(field: TerrainField, x: number, z: number) {
  const center = field.groundHeight(x,z)
  for (let i=0;i<cfg.samples;i++) {
    const angle = i*2*Math.PI/cfg.samples
    const y = field.groundHeight(x+cfg.radius*Math.cos(angle),z+cfg.radius*Math.sin(angle))
    if (Math.abs(y-center)>cfg.maxHeightDelta) return true
  }
  return false
}

function blocked(field: TerrainField, x: number, z: number) {
  for (const c of obstacles) {
    if (Math.hypot(x-c.x,z-c.z)<cfg.radius+c.radius) return true
  }
  const reach = cfg.radius+world.rockReach
  for (let i=Math.floor((x-reach)/world.cell);i<=Math.floor((x+reach)/world.cell);i++) {
    for (let j=Math.floor((z-reach)/world.cell);j<=Math.floor((z+reach)/world.cell);j++) {
      for (const b of field.boulders(i,j)) {
        if (b.solid===false || b.rx<cfg.rockRadius) continue
        if (Math.hypot(x-b.x,z-b.z)<cfg.radius+rockBound*b.rx) return true
      }
    }
  }
  return false
}

export function pitch(survival: SurvivalModel) {
  survival.spend(cfg.stamina)
  survival.hydration -= cfg.water
}

export function recover(survival: SurvivalModel, realSeconds: number) {
  const water = realSeconds*cfg.waterPerHour/clock.campSecondsPerHour
  survival.hydration = Math.max(cfg.waterFloor,survival.hydration-water)
  survival.temperature += (needs.normal-survival.temperature)*(1-Math.exp(-realSeconds/cfg.heatTime))
  survival.wetness = Math.max(0,survival.wetness-realSeconds*100/cfg.drySeconds)
  survival.restoreStamina(realSeconds*cfg.staminaPerSecond)
  return survival.hydration<cfg.breakWater
}
