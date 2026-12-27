/* =====================================================================
   LOST CITIES PINBALL
   A portrait-first pinball game inspired by Keeper of the Lost Cities.
   Plain JS, no build step. All artwork and audio are generated in code.

   File map (search for the banner comments):
     1. CONFIG        every tuning value lives here
     2. Helpers / state
     3. Table geometry (walls, bumpers, targets, ramps, scoops)
     4. Audio (Web Audio, generated)
     5. Game rules (scoring, modes, multiball, wizard)
     6. Physics (fixed timestep, sub-stepping, flippers)
     7. Rendering (moving hardware, lamps, display; printed art is in art.js)
     8. Input, screens, HUD, main loop
   ===================================================================== */
(function () {
'use strict';

/* ===================================================================
   1. CONFIG: tweak the feel and the scoring here
   =================================================================== */
const CONFIG = {
  palette: { teal: '#7FE0CF', gold: '#FFD25A', violet: '#FF8A5C', silver: '#F7E9C8' },

  table: { width: 400, height: 760, pixelRatioCap: 3 },

  physics: {
    gravity: 900,          // px/s^2. Higher = heavier, faster ball.
    step: 1 / 240,         // fixed simulation step (s). 4 sub-steps per 60fps frame.
    maxFrame: 0.05,        // longest frame we will try to catch up (s)
    ballRadius: 8,
    maxSpeed: 1500,        // px/s. At 1/240s a step moves <= 6.3px, well under the ball radius, so no tunnelling.
    wallBounce: 0.5,       // restitution of walls
    restSpeed: 90,         // impacts slower than this lose all bounce (stops jitter)
    airDrag: 0.05,         // fraction of speed lost per second
    ballBounce: 0.9        // ball to ball restitution (multiball)
  },

  flipper: {
    length: 64, baseRadius: 9, tipRadius: 5.5,
    restAngle: 0.5,        // radians, positive = pointing down
    upAngle: -0.5,
    swingUp: 24,           // rad/s when pressed. Surface speed at the tip = length * this.
    swingDown: 12,         // rad/s when released
    bounce: 0.2,           // restitution of flipper surface (on top of its swing speed)
    left:  { x: 118, y: 662 },
    right: { x: 282, y: 662 }
  },

  launch: { x: 377, y: 686, speedMin: 1050, speedMax: 1160, delay: 0.45, jitter: 25, settleTime: 0.7 },
  ballSave: 7,             // seconds of ball save at the start of each ball
  startBalls: 3,
  maxMult: 5,

  bumper: { radius: 22, kick: 330, minOut: 430 },   // kick is added along the bounce normal
  sling:  { kick: 280, minImpact: 220, tire: [1, 0.35, 0] },   // the lower guides kick like slingshots; tire = kick strength on back-to-back hits, so the ball can't ping-pong between them
  spinner: { spinPerSpeed: 0.06, friction: 2.2, spinsForBonus: 20 },

  scores: {
    bumper: 100, sling: 10, crystal: 500, lightLeap: 5000, ability: 300, abilitySet: 4000,
    ramp: 2500, jackpot: 8000, spin: 50, spinAlicorn: 200, swan: 1000, lock: 3000,
    neverseenWin: 15000, neverseenPot: 10000, wizardShot: 5000, wizardEnd: 50000, alicornEnd: 2000
  },

  modes: {
    bumperHitsForNeverseen: 12,  // bumper hits that summon the Neverseen
    neverseenTime: 25,           // seconds
    neverseenHits: 3,            // flashing shots needed
    alicornTime: 15,
    wizardTime: 35,
    locksForMultiball: 3,
    multiballBalls: 3
  },

  fx: { shake: 1, flash: 1, particles: 0.5, maxParticles: 160 }
};

/* ===================================================================
   2. Helpers / state
   =================================================================== */
const W = CONFIG.table.width, H = CONFIG.table.height, BR = CONFIG.physics.ballRadius;
const PAL = CONFIG.palette, SC = CONFIG.scores, MD = CONFIG.modes;
const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const TAU = Math.PI * 2;
const BUMPER_COLORS = ['#17877F', '#B3245F', '#6B3FA8'];
const MODE_KEYS = ['leap', 'ability', 'foxfire', 'neverseen', 'alicorn'];
const MODE_NAMES = { leap: 'Light Leap', ability: 'Abilities', foxfire: 'Foxfire', neverseen: 'Neverseen', alicorn: 'Alicorn' };

const store = {
  get(k, d) { try { const v = localStorage.getItem('lcp-' + k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('lcp-' + k, String(v)); } catch (e) { /* private mode */ } }
};

const G = {
  phase: 'title',            // title | play | paused | over
  time: 0, score: 0, display: 0, best: parseInt(store.get('best', '0'), 10) || 0,
  ballsLeft: 3, ballNo: 1, mult: 1,
  balls: [],                 // balls on the table
  locked: 0, multiball: false,
  saveT: 0, overT: 0,
  bumperHits: 0, spinAcc: 0, spins: 0, rampHits: 0,
  modes: { leap: false, ability: false, foxfire: false, neverseen: false, alicorn: false },
  nev: null,                 // Neverseen hurry-up state
  alicornT: 0, wizardT: 0, dark: 0,
  shake: 0, flash: 0, beam: 0,
  newBest: false
};
const R = { reduced: false };   // reduced motion toggle

/* ===================================================================
   3. Table geometry
   =================================================================== */
const segs = [];
function addSeg(ax, ay, bx, by, o) {
  segs.push(Object.assign({ ax, ay, bx, by, e: CONFIG.physics.wallBounce, kick: 0, minImpact: 0, glow: 0 }, o || {}));
}
const APRON = {                                        // from beside each flipper, down the slope, into the hole
  left:  [[118, 664], [118, 705.7], [140, 712], [172, 736], [176, 790]],
  right: [[282, 664], [282, 698.4], [244, 712], [227, 736], [225, 790]]
};
const ARCH = { cx: 200, cy: 200, r: 192 };
(function buildWalls() {
  const n = 48; let px = ARCH.cx - ARCH.r, py = ARCH.cy;
  for (let i = 1; i <= n; i++) {                         // top arch
    const a = Math.PI + Math.PI * i / n, x = ARCH.cx + ARCH.r * Math.cos(a), y = ARCH.cy + ARCH.r * Math.sin(a);
    addSeg(px, py, x, y, { arch: true }); px = x; py = y;
  }
  addSeg(8, 200, 8, 570);                                // left wall
  addSeg(392, 200, 392, 706);                            // right wall (outside of the launch lane)
  addSeg(362, 250, 362, 706);                            // inner lane wall
  addSeg(362, 706, 392, 706);                            // lane floor
  addSeg(8, 570, 118, 662, { kick: CONFIG.sling.kick, minImpact: CONFIG.sling.minImpact, sling: true, e: 0.35 });   // left guide / slingshot
  addSeg(362, 252, 392, 226, { oneWay: true, gate: true, e: 0.3 });   // one-way launch gate: lets the ball out, never back in
  addSeg(362, 570, 282, 662, { kick: CONFIG.sling.kick, minImpact: CONFIG.sling.minImpact, sling: true, e: 0.35 }); // right guide / slingshot
  // drain funnel: the painted apron is solid, so a lost ball rolls down it to the hole instead of across the cards
  const rubber = { e: 0.25 }, chain = (p) => { for (let i = 1; i < p.length; i++) addSeg(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], rubber); };
  chain(APRON.left); chain(APRON.right);
})();

const bumpers = [[150, 236], [250, 236], [200, 296]].map((p, i) => ({ x: p[0], y: p[1], r: CONFIG.bumper.radius, flash: 0, ci: i }));
const crystals = [120, 160, 200, 240, 280].map((x, i) => ({ x, y: 98, r: 10, lit: false, flash: 0, note: i, cd: 0 }));
const ORB_DEFS = [                                     // keep every gap to a wall wider than the ball (16px) or it can wedge
  { x: 62, y: 330, name: 'TELEPATH', ch: 'T' }, { x: 62, y: 392, name: 'EMPATH', ch: 'E' },
  { x: 322, y: 330, name: 'TELEPORTER', ch: 'Tp' }, { x: 322, y: 392, name: 'CONJURER', ch: 'C' }
];
const orbs = ORB_DEFS.map((o) => ({ x: o.x, y: o.y, r: 10, name: o.name, ch: o.ch, lit: false, flash: 0, cd: 0 }));
const spinner = { x: 200, y: 158, r: 18, angle: 0, w: 0 };
const scoops = {
  swan:  { id: 'swan',  x: 50,  y: 214, r: 17, evx: 240, evy: 150 },
  tower: { id: 'tower', x: 322, y: 214, r: 17, evx: -240, evy: 150 }
};
/* Wire ramps. Each is a run of [x, y, height] points: up the side, once round a spiral, over the wing, then a hook that
   drops the ball back on the table. The artwork and the ball both follow the same points. */
function railPath(up, loop, over) {
  const c = up.slice(), n = 16, turn = TAU * 1.13 * loop.dir, a0 = loop.dir > 0 ? Math.PI : 0;
  for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + turn * t; c.push([loop.x + Math.cos(a) * loop.r, loop.y - 9 * t + Math.sin(a) * loop.r, 12 + 12 * t]); }
  c.push(...over);
  const raw = [];                                       // smooth curve through the points...
  for (let i = 0; i < c.length - 1; i++) {
    const p = [c[Math.max(0, i - 1)], c[i], c[i + 1], c[Math.min(c.length - 1, i + 2)]];
    for (let k = 0; k < 12; k++) { const t = k / 12; raw.push([0, 1, 2].map((d) => 0.5 * (2 * p[1][d] + (p[2][d] - p[0][d]) * t + (2 * p[0][d] - 5 * p[1][d] + 4 * p[2][d] - p[3][d]) * t * t + (3 * p[1][d] - p[0][d] - 3 * p[2][d] + p[3][d]) * t * t * t))); }
  }
  raw.push(c[c.length - 1]);
  const at = [0]; for (let i = 1; i < raw.length; i++) at.push(at[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const len = at[at.length - 1], N = Math.round(len / 3), out = []; let j = 0;   // ...then resampled every 3px
  for (let i = 0; i <= N; i++) { const s = len * i / N; while (j < at.length - 2 && at[j + 1] < s) j++; const t = (s - at[j]) / (at[j + 1] - at[j] || 1), q = raw[j], r = raw[j + 1]; out.push({ x: lerp(q[0], r[0], t), y: lerp(q[1], r[1], t), z: lerp(q[2], r[2], t) }); }
  out.forEach((p, i) => { const u = out[Math.max(0, i - 1)], v = out[Math.min(N, i + 1)], l = Math.hypot(v.x - u.x, v.y - u.y) || 1; p.nx = -(v.y - u.y) / l; p.ny = (v.x - u.x) / l; });
  return out;
}
const ramps = {
  rampL: { id: 'rampL', ex: 30,  ey: 470, r: 15, vx: -90, vy: 230, dur: 1.2, metal: 'chrome',
    path: railPath([[30, 470, 0], [29, 430, 3], [29, 385, 7], [33, 330, 10]], { x: 61, y: 284, r: 25, dir: 1 }, [[86, 226, 26], [104, 196, 27], [136, 168, 28], [200, 137, 28], [250, 122, 24], [284, 122, 17], [301, 135, 9], [301, 150, 4]]) },
  rampR: { id: 'rampR', ex: 332, ey: 470, r: 15, vx: 90,  vy: 230, dur: 1.2, metal: 'brass',
    path: railPath([[332, 470, 0], [338, 430, 3], [346, 385, 7], [345, 330, 10]], { x: 318, y: 284, r: 25, dir: -1 }, [[293, 226, 24], [284, 198, 22], [256, 170, 18], [200, 137, 15], [150, 122, 13], [116, 122, 10], [99, 135, 7], [99, 150, 4]]) }
};
const SHOTS = {                                       // where each hurry-up shot lives (for lights)
  rampL: { x: 30, y: 470 }, rampR: { x: 332, y: 470 }, swan: { x: 50, y: 214 }, tower: { x: 322, y: 214 }
};
const flippers = ['left', 'right'].map((side, i) => {
  const c = CONFIG.flipper;
  return { x: c[side].x, y: c[side].y, s: i === 0 ? 1 : -1, a: c.restAngle, omega: 0, len: c.length, press: false };
});

/* ===================================================================
   4. Audio: Web Audio, everything generated. Starts after the first tap.
   =================================================================== */
const SFX = (function () {
  let ac = null, master = null, noiseBuf = null, muted = store.get('muted', '0') === '1';
  const PENTA = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2];

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.8;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function setMuted(m) { muted = m; store.set('muted', m ? '1' : '0'); if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ac.currentTime, 0.03); }
  function now() { return ac.currentTime; }

  // A decaying tone. detune/glide give the shimmering, chime-like body.
  function tone(freq, o) {
    if (!ac) return; o = o || {};
    const t = now() + (o.when || 0), g = ac.createGain(), osc = ac.createOscillator();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(freq, t);
    if (o.glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * o.glide), t + (o.a || 0.005) + (o.d || 0.4));
    if (o.detune) osc.detune.value = o.detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol || 0.15), t + (o.a || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (o.a || 0.005) + (o.d || 0.4));
    osc.connect(g); g.connect(o.dest || master);
    osc.start(t); osc.stop(t + (o.a || 0.005) + (o.d || 0.4) + 0.05);
  }
  // Filtered noise burst, optionally sweeping (whispers, whooshes, clicks).
  function noise(o) {
    if (!ac) return;
    const t = now() + (o.when || 0), src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    f.type = o.type || 'bandpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.f0 || 1000, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + (o.a || 0.01) + o.d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol || 0.1), t + (o.a || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (o.a || 0.01) + o.d);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t, Math.random() * 0.5); src.stop(t + (o.a || 0.01) + o.d + 0.05);
  }
  const chime = (n, vol, when) => {                                // crystal chime: a note plus two airy partials
    const f = 523.25 * PENTA[n % PENTA.length] * (n >= PENTA.length ? 2 : 1);
    tone(f, { vol: vol || 0.16, d: 0.9, when }); tone(f * 2.01, { vol: (vol || 0.16) * 0.4, d: 0.6, when, detune: 6 }); tone(f * 3.98, { vol: (vol || 0.16) * 0.15, d: 0.35, when });
  };
  return {
    init, setMuted, get muted() { return muted; },
    crystal(n) { chime(n, 0.18); },
    bumper() { chime(Math.floor(Math.random() * 6), 0.12); tone(180, { type: 'sine', vol: 0.22, d: 0.18, glide: 0.5 }); },
    orb() { chime(4 + Math.floor(Math.random() * 3), 0.14); tone(300, { vol: 0.08, d: 0.3, glide: 1.5 }); },
    flipper() { noise({ type: 'bandpass', f0: 1800, q: 1.2, d: 0.05, vol: 0.12 }); tone(95, { vol: 0.25, d: 0.09, glide: 0.6 }); },
    sling() { noise({ type: 'highpass', f0: 2500, d: 0.06, vol: 0.12 }); tone(240, { vol: 0.1, d: 0.1, glide: 0.5 }); },
    wall(v) { tone(380, { vol: clamp(v / 4000, 0.01, 0.07), d: 0.05, type: 'triangle' }); },
    launch() { noise({ type: 'bandpass', f0: 300, f1: 2400, q: 0.9, d: 0.5, vol: 0.2 }); },
    spin() { tone(1200 + Math.random() * 300, { vol: 0.04, d: 0.04, type: 'triangle' }); },
    leap() {                                                       // soft hum + rising shimmer
      tone(146.8, { type: 'sawtooth', vol: 0.06, a: 0.15, d: 1.2 }); tone(220, { type: 'sine', vol: 0.14, a: 0.1, d: 1.3, glide: 2 });
      [0, 1, 2, 3, 4, 5].forEach((i) => chime(i + 1, 0.12, i * 0.07));
    },
    hum() { tone(180, { type: 'sine', vol: 0.12, a: 0.08, d: 0.8, glide: 1.6 }); tone(182, { type: 'sine', vol: 0.08, a: 0.08, d: 0.8, glide: 1.6 }); },
    whisper(syl) {                                                 // whispered-style sweeps: airy noise with moving formants
      for (let i = 0; i < (syl || 3); i++) {
        const w = i * 0.12, f = rand(1400, 3200);
        noise({ type: 'bandpass', f0: f, f1: f * rand(0.6, 1.5), q: 3.5, a: 0.03, d: 0.16, vol: 0.09, when: w });
        noise({ type: 'bandpass', f0: rand(500, 900), q: 4, a: 0.03, d: 0.14, vol: 0.05, when: w });
      }
    },
    lock() { [0, 2, 4].forEach((n, i) => chime(n, 0.14, i * 0.08)); tone(98, { vol: 0.25, d: 0.5, glide: 0.5 }); },
    multiball() { for (let i = 0; i < 10; i++) chime(i % 8, 0.12, i * 0.06); tone(130, { type: 'sawtooth', vol: 0.06, a: 0.2, d: 1.2, glide: 2 }); },
    scoop() { tone(200, { vol: 0.2, d: 0.2, glide: 2.5 }); chime(3, 0.1, 0.1); },
    eject() { noise({ type: 'bandpass', f0: 500, f1: 2800, q: 1, d: 0.2, vol: 0.18 }); },
    dark() { tone(392, { vol: 0.12, d: 0.7, glide: 0.5 }); tone(311, { vol: 0.1, d: 0.9, glide: 0.5, when: 0.12 }); noise({ type: 'bandpass', f0: 1600, f1: 500, d: 0.8, vol: 0.14 }); },
    win() { [0, 2, 4, 5, 7].forEach((n, i) => chime(n, 0.16, i * 0.09)); },
    fail() { tone(220, { type: 'sawtooth', vol: 0.08, d: 0.8, glide: 0.4 }); tone(165, { type: 'sawtooth', vol: 0.08, d: 0.8, glide: 0.4 }); },
    drain() { tone(80, { vol: 0.3, d: 0.6, glide: 0.4 }); noise({ type: 'lowpass', f0: 600, f1: 100, d: 0.5, vol: 0.2 }); },
    extra() { for (let i = 0; i < 5; i++) chime(i + 2, 0.14, i * 0.07); },
    ui() { chime(2, 0.1); }
  };
})();

