/* Cut-paper look shared by the paper-*.html loops.
   Every sheet is baked once: colour, fibre, a hair-thin light cut edge, and its shadow at a few heights.
   After that a frame only moves finished pictures about. The light always comes from the top left. */
(function () {
  const { clamp, lerp, rand } = Stage, W = 1920, H = 1080;
  const tint = { red: '#fc2c22', deep: '#a2171b', coral: '#f7776d', blush: '#fbaea3', petal: '#ffd8ce', bone: '#e8d3ad', cream: '#f7ead2', white: '#fffdf9', grey: '#aab1be', steel: '#cdd2db', ink: '#1c1c1c' };
  // Bake finer on high-density screens, capped to keep memory and fill rate modest.
  const K = clamp(Math.min(innerWidth / W, innerHeight / H) * devicePixelRatio, 1, 1.5);
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };

  // One tile of paper: tooth, soft clouding and loose fibres in translucent black and white, so it can lie on any colour.
  const N = 512, grain = canvas(N, N);
  {
    const g = grain.getContext('2d'), im = g.createImageData(N, N), d = im.data;
    for (let i = 0; i < N * N; i++) { const v = rand(i) - .5; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v > 0 ? 255 : 0; d[i * 4 + 3] = Math.abs(v) * 44; }
    g.putImageData(im, 0, 0);
    // Everything else is drawn wrapped round the edges, so the tile has no seam.
    const wrap = (x, y, m, draw) => { for (const X of [x, x - N, x + N]) for (const Y of [y, y - N, y + N]) if (X > -m && Y > -m && X < N + m && Y < N + m) draw(X, Y); };
    for (let i = 0; i < 60; i++) { const r = 24 + rand(i + 700) * 60, c = i % 2 ? '255,255,255' : '50,38,28';
      wrap(rand(i + 500) * N, rand(i + 600) * N, r, (x, y) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${c},.011)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }); }
    for (let i = 0; i < 460; i++) { const r = k => rand(i * 7 + k + 9000), a = r(3) * 6.3, l = 5 + r(4) * 17, bow = (r(5) - .5) * l * .8, c = Math.cos(a) * l, s = Math.sin(a) * l;
      g.strokeStyle = i % 5 < 3 ? `rgba(255,255,255,${.06 + r(6) * .12})` : `rgba(70,20,10,${.05 + r(6) * .09})`; g.lineWidth = .6 + r(0) * .5;
      wrap(r(1) * N, r(2) * N, 30, (x, y) => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + c / 2 - s / l * bow, y + s / 2 + c / l * bow, x + c, y + s); g.stroke(); }); }
  }

  // SVG path string -> placed Path2D. A negative sx mirrors it.
  const path = (d, x = 0, y = 0, s = 1, sx = s) => { const p = new Path2D(); p.addPath(new Path2D(d), new DOMMatrix([sx, 0, 0, s, x, y])); return p; };
  // A sheet with holes: fill the outline, then cut the rest away.
  const cut = (outline, ...holes) => g => { g.fill(outline); g.globalCompositeOperation = 'destination-out'; for (const h of holes) g.fill(h); g.globalCompositeOperation = 'source-over'; };

  // Where a painter leaves marks, found by painting it small and looking.
  function bounds(paint) {
    const q = 10, o = 1600, c = canvas(520, 440), g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(1 / q, 0, 0, 1 / q, o / q, o / q); paint(g);
    const d = g.getImageData(0, 0, c.width, c.height).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) if (d[i]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x: x0 * q - o - q, y: y0 * q - o - q, w: (x1 - x0 + 3) * q, h: (y1 - y0 + 3) * q };
  }
  // Paint something onto its own trimmed canvas. The context keeps its origin, so put() works on it too.
  function sprite(paint, box = bounds(paint)) {
    const img = canvas(box.w * K, box.h * K), g = img.getContext('2d'); g.ox = -box.x; g.oy = -box.y;
    g.setTransform(K, 0, 0, K, g.ox * K, g.oy * K); paint(g); return { ...box, img };
  }

  const LIFT = [4, 14, 34, 80]; // heights whose shadows are kept ready; heights in between mix two of them
  function shadows(s) {
    s.soft = LIFT.map(h => {
      const q = Math.min(K, 9 / h), pad = h * 3.2, c = canvas((s.w + pad * 2) * q, (s.h + pad * 2) * q), g = c.getContext('2d');
      const cast = (dx, dy, blur, a) => { g.shadowColor = `rgba(43,4,8,${a})`; g.shadowBlur = blur * q; g.shadowOffsetX = 9000 + dx * q; g.shadowOffsetY = dy * q; // painted off-canvas so only the shadow lands here
        g.drawImage(s.img, pad * q - 9000, pad * q, s.w * q, s.h * q); };
      cast(h * .5, h * .85, h * 1.3, lerp(.46, .3, h / 80)); cast(0, h * .1, h * 1.8, .2); if (h < 20) cast(1, 1.5, 3, .22);
      return { img: c, pad };
    });
    return s;
  }
  // Cut edge: the sliver left over when a sheet is nudged across itself. Bright towards the light, faint away from it.
  function edges(s, k = 1) {
    const { width: w, height: h } = s.img, g = s.img.getContext('2d'), mask = canvas(w, h); mask.getContext('2d').drawImage(s.img, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop';
    for (const [d, a] of [[1.2, .8], [-1, .3]]) { const r = canvas(w, h), q = r.getContext('2d'); q.drawImage(mask, 0, 0); q.globalCompositeOperation = 'destination-out'; q.drawImage(mask, d * K, d * 1.25 * K);
      q.globalCompositeOperation = 'source-in'; q.fillStyle = `rgba(255,249,242,${a * k})`; q.fillRect(0, 0, w, h); g.drawImage(r, 0, 0); }
    g.globalCompositeOperation = 'source-over'; return s;
  }
  // Lay the paper grain over whatever is already painted on a sprite.
  function fibre(s, seed = 1, rough = 1) {
    const g = s.img.getContext('2d'), dx = Math.floor(rand(seed) * N), dy = Math.floor(rand(seed + .5) * N);
    g.setTransform(1, 0, 0, 1, -dx, -dy); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = rough;
    g.fillStyle = g.createPattern(grain, 'repeat'); g.fillRect(0, 0, s.img.width + N, s.img.height + N);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; return s;
  }
  // A sheet of coloured paper, ready to put().
  function paper(paint, color, { seed = 1, rough = 1, edge = 1 } = {}) {
    const s = sprite(paint), g = s.img.getContext('2d'), w = s.img.width, h = s.img.height;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-atop';
    const l = g.createLinearGradient(0, 0, w * .6, h); l.addColorStop(0, 'rgba(255,255,255,.05)'); l.addColorStop(.5, 'rgba(255,255,255,0)'); l.addColorStop(1, 'rgba(50,0,6,.08)'); g.fillStyle = l; g.fillRect(0, 0, w, h);
    return shadows(edges(fibre(s, seed, rough), edge));
  }
  // Several sheets glued into one piece, trimmed to a shape.
  const collage = (trim, paint, edge = 1) => shadows(edges(sprite(g => { paint(g); g.setTransform(K, 0, 0, K, (g.ox || 0) * K, (g.oy || 0) * K); g.globalCompositeOperation = 'destination-in'; const m = sprite(trim, { x: -g.ox, y: -g.oy, w: g.canvas.width / K, h: g.canvas.height / K }); g.drawImage(m.img, m.x, m.y, m.w, m.h); g.globalCompositeOperation = 'source-over'; }, bounds(trim)), edge));

  // Draw a picture that fills x, y, w, h, but only its columns x0..x1.
  function slice(g, img, x, y, w, h, x0 = -1e9, x1 = 1e9) {
    const a = Math.max(x, x0), b = Math.min(x + w, x1), q = img.width / w;
    if (b > a) g.drawImage(img, (a - x) * q, 0, (b - a) * q, img.height, a, y, b - a, h);
  }
  // Lay a sheet down. h = how far it floats above what is under it. x, y, r and k move, turn and scale it about px, py.
  // from..to keeps only those columns of it; kx squeezes it sideways and lean slants it; a fades the sheet and dark its shadow.
  function put(g, s, { x = 0, y = 0, r = 0, k = 1, kx = k, lean = 0, h = 14, px = 0, py = 0, a = 1, dark = 1, from, to } = {}) {
    g.setTransform(K, 0, 0, K, ((g.ox || 0) + px + x) * K, ((g.oy || 0) + py + y) * K); g.rotate(r); g.transform(kx, lean, 0, k, 0, 0); g.translate(-px, -py);
    let i = 0; h = clamp(h, LIFT[0], LIFT[3]); while (i < 2 && h > LIFT[i + 1]) i++;
    const f = (h - LIFT[i]) / (LIFT[i + 1] - LIFT[i]);
    const cast = (q, n) => { if (n < .02) return; g.globalAlpha = n; slice(g, q.img, s.x - q.pad, s.y - q.pad, s.w + q.pad * 2, s.h + q.pad * 2, from, to); };
    if (s.soft) { cast(s.soft[i], dark * (1 - f)); cast(s.soft[i + 1], dark * f); }
    if (a > 0) { g.globalAlpha = a; slice(g, s.img, s.x, s.y, s.w, s.h, from, to); }
    g.globalAlpha = 1;
  }

  // The part of a sheet between hinge and `to`, turned about the hinge like a page: 0 lies flat face up, PI lies flat face down on the
  // other side. It is laid out in thin strips on a spare canvas, so it foreshortens, leans towards us and bends, then shaded in one
  // smooth pass by how each part faces the light.
  const EX = 640, EY = 520, easel = canvas(EX * 2 * K, EY * 2 * K), e = easel.getContext('2d');
  function turn(g, front, back, { hinge, to, angle, bend = 0, x = 0, y = 0, r = 0, k = 1, eyeY = H / 2, eye = 2000 }) {
    const n = 90, ds = (to - hinge) / n, side = Math.sign(ds), runs = []; let u = 0, z = 0;
    for (let i = 0; i < n; i++) {
      const a = angle - bend * (i + .5) / n, u1 = u + ds * Math.cos(a), z1 = z + side * ds * Math.sin(a), p0 = k * eye / (eye - z), p1 = k * eye / (eye - z1);
      const x0 = u * p0, f = (u1 * p1 - x0) / ds, up = f > 0;              // f = sideways squeeze; negative means we see the back
      if (!runs.length || runs[runs.length - 1].up !== up) runs.push({ up, z: 0, strips: [] });
      const run = runs[runs.length - 1]; run.z = Math.max(run.z, z1);
      run.strips.push({ s: hinge + ds * i, x0, f, p: (p0 + p1) / 2, mid: x0 + f * ds / 2, lit: (up ? 1 : -1) * (side * .5 * Math.sin(a) + .86 * Math.cos(a)) - .86 });
      u = u1; z = z1;
    }
    for (const { up, strips } of runs.sort((a, b) => a.z - b.z)) {
      const s = up ? front : back, mids = strips.map(q => q.mid), lo = Math.min(...mids), wide = Math.max(1, Math.max(...mids) - lo), glow = e.createLinearGradient(lo, 0, lo + wide, 0);
      e.setTransform(1, 0, 0, 1, 0, 0); e.clearRect(0, 0, easel.width, easel.height);
      for (const q of strips) { const over = Math.min(6, 1.2 / Math.max(.05, Math.abs(q.f))); // strips overlap a little so no gap shows
        e.setTransform(K * q.f, 0, 0, K * q.p, K * (EX + q.x0 - q.s * q.f), K * (EY - eyeY * q.p)); slice(e, s.img, s.x, s.y, s.w, s.h, Math.min(q.s, q.s + ds) - over, Math.max(q.s, q.s + ds) + over);
        glow.addColorStop((q.mid - lo) / wide, `rgba(${q.lit < 0 ? '78,20,16' : '255,255,255'},${Math.abs(q.lit) * .4})`); }
      e.setTransform(K, 0, 0, K, EX * K, 0); e.globalCompositeOperation = 'source-atop'; e.fillStyle = glow; e.fillRect(-EX, 0, EX * 2, EY * 2); e.globalCompositeOperation = 'source-over';
      g.setTransform(K, 0, 0, K, K * (hinge + x), K * (eyeY + y)); g.rotate(r); g.drawImage(easel, -EX, -EY, EX * 2, EY * 2);
    }
  }
  // A band of light sliding across a glossy sheet; pos runs 0..1 from one side to the other.
  function gloss(g, s, pos, { x = 0, y = 0, k = 1, px, py, strength = .9 }) {
    const at = s.x + s.w * (pos * 1.8 - .4), l = e.createLinearGradient(at - 90, 0, at + 90, 50);
    for (const [o, a] of [[0, 0], [.35, .55], [.5, 1], [.62, .35], [1, 0]]) l.addColorStop(o, `rgba(255,255,255,${a * strength})`);
    e.setTransform(1, 0, 0, 1, 0, 0); e.clearRect(0, 0, easel.width, easel.height); e.setTransform(K, 0, 0, K, -s.x * K, -s.y * K);
    e.fillStyle = l; e.fillRect(s.x, s.y, s.w, s.h); e.globalCompositeOperation = 'destination-in'; e.drawImage(s.img, s.x, s.y, s.w, s.h); e.globalCompositeOperation = 'source-over';
    g.setTransform(K * k, 0, 0, K * k, (px + x) * K, (py + y) * K); g.drawImage(easel, 0, 0, s.w * K, s.h * K, s.x - px, s.y - py, s.w, s.h);
  }

  // 0 before a, 1 after about a + d: starts gently, arrives with one tiny overshoot, like a sheet squaring up on a pile.
  function land(t, a, d, z = .8) {
    const x = (t - a) / d; if (x <= 0) return 0; if (x > 1.7) return 1;
    const v = 5.4 * Math.sqrt(1 / (z * z) - 1); // z = damping, below 1
    return 1 - Math.exp(-5.4 * x) * (Math.cos(v * x) + 5.4 / v * Math.sin(v * x));
  }

  // The molar crown: three sheets that step round to the shaded side, with the two cheek-side grooves cut through the top one.
  // at() places a kit path; tones run from the shaded sheet to the lit one.
  function molar(at, tones, o = {}) {
    const all = at(Dental2D.crown), left = 'M128-54C80-40-80-40-128-54C-150-92-213-150-215-226C-217-290-200-338-166-362C-140-380-110-372-86-352C-68-337-54-328-34-335C-8-345 6-373 42-374C76-375 94-346 112-339C128-334 138-346 154-350';
    const grooves = ['M-62-345C-52-318-48-286-43-232C-41-218-35-218-34-232C-33-280-32-316-22-345Z', 'M98-350C107-330 107-300 107-272C108-261 114-261 115-272C117-300 121-326 132-350Z'].map(at);
    return collage(cut(all), c => {
      put(c, paper(cut(all), tones[0], { ...o, seed: 41 }));
      put(c, paper(cut(at(left + 'C182-346 200-290 199-228C196-156 146-96 128-54Z')), tones[1], { ...o, seed: 42 }), { h: 6 });
      put(c, paper(cut(at(left + 'C170-346 180-290 178-232C172-160 138-96 128-54Z'), ...grooves), tones[2], { ...o, seed: 43 }), { h: 8 });
    });
  }

  // The stage canvas, and the room light that falls across everything.
  function stage() {
    const c = canvas(W * K, H * K), g = c.getContext('2d', { alpha: false }), light = canvas(480, 270), l = light.getContext('2d');
    document.getElementById('stage').appendChild(c);
    const q = l.createRadialGradient(130, 40, 0, 200, 120, 480); q.addColorStop(0, 'rgba(255,246,236,.07)'); q.addColorStop(.45, 'rgba(255,246,236,0)'); q.addColorStop(1, 'rgba(70,0,4,.2)'); l.fillStyle = q; l.fillRect(0, 0, 480, 270);
    g.light = () => { g.setTransform(K, 0, 0, K, 0, 0); g.globalAlpha = 1; g.drawImage(light, 0, 0, W, H); };
    return g;
  }
  window.Paper = { W, H, K, TILE: N / K, tint, canvas, path, cut, sprite, shadows, edges, fibre, paper, collage, molar, put, turn, gloss, land, stage };
})();
