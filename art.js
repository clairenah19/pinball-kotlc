/* =====================================================================
   LOST CITIES PINBALL: painted artwork and the dot-matrix display.
   Original art in the mood of the book covers: whirling light, jewel
   crystal, raw energy, caped travellers, engraved silver lettering.
   game.js draws the moving hardware on top of it.

     1. Inks and drawing helpers
     2. Painted motifs (vortex, the city of Eternalia, shards, energy, travellers)
     3. Lamp inserts (the coloured lenses set into the playfield)
     4. Playfield layers: base() below the ball, over() above it
     5. Backglass (title and game-over screens)
     6. DMD (128 x 32 dot-matrix display)
   ===================================================================== */
window.LCArt = (function () {
'use strict';

/* ---------- 1. Inks and helpers ---------- */
const INK = {
  key: '#100D18', cream: '#F3EAD6', silver: '#C9D3DC', red: '#B3245F', orange: '#8A4FBE', yellow: '#E9BE62',
  blue: '#25356F', teal: '#219A9A', plum: '#2A1638'
};
const TAU = Math.PI * 2;
const LABEL = '"Barlow Condensed", "Arial Narrow", sans-serif', TITLE = 'Federo, "Marcellus SC", Georgia, serif';

function seeded(s) { return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }
function poly(g, pts, fill, lw, stroke) {
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (lw) { g.strokeStyle = stroke || INK.key; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); }
}
function disc(g, x, y, r, fill, lw, stroke) {
  g.beginPath(); g.arc(x, y, r, 0, TAU);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (lw) { g.strokeStyle = stroke || INK.key; g.lineWidth = lw; g.stroke(); }
}
function line(g, pts, color, w, ox, oy) {
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0] + (ox || 0), p[1] + (oy || 0)) : g.moveTo(p[0] + (ox || 0), p[1] + (oy || 0))));
  g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
}
function steel(g, x0, y0, x1, y1) {
  const s = g.createLinearGradient(x0, y0, x1, y1);
  [[0, '#F4F1EA'], [0.3, '#A9A8A6'], [0.5, '#5E5F63'], [0.62, '#D9D6CF'], [1, '#6B6A6B']].forEach((c) => s.addColorStop(c[0], c[1]));
  return s;
}
function screw(g, x, y, r, a) {
  disc(g, x + 1, y + 1.5, r, 'rgba(0,0,0,.45)'); disc(g, x, y, r, steel(g, x - r, y - r, x + r, y + r), 0.6);
  const c = Math.cos(a || 0.6) * r * 0.65, s = Math.sin(a || 0.6) * r * 0.65; line(g, [[x - c, y - s], [x + c, y + s]], '#33302E', 1);
}
function label(g, text, x, y, size, color, align) {
  g.font = '700 ' + size + 'px ' + LABEL; g.textAlign = align || 'center'; g.fillStyle = color; g.fillText(text, x, y);
}

