// Stormridge GP tuning: every number the race balances on lives here.
// The circuit is a fixed 960x640 logical field; the page scales it with CSS.
export const FIELD = { width: 960, height: 640 };

export const STEP = 1 / 60;
export const LAPS = 3;

// Stormridge Circuit: a closed loop with a hairpin on the right, S-curves
// across the top, a long back straight with boost pads, and a tight final
// corner back onto the start/finish straight. The loop runs clockwise.
export const TRACK_POINTS = [
  [180, 520], [480, 545], [760, 520],
  [860, 470], [885, 380], [830, 300],
  [740, 240], [640, 285], [560, 220],
  [430, 180], [300, 200], [210, 260],
  [140, 340], [120, 430], [150, 500],
];
export const TRACK_HALF_WIDTH = 48;
export const TRACK_SAMPLES = 600;

// Boost pads sit on the back straight, as fractions along the loop.
export const BOOST_PADS = [0.42, 0.47];

export const PHYSICS = {
  maxSpeed: 345,        // px/s on tarmac at full throttle
  accel: 260,           // px/s^2
  brake: 520,           // px/s^2
  reverseMax: 120,      // px/s
  drag: 0.35,           // 1/s, rolling drag on tarmac
  grassDrag: 2.4,       // 1/s, heavy drag off the asphalt
  grassMax: 150,        // px/s cap on grass
  steerRate: 2.6,       // rad/s at full lock, scaled by speed
  grip: 8.0,            // 1/s, how fast lateral slide dies on tarmac
  grassGrip: 4.0,       // 1/s, looser on grass
  driftGrip: 2.2,       // 1/s while handbraking: the tail steps out
  driftExtraTurn: 1.55, // steering multiplier while drifting
  wallBounce: 0.35,     // speed kept after kissing the barrier
  boostSpeed: 470,      // px/s while a boost pad is under the car
  boostTime: 0.9,       // s a pad's push lasts
  carRadius: 13,
};

// The six-car grid. The player is STORM-7 (teal); the five rivals each have
// their own silhouette, colour and temperament, so the field reads at a glance.
export const CARS = [
  { name: 'STORM-7',  color: '#2dd4bf', dark: '#0f766e', number: 7,  player: true,  skill: 1.0,  aggression: 0.5 },
  { name: 'EMBER-3',  color: '#fb7185', dark: '#9f1239', number: 3,  player: false, skill: 0.99, aggression: 0.8 },
  { name: 'VOLT-11',  color: '#facc15', dark: '#854d0e', number: 11, player: false, skill: 0.97, aggression: 0.6 },
  { name: 'MIST-22',  color: '#a78bfa', dark: '#5b21b6', number: 22, player: false, skill: 0.95, aggression: 0.4 },
  { name: 'RUST-5',   color: '#fb923c', dark: '#7c2d12', number: 5,  player: false, skill: 0.93, aggression: 0.7 },
  { name: 'FROST-9',  color: '#7dd3fc', dark: '#075985', number: 9,  player: false, skill: 0.91, aggression: 0.3 },
];

// Race presentation.
export const COUNTDOWN = { lights: 3, lightTime: 0.7, goTime: 0.6 };
export const RAIN = { drops: 90, speed: 520 };
export const SKID_MAX = 420;
