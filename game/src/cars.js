// The cars of Stormridge GP: one arcade physics model for the player and
// the five rivals, plus the AI driver that races the line, brakes for the
// hairpin, drafts the car ahead and keeps the field close.
import { BOOST_PADS, PHYSICS, TRACK_HALF_WIDTH } from './config.js';
import { angleDiff, clamp } from './rng.js';

export function makeCar(def, track, gridSlot) {
  // Grid slots line up behind the start/finish line, two abreast. Rows sit
  // 14 samples apart: the centreline is ~3.2 px a sample and a car is 28 px
  // long, so nearer rows would overlap on the grid.
  const row = Math.floor(gridSlot / 2);
  const side = gridSlot % 2 === 0 ? -1 : 1;
  const idx = (track.count - 8 - row * 14 + track.count) % track.count;
  const [px, py] = track.points[idx];
  const [dx, dy] = track.direction(idx);
  const x = px - dy * side * 20;
  const y = py + dx * side * 20;
  return {
    def,
    x, y,
    angle: Math.atan2(dy, dx),
    speed: 0,
    velX: 0, velY: 0,
    trackIndex: idx,
    lap: 0,
    nextCheckpoint: 0,
    progress: 0,       // laps completed + fraction along the current lap
    finished: false,
    finishTime: null,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    boostUntil: 0,
    boostCooldown: 0,
    offTrack: false,
    drifting: false,
    lateral: side * 20, // preferred line offset, so rivals spread out
    stuck: 0,
  };
}

/**
 * One physics step for a car. `drive` is { throttle (-1..1), steer (-1..1),
 * handbrake (bool) }. The model keeps a forward speed and a lateral slide:
 * grip bleeds the slide away, the handbrake loosens it, grass drags hard.
 * Returns flags the world turns into sound and skid marks.
 */