/* ---------- 2. Painted motifs: light, brushwork, crystal, energy, figures ---------- */
function bloom(g, x, y, r, color, a, mode) {
  g.save(); g.globalCompositeOperation = mode || 'screen'; g.globalAlpha = a; const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, color); q.addColorStop(0.4, color + '77'); q.addColorStop(1, color + '00'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
}
const pick = (rnd, a) => a[Math.floor(rnd() * a.length)];
// A whirl of brush strokes around a doorway of light. Ink changes with distance from the light.
const RINGS = [['#F4FFFB', '#C9FBF0', '#9BF0E6'], ['#7FE6DE', '#4CCBCB', '#B7F5E4'], ['#2FA9B4', '#1F8C9C', '#58D0B8'], ['#1B6F86', '#17907E', '#2A6FA8'], ['#1A4F78', '#123F63', '#24508E', '#0F6A66'], ['#1A2C5C', '#2C2560', '#143250', '#3B2468']];
function vortex(g, x, y, R, rnd, n) {
  const b = g.createRadialGradient(x, y, 0, x, y, R);
  [[0, '#F4FFFB'], [0.1, '#A9F2E8'], [0.24, '#3DB9BE'], [0.42, '#1C7488'], [0.65, '#173F68'], [1, '#1B1A44']].forEach((c) => b.addColorStop(c[0], c[1])); g.fillStyle = b; g.fillRect(x - R * 1.6, y - R * 1.6, R * 3.2, R * 3.2);
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const t = Math.pow(rnd(), 0.75), r0 = R * (0.05 + t * 1.05), a0 = rnd() * TAU, len = 0.25 + rnd() * 0.8, ink = pick(rnd, RINGS[Math.min(5, Math.floor(t * 6.2))]);
    g.beginPath(); for (let k = 0; k <= 8; k++) { const a = a0 + len * k / 8, r = r0 * (1 + 0.1 * k / 8); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.94); }
    g.strokeStyle = ink; g.globalAlpha = 0.1 + rnd() * 0.32; g.lineWidth = (0.6 + rnd() * rnd() * 11) * (0.35 + t); g.stroke();
  }
  g.globalAlpha = 1; bloom(g, x, y, R * 0.42, '#E8FFFA', 0.95); bloom(g, x, y, R * 0.8, '#58D8D0', 0.35);
}
// Loose directional strokes that knock a flat wash back into paint
function brush(g, x, y, w, h, inks, n, ang, rnd) {
  g.save(); g.lineCap = 'round';
  for (let i = 0; i < n; i++) { const px = x + rnd() * w, py = y + rnd() * h, l = 12 + rnd() * 46, a = ang + (rnd() - 0.5) * 0.5; g.strokeStyle = pick(rnd, inks); g.globalAlpha = 0.06 + rnd() * 0.2; g.lineWidth = 1 + rnd() * 9; g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + rnd() * 6, py + Math.sin(a) * l * 0.5, px + Math.cos(a) * l, py + Math.sin(a) * l); g.stroke(); }
  g.restore();
}
// Jewel glass: [lit face, body, shade, rim light]
const CUTS = [['#BDF7EA', '#2FA79F', '#0D4A56', '#EFFFFA'], ['#E3C2F7', '#8550B4', '#351B5C', '#FBEBFF'], ['#B9F2C4', '#2E9A68', '#0C4636', '#F0FFE9'], ['#FFC6D6', '#C2417C', '#4F1440', '#FFF0F2'], ['#B7DDFF', '#3A78C2', '#152C62', '#F0F9FF']];
// Eternalia: castles of a single gemstone each, all in the same cool light. Their towers swirl by way of a stair that
// winds around the outside. Hues are [lit, body, shade]; every roof is the same dark slate so the city reads as one place.
const STONE = [['#B4E6EE', '#4479A8', '#152A52'], ['#ACEDE2', '#2F8790', '#0E3548'], ['#CFCBEE', '#6B62A4', '#28234F']], SLATE = ['#8C9CCB', '#343B74', '#14153A'], HAZE = '#86DDDA';
function mix(a, b, t) { const p = (s, i) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0')).join(''); }
// side to side shading of anything round; d is the side the light is on
function round(g, x, r, c, d) { const q = g.createLinearGradient(x - r * d, 0, x + r * d, 0); q.addColorStop(0, c[2]); q.addColorStop(0.45, c[1]); q.addColorStop(0.86, c[0]); q.addColorStop(1, mix(c[0], c[1], 0.35)); return q; }
function lamp(g, x, y, w, h, a) { g.save(); g.globalAlpha = a; g.beginPath(); g.moveTo(x - w, y + h); g.lineTo(x - w, y); g.quadraticCurveTo(x - w * 0.9, y - h * 0.6, x, y - h); g.quadraticCurveTo(x + w * 0.9, y - h * 0.6, x + w, y); g.lineTo(x + w, y + h); g.closePath(); g.fillStyle = '#FFDC92'; g.fill(); g.restore(); }
// One tower. far: 0 = beside us, 1 = lost in the light. d: side the light is on. Returns nothing; stands on (x, base).
function tower(g, x, base, w, h, hue, d, far, plain) {
  const f = far || 0, H = (c) => c.map((q) => mix(q, HAZE, f)), c = H(STONE[hue % 3]), s = H(SLATE), lw = Math.max(0.35, w * 0.03), r0 = w * 0.42, r1 = w * 0.31, top = base - h * 0.62, R = (y) => r1 + (r0 - r1) * Math.pow((y - top) / (base - top), 1.6);
  // shaft
  const L = [], Q = []; for (let i = 0; i <= 12; i++) { const y = base + (top - base) * i / 12; L.push([x - R(y), y]); Q.unshift([x + R(y), y]); }
  poly(g, L.concat(Q), round(g, x, r0, c, d));
  if (w > 13) { g.globalAlpha = 0.16 * (1 - f); for (let y = base; y > top; y -= w * 0.13) { g.beginPath(); g.ellipse(x, y, R(y), R(y) * 0.13, 0, 0, Math.PI); g.strokeStyle = STONE[hue % 3][2]; g.lineWidth = lw * 0.7; g.stroke(); } g.globalAlpha = 1; }
  // the winding stair: each pass climbs across the front, then slips behind
  const pitch = w * 0.92, turns = Math.floor((base - top - w * 0.2) / pitch);
  for (let k = 0; k < turns; k++) {
    const y0 = base - w * 0.12 - k * pitch, p = []; for (let i = 0; i <= 14; i++) { const a = -Math.PI / 2 + Math.PI * i / 14, y = y0 - pitch * 0.5 * i / 14; p.push([x + d * Math.sin(a) * R(y) * 1.05, y + Math.cos(a) * R(y) * 0.16]); }
    const t = w * 0.1, low = p.map((q) => [q[0], q[1] + t]); g.globalAlpha = 0.45; poly(g, low.concat(p.map((q) => [q[0], q[1] + t * 1.9]).reverse()), c[2]); g.globalAlpha = 1;      // its shadow on the wall
    poly(g, p.concat(low.slice().reverse()), round(g, x, r0, [mix(c[0], c[1], 0.45), mix(c[1], c[2], 0.25), c[2]], d));
    if (w > 13) for (let i = 1; i < 14; i++) line(g, [[p[i][0], p[i][1] + t * 0.25], [p[i][0], p[i][1] + t * 0.8]], c[2], lw * 0.8);                                                   // balusters
    line(g, p, c[0], lw * 1.1);
  }
  if (!plain && w > 9) for (let k = 0; k < turns; k++) lamp(g, x - d * w * 0.05, base - w * 0.12 - (k + 0.72) * pitch, w * 0.04, w * 0.085, 1 - f * 0.7);
  // lookout: corbels, arcade of lit arches, cornice
  const e = r1 * 1.36, y1 = top - h * 0.085, head = [[x - r1, top + w * 0.16], [x - e, top], [x - e, y1], [x + e, y1], [x + e, top], [x + r1, top + w * 0.16]];
  poly(g, head, round(g, x, e, c, d)); line(g, [[x - e, top], [x + e, top]], c[2], lw * 1.3); line(g, [[x - e, top - lw], [x + e, top - lw]], c[0], lw * 0.7);
  if (w > 7) [-0.62, -0.21, 0.21, 0.62].forEach((k) => lamp(g, x + k * e, (top + y1) / 2 + h * 0.006, e * 0.1, Math.min(h * 0.028, e * 0.32), 1 - f * 0.7));
  // roof: plain slate, flared at the eaves, straight to a point
  const ex = e * 1.2, tip = base - h, cone = (a, b) => { g.beginPath(); g.moveTo(x + a * ex, y1 + (1 - a * a) * ex * 0.1); g.quadraticCurveTo(x + a * ex * 0.42, y1 - (y1 - tip) * 0.32, x, tip); g.quadraticCurveTo(x + b * ex * 0.42, y1 - (y1 - tip) * 0.32, x + b * ex, y1 + (1 - b * b) * ex * 0.1); g.quadraticCurveTo(x + (a + b) / 2 * ex, y1 + ex * 0.13, x + a * ex, y1 + (1 - a * a) * ex * 0.1); g.closePath(); };
  cone(-1, 1); g.fillStyle = s[1]; g.fill(); cone(-d, -d * 0.15); g.fillStyle = s[2]; g.fill(); cone(d * 0.45, d); g.fillStyle = mix(s[1], s[0], 0.6); g.fill();
  g.beginPath(); g.moveTo(x + d * ex, y1); g.quadraticCurveTo(x + d * ex * 0.42, y1 - (y1 - tip) * 0.32, x, tip); g.strokeStyle = mix('#D8FFFA', HAZE, f * 0.5); g.lineWidth = lw; g.stroke();
  if (w > 9) line(g, [[x, tip], [x, tip - w * 0.18]], mix('#E9BE62', HAZE, f), lw);
}
// A castle: wall and gate, a great tower, lower towers grown into its sides
function castle(g, x, base, w, h, hue, d, far) {
  const f = far || 0, c = STONE[hue % 3].map((q) => mix(q, HAZE, f)), wall = (x0, x1, y) => { const m = w * 0.07; poly(g, [[x0, base], [x0, y], [x1, y], [x1, base]], round(g, (x0 + x1) / 2, (x1 - x0) / 2, [mix(c[0], c[1], 0.6), c[1], c[2]], d)); for (let i = x0; i < x1 - m; i += m * 2) { g.fillStyle = c[1]; g.fillRect(i, y - m, m, m + 0.5); } line(g, [[x0, y + m * 0.6], [x1, y + m * 0.6]], c[2], Math.max(0.35, w * 0.016)); };
  tower(g, x - d * w * 0.52, base, w * 0.5, h * 0.66, hue, d, Math.min(1, f + 0.1), true); wall(x - w * 0.8, x + w * 0.8, base - h * 0.24); tower(g, x, base, w * 0.8, h, hue, d, f); tower(g, x + d * w * 0.55, base, w * 0.46, h * 0.52, hue, d, f);
}
// Ground: soft-edged hillside with light raking over it
function hill(g, pts, top, bot, rnd) {
  const ys = pts.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, top); q.addColorStop(1, bot);
  g.save(); g.beginPath(); smooth(g, pts, true); g.closePath(); g.fillStyle = q; g.fill(); g.clip(); const xs = pts.map((p) => p[0]), x0 = Math.min(...xs); brush(g, x0, y0, Math.max(...xs) - x0, y1 - y0, [mix(top, '#D8FFF4', 0.35), top, bot], 70, 0.25, rnd); g.restore();
}
// The river between the hills: bright where it leaves the light, broken by ripples
function river(g, x0, x1, y0, y1, cx, rnd) {
  const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, 'rgba(228,255,249,0)'); q.addColorStop(0.1, '#D9FFF7'); q.addColorStop(0.35, '#7FDDDA'); q.addColorStop(1, '#1C6488'); g.fillStyle = q; g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); g.fill();
  for (let i = 0; i < 130; i++) { const t = 0.12 + 0.88 * Math.pow(rnd(), 0.7), y = y0 + (y1 - y0) * t, l = (x1 - x0) * (0.02 + 0.07 * t) * (0.5 + rnd()), px = cx + (rnd() - 0.5) * (x1 - x0) * (0.2 + 0.8 * t); g.globalAlpha = 0.15 + rnd() * 0.4; line(g, [[px - l, y], [px + l, y]], pick(rnd, ['#FFFFFF', '#C9FBF2', '#17688A', '#2F8FA6']), 0.5 + t * 1.2); }
  g.restore();
}
function smooth(g, p, start) { if (start) g.moveTo(p[0][0], p[0][1]); else g.lineTo(p[0][0], p[0][1]); for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); g.lineTo(p[p.length - 1][0], p[p.length - 1][1]); }
function shard(g, x, y, l, w, a, cut) {
  const c = CUTS[cut % 5]; g.save(); g.translate(x, y); g.rotate(a);
  poly(g, [[-l, 0], [-l * 0.5, -w], [l * 0.6, -w * 0.8], [l, 0], [l * 0.45, w], [-l * 0.6, w * 0.8]], c[1]); poly(g, [[-l, 0], [-l * 0.5, -w], [l * 0.6, -w * 0.8], [l, 0], [0, -w * 0.12]], c[0]); poly(g, [[-l * 0.5, -w], [l * 0.6, -w * 0.8], [l * 0.2, -w * 0.35], [-l * 0.4, -w * 0.4]], '#FFFFFF');
  poly(g, [[-l, 0], [0, -w * 0.12], [-l * 0.6, w * 0.8]], c[2]); g.restore();
}
// Raw energy: a crackling bolt that tapers from a to b and throws off forks
function energy(g, a, b, bend, color, w, rnd, fork) {
  const n = 16, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, k = Math.sin(t * Math.PI), o = bend * k * (1 - 0.6 * t) + Math.sin(t * 7) * bend * 0.22 + (i % n ? (rnd() - 0.5) * l * 0.075 : 0); pts.push([a[0] + dx * t - dy / l * o, a[1] + dy * t + dx / l * o]); }
  g.save(); g.globalCompositeOperation = 'screen';
  [[9, 0.07, color], [4.5, 0.2, color], [2, 0.75, color], [0.7, 1, '#FFF2FA']].forEach((q) => { g.globalAlpha = q[1]; for (let i = 0; i < n; i++) line(g, [pts[i], pts[i + 1]], q[2], Math.max(0.4, w * q[0] * (1 - 0.75 * i / n))); }); g.restore();
  if (!fork) [4, 7, 10, 13].forEach((i) => { const p = pts[i], s = rnd() > 0.5 ? 1 : -1, m = l * (0.12 + rnd() * 0.16), t = Math.atan2(dy, dx) + s * (0.5 + rnd() * 0.5); energy(g, p, [p[0] + Math.cos(t) * m, p[1] + Math.sin(t) * m], m * 0.2, color, w * 0.5, rnd, true); });
}
function mist(g, x, y, w, h, color, n, rnd) {
  g.save(); for (let i = 0; i < n; i++) { const px = x + rnd() * w, py = y + rnd() * h, r = 24 + rnd() * 44, q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, color + '4A'); q.addColorStop(1, color + '00'); g.save(); g.translate(px, py); g.scale(1.9, 0.6); g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); } g.restore();
}
function sparks(g, x, y, w, h, n, rnd) { g.save(); g.globalCompositeOperation = 'screen'; for (let i = 0; i < n; i++) { const r = 0.4 + rnd() * rnd() * 1.8; disc(g, x + rnd() * w, y + rnd() * h, r, pick(rnd, ['#FFFFFF', '#BFFBF0', '#FFC9E6'])); } g.restore(); }
// Caped travellers seen from behind, edges caught by the light in front of them. Feet at (x, y), about 100 units tall.
function traveller(g, x, y, s, o) {
  g.save(); g.translate(x, y); g.scale(s * (o.flip ? -1 : 1), s);
  const f = (d, fill) => { const p = new Path2D(d); g.fillStyle = fill; g.fill(p); return p; }, rim = (d, a, w) => { g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = a; g.strokeStyle = '#B5FFF4'; g.lineWidth = w || 1.3; g.lineCap = 'round'; g.stroke(new Path2D(d)); g.restore(); };
  const cape = g.createLinearGradient(-20, 0, 24, 0); cape.addColorStop(0, o.dark); cape.addColorStop(0.55, o.cape); cape.addColorStop(1, o.dark);
  f('M-9 0 L-8 -34 L-1 -34 L-2 0 L-10 2Z M3 0 L2 -34 L10 -34 L9 -1 L12 2 L3 2Z', '#0B0A14');
  f('M-8 -76 C-26 -62 -40 -48 -66 -44 C-56 -36 -58 -30 -70 -20 C-48 -20 -30 -18 -14 -8 L6 -40Z', '#9C6B2C');           // wind-blown gold lining
  f('M-8 -76 C-24 -62 -38 -50 -62 -46 C-46 -40 -34 -34 -20 -16 L2 -44Z', '#D9A44E');
  f('M-6 -80 C-18 -72 -20 -44 -26 -12 C-14 -5 -2 -10 6 -6 C12 -4 18 -8 22 -11 C20 -40 18 -70 7 -80Z', cape);
  g.save(); g.globalAlpha = 0.5; ['M-6 -70 C-12 -46 -14 -30 -16 -11', 'M1 -72 C0 -46 0 -28 1 -8', 'M7 -70 C11 -48 12 -30 14 -9'].forEach((d) => { g.strokeStyle = o.dark; g.lineWidth = 2.2; g.stroke(new Path2D(d)); }); g.restore();
  if (o.arm) { f('M9 -73 C20 -76 28 -88 33 -99 L38 -96 C34 -82 24 -66 13 -62Z', o.cape); disc(g, 36, -100, 3.4, '#E7B48F'); }
  f('M-11 -78 C-6 -84 7 -84 12 -78 C8 -73 -7 -73 -11 -78Z', o.dark);
  if (o.long) { f('M1 -101 C-11 -102 -14 -88 -13 -78 C-20 -72 -30 -74 -40 -66 C-30 -66 -26 -62 -34 -54 C-20 -56 -12 -58 -5 -52 C4 -56 12 -66 11 -84 C12 -96 8 -101 1 -101Z', o.hair); ['M-2 -98 C-10 -88 -8 -76 -28 -64', 'M3 -99 C-4 -84 0 -72 -14 -58', 'M6 -96 C6 -82 4 -70 -4 -56'].forEach((d) => { g.strokeStyle = '#FFE9AE'; g.lineWidth = 1.1; g.stroke(new Path2D(d)); }); }
  else { f('M-3 -84 L5 -84 L6 -75 L-4 -75Z', '#B98560'); f('M2 -102 C-7 -104 -14 -98 -13 -90 C-15 -88 -14 -84 -11 -83 C-10 -79 -6 -78 -3 -79 C0 -77 4 -77 6 -80 C10 -80 11 -84 11 -87 C14 -91 12 -99 7 -100 C6 -102 4 -103 2 -102Z', o.hair); g.save(); g.globalAlpha = 0.45; ['M0 -100 C-8 -97 -10 -91 -10 -85', 'M2 -100 C-3 -94 -4 -88 -3 -81', 'M5 -99 C5 -93 4 -87 3 -80'].forEach((d) => { g.strokeStyle = o.streak || '#F2C27A'; g.lineWidth = 1.2; g.lineCap = 'round'; g.stroke(new Path2D(d)); }); g.restore(); }
  rim(o.long ? 'M2 -101 C10 -101 12 -92 11 -80' : 'M4 -100 C11 -98 12 -88 9 -81', 0.95, 1.6); rim('M11 -77 C18 -66 20 -40 22 -12', 0.85, 1.5); rim('M-10 -76 C-24 -62 -38 -51 -61 -46', 0.6);
  if (o.arm) { rim('M12 -74 C22 -78 29 -88 34 -98', 0.9); }
  g.restore(); if (o.arm) { const hx = x + 37 * s * (o.flip ? -1 : 1), hy = y - 106 * s; bloom(g, hx, hy, 46 * s, '#FFE9B8', 1); bloom(g, hx, hy, 14 * s, '#FFFFFF', 1); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, l = (i % 2 ? 14 : 30) * s; g.save(); g.globalCompositeOperation = 'screen'; line(g, [[hx, hy], [hx + Math.cos(a) * l, hy + Math.sin(a) * l]], '#FFF3CE', 1); g.restore(); } }
}