function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* unsupported */ } }

/* ===================================================================
   5. Game rules
   =================================================================== */
const particles = [], popups = [], callQueue = [];
let call = null;                    // current big call-out
const srEl = $('sr');

function fxScale() { return R.reduced ? 0.25 : 1; }
function shake(n) { G.shake = Math.min(1.5, Math.max(G.shake, n * CONFIG.fx.shake * fxScale())); }
function flash(n) { G.flash = Math.max(G.flash, n * CONFIG.fx.flash * (R.reduced ? 0.3 : 1)); }

function burst(x, y, color, n, speed, kind) {
  n = Math.ceil(n * CONFIG.fx.particles * (R.reduced ? 0.4 : 1));
  for (let i = 0; i < n && particles.length < CONFIG.fx.maxParticles; i++) {
    const a = rand(0, TAU), v = rand(0.3, 1) * (speed || 200);
    particles.push({ k: kind || 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === 1 ? 60 : 0), life: 0, max: rand(0.35, 0.8), c: color, s: kind === 1 ? rand(2, 5) : rand(1, 2.4) });
  }
}
function popup(x, y, text, color) { popups.push({ x, y, text, color: color || PAL.silver, t: 0 }); if (popups.length > 12) popups.shift(); }
function callout(text, sub, color, syl) {
  callQueue.push({ text, sub, color: color || PAL.gold, t: 0, dur: 1.7 });
  if (srEl) srEl.textContent = text + (sub ? '. ' + sub : '');
  if (syl !== 0) SFX.whisper(syl || Math.min(5, Math.ceil(text.length / 4)));
}
function addScore(base, x, y, noMult, color) {
  const pts = Math.round(base * (noMult ? 1 : G.mult));
  G.score += pts;
  if (x !== undefined && pts >= 500) popup(x, y, '+' + fmt(pts), color);
  return pts;
}

function setMult(m) { G.mult = clamp(m, 1, CONFIG.maxMult); }

/* ----- ball lifecycle ----- */
function newBallObj(st) { return { x: CONFIG.launch.x, y: CONFIG.launch.y, vx: 0, vy: 0, st: st || 'held', t: CONFIG.launch.delay, trail: [], idle: 0, cool: 0, slings: 0, ax: 0, ay: 0, stuck: 0, lastRamp: 0, rt: 0 }; }
function serve(paid) {
  const b = newBallObj('held'); G.balls.push(b);
  if (paid) G.saveT = CONFIG.ballSave;
  return b;
}
function launchBall(b) {
  b.st = 'play'; b.x = CONFIG.launch.x; b.y = CONFIG.launch.y;
  b.vx = rand(-CONFIG.launch.jitter, CONFIG.launch.jitter) - 8; b.vy = -rand(CONFIG.launch.speedMin, CONFIG.launch.speedMax); b.idle = 0; b.cool = 0.3;
  SFX.launch(); vibrate(12);
}

function newGame() {
  Object.assign(G, {
    phase: 'play', time: 0, score: 0, display: 0, ballsLeft: CONFIG.startBalls, ballNo: 1, mult: 1, balls: [], locked: 0, multiball: false,
    saveT: 0, overT: 0, bumperHits: 0, spinAcc: 0, spins: 0, rampHits: 0, nev: null, alicornT: 0, wizardT: 0, dark: 0, shake: 0, flash: 0, beam: 0, newBest: false
  });
  MODE_KEYS.forEach((k) => (G.modes[k] = false));
  crystals.forEach((c) => (c.lit = false)); orbs.forEach((o) => (o.lit = false));
  particles.length = 0; popups.length = 0; callQueue.length = 0; call = null;
  showScreen(null);
  serve(true);
  callout('BALL 1', 'Hold both sides to play', PAL.teal, 2);
  updateHudFull();
}

function ballDrained(b) {
  G.balls.splice(G.balls.indexOf(b), 1);
  if (G.balls.length > 0) {                          // other balls still alive
    if (G.multiball && G.balls.length === 1) { G.multiball = false; callout('MULTIBALL OVER', '', PAL.silver, 0); }
    return;
  }
  if (G.saveT > 0) {                                  // ball save
    serve(false); G.saveT = Math.max(G.saveT, 1.5);
    callout('BALL SAVED', 'The light carries you back', PAL.teal, 3); SFX.eject(); return;
  }
  SFX.drain(); shake(0.8); vibrate([30, 40, 30]);
  if (G.nev) endNeverseen(false);
  G.multiball = false;
  G.ballsLeft--;
  if (G.ballsLeft <= 0) { G.overT = 1.3; callout('GAME OVER', '', PAL.violet, 3); return; }
  G.ballNo++; serve(true);
  callout('BALL ' + G.ballNo, '', PAL.teal, 2);
  updateHudFull();
}

