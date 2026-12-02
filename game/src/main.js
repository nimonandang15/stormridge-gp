// Stormridge GP entry point: the game loop, the screens, and the ?shot=
// scenes the screenshots are taken from. No network request, no assets:
// the page is its own canvas, its own sounds, its own art.
import { FIELD, STEP, TRACK_HALF_WIDTH, TRACK_POINTS, TRACK_SAMPLES } from './config.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { Renderer } from './render.js';
import { Track } from './track.js';
import { EVENT_BOOST, EVENT_CHECKPOINT, EVENT_COUNTDOWN, EVENT_FINISH, EVENT_LAP, World } from './world.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isFinite(seedParam) ? seedParam : (Date.now() % 2147483647);
const shot = params.get('shot');

const track = new Track(TRACK_POINTS, TRACK_SAMPLES, TRACK_HALF_WIDTH);
const world = new World(seed, track);
const input = new Input(canvas);
const sounds = new SoundBank();
const renderer = new Renderer(canvas, track, seed);

let paused = false;

if (shot) {
  stageShot(shot, world);
  renderer.draw(world);
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused) {
      input.endFrame();
      return;
    }
    acc += dt;
    let events = 0;
    while (acc >= STEP) {
      acc -= STEP;
      const s = world.state;
      if (s.screen === 'title') {
        if (input.mouseDown || input.wasPressed('enter') || input.wasPressed(' ')) {
          sounds.ensure();
          world.startGame();
        }
        events |= world.step(STEP, { throttle: 0, steer: 0, handbrake: false }, world.time);
      } else if (s.screen === 'countdown' || s.screen === 'play') {
        const drive = {
          throttle: input.throttle(),
          steer: input.steer(),
          handbrake: input.handbrake(),
        };
        events |= world.step(STEP, drive, world.time);
      } else if (s.screen === 'results') {
        if (input.wasPressed('r') || input.wasPressed('enter')) {
          sounds.ensure();
          world.startGame();
        }
        events |= world.step(STEP, { throttle: 0, steer: 0, handbrake: false }, world.time);
      }
    }
    if (events & EVENT_COUNTDOWN) sounds.countdown(world.state.screen === 'play');
    if (events & EVENT_CHECKPOINT) sounds.checkpoint();
    if (events & EVENT_LAP) sounds.checkpoint();
    if (events & EVENT_BOOST) sounds.boost();
    if (events & EVENT_FINISH) sounds.fanfare();
    const racing = world.state.screen === 'play';
    sounds.engine(racing ? Math.abs(world.player.speed) / 345 : 0, racing);
    sounds.skid(racing && world.player.drifting);
    if (input.wasPressed('m')) sounds.toggleMute();
    if (input.wasPressed('p') && world.state.screen === 'play') paused = true;
    if (input.wasPressed('r') && world.state.screen === 'play') world.startGame();
    renderer.draw(world);
    input.endFrame();
  }
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'p' && paused && world.state.screen === 'play') {
      paused = false;
    }
  });
  canvas.addEventListener('mousedown', () => sounds.ensure());
  requestAnimationFrame(frame);
}
