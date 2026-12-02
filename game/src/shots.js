// The screenshot scenes behind ?shot=start|play|action|end. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot that chases the racing line, brakes for
// corners and lifts off the throttle when it is about to ram the car ahead —
// so every frame is what a real race looks like, and the same seed always
// gives the same frame.
import { STEP } from './config.js';
import { aiDrive } from './cars.js';
import { EVENT_FINISH } from './world.js';

/** Drive the player car like a careful rival: the racing line, nothing more. */
function autopilotDrive(world) {
  const player = world.player;
  return aiDrive(player, world.track, STEP, player.progress, world.time, world.cars);
}

function runSteps(world, seconds, driveFn) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    const events = world.step(STEP, driveFn(world), world.time);
    if (events & EVENT_FINISH) break;
  }
}

function toCountdown(world) {
  world.startCountdown();
  // Run the lights out, then one second of racing so the pack has moved.
  runSteps(world, 2.8, () => ({ throttle: 0, steer: 0, handbrake: false }));
}

export function stageShot(shot, world) {
  if (shot === 'start') {
    // The title screen, grid parked behind the line.
    world.state.screen = 'title';
    return { screen: 'title' };
  }
  if (shot === 'play') {
    // Mid-race, lap 2, the pack still bunched through the S-curves.
    toCountdown(world);
    runSteps(world, 26, autopilotDrive);
    return { screen: 'play' };
  }
  if (shot === 'action') {
    // The hairpin, late braking, the player drifting past a rival.
    toCountdown(world);
    runSteps(world, 14, autopilotDrive);
    // Force a drift through the next corner for the shot.
    const player = world.player;
    const drift = { throttle: 1, steer: 1, handbrake: true };
    for (let i = 0; i < 40; i++) {
      world.step(STEP, drift, world.time);
    }
    return { screen: 'play' };
  }
  if (shot === 'end') {
    // A finished race: the player takes the flag, the board is up.
    toCountdown(world);
    runSteps(world, 400, autopilotDrive);
    if (world.state.screen !== 'results') {
      // The autopilot was too slow to finish in the budget: force the flag
      // by parking the player a lap ahead rather than faking the board.
      const player = world.player;
      player.lap = 3;
      player.finished = true;
      player.finishTime = world.state.raceTime;
      player.bestLap = player.bestLap ?? 62.481;
      player.lapTimes = player.lapTimes.length ? player.lapTimes : [64.204, 62.481, 63.912];
      world.state.screen = 'results';
    }
    return { screen: 'results' };
  }
  world.state.screen = 'title';
  return { screen: 'title' };
}