// The rank shown on the ending plaque
const RANKS = [[300000, 'Councillor'], [150000, 'Regent'], [75000, 'Elite prodigy'], [25000, 'Foxfire prodigy'], [0, 'Foxfire novice']];
function rankFor(score) { return 'Your rank: ' + RANKS.find((r) => score >= r[0])[1]; }
function gameOver() {
  G.phase = 'over';
  if (G.score > G.best) { G.best = G.score; G.newBest = true; store.set('best', G.best); }
  $('overBest').textContent = fmt(G.best); $('newBest').hidden = !G.newBest; $('overRank').textContent = rankFor(G.score);
  $('overScore').classList.toggle('long', G.score >= 1e6); $('overScore').setAttribute('aria-label', 'Your score: ' + fmt(G.score)); endT = 0; confetti.length = 0;
  $('overModes').innerHTML = MODE_KEYS.map((k) => '<li class="' + (G.modes[k] ? 'done' : '') + '"><canvas width="156" height="156" aria-hidden="true"></canvas>' + MODE_NAMES[k] + '<span class="sr-only">' + (G.modes[k] ? ' cleared' : ' not cleared') + '</span></li>').join('');
  $('best').textContent = fmt(G.best); $('titleBest').textContent = fmt(G.best);
  showScreen('screenOver');
}

/* ----- crystals: Light Leap ----- */
function hitCrystal(c) {
  if (c.cd > 0) return; c.cd = 0.15; c.flash = 1;
  burst(c.x, c.y, PAL.gold, 10, 220); SFX.crystal(c.note); vibrate(8);
  const wasLit = c.lit; c.lit = true;
  addScore(wasLit ? SC.crystal * 0.4 : SC.crystal, c.x, c.y + 18, false, PAL.gold);
  if (G.wizardT > 0) addScore(SC.wizardShot * 0.2, c.x, c.y + 32, false, PAL.violet);
  if (crystals.every((k) => k.lit)) lightLeap();
}
function lightLeap() {
  crystals.forEach((k) => { k.lit = false; k.flash = 1; });
  setMult(G.mult + 1); G.modes.leap = true;
  addScore(SC.lightLeap, 200, 300, true, PAL.gold);
  G.beam = 1; flash(1); shake(1); SFX.leap(); vibrate([20, 30, 40]);
  callout('LIGHT LEAP!', 'x' + G.mult + ' score', PAL.teal, 4);
  burst(200, 98, PAL.teal, 40, 360, 0); burst(200, 98, '#fff', 20, 300, 0);
  updateHudFull();
}

/* ----- ability orbs ----- */
function hitOrb(o) {
  if (o.cd > 0) return; o.cd = 0.15; o.flash = 1; o.lit = true;
  burst(o.x, o.y, PAL.violet, 8, 200); SFX.orb(); vibrate(8);
  addScore(SC.ability, o.x, o.y + 18, false, PAL.violet);
  callout(o.name, '', PAL.violet, 2);
  if (orbs.every((k) => k.lit)) {
    orbs.forEach((k) => { k.lit = false; k.flash = 1; });
    setMult(G.mult + 1); G.modes.ability = true;
    addScore(SC.abilitySet, 200, 380, true, PAL.violet);
    callout('ABILITIES UNLOCKED', 'x' + G.mult + ' score', PAL.violet, 5);
    SFX.hum(); flash(0.6); shake(0.6); burst(200, 360, PAL.violet, 30, 300);
    updateHudFull();
  }
}

/* ----- spinner / Alicorn bonus ----- */
function spinCounted() {
  G.spins++;
  addScore(G.alicornT > 0 ? SC.spinAlicorn : SC.spin); SFX.spin();
  if (G.wizardT > 0) addScore(300);
  if (G.alicornT <= 0 && G.spins >= CONFIG.spinner.spinsForBonus) startAlicorn();
}
function startAlicorn() {
  G.spins = 0; G.alicornT = MD.alicornTime; G.modes.alicorn = true;
  callout('ALICORN BONUS!', 'Bumpers and spins pay double', PAL.silver, 4); SFX.hum(); flash(0.5); updateHudFull();
}

/* ----- shots (ramps and scoops) ----- */
function shotHit(id, b) {
  const pos = SHOTS[id]; let pts = id.indexOf('ramp') === 0 ? SC.ramp : id === 'swan' ? SC.swan : SC.lock;
  if (id.indexOf('ramp') === 0) {
    G.rampHits++;
    const unlit = crystals.filter((c) => !c.lit); if (unlit.length > 1) { unlit[0].lit = true; unlit[0].flash = 1; }   // leaps feed the crystals
    SFX.hum(); if (G.multiball) pts = SC.jackpot;
    if (G.multiball) callout('JACKPOT!', '', PAL.gold, 3);
  }
  if (G.wizardT > 0) { addScore(SC.wizardShot, pos.x, pos.y, false, PAL.gold); callout('KEEPER SHOT!', '', PAL.gold, 2); burst(pos.x, pos.y, PAL.gold, 20, 300); return; }
  if (G.nev && G.nev.lit.indexOf(id) >= 0) { nevCollect(id); return; }
  addScore(pts, pos.x, pos.y + 20, false, PAL.teal);
}

/* Black Swan scoop: a random clue or award */
function swanAward() {
  const picks = ['points', 'extra', 'hint', 'hint', 'crystal', 'mult', 'neverseen', 'spins'];
  const pick = picks[Math.floor(Math.random() * picks.length)];
  const hints = [
    ['LIGHT ALL FIVE', 'Light every crystal to leap'], ['THREE LOCKS', 'Lock the Foxfire tower for multiball'],
    ['THE WING SPINS', 'Spin the Alicorn wing for a timed bonus'], ['SHADOWS GATHER', 'The bumpers draw the Neverseen out'],
    ['ABILITIES', 'Wake every ability orb for a multiplier']
  ];
  if (pick === 'neverseen' && (G.nev || G.multiball || G.wizardT > 0)) return swanAward();
  switch (pick) {
    case 'points': addScore(5000, 50, 250, false, PAL.gold); callout('BLACK SWAN', '+5,000', PAL.gold, 3); break;
    case 'extra': G.ballsLeft = Math.min(6, G.ballsLeft + 1); callout('EXTRA BALL', 'The swan smiles', PAL.gold, 3); SFX.extra(); updateHudFull(); break;
    case 'crystal': { const u = crystals.filter((c) => !c.lit); if (u.length > 1) { u[0].lit = true; u[0].flash = 1; } callout('BLACK SWAN', 'A crystal wakes', PAL.teal, 3); break; }
    case 'mult': setMult(G.mult + 1); callout('BLACK SWAN', 'Multiplier x' + G.mult, PAL.gold, 3); updateHudFull(); break;
    case 'spins': G.spins += 10; callout('BLACK SWAN', 'The wing hums', PAL.silver, 3); break;
    case 'neverseen': callout('BLACK SWAN', 'They found you', PAL.violet, 3); startNeverseen(); break;
    default: { const h = hints[Math.floor(Math.random() * hints.length)]; callout(h[0], h[1], PAL.silver, 4); }
  }
}

/* ----- Foxfire tower lock and multiball ----- */
function towerLock(b) {
  G.balls.splice(G.balls.indexOf(b), 1); G.locked++;
  addScore(SC.lock, scoops.tower.x, scoops.tower.y + 22, false, PAL.gold); SFX.lock(); flash(0.4); vibrate(25);
  if (G.locked >= MD.locksForMultiball) { startMultiball(); return; }
  callout('BALL LOCKED', G.locked + ' of ' + MD.locksForMultiball, PAL.gold, 3);
  if (G.balls.length === 0) { serve(false); G.saveT = Math.max(G.saveT, 3); }
}
function startMultiball() {
  G.locked = 0; G.multiball = true; G.modes.foxfire = true;
  for (let i = 0; i < MD.multiballBalls; i++) {
    const b = newBallObj('scoop'); b.t = 0.5 + i * 0.7; b.x = scoops.tower.x; b.y = scoops.tower.y; b.scoop = scoops.tower; G.balls.push(b);
  }
  callout('MULTIBALL!', 'Foxfire is open', PAL.gold, 5); SFX.multiball(); flash(0.8); shake(1); updateHudFull();
}

/* ----- Neverseen hurry-up ----- */
function startNeverseen() {
  if (G.nev || G.multiball || G.wizardT > 0) return;
  const shots = ['rampL', 'rampR', 'swan', 'tower'].sort(() => Math.random() - 0.5);
  G.nev = { t: MD.neverseenTime, hits: 0, lit: shots.slice(0, 2), pot: SC.neverseenPot };
  G.bumperHits = 0; SFX.dark(); shake(0.7); flash(0.3);
  callout('NEVERSEEN!', 'Hit the flashing shots', PAL.violet, 5);
}
function nevCollect(id) {
  const n = G.nev, pos = SHOTS[id]; const pts = Math.round(n.pot);
  addScore(pts, pos.x, pos.y, true, '#fff'); n.hits++; n.lit.splice(n.lit.indexOf(id), 1);
  burst(pos.x, pos.y, PAL.violet, 26, 320); SFX.win(); shake(0.5); vibrate(25);
  if (n.hits >= MD.neverseenHits) { endNeverseen(true); return; }
  const pool = Object.keys(SHOTS).filter((k) => n.lit.indexOf(k) < 0 && k !== id); n.lit.push(pool[Math.floor(Math.random() * pool.length)]);
  callout('GOT ' + fmt(pts), (MD.neverseenHits - n.hits) + ' to go', PAL.violet, 2);
}
function endNeverseen(won) {
  G.nev = null;
  if (won) { G.modes.neverseen = true; addScore(SC.neverseenWin, 200, 400, true, PAL.gold); callout('THEY FLEE!', '+' + fmt(SC.neverseenWin), PAL.gold, 4); SFX.leap(); flash(0.8); updateHudFull(); }
  else { callout('THEY ESCAPED!', 'with your points', PAL.violet, 3); SFX.fail(); }
}

/* ----- Wizard mode ----- */
function startWizard() {
  G.wizardT = MD.wizardTime; flash(1); shake(1.2); SFX.multiball(); SFX.leap();
  callout('KEEPER OF THE LOST CITIES', 'Every shot scores', PAL.gold, 6);
  crystals.forEach((c) => (c.lit = true));
}
function endWizard() {
  G.wizardT = 0; addScore(SC.wizardEnd, 200, 380, true, PAL.gold);
  MODE_KEYS.forEach((k) => (G.modes[k] = false)); crystals.forEach((c) => (c.lit = false));
  callout('KEEPER COMPLETE', '+' + fmt(SC.wizardEnd), PAL.gold, 5); SFX.win(); updateHudFull();
}

/* ===================================================================
   6. Physics
   =================================================================== */
const DT = CONFIG.physics.step, GRAV = CONFIG.physics.gravity, REST = CONFIG.physics.restSpeed;

