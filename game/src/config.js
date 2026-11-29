// Bridge Breaker — shared constants: palette, world size, materials, limits.
export const PALETTE = {
  bgTop: '#0E1116',
  bgBottom: '#1A2230',
  grid: '#232B38',
  wood: '#C98B4B',
  steel: '#8FA3B8',
  concrete: '#9AA0A6',
  cable: '#E0C36B',
  rubber: '#C05C7E',
  stressLow: '#3DDC84',
  stressMid: '#FFC93C',
  stressHigh: '#FF4D4D',
  accent: '#4DA3FF',
  text: '#E6EDF3',
  cliff: '#2A3342',
  cliffEdge: '#3A475C',
  anchor: '#FFC93C',
  flag: '#3DDC84',
  truckBody: '#E86A4A',
  truckBed: '#C98B4B',
};

export const WORLD = {
  width: 1600,
  height: 900,
  groundY: 560,
  gapLeft: 540,
  gapRight: 1060,
  gapWidth: 520,
  grid: 24,
  snapRadius: 12,
  maxBeamLength: 220,
  finishX: 1180,
  killY: 980,
};

export const PHYSICS = {
  dt: 1 / 120,
  solverIterations: 10,
  gravity: 980, // px / s^2 at 100%
  maxSpeed: 2000, // px / s
  damping: 0.999,
  sleepEnergy: 0.6,
  sleepFrames: 45,
  explosionRadius: 140,
  explosionPower: 26000,
};

// Material table: mass per particle, stiffness (0..1 solver correction),
// break strain (relative extension that snaps the constraint), colour.
export const MATERIALS = {
  wood:     { label: 'Kayu',   mass: 1.0, stiffness: 0.85, breakStrain: 0.16, color: PALETTE.wood,     width: 7 },
  steel:    { label: 'Baja',   mass: 2.2, stiffness: 1.0,  breakStrain: 0.34, color: PALETTE.steel,    width: 6 },
  concrete: { label: 'Beton',  mass: 2.8, stiffness: 1.0,  breakStrain: 0.07, color: PALETTE.concrete, width: 9 },
  cable:    { label: 'Kabel',  mass: 0.4, stiffness: 0.9,  breakStrain: 0.45, color: PALETTE.cable,    width: 2, tensionOnly: true },
  rubber:   { label: 'Karet',  mass: 0.7, stiffness: 0.45, breakStrain: 0.85, color: PALETTE.rubber,   width: 5, spring: true },
};

export const LIMITS = {
  maxConstraints: 600,
  maxParticles: 800,
  warnConstraints: 500,
  warnParticles: 650,
};

export const MATERIAL_KEYS = ['wood', 'steel', 'concrete', 'cable', 'rubber'];
