import data from '../data/events.json'
import type { WeatherKind } from '../weather/Weather'

export type Surface = 'meadow' | 'scree' | 'stone'
export type Level = 'light' | 'medium' | 'heavy'
export type SignedLevel = `${'+' | '-'}${Level}`

export interface Condition {
  altitude?: [number,number]
  surface?: Surface[]
  weather?: WeatherKind[]
  light?: 'day' | 'night'
  camping?: true | 'any'
  temperatureBelow?: number
  staminaBelow?: number
  wetnessAbove?: number
}

export interface Effects {
  stamina?: SignedLevel
  hydration?: SignedLevel
  temperature?: SignedLevel
  wetness?: SignedLevel
  battery?: SignedLevel
  shell?: SignedLevel
  down?: SignedLevel
  tent?: SignedLevel
  injury?: Level
  navigation?: Level
  time?: Level
  flask?: number
  gel?: number
  weather?: WeatherKind
  breakCamp?: boolean
}

export interface EventOption {
  label: string
  requires?: {flask?: number, gel?: number, battery?: true, shell?: true, down?: true, tent?: true}
  effects: Effects
  ending?: 'retreat' | 'rescue'
  result: string
}

export interface WildEvent {
  id: string
  category: 'route' | 'sudden' | 'encounter' | 'wild'
  title: string
  text: string
  when: Condition[]
  weight: number
  basis: {kind: 'reported' | 'hazard', note: string, urls: string[]}
  options: EventOption[]
}

export interface Delta {
  label: string
  value: number | string
}

export interface EventResult {
  option: EventOption
  deltas: Delta[]
}

export const events = data as WildEvent[]
