/* One line: a single pen stroke that travels a route and never lifts.
   A route is a list of parts in the order the pen meets them, each starting where the last one ended:
     at(u, t)    position [x, y] for u 0..1 along the part; it may move with t, the line stays whole
     w           weight, shaped by the pen's speed and direction unless even is set; WEIGHT below makes every line bolder or finer
     red         the thing the lab made
     z, gap      drawing order where the line crosses itself, and how much ground to clear around the strand in front
     pace, wipe  how fast the pen, and later the tail, takes this part (1 = normal)
     step        px between samples, only worth raising where nobody can see
   w, z and gap may be functions of (u, t) too.
   Every sample learns once when the pen reaches it (on) and when the tail leaves it (off), so any frame follows from t alone. */
(function () {
  const { clamp, lerp } = Stage, STEP = 4, WEIGHT = 1.3, GROUND = '#f7f2e8', INK = [28, 28, 28], RED = [252, 44, 34];
  const shades = Array.from({ length: 25 }, (_, i) => `rgb(${INK.map((c, k) => Math.round(lerp(c, RED[k], i / 24)))})`);
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), value = (v, u, t) => typeof v === 'function' ? v(u, t) : v || 0;

  // SVG path string -> evenly spaced points.
  function trace(d) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d);
    const len = p.getTotalLength(), n = Math.max(2, Math.round(len / STEP));
    return Array.from({ length: n + 1 }, (_, i) => { const q = p.getPointAtLength(len * i / n); return [q.x, q.y]; });
  }
  // SVG path string or list of points -> position at u. Extra numbers on a point are carried along.
  function path(d) {
    const pts = typeof d === 'string' ? trace(d) : d, last = pts.length - 1;
    return u => { const f = clamp(u) * last, i = Math.min(last - 1, Math.floor(f)), b = pts[i + 1]; return pts[i].map((v, j) => lerp(v, b[j], f - i)); };
  }
  // Loose thread from a to b that leaves along da and arrives along db; longer handles hang looser.
  function swing(a, da, b, db, u) {
    const v = 1 - u, A = v * v * (1 + 2 * u), B = u * v * v, C = u * u * (3 - 2 * u), D = -u * u * v;
    return [0, 1].map(k => A * a[k] + B * da[k] + C * b[k] + D * db[k]);
  }
  // How far a taut line jumps, `far` px from the spot where something landed at time t0. The ripple runs outward and dies.
  function pluck(far, t, t0, size) {
    const s = t - t0 - far / 2600;
    return size * clamp(far / 90) * clamp(s * 9) ** 2 * Math.exp(-4.5 * s) * Math.sin(34 * s);
  }
  // Moving average over +-r neighbours, in place.
  function blur(v, r) {
    const src = v.slice(), end = v.length - 1; let sum = 0;
    for (let i = -r; i <= r; i++) sum += src[clamp(i, 0, end)];
    for (let i = 0; i <= end; i++) { v[i] = sum / (2 * r + 1); sum += src[Math.min(end, i + r + 1)] - src[Math.max(0, i - r)]; }
  }

  function route(parts, draw, wipe) {
    const S = [];                                                                    // samples: { p: part, u, on, off, press, red }
    for (const p of parts) {
      let len = 0; for (let i = 0; i < 600; i++) len += dist(p.at(i / 600, 0), p.at((i + 1) / 600, 0));
      const n = Math.max(2, Math.ceil(len / (p.step || STEP))); for (let i = 0; i <= n; i++) S.push({ p, u: i / n });
    }
    const N = S.length;

    // When a tip passes each sample. A drawing hand slows down in tight bends (speed ~ radius^0.4).
    function schedule({ from, to, pose }, pace) {
      const P = S.map(s => s.p.at(s.u, pose)), V = S.map(s => Math.log(s.p[pace] || 1)), T = [0];
      const heading = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (let i = 5; i < N - 5; i++) {
        const d = heading(P[i], P[i + 5]) - heading(P[i - 5], P[i]), turn = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
        V[i] += .4 * Math.log(clamp(dist(P[i - 5], P[i + 5]) / 2 / (turn + 1e-4) / 90, .06, 4));
      }
      blur(V, 16); blur(V, 16); blur(V, 10);                                         // no jerks: speed changes over a few cm of line
      for (let i = 1; i < N; i++) T[i] = T[i - 1] + dist(P[i - 1], P[i]) / Math.exp(V[i]);
      const k = (to - from) / T[N - 1];
      return { P, time: T.map(x => from + x * k), speed: V.map(v => Math.exp(v) / k) };
    }
    const pen = schedule(draw, 'pace'), tail = schedule(wipe, 'wipe');

    // Slow strokes and downstrokes press harder. Ink turns red over a short stretch, not at a point.
    const press = S.map(({ p }, i) => {
      const a = pen.P[Math.max(0, i - 3)], b = pen.P[Math.min(N - 1, i + 3)];
      return p.even ? 1 : clamp((1100 / pen.speed[i]) ** .42, .55, 1.45) * (1 + .26 * (b[1] - a[1]) / (dist(a, b) || 1));
    });
    const red = S.map(({ p }) => p.red ? 1 : 0);
    blur(press, 12); blur(press, 12); blur(red, 7);
    S.forEach((s, i) => Object.assign(s, { on: pen.time[i], off: tail.time[i], press: press[i], red: Math.round(red[i] * 24) }));

    const L = Array.from({ length: N + 2 }, () => ({ x: 0, y: 0, w: 0, red: 0, z: 0, gap: 0, nx: 0, ny: 0 }));   // the visible line, reused every frame
    const after = (key, t) => { let a = 0, b = N; while (a < b) { const m = (a + b) >> 1; S[m][key] <= t ? a = m + 1 : b = m; } return a; };
    const swell = x => x >= 1 ? 1 : Math.sin(Math.PI / 2 * clamp(x)) ** .8;            // tips taper by time, so a fast tip is a long one

    return function paint(ctx, t) {
      const last = after('on', t) - 1, first = after('off', t); if (last - first < 2) return;
      let m = 0;
      const add = ({ p, u, red }, x, y, w) => {
        if (m && Math.hypot(x - L[m - 1].x, y - L[m - 1].y) < .4) return;              // a part that has closed up
        const q = L[m++]; q.x = x; q.y = y; q.w = w; q.red = red; q.z = value(p.z, u, t); q.gap = value(p.gap, u, t);
      };
      const point = (a, b, key) => { const k = (t - a[key]) / (b[key] - a[key] || 1), A = a.p.at(a.u, t), B = b.p.at(b.u, t); add(a, lerp(A[0], B[0], k), lerp(A[1], B[1], k), .3); };
      if (first > 0) point(S[first - 1], S[first], 'off');
      for (let i = first; i <= last; i++) {
        const s = S[i], [x, y] = s.p.at(s.u, t);
        add(s, x, y, value(s.p.w, s.u, t) * WEIGHT * s.press * swell((t - s.on) / .14) * swell((s.off - t) / .16));
      }
      if (last < N - 1) point(S[last], S[last + 1], 'on');

      // Wire cannot hold a perfectly sharp corner, so every join is rounded a little.
      const soften = (key, times) => { while (times--) for (let i = 1, was = L[0][key]; i < m - 1; i++) { const now = L[i][key]; L[i][key] = (was + 2 * now + L[i + 1][key]) / 4; was = now; } };
      soften('x', 3); soften('y', 3); soften('w', 10);
      for (let i = 0; i < m; i++) { const a = L[Math.max(0, i - 1)], b = L[Math.min(m - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; L[i].nx = (a.y - b.y) / l; L[i].ny = (b.x - a.x) / l; }

      const ribbon = (a, b, room) => {
        const edge = (i, side) => { const q = L[i], h = side * (q.w / 2 + (room ? q.gap * Math.min(1, (i - a) / 14, (b - i) / 14) ** 2 : 0)); ctx.lineTo(q.x + q.nx * h, q.y + q.ny * h); };
        ctx.beginPath(); for (let i = a; i <= b; i++) edge(i, 1); for (let i = b; i >= a; i--) edge(i, -1); ctx.fill();
      };
      // Where the bend is tighter than the line is wide a ribbon folds over itself, so those samples get a round dot instead.
      const sharp = i => { const a = L[i], b = L[i + 1]; return i < m - 1 && Math.hypot(b.nx - a.nx, b.ny - a.ny) * a.w / 2 > Math.hypot(b.x - a.x, b.y - a.y); };

      const layers = new Set(); for (let i = 0; i < m; i++) layers.add(L[i].z);
      for (const z of [...layers].sort((a, b) => a - b)) for (let a = 0; a < m; a++) {
        if (L[a].z !== z) continue;
        let b = a, room = L[a].gap; while (b < m - 1 && L[b + 1].z === z) room = Math.max(room, L[++b].gap);
        if (room) { ctx.fillStyle = GROUND; ribbon(a, b, true); }
        for (let i = Math.max(0, a - 1), end = Math.min(m - 1, b + 1); i < end;) {      // short overlapping pieces, one colour each
          let j = i + 1; while (j < end && j - i < 90 && L[j].red === L[i].red && !sharp(j)) j++;
          ctx.fillStyle = shades[L[i].red]; ribbon(i, Math.min(end, j + 1));
          if (sharp(j)) { ctx.beginPath(); ctx.arc(L[j].x, L[j].y, L[j].w / 2, 0, 7); ctx.fill(); }
          i = j;
        }
        a = b;
      }
    };
  }

  // Plays the loop. While the pen of one pass comes in, the tail of the pass before is still leaving.
  function run({ duration, poster, parts, draw, wipe }) {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { alpha: false }), paint = route(parts, draw, wipe);
    let k = 1;                                                                       // canvas pixels per stage unit: more only where the screen can show them
    const fit = () => { k = clamp(Math.min(innerWidth / 1920, innerHeight / 1080) * devicePixelRatio, 1, 2); canvas.width = 1920 * k; canvas.height = 1080 * k; };
    document.body.style.background = GROUND; document.getElementById('stage').append(canvas); fit();
    addEventListener('resize', () => { fit(); if (window.__stage) __stage.redraw(); });
    Stage.run({ duration, poster, render(t) {
      t %= duration; ctx.setTransform(k, 0, 0, k, 0, 0); ctx.fillStyle = GROUND; ctx.fillRect(0, 0, 1920, 1080);
      paint(ctx, t + duration); paint(ctx, t);
    } });
  }
  window.Line = { run, trace, path, swing, pluck };
})();
