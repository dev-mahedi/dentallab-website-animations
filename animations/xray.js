/* Radiograph look, shared by the three xray-*.html loops. 1 px = 1 kit unit = 1/40 mm.
   Every part is turned into a map of how strongly it stops the beam ("density"). The maps are added up on the GPU and
   only the sum is developed into light, so overlaps, hollows and tight fits look the way they do on a real film. */
(function () {
  const { clamp, lerp, rand } = Stage, K = Dental2D;
  const FW = 1400, FH = 1000, OX = 700, OY = 535; // film size, and where the kit origin sits on it
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* ---------- number maps ---------- */
  // A map covers x0..x0+w, y0..y0+h in kit units; d holds one number per px.
  const area = (x0, y0, x1, y1) => ({ x0, y0, w: x1 - x0, h: y1 - y0 });
  function make(a, fn) {
    const d = new Float32Array(a.w * a.h);
    for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i++) d[i] = fn(x + a.x0 + .5, y + a.y0 + .5, i);
    return { ...a, d };
  }
  // Coverage 0..1 of whatever `draw` paints. Adding up ('lighter') leaves no hairline where two outlines meet.
  function paint(a, draw) {
    const c = document.createElement('canvas'); c.width = a.w; c.height = a.h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.translate(-a.x0, -a.y0); g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter'; draw(g);
    const px = g.getImageData(0, 0, a.w, a.h).data;
    return make(a, (x, y, i) => px[i * 4 + 3] / 255);
  }
  const fill = (...d) => g => d.forEach(p => g.fill(new Path2D(p)));
  // Moves every point of an outline.
  const warp = (d, fn) => d.replace(/(-?\d*\.?\d+)[ ,]*(-?\d*\.?\d+)/g, (_, x, y) => fn(+x, +y).map(v => v.toFixed(1)).join(' ') + ' ');
  // Smooth line through a list of points.
  const curve = q => q.slice(1).reduce((d, [x, y], i) => {
    const a = q[Math.max(0, i - 1)], b = q[i], e = q[Math.min(q.length - 1, i + 2)];
    return d + `C${b[0] + (x - a[0]) / 6} ${b[1] + (y - a[1]) / 6} ${x - (e[0] - b[0]) / 6} ${y - (e[1] - b[1]) / 6} ${x} ${y}`;
  }, `M${q[0].join(' ')}`);
  // Three box blurs in a row: a soft round blur that costs the same at any size.
  function blur(m, sigma) {
    const { w, h } = m, r = (Math.sqrt(4 * sigma * sigma + 1) - 1) / 2, R = Math.floor(r), f = r - R, n = 1 / (2 * r + 1), pad = R + 1, d = Float32Array.from(m.d);
    let a = new Float32Array(Math.max(w, h) + 2 * pad), b = a.slice();
    const line = (o, step, len) => {
      for (let i = 0; i < len; i++) a[i + pad] = d[o + i * step];
      for (let k = 0; k < 3; k++) {
        a.fill(a[pad], 0, pad); a.fill(a[len + R], len + pad, len + 2 * pad);
        let s = 0; for (let i = 1; i <= 2 * R + 1; i++) s += a[i];
        for (let p = pad; p < len + pad; p++) { b[p] = (s + f * (a[p - pad] + a[p + pad])) * n; s += a[p + pad] - a[p - R]; }
        [a, b] = [b, a];
      }
      for (let i = 0; i < len; i++) d[o + i * step] = a[i + pad];
    };
    for (let y = 0; y < h; y++) line(y * w, 1, w);
    for (let x = 0; x < w; x++) line(x, w, h);
    return { ...m, d };
  }
  const halve = (m, w, h) => { const W = w >> 1, H = h >> 1, o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * (y * w + x); o[y * W + x] = (m[i] + m[i + 1] + m[i + w] + m[i + w + 1]) / 4; } return o; };
  function enlarge(v, W, H, w, h) {
    const u = new Float32Array(w * h);
    for (let y = 0, k = 0; y < h; y++) {
      const Y = clamp(y / 2 - .25, 0, H - 1.001), j = Y | 0, f = Y - j;
      for (let x = 0; x < w; x++, k++) { const X = Math.min(W - 1.001, Math.max(0, x / 2 - .25)), g = X - (X | 0), i = j * W + (X | 0); u[k] = (v[i] * (1 - g) + v[i + 1] * g) * (1 - f) + (v[i + W] * (1 - g) + v[i + W + 1] * g) * f; }
    }
    return u;
  }
  // Puffs a flat outline into a round body and returns its depth in mm: a soap-film equation, solved coarse to fine.
  function puff(m) {
    const solve = (m, w, h) => {
      const list = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (m[y * w + x] > .5) list.push(y * w + x);
      const ids = Int32Array.from(list), n = ids.length, u = new Float32Array(w * h);
      if (Math.min(w, h) > 12) { const g = enlarge(solve(halve(m, w, h), w >> 1, h >> 1), w >> 1, h >> 1, w, h); for (const i of ids) u[i] = 4 * g[i]; }
      for (let s = 0; s < 12; s++) for (let k = 0; k < n; k++) { const i = ids[s & 1 ? n - 1 - k : k]; u[i] += (s < 10 ? 1.6 : 1) * ((u[i - 1] + u[i + 1] + u[i - w] + u[i + w] + 2) / 4 - u[i]); }
      return u;
    };
    const { w, h } = m, W = w >> 1, H = h >> 1, u = enlarge(solve(halve(m.d, w, h), W, H), W, H, w, h);
    return make(m, (x, y, i) => .1 * Math.sqrt(u[i]) * m.d[i]);
  }
  // Smooth random clouds, about -1..1, stretched sideways by `wide`. All are cut from one sheet of noise.
  const NOISE = Float32Array.from({ length: 1 << 19 }, (_, i) => rand(i) - .5);
  function cloud(w, h, sigma, seed, wide = 1) {
    const { d } = blur(make(area(0, 0, w, h), (x, y, i) => NOISE[(i * (2 * seed + 1) + seed * 65537) & NOISE.length - 1]), sigma);
    let v = 0; for (const x of d) v += x * x; v = .62 / Math.sqrt(v / d.length);
    return make(area(0, 0, w, h), (x, y) => { const X = (x - .5) / wide, i = Math.min(w - 2, X | 0), q = (y | 0) * w + i; return v * lerp(d[q], d[q + 1], X - i); }).d;
  }

  /* ---------- anatomy ---------- */
  const MOLAR = { half: 214, crown: K.crown, roots: K.roots, pulp: 'M-70-166C-62-146-50-132-34-128C-12-124 8-126 24-134C32-140 38-150 43-162C48-146 54-134 62-130C70-130 76-140 82-150C82-120 76-80 76-50C78-20 84 10 88 40C98 120 104 210 102 290C101 340 96 370 90 394L85 394C84 370 85 340 85 290C84 200 76 110 58 40C50 14 36-4 10-8C-14-10-40-4-52 18C-70 90-90 200-90 290C-90 340-88 370-86 392L-90 392C-95 370-101 340-102 290C-106 200-96 110-78 30C-72-4-70-40-70-70C-70-110-74-140-70-166Z' };
  const MOLAR2 = { half: 202, crown: 'M-122-54C-142-92-200-150-203-224C-205-290-190-344-150-364C-114-380-76-362-46-345C-22-332 12-331 38-344C70-362 110-380 148-364C188-346 203-290 202-224C200-150 142-92 122-54C80-40-80-40-122-54Z', roots: 'M-122-54C-130 20-138 110-120 220C-110 300-88 366-60 388C-42 400-34 380-34 344C-34 264-30 190-4 150C-1 146 1 146 4 150C34 190 50 264 62 340C70 384 88 400 102 378C122 344 134 290 136 212C140 108 130 20 122-54C80-40-80-40-122-54Z', pulp: 'M-66-164C-58-146-46-134-28-130C-10-127 12-127 30-130C48-134 60-146 68-162C72-130 70-90 70-60C72-20 82 20 88 60C98 130 104 210 102 280C101 330 97 356 93 378L89 378C87 356 87 330 85 280C80 200 72 120 52 40C42 12 24 4 2 4C-20 4-38 14-48 36C-62 110-74 200-68 280C-65 330-61 356-57 378L-61 378C-68 356-78 330-84 280C-94 200-90 110-76 36C-70 4-68-30-68-60C-68-100-70-130-66-164Z' };
  const PREMOLAR = { half: 143, crown: 'M-98-58C-112-98-141-150-143-218C-145-276-134-312-106-332C-78-350-44-374-10-376C24-378 60-354 94-334C126-314 145-276 143-216C140-150 112-98 98-58C60-44-60-44-98-58Z', roots: 'M-98-58C-104 20-98 130-80 240C-66 326-40 404-8 424C14 436 26 420 32 388C48 300 82 180 94 60C100 10 102-20 98-58C60-44-60-44-98-58Z', pulp: 'M-4-184C6-160 16-110 17-70C17 0 13 120 11 220C10 310 11 370 10 410L6 410C3 370-2 310-6 220C-11 120-19 0-19-70C-19-110-12-160-4-184Z' };
  const deep = y => 1 + smooth(-80, 170, y); // roots are deeper front to back than they look from the side
  // Enamel is thick over the chewing surface and runs out to nothing at the neck of the tooth.
  const dentin = k => warp(k.crown, (x, y) => { const v = clamp((-54 - y) / 320); return [x * (1 - 50 / k.half * smooth(0, .55, v)), y + 56 * v]; });
  const place = ({ x = 0, y = 0, sx = 1, sy = 1, rot = 0 }) => { const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180); return (u, v) => [x + sx * u * c - sy * v * s, y + sx * u * s + sy * v * c]; };
  // Depth of a crown on its root. The far cusps sit a little lower than the near ones, so both rows show, as in a real molar.
  const FAR = d => warp(d, (x, y) => [x + 16 * smooth(-290, -335, y) * (1 - Math.abs(x) / 215), y + 24 * smooth(-300, -374, y)]);
  function crowned(a, crown, roots) {
    const far = puff(paint(a, fill(FAR(crown), roots))).d;
    return puff(paint(a, fill(crown, roots))).d.map((v, i) => .6 * v + .4 * far[i]);
  }
  // A whole natural tooth, in its own upright frame.
  function tooth(k) {
    const a = area(-k.half - 8, -392, k.half + 8, 440), all = crowned(a, k.crown, k.roots), core = puff(paint(a, fill(dentin(k), k.roots))).d, pulp = blur(puff(paint(a, fill(k.pulp))), 2).d;
    return blur(make(a, (x, y, i) => .27 * Math.max(0, all[i] - core[i]) + .066 * core[i] * deep(y) - .105 * deep(y) * Math.sqrt(pulp[i])), 1);
  }
  // Spongy bone: eight sheets of thin curved struts on top of each other, as the beam meets them through the jaw.
  function trabeculae(w, h, seed) {
    const o = new Float32Array(w * h), patch = cloud(w, h, 9, seed);
    [1.8, 2.1, 2.5, 2.9, 3.4, 4, 4.8, 5.8].forEach((size, l) => {
      const n = cloud(w, h, size, seed + 10 + l, 1.25), k = .5 + .06 * size, at = l * 43717;
      for (let i = 0; i < o.length; i++) o[i] += k * Math.exp(-((n[i] / .27) ** 2)) * clamp(.5 + .6 * patch[(i + at) % o.length]);
    });
    return o;
  }
  // Gum and bone with a socket round every root: a thin dark line (ligament) hugs the root, then a thin bright one.
  // crest and gum are lists of points; solid is an outline that touches the bone directly, like an implant.
  function jaw({ seed, teeth, solid = '', crest, gum }) {
    const a = area(-OX, -215, FW - OX, FH - OY), W = a.w / 2, H = a.h / 2, roots = teeth.map(([k, at]) => new Path2D(warp(k.roots, place(at))));
    const ring = w => g => { g.lineWidth = w; roots.forEach(p => { g.stroke(p); g.fill(p); }); };
    const under = q => curve(q) + `L${FW} ${FH}L${-FW} ${FH}Z`, below = paint(a, fill(under(crest)));
    const bone = blur(below, 2.5).d, plate = blur(below, 26).d, soft = blur(paint(a, fill(under(gum))), 5).d;
    const edge = blur(paint(a, g => { g.lineWidth = 7; g.stroke(new Path2D(curve(crest))); }), 1.8).d;
    const socket = blur(paint(a, g => { ring(11)(g); fill(solid)(g); }), 1.1).d, lamina = blur(paint(a, ring(25)), 1.6).d;
    const web = enlarge(trabeculae(W, H, seed), W, H, a.w, a.h), mott = enlarge(cloud(W, H, 34, seed + 9), W, H, a.w, a.h);
    return blur(make(a, (x, y, i) => {
      const open = 1 - socket[i], thick = lerp(.75, 1.05, smooth(0, 260, y)) * (1 + .12 * mott[i]);
      return .075 * soft[i] + thick * (plate[i] * (.1 + .04 * web[i]) + bone[i] * open * (.02 + .17 * web[i])) + bone[i] * .26 * Math.max(0, lamina[i] - socket[i]) + .2 * edge[i] * open;
    }), .7);
  }
  // Molar cut down for a crown, and the crown that fits over it: outer shape minus the prepared tooth.
  function prepared() {
    const a = area(-222, -392, 222, 440), body = puff(paint(a, fill(K.prep, K.roots))).d, whole = crowned(a, K.crown, K.roots), cap = paint(a, fill(K.crown)).d;
    return { a, body, cap, shell: make(a, (x, y, i) => cap[i] * Math.max(0, whole[i] - body[i])).d };
  }

  /* ---------- turned metal, computed from its profile ---------- */
  const chord = (r, x) => r > Math.abs(x) ? Math.sqrt(r * r - x * x) / 20 : 0; // mm of metal the beam crosses in a round bar
  const profile = pts => y => { for (let i = 1; i < pts.length; i++) if (y >= pts[i - 1][0] && y < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (y - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])); return 0; };
  // Same for a threaded bar, near and far side added up. Right-handed: on the near side the ridges rise from left to right.
  function thread(x, y, core, depth, pitch) {
    let sum = 0;
    for (const side of [1, -1]) {
      let z = Math.sqrt(Math.max(0, (core + depth / 2) ** 2 - x * x));
      for (let i = 0; i < 5; i++) { const f = ((y / pitch - Math.atan2(side * z, x) / (2 * Math.PI)) % 1 + 1) % 1, r = core + depth * smooth(.1, .42, f) * (1 - smooth(.58, .9, f)); z = Math.sqrt(Math.max(0, r * r - x * x)); }
      sum += z;
    }
    return sum / 40;
  }

  /* ---------- film: adds the maps up and develops the sum ---------- */
  const QUAD = `#version 300 es
    uniform vec4 box, move, crop; uniform float turn; out vec2 uv;
    void main() {
      vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1), p = (box.xy + c * box.zw) * move.zw; uv = mix(crop.xy, crop.zw, c);
      p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p + move.xy + vec2(${OX}, ${OY});
      gl_Position = vec4(p / vec2(${FW}, ${FH}) * 2. - 1., 0, 1);
    }`;
  const FULL = `#version 300 es
    out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(uv * 2. - 1., 0, 1); }`;
  const HEAD = '#version 300 es\nprecision highp float; in vec2 uv; out vec4 o;\n';
  const SUM = HEAD + 'uniform sampler2D map; uniform float k; void main() { o = vec4(k * texture(map, uv).r); }';
  const GLOW = HEAD + `uniform sampler2D map; uniform vec2 dir; uniform float first;
    void main() { float s = 0., n = 0.; for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / 22.), v = texture(map, uv + dir * float(i)).r; s += w * mix(v, 1. - exp(-v), first); n += w; } o = vec4(s / n); }`;
  // An imaging plate is read by a red laser, line by line: where the line has been the picture is finished, ahead of it it is still dim.
  const DEVELOP = HEAD + `uniform sampler2D map, glow, grain; uniform vec4 tick; uniform float line, way, beam, dim, done, flip;
    const vec2 F = vec2(${FW}, ${FH});
    float at(vec2 p) { return texture(map, vec2(mix(p.x, F.x - p.x, flip), p.y) / F).r; }
    float light(float d) { float b = 1. - exp(-d); return mix(b, b * b * (3. - 2. * b), .45); }
    void main() {
      vec2 p = vec2(uv.x, 1. - uv.y) * vec2(1920, 1080) - (vec2(1920, 1080) - F) / 2.;                        // film px, y down
      vec2 q = abs(p - F / 2.) - F / 2. + 58.; float edge = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - 58.; // below 0 inside the film
      float d = at(p), soft = (at(p + 1.7) + at(p - 1.7) + at(p + vec2(1.7, -1.7)) + at(p + vec2(-1.7, 1.7))) / 4.;
      float ahead = (p.y - line) * way, read = done * smoothstep(3., -3., ahead);
      float b = mix(light(soft) * mix(.94, .4, dim), light(max(0., d + .6 * (d - soft))), read);
      b += read * b * (1. - b) * .7 * exp(min(ahead, 0.) / 80.);                                              // the plate glows on for a moment
      b += (1. - b) * texture(glow, vec2(mix(p.x, F.x - p.x, flip), p.y) / F).r * .07 + .01;
      vec2 v = p / F - .5; b *= 1. - .5 * dot(v, v);
      float g = texture(grain, (p + tick.xy) / 717.).r + texture(grain, (mat2(.8, .6, -.6, .8) * p + tick.zw) / 870.).r - 1.;
      b += g * mix(1., .6, read) * (.035 + .13 * b * (1. - b));
      vec3 c = mix(vec3(.02, .025, .034), vec3(.965, .985, 1.), b);
      vec3 room = vec3(.012, .014, .018) + vec3(.02, .023, .028) * exp(-max(edge, 0.) / 120.) + g * .01;
      c = mix(c, room, smoothstep(-.7, .7, edge)) + vec3(.13, .145, .16) * smoothstep(1.6, 0., abs(edge + .8)) * mix(1., .55, uv.x);
      c += vec3(.988, .173, .133) * beam * smoothstep(70., 0., edge + 4.) * (.95 * smoothstep(1.9, .5, abs(ahead)) + .2 * exp(-abs(ahead) / 7.));
      o = vec4(c, 1);
    }`;

  // maps: { name: map }. still and the parts of draw(parts, look) are lists of [name, how]; how = { x, y, sx, sy, rot, k, h, crop }.
  // Still parts are added up once, the others for every frame.
  function film(canvas, maps, still) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    let run, tex, base, sum, small, grain;
    const texture = (w, h, data, format = gl.R16F, wrap = gl.CLAMP_TO_EDGE) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RED, format === gl.R8 ? gl.UNSIGNED_BYTE : gl.FLOAT, data);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    const target = (w, h) => { const t = texture(w, h, null), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
    function program(vs, fs) {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); }
      gl.linkProgram(p); const loc = {};
      return (to, values, textures) => { // draws one rectangle
        gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height);
        const at = n => loc[n] ??= gl.getUniformLocation(p, n);
        textures.forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at(n), i); });
        for (const n in values) { const v = values[n]; Array.isArray(v) ? gl['uniform' + v.length + 'fv'](at(n), v) : gl.uniform1f(at(n), v); }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
    }
    function setup() {
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      run = { sum: program(QUAD, SUM), glow: program(FULL, GLOW), develop: program(FULL, DEVELOP) };
      tex = {}; for (const n in maps) tex[n] = texture(maps[n].w, maps[n].h, maps[n].d);
      base = target(FW, FH); sum = target(FW, FH); small = [target(FW / 4, FH / 4), target(FW / 4, FH / 4)];
      grain = texture(512, 512, Uint8Array.from(NOISE.subarray(0, 512 * 512), v => (v + .5) * 255), gl.R8, gl.REPEAT); // magnified by linear filtering, it repeats without a seam
      gl.clearColor(0, 0, 0, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, base.f); gl.clear(gl.COLOR_BUFFER_BIT); lay(base, still);
    }
    function lay(to, parts) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (const [n, { x = 0, y = 0, sx = 1, sy = 1, rot = 0, k = 1, h, crop = [0, 0, 1, 1] } = {}] of parts) if (k) { const m = maps[n]; run.sum(to, { box: [m.x0, m.y0, m.w, h || m.h], move: [x, y, sx, sy], turn: rot * Math.PI / 180, crop, k }, [['map', tex[n]]]); }
      gl.disable(gl.BLEND);
    }
    setup();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { setup(); __stage.redraw(); });
    return {
      // line: height of the laser on the film (px), way: 1 = moving down, -1 = up, beam: its brightness, dim: how dark the unread
      // part is, done: 1 = show the finished picture where the line has been, flip: 1 = other side of the jaw.
      draw(parts, { t, duration, line = -99, way = 1, dim = 0, beam = dim, done = 1, flip = 0 }) {
        run.sum(sum, { box: [-OX, -OY, FW, FH], move: [0, 0, 1, 1], turn: 0, crop: [0, 0, 1, 1], k: 1 }, [['map', base.t]]); lay(sum, parts);
        run.glow(small[0], { dir: [8 / FW, 0], first: 1 }, [['map', sum.t]]); run.glow(small[1], { dir: [0, 8 / FH], first: 0 }, [['map', small[0].t]]);
        const n = Math.floor(t * 8) % Math.round(duration * 8), tick = [1, 2, 3, 4].map(i => Math.floor(rand(n * 4 + i) * 512));
        run.develop(null, { tick, line, way, beam, dim, done, flip }, [['map', sum.t], ['glow', small[1].t], ['grain', grain]]);
      },
    };
  }

  window.Xray = { FW, FH, OX, OY, MOLAR, MOLAR2, PREMOLAR, area, make, paint, fill, warp, curve, blur, puff, crowned, cloud, deep, tooth, jaw, prepared, chord, profile, thread, smooth, film };
})();
