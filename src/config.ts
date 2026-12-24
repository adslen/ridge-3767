export const world = {
  seed: 3767, base: 1740, compression: 0.3, corridor: 12, wild: 80,
  west: -150, east: 4000, width: 700, border: 12,
  grid: 2, samples: 16384, cell: 32, rockCells: 96, trailClearance: 2.6,
  rockThreshold: 0.26, burial: 0.13, rockBase: 9, rockScree: 42, rockSea: 780, rockFill: 700, rockReach: 2.1,
  smallWidth: [.3,.8], blockWidth: [.82,1.88], thickness: [.45,.9], slabFraction: .12,
  tilt: [5,25,40], steepFraction: .14, gravelRise: .075, burialVariation: .44,
  rockEmbed: .015, rockShardChance: .11, rockFillRange: 14,
  timberline: 3200, cairnSpacing: 150,
}

export const vegetation = {
  shrubCount: 260, shrubRange: 70, shrubFull: 50, shrubClearance: 1.6, shrubMinUp: .84,
  shrubStart: 2470, shrubDense: 2700, shrubThin: 2990, shrubDwarf: 3300, bare: 3500,
  shrubGroup: 5, shrubSpread: 1.55,
  grassDry: 2940, grassStraw: 3410, firLean: .17, deadFir: .05,
}

export const surfaces = {
  maps: ['meadow','scree','stone','snow'].flatMap((name,layer) =>
    (['albedo','normal','roughness'] as const).map(map => ({name:name+'_'+map+'.jpg',layer,map}))),
  size: 1024, seed: 7321, anisotropy: 2, tile: [2.2,2.8,2.6,4],
  heightGain: [1.7,2.2,1.8,1.1], normalStrength: [.65,.82,.8,.48],
  normalFade: 9, normalEnd: 16, colorFade: 45, colorEnd: 65,
  macroScale: 4.7, macroBlend: .46, macroFull: 24, lateralStart: .75, lateralFull: .42,
  secondary: .12, borderNoise: .28, warp: 1.2, specular: .04, rockTint: 0xb4b2ad,
  broadScale: 410, midScale: 37, mossScale: 2.4, trailFade: 65, trailEnd: 180, trailTile: .86,
  snowStart: 3350, snowPatches: 3500, snowHalf: 3750, snowSlope: .67, snowFlat: .94,
  snowCenter: .52, snowGradient: .21, snowLee: .12, snowTrail: .72, snowEdge: .065,
  snowDetailFade: 8, snowDetailEnd: 26,
}

export const quality = {
  segments: 64, root: 1024, range: 4096, split: 0.64, uploads: 2, skirt: 35,
  pixelRatio: 1.25, antialiasBelow: 0 /* DPR 低于此值才开 MSAA；UHD 630 上开启会从 60 掉到约 45 fps */, shadowMap: 1536, shadowStep: 3, shadowWidth: 72, exposure: 1.02,
  shadowRadius: 1.55, shadowNormalBias: .065, shadowBias: -.00022,
  shadowAngle: .25, minSunElevation: 9, shadowDistance: 100, shadowFar: 220,
  fog: 0.00049, grassRange: 38, rockRange: 96, rockDetail: 40, rockMid: 68,
  midRadius: .59, farRadius: .62, treeRange: 360, treeDetail: 121,
  grassCount: 2600, grassFull: 25, treeCount: 24,
  swayRate: 1.86, swayBend: .31, swaySpeedGain: .65, swayBendGain: .85,
  streamMs: 2.25, rockStartMs: .4, streamSlice: 32, streamUploads: 4, streamStep: 10, grassLead: 8,
}

export const resolution = {
  min: .65, step: .05, slowMs: 20, fastMs: 17.2, smoothing: .06, cooldownMs: 1250, stallMs: 100,
}

export const motion = {
  dt: 1 / 60, frameCap: 0.2, walk: 2.8, run: 5.2, accelerationTime: 0.2,
  gravity: 9.81, jump: 0.6, coyote: 0.1, buffer: 0.12, air: 0.085,
  step: 0.45, radius: 0.26, snap: 0.24, slideStart: 40, slideFull: 45,
  slipRate: .02, sprintRisk: 5, slipMin: 0.5, slipRange: 0.4, cooldown: 3,
  slipPush: 1.42, downhillPush: 3, slipDip: .16, slipRoll: .046,
  eye: 1.68, fov: 68, sprintFov: 4, bob: 0.023, stride: 1.62,
  seatedEye: .85, seatRate: 6, shiverRate: 48, shiverPosition: .007, shiverRoll: .0035,
  shiverOvertone: 1.73, shiverBlend: .42, shiverVertical: 1.27, fullShiver: 32,
}