export function stepCar(car, drive, dt, track, now) {
  const p = PHYSICS;
  const near = track.nearest(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  const offTrack = near.dist > track.halfWidth;
  car.offTrack = offTrack;

  // Boost pads: crossing one on the straight pushes the car past its cap.
  if (car.boostCooldown <= 0) {
    for (const f of BOOST_PADS) {
      const padIdx = Math.floor(f * track.count);
      const wrapped = Math.abs(((near.index - padIdx + track.count / 2) % track.count) - track.count / 2);
      if (wrapped < 6 && near.dist < track.halfWidth) {
        car.boostUntil = now + p.boostTime;
        car.boostCooldown = 2;
      }
    }
  }
  car.boostCooldown = Math.max(0, car.boostCooldown - dt);
  const boosting = now < car.boostUntil;
  const maxSpeed = (boosting ? p.boostSpeed : p.maxSpeed) * (offTrack ? p.grassMax / p.maxSpeed : 1);

  // Throttle and braking along the heading.
  if (drive.throttle > 0) {
    car.speed += p.accel * drive.throttle * dt;
  } else if (drive.throttle < 0) {
    if (car.speed > 5) car.speed += p.brake * drive.throttle * dt;
    else car.speed += p.accel * 0.5 * drive.throttle * dt;
  }
  car.speed -= car.speed * (offTrack ? p.grassDrag : p.drag) * dt;
  car.speed = clamp(car.speed, -p.reverseMax, maxSpeed);

  // Steering: full lock only bites at speed; drifting turns the car harder
  // and lets the tail hang out.
  const speed01 = clamp(Math.abs(car.speed) / p.maxSpeed, 0, 1);
  const steerAuthority = clamp(Math.abs(car.speed) / 60, 0, 1) * (1 - speed01 * 0.35);
  const drifting = drive.handbrake && Math.abs(car.speed) > 90;
  car.drifting = drifting;
  const turn = drive.steer * p.steerRate * steerAuthority * (drifting ? p.driftExtraTurn : 1) * (car.speed >= 0 ? 1 : -1);
  car.angle += turn * dt;

  // Split velocity into forward and lateral parts; grip kills the slide.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const forward = car.velX * fx + car.velY * fy;
  const lateral = -car.velX * fy + car.velY * fx;
  const grip = drifting ? p.driftGrip : offTrack ? p.grassGrip : p.grip;
  const newLateral = lateral * Math.max(0, 1 - grip * dt);
  const newForward = clamp(forward + (car.speed - forward) * Math.min(1, 10 * dt), -p.reverseMax, maxSpeed);
  car.velX = fx * newForward - fy * newLateral;
  car.velY = fy * newForward + fx * newLateral;
  car.speed = newForward;

  car.x += car.velX * dt;
  car.y += car.velY * dt;

  // The barrier: the asphalt ends, the car does not. Clamp back inside and
  // scrub speed, with a scrape the renderer can see.
  const clamped = track.clampToTrack(car.x, car.y, car.trackIndex);
  if (clamped.hit) {
    car.x = clamped.x;
    car.y = clamped.y;
    car.trackIndex = clamped.index;
    const nx = car.x - track.points[clamped.index][0];
    const ny = car.y - track.points[clamped.index][1];
    const nLen = Math.hypot(nx, ny) || 1;
    const vn = (car.velX * nx + car.velY * ny) / nLen;
    if (vn > 0) {
      car.velX -= (nx / nLen) * vn * (1 + p.wallBounce);
      car.velY -= (ny / nLen) * vn * (1 + p.wallBounce);
      car.speed *= 0.82;
    }
  }
  return { boosting, skidding: drifting || Math.abs(newLateral) > 70 };
}

/**
 * The AI driver: aim at a point ahead on the racing line, brake before
 * tight corners, ease off when tucked behind another car. `others` is the
 * full field, so the driver can steer around a slower car instead of
 * ramming it; `playerProgress` keeps the field close.
 */
export function aiDrive(car, track, dt, playerProgress, now, others) {
  const p = PHYSICS;
  const near = track.nearest(car.x, car.y, car.trackIndex);
  // Look further ahead the faster the car goes.
  const lookAhead = Math.floor(14 + Math.abs(car.speed) * 0.09);
  let lateral = car.lateral;
  // A car directly ahead, close and roughly in line: move the aim point to
  // the side with more room and go around it.
  if (others) {
    let blocker = null;
    let blockerD = Infinity;
    for (const other of others) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const d = Math.hypot(dx, dy);
      if (d > 90 || d < 1) continue;
      const ahead = (dx * Math.cos(car.angle) + dy * Math.sin(car.angle)) / d;
      if (ahead < 0.55) continue;
      if (d < blockerD) {
        blockerD = d;
        blocker = other;
      }
    }
    if (blocker) {
      const side = (blocker.x - car.x) * -Math.sin(car.angle) + (blocker.y - car.y) * Math.cos(car.angle);
      lateral = car.lateral + (side >= 0 ? -34 : 34);
    }
  }
  const [tx, ty] = track.pointAhead(near.index, lookAhead, lateral);
  const want = Math.atan2(ty - car.y, tx - car.x);
  let steer = clamp(angleDiff(car.angle, want) * 2.2, -1, 1);

  // Brake for the corner after next: sample the turn ahead and lift off.
  const [ax, ay] = track.pointAhead(near.index, lookAhead + 26, 0);
  const aheadAngle = Math.atan2(ay - car.y, ax - car.x);
  const corner = Math.abs(angleDiff(car.angle, aheadAngle));
  let throttle = 1;
  const cornerSpeed = 300 - corner * 260;
  if (car.speed > cornerSpeed) throttle = 0.25;
  if (corner > 0.9 && car.speed > 190) throttle = -0.4;

  // Rubber band: a rival far ahead of the player lifts, one far behind
  // finds a little extra, so the race stays a race to the line.
  const gap = playerProgress - car.progress;
  const band = clamp(gap * 0.12, -0.06, 0.08);
  const skillSpeed = p.maxSpeed * car.def.skill * (1 + band);
  if (car.speed > skillSpeed) throttle = Math.min(throttle, 0.15);

  // Nudge around a slower car directly ahead instead of ramming it.
  return { throttle, steer, handbrake: false };
}

/**
 * Push two overlapping cars apart so the pack cannot stack into one. The
 * push moves positions only: damping the velocities as well would stall a
 * car wedged between two rivals, since every step would bleed its speed.
 */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = PHYSICS.carRadius * 2 + 2;
  if (d > 0.01 && d < min) {
    const push = (min - d) / 2;
    const nx = dx / d;
    const ny = dy / d;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
  }
}
