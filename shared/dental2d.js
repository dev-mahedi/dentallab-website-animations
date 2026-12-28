/* Side-view shapes, 40 units = 1 mm. Origin = centre of the implant platform, y grows downward.
   Every part is drawn in place, so parts line up when all are drawn at the same origin. */
(function () {
  const crown = 'M-128-54C-150-92-213-150-215-226C-217-290-200-338-166-362C-140-380-110-372-86-352C-68-337-54-328-34-335C-8-345 6-373 42-374C76-375 94-346 112-339C130-333 142-352 162-350C196-346 215-288 214-226C212-150 150-92 128-54C80-40-80-40-128-54Z';
  // Space inside the crown (what sits over the prepared tooth or the abutment).
  const cavity = 'M-116-50L-98-66L-84-214C-82-232-72-240-56-240L56-240C72-240 82-232 84-214L98-66L116-50Z';
  // Screw access channel through the crown.
  const channel = 'M-24-236L-24-345L24-355L24-236Z';
  const abutment = 'M-84 0L-88-14C-92-30-118-40-126-54L-98-66L-82-208C-81-222-73-230-60-230L60-230C73-230 81-222 82-208L98-66L126-54C118-40 92-30 88-14L84 0Z';
  // Connection that drops inside the implant.
  const connection = 'M-52 0L-46 62L46 62L52 0Z';
  const prep = 'M-128-54L-104-62L-84-204C-80-224-66-234-44-226C-24-219-14-214 0-214C14-214 26-222 46-229C66-235 80-224 84-204L104-62L128-54C126-20 118 0 116 20L-116 20C-118 0-126-20-128-54Z';
  const roots = 'M-128-54C-136 20-150 110-140 220C-134 300-118 372-92 398C-74 414-62 392-60 350C-57 270-44 170-6 128C-2 124 2 124 6 128C44 170 50 270 58 344C64 392 80 412 98 392C122 362 138 296 142 216C148 110 136 20 128-54C80-40-80-40-128-54Z';
  function screw() {
    let d = 'M-22-150L22-150L22-104L11-96L11 60', y = 60;
    for (; y < 156; y += 12) d += `L17 ${y + 4}L17 ${y + 7}L11 ${y + 12}`;
    d += `L6 ${y + 8}L-6 ${y + 8}L-11 ${y}`;
    for (; y > 60; y -= 12) d += `L-17 ${y - 5}L-17 ${y - 8}L-11 ${y - 12}`;
    return d + 'L-11-96L-22-104Z';
  }
  // Tapered implant with threads. halfW(y) is the core half-width.
  function implant({ length = 430, pitch = 26, depth = 13 } = {}) {
    const halfW = y => y < 40 ? 86 : 80 - 34 * Math.pow((y - 40) / (length - 40), 1.7);
    const R = [], L = []; let y = 40;
    for (; y < length - 40; y += pitch) {
      R.push([halfW(y), y], [halfW(y) + depth, y + pitch * .42], [halfW(y) + depth, y + pitch * .58], [halfW(y + pitch), y + pitch]);
      const o = pitch / 2; // left side is half a turn on, as a real helix looks
      L.push([-halfW(y + o), y + o], [-halfW(y + o) - depth, y + o + pitch * .42], [-halfW(y + o) - depth, y + o + pitch * .58], [-halfW(y + o + pitch), y + o + pitch]);
    }
    const p = a => a.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L');
    const ry = R[R.length - 1][1], hw = halfW(ry);
    return `M-86 0L86 0L86 34L80 40L${p(R)}C${hw - 4} ${ry + 26} 18 ${length + 6} 0 ${length + 6}C-18 ${length + 6} ${-hw + 4} ${ry + 26} ${L[L.length - 1].map(n => n.toFixed(1)).join(' ')}L${p(L.reverse())}L-80 40L-86 34Z`;
  }
  // Centre lines of the threads, for shading: [x1, y1, x2, y2].
  function threadLines({ length = 430, pitch = 26 } = {}) {
    const o = [], w = y => 80 - 34 * Math.pow(Math.max(0, y - 40) / (length - 40), 1.7) + 13;
    for (let y = 40; y < length - 52; y += pitch) o.push([-w(y + pitch), y + pitch, w(y), y + pitch / 2]);
    return o;
  }
  // Gum and bone sections, `half` = half-width. The gum dips to the crown margin; bone meets the implant platform.
  const gum = (half = 620) => `M${-half}-96C${-half * .7}-110-300-128-214-120C-168-112-140-82-126-52L-88-10L-88 40L${-half} 40ZM${half}-96C${half * .7}-110 300-128 214-120C168-112 140-82 126-52L88-10L88 40L${half} 40Z`;
  const bone = (half = 620, depth = 560) => `M${-half} 40C${-half * .6} 26-200 18-88 24L88 24C200 18 ${half * .6} 26 ${half} 40L${half} ${depth}L${-half} ${depth}Z`;

  // Top view of a lower or upper arch: 14 teeth, midline at x = 0, front teeth at the top.
  // Each tooth: { i, side, type, x, y, rot (degrees), w, h, d } where d is an outline centred on 0,0 in mm x 10.
  function arch() {
    const T = [['incisor', 86, 70], ['incisor', 68, 64], ['canine', 78, 82], ['premolar', 72, 94], ['premolar', 70, 94], ['molar', 106, 112], ['molar', 100, 110]];
    const a = 268, b = 470, pt = u => [a * Math.sin(u), b * (1 - Math.cos(u))]; // half ellipse
    const out = []; let u = 0;
    const step = dist => { let s = 0, [px, py] = pt(u); while (s < dist) { u += .002; const [x, y] = pt(u); s += Math.hypot(x - px, y - py); px = x; py = y; } };
    T.forEach(([type, w, h], k) => {
      step(w / 2); const [x, y] = pt(u), rot = Math.atan2(b * Math.sin(u), a * Math.cos(u)) * 180 / Math.PI; step(w / 2 + 2);
      const n = type === 'molar' ? .3 : type === 'premolar' ? .22 : type === 'canine' ? .12 : .2, X = w / 2, Y = h / 2;
      const d = type === 'incisor'
        ? `M${-X}-${Y * .55}Q0-${Y * 1.35} ${X}-${Y * .55}Q${X * .9} ${Y * .5} ${X * .45} ${Y}Q0 ${Y * 1.12} ${-X * .45} ${Y}Q${-X * .9} ${Y * .5} ${-X}-${Y * .55}Z`
        : `M${-X} ${-Y * n}Q${-X}-${Y} ${-X * n}-${Y}L${X * n}-${Y}Q${X}-${Y} ${X} ${-Y * n}L${X} ${Y * n}Q${X} ${Y} ${X * n} ${Y}L${-X * n} ${Y}Q${-X} ${Y} ${-X} ${Y * n}Z`;
      const groove = type === 'molar' ? `M${-X * .62} 0Q${-X * .3} ${Y * .12} 0 0T${X * .62} 0M${-X * .12} ${-Y * .6}Q${X * .06}-${Y * .3} 0 0Q${-X * .06} ${Y * .3} ${X * .12} ${Y * .6}` : type === 'premolar' ? `M${-X * .5} ${Y * .1}Q0 ${-Y * .1} ${X * .5} ${Y * .1}` : type === 'canine' ? `M0-${Y * .5}L0 ${Y * .4}` : `M${-X * .6}-${Y * .5}Q0-${Y * .95} ${X * .6}-${Y * .5}`;
      out.push({ i: k, side: 1, type, x, y, rot, w, h, d, groove }, { i: k, side: -1, type, x: -x, y, rot: -rot, w, h, d, groove });
    });
    return out;
  }
  window.Dental2D = { crown, cavity, channel, abutment, connection, prep, roots, screw: screw(), implant, threadLines, gum, bone, arch, MM: 40 };
})();