/* ---------- 3. Lamp inserts ---------- */
const HUES = { red: ['#6E1B17', '#FF5A41'], orange: ['#7A3C12', '#FF9F38'], yellow: ['#86661A', '#FFE066'], green: ['#1C5145', '#5FF0B4'], blue: ['#1B3E68', '#6CC4FF'], white: ['#857D6D', '#FFF6DC'] };
const INSERTS = [
  { id: 'leap', x: 141, y: 446, r: 13, hue: 'yellow', text: 'LEAP' }, { id: 'ability', x: 163, y: 412, r: 13, hue: 'green', text: 'ABILITY' },
  { id: 'foxfire', x: 200, y: 398, r: 13, hue: 'orange', text: 'FOXFIRE' }, { id: 'neverseen', x: 237, y: 412, r: 13, hue: 'red', text: 'NEVER', text2: 'SEEN', big: 7.6 },
  { id: 'alicorn', x: 259, y: 446, r: 13, hue: 'blue', text: 'ALICORN' },
  { id: 'keeper', x: 200, y: 464, r: 27, hue: 'red', star: true, text: 'KEEPER' },
  { id: 'x2', x: 152, y: 548, r: 10, hue: 'white', text: '2X', big: 11 }, { id: 'x3', x: 184, y: 556, r: 10, hue: 'yellow', text: '3X', big: 11 },
  { id: 'x4', x: 216, y: 556, r: 10, hue: 'orange', text: '4X', big: 11 }, { id: 'x5', x: 248, y: 548, r: 10, hue: 'red', text: '5X', big: 11 },
  { id: 'again', x: 200, y: 626, r: 16, hue: 'yellow', text: 'SHOOT', text2: 'AGAIN', big: 8 },
  { id: 'rampL', x: 38, y: 514, r: 13, hue: 'green', arrow: -0.18 }, { id: 'rampR', x: 325, y: 514, r: 13, hue: 'green', arrow: 0.18 },
  { id: 'swan', x: 112, y: 274, r: 11, hue: 'white', arrow: -0.95 }, { id: 'tower', x: 267, y: 276, r: 11, hue: 'orange', arrow: 0.5 }
];
function insertPath(g, q, k) {
  const r = q.r + k; g.beginPath();
  if (q.star) for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * 0.56 : r; g.lineTo(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d); }
  else if (q.arrow !== undefined) [[0, -1.25], [0.85, 0.05], [0.4, 0.05], [0.4, 1], [-0.4, 1], [-0.4, 0.05], [-0.85, 0.05]].forEach((p) => { const c = Math.cos(q.arrow), s = Math.sin(q.arrow); g.lineTo(q.x + (p[0] * c - p[1] * s) * r, q.y + (p[0] * s + p[1] * c) * r); });
  else g.arc(q.x, q.y, r, 0, TAU);
  g.closePath();
}
// level 0 = bulb off, 1 = fully lit
function insert(g, q, level) {
  const h = HUES[q.hue];
  insertPath(g, q, 2.4); g.fillStyle = INK.key; g.fill();
  insertPath(g, q, 1); g.fillStyle = INK.silver; g.fill();
  insertPath(g, q, -0.6); g.fillStyle = h[0]; g.fill();
  if (level > 0.02) {
    const b = g.createRadialGradient(q.x, q.y, 1, q.x, q.y, q.r * 1.15); b.addColorStop(0, '#FFFDF0'); b.addColorStop(0.45, h[1]); b.addColorStop(1, h[1]);
    g.save(); g.globalAlpha = level; insertPath(g, q, -0.6); g.fillStyle = b; g.fill(); g.restore();
  }
  g.save(); insertPath(g, q, -0.6); g.clip(); g.strokeStyle = 'rgba(255,255,255,.17)'; g.lineWidth = 1;       // moulded ribs in the lens
  for (let i = 3; i < q.r * 1.3; i += 3.2) { g.beginPath(); g.arc(q.x, q.y, i, 0, TAU); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.ellipse(q.x - q.r * 0.3, q.y - q.r * 0.5, q.r * 0.5, q.r * 0.22, -0.5, 0, TAU); g.fill(); g.restore();
  if (q.text) {
    const c = level > 0.5 ? INK.key : INK.cream, z = q.big || (q.star ? 9 : 7.6);
    if (q.text2) { label(g, q.text, q.x, q.y - 0.5, z, c); label(g, q.text2, q.x, q.y + z - 0.5, z, c); }
    else label(g, q.text, q.x, q.y + z * 0.36, z, c);
  }
}

/* ---------- 4. Playfield ---------- */
const W = 400, H = 760;
function wood(g, x, y, w, h, tone, rnd) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = tone; g.fillRect(x, y, w, h);
  for (let i = 0; i < w * 0.9; i++) {
    const px = x + rnd() * w, b = rnd() * 4 - 2; g.strokeStyle = rnd() > 0.35 ? 'rgba(84,40,12,' + (0.08 + rnd() * 0.18) + ')' : 'rgba(255,226,170,.14)'; g.lineWidth = 0.4 + rnd();
    g.beginPath(); g.moveTo(px, y); g.bezierCurveTo(px + b, y + h * 0.3, px - b, y + h * 0.7, px + b, y + h); g.stroke();
  }
  g.restore();
}
// ----- Wire ramps: two wires carry the ball, two higher ones cage it, U-shaped hoops hold them together -----
// Metals: [reflected floor, body, bright, glint]. Polished wire flips between them as it turns through the light.
const METAL = { chrome: ['#3C4658', '#8F9BAA', '#DCE5EB', '#FFFFFF'], brass: ['#5A3512', '#B57A2C', '#EFC56C', '#FFF6D2'] };
function hex(a, b, t) { return mix(a, b, Math.max(0, Math.min(1, t))); }
function wire(g, P, i0, i1, d, w, metal) {
  const c = METAL[metal], at = (i, k) => [P[i].x + P[i].nx * d + (k || 0), P[i].y + P[i].ny * d + (k || 0)];
  g.lineCap = 'butt'; g.lineJoin = 'round'; g.beginPath(); for (let i = i0; i <= i1; i++) g.lineTo(...at(i)); g.strokeStyle = INK.key; g.lineWidth = w + 1.5; g.stroke();
  for (let i = i0; i < i1; i += 2) {
    const e = Math.min(i1, i + 2), q = P[i], f = Math.abs(q.nx * 0.55 + q.ny * 0.83), s = 0.5 + 0.5 * Math.sin(i * 0.21 + d), t = f * 0.75 + s * 0.35;   // facing the room lights, plus what the metal reflects
    const seg = (col, lw, o) => { g.beginPath(); for (let k = i; k <= Math.min(i1, e + 1); k++) g.lineTo(...at(k, o)); g.strokeStyle = col; g.lineWidth = lw; g.stroke(); };
    seg(t < 0.5 ? hex(c[0], c[1], t * 2) : hex(c[1], c[2], t * 2 - 1), w); if (t > 0.35) seg(hex(c[2], c[3], t), w * 0.36, -w * 0.18);
  }
}
const BED = 4.2, CAGE = 9.6;
function rail(g, P, i0, i1, metal) {
  const c = METAL[metal];
  for (let i = Math.ceil(i0 / 7) * 7; i <= i1; i += 7) {       // hoops, slung under the wires
    const q = P[i], tx = q.ny, ty = -q.nx, U = []; for (let k = -6; k <= 6; k++) { const s = k / 6, sag = 3.2 * (1 - s * s); U.push([q.x + q.nx * CAGE * s - tx * sag, q.y + q.ny * CAGE * s - ty * sag]); }
    line(g, U, INK.key, 3.6); line(g, U, c[0], 2.3); line(g, U.slice(2, 8), c[2], 0.9);
  }
  [BED, -BED].forEach((d) => wire(g, P, i0, i1, d, 1.9, metal)); railGuards(g, P, i0, i1, metal);
}
function railGuards(g, P, i0, i1, metal) {
  [CAGE, -CAGE].forEach((d) => { wire(g, P, i0, i1, d, 2.7, metal); for (let i = Math.ceil(i0 / 7) * 7; i <= i1; i += 7) disc(g, P[i].x + P[i].nx * d, P[i].y + P[i].ny * d, 1.9, METAL[metal][2], 0.7); });   // weld beads
}
// Lamps sit on the outside of every third hoop
function railLamps(rp) { const P = rp.path, out = []; for (let i = 28; i < P.length - 8; i += 14) { const q = P[i], s = q.nx * (200 - q.x) + q.ny * (300 - q.y) > 0 ? -1 : 1; out.push({ x: q.x + q.nx * s * 14.5, y: q.y + q.ny * s * 14.5, a: Math.atan2(q.ny * s, q.nx * s), i }); } return out.filter((q) => q.x > 15 && q.x < 352); }
function railLamp(g, q, metal, v) {
  const c = metal === 'brass' ? CUTS[1] : CUTS[0], X = (u, w) => [q.x + Math.cos(q.a) * u - Math.sin(q.a) * w, q.y + Math.sin(q.a) * u + Math.cos(q.a) * w], b = hex(c[2], c[0], v), t = hex(c[1], c[3], v);
  line(g, [X(-5, 0), X(-1, 0)], INK.key, 4.6); line(g, [X(-5, 0), X(-1, 0)], METAL[metal][1], 3);
  poly(g, [X(-2.5, 0), X(0, -3.6), X(6.5, 0), X(0, 3.6)], b, 1.3); poly(g, [X(-2.5, 0), X(0, -3.6), X(6.5, 0)], t); line(g, [X(-1, -1.4), X(2.5, -1.2)], '#fff', 0.7);
}
const side = (pts, d, ox, oy) => pts.map((p) => [p.x + p.nx * d + (ox || 0), p.y + p.ny * d + (oy || 0)]);

