import { expect, test } from 'vitest'
import { TerrainField } from '../src/world/TerrainField'
import { landmarks, routeZ, worldYToAltitude } from '../src/world/route'
import { generateMesh } from '../src/world/terrainMesh'
import { Input } from '../src/player/Input'
import { PlayerMotor } from '../src/player/PlayerMotor'
import { motion } from '../src/config'

const field = new TerrainField()

test('same coordinates reproduce the same terrain and stone sea', () => {
  const other = new TerrainField()
  expect(field.boulders(87,-5).length).toBeGreaterThan(200)
  expect(field.boulders(87,-5)).toEqual(other.boulders(87,-5))
  expect(field.rawHeight(2702, -55)).toBe(other.rawHeight(2702,-55))
})

test('biomes partition the surface, at their intended sites', () => {
  for (let x = -500; x < 5000; x+=41) for (let z = -900; z < 900; z+=83) {
    const {meadow,stone,scree} = field.surface(x,z)
    expect(Math.min(meadow,stone,scree)).toBeGreaterThanOrEqual(0)
    expect(meadow+stone+scree).toBeCloseTo(1,10)
  }
  expect(field.surface(1200,-160).meadow).toBeGreaterThan(0.7)
  expect(field.surface(1800,60).scree).toBeGreaterThan(0.7)
  expect(field.surface(2800,-140).stone).toBeGreaterThan(0.9)
})

test('ground follows actual LOD0 vertices and triangle centroids', () => {
  const { position, index } = generateMesh(field,{x: 2560,z: -256,size: 128})
  for (let k = 0; k < 65*65*3; k+=3)
    expect(field.groundHeight(position[k],position[k+2])).toBe(position[k+1])
  for (let i = 0; i < 64*64*6; i+=3) {
    const a = index[i]*3, b = index[i+1]*3, c = index[i+2]*3
    const center = (axis: number) => (position[a+axis]+position[b+axis]+position[c+axis])/3
    expect(field.groundHeight(center(0),center(2))).toBeCloseTo(center(1),8)
  }
})

test('no jumps between adjacent samples in bends, valleys or past the ends', () => {
  let max = 0
  for (let x = -850; x<4900; x+=7) for (let z = -1200; z<1200; z+=17) {
    const y = field.rawHeight(x,z)
    max = Math.max(max,Math.abs(y-field.rawHeight(x+0.01,z)),Math.abs(y-field.rawHeight(x,z+0.01)))
  }
  expect(max).toBeLessThan(0.2)
})

test('landmark altitudes and walkable grade every two metres', () => {
  for (const {x,z,altitude} of landmarks)
    expect(Math.abs(worldYToAltitude(field.groundHeight(x,z))-altitude)).toBeLessThan(15)
  for (let x = 0; x<3800; x+=2) {
    const z = routeZ(x), next = routeZ(x+2)
    const dy = field.groundHeight(x+2,next)-field.groundHeight(x,z)
    expect(Math.atan2(Math.abs(dy),Math.hypot(2,next-z))*180/Math.PI).toBeLessThan(32)
  }
})

test('walk from the gate to the summit through real collision and slip events', () => {
  const motor = new PlayerMotor(field), input = new Input()
  input.setKey('KeyW',true)
  let slips = 0
  for (let i = 0; i < 3600/motion.dt && motor.position.x<3800; i++) {
    const {x,z} = motor.position, wasSlipping = motor.slipping
    motor.tick(input,Math.atan2(-2,z-routeZ(x+2)))
    if (motor.slipping && !wasSlipping) {
      expect(motor.surface.stone).toBeGreaterThan(0)
      slips++
    }
  }
  expect(motor.position.x).toBeGreaterThanOrEqual(3800)
  expect(motor.position.z).toBeCloseTo(80,0)
  expect(slips).toBeGreaterThan(0)
})

test('coarse and fine chunk boundaries agree on shared heights, normals and weights', () => {
  const west = generateMesh(field,{x:0,z:0,size:256})
  const east = generateMesh(field,{x:256,z:0,size:128})
  for (let i=0;i<=32;i++) {
    const a = (65*i+64)*3, b = 130*i*3
    for (const key of ['position','normal','biome'] as const) {
      for (let j=0;j<3;j++) expect(west[key][a+j]).toBeCloseTo(east[key][b+j],4)
    }
  }
})
