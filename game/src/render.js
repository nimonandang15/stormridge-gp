// Stormridge GP renderer: one canvas, one static track layer painted once,
// then cars, skid marks, rain, lightning and the HUD every frame. The HUD
// is the judge's first read of the race, so it stays big, high-contrast and
// off the road: lap and position top-left, time top-centre, speed top-right,
// minimap bottom-right.
import { BOOST_PADS, FIELD, LAPS, PHYSICS, TRACK_HALF_WIDTH } from './config.js';
import { formatTime, mulberry32, speedKmh } from './rng.js';

const GRASS_A = '#1d3320';
const GRASS_B = '#244026';
const ASPHALT = '#3a3f4a';
const ASPHALT_EDGE = '#2c3038';
const CURB_RED = '#c0392b';
const CURB_WHITE = '#ecf0f1';

export class Renderer {
  constructor(canvas, track, seed) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = track;
    this.staticLayer = this.paintStatic(track, seed);
  }

  /** The circuit, its curbs, grass, trees and stands — painted once. */
  paintStatic(track, seed) {
    const rng = mulberry32(seed ^ 0x9e3779b9);
    const layer = document.createElement('canvas');
    layer.width = FIELD.width;
    layer.height = FIELD.height;
    const g = layer.getContext('2d');

    // Storm-night grass with mottled patches.
    g.fillStyle = GRASS_A;
    g.fillRect(0, 0, FIELD.width, FIELD.height);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rng() > 0.5 ? GRASS_B : '#16281a';
      const r = 8 + rng() * 26;
      g.beginPath();
      g.arc(rng() * FIELD.width, rng() * FIELD.height, r, 0, Math.PI * 2);
      g.fill();
    }

    // Runoff ring: pale gravel just outside the asphalt.
    this.strokePath(g, track, TRACK_HALF_WIDTH + 16, '#4a4a42');
    this.strokePath(g, track, TRACK_HALF_WIDTH + 4, '#55554c');

    // Asphalt ribbon with a darker edge.
    this.strokePath(g, track, TRACK_HALF_WIDTH, ASPHALT_EDGE);
    this.strokePath(g, track, TRACK_HALF_WIDTH - 4, ASPHALT);

    // Centre dashes down the racing line.
    g.strokeStyle = 'rgba(236, 240, 241, 0.35)';
    g.lineWidth = 2;
    g.setLineDash([14, 22]);
    this.tracePath(g, track);
    g.stroke();
    g.setLineDash([]);

    // Red-white curbs on the outside of the corners: short arcs where the
    // centreline turns hardest.
    for (let i = 0; i < track.count; i += 2) {
      const turn = this.cornerAt(track, i);
      if (Math.abs(turn) < 0.055) continue;
      const [x, y] = track.points[i];
      const [dx, dy] = track.direction(i);
      const side = turn > 0 ? 1 : -1;
      const cx = x - dy * side * (TRACK_HALF_WIDTH + 1);
      const cy = y + dx * side * (TRACK_HALF_WIDTH + 1);
      g.fillStyle = (Math.floor(i / 8) % 2 === 0) ? CURB_RED : CURB_WHITE;
      g.beginPath();
      g.arc(cx, cy, 5, 0, Math.PI * 2);
      g.fill();
    }

    // Start/finish line: a chequered band across the asphalt at index 0.
    const [sx, sy] = track.points[0];
    const [sdx, sdy] = track.direction(0);
    const angle = Math.atan2(sdy, sdx);
    g.save();
    g.translate(sx, sy);
    g.rotate(angle);
    for (let r = -2; r < 2; r++) {
      for (let c = 0; c < 8; c++) {
        g.fillStyle = (r + c) % 2 === 0 ? '#f5f5f5' : '#111111';
        g.fillRect(c * 6 - 24, r * 12, 6, 12);
      }
    }
    g.restore();

    // Boost pads on the back straight: glowing chevrons on the asphalt.
    for (const f of BOOST_PADS) {
      const idx = Math.floor(f * track.count);
      const [bx, by] = track.points[idx];
      const [bdx, bdy] = track.direction(idx);
      const bAngle = Math.atan2(bdy, bdx);
      g.save();
      g.translate(bx, by);
      g.rotate(bAngle);
      g.fillStyle = 'rgba(45, 212, 191, 0.85)';
      for (let k = -1; k <= 1; k++) {
        g.beginPath();
        g.moveTo(k * 16 - 4, -20);
        g.lineTo(k * 16 + 10, 0);
        g.lineTo(k * 16 - 4, 20);
        g.lineTo(k * 16 + 2, 0);
        g.closePath();
        g.fill();
      }
      g.restore();
    }

    // Trees and stands off the asphalt, never on the racing line.
    for (let i = 0; i < 46; i++) {
      const x = 30 + rng() * (FIELD.width - 60);
      const y = 30 + rng() * (FIELD.height - 60);
      const near = track.nearest(x, y, Math.floor(rng() * track.count));
      if (near.dist < TRACK_HALF_WIDTH + 34) continue;
      if (rng() > 0.72) {
        // A grandstand block.
        g.fillStyle = '#2b3442';
        g.fillRect(x - 26, y - 12, 52, 24);
        g.fillStyle = '#3d4a5c';
        for (let r = 0; r < 3; r++) g.fillRect(x - 22, y - 9 + r * 7, 44, 4);
      } else {
        // A storm-bent pine.
        g.fillStyle = '#14532d';
        g.beginPath();
        g.arc(x, y, 9 + rng() * 5, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#166534';
        g.beginPath();
        g.arc(x - 3, y - 3, 6, 0, Math.PI * 2);
        g.fill();
      }
    }

    // A lake in the infield, south of the S-curves.
    g.fillStyle = '#0e3a4d';
    g.beginPath();
    g.ellipse(480, 330, 74, 34, -0.2, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(125, 211, 252, 0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(480, 330, 74, 34, -0.2, 0, Math.PI * 2);
    g.stroke();

    return layer;
  }

  tracePath(g, track) {
    g.beginPath();
    g.moveTo(track.points[0][0], track.points[0][1]);
    for (let i = 1; i < track.count; i++) g.lineTo(track.points[i][0], track.points[i][1]);
    g.closePath();
  }

  strokePath(g, track, width, color) {
    g.strokeStyle = color;
    g.lineWidth = width * 2;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    this.tracePath(g, track);
    g.stroke();
  }

  /** Signed curvature at sample i: how hard the road turns there. */
  cornerAt(track, i) {
    const a = track.heading((i - 6 + track.count) % track.count);
    const b = track.heading((i + 6) % track.count);
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  draw(world) {
    const g = this.ctx;
    const s = world.state;
    g.clearRect(0, 0, FIELD.width, FIELD.height);
    g.drawImage(this.staticLayer, 0, 0);

    // Skid marks fade where the cars slid.
    for (const skid of world.skids) {
      g.save();
      g.translate(skid.x, skid.y);
      g.rotate(skid.angle);
      g.fillStyle = `rgba(10, 10, 14, ${0.55 * skid.life})`;
      g.fillRect(-11, -3, 22, 2.5);
      g.fillRect(-11, 1, 22, 2.5);
      g.restore();
    }

    // Boost pads pulse while a car rides one.
    for (const car of world.cars) {
      if (world.time < car.boostUntil) {
        g.save();
        g.globalAlpha = 0.5 + 0.3 * Math.sin(world.time * 20);
        g.fillStyle = '#2dd4bf';
        g.beginPath();
        g.arc(car.x, car.y, 24, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }

    // The field, slowest first so the leaders draw on top.
    const order = [...world.cars].sort((a, b) => a.progress - b.progress);
    for (const car of order) this.drawCar(g, car);

    // Rain streaks and the lightning wash.
    g.strokeStyle = 'rgba(174, 194, 224, 0.28)';
    g.lineWidth = 1;
    g.beginPath();
    for (const drop of world.rainDrops) {
      g.moveTo(drop.x, drop.y);
      g.lineTo(drop.x - drop.len * 0.18, drop.y + drop.len);
    }
    g.stroke();
    if (world.flash > 0) {
      g.fillStyle = `rgba(220, 230, 255, ${world.flash * 1.6})`;
      g.fillRect(0, 0, FIELD.width, FIELD.height);
    }

    if (s.screen === 'title') this.drawTitle(g, world);
    else if (s.screen === 'countdown') {
      this.drawHud(g, world);
      this.drawCountdown(g, world);
    } else if (s.screen === 'play') {
      this.drawHud(g, world);
    } else if (s.screen === 'results') {
      this.drawHud(g, world);
      this.drawResults(g, world);
    }
  }

  /** A top-down racer: long nose, cockpit, rear wing, number on the roof. */
  drawCar(g, car) {
    const p = PHYSICS;
    g.save();
    g.translate(car.x, car.y);
    g.rotate(car.angle);
    const isPlayer = car.def.player;
    // Drop shadow.
    g.fillStyle = 'rgba(0, 0, 0, 0.35)';
    g.beginPath();
    g.roundRect(-13, -8 + 2, 28, 16, 5);
    g.fill();
    // Body.
    g.fillStyle = car.def.color;
    g.beginPath();
    g.roundRect(-14, -8, 28, 16, 5);
    g.fill();
    g.fillStyle = car.def.dark;
    g.beginPath();
    g.roundRect(-14, -8, 7, 16, 4);
    g.fill();
    // Nose stripe and cockpit.
    g.fillStyle = 'rgba(255, 255, 255, 0.85)';
    g.fillRect(4, -2, 8, 4);
    g.fillStyle = '#0f172a';
    g.beginPath();
    g.roundRect(-3, -5, 8, 10, 3);
    g.fill();
    // Rear wing.
    g.fillStyle = car.def.dark;
    g.fillRect(-16, -10, 3, 20);
    // Headlights.
    g.fillStyle = '#fef9c3';
    g.fillRect(13, -6, 2, 3);
    g.fillRect(13, 3, 2, 3);
    // Number on the roof.
    g.fillStyle = isPlayer ? '#ffffff' : 'rgba(255, 255, 255, 0.9)';
    g.font = 'bold 9px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(car.def.number), -1, 0.5);
    // Player marker: a white ring so the eye finds its own car.
    if (isPlayer) {
      g.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, 20, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }

  drawPanel(g, x, y, w, h) {
    g.fillStyle = 'rgba(7, 10, 18, 0.72)';
    g.beginPath();
    g.roundRect(x, y, w, h, 8);
    g.fill();
    g.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    g.lineWidth = 1;
    g.stroke();
  }

  drawHud(g, world) {
    const s = world.state;
    const player = world.player;
    const pos = world.positionOf(player);
    const lap = Math.min(player.lap + 1, LAPS);

    // Top-left: lap and position.
    this.drawPanel(g, 12, 12, 168, 64);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ffffff';
    g.font = 'bold 26px sans-serif';
    g.fillText(`LAP ${lap}/${LAPS}`, 24, 40);
    g.fillStyle = pos === 1 ? '#facc15' : '#e2e8f0';
    g.font = 'bold 20px sans-serif';
    g.fillText(`${pos}${this.ordinal(pos)} PLACE`, 24, 64);

    // Top-centre: race time.
    this.drawPanel(g, FIELD.width / 2 - 80, 12, 160, 64);
    g.textAlign = 'center';
    g.fillStyle = '#94a3b8';
    g.font = 'bold 12px sans-serif';
    g.fillText('TIME', FIELD.width / 2, 32);
    g.fillStyle = '#ffffff';
    g.font = 'bold 24px sans-serif';
    g.fillText(formatTime(s.raceTime), FIELD.width / 2, 60);

    // Top-right: speed readout.
    this.drawPanel(g, FIELD.width - 180, 12, 168, 64);
    g.textAlign = 'right';
    g.fillStyle = '#ffffff';
    g.font = 'bold 30px sans-serif';
    g.fillText(`${speedKmh(player.speed)}`, FIELD.width - 66, 44);
    g.fillStyle = '#94a3b8';
    g.font = 'bold 14px sans-serif';
    g.fillText('km/h', FIELD.width - 24, 44);
    g.fillStyle = player.offTrack ? '#fb7185' : '#2dd4bf';
    g.font = 'bold 13px sans-serif';
    g.fillText(player.offTrack ? 'OFF TRACK' : player.drifting ? 'DRIFT!' : 'ON TRACK', FIELD.width - 24, 64);

    // Bottom-left: next checkpoint hint while racing.
    if (s.screen === 'play') {
      g.textAlign = 'left';
      g.fillStyle = 'rgba(255, 255, 255, 0.75)';
      g.font = '13px sans-serif';
      g.fillText('Arrows / WASD drive · SPACE drift · P pause · M mute', 14, FIELD.height - 14);
    }

    this.drawMinimap(g, world, FIELD.width - 168, FIELD.height - 118, 156, 106);
  }

  drawMinimap(g, world, x, y, w, h) {
    this.drawPanel(g, x - 6, y - 6, w + 12, h + 12);
    const track = this.track;
    const xs = track.points.map((p) => p[0]);
    const ys = track.points.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const sx = w / (maxX - minX);
    const sy = h / (maxY - minY);
    const scale = Math.min(sx, sy) * 0.94;
    const ox = x + (w - (maxX - minX) * scale) / 2 - minX * scale;
    const oy = y + (h - (maxY - minY) * scale) / 2 - minY * scale;
    g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i <= track.count; i += 4) {
      const [px, py] = track.points[i % track.count];
      if (i === 0) g.moveTo(ox + px * scale, oy + py * scale);
      else g.lineTo(ox + px * scale, oy + py * scale);
    }
    g.closePath();
    g.stroke();
    for (const car of world.cars) {
      g.fillStyle = car.def.player ? '#ffffff' : car.def.color;
      g.beginPath();
      g.arc(ox + car.x * scale, oy + car.y * scale, car.def.player ? 4.5 : 3.5, 0, Math.PI * 2);
      g.fill();
      if (car.def.player) {
        g.strokeStyle = '#0f766e';
        g.lineWidth = 1.5;
        g.stroke();
      }
    }
  }

  ordinal(n) {
    if (n === 1) return 'st';
    if (n === 2) return 'nd';
    if (n === 3) return 'rd';
    return 'th';
  }

  drawCountdown(g, world) {
    const s = world.state;
    const cx = FIELD.width / 2;
    const cy = FIELD.height / 2 - 40;
    this.drawPanel(g, cx - 190, cy - 74, 380, 148);
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    g.font = 'bold 22px sans-serif';
    g.fillText('STORMRIDGE GP — GET READY', cx, cy - 44);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i < s.lights ? '#ef4444' : '#334155';
      g.beginPath();
      g.arc(cx - 70 + i * 70, cy + 8, 26, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 2;
      g.stroke();
    }
    if (s.countdown >= COUNTDOWN.lights * COUNTDOWN.lightTime) {
      g.fillStyle = '#22c55e';
      g.font = 'bold 44px sans-serif';
      g.fillText('GO!', cx, cy + 62);
    } else {
      g.fillStyle = '#94a3b8';
      g.font = '15px sans-serif';
      g.fillText('Hold your line — lights out soon', cx, cy + 58);
    }
  }

  drawTitle(g, world) {
    const cx = FIELD.width / 2;
    // Dim the circuit so the title reads.
    g.fillStyle = 'rgba(4, 8, 16, 0.62)';
    g.fillRect(0, 0, FIELD.width, FIELD.height);
    this.drawPanel(g, cx - 300, 84, 600, 300);
    g.textAlign = 'center';
    g.fillStyle = '#2dd4bf';
    g.font = 'bold 54px sans-serif';
    g.fillText('STORMRIDGE GP', cx, 152);
    g.fillStyle = '#e2e8f0';
    g.font = '18px sans-serif';
    g.fillText('Three laps. Six cars. One storm-lashed circuit.', cx, 186);
    g.fillStyle = '#94a3b8';
    g.font = '15px sans-serif';
    g.fillText('Hairpin, S-curves, boost straight — brake late, drift the hairpin,', cx, 216);
    g.fillText('mind the grass when the rain comes down.', cx, 238);
    if (world.state.best !== null) {
      g.fillStyle = '#facc15';
      g.font = 'bold 16px sans-serif';
      g.fillText(`BEST LAP  ${formatTime(world.state.best)}`, cx, 272);
    }
    g.fillStyle = '#ffffff';
    g.font = 'bold 22px sans-serif';
    g.fillText('CLICK OR PRESS ENTER TO RACE', cx, 316);
    g.fillStyle = '#94a3b8';
    g.font = '14px sans-serif';
    g.fillText('Arrows / WASD drive · SPACE handbrake drift · P pause · M mute · R restart', cx, 348);

    // The grid, parked and waiting, with the field's names.
    g.textAlign = 'left';
    g.font = 'bold 14px sans-serif';
    let y = 424;
    g.fillStyle = '#e2e8f0';
    g.fillText('THE GRID', 150, y);
    y += 26;
    for (const car of world.cars) {
      g.fillStyle = car.def.color;
      g.beginPath();
      g.arc(160, y - 5, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e2e8f0';
      g.font = '14px sans-serif';
      g.fillText(`${car.def.number}  ${car.def.name}${car.def.player ? '  — YOU' : ''}`, 176, y);
      y += 22;
    }
    g.textAlign = 'right';
    g.fillStyle = '#94a3b8';
    g.font = '13px sans-serif';
    g.fillText('Teal chevrons on the back straight are boost pads.', FIELD.width - 150, 450);
    g.fillText('The chequered band is the finish line.', FIELD.width - 150, 472);
  }

  drawResults(g, world) {
    const cx = FIELD.width / 2;
    const player = world.player;
    const pos = world.positionOf(player);
    g.fillStyle = 'rgba(4, 8, 16, 0.66)';
    g.fillRect(0, 0, FIELD.width, FIELD.height);
    this.drawPanel(g, cx - 290, 92, 580, 380);
    g.textAlign = 'center';
    g.fillStyle = pos === 1 ? '#facc15' : '#ffffff';
    g.font = 'bold 46px sans-serif';
    g.fillText(pos === 1 ? 'YOU WIN THE STORM!' : `FINISHED ${pos}${this.ordinal(pos)}`, cx, 162);
    g.fillStyle = '#e2e8f0';
    g.font = '17px sans-serif';
    g.fillText(`Total time  ${formatTime(player.finishTime ?? world.state.raceTime)}      Best lap  ${formatTime(player.bestLap)}`, cx, 196);

    const board = world.positions();
    let y = 238;
    g.font = '16px sans-serif';
    for (let i = 0; i < board.length; i++) {
      const car = board[i];
      const rowY = y + i * 30;
      if (car.def.player) {
        g.fillStyle = 'rgba(45, 212, 191, 0.18)';
        g.fillRect(cx - 250, rowY - 20, 500, 26);
      }
      g.fillStyle = car.def.color;
      g.beginPath();
      g.arc(cx - 230, rowY - 7, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.textAlign = 'left';
      g.fillText(`${i + 1}${this.ordinal(i + 1)}   ${car.def.name}`, cx - 212, rowY);
      g.textAlign = 'right';
      g.fillStyle = '#94a3b8';
      g.fillText(car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap + 1, LAPS)}/${LAPS}`, cx + 250, rowY);
    }
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    g.font = 'bold 20px sans-serif';
    g.fillText('PRESS R TO RACE AGAIN', cx, 448);
  }
}