function base(g, T) {
  const rnd = seeded(4711), A = T.arch;
  // --- printed sheet ---
  g.save(); g.beginPath(); g.moveTo(8, H); g.lineTo(8, A.cy); g.arc(A.cx, A.cy, A.r, Math.PI, TAU); g.lineTo(392, H); g.closePath(); g.clip();
  vortex(g, 200, 464, 330, rnd, 1300);
  // the sky burns crimson and violet at the far end, embers streaming down from it
  const sky = g.createLinearGradient(0, 0, 0, 360); sky.addColorStop(0, '#3A1040'); sky.addColorStop(0.3, '#7A1E55'); sky.addColorStop(0.62, 'rgba(84,34,110,.75)'); sky.addColorStop(1, 'rgba(30,40,90,0)'); g.fillStyle = sky; g.fillRect(0, 0, W, 360);
  brush(g, -20, 0, 420, 250, ['#D9466A', '#F07A5A', '#8E2C78', '#4A1B66', '#B02E6A', '#FFB07A'], 420, 2.2, rnd);
  bloom(g, 300, 60, 170, '#FF8A5E', 0.55); bloom(g, 200, 256, 120, '#FF9FD0', 0.5); bloom(g, 60, 150, 120, '#7A4BE0', 0.5);
  for (let i = 0; i < 46; i++) { const x = rnd() * 390, y = rnd() * 300, l = 3 + rnd() * 10; g.globalAlpha = 0.35 + rnd() * 0.5; line(g, [[x, y], [x - l * 0.6, y + l * 0.85]], pick(rnd, ['#FFD9B0', '#FFF3E4', '#FF9D7A']), 0.7 + rnd() * 1.6); } g.globalAlpha = 1;
  if (T.backdrop) { g.globalAlpha = 0.6; g.drawImage(T.backdrop, 0, 0, W, H); g.globalAlpha = 1; }
  // crystal burst under the pop bumpers
  for (let i = 0; i < 15; i++) { const a = i / 15 * TAU + 0.2, d = 62 + (i % 3) * 9; shard(g, 200 + Math.cos(a) * d * 1.12, 258 + Math.sin(a) * d * 0.92, 19 + (i % 4) * 4, 5.5, a, [1, 3, 4, 1, 0][i % 5]); }
  bloom(g, 200, 258, 74, '#FFE4F4', 0.8);
  // energy looping out of the doorway
  energy(g, [130, 420], [44, 290], 26, '#FF4FA8', 1.5, rnd); energy(g, [270, 420], [340, 300], -24, '#FF4FA8', 1.4, rnd); energy(g, [130, 510], [30, 545], 14, '#6FE9FF', 1.2, rnd); energy(g, [270, 510], [345, 548], -14, '#6FE9FF', 1.2, rnd);
  // the crystal city on both banks, melting into mist
  river(g, 150, 250, 572, H, 200, rnd);
  const M = (p) => p.map((q) => [400 - q[0], q[1]]);
  [[94, 9, 48, 1], [110, 11, 62, 0], [128, 9, 44, 2]].forEach((q) => { tower(g, q[0], 596, q[1], q[2], q[3], 1, 0.62); tower(g, 372 - q[0], 596, q[1], q[2], q[3] + 1, -1, 0.62); });
  const far = [[0, 566], [60, 572], [120, 578], [166, 576], [198, 572], [186, 588], [176, 616], [170, 700], [0, 700]]; hill(g, far, '#6CC9CC', '#2A7F95', rnd); hill(g, M(far), '#6CC9CC', '#2A7F95', rnd);
  [1, -1].forEach((d) => { const X = (v) => (d > 0 ? v : 372 - v); castle(g, X(104), 668, 25, 118, d > 0 ? 1 : 2, d, 0.16); });
  const near = [[0, 612], [50, 622], [96, 640], [130, 652], [158, 662], [160, 690], [146, 730], [140, H], [0, H]]; hill(g, near, '#2F8195', '#0F2D4C', rnd); hill(g, M(near), '#2F8195', '#0F2D4C', rnd);
  [1, -1].forEach((d) => { const X = (v) => (d > 0 ? v : 372 - v); castle(g, X(46), 672, 34, 172, d > 0 ? 0 : 1, d, 0); });
  mist(g, 0, 640, 380, 36, '#4FB9BE', 9, rnd); sparks(g, 10, 20, 360, 540, 130, rnd);
  // engraved silver seal that carries the mode lamps
  g.beginPath(); g.arc(200, 464, 91, 0, TAU); g.arc(200, 464, 43, 0, TAU, true); g.fillStyle = 'rgba(16,12,34,.8)'; g.fill();
  [[91, 4], [84, 0.9], [48, 0.9], [43, 3]].forEach((q) => { disc(g, 200, 464, q[0], null, q[1] + 1.6, INK.key); disc(g, 200, 464, q[0], null, q[1], steel(g, 110, 374, 290, 554)); });
  for (let i = 0; i < 9; i++) { const a = 0.36 + i * 0.303, x = 200 + Math.cos(a) * 66, y = 464 + Math.sin(a) * 66; g.save(); g.translate(x, y); g.rotate(a + Math.PI / 2); g.strokeStyle = 'rgba(201,211,220,.75)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-8, 4); g.bezierCurveTo(-8, -9, 6, -8, 4, 1); g.bezierCurveTo(3, 6, -3, 4, -1, 0); g.stroke(); g.restore(); }
  // printed captions beside each ability target
  T.orbs.forEach((o) => {
    const left = o.x < 200, w = o.name.length * 4.6 + 12, x = left ? o.x + 17 : o.x - 17 - w;
    poly(g, [[x, o.y - 8], [x + w, o.y - 8], [x + w, o.y + 5], [x, o.y + 5]], INK.cream, 1.4); label(g, o.name, x + w / 2, o.y + 2.2, 10, INK.key);
  });
  [['BLACK SWAN', 47, 186], ['FOXFIRE', 334, 133]].forEach((c) => { const w = c[0].length * 4.3 + 9; poly(g, [[c[1] - w / 2, c[2] - 7], [c[1] + w / 2, c[2] - 7], [c[1] + w / 2, c[2] + 5], [c[1] - w / 2, c[2] + 5]], INK.cream, 1.3); label(g, c[0], c[1], c[2] + 2.4, 9.4, INK.key); });
  INSERTS.forEach((q) => insert(g, q, 0));
  // warm general illumination from bulbs hidden under the plastics
  g.globalCompositeOperation = 'soft-light';
  [[60, 600, 130], [310, 600, 130], [200, 256, 130], [60, 200, 90], [330, 200, 100], [200, 90, 140], [40, 400, 80], [330, 400, 80]].forEach((q) => { const l = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], q[2]); l.addColorStop(0, 'rgba(255,226,160,.75)'); l.addColorStop(1, 'rgba(255,226,160,0)'); g.fillStyle = l; g.fillRect(q[0] - q[2], q[1] - q[2], q[2] * 2, q[2] * 2); });
  g.globalCompositeOperation = 'source-over';
  // scuffs from a few thousand games, clear-coated over
  for (let i = 0; i < 60; i++) { const x = 60 + rnd() * 270, y = 330 + rnd() * 320, a = -1.57 + (rnd() - 0.5) * 0.9, l = 5 + rnd() * 20; line(g, [[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], 'rgba(255,245,220,' + (0.03 + rnd() * 0.07) + ')', 0.7); }
  g.restore();

  // --- shooter lane: bare maple with a routed ball groove ---
  wood(g, 362, 240, 30, H - 240, '#C98F4E', rnd);
  const gr = g.createLinearGradient(364, 0, 390, 0); gr.addColorStop(0, 'rgba(50,22,6,.65)'); gr.addColorStop(0.35, 'rgba(50,22,6,.12)'); gr.addColorStop(0.62, 'rgba(255,235,190,.3)'); gr.addColorStop(1, 'rgba(50,22,6,.5)'); g.fillStyle = gr; g.fillRect(362, 240, 30, H - 240);
  // --- corners above the arch: black panels with a printed star field, and flasher domes ---
  g.save(); g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, A.cy); g.lineTo(392, A.cy); g.arc(A.cx, A.cy, A.r, 0, Math.PI, true); g.lineTo(0, A.cy); g.closePath(); g.fillStyle = '#150F22'; g.fill(); g.clip();
  [0, 1].forEach((i) => { for (let k = 0; k < 6; k++) shard(g, i ? 392 - k * 17 : 8 + k * 17, 96 - k * 17, 20, 6, i ? 2.2 : 0.95, k + i); for (let k = 0; k < 4; k++) disc(g, i ? 370 : 30, 44, 22 + k * 4, null, 0.8, 'rgba(201,211,220,.5)'); }); g.restore();
  T.flashers.forEach((f) => { disc(g, f.x + 2, f.y + 4, 17, 'rgba(0,0,0,.5)'); disc(g, f.x, f.y, 17, steel(g, f.x - 17, f.y - 17, f.x + 17, f.y + 17), 1); const d = g.createRadialGradient(f.x - 5, f.y - 6, 1, f.x, f.y, 14); d.addColorStop(0, '#F08A72'); d.addColorStop(0.3, '#B32A20'); d.addColorStop(1, '#4C0D0B'); disc(g, f.x, f.y, 13.5, d, 1); });
  // --- wooden side rails and steel ball guides ---
  wood(g, 0, A.cy - 6, 7, H, '#8A5427', rnd); wood(g, 393, A.cy - 6, 7, H, '#8A5427', rnd);
  const arch = []; for (let i = 0; i <= 60; i++) { const a = Math.PI + Math.PI * i / 60; arch.push([A.cx + A.r * Math.cos(a), A.cy + A.r * Math.sin(a)]); }
  [arch.concat([[392, 706]]), [[8, 200], [8, 570]], [[362, 250], [362, 706], [392, 706]]].forEach((p) => {
    line(g, p, 'rgba(0,0,0,.42)', 8, 4, 7); line(g, p, INK.key, 7.5); line(g, p, '#77756F', 5.4); line(g, p, '#C9C5BB', 3.4, -0.4, -0.5); line(g, p, '#FFFDF5', 1.1, -0.9, -1);
  });
  // brass collars clamp the guides to the cabinet
  const collar = (x, y, a) => { const c = Math.cos(a) * 5, d = Math.sin(a) * 5; line(g, [[x - c + 2, y - d + 3], [x + c + 2, y + d + 3]], 'rgba(0,0,0,.4)', 9.5); g.lineCap = 'butt'; [[INK.key, 11, 1], [METAL.brass[1], 9, 0.86], [METAL.brass[2], 4.6, 0.86], [METAL.brass[3], 1.3, 0.86]].forEach((q, i) => { g.beginPath(); const o = i > 1 ? -(i - 1) * 1.1 : 0; g.moveTo(x - c * q[2] + o * Math.abs(Math.sin(a)), y - d * q[2] + o * Math.abs(Math.cos(a))); g.lineTo(x + c * q[2] + o * Math.abs(Math.sin(a)), y + d * q[2] + o * Math.abs(Math.cos(a))); g.strokeStyle = q[0]; g.lineWidth = q[1]; g.stroke(); }); };
  [250, 330, 410, 490].forEach((y) => { collar(8, y, Math.PI / 2); if (y > 250) collar(362, y, Math.PI / 2); }); [590, 660].forEach((y) => collar(362, y, Math.PI / 2));
  [6, 14, 22, 30, 38, 46, 54].forEach((i) => { const a = Math.PI + Math.PI * i / 60; collar(A.cx + A.r * Math.cos(a), A.cy + A.r * Math.sin(a), a + Math.PI / 2); });
  for (let i = 5; i < 60; i += 10) { const a = Math.PI + Math.PI * i / 60; screw(g, A.cx + (A.r + 8) * Math.cos(a), A.cy + (A.r + 8) * Math.sin(a), 3, i); }

  // --- slingshot plastics: printed, edge-lit, screwed down ---
  [1, -1].forEach((d) => {
    const X = (x) => (d > 0 ? x : 362 - (x - 8) * 80 / 110), Q = (p) => p.map((c) => [X(c[0]), c[1]]), plastic = Q([[12, 586], [104, 663], [100, 678], [62, 684], [12, 662]]);
    poly(g, Q([[8, 572], [118, 664], [118, 700], [8, 700]]), '#0E0B0A');
    g.save(); g.translate(3, 6); poly(g, plastic, 'rgba(0,0,0,.6)'); g.restore(); poly(g, plastic, INK.red, 3.4);
    g.save(); poly(g, plastic, INK.red); g.clip();
    vortex(g, X(16), 672, 110, seeded(d > 0 ? 31 : 57), 260); g.globalAlpha = 0.45; g.fillStyle = '#5B1C6B'; g.fillRect(X(60) - 60, 570, 120, 130); g.globalAlpha = 1; brush(g, X(60) - 50, 590, 100, 90, ['#D9466A', '#8E2C78', '#FFB07A'], 40, 0.7, seeded(8));
    castle(g, X(36), 696, 21, 84, d > 0 ? 2 : 0, -d, 0); tower(g, X(74), 700, 11, 38, 1, -d, 0.1); g.restore();
    poly(g, plastic, null, 1.5, 'rgba(255,240,205,.85)'); g.globalAlpha = 0.16; poly(g, Q([[12, 588], [34, 606], [12, 640]]), '#fff'); g.globalAlpha = 1;
    screw(g, X(18), 600, 3.4, 0.4); screw(g, X(93), 666, 3.4, 1.2); screw(g, X(19), 655, 3.4, 2);
    // white rubber stretched over the two posts
    const rub = Q([[9, 571], [117, 661]]); line(g, rub, 'rgba(0,0,0,.45)', 8, 3, 7); line(g, rub, INK.key, 8.4); line(g, rub, '#D8D2C4', 6.4); line(g, rub, '#FFFEF8', 2.4, 0, -1.2);
    const p = [X(10), 572]; disc(g, p[0], p[1], 8, '#EFEBDF', 1.2); disc(g, p[0], p[1], 5, INK.yellow, 0.8); screw(g, p[0], p[1], 2.2, 0.9);
  });
  // --- drain and apron ---
  const dr = g.createLinearGradient(0, 690, 0, 740); dr.addColorStop(0, 'rgba(0,0,0,0)'); dr.addColorStop(1, '#000'); g.fillStyle = dr; g.fillRect(110, 690, 180, 70);
  [1, -1].forEach((d) => {
    const X = (x) => (d > 0 ? x : 370 - x + (x > 110 ? 30 * (x - 110) / 64 : 0)), Q = (p) => p.map((c) => [X(c[0]), c[1]]), ap = Q([[0, 676], [70, 692], [140, 712], [172, 736], [176, H], [0, H]]);
    g.save(); g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 10; poly(g, ap, INK.plum); g.restore(); const af = g.createLinearGradient(0, 676, 0, H); af.addColorStop(0, '#4A2560'); af.addColorStop(1, '#170C24'); poly(g, ap, af, 2.4);
    { const lip = Q([[118, 705.7], [140, 712], [172, 736], [176, H]]); line(g, lip, 'rgba(0,0,0,.5)', 6, 0, 4); line(g, lip, INK.key, 6); line(g, lip, METAL.brass[1], 4.2); line(g, lip, METAL.brass[2], 2, -0.3, -0.6); line(g, lip, METAL.brass[3], 0.7, -0.4, -1.1); line(g, Q([[2, 678], [70, 693.5], [118, 706]]), INK.silver, 1.6); [[118, 705.7], [140, 712], [172, 736]].forEach((q) => screw(g, X(q[0]), q[1], 2.4, q[0])); }
    g.save(); g.translate(d > 0 ? 62 : 300, 731); g.rotate(d * 0.12); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-46, -14, 95, 38); g.fillStyle = INK.cream; g.fillRect(-47, -16, 94, 37); g.strokeStyle = INK.key; g.lineWidth = 0.8; g.strokeRect(-47, -16, 94, 37); g.strokeStyle = INK.red; g.strokeRect(-45, -14, 90, 33);
    if (d > 0) { label(g, 'INSTRUCTIONS', 0, -5, 8.5, INK.red); ['LIGHT 5 CRYSTALS FOR LIGHT LEAP', 'LOCK 3 BALLS FOR MULTIBALL', 'FINISH ALL 5 LAMPS FOR KEEPER'].forEach((t, i) => label(g, t, 0, 2.5 + i * 6.5, 6.2, INK.key)); }
    else { label(g, '3 BALLS PER GAME', 0, -4, 9, INK.red); label(g, 'JACKPOT 8,000', 0, 5.5, 8, INK.key); label(g, 'KEEPER 50,000', 0, 14, 8, INK.key); }
    g.restore();
  });
  // ramp shadows on the playfield
  T.ramps.forEach((rp) => {
    const P = rp.path; [CAGE, BED, -BED, -CAGE].forEach((d) => line(g, P.map((p) => [p.x + p.nx * d + 4 + p.z * 0.45, p.y + p.ny * d + 5 + p.z * 0.75]), 'rgba(4,6,24,.26)', 2.2));
    posts(rp).forEach((q) => { disc(g, q.fx + 2, q.fy + 3, 5.5, 'rgba(0,0,0,.45)'); disc(g, q.fx, q.fy, 5, steel(g, q.fx - 5, q.fy - 5, q.fx + 5, q.fy + 5), 1); });
  });
}