// Ball vs capsule (segment with a radius at each end). Returns the impact speed or 0.
function collideSeg(b, ax, ay, bx, by, r0, r1, e, fl) {
  const abx = bx - ax, aby = by - ay, len2 = abx * abx + aby * aby;
  let t = ((b.x - ax) * abx + (b.y - ay) * aby) / len2; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + abx * t, cy = ay + aby * t, rad = BR + r0 + (r1 - r0) * t;
  const dx = b.x - cx, dy = b.y - cy, d2 = dx * dx + dy * dy;
  if (d2 >= rad * rad) return 0;
  let d = Math.sqrt(d2), nx, ny;
  if (d < 1e-6) { const l = Math.sqrt(len2) || 1; nx = -aby / l; ny = abx / l; } else { nx = dx / d; ny = dy / d; }
  b.x = cx + nx * rad; b.y = cy + ny * rad;
  let sx = 0, sy = 0;
  if (fl) { const dist = t * fl.len; sx = fl.omega * dist * (-fl.s * Math.sin(fl.a)); sy = fl.omega * dist * Math.cos(fl.a); }   // surface velocity at the contact point
  const rvn = (b.vx - sx) * nx + (b.vy - sy) * ny;
  if (rvn >= 0) return 0;
  const imp = -rvn, ee = imp < REST ? 0 : e;
  b.vx -= (1 + ee) * rvn * nx; b.vy -= (1 + ee) * rvn * ny;
  b._nx = nx; b._ny = ny;
  return imp;
}
function collideCircle(b, cx0, cy0, r, e, kick, minOut) {
  const dx = b.x - cx0, dy = b.y - cy0, rad = r + BR, d2 = dx * dx + dy * dy;
  if (d2 >= rad * rad) return 0;
  const d = Math.sqrt(d2) || 0.0001, nx = dx / d, ny = dy / d;
  b.x = cx0 + nx * rad; b.y = cy0 + ny * rad;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
  if (kick) { b.vx += nx * kick; b.vy += ny * kick; }
  if (minOut) { const o = b.vx * nx + b.vy * ny; if (o < minOut) { b.vx += nx * (minOut - o); b.vy += ny * (minOut - o); } }
  return Math.abs(vn) + 1;
}

function updateFlippers(dt) {
  const F = CONFIG.flipper;
  flippers.forEach((f) => {
    const target = f.press ? F.upAngle : F.restAngle, rate = (f.press ? F.swingUp : F.swingDown) * dt;
    let da = target - f.a; da = da > rate ? rate : da < -rate ? -rate : da;
    f.a += da; f.omega = da / dt;
  });
}
function flipperTip(f) { return [f.x + f.s * Math.cos(f.a) * f.len, f.y + Math.sin(f.a) * f.len]; }

function onRamp(b, rp) {
  b.st = 'ramp'; b.rp = rp; b.rt = 0; b.rox = b.x - rp.ex; b.roy = b.y - rp.ey; b.lastRamp = rp.id; shotHit(rp.id, b); SFX.hum(); vibrate(15);
  burst(rp.ex, rp.ey, PAL.teal, 12, 220);
}
function onRail(rp, t) {                              // point on the wire ramp, t = 0 to 1 by distance
  const f = clamp(t, 0, 1) * (rp.path.length - 1), i = Math.min(rp.path.length - 2, Math.floor(f)), a = rp.path[i], b = rp.path[i + 1], k = f - i;
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), i };
}

function stepBall(b, dt) {
  if (b.st === 'held') { b.t -= dt; b.x = CONFIG.launch.x; b.y = CONFIG.launch.y; if (b.t <= 0) launchBall(b); return; }
  if (b.st === 'ramp') {
    b.rt += dt / b.rp.dur; const t = Math.min(1, b.rt), p = onRail(b.rp, t + 0.11 * Math.sin(TAU * t) * (1 - t));   // quick up the side, slowing over the top
    const k = Math.max(0, 1 - b.rt / 0.08);   // ease from where it was caught onto the wires
    b.lift = p.z; b.ri = p.i; b.x = p.x + b.rox * k; b.y = p.y + p.z + b.roy * k;
    if (b.rt >= 1) { b.lift = 0; b.st = 'play'; b.vx = b.rp.vx; b.vy = b.rp.vy; b.cool = 0.4; SFX.eject(); }
    return;
  }
  if (b.st === 'scoop') {
    b.t -= dt; b.x = b.scoop.x; b.y = b.scoop.y;
    if (b.t <= 0) { b.st = 'play'; b.vx = b.scoop.evx + rand(-40, 40); b.vy = b.scoop.evy; b.cool = 0.5; SFX.eject(); burst(b.x, b.y, PAL.gold, 12, 220); vibrate(15); }
    return;
  }
  // free ball
  b.cool -= dt;
  b.vy += GRAV * dt;
  const drag = 1 - CONFIG.physics.airDrag * dt; b.vx *= drag; b.vy *= drag;
  let sp = Math.hypot(b.vx, b.vy); if (sp > CONFIG.physics.maxSpeed) { const k = CONFIG.physics.maxSpeed / sp; b.vx *= k; b.vy *= k; sp = CONFIG.physics.maxSpeed; }
  b.x += b.vx * dt; b.y += b.vy * dt;

  for (let i = 0; i < segs.length; i++) {                      // walls, arch, guides
    const s = segs[i]; if (s.oneWay && b.vy < 0) continue;
    const power = s.kick ? CONFIG.sling.tire[Math.min(b.slings, CONFIG.sling.tire.length - 1)] : 1;
    const imp = collideSeg(b, s.ax, s.ay, s.bx, s.by, 0, 0, s.e * power, null);
    if (imp) {
      if (s.kick && power > 0 && imp > s.minImpact) { b.slings++; b.vx += b._nx * s.kick * power; b.vy += b._ny * s.kick * power; s.glow = Math.max(s.glow, power); addScore(SC.sling); SFX.sling(); vibrate(10); burst(b.x, b.y, PAL.gold, 5, 150); }
      else if (imp > 250) { SFX.wall(imp); }
    }
  }
  for (let i = 0; i < flippers.length; i++) {                  // flippers: swing speed transfers to the ball
    const f = flippers[i], tip = flipperTip(f);
    if (collideSeg(b, f.x, f.y, tip[0], tip[1], CONFIG.flipper.baseRadius, CONFIG.flipper.tipRadius, CONFIG.flipper.bounce, f) && f.press) b.slings = 0;
  }
  for (let i = 0; i < bumpers.length; i++) {
    const bm = bumpers[i];
    if (collideCircle(b, bm.x, bm.y, bm.r, 0.8, CONFIG.bumper.kick, CONFIG.bumper.minOut)) {
      bm.flash = 1;
      addScore(SC.bumper * (G.alicornT > 0 ? 2 : 1) * (G.wizardT > 0 ? 3 : 1), bm.x, bm.y - bm.r - 4, false, BUMPER_COLORS[bm.ci]);
      burst(b.x, b.y, '#FFE9A8', 5, 180);
      SFX.bumper(); vibrate(12); shake(0.12);
      G.bumperHits++;
      if (G.bumperHits >= MD.bumperHitsForNeverseen) startNeverseen();
    }
  }
  for (let i = 0; i < crystals.length; i++) { const c = crystals[i]; if (collideCircle(b, c.x, c.y, c.r, 0.6, 60, 0)) hitCrystal(c); }
  for (let i = 0; i < orbs.length; i++) { const o = orbs[i]; if (collideCircle(b, o.x, o.y, o.r, 0.7, 40, 0)) hitOrb(o); }

  if (b.y < 420) b.slings = 0;                                 // back up the table: the slingshots are fresh again

  // spinner (sensor): the faster you pass, the more it spins
  const sdx = b.x - spinner.x, sdy = b.y - spinner.y;
  if (sdx * sdx + sdy * sdy < spinner.r * spinner.r) {
    if (!b.inSpin) { b.inSpin = true; spinner.w = Math.min(45, spinner.w + Math.abs(b.vy) * CONFIG.spinner.spinPerSpeed); b.vy *= 0.97; }
  } else b.inSpin = false;

  // ramps (sensors; need an upward shot)
  if (b.cool <= 0) {
    for (const k in ramps) { const rp = ramps[k], dx = b.x - rp.ex, dy = b.y - rp.ey; if (dx * dx + dy * dy < rp.r * rp.r && b.vy < -120) { onRamp(b, rp); return; } }
    for (const k in scoops) {
      const sc = scoops[k], dx = b.x - sc.x, dy = b.y - sc.y;
      if (dx * dx + dy * dy < sc.r * sc.r) {
        if (k === 'swan') { b.st = 'scoop'; b.scoop = sc; b.t = 1.0; shotHit('swan', b); SFX.scoop(); burst(sc.x, sc.y, PAL.silver, 14, 200); if (!G.nev && G.wizardT <= 0) swanAward(); return; }
        // tower
        if (G.nev || G.wizardT > 0 || G.multiball) { b.st = 'scoop'; b.scoop = sc; b.t = 0.7; shotHit('tower', b); SFX.scoop(); return; }
        towerLock(b); return;
      }
    }
  }

  // launch lane: re-launch if the ball ever settles there
  if (b.x > 362 && b.y > 300) {
    if (Math.hypot(b.vx, b.vy) < 70) { b.idle += dt; if (b.idle > CONFIG.launch.settleTime) { b.st = 'held'; b.t = 0.35; b.x = CONFIG.launch.x; b.y = CONFIG.launch.y; b.vx = b.vy = 0; b.idle = 0; } } else b.idle = 0;
  } else b.idle = 0;
  // anti-stall: a ball that stops mid table (not on a flipper) gets a nudge
  // go by position rather than speed, so a ball jittering in a tight spot is freed too. By the flippers, holding one up
  // pauses the count (that is a cradle) but tapping does not restart it.
  if (b.x > 362 || Math.hypot(b.x - b.ax, b.y - b.ay) > 6) { b.ax = b.x; b.ay = b.y; b.stuck = 0; }
  else if (b.y < 600) { b.stuck += dt; if (b.stuck > 0.6) { b.vx = (b.x < 200 ? 1 : -1) * rand(60, 200); b.vy = -260; b.stuck = 0; } }
  else if (!flippers[0].press && !flippers[1].press) { b.stuck += dt; if (b.stuck > 0.5) { b.vx = (b.x < 200 ? 1 : -1) * rand(110, 170); b.vy = -60; b.stuck = 0; } }
}

function ballVsBall() {
  const bs = G.balls;
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], c = bs[j]; if (a.st !== 'play' || c.st !== 'play') continue;
    const dx = c.x - a.x, dy = c.y - a.y, d2 = dx * dx + dy * dy, min = BR * 2;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d, ov = (min - d) / 2;
    a.x -= nx * ov; a.y -= ny * ov; c.x += nx * ov; c.y += ny * ov;
    const rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny; if (rv >= 0) continue;
    const j2 = -(1 + CONFIG.physics.ballBounce) * rv / 2;
    a.vx -= j2 * nx; a.vy -= j2 * ny; c.vx += j2 * nx; c.vy += j2 * ny;
  }
}

function stepWorld(dt) {
  G.time += dt;
  updateFlippers(dt);
  for (let i = G.balls.length - 1; i >= 0; i--) {
    const b = G.balls[i]; stepBall(b, dt);
    if (b.st === 'play' && (b.y > H + 14 || b.x < -20 || b.x > W + 20 || b.y < -40)) ballDrained(b);
  }
  if (G.balls.length > 1) ballVsBall();
  // spinner angle and counted spins
  if (spinner.w > 0.2) { spinner.angle += spinner.w * dt; G.spinAcc += spinner.w * dt; spinner.w *= 1 - CONFIG.spinner.friction * dt; while (G.spinAcc >= TAU) { G.spinAcc -= TAU; spinCounted(); } } else spinner.w = 0;
}