export const needs = {
  restart: 20, sprintDrain: 3.6, uphillDrain: 3, rest: 5, walkRecovery: 1.25,
  jump: 5, slip: 8, waterSeconds: 2400, refill: 6, refuge: 15,
  dehydratedCeiling: 60, recoveryWater: 50, refugeTime: 16, heatGain: 1.56, chill: .128,
  normal: 36.8, ambient: 15, lapse: 0.006, wind: 5, heatTime: 210,
  minimum: 28, maximum: 39, lethal: 30, severe: 33, mild: 35, comfortable: 35.3,
  severePace: .55, mildPace: .8,
  rainSeconds: 100, snowSeconds: 180, drySeconds: 600, refugeDrySeconds: 50,
  windChill: .2, wetLoss: 1.32, wetCooling: .35,
}

export const clock = {
  startHour: 8, secondsPerHour: 300, campSecondsPerHour: 10,
}

export const events = {
  graceSeconds: 75, cooldownSeconds: 120, checkSeconds: 5, chance: .12, seedOffset: 9381,
  epsilon: 1e-9, // 固定步长累加到阈值时可能差一个浮点尾数。
  weatherReady: .8, weatherSeconds: 12, extreme: ['fog','rain','blizzard'],
  minTemperature: 30.6, minHydration: 4, daySun: .5,
  summitRadius: 7, summitSeconds: 2, summitSpeed: .3,
  injuryPace: .6, batteryHours: 14, coldMultiplier: 1.5, lowBattery: 20,
  minBattery: 0, minCondition: 0, minTent: 15,
  levels: {
    stamina: {light:8,medium:18,heavy:35},
    hydration: {light:6,medium:14,heavy:25},
    temperature: {light:.4,medium:.9,heavy:1.6},
    wetness: {light:12,medium:30,heavy:55},
    battery: {light:12,medium:28,heavy:50},
    condition: {light:10,medium:25,heavy:45},
    injury: {light:20,medium:40,heavy:75},
    navigation: {light:15,medium:30,heavy:50},
    time: {light:15,medium:45,heavy:90},
  },
}

export const debug = {skipHours: 2, weatherSeconds: 3}

export const ui = {
  refreshMs: 100, reminderSeconds: 4, cueMs: 1700, wetWarning: 60,
  fullFrost: 30.5, frostSteps: 20, warmEnd: 37,
  eventGuardMs: 400, eventFadeMs: 160,
  compassDrift: [
    {amplitude:68,rate:.73}, {amplitude:27,rate:1.91}, {amplitude:9,rate:4.37},
  ],
}

export const daylight = {
  dawnStart: 5.5, dawnEnd: 6.75, duskStart: 18.5, duskEnd: 19.75,
  moonlight: .16, nightChill: 5,
}

export const celestial = {
  sunElevation: 52, moonElevation: 50, twilightTail: 2.5, noonRadius: 4.5,
}

export const visibilityScale = 1.98
export const weather = {
  targets: {
    clear: { visibility: visibilityScale/quality.fog, wind: 3, chill: 0, rain: 0, snow: 0, overcast: 0 },
    wind: { visibility: 2500, wind: 16, chill: 3, rain: 0, snow: 0, overcast: .25 },
    fog: { visibility: 11.5, wind: 3, chill: 2, rain: 0, snow: 0, overcast: .9 },
    rain: { visibility: 120, wind: 9, chill: 5, rain: 1, snow: 0, overcast: .85 },
    blizzard: { visibility: 6.45, wind: 22, chill: 10, rain: 0, snow: 1, overcast: 1 },
  },
  transitionSeconds: 25, initialMinutes: 24, minMinutes: 25, maxMinutes: 60,
  base: { clear: 4, wind: 2, fog: 2, rain: 2, blizzard: 4 },
  snowLine: 2600, windStart: 1800, ridge: 3800, windBoost: 2.5,
  fogStart: 13, fogEnd: 18, fogBoost: 3,
  fogRange: 3.5, blizzardRange: 1.45, visibilityPeriod: 42,
  gust: .12, gustPeriod: 9,
}