// Turned posts that hold the wire up off the playfield
function posts(rp) { const P = rp.path, n = P.length - 1; return [0.27, 0.66, 0.9].map((t) => { const q = P[Math.round(n * t)]; return { x: q.x, y: q.y + 3, fx: q.x + 1, fy: q.y + 5 + q.z * 0.8 }; }); }

// Hardware that hangs above the ball: ramp mouths, steel wireforms, glass glare.
function over(g, T) {
  T.ramps.slice().reverse().forEach((rp) => {
    const P = rp.path, m = P.slice(0, 15), L = side(m, 13), Rr = side(m, -13), M = METAL[rp.metal], brass = rp.metal === 'brass', cut = brass ? CUTS[1] : CUTS[0];
    posts(rp).forEach((q) => { line(g, [[q.fx, q.fy], [q.x, q.y]], INK.key, 5); line(g, [[q.fx, q.fy], [q.x, q.y]], M[1], 3.2); line(g, [[q.fx, q.fy], [q.x, q.y]], M[3], 0.9, -0.8); });
    // way in: a stained-glass chute in a metal frame, with a riveted flap the ball rolls up
    g.globalAlpha = 0.72; for (let i = 0; i < 14; i++) { const l = side([P[i], P[i + 1]], 12), r = side([P[i], P[i + 1]], -12), c = [P[i], P[i + 1]].map((p) => [p.x, p.y]); poly(g, [l[0], l[1], c[1], c[0]], cut[i % 4 < 2 ? 1 : 2]); poly(g, [r[0], r[1], c[1], c[0]], cut[i % 4 < 2 ? 2 : 1]); } g.globalAlpha = 1;
    [2, 6, 10].forEach((i, k) => { const p = P[i], q = P[i + 3], v = [[p.x - 8, p.y], [q.x, q.y - 1], [p.x + 8, p.y], [p.x + 8, p.y - 4], [q.x, q.y - 5], [p.x - 8, p.y - 4]]; poly(g, v, k === 2 ? INK.yellow : INK.cream, 0.9); });
    [L, Rr].forEach((e) => { line(g, e, INK.key, 4.8); line(g, e, M[1], 3.2); line(g, e, M[3], 1, -0.7, -0.6); });
    rail(g, P, 14, P.length - 1, rp.metal);
    { const p = P[14], w = 13.5; line(g, [[p.x - w, p.y], [p.x + w, p.y]], INK.key, 6.4); line(g, [[p.x - w, p.y], [p.x + w, p.y]], M[1], 4.6); line(g, [[p.x - w, p.y - 1], [p.x + w, p.y - 1]], M[3], 1); screw(g, p.x - 10, p.y, 1.8, 0.4); screw(g, p.x + 10, p.y, 1.8, 1.3); }
    const f = P[0]; poly(g, [[f.x - 13, f.y - 3], [f.x + 13, f.y - 3], [f.x + 15, f.y + 11], [f.x - 15, f.y + 11]], steel(g, f.x - 15, f.y, f.x + 15, f.y + 11), 1.2); screw(g, f.x - 9, f.y + 1.5, 2, 0.4); screw(g, f.x + 9, f.y + 1.5, 2, 1.4);
    const z = P[P.length - 1]; line(g, [[z.x - CAGE, z.y], [z.x + CAGE, z.y]], INK.key, 4.6); line(g, [[z.x - CAGE, z.y], [z.x + CAGE, z.y]], M[2], 2.8);   // end ring
  });
  // playfield glass: two hard-edged streaks of room light
  g.fillStyle = 'rgba(255,250,235,.035)'; poly(g, [[0, 330], [0, 210], [260, 0], [330, 0]], g.fillStyle); poly(g, [[0, 372], [0, 350], [370, 0], [390, 0]], g.fillStyle);
}