/* Slower, frame-rate-bound rule timers (modes, decay) */
function updateRules(dt) {
  if (G.saveT > 0) G.saveT -= dt;
  if (G.alicornT > 0) { G.alicornT -= dt; if (G.alicornT <= 0) { G.alicornT = 0; addScore(SC.alicornEnd, 200, 380, true); callout('ALICORN BONUS ENDS', '', PAL.silver, 0); } }
  if (G.wizardT > 0) { G.wizardT -= dt; if (G.wizardT <= 0) endWizard(); }
  if (G.nev) { G.nev.t -= dt; G.nev.pot = SC.neverseenPot * (0.25 + 0.75 * clamp(G.nev.t / MD.neverseenTime, 0, 1)); if (G.nev.t <= 0) endNeverseen(false); }
  G.dark += ((G.nev ? 1 : 0) - G.dark) * Math.min(1, dt * 3);
  if (!G.wizardT && !G.nev && !G.multiball && MODE_KEYS.every((k) => G.modes[k])) startWizard();
  if (G.overT > 0) { G.overT -= dt; if (G.overT <= 0) gameOver(); }
}

/* ===================================================================
   7. Rendering
   =================================================================== */
const canvas = $('table'), vctx = canvas.getContext('2d');                 // visible canvas: receives the perspective warp
const scene = document.createElement('canvas'), ctx = scene.getContext('2d');   // flat top-down render
const PERSP = { top: 0.8 };   // far end of the table is 80% as wide as the near end (2.5D tilt)
const ART = window.LCArt, INK = ART.INK, dmd = ART.makeDmd($('dmd'));
const flashers = [{ x: 30, y: 44 }, { x: 370, y: 44 }];
const lampLevel = {};         // current brightness of every playfield insert
let bg = null, overlay = null, walls = null, pxScale = 1, cssK = 1;
const glowCache = {}, userImg = {};

// Optional artwork: drop PNG/JPG files into assets/ and they load automatically.
['backdrop.png', 'backdrop.jpg', 'ball.png'].forEach((f) => {
  const im = new Image(); im.onload = () => { userImg[f.replace(/\.\w+$/, '')] = im; buildBackground(); }; im.src = 'assets/' + f;
});

function glowSprite(color) {
  if (glowCache[color]) return glowCache[color];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, color); rg.addColorStop(0.35, color + '88'); rg.addColorStop(1, color + '00');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64); return (glowCache[color] = c);
}
function glow(x, y, r, color, a) { ctx.globalAlpha = clamp(a, 0, 1); ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; }
let ballSprite = null;
function makeBallSprite() {
  const s = 96, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  g.beginPath(); g.arc(48, 48, 46, 0, TAU); g.clip();
  if (userImg.ball) { g.drawImage(userImg.ball, 0, 0, s, s); return c; }
  // polished steel: bright room above, a dark horizon, the printed playfield reflected below
  const base = g.createLinearGradient(0, 0, 0, s); [[0, '#8E9096'], [0.2, '#FFFFFF'], [0.44, '#C5C7CA'], [0.5, '#2A2A2E'], [0.6, '#55514E'], [0.8, '#B98C5E'], [1, '#3A2A22']].forEach((q) => base.addColorStop(q[0], q[1]));
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  g.fillStyle = 'rgba(29,69,133,.55)'; g.beginPath(); g.ellipse(48, 70, 34, 12, 0, 0, TAU); g.fill();
  const rim = g.createRadialGradient(42, 40, 20, 48, 48, 46); rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(0.75, 'rgba(0,0,0,.08)'); rim.addColorStop(1, 'rgba(0,0,0,.8)'); g.fillStyle = rim; g.fillRect(0, 0, s, s);
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(34, 25, 11, 6, -0.5, 0, TAU); g.fill();
  return c;
}

// Everything that never moves is painted once: bg goes under the ball, overlay above it, walls outside the table.
function layer(paint) { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const g = c.getContext('2d'); g.setTransform(pxScale, 0, 0, pxScale, 0, 0); paint(g); return c; }
function buildBackground() {
  if (!canvas.width) return;
  const T = { arch: ARCH, orbs, flashers, ramps: [ramps.rampL, ramps.rampR], backdrop: userImg.backdrop };
  bg = layer((g) => ART.base(g, T)); overlay = layer((g) => ART.over(g, T));
  walls = layer((g) => [0, 1].forEach((i) => {                               // inside of the cabinet, seen past the edge of the playfield
    const X = (x) => (i ? W - x : x), e = W * (1 - PERSP.top) / 2;
    const w = g.createLinearGradient(X(0), 0, X(e), 0); w.addColorStop(0, '#2E1A40'); w.addColorStop(0.7, '#170D24'); w.addColorStop(1, '#0C0705');
    ART.poly(g, [[X(0), 0], [X(e), 0], [X(0), H]], w); ART.line(g, [[X(e - 3), 0], [X(-3), H]], '#15110F', 6); ART.line(g, [[X(e - 3.5), 0], [X(-3.5), H]], '#C9C5BB', 2.6);
  }));
  ballSprite = makeBallSprite(); INSERT_KEYS.forEach((k) => (lampLevel[k] = 0)); paintGlass();
}
const INSERT_KEYS = ART.INSERTS.map((q) => q.id);
// The backglass sits behind the title and game-over panels.
function paintGlass() {
  ['glassTitle', 'glassOver'].forEach((id) => {
    const c = $(id), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    const d = Math.min(window.devicePixelRatio || 1, 2), k = w / 400; c.width = w * d; c.height = h * d;
    const g = c.getContext('2d'); g.setTransform(k * d, 0, 0, k * d, 0, 0); ART.backglass(g, h / k); if (id === 'glassTitle') ART.backglassTitle(g, h / k);
  });
  const c = $('plaqueArt'), w = c.clientWidth, h = c.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2); if (!w || !h) return;
  c.width = w * d; c.height = h * d; let g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.translate(20, 20); ART.plaque(g, w - 40, h - 40);
  document.querySelectorAll('#overModes canvas').forEach((m, i) => { g = m.getContext('2d'); g.setTransform(2.6, 0, 0, 2.6, 0, 0); g.clearRect(0, 0, 60, 60); ART.modeGem(g, i, G.modes[MODE_KEYS[i]]); });
}

/* ----- dynamic hardware. Light comes from the upper left, so shadows fall down and right ----- */
function castShadow(x, y, rx, ry, a) { ctx.fillStyle = 'rgba(0,0,0,' + (a || 0.38) + ')'; ctx.beginPath(); ctx.ellipse(x + 5, y + 8, rx, ry, 0, 0, TAU); ctx.fill(); }
const blink = (hz, ph) => (R.reduced ? 1 : Math.sin(G.time * hz * TAU + (ph || 0)) > 0 ? 1 : 0);

