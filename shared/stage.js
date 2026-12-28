/* One clock for every animation. A piece calls Stage.run({ duration, render, poster }).
   render(t) must draw the frame for time t from scratch (no Math.random, no Date, no state kept between frames),
   which is what lets the page be scrubbed, looped and exported to video. */
(function () {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = {
    linear: x => x,
    in: x => x * x * x,
    out: x => 1 - Math.pow(1 - x, 3),
    inOut: x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2,
    back: x => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2),
    settle: x => 1 - Math.exp(-6 * x) * Math.cos(9 * x) * (1 - x),
  };
  // Progress 0..1 of t between a and b, eased.
  const seg = (t, a, b, e = 'inOut') => (typeof e === 'function' ? e : ease[e])(clamp((t - a) / (b - a)));
  // Visible window: fades in over a..a+f and out over b-f..b.
  const win = (t, a, b, f = .4) => Math.min(seg(t, a, a + f, 'out'), 1 - seg(t, b - f, b, 'in'));
  const lerp = (a, b, k) => a + (b - a) * k;
  // Repeatable pseudo-random number 0..1 for an integer seed.
  const rand = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  function run({ duration, render, poster = duration * .6, interactive = false }) {
    const q = new URLSearchParams(location.search);
    const embed = q.has('embed'), capture = q.has('capture');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stage = document.getElementById('stage');
    if (embed || capture) document.documentElement.classList.add('embed');
    let t = 0, playing = !capture && !reduced, last = null, raf = 0, ui = null;

    function fit() {
      const s = Math.min(innerWidth / 1920, innerHeight / 1080);
      stage.style.transform = `scale(${s}) translate(-50%, -50%)`;
    }
    function draw() { render(t); if (ui) { ui.range.value = t; ui.btn.textContent = playing ? 'Pause' : 'Play'; } }
    function tick(now) {
      raf = 0;
      if (!playing) return;
      if (last !== null) t = (t + Math.min(.1, (now - last) / 1000)) % duration;
      last = now; draw(); raf = requestAnimationFrame(tick);
    }
    function play() { if (capture) return; playing = true; last = null; if (!raf) raf = requestAnimationFrame(tick); draw(); }
    function pause() { playing = false; draw(); }
    function seek(v) { t = clamp(v, 0, duration); draw(); }

    addEventListener('resize', fit); fit();
    if (!embed && !capture) {
      const el = document.createElement('div'); el.id = 'stage-ui';
      el.innerHTML = '<button type="button"></button><input type="range" aria-label="Position" min="0" step="0.01">';
      document.body.appendChild(el);
      ui = { btn: el.children[0], range: el.children[1] }; ui.range.max = duration;
      ui.btn.onclick = () => playing ? pause() : play();
      ui.range.oninput = () => { playing = false; seek(+ui.range.value); };
    }
    // The gallery starts and stops embedded pieces so only visible ones use the GPU.
    addEventListener('message', e => {
      const m = e.data && e.data.stage;
      if (m === 'play') play(); else if (m === 'pause') pause(); else if (m === 'restart') { t = 0; play(); }
    });
    window.__stage = { duration, seek, play, pause, interactive, redraw: draw, get t() { return t; } };
    const fonts = document.fonts ? Promise.all([400, 500, 600, 700].map(w => document.fonts.load(w + ' 20px Inter'))).catch(() => {}) : Promise.resolve();
    fonts.then(() => {
      if (capture) seek(0);
      else if (embed || reduced) { playing = false; seek(poster); if (embed && parent !== window) parent.postMessage({ stageReady: true }, '*'); }
      else play();
      window.__stage.ready = true;
    });
  }
  window.Stage = { run, ease, seg, win, lerp, clamp, rand };
})();