/* ---------- 5. Backglass ---------- */
// Engraved capitals: dark halo, bevelled edge, brushed-metal face with a bright horizon
function lettering(g, text, x, y, size, metal, gap) {
  g.save(); g.font = size + 'px ' + TITLE; g.textAlign = 'center'; g.lineJoin = 'round'; if ('letterSpacing' in g) g.letterSpacing = (gap || 0) + 'px';
  g.shadowColor = 'rgba(8,6,24,.95)'; g.shadowBlur = size * 0.4; g.strokeStyle = '#0B0818'; g.lineWidth = size * 0.17; g.strokeText(text, x, y + size * 0.03); g.strokeText(text, x, y + size * 0.03); g.shadowBlur = 0; g.shadowColor = 'transparent';
  g.strokeStyle = metal[3]; g.lineWidth = size * 0.085; g.strokeText(text, x, y + size * 0.012); g.strokeStyle = metal[0]; g.lineWidth = size * 0.05; g.strokeText(text, x - size * 0.008, y - size * 0.012);
  const f = g.createLinearGradient(0, y - size * 0.72, 0, y); f.addColorStop(0, metal[0]); f.addColorStop(0.42, metal[1]); f.addColorStop(0.52, metal[2]); f.addColorStop(0.62, metal[0]); f.addColorStop(1, metal[1]); g.fillStyle = f; g.fillText(text, x, y); g.restore();
}
const SILVER = ['#FFFFFF', '#B4C6D6', '#5D7088', '#1D2940'], GOLD = ['#FFF6CF', '#F2C25C', '#A8691F', '#3B1D0C'];
// Always composed on a 400-wide sheet; h is whatever height the glass has.
function backglass(g, h) {
  const rnd = seeded(2024), cy = h * 0.56, k = Math.max(0.62, Math.min(1.15, h / 560)), b = h + 8;
  vortex(g, 200, cy, 330, rnd, 1700);
  // crimson and violet weather rolling in from the top corners
  const sky = g.createLinearGradient(0, 0, 0, h * 0.5); sky.addColorStop(0, 'rgba(58,16,70,.95)'); sky.addColorStop(0.45, 'rgba(110,30,96,.6)'); sky.addColorStop(1, 'rgba(40,40,110,0)'); g.fillStyle = sky; g.fillRect(0, 0, 400, h * 0.5);
  brush(g, -30, -10, 460, h * 0.3, ['#D9466A', '#F07A5A', '#8E2C78', '#4A1B66', '#7C2A8C', '#2B2C78'], 330, 2.4, rnd); bloom(g, 370, 20, 190, '#FF8A5E', 0.7); bloom(g, 20, 60, 170, '#7446D8', 0.55);
  [[52, 0.36, 24, -0.6, 1], [348, 0.4, 26, 0.7, 3], [96, 0.47, 15, 0.4, 4], [316, 0.52, 14, -0.9, 0], [24, 0.5, 13, 1.1, 0], [380, 0.27, 18, -0.4, 4], [128, 0.4, 9, 1.4, 3], [274, 0.42, 9, 0.2, 1]].forEach((q) => shard(g, q[0], h * q[1], q[2], q[2] * 0.27, q[3], q[4]));
  // Eternalia in its valley. Three banks of hills step down to the river, each paler and smaller toward the light.
  const hz = cy + 58 * k, Z = (v) => hz + v * k, both = (fn) => { fn((v) => v, 1); fn((v) => 400 - v, -1); }, land = (p) => (X) => p.map((q) => [X(q[0]), q[1]]);
  river(g, 150, 250, Z(1), b, 200, rnd);
  both((X, d) => { [[150, 7, 30], [140, 9, 42], [128, 8, 34], [115, 11, 54], [101, 9, 40]].forEach((q, i) => tower(g, X(q[0]), Z(14), q[1] * k, q[2] * k, i, d, 0.72)); hill(g, land([[0, Z(-12)], [60, Z(-6)], [110, Z(0)], [150, Z(3)], [182, Z(3)], [198, Z(3)], [187, Z(13)], [172, Z(34)], [160, Z(70)], [0, Z(70)]])(X), '#9BE6E0', '#4FAFB8', rnd); });
  both((X, d) => { castle(g, X(118), Z(74), 26 * k, 112 * k, d > 0 ? 2 : 0, d, 0.38); castle(g, X(84), Z(74), 28 * k, 140 * k, d > 0 ? 1 : 2, d, 0.3); hill(g, land([[0, Z(26)], [70, Z(34)], [120, Z(44)], [150, Z(50)], [164, Z(60)], [156, Z(90)], [140, b], [0, b]])(X), '#4FA9B2', '#1C5575', rnd); });
  mist(g, 30, Z(40), 340, 30 * k, '#8FF0E4', 9, rnd);
  both((X, d) => castle(g, X(34), b + 6, 56 * k, 306 * k, d > 0 ? 0 : 1, d, 0));
  energy(g, [178, cy - 14], [-12, cy - 120 * k], 46, '#FF4FA8', 2.3, rnd); energy(g, [222, cy - 16], [412, cy - 132 * k], -50, '#FF4FA8', 2.3, rnd);
  mist(g, 0, b - 80 * k, 400, 60 * k, '#3FA7B4', 20, rnd);
  sparks(g, 0, 0, 400, h, 170, rnd);
  // the ledge, and three travellers in front of the light
  const lg = g.createLinearGradient(0, b - 60 * k, 0, b); lg.addColorStop(0, '#2B3A5E'); lg.addColorStop(1, '#0C0A1C'); g.fillStyle = lg; const y = (v) => b - v * k; const ledge = [[60, 0], [84, 22], [112, 30], [134, 42], [170, 40], [204, 47], [240, 41], [268, 43], [296, 27], [322, 20], [346, 0]].map((q) => [q[0], y(q[1])]); poly(g, ledge, lg);
  g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.8; line(g, ledge.slice(1, -1), '#8FF6EA', 1.6); g.restore(); brush(g, 90, y(24), 200, 30 * k, ['#0C0A1C', '#1D3350', '#33557A'], 40, 1.2, seeded(5));
  traveller(g, 134, y(40), 1.42 * k, { cape: '#23407E', dark: '#0C1430', hair: '#C98A3E' }); traveller(g, 278, y(36), 1.46 * k, { cape: '#1D5B4C', dark: '#081F1E', hair: '#2F1C16', streak: '#8A5A3C' });
  traveller(g, 200, y(38), 1.28 * k, { cape: '#8C1F55', dark: '#300B2A', hair: '#EDBE62', long: true, arm: true });
  const v = g.createRadialGradient(200, cy, 150, 200, cy, Math.max(330, h * 0.62)); v.addColorStop(0, 'rgba(8,5,20,0)'); v.addColorStop(1, 'rgba(8,5,20,.6)'); g.fillStyle = v; g.fillRect(0, 0, 400, h);
}
function backglassTitle(g, h) {
  const z = Math.min(1, h / 480), y = h > 480 ? 74 : 56; lettering(g, 'LOST CITIES', 200, y, 64 * z, SILVER, 1); lettering(g, 'PINBALL', 200, y + 46 * z, 38 * z, GOLD, 7);
}