// What each lamp in the playfield should be doing right now
function lampTarget(id, i) {
  if (G.beam > 0.01 || G.wizardT > 0) return R.reduced ? 1 : (Math.floor(G.time * 12) + i) % 3 === 0 ? 1 : 0.1;       // light show: a chase around the table
  if (G.phase === 'title' || G.phase === 'over') return Math.floor(G.time * 3 + i) % 4 === 0 ? 1 : 0;
  if (id in G.modes) return G.modes[id] ? 1 : (id === 'neverseen' && G.nev) || (id === 'alicorn' && G.alicornT > 0) || (id === 'foxfire' && G.locked > 0) ? blink(2) : 0;
  if (id[0] === 'x') return G.mult >= +id[1] ? 1 : 0;
  if (id === 'again') return G.saveT > 0 ? blink(G.saveT < 2 ? 5 : 2) : 0;
  if (id === 'keeper') return 0;
  if (G.nev) return G.nev.lit.indexOf(id) >= 0 ? blink(5) : 0;
  return id === 'swan' ? 0.5 : id === 'tower' ? (G.locked ? blink(1.5) : 0.8) : G.multiball ? blink(4) : blink(1, i);
}
function drawInserts(dt) {
  ART.INSERTS.forEach((q, i) => {
    const t = lampTarget(q.id, i), v = lampLevel[q.id] = lerp(lampLevel[q.id] || 0, t, Math.min(1, dt * 16));      // filament bulbs warm up and fade
    if (v < 0.02) return; ART.insert(ctx, q, v);
    ctx.globalCompositeOperation = 'lighter'; glow(q.x, q.y, q.r * 2.3, ART.HUES[q.hue][1], v * 0.38); ctx.globalCompositeOperation = 'source-over';
  });
}
function drawCrystal(c) {                           // moulded gem on a steel post, a bulb inside
  const lit = c.lit || G.wizardT > 0, s = 11, x = c.x, y = c.y - 4, P = (a) => a.map((p) => [x + p[0] * s, y + p[1] * s]);
  castShadow(c.x, c.y + 6, 11, 6, 0.45);
  ART.disc(ctx, c.x, c.y + 8, 9, ART.steel(ctx, c.x - 9, c.y, c.x + 9, c.y + 14), 1.2);
  if (lit) glow(x, y, 32 + c.flash * 14, '#FFD75E', 0.65);
  const q = lit ? ['#FFFBE0', '#FFE27A', '#F2A92E'] : ['#6FB9B4', '#2C817F', '#15494F'];
  ART.poly(ctx, P([[0, -1.35], [0.9, -0.35], [0.9, 0.45], [0, 1.25], [-0.9, 0.45], [-0.9, -0.35]]), q[1]);
  ART.poly(ctx, P([[0, -1.35], [0.4, -0.3], [-0.4, -0.3], [-0.9, -0.35]]), q[0]); ART.poly(ctx, P([[0.4, -0.3], [0.9, -0.35], [0.9, 0.45], [0, 1.25], [0.4, 0.4]]), q[2]);
  ART.poly(ctx, P([[-0.4, -0.3], [0.4, -0.3], [0.4, 0.4], [-0.4, 0.4]]), lit ? '#FFFFF4' : '#3F9A96');
  ART.poly(ctx, P([[0, -1.35], [0.9, -0.35], [0.9, 0.45], [0, 1.25], [-0.9, 0.45], [-0.9, -0.35]]), null, 1.8);
  if (c.flash > 0.05) glow(x, y, 26, '#FFFFFF', c.flash);
}
function drawBumper(b, i) {                         // pop bumper: skirt, steel ring that slams down on a hit, printed cap
  const col = BUMPER_COLORS[b.ci], r = b.r, ty = b.y - 9, hit = b.flash, on = 0.35 + 0.65 * Math.max(hit, G.dark > 0.3 ? 0 : 0.35);
  castShadow(b.x, b.y, r + 5, r + 1, 0.5);
  ART.disc(ctx, b.x, b.y, r + 2, '#EFE6CF', 1.6); ART.disc(ctx, b.x, b.y, r - 3, '#C9BB9C', 1);
  const ry = b.y - 5 + hit * 5; ctx.beginPath(); ctx.arc(b.x, ry, r, 0, TAU); ctx.strokeStyle = INK.key; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = ART.steel(ctx, b.x - r, ry - r, b.x + r, ry + r); ctx.lineWidth = 3.4; ctx.stroke();
  glow(b.x, ty, r * (1.5 + hit), '#FFE9B0', on * 0.6);
  // cap: scalloped edge, eight printed petals, bulb glowing through the middle
  ctx.beginPath(); for (let k = 0; k <= 60; k++) { const a = k / 60 * TAU, d = r - 2 + 1.6 * Math.cos(a * 12); ctx.lineTo(b.x + Math.cos(a) * d, ty + Math.sin(a) * d); } ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = INK.key; ctx.lineWidth = 1.8; ctx.stroke();
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + i * 0.4; ART.poly(ctx, [[b.x + Math.cos(a) * 8, ty + Math.sin(a) * 8], [b.x + Math.cos(a - 0.2) * 13, ty + Math.sin(a - 0.2) * 13], [b.x + Math.cos(a) * 18, ty + Math.sin(a) * 18], [b.x + Math.cos(a + 0.2) * 13, ty + Math.sin(a + 0.2) * 13]], INK.cream, 0.8); }
  ART.disc(ctx, b.x, ty, 7.5, INK.cream, 1.4); ART.label(ctx, '100', b.x, ty + 3, 8.5, INK.key);
  glow(b.x, ty, r * 1.1, '#FFF1C4', on * 0.55); if (hit > 0.05) glow(b.x, ty, r * 1.7, '#FFFFFF', hit * 0.75);
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.ellipse(b.x - 8, ty - 11, 7, 2.8, -0.55, 0, TAU); ctx.fill();
}
const ORB_INK = ['#B3245F', '#17877F', '#6B3FA8', '#2B5AA8'];
function drawOrb(o, i) {                            // ability target: a rubber-ringed post with a lamp cap
  castShadow(o.x, o.y, o.r + 2, o.r, 0.45);
  ART.disc(ctx, o.x, o.y, o.r + 1, '#F4EFE2', 1.6); ART.disc(ctx, o.x, o.y, o.r - 2, '#B9B2A2', 0.8);
  const y = o.y - 5; if (o.lit) glow(o.x, y, 30 + o.flash * 10, '#FFE9A8', 0.7);
  ART.disc(ctx, o.x, y, o.r - 1, o.lit ? '#FFE98F' : ORB_INK[i], 1.6); ART.disc(ctx, o.x, y, o.r - 4, null, 1, o.lit ? INK.red : INK.cream);
  ART.label(ctx, o.ch.toUpperCase(), o.x, y + 3.2, 9, o.lit ? INK.key : INK.cream);
  ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.ellipse(o.x - 3, y - 5, 3.4, 1.5, -0.5, 0, TAU); ctx.fill();
  if (o.flash > 0.05) glow(o.x, y, 20, '#FFFFFF', o.flash * 0.8);
}
function drawSpinner() {                            // a steel plate hung on a wire, flipping end over end
  const s = spinner, c = Math.cos(s.angle), h = Math.max(1, Math.abs(c) * 12), front = c > 0;
  castShadow(s.x, s.y + 4, 17, 3, 0.4);
  ART.line(ctx, [[s.x - 20, s.y + 5], [s.x - 20, s.y], [s.x + 20, s.y], [s.x + 20, s.y + 5]], INK.key, 3.6); ART.line(ctx, [[s.x - 20, s.y + 5], [s.x - 20, s.y], [s.x + 20, s.y], [s.x + 20, s.y + 5]], '#CFCBC1', 1.8);
  ART.poly(ctx, [[s.x - 15, s.y - h], [s.x + 15, s.y - h], [s.x + 15, s.y + h], [s.x - 15, s.y + h]], front ? INK.cream : INK.red, 1.5);
  ctx.save(); ctx.translate(s.x, s.y); ctx.scale(1, h / 12); if (front) { ART.poly(ctx, [[-10, 7], [-6, -3], [4, -9], [11, -8], [5, -4], [9, -2], [3, 1], [6, 4], [-2, 5]], INK.blue, 1); } else ART.disc(ctx, 0, 0, 7, INK.yellow, 1.2); ctx.restore();
  if (G.alicornT > 0) glow(s.x, s.y, 36, '#BFE4FF', 0.35 + 0.35 * blink(4));
}
function drawScoops() {
  const sw = scoops.swan, x = scoops.tower.x, y = scoops.tower.y;
  // Black Swan: a cut-out in the playfield with a pressed-steel lip
  ART.disc(ctx, sw.x + 2, sw.y + 4, sw.r + 4, 'rgba(0,0,0,.4)'); ART.disc(ctx, sw.x, sw.y, sw.r + 4, ART.steel(ctx, sw.x - 20, sw.y - 20, sw.x + 20, sw.y + 20), 1.6);
  const pit = ctx.createLinearGradient(0, sw.y - sw.r, 0, sw.y + sw.r); pit.addColorStop(0, '#000'); pit.addColorStop(0.6, '#0B0807'); pit.addColorStop(1, '#4A2E18'); ART.disc(ctx, sw.x, sw.y, sw.r - 0.5, pit, 1.4);
  ART.screw(ctx, sw.x - 14, sw.y - 14, 2, 0.5); ART.screw(ctx, sw.x + 14, sw.y + 14, 2, 1.8); ART.screw(ctx, sw.x + 14, sw.y - 14, 2, 1); 
  // Foxfire: a hand-painted moulded tower, one window per locked ball
  castShadow(x + 4, y + 18, 27, 10, 0.5);
  ART.poly(ctx, [[x + 17, y + 24], [x + 26, y + 17], [x + 26, y - 27], [x + 17, y - 22]], '#6E7890', 1.6);
  ART.poly(ctx, [[x - 18, y - 22], [x + 17, y - 22], [x + 17, y + 24], [x - 18, y + 24]], '#D6DCE2', 1.8);
  ctx.strokeStyle = 'rgba(40,46,80,.45)'; ctx.lineWidth = 0.9; for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) ctx.strokeRect(x - 18 + c * 12 + (r % 2 ? 5 : 0), y - 22 + r * 9.2, Math.min(12, x + 17 - (x - 18 + c * 12 + (r % 2 ? 5 : 0))), 9.2);
  ART.poly(ctx, [[x + 1, y - 60], [x + 30, y - 28], [x + 19, y - 21]], '#3A1C66', 1.6); ART.poly(ctx, [[x - 22, y - 21], [x + 1, y - 60], [x + 19, y - 21]], '#7A48B8', 1.8); ART.poly(ctx, [[x - 17, y - 23], [x, y - 54], [x - 6, y - 23]], '#C9A2F0');
  ART.line(ctx, [[x + 1, y - 60], [x + 1, y - 73]], INK.key, 1.6); ART.poly(ctx, [[x + 1, y - 73], [x + 13, y - 69], [x + 1, y - 65]], INK.yellow, 1.2);
  for (let i = 0; i < 3; i++) { const on = i < G.locked || (G.multiball && blink(5, i * 2)), wx = x - 11 + i * 10.5; ART.poly(ctx, [[wx - 3, y - 8], [wx - 3, y - 14], [wx, y - 18], [wx + 3, y - 14], [wx + 3, y - 8]], on ? '#FFE98F' : '#33291F', 1.2); if (on) glow(wx, y - 12, 13, '#FFD75E', 0.8); }
  ctx.beginPath(); ctx.moveTo(x - 13, y + 24); ctx.lineTo(x - 13, y + 5); ctx.arc(x, y + 5, 13, Math.PI, TAU); ctx.lineTo(x + 13, y + 24); ctx.closePath(); ctx.fillStyle = '#0D0907'; ctx.fill(); ctx.strokeStyle = INK.key; ctx.lineWidth = 3.6; ctx.stroke(); ctx.strokeStyle = INK.yellow; ctx.lineWidth = 1.6; ctx.stroke();
}
function flipperPath(f, k) {
  const tip = flipperTip(f), dx = tip[0] - f.x, dy = tip[1] - f.y, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l, r0 = CONFIG.flipper.baseRadius + k, r1 = CONFIG.flipper.tipRadius + k, ang = Math.atan2(dy, dx);
  ctx.beginPath(); ctx.moveTo(f.x + nx * r0, f.y + ny * r0); ctx.lineTo(tip[0] + nx * r1, tip[1] + ny * r1);
  ctx.arc(tip[0], tip[1], r1, ang + Math.PI / 2, ang - Math.PI / 2, true); ctx.lineTo(f.x - nx * r0, f.y - ny * r0); ctx.arc(f.x, f.y, r0, ang - Math.PI / 2, ang + Math.PI / 2, true); ctx.closePath();
}
function drawFlipper(f) {                           // moulded bat with a red rubber sleeve
  const fill = (k, c, oy, ox) => { ctx.save(); ctx.translate(ox || 0, oy || 0); flipperPath(f, k); ctx.fillStyle = c; ctx.fill(); ctx.restore(); };
  fill(1, 'rgba(0,0,0,.5)', 11, 6); fill(1, INK.key, 4); fill(0.2, '#4C0E33', 3); fill(1, INK.key); fill(0, '#B3245F'); fill(-1.4, '#D9508A', -0.6);
  fill(-2.6, INK.key); fill(-3.3, '#FFF8E4'); const tip = flipperTip(f), M = (t) => [lerp(f.x, tip[0], t), lerp(f.y, tip[1], t)];
  ART.line(ctx, [M(0.26), M(0.86)], '#D9CBA6', 2.2, 0, 1); ART.line(ctx, [M(0.26), M(0.86)], '#FFFFFF', 1.4, 0, -0.8);
  ART.disc(ctx, f.x, f.y, 6, INK.yellow, 1.3); ART.screw(ctx, f.x, f.y, 3, f.a + 0.7);
}
function drawBall(b) {
  if (b.st === 'scoop') return;
  const r = BR * (b.st === 'ramp' ? 1.12 : 1), lift = b.lift || 0, n = b.trail.length;
  if (!R.reduced) for (let i = Math.max(0, n - 4); i < n - 1; i++) { ctx.globalAlpha = 0.09 * (i - n + 5); ctx.drawImage(ballSprite, b.trail[i][0] - r, b.trail[i][1] - lift - r, r * 2, r * 2); }   // motion smear
  ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(b.x + 4 + lift * 0.7, b.y + 6 + lift, r * 1.05, r * 0.9, 0, 0, TAU); ctx.fill();
  ART.disc(ctx, b.x, b.y - lift, r + 0.6, INK.key); ctx.drawImage(ballSprite, b.x - r, b.y - lift - r, r * 2, r * 2);
}
// The ball rides inside the wires: put the guard wires, and any track that passes above, back over it.
function caged(b) {
  const own = b.rp.path, i = b.ri || 0, y = b.y - b.lift; ctx.save(); ctx.beginPath(); ctx.arc(b.x, y, BR * 1.12 + 1.5, 0, TAU); ctx.clip();
  ART.railGuards(ctx, own, Math.max(0, i - 6), Math.min(own.length - 1, i + 7), b.rp.metal);
  [ramps.rampR, ramps.rampL].forEach((rp) => {
    const P = rp.path; if (rp.path !== own && rp.id === 'rampR') return; let s = -1;
    for (let k = rp.path === own ? i + 20 : 0; k <= P.length; k++) { const near = k < P.length && Math.hypot(P[k].x - b.x, P[k].y - y) < 24; if (near && s < 0) s = k; if (!near && s >= 0) { ART.rail(ctx, P, s, k - 1, rp.metal); s = -1; } }
  });
  ctx.restore();
}
// Cut-glass lamps clipped along each ramp: a slow chase up the wire, and a flare as the ball goes by
function drawRailLamps(dt) {
  [ramps.rampR, ramps.rampL].forEach((rp) => {
    const L = rp.lamps || (rp.lamps = ART.railLamps(rp).map((q) => Object.assign({ v: 0 }, q))), n = L.length, hot = G.nev && G.nev.lit.indexOf(rp.id) >= 0, ball = G.balls.filter((b) => b.st === 'ramp' && b.rp === rp);
    L.forEach((q, i) => {
      const ph = ((G.time * (hot || G.multiball ? 1.6 : 0.45) - i / n) % 1 + 1) % 1, want = R.reduced ? 0.4 : ph < 0.16 ? (hot || G.multiball ? 1 : 0.65) : 0;
      q.v = ball.some((b) => Math.abs((b.ri || 0) - q.i) < 6) || G.beam > 0.05 ? 1 : lerp(q.v, want, Math.min(1, dt * 7)); ART.railLamp(ctx, q, rp.metal, q.v); if (q.v > 0.12) glow(q.x, q.y, 13, rp.metal === 'brass' ? '#E9B8FF' : '#A9F6EA', q.v * 0.6);
    });
  });
}
function drawParticles(dt) {                        // short sparks off the hardware
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life += dt; if (p.life >= p.max) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; ctx.globalAlpha = 1 - p.life / p.max;
    ctx.strokeStyle = p.c; ctx.lineWidth = p.s; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/* ----- plunger: draws back while the ball waits, then snaps ----- */
const plunger = { y: 0 };
function drawPlunger(dt) {
  const held = G.balls.find((b) => b.st === 'held'), want = held ? 20 * clamp(1 - held.t / CONFIG.launch.delay, 0, 1) : 0;
  plunger.y = held ? want : lerp(plunger.y, 0, Math.min(1, dt * 40));
  const x = CONFIG.launch.x, y = 697 + plunger.y, bot = 752;
  ART.poly(ctx, [[364, 710], [391, 710], [391, H], [364, H]], '#1B1512'); ART.line(ctx, [[x, y + 3], [x, bot]], INK.key, 6); ART.line(ctx, [[x, y + 3], [x, bot]], '#D4D0C6', 3.4);
  const c = [], n = 9, y0 = y + 10; for (let i = 0; i <= n * 2; i++) c.push([x + (i % 2 ? 7 : -7), y0 + (bot - y0) * i / (n * 2)]);
  ART.line(ctx, c, INK.key, 3.4); ART.line(ctx, c, '#B9B5AC', 1.7);
  ART.poly(ctx, [[x - 6, y], [x + 6, y], [x + 7, y + 8], [x - 7, y + 8]], '#E9E2D0', 1.4);
}
/* ----- launch gate: a sprung wire that swings open for a rising ball, then shuts ----- */
const gate = { t: 0 };
function drawGate(dt) {
  const want = G.balls.some((b) => b.st === 'held' || (b.st === 'play' && b.x > 360 && b.y > 240 && b.vy < 0)) ? 1 : 0;
  gate.t += (want - gate.t) * Math.min(1, dt * 12);
  const px = 362, py = 252, a = lerp(-0.7137, -1.5, gate.t), e = [px + Math.cos(a) * 40, py + Math.sin(a) * 40], p = [[px, py], e];
  ART.line(ctx, p, 'rgba(0,0,0,.4)', 5, 4, 7); ART.line(ctx, p, INK.key, 5.4); ART.line(ctx, p, '#B9B5AC', 3.2); ART.line(ctx, p, '#fff', 1, -0.6, -0.8);
  ART.disc(ctx, px, py, 6, INK.yellow, 1.4); ART.screw(ctx, px, py, 2.6, a);
}

/* ----- perspective: the flat scene is drawn onto the visible canvas in thin strips that narrow toward the far end ----- */
function warp() {
  const vw = canvas.width, vh = canvas.height, sw = scene.width, sh = scene.height, a = PERSP.top, norm = a + (1 - a) / 2, n = Math.max(60, Math.ceil(vh / 4));
  const nu = (t) => (a * t + (1 - a) * t * t / 2) / norm;
  vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.clearRect(0, 0, vw, vh);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, dw = vw * (a + (1 - a) * (t0 + t1) / 2), dy = nu(t0) * vh;
    vctx.drawImage(scene, 0, t0 * sh, sw, (t1 - t0) * sh, (vw - dw) / 2, dy, dw, nu(t1) * vh - dy + 0.7);
  }
  if (walls) vctx.drawImage(walls, 0, 0);
}

