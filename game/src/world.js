// The race itself: countdown lights, lap counting through checkpoints,
// live positions, the finish and the results. One World owns the cars, the
// clock and the skid marks; the renderer only draws what it holds.
import { CARS, COUNTDOWN, LAPS, SKID_MAX } from './config.js';
import { aiDrive, makeCar, separateCars, stepCar } from './cars.js';
import { mulberry32 } from './rng.js';

export const EVENT_CHECKPOINT = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_COUNTDOWN = 8;
export const EVENT_BOOST = 16;

export class World {
  constructor(seed, track) {
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.track = track;
    this.time = 0;
    this.state = {
      screen: 'title', // title | countdown | play | results
      countdown: 0,
      lights: 0,
      goAt: 0,
      raceTime: 0,
      best: null,      // best lap ever in this session, for the title screen
    };
    this.rainDrops = [];
    for (let i = 0; i < 90; i++) {
      this.rainDrops.push({ x: this.rng() * 960, y: this.rng() * 640, len: 10 + this.rng() * 14, speed: 420 + this.rng() * 260 });
    }
    this.flash = 0;
    this.flashAt = 14 + this.rng() * 10;
    this.resetGrid();
  }

  resetGrid() {
    this.cars = CARS.map((def, i) => makeCar(def, this.track, i));
    this.skids = [];
  }

  get player() {
    return this.cars[0];
  }

  /** Live positions: 1 + how many cars the board ranks ahead of this one. */
  positionOf(car) {
    return this.positions().indexOf(car) + 1;
  }

  positions() {
    // Finished cars rank by their finish time; the rest by how far along
    // the race they are. Two finished cars never share a progress value,
    // so the board never shows a tie for a place.
    return [...this.cars].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
      return b.progress - a.progress;
    });
  }

  startCountdown() {
    this.resetGrid();
    this.state.screen = 'countdown';
    this.state.countdown = 0;
    this.state.lights = 0;
    this.state.goAt = COUNTDOWN.lights * COUNTDOWN.lightTime + COUNTDOWN.goTime;
    this.state.raceTime = 0;
    for (const car of this.cars) {
      car.lapStart = 0;
    }
  }

  startGame() {
    this.startCountdown();
  }

  /** Advance one fixed step. Returns an event bitmask for sounds. */
  step(dt, drive, now) {
    let events = 0;
    this.time += dt;

    // Storm weather: rain drifts, lightning flashes now and then.
    for (const drop of this.rainDrops) {
      drop.y += drop.speed * dt;
      drop.x += drop.speed * 0.18 * dt;
      if (drop.y > 640) {
        drop.y = -20;
        drop.x = this.rng() * 960;
      }
    }
    if (this.time > this.flashAt) {
      this.flash = 0.14;
      this.flashAt = this.time + 12 + this.rng() * 14;
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);

    const s = this.state;
    if (s.screen === 'countdown') {
      s.countdown += dt;
      const lit = Math.min(COUNTDOWN.lights, Math.floor(s.countdown / COUNTDOWN.lightTime) + 1);
      if (lit !== s.lights) {
        s.lights = lit;
        events |= EVENT_COUNTDOWN;
      }
      if (s.countdown >= s.goAt) {
        s.screen = 'play';
        events |= EVENT_COUNTDOWN;
      }
      return events;
    }
    if (s.screen !== 'play') return events;

    s.raceTime += dt;
    const player = this.player;

    for (const car of this.cars) {
      if (car.finished) continue;
      const d = car.def.player
        ? drive
        : aiDrive(car, this.track, dt, player.progress, now, this.cars);
      const wasBoosting = now < car.boostUntil;
      const res = stepCar(car, d, dt, this.track, now);
      if (!wasBoosting && now < car.boostUntil && car.def.player) events |= EVENT_BOOST;
      if (res.skidding && Math.abs(car.speed) > 60) {
        this.skids.push({ x: car.x, y: car.y, angle: car.angle, life: 1 });
        if (this.skids.length > SKID_MAX) this.skids.shift();
      }
      events |= this.updateProgress(car);
    }
    for (const skid of this.skids) skid.life -= dt * 0.25;
    this.skids = this.skids.filter((k) => k.life > 0);

    // The pack cannot occupy the same asphalt.
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        separateCars(this.cars[i], this.cars[j]);
      }
    }

    // Finish: the player crossing the line ends the race; the board shows
    // where everyone stood at that moment.
    if (player.finished && s.screen === 'play') {
      s.screen = 'results';
      if (this.state.best === null || player.bestLap < this.state.best) {
        this.state.best = player.bestLap;
      }
      events |= EVENT_FINISH;
    }
    return events;
  }

  /**
   * Checkpoints then the line: a lap only counts when ridden in order.
   * Returns an event bitmask (checkpoint chime / lap) for the player only.
   */
  updateProgress(car) {
    let events = 0;
    const track = this.track;
    const total = track.count;
    const idx = car.trackIndex;
    const isPlayer = car.def.player;

    // Next checkpoint: crossed when the car is within a small window of it.
    const cpIdx = track.checkpoints[car.nextCheckpoint];
    const toCp = (cpIdx - idx + total) % total;
    if (toCp < 10 || toCp > total - 10) {
      if (car.nextCheckpoint < track.checkpoints.length - 1) {
        car.nextCheckpoint++;
        if (isPlayer) events |= EVENT_CHECKPOINT;
      } else {
        car.nextCheckpoint = 0;
        car.armedForLap = true;
      }
    }

    // Start/finish line at index 0: crossing it with all checkpoints done
    // completes a lap; crossing it otherwise just restarts the checkpoint run.
    const toLine = (0 - idx + total) % total;
    if (toLine < 8 || toLine > total - 8) {
      if (car.armedForLap) {
        car.armedForLap = false;
        car.lap++;
        const lapTime = this.state.raceTime - car.lapStart;
        car.lapStart = this.state.raceTime;
        car.lapTimes.push(lapTime);
        if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
        if (isPlayer) events |= EVENT_LAP;
        if (car.lap >= LAPS) {
          car.finished = true;
          car.finishTime = this.state.raceTime;
        }
      }
      car.nextCheckpoint = 0;
    }

    const frac = idx / total;
    car.progress = Math.min(car.lap, LAPS) + (car.finished ? 1 : frac);
    return events;
  }
}
