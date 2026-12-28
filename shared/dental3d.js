/* Three.js geometry in millimetres, y up, origin = centre of the implant platform. Parts line up at the same origin.
   Load three.iife.js first. Shapes are stylised: a technician should check anatomy before clinical use. */
(function () {
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mix = (a, b, k) => a + (b - a) * k;
  const g2 = (d, s) => Math.exp(-(d * d) / (s * s));
  // Crown outline radius at relative size R (1 = widest) and angle a. Round near the margin and the centre, squarer at the belly.
  function rad(R, a) {
    const n = mix(2, 2.9, sm(.55, .95, R)), c = Math.abs(Math.cos(a)) / 5.4, s = Math.abs(Math.sin(a)) / 5;
    return R * mix(5.2, Math.pow(Math.pow(c, n) + Math.pow(s, n), -1 / n), sm(.15, .5, R));
  }
  // Rings of points -> smooth closed-around surface.
  function loft(rings, seg) {
    const pos = [], idx = [], uv = [], m = rings.length;
    rings.forEach((f, j) => { for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; pos.push(...f(a)); uv.push(i / seg, j / (m - 1)); } });
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < seg; i++) { const p = j * (seg + 1) + i, q = p + seg + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    // Close the shading seam where the ring starts and ends.
    const N = g.attributes.normal;
    for (let j = 0; j < m; j++) { const p = j * (seg + 1), q = p + seg; const v = new THREE.Vector3(N.getX(p) + N.getX(q), N.getY(p) + N.getY(q), N.getZ(p) + N.getZ(q)).normalize(); N.setXYZ(p, v.x, v.y, v.z); N.setXYZ(q, v.x, v.y, v.z); }
    return g;
  }
  const curve = pts => new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal');
  const CUSPS = [[-2.7, 2.5, 1.25, 1.55], [.55, 2.75, 1.2, 1.4], [3.1, 1.7, .85, 1.25], [-2.3, -2.5, 1.45, 1.6], [2, -2.5, 1.35, 1.6]];
  function occlusal(x, z) {
    let h = 0; for (const [cx, cz, A, s] of CUSPS) h += A * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (s * s));
    const edge = 1 - sm(3.2, 4.8, Math.abs(x));
    h -= .5 * g2(z - .15 * Math.sin(x * 1.3), .5) * edge;                              // central groove
    h -= .42 * g2(x + 1.05 + .1 * z, .38) * sm(0, .8, z);                              // front buccal groove
    h -= .34 * g2(x - 2.05, .34) * sm(0, .8, z);                                       // back buccal groove
    h -= .4 * g2(x + .15, .4) * sm(0, .8, -z);                                         // lingual groove
    return h;
  }
  // Molar crown, hollow. hole: screw access channel (screw-retained implant crown).
  function crown({ hole = false, seg = 220 } = {}) {
    const c = curve([[.64, 1.4], [.78, 2.1], [.93, 3.5], [1, 5], [.985, 6.1], [.9, 7], [.76, 7.45], [.52, 7.3], [.26, 6.95], [0, 6.8]]);
    const HR = 1.15, rings = [], N = 130;
    const outer = u => a => {
      const p = c.getPoint(u), R = Math.max(p.x, hole ? HR / 5.2 : 1e-4);
      let r = rad(R, a), w = sm(.5, .74, u);
      const wall = sm(.12, .4, u) * (1 - sm(.6, .85, u));                              // buccal and lingual grooves run a little down the walls
      r *= 1 - wall * (.035 * g2(a - 1.78, .13) + .028 * g2(a - 1.14, .12) + .035 * g2(a - 4.68, .13));
      const x = r * Math.cos(a), z = r * Math.sin(a);
      return [x, p.y + w * occlusal(x, z), z];
    };
    let end = 1; if (hole) while (end > .5 && c.getPoint(end).x < HR / 5.2) end -= .002;
    for (let j = 0; j <= N; j++) rings.push(outer(j / N * end));
    if (hole) for (const y of [6.6, 6.2, 5.75]) rings.push(a => [HR * Math.cos(a), y, HR * Math.sin(a)]);
    const inner = [[hole ? HR : .001, 5.7], [1.7, 5.7], [2.05, 5.62], [2.25, 5.4], [2.32, 5.1], [2.6, 3.4], [2.84, 1.9], [2.95, 1.66]];
    for (const [r, y] of inner) rings.push(a => [r * Math.cos(a), y, r * Math.sin(a)]);
    rings.push(a => { const r = rad(.64, a); return [r * Math.cos(a), 1.4, r * Math.sin(a)]; });
    return loft(rings, seg);
  }
  // Prepared tooth: chamfer margin, tapered walls, reduced top.
  function prep({ seg = 160, base = -1.5 } = {}) {
    const rings = [a => { const r = rad(.58, a); return [r * Math.cos(a), base, r * Math.sin(a)]; }, a => { const r = rad(.61, a); return [r * Math.cos(a), .3, r * Math.sin(a)]; }, a => { const r = rad(.638, a); return [r * Math.cos(a), 1.3, r * Math.sin(a)]; }];
    const c = curve([[3.36, 1.4], [3.02, 1.45], [2.85, 1.65], [2.7, 2.4], [2.5, 3.6], [2.24, 5], [2.1, 5.3], [1.75, 5.5], [1, 5.38], [.001, 5.25]]);
    for (let j = 0; j <= 60; j++) { const p = c.getPoint(j / 60); rings.push(a => { const x = p.x * Math.cos(a), z = p.x * Math.sin(a); return [x, p.y + .14 * sm(4.8, 5.4, p.y) * Math.cos(2 * a) * Math.min(1, p.x), z]; }); }
    return loft(rings, seg);
  }
  // Trimmed stone die that the prep stands on, the way a lab model holds it.
  function dieBase() {
    return new THREE.LatheGeometry([[0, -14], [3.4, -14], [3.7, -13.6], [3.5, -5], [3.05, -2.6], [3.02, -1.5], [0, -1.5]].map(p => new THREE.Vector2(...p)), 96);
  }
  // Threaded cylinder: core(y) = radius, helical ridge added on top. Right-handed, so it tightens clockwise from above.
  function threaded({ y0, y1, core, depth, pitch, seg = 96, per = 14, from = y0, to = y1 }) {
    const rows = Math.ceil(Math.abs(y1 - y0) / pitch * per), rings = [];
    for (let j = 0; j <= rows; j++) { const y = mix(y0, y1, j / rows); rings.push(a => {
      const f = ((y / pitch + a / (Math.PI * 2)) % 1 + 1) % 1, ridge = sm(.12, .42, f) * (1 - sm(.58, .88, f));
      const on = sm(from, from - pitch, y) * sm(to, to + pitch * 1.5, y), r = core(y) + depth * ridge * on;
      return [r * Math.cos(a), y, r * Math.sin(a)]; }); }
    return loft(rings, seg);
  }
  // Tapered implant fixture, 11 mm long, open at the top for the connection.
  function implant() {
    const body = threaded({ y0: -.9, y1: -10.6, core: y => mix(2.02, 1.05, Math.pow((-y - .9) / 9.7, 1.7)), depth: .36, pitch: .92 });
    const top = new THREE.LatheGeometry([[1.25, -2.2], [1.3, 0], [2.1, 0], [2.15, -.08], [2.15, -.72], [2.02, -.9]].reverse().map(p => new THREE.Vector2(...p)), 96);
    const tip = new THREE.LatheGeometry([[1.05, -10.6], [.95, -10.85], [.6, -11], [.001, -11.02]].reverse().map(p => new THREE.Vector2(...p)), 96);
    return THREE.mergeGeometries([body, top, tip].map(g => g.index ? g.toNonIndexed() : g));
  }
  function abutment() {
    return new THREE.LatheGeometry([[.62, -1.9], [1.16, -1.9], [1.24, 0], [2.08, 0], [2.14, .1], [2.24, .5], [2.9, 1.05], [3.18, 1.36], [2.86, 1.5], [2.74, 1.75], [2.24, 5.05], [2.12, 5.3], [1.9, 5.4], [1.1, 5.4], [1.08, 3.1], [.62, 2.9], [.62, -1.9]].map(p => new THREE.Vector2(...p)), 96);
  }
  function screw() {
    const head = new THREE.LatheGeometry([[0, 3.6], [.42, 3.6], [.44, 4.6], [.9, 4.6], [1, 4.5], [1, 3.25], [.58, 2.9], [.54, -1.6]].reverse().map(p => new THREE.Vector2(...p)), 64);
    const th = threaded({ y0: -1.6, y1: -4.6, core: () => .54, depth: .2, pitch: .42, seg: 64 });
    const tip = new THREE.LatheGeometry([[.54, -4.6], [.3, -4.8], [.001, -4.82]].reverse().map(p => new THREE.Vector2(...p)), 64);
    return THREE.mergeGeometries([head, th, tip].map(g => g.index ? g.toNonIndexed() : g));
  }
  // Milling blank: the zirconia puck a crown is cut from.
  function puck({ r = 24, h = 14 } = {}) {
    return new THREE.LatheGeometry([[0, -h / 2], [r - .5, -h / 2], [r, -h / 2 + .5], [r, -1.5], [r - 1.6, -1.5], [r - 1.6, 1.5], [r, 1.5], [r, h / 2 - .5], [r - .5, h / 2], [0, h / 2]].map(p => new THREE.Vector2(...p)), 160);
  }
  window.Dental3D = { crown, prep, dieBase, implant, abutment, screw, puck, loft, threaded, occlusal };
})();