// ----- Cabinet front: the jewelled start button, the ending plaque and its mode gems -----
// A ring of turned metal: colour swings round it the way light does on a polished bezel
function ring(g, x, y, r, w, metal) {
  const c = METAL[metal]; g.lineCap = 'butt'; g.lineWidth = w + 2.4; g.strokeStyle = INK.key; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
  for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, t = 0.5 + 0.32 * Math.cos(a * 2 + 1.5) + 0.26 * Math.cos(a + 2.2); g.beginPath(); g.arc(x, y, r, a, a + TAU / 72 + 0.02); g.lineWidth = w; g.strokeStyle = t < 0.5 ? hex(c[0], c[1], t * 2) : hex(c[1], c[3], t * 2 - 1); g.stroke(); }
}
// Round brilliant seen from above. c = [lit, body, shade, rim]; t turns the light, lit = 0 to 1
function brilliant(g, x, y, r, c, n, t, lit, table) {
  const P = (k, q) => { const a = (k / n) * TAU - Math.PI / 2; return [x + Math.cos(a) * r * q, y + Math.sin(a) * r * q]; }, T = table, M = (1 + T) / 2 + 0.02;
  const face = (p, k, s) => { const a = (k / n) * TAU - Math.PI / 2, f = 0.5 + 0.5 * Math.cos(a + 2.3) , w = 0.5 + 0.5 * Math.sin(t * 1.3 + k * 2.4 + s * 1.7), v = Math.min(1, f * 0.6 + w * 0.45) * (0.35 + 0.65 * lit); poly(g, p, v < 0.5 ? hex(c[2], c[1], v * 2) : hex(c[1], c[0], v * 2 - 1), 0.7, hex(c[1], c[3], 0.35 + lit * 0.3)); };
  for (let k = 0; k < n; k++) { face([P(k, 1), P(k + 0.5, 1), P(k + 0.5, M)], k + 0.2, 0); face([P(k + 0.5, 1), P(k + 1, 1), P(k + 0.5, M)], k + 0.8, 1); face([P(k, 1), P(k + 0.5, M), P(k, T), P(k - 0.5, M)], k, 2); face([P(k, T), P(k + 0.5, M), P(k + 1, T)], k + 0.5, 3); }
  const top = []; for (let k = 0; k < n; k++) top.push(P(k, T)); const q = g.createLinearGradient(x - r * T, y - r * T, x + r * T, y + r * T);
  q.addColorStop(0, hex(c[1], c[3], 0.3 + lit * 0.7)); q.addColorStop(0.55, hex(c[2], c[0], 0.2 + lit * 0.75)); q.addColorStop(1, hex(c[2], c[1], 0.3 + lit * 0.6)); poly(g, top, q, 1, hex(c[1], c[3], 0.6));
}
// 200 x 200. t = seconds, or 0 when motion is reduced
function startGem(g, t, still) {
  g.clearRect(0, 0, 200, 200); const pulse = still ? 0.8 : 0.72 + 0.28 * Math.sin(t * 2.2);
  bloom(g, 100, 100, 100, '#59E0D4', 0.5 * pulse, 'source-over'); disc(g, 100, 105, 84, 'rgba(0,0,0,.55)');
  // eight crystal points behind the bezel, like a compass rose
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, L = k % 2 ? 90 : 98, X = (u, v) => [100 + Math.cos(a) * u - Math.sin(a) * v, 100 + Math.sin(a) * u + Math.cos(a) * v], q = CUTS[k % 2 ? 1 : 0]; poly(g, [X(70, -11), X(L, 0), X(70, 11)], q[1], 1.4); poly(g, [X(70, -11), X(L, 0), X(70, 0)], q[0]); }
  ring(g, 100, 100, 77, 9, 'brass'); disc(g, 100, 100, 71, '#1A1030'); ring(g, 100, 100, 58, 5, 'brass');
  for (let k = 0; k < 20; k++) { const a = k / 20 * TAU - Math.PI / 2, x = 100 + Math.cos(a) * 67, y = 100 + Math.sin(a) * 67, on = still ? 0.8 : Math.pow(0.5 + 0.5 * Math.cos((k / 20 * 4 - t * 0.9) * TAU), 2); disc(g, x, y, 4, hex('#5B3414', '#FFE9A6', on), 0.9); if (on > 0.4) { disc(g, x, y, 1.8, '#FFFBEA'); bloom(g, x, y, 10, '#FFC864', on * 0.7); } }
  brilliant(g, 100, 100, 55, CUTS[0], 10, still ? 1 : t, 0.75 + 0.25 * pulse, 0.7);
  for (let k = 0; k < 5; k++) { const a = k / 5 * TAU - Math.PI / 2, x = 100 + Math.cos(a) * 56, y = 100 + Math.sin(a) * 56; disc(g, x, y, 4.2, METAL.brass[2], 1.1); disc(g, x - 1, y - 1.2, 1.4, '#FFF6D2'); }   // claws
  const s = still ? 0.6 : Math.max(0, Math.sin(t * 1.7)); g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = s; line(g, [[66, 57], [66, 81]], '#fff', 1.2); line(g, [[54, 69], [78, 69]], '#fff', 1.2); g.restore(); bloom(g, 66, 69, 9, '#FFFFFF', s);
}
function modeGem(g, i, lit) {                       // 60 x 60: a jewel in a brass cup, dark until its mode is cleared
  if (lit) bloom(g, 30, 30, 30, CUTS[i][1], 0.95, 'source-over'); disc(g, 30, 32, 22, 'rgba(0,0,0,.5)'); ring(g, 30, 30, 20, 4, lit ? 'brass' : 'chrome'); brilliant(g, 30, 30, 17, lit ? CUTS[i] : ['#54506E', '#332E4C', '#191530', '#77728F'], 8, i, lit ? 1 : 0.35, 0.55);
  if (lit) { line(g, [[24, 18], [24, 28]], '#fff', 1); line(g, [[19, 23], [29, 23]], '#fff', 1); }
}
// Ending plaque: midnight glass in a brass frame with a pointed crest and crystals growing out of the corners
function plaque(g, w, h) {
  const rnd = seeded(77), m = 15, top = 34, cx = w / 2, edge = (k) => [[m + k, h - m - k - 14], [m + k, top + 18 + k * 0.4], [m + 18 + k * 0.4, top + k], [cx - 58, top + k], [cx - 30, top - 14 + k], [cx, top - 24 + k], [cx + 30, top - 14 + k], [cx + 58, top + k], [w - m - 18 - k * 0.4, top + k], [w - m - k, top + 18 + k * 0.4], [w - m - k, h - m - k - 14], [w - m - k - 14, h - m - k], [m + k + 14, h - m - k]];
  const cluster = (x, y, a, s) => [[-0.75, 0.62, 1], [0.8, 0.6, 3], [-0.38, 0.86, 4], [0.42, 0.84, 1], [0, 1.1, 0]].forEach((q) => { const A = a + q[0], L = 34 * q[1] * s; shard(g, x + Math.cos(A) * L * 0.6, y + Math.sin(A) * L * 0.6, L, L * 0.26, A, q[2]); });
  cluster(m + 12, top + 12, -2.36, 0.72); cluster(w - m - 12, top + 12, -0.78, 0.72); cluster(m + 12, h - m - 12, 2.36, 0.66); cluster(w - m - 12, h - m - 12, 0.78, 0.66);
  g.save(); g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 18; g.shadowOffsetY = 8; poly(g, edge(0), '#0E0A24'); g.restore();
  g.save(); g.beginPath(); edge(0).forEach((p) => g.lineTo(p[0], p[1])); g.closePath(); g.clip(); const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#3C1B58'); q.addColorStop(0.45, '#1D1744'); q.addColorStop(1, '#0C2440'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  brush(g, 0, 0, w, h, ['#7A3A9C', '#2E5FA0', '#1F8C9C', '#A03B7C'], 90, 2.5, rnd); bloom(g, cx, h * 0.44, w * 0.42, '#2FA9B4', 0.4); sparks(g, 10, 10, w - 20, h - 20, 60, rnd); g.restore();
  const E = edge(0).concat([edge(0)[0], edge(0)[1]]); line(g, E, INK.key, 9); line(g, E, METAL.brass[0], 6.6); line(g, E, METAL.brass[1], 5); line(g, E, METAL.brass[2], 2.4, -0.5, -0.8); line(g, E, METAL.brass[3], 0.8, -0.8, -1.4);
  const I = edge(9); line(g, I.concat([I[0]]), 'rgba(239,197,108,.55)', 1);
  edge(0).filter((_, i) => i < 3 || i > 7).forEach((p) => { disc(g, p[0], p[1], 3.6, METAL.brass[2], 1); disc(g, p[0] - 1, p[1] - 1, 1.2, '#FFF6D2'); });
  ring(g, cx, top - 16, 13, 4, 'brass'); brilliant(g, cx, top - 16, 11, CUTS[3], 8, 2, 1, 0.5);
}
function fallingShard(g, p) { g.save(); g.globalAlpha = p.a; shard(g, p.x, p.y, p.s, p.s * 0.3 * (0.35 + 0.65 * Math.abs(Math.cos(p.r * 1.7))), p.r, p.c); g.restore(); }