export const gear = {
  flask: 3, gel: 3, water: 35, stamina: 45,
  shellRainBlock: .85, shellWindBlock: .72, insulation: .82, wetInsulation: .04,
  sweat: .04,
}

export const camp = {
  maxSlope: 12, radius: 1.3, samples: 8, maxHeightDelta: .28, rockRadius: .4,
  stamina: 10, water: 4, breakWater: 10, waterFloor: 1, waterPerHour: 1.75,
  heatTime: 43, drySeconds: 80, staminaPerSecond: 3,
}

export const atmosphere = {
  horizon: 0xc8d9dc, grey: 0xa0abb1, whiteout: 0xeff4f6, twilight: 0xffc7ad,
  zenith: [.069,.255,.49], duskSky: 0x887994, moonSky: 0x88b5ff, moonGround: 0x3d568a,
  sun: 0xffe2b6, duskSun: 0xffc6a1, sunPower: 2.45, duskFill: .25, moonPower: .77,
  skyLight: 0xdcecff, groundLight: 0xc5ab89, ambientPower: 1.42,
  diffuse: 0xc9d0d6, cloudyPower: .78, sunOut: .9,
  dawnSun: 0xffd3cf, daySun: 0xfff2dc, noonSun: 0xfffdf7, sunset: 0xff873b,
  dawnFill: 0x90b8fa, duskFillColor: 0xc2b8ec, noonFill: 0xeaf1f6,
  dawnHorizon: 0xb0c3e5, duskHorizon: 0xe29486, sunsetGlow: 0xff8b3f,
  dawnZenith: 0x415a91, noonZenith: 0x729bb9, duskZenith: 0x664684,
  nightFill: 0xb1d0ff, nightPower: .07, nightHorizon: .008, nightZenith: .0025,
  moonDisc: 0xc9deff, moonBrightness: .55,
  veilFull: 25, veilStart: 350, shadowSun: .035, shadowVisibility: 20,
  farFactor: 2.3, minFar: 10, maxFar: 6000, farTolerance: .01,
}

export const headlamp = {
  color: 0xffefd5, intensity: 26, decay: 1, range: 35, angle: .72, tilt: .23, penumbra: .9,
  whiteoutPower: .78, minRange: 8, fullVisibility: 75, fogTint: .012, lowPower: .4,
}

export const tent = {
  halfWidth: .76, halfLength: 1.04, ridge: 1.36, eave: .46, skirt: .29,
  hipWidth: .52, hipHeight: 1.08, sill: .19, poleRadius: .015,
  doorHalfWidth: .5, doorShoulder: .68, doorTopWidth: .325, doorTopHeight: 1.015, doorPeak: 1.18,
  fabric: 0xbb7450, trim: 0x675043, pole: 0x494441,
}

export const precipitation = {
  count: 2500, seed: 7651, windX: .8, windZ: .6,
  rain: { width: 16, height: 11, fall: 14, drift: .98, size: .31, opacity: .6 },
  snow: { width: 9, height: 6, fall: 2.1, drift: .56, size: .036, opacity: .92 },
  near: .4, fadeIn: 1.05, maxPixels: 46, edgeFade: .78, streakWidth: .04,
  flutter: .24, flutterRate: 3, lampBoost: 1.3, lampFade: 9,
  snowShade: [.3,.36,.44], whiteFraction: .28, snowFog: .24, snowExposure: .007, roundBlend: .32,
  sizeVariation: .35, shelterMargin: .12,
}

export const audio = {
  seed: 2953, seconds: 4, master: .32, smoothing: .16, gainStep: .002, frequencyStep: 2,
  windGain: .052, windHz: 165, hzPerSpeed: 24, windQ: .85,
  gustRate: .17, gustDepth: .22, rainGain: .32, rainHz: 2600, rumbleHz: 180, rumbleGain: .54,
  snowGain: .56, snowHz: 1250, cutoff: 12000, campGain: .48, campCutoff: 1350,
  threshold: -12, ratio: 12,
}