/* ----- dot-matrix display: score, status line, call-outs, attract mode ----- */
function drawDmd() {
  dmd.clear();
  if (call) {
    const t = call.t, sub = call.sub ? dmd.wrap(call.sub, 21).slice(0, 2) : [], n = call.text.length, main = n > 21 ? dmd.wrap(call.text, 21) : [call.text], big = n <= 10 ? 2 : 1, tall = main.length > 1 ? 1 : 2;
    const mh = main.length * (7 * tall + 1), y0 = Math.max(0, Math.floor((32 - mh - sub.length * 8 - (sub.length ? 1 : 0)) / 2));
    main.forEach((s, i) => dmd.text(s, 64, y0 + i * 8, big, tall, 1)); sub.forEach((s, i) => dmd.text(s, 64, y0 + mh + 1 + i * 8, 1, 1, 1));
    if (!R.reduced) { if (t < 0.08 || (t > 0.16 && t < 0.24)) dmd.invert(); }
  } else if (G.phase === 'title' || G.phase === 'over') {
    const p = Math.floor(performance.now() / 2600) % 3;
    if (G.phase === 'over' && p !== 1) { dmd.text('GAME OVER', 64, 2, 2, 2, 1); dmd.text(fmt(G.score), 64, 22, 1, 1, 1); }
    else if (p === 0) { dmd.text('LOST CITIES', 64, 2, 1, 2, 1); dmd.text('PINBALL', 64, 21, 1, 1, 1); }
    else if (p === 1) { dmd.text('HIGH SCORE', 64, 2, 1, 1, 1); dmd.text(fmt(G.best), 64, 13, 2, 2, 1); }
    else { dmd.text('PRESS', 64, 1, 2, 2, 1); dmd.text('START', 64, 17, 2, 2, 1); }
  } else {
    const s = fmt(G.display), wide = s.length <= 10 ? 2 : 1; let line = null, frac = 0;
    if (G.nev) { line = 'POT ' + fmt(G.nev.pot); frac = G.nev.t / MD.neverseenTime; } else if (G.wizardT > 0) { line = 'KEEPER OF LOST CITIES'; frac = G.wizardT / MD.wizardTime; } else if (G.alicornT > 0) { line = 'ALICORN BONUS'; frac = G.alicornT / MD.alicornTime; } else if (G.multiball) line = 'MULTIBALL';
    dmd.text(s, 64, line && frac ? 0 : 4, wide, 2, 1);
    if (line) { dmd.text(line, 64, frac ? 17 : 24, 1, 1, 1); for (let i = 0; i < 128 && frac; i++) for (let y = 28; y < 31; y++) dmd.dot(i, y, i < 128 * frac ? 2 : 1); }      // time left as a shrinking bar
    else {
      dmd.text('BALL ' + G.ballNo, 1, 24, 1, 1, 0); dmd.text(G.mult + 'X', 64, 24, 1, 1, 1, G.mult > 1 ? 2 : 1);
      for (let i = 0; i < G.ballsLeft; i++) [[1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [1, 4], [2, 4], [3, 4]].forEach((d) => dmd.dot(122 - i * 7 + d[0], 25 + d[1], 2));
    }
  }
  dmd.flush();
}

function draw(dt) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  const sh = G.shake, sx = sh > 0.02 ? rand(-1, 1) * 4 * sh : 0, sy = sh > 0.02 ? rand(-1, 1) * 4 * sh : 0;
  ctx.fillStyle = INK.key; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (bg) ctx.drawImage(bg, sx * pxScale, sy * pxScale);
  ctx.setTransform(pxScale, 0, 0, pxScale, sx * pxScale, sy * pxScale);
  // Neverseen: the general illumination cuts out and only lamps stay lit
  if (G.dark > 0.01) { ctx.globalAlpha = 0.68 * G.dark; ctx.fillStyle = '#0A0B1C'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  drawInserts(dt);
  crystals.forEach((c) => { c.flash = Math.max(0, c.flash - dt * 3); c.cd -= dt; drawCrystal(c); });
  orbs.forEach((o) => { o.flash = Math.max(0, o.flash - dt * 3); o.cd -= dt; });
  drawSpinner();                                     // far to near, so taller pieces overlap the ones behind them
  drawScoops();
  bumpers.forEach((b, i) => { b.flash = Math.max(0, b.flash - dt * 6); drawBumper(b, i); });
  orbs.forEach(drawOrb);
  // slingshot: the rubber bulges toward the ball and the bulbs behind it flash
  segs.forEach((s) => {
    if (!s.sling || s.glow <= 0) return; s.glow = Math.max(0, s.glow - dt * 6); const l = s.ax < 200, mx = (s.ax + s.bx) / 2 + (l ? 5 : -5) * s.glow, my = (s.ay + s.by) / 2 - 6 * s.glow, p = [[s.ax, s.ay], [mx, my], [s.bx, s.by]];
    glow(l ? 50 : 320, 640, 70, '#FFE9A8', s.glow * 0.9); ART.line(ctx, p, INK.key, 8.4); ART.line(ctx, p, '#F4F0E4', 6.4);
    const q = [l ? 10 : 360.5, 572]; ART.disc(ctx, q[0], q[1], 8, '#EFEBDF', 1.2); ART.disc(ctx, q[0], q[1], 5, INK.yellow, 0.8); ART.screw(ctx, q[0], q[1], 2.2, 0.9);   // keep the post on top of the band
  });
  drawPlunger(dt); drawGate(dt);
  flippers.forEach(drawFlipper);
  G.balls.forEach((b) => { if (b.st !== 'scoop') { b.trail.push([b.x, b.y]); if (b.trail.length > 5) b.trail.shift(); } if (b.st !== 'ramp') drawBall(b); });
  ctx.setTransform(1, 0, 0, 1, 0, 0); if (overlay) ctx.drawImage(overlay, sx * pxScale, sy * pxScale); ctx.setTransform(pxScale, 0, 0, pxScale, sx * pxScale, sy * pxScale);
  drawRailLamps(dt); G.balls.forEach((b) => { if (b.st === 'ramp') { drawBall(b); caged(b); } });
  drawParticles(dt);
  // red flasher domes in the top corners carry the big moments
  G.beam = Math.max(0, G.beam - dt * 0.8);
  const fl = Math.max(G.flash, G.beam * blink(6), G.nev ? 0.5 * blink(1.5) : 0);
  if (fl > 0.02) { ctx.globalCompositeOperation = 'lighter'; flashers.forEach((f) => { glow(f.x, f.y, 150, '#FF4A30', fl * 0.55); glow(f.x, f.y, 24, '#FFE3C8', fl); }); ctx.globalCompositeOperation = 'source-over'; }
  popups.forEach((p) => { p.t += dt; ctx.globalAlpha = Math.max(0, 1 - p.t / 0.9); ctx.font = '700 14px ' + ART.LABEL; ctx.textAlign = 'center'; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeStyle = INK.key; ctx.strokeText(p.text, p.x, p.y - p.t * 24); ctx.fillStyle = INK.cream; ctx.fillText(p.text, p.x, p.y - p.t * 24); });
  for (let i = popups.length - 1; i >= 0; i--) if (popups[i].t > 0.9) popups.splice(i, 1);
  ctx.globalAlpha = 1;
  warp(); drawDmd();
}

function updateFx(dt) {
  G.shake *= Math.pow(0.001, dt); G.flash = Math.max(0, G.flash - dt * 2.2);
  if (call) { call.t += dt; if (call.t >= call.dur || (callQueue.length && call.t > 0.9)) call = null; }
  if (!call && callQueue.length) call = callQueue.shift();
}

/* ===================================================================
   8. Input, screens, HUD, main loop
   =================================================================== */
const stage = $('stage'), elScore = $('score'), elMult = $('mult'), elBest = $('best'), elBallNo = $('ballNo'), elPips = $('ballPips'), elModes = $('modePips');
let lastPips = '', lastModes = '';

function resize() {
  const aw = stage.clientWidth, ah = stage.clientHeight; if (!aw || !ah) return;
  const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.table.pixelRatioCap);
  cssK = Math.min(aw / W, ah / H);
  const cw = Math.floor(W * cssK), ch = Math.floor(H * cssK);
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); scene.width = canvas.width; scene.height = canvas.height;
  pxScale = canvas.width / W;
  dmd.size($('dmd').clientWidth);
  buildBackground();
}