/* ---------- 6. Dot-matrix display ---------- */
const FONT = {};
(' :0000000000|!:00005F0000|\':0004030000|+:08083E0808|,:0050300000|-:0808080808|.:0060600000|/:2010080402|0:3E4141413E|1:00427F4000|2:4261514946|3:2141454B31|4:1814127F10|5:2745454539|6:3C4A494930|7:0171090503|8:3649494936|9:064949291E|' +
 'A:7E1111117E|B:7F49494936|C:3E41414122|D:7F4141221C|E:7F49494941|F:7F09090901|G:3E4149497A|H:7F0808087F|I:00417F4100|J:2040413F01|K:7F08142241|L:7F40404040|M:7F020C027F|N:7F0408107F|O:3E4141413E|P:7F09090906|Q:3E4151215E|R:7F09192946|S:4649494931|T:01017F0101|U:3F4040403F|V:1F2040201F|W:3F4038403F|X:6314081463|Y:0708700807|Z:6151494543')
  .split('|').forEach((e) => { FONT[e[0]] = e.slice(2).match(/../g).map((x) => parseInt(x, 16)); });
function makeDmd(canvas) {
  const w = 128, h = 32, buf = new Uint8Array(w * h), shown = new Uint8Array(w * h).fill(9), g = canvas.getContext('2d'); let px = 0, dots = [];
  function size(cssW) {
    const n = Math.max(2, Math.round(cssW * Math.min(3, window.devicePixelRatio || 1) / w)); if (n === px) return; px = n;
    canvas.width = w * n; canvas.height = h * n; shown.fill(9);
    dots = ['#2B1509', '#8A3D0C', '#FF8A1E'].map((c, i) => { const d = document.createElement('canvas'); d.width = d.height = n; const q = d.getContext('2d'); q.fillStyle = i === 2 ? '#4A1D06' : '#120904'; q.fillRect(0, 0, n, n); q.fillStyle = c; q.beginPath(); q.arc(n / 2, n / 2, n * 0.43, 0, TAU); q.fill(); if (i === 2) { q.fillStyle = '#FFC46B'; q.beginPath(); q.arc(n / 2, n / 2, n * 0.2, 0, TAU); q.fill(); } return d; });
  }
  const api = {
    size, clear() { buf.fill(0); },
    dot(x, y, v) { if (x >= 0 && y >= 0 && x < w && y < h) buf[y * w + x] = v; },
    width: (t, sx) => t.length * 6 * sx - sx,
    // sx, sy: whole-dot scaling. align: 0 left, 1 centre, 2 right
    text(t, x, y, sx, sy, align, v) {
      t = String(t).toUpperCase(); const tw = api.width(t, sx); x = Math.round(align === 1 ? x - tw / 2 : align === 2 ? x - tw : x);
      for (const ch of t) { const f = FONT[ch] || FONT[' ']; for (let c = 0; c < 5; c++) for (let r = 0; r < 7; r++) if (f[c] >> r & 1) for (let i = 0; i < sx; i++) for (let j = 0; j < sy; j++) api.dot(x + c * sx + i, y + r * sy + j, v || 2); x += 6 * sx; }
    },
    wrap(t, n) { const out = ['']; t.split(' ').forEach((s) => { const i = out.length - 1; if ((out[i] + ' ' + s).trim().length <= n) out[i] = (out[i] + ' ' + s).trim(); else out.push(s); }); return out; },
    invert() { for (let i = 0; i < buf.length; i++) buf[i] = buf[i] ? 0 : 2; },
    flush() { for (let i = 0; i < buf.length; i++) if (buf[i] !== shown[i]) { shown[i] = buf[i]; g.drawImage(dots[buf[i]], (i % w) * px, (i / w | 0) * px); } }   // repaint only the dots that changed
  };
  return api;
}

return { INK, INSERTS, LABEL, base, over, insert, backglass, backglassTitle, makeDmd, poly, disc, line, steel, screw, label, HUES, rail, railGuards, railLamps, railLamp, startGem, modeGem, plaque, fallingShard, lettering, SILVER, GOLD };
})();