function updateHudFull() {
  elMult.textContent = 'x' + G.mult; elBallNo.textContent = G.ballNo;
  const n = Math.max(CONFIG.startBalls, G.ballsLeft), key = n + ':' + G.ballsLeft;
  if (key !== lastPips) {
    lastPips = key; elPips.innerHTML = ''; for (let i = 0; i < n; i++) { const d = document.createElement('i'); if (i >= G.ballsLeft) d.className = 'gone'; elPips.appendChild(d); }
    elPips.setAttribute('aria-label', 'Balls remaining: ' + G.ballsLeft);
  }
  const mk = MODE_KEYS.map((k) => (G.modes[k] ? 1 : 0)).join('');
  if (mk !== lastModes) {
    lastModes = mk; Array.prototype.forEach.call(elModes.children, (el) => el.classList.toggle('done', !!G.modes[el.dataset.m]));
    const done = MODE_KEYS.filter((k) => G.modes[k]).map((k) => MODE_NAMES[k]);
    elModes.setAttribute('aria-label', 'Modes completed: ' + (done.length ? done.join(', ') : 'none'));
  }
  elBest.textContent = fmt(Math.max(G.best, G.score));
}
function updateScoreDisplay(dt) {
  if (G.display === G.score) return;
  const diff = G.score - G.display, step = Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 8)));
  G.display = Math.abs(diff) <= step ? G.score : G.display + Math.sign(diff) * step;   // animated count-up
  elScore.textContent = fmt(G.display); elBest.textContent = fmt(Math.max(G.best, G.score));
}

// Living parts of the title and ending screens: the start jewel, the score rolling up, crystals raining on a new best
let endT = 0, frontT = 0; const confetti = [];
function drawFront(dt) {
  const over = !$('screenOver').hidden, title = !$('screenTitle').hidden; if (!over && !title) return;
  frontT += dt; if (R.reduced ? !(drawFront.done === (over ? 2 : 1)) : true) { const g = $(over ? 'btnAgain' : 'btnPlay').firstElementChild.getContext('2d'); g.setTransform(2, 0, 0, 2, 0, 0); ART.startGem(g, frontT, R.reduced); drawFront.done = R.reduced ? (over ? 2 : 1) : 0; }
  if (!over) return;
  endT += dt; const k = R.reduced ? 1 : clamp(endT / 1.3, 0, 1), txt = fmt(Math.round(G.score * (1 - Math.pow(1 - k, 3)))); if ($('overScore').textContent !== txt) $('overScore').textContent = txt;
  const c = $('overFx'), w = c.clientWidth, h = c.clientHeight; if (c.width !== w * 2 || c.height !== h * 2) { c.width = w * 2; c.height = h * 2; } const g = c.getContext('2d'); g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, w, h);
  if (!G.newBest || R.reduced) return;
  if (endT > 1.1 && endT < 4.5 && confetti.length < 46 && Math.random() < dt * 22) confetti.push({ x: rand(0, w), y: -14, s: rand(9, 20), r: rand(0, TAU), w: rand(-3, 3), v: rand(70, 150), d: rand(-14, 14), c: Math.floor(rand(0, 5)), a: 0.95 });
  for (let i = confetti.length - 1; i >= 0; i--) { const p = confetti[i]; p.y += p.v * dt; p.x += p.d * dt; p.r += p.w * dt; if (p.y > h * 0.8) p.a -= dt * 1.5; if (p.a <= 0) { confetti.splice(i, 1); continue; } ART.fallingShard(g, p); }
}
function showScreen(id) {
  drawFront.done = 0;
  ['screenTitle', 'screenHow', 'screenPause', 'screenOver'].forEach((s) => { $(s).hidden = s !== id; });
  paintGlass();
  if (id) { const el = $(id).querySelector('.btn.primary'); if (el) setTimeout(() => el.focus({ preventScroll: true }), 30); }
  else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function startFromUi() { SFX.init(); SFX.ui(); newGame(); }
function pauseGame() { if (G.phase !== 'play') return; G.phase = 'paused'; press.clear(); applyPress(); showScreen('screenPause'); $('btnPause').setAttribute('aria-label', 'Resume game'); }
function resumeGame() { if (G.phase !== 'paused') return; G.phase = 'play'; showScreen(null); $('btnPause').setAttribute('aria-label', 'Pause game'); last = performance.now(); }
let howFrom = 'screenTitle';
function openHow(from) { howFrom = from; showScreen('screenHow'); }

// ----- paddles: left half of the screen = left paddle, right half = right paddle. Multi-touch OK. -----
const press = new Map(); let keyL = false, keyR = false, lastL = false, lastR = false;
function applyPress() {
  let l = keyL, r = keyR; press.forEach((side) => { if (side === 'L') l = true; else r = true; });
  flippers[0].press = l && G.phase === 'play'; flippers[1].press = r && G.phase === 'play';
  if (flippers[0].press && !lastL) { SFX.flipper(); vibrate(8); } if (flippers[1].press && !lastR) { SFX.flipper(); vibrate(8); }
  lastL = flippers[0].press; lastR = flippers[1].press;
}
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest && e.target.closest('button, .screen')) return;
  SFX.init(); if (G.phase !== 'play') return;
  e.preventDefault(); press.set(e.pointerId, e.clientX < window.innerWidth / 2 ? 'L' : 'R'); applyPress();
}, { passive: false });
const release = (e) => { if (press.delete(e.pointerId)) applyPress(); };
document.addEventListener('pointerup', release); document.addEventListener('pointercancel', release);
document.addEventListener('contextmenu', (e) => e.preventDefault());
// no scroll / pull-to-refresh / pinch while playing (screens may still scroll)
document.addEventListener('touchmove', (e) => { if (!(e.target.closest && e.target.closest('.screen'))) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) return;
  if (e.code === 'ArrowLeft' || e.code === 'KeyZ') { keyL = true; SFX.init(); e.preventDefault(); }
  else if (e.code === 'ArrowRight' || e.code === 'KeyM' || e.code === 'Slash') { keyR = true; SFX.init(); e.preventDefault(); }
  else if (e.code === 'Space') { if (G.phase === 'title' && !$('screenTitle').hidden) { startFromUi(); e.preventDefault(); } else if (G.phase === 'over') { startFromUi(); e.preventDefault(); } else if (G.phase === 'paused') { resumeGame(); e.preventDefault(); } }
  else if (e.code === 'Escape' || e.code === 'KeyP') { if (G.phase === 'play') pauseGame(); else if (G.phase === 'paused') resumeGame(); }
  applyPress();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyZ') keyL = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyM' || e.code === 'Slash') keyR = false;
  applyPress();
});
window.addEventListener('blur', () => { press.clear(); keyL = keyR = false; applyPress(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); press.clear(); } });

$('btnPlay').addEventListener('click', startFromUi);
$('btnAgain').addEventListener('click', startFromUi);
$('btnMenu').addEventListener('click', () => { G.phase = 'title'; showScreen('screenTitle'); });
$('btnHow').addEventListener('click', () => { SFX.init(); openHow('screenTitle'); });
$('btnHowPause').addEventListener('click', () => openHow('screenPause'));
$('btnHowClose').addEventListener('click', () => showScreen(howFrom));
$('btnPause').addEventListener('click', () => { SFX.init(); if (G.phase === 'play') pauseGame(); else if (G.phase === 'paused') resumeGame(); });
$('btnResume').addEventListener('click', resumeGame);
$('btnQuit').addEventListener('click', () => { G.phase = 'title'; G.balls = []; showScreen('screenTitle'); });
$('btnMute').addEventListener('click', () => { SFX.init(); SFX.setMuted(!SFX.muted); syncToggles(); });
$('btnMotion').addEventListener('click', () => { R.reduced = !R.reduced; store.set('reduced', R.reduced ? '1' : '0'); syncToggles(); });
function syncToggles() {
  $('btnMute').setAttribute('aria-pressed', SFX.muted); $('btnMute').setAttribute('aria-label', SFX.muted ? 'Unmute sound' : 'Mute sound');
  $('btnMotion').setAttribute('aria-pressed', R.reduced); $('btnMotion').setAttribute('aria-label', R.reduced ? 'Reduced motion on' : 'Reduced motion off');
  document.documentElement.classList.toggle('reduce-motion', R.reduced);
}
{ const saved = store.get('reduced', null); R.reduced = saved === null ? !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) : saved === '1'; }
syncToggles();

// ----- main loop: fixed timestep with sub-stepping -----
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(CONFIG.physics.maxFrame, (now - last) / 1000); last = now;
  if (G.phase === 'play') {
    acc += dt; let n = 0;
    while (acc >= DT && n < 14) { stepWorld(DT); acc -= DT; n++; if (G.phase !== 'play') break; }
    if (n >= 14) acc = 0;
    updateRules(dt); updateFx(dt);
  } else if (G.phase !== 'paused') { G.time += dt; updateFx(dt); }
  if (G.phase !== 'paused') flippers.forEach((f) => { if (G.phase !== 'play') { f.a += (CONFIG.flipper.restAngle - f.a) * 0.2; f.omega = 0; } });
  draw(G.phase === 'paused' ? 0 : dt);  drawFront(dt);
  updateScoreDisplay(dt); updateHudFull_cheap();
  requestAnimationFrame(frame);
}
function updateHudFull_cheap() { if (elMult.textContent !== 'x' + G.mult) updateHudFull(); }

$('best').textContent = fmt(G.best); $('titleBest').textContent = fmt(G.best);
window.addEventListener('resize', resize); window.addEventListener('orientationchange', () => setTimeout(resize, 150));
if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
if (document.fonts && document.fonts.ready) Promise.all([document.fonts.load('40px Federo'), document.fonts.load('700 10px "Barlow Condensed"')]).then(buildBackground, () => {});   // reprint the artwork once its lettering arrives
resize(); updateHudFull();
requestAnimationFrame(frame);

// Debug / test hook (open the page with ?debug)
if (/[?&]debug/.test(location.search)) window.LCP = { gate, draw, buildBackground, G, CONFIG, flippers, bumpers, crystals, orbs, ramps, scoops, spinner, stepWorld, updateRules, newGame, hitCrystal, hitOrb, startNeverseen, startWizard, startMultiball, towerLock, shotHit, swanAward, startAlicorn, lightLeap, spinCounted, SHOTS, press, R, applyPress, serve, launchBall, nevCollect };
})();
