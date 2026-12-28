/* Clay stop-motion look, shared by clay-implant, clay-crown and clay-zirconia.
   Shapes are modelled once, roughened like hand-pressed clay, lit by one window and photographed 12 times a second.
   Load after three.iife.js, stage.js and dental3d.js. Millimetres, y up, the tabletop is y = 0. */
(function () {
  const { lerp, clamp, rand } = Stage, TAU = Math.PI * 2;
  const FPS = 12;    // poses a second
  const TAKES = 4;   // near-identical copies of every shape; swapping them is the "boil"

  // ---- noise -------------------------------------------------------------------------------------------------
  // Smooth 3D noise, roughly -1..1, the same on every load. wrap (2^n - 1) makes it tile.
  const P = new Uint8Array(256).map((_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand(i) * (i + 1)), k = P[i]; P[i] = P[j]; P[j] = k; }
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v); };
  function noise(x, y, z, wrap = 255) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), i = X & wrap, I = (X + 1) & wrap, j = Y & wrap, J = (Y + 1) & wrap, k = Z & 255, K = (Z + 1) & 255;
    x -= X; y -= Y; z -= Z;
    const u = fade(x), v = fade(y), h = (a, b, c) => P[(P[(P[a] + b) & 255] + c) & 255];
    const layer = (c, w) => lerp(lerp(grad(h(i, j, c), x, y, w), grad(h(I, j, c), x - 1, y, w), u), lerp(grad(h(i, J, c), x, y - 1, w), grad(h(I, J, c), x - 1, y - 1, w), u), v);
    return lerp(layer(k, z), layer(K, z - 1), fade(z));
  }

  // ---- shapes ------------------------------------------------------------------------------------------------
  // Distance to a rounded box, and soft joins and cuts, for sculpt().
  const box = (x, y, z, hx, hy, hz, r) => { const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r; };
  const join = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
  const cut = (a, b, k) => -join(-a, b, k);

  // Meshes a distance function (negative inside) on a grid. Edges come out soft and triangles even, which suits clay.
  function sculpt(f, lo, hi, step = .22) {
    const [nx, ny, nz] = lo.map((a, i) => Math.ceil((hi[i] - a) / step) + 1), Y = nx, Z = nx * ny;
    const v = new Float32Array(Z * nz), at = new Int32Array(Z * nz), pos = [], idx = [];
    for (let k = 0, p = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, p++) v[p] = f(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
    const corner = [0, 1, Y, Y + 1, Z, Z + 1, Z + Y, Z + Y + 1], edges = [];
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) edges.push([a, a | b]);
    // One point in each cell the surface passes through...
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const p = i + j * Y + k * Z; let x = 0, y = 0, z = 0, n = 0;
      if (Math.abs(v[p]) > step * 3) continue;
      for (const [a, b] of edges) { const A = v[p + corner[a]], B = v[p + corner[b]]; if (A < 0 === B < 0) continue;
        const t = A / (A - B), d = a ^ b; x += (a & 1) + (d & 1 ? t : 0); y += (a >> 1 & 1) + (d & 2 ? t : 0); z += (a >> 2 & 1) + (d & 4 ? t : 0); n++; }
      if (n) { at[p] = pos.length / 3; pos.push(lo[0] + (i + x / n) * step, lo[1] + (j + y / n) * step, lo[2] + (k + z / n) * step); }
    }
    // ...and a patch across each grid line it cuts.
    const patch = (a, b, c, d, out) => out ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c);
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const p = i + j * Y + k * Z, s = v[p] < 0;
      if (s !== v[p + 1] < 0) patch(at[p - Y - Z], at[p - Z], at[p], at[p - Y], s);
      if (s !== v[p + Y] < 0) patch(at[p - Z - 1], at[p - 1], at[p], at[p - Z], s);
      if (s !== v[p + Z] < 0) patch(at[p - 1 - Y], at[p - Y], at[p], at[p - 1], s);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  }

  // Spins a profile, listed from the bottom centre up the outside to the top centre. Corners come out rounded.
  function turn(points, soft = .5, seg = 72) {
    let p = []; const v = points.map(q => new THREE.Vector2(...q));
    v.slice(1).forEach((b, i) => { const a = v[i], n = Math.max(1, Math.round(a.distanceTo(b) / soft)); for (let k = 0; k < n; k++) p.push(a.clone().lerp(b, k / n)); });
    p.push(v[v.length - 1]);
    for (let r = 0; r < 2; r++) p = [p[0], ...p.slice(1).flatMap((b, i) => [p[i].clone().lerp(b, .25), p[i].clone().lerp(b, .75)]), p[p.length - 1]];
    return new THREE.LatheGeometry(p, seg);
  }

  // A rolled coil wound round a core. Right-handed: turning clockwise from above drives it down.
  function thread({ top, bottom, core, depth, pitch, seg = 72 }) {
    const rows = Math.ceil((top - bottom) / pitch * 12), rings = [];
    for (let j = 0; j <= rows; j++) { const y = lerp(bottom, top, j / rows), fadeOut = clamp((top - y) / pitch) * clamp((y - bottom) / pitch);
      rings.push(a => { const r = core(y) + depth * fadeOut * Math.pow(.5 - .5 * Math.cos((y / pitch) * TAU + a), .8); return [r * Math.cos(a), y, r * Math.sin(a)]; }); }
    return Dental3D.loft(rings, seg);
  }

  // A crown on its way to being a crown, standing on its edge at y = 0. Every version has the same point layout.
  // relief: depth of the cusps. hollow: how far the inside is pressed. raw: 0 a crown .. 1 a plain puck. facets: knife cuts round a puck.
  const EDGE = 1.4;                                    // height of the crown's edge above the kit's origin
  let whole;
  function halfCrown({ relief = 1, hollow = 1, raw = 0, facets = 0, wide = 5, tall = 4.6 } = {}, seg = 100, rings = 131) {
    whole = whole || Dental3D.crown({ seg });
    const g = whole.clone(), p = g.attributes.position, soft = n => Math.sign(n) * Math.abs(n) ** .6;
    for (let v = 0; v < p.count; v++) {
      const ring = Math.floor(v / (seg + 1)), a = v % (seg + 1) / seg * TAU, x = p.getX(v), z = p.getZ(v); let y = p.getY(v) - EDGE;
      if (ring < rings) {                              // outside, from the bottom edge up to the middle of the top
        const u = ring / (rings - 1), th = lerp(.86 * Math.PI, 0, u), flat = clamp((u - .5) / .24), part = TAU / facets;
        const r = wide * soft(Math.sin(th)) * (facets ? Math.cos(part / 2) / Math.cos(a % part - part / 2) : 1);
        y -= (1 - relief) * flat * flat * (3 - 2 * flat) * Dental3D.occlusal(x, z);
        p.setXYZ(v, lerp(x, r * Math.cos(a), raw), lerp(y, tall / 2 * (1 + soft(Math.cos(th))), raw), lerp(z, r * Math.sin(a), raw));
      } else if (ring < rings + 8) { const r = (ring - rings) / 8 * 2.95 + .001; p.setXYZ(v, lerp(r * Math.cos(a), x, hollow), lerp(.02, y, hollow), lerp(r * Math.sin(a), z, hollow)); }
      else { const first = v % (seg + 1); p.setXYZ(v, p.getX(first), p.getY(first), p.getZ(first)); }   // the edge that joins inside and outside
    }
    return g;
  }

  // ---- hand-pressed clay -------------------------------------------------------------------------------------
  // Welds a clean shape, pushes its surface in and out, presses thumbs into it, and returns TAKES versions of it.
  // keep(x, y, z) 0..1 protects places that must stay true, such as a margin. tint(x, y, z) scales the colour.
  function clay(geo, { lump = .1, wave = 3, dents = 6, dent = .18, size = 1.5, boil = .045, seed = 1, keep = () => 1, tint = () => 1, press = () => 0 } = {}) {
    const bare = new THREE.BufferGeometry(); bare.setAttribute('position', geo.attributes.position); bare.setIndex(geo.index);
    const g = THREE.mergeVertices(bare, 1e-3), rest = g.attributes.position, n = rest.count; g.computeVertexNormals();
    const N = g.attributes.normal, push = new Float32Array(n), hold = new Float32Array(n), color = new Float32Array(n * 3);
    const thumbs = Array.from({ length: dents }, (_, i) => { const v = Math.floor(rand(seed * 31 + i) * n); return [rest.getX(v), rest.getY(v), rest.getZ(v), size * lerp(.7, 1.3, rand(seed * 17 + i))]; });
    for (let i = 0; i < n; i++) {
      const x = rest.getX(i), y = rest.getY(i), z = rest.getZ(i), s = seed * 7.3;
      let d = lump * (noise(x / wave + s, y / wave, z / wave) + .45 * noise(x / wave * 2.6, y / wave * 2.6 + s, z / wave * 2.6));
      for (const [a, b, c, r] of thumbs) { const q = Math.hypot(x - a, y - b, z - c) / r; if (q < 1.6) d += dent * (.22 * Math.exp(-(((q - 1.1) / .2) ** 2)) - (q < 1 ? (1 - q * q) ** 2 : 0)); }
      hold[i] = keep(x, y, z); push[i] = d * hold[i] - press(x, y, z, N.getX(i), N.getY(i), N.getZ(i));
      color.fill(tint(x, y, z, N.getX(i), N.getY(i), N.getZ(i)) * (1 + .05 * noise(x * .28, y * .28 + s, z * .28) + .025 * noise(x * 1.1 + s, y * 1.1, z * 1.1)), i * 3, i * 3 + 3);
    }
    const paint = new THREE.BufferAttribute(color, 3);
    return Array.from({ length: TAKES }, (_, t) => {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const x = rest.getX(i), y = rest.getY(i), z = rest.getZ(i), d = push[i] + boil * hold[i] * noise(x * .42 + t * 19.7, y * .42 + seed, z * .42 - t * 7.1);
        pos[i * 3] = x + N.getX(i) * d; pos[i * 3 + 1] = y + N.getY(i) * d; pos[i * 3 + 2] = z + N.getZ(i) * d; }
      const take = new THREE.BufferGeometry(); take.setIndex(g.index); take.setAttribute('position', new THREE.BufferAttribute(pos, 3)); take.setAttribute('rest', rest); take.setAttribute('color', paint);
      take.computeVertexNormals(); return take;
    });
  }

  // One tile of clay skin, SPAN mm across: thumbprints over a fine tooth. Red and green hold the slope, blue the height.
  const SPAN = 15;
  function skin(size = 1024) {
    const H = new Float32Array(size * size), mm = size / SPAN;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = .004 * noise(x / size * 256, y / size * 256, 1) + .007 * noise(x / size * 64, y / size * 64, 2, 63) + .022 * noise(x / size * 16, y / size * 16, 3, 15);
    for (let n = 0; n < 24; n++) {
      const cx = rand(n + 1) * size, cy = rand(n + 101) * size, turnBy = rand(n + 201) * TAU, w = lerp(.85, 1.15, rand(n + 301)), h = w * 1.35, R = Math.ceil(h * mm), c = Math.cos(turnBy), s = Math.sin(turnBy);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const u = (i * c + j * s) / mm, v = (j * c - i * s) / mm, q = Math.hypot(u / w, v / h); if (q >= 1) continue;
        const bend = .16 * noise(u * 1.1, v * 1.1, n * 3.7), ring = (n % 3 ? Math.hypot(u, v > 0 ? v * .8 : v * .25) : v + .5 * Math.exp(-u * u / .3)) + bend;   // loops, and every third an arch
        const touch = clamp((1 - q) / .3) * clamp(.75 + 2.2 * noise(u * .9 + n, v * .9, 5)), o = ((Math.round(cy) + j + size) % size) * size + (Math.round(cx) + i + size) % size;
        H[o] = lerp(H[o], lerp(.004, .012, rand(n + 401)) * Math.cos(ring / .165 * TAU) - .05 * (1 - q * q), touch);
      }
    }
    const data = new Uint8Array(size * size * 4), b = v => clamp(Math.round(128 + 127 * v), 0, 255);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const o = y * size + x, l = y * size + (x + size - 1) % size, r = y * size + (x + 1) % size, d = ((y + size - 1) % size) * size + x, u = ((y + 1) % size) * size + x;
      data.set([b((H[l] - H[r]) * mm), b((H[d] - H[u]) * mm), b(H[o] * 12), 255], o * 4); }
    const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  }
  let skinTexture;
  // Matte clay. The skin is projected from three sides, so prints keep one size on every shape and stick to it as it squashes.
  function matter(color, { rough = .74, print = 1, ...more } = {}) {
    skinTexture = skinTexture || skin();
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, vertexColors: true, shadowSide: THREE.FrontSide, ...more });
    m.onBeforeCompile = s => {
      s.uniforms.skin = { value: skinTexture }; s.uniforms.print = { value: print };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest, vFacing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vFacing = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D skin; uniform float print; uniform mat3 normalMatrix; varying vec3 vRest, vFacing;')
        .replace('#include <normal_fragment_maps>', `
          vec3 side = pow(abs(normalize(vFacing)), vec3(5.)); side /= side.x + side.y + side.z;
          vec3 at = vRest / ${SPAN.toFixed(1)};
          vec3 a = texture2D(skin, at.zy).xyz, b = texture2D(skin, at.xz + .37).xyz, c = texture2D(skin, at.xy + .71).xyz;
          vec2 pa = a.xy * 2. - 1., pb = b.xy * 2. - 1., pc = c.xy * 2. - 1.;
          normal = normalize(normal + print * normalMatrix * (side.x * vec3(0., pa.y, pa.x) + side.y * vec3(pb.x, 0., pb.y) + side.z * vec3(pc.xy, 0.)));`);
    };
    return m;
  }

  // ---- the set -----------------------------------------------------------------------------------------------
  const SPREAD = .1;                         // how fast a shadow softens with distance: the size of the window
  const REACH = 92, DEPTH = 150;             // width and depth of the area the window lights
  // Shadows sharp where things touch and softer further away, and the edges of the window itself. Replaces the hard "basic" shadow.
  THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/#else\s+float getShadow\([\s\S]*?\n\t#endif\n/, `#else
    vec2 disc(int i, float n, float turn) { float a = float(i) * 2.39996 + turn; return sqrt((float(i) + .5) / n) * vec2(cos(a), sin(a)); }
    // How much of the window reaches this spot. Left of -20 only the wall is lit, so that is where the frame falls.
    float window(vec2 p) { vec2 w = (p - .5) * ${REACH.toFixed(1)};
      float bar = smoothstep(1., 4.5, abs(w.y - 21.)), main = smoothstep(-28., -19., w.x), next = smoothstep(-37., -43., w.x);
      return mix(.4, 1., max(main, next) * bar); }
    float getShadow(sampler2D map, vec2 size, float strength, float bias, float radius, vec4 coord) {
      vec3 p = coord.xyz / coord.w;
      if (any(lessThan(p, vec3(0.))) || any(greaterThan(p, vec3(1.)))) return window(p.xy);
      // Tilt the comparison with the surface, so a slope does not shade itself.
      vec3 dx = dFdx(p), dy = dFdy(p); float area = dx.x * dy.y - dx.y * dy.x;
      vec2 slope = abs(area) < 1e-12 ? vec2(0.) : clamp(vec2(dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z) / area, -1.6, 1.6);
      float turn = 6.2832 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.0671106, .00583715)))), reach = ${(2.4 / REACH).toFixed(5)}, blocked = 0., found = 0.;
      p.z -= bias;
      for (int i = 0; i < 20; i++) { vec2 o = disc(i, 20., turn) * reach; float d = textureLod(map, p.xy + o, 0.).r; if (d < p.z + dot(o, slope) - .0006) { blocked += d; found++; } }
      if (found < .5) return window(p.xy);
      float r = clamp((p.z - blocked / found) * ${(DEPTH / REACH * SPREAD).toFixed(5)}, .0008, reach), lit = 0.;
      for (int i = 0; i < 24; i++) { vec2 o = disc(i, 24., turn) * r; lit += step(p.z + dot(o, slope), textureLod(map, p.xy + o, 0.).r); }
      return lit / 24. * window(p.xy);
    }
  #endif
`);

  function studio({ look = [0, 8, 0], distance = 70, turn = 0, tilt = 24, fov = 24, paper = '#e6dccf', focus = 0, sun = [-.72, .46, .5] } = {}) {
    const canvas = document.querySelector('#stage canvas'), W = 1920, H = 1080;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.setSize(W, H, false); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap;
    const scene = new THREE.Scene(), rad = Math.PI / 180, target = new THREE.Vector3(...look);
    const camera = new THREE.PerspectiveCamera(fov, W / H, 10, 260);
    camera.position.set(Math.sin(turn * rad) * Math.cos(tilt * rad), Math.sin(tilt * rad), Math.cos(turn * rad) * Math.cos(tilt * rad)).multiplyScalar(distance).add(target); camera.lookAt(target);

    // The window: warm, low, from the left.
    const lamp = new THREE.DirectionalLight('#fff0de', 3.3), aim = new THREE.Vector3(...sun).normalize();
    lamp.position.copy(aim).multiplyScalar(DEPTH / 2); lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.bias = .0006; lamp.shadow.normalBias = .07;
    Object.assign(lamp.shadow.camera, { left: -REACH / 2, right: REACH / 2, top: REACH / 2, bottom: -REACH / 2, near: 1, far: DEPTH });
    scene.add(lamp);

    // The room: a pale ball around the set, brightest at the window, warm underneath where light bounces off the paper.
    const room = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })), rp = room.geometry.attributes.position, rc = [];
    for (let i = 0; i < rp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(rp, i).normalize(), up = v.y * .5 + .5, glow = Math.pow(Math.max(0, v.dot(aim)), 5) * 3.2;
      rc.push(lerp(.62, .72, up) + glow, lerp(.52, .76, up) + glow * .97, lerp(.44, .82, up) + glow * .92); }
    room.geometry.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
    const air = new THREE.Scene(); air.add(room); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(air, .02).texture; scene.environmentIntensity = .55;

    // Seamless paper: flat under the set, curving up behind it.
    const R = 20, back = -34, line = [[0, 70]]; for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI / 2; line.push([R - R * Math.cos(a), back + R - R * Math.sin(a)]); } line.push([110, back]); line.reverse();
    const sheet = new THREE.PlaneGeometry(320, 1, 1, line.length - 1), sp = sheet.attributes.position;
    line.forEach(([y, z], i) => { for (let s = 0; s < 2; s++) sp.setXYZ(i * 2 + s, s ? 160 : -160, y, z); }); sheet.computeVertexNormals();
    const ground = new THREE.Mesh(sheet, new THREE.MeshStandardMaterial({ color: paper, roughness: .96 })); ground.receiveShadow = true; scene.add(ground);

    // Takes the picture. sharp: the point to focus on, if the action has moved away from the middle.
    const develop = finish(renderer, scene, camera), ahead = new THREE.Vector3(), spot = new THREE.Vector3();
    const shoot = (i, sharp) => develop(i, sharp ? spot.set(...sharp).sub(camera.position).dot(camera.getWorldDirection(ahead)) : distance + focus);
    // How much daylight there is: 1 is the usual morning, 0 is dusk, when the light is low and blue.
    const day = lamp.color.clone(), dusk = new THREE.Color('#8fa3cf');
    const daylight = v => { lamp.color.lerpColors(dusk, day, v); lamp.intensity = lerp(.5, 3.3, v); scene.environmentIntensity = lerp(.16, .55, v); };
    return { scene, camera, renderer, daylight, shoot };
  }

  // ---- the photograph ----------------------------------------------------------------------------------------
  // Three passes over the rendered frame: contact shade in the creases, a shallow lens, then tone and a little grain.
  function finish(renderer, scene, camera) {
    const W = 1920, H = 1080, half = THREE.HalfFloatType;
    const shot = new THREE.WebGLRenderTarget(W, H, { type: half, samples: 4, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
    const shade = new THREE.WebGLRenderTarget(W / 2, H / 2, { depthBuffer: false }), graded = new THREE.WebGLRenderTarget(W, H, { type: half, depthBuffer: false });
    const flat = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), card = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); flat.add(card);
    const pass = (uniforms, main) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D depth, picture, shade; uniform vec2 lens; uniform float focus, take; const vec2 px = vec2(${1 / W}, ${1 / H});
        float far(vec2 p) { return ${(camera.near * camera.far).toFixed(4)} / (${camera.far.toFixed(1)} - texture2D(depth, p).r * ${(camera.far - camera.near).toFixed(1)}); }
        vec3 place(vec2 p) { p = (floor(p / px + .25) + .5) * px; return vec3((p * 2. - 1.) * lens, -1.) * far(p); }
        ${main}` });
    const lens = new THREE.Vector2(Math.tan(camera.fov * Math.PI / 360) * camera.aspect, Math.tan(camera.fov * Math.PI / 360));
    // How much of its surroundings each point can see.
    const creases = pass({ depth: shot.depthTexture, lens }, `void main() {
      vec3 p = place(vUv), l = p - place(vUv - vec2(px.x, 0.)), r = place(vUv + vec2(px.x, 0.)) - p, d = p - place(vUv - vec2(0., px.y)), u = place(vUv + vec2(0., px.y)) - p;
      vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
      vec2 cell = mod(floor(gl_FragCoord.xy), 4.); float turn = (cell.x * 4. + cell.y) * 2.39996, hidden = 0.;
      for (int i = 0; i < 18; i++) { float a = float(i) * 2.39996 + turn, q = (float(i) + .5) / 18.; vec3 v = place(vUv + vec2(cos(a), sin(a) * ${(W / H).toFixed(4)}) * q * 4.2 / (lens.x * 2. * -p.z)) - p;
        float vv = dot(v, v); hidden += max(0., dot(v, n) / sqrt(vv + .0001) - .06) * max(0., 1. - vv / 18.); }
      gl_FragColor = vec4(vec3(1. - hidden / 18. * 1.75), 1.); }`);
    // Shade is tinted warm rather than black. Alpha keeps how far out of focus the point is, in pixels.
    const grade = pass({ depth: shot.depthTexture, picture: shot.texture, shade: shade.texture, focus: 1, lens }, `void main() {
      float z = far(vUv), sum = 0., w = 0.;
      for (int i = 0; i < 16; i++) { vec2 p = vUv + (vec2(float(i % 4), float(i / 4)) - 1.5) * 2. * px; float k = max(.001, 1. - abs(far(p) - z) * .8); sum += texture2D(shade, p).r * k; w += k; }
      float s = clamp(sum / w, 0., 1.);
      z = min(z, min(min(far(vUv + vec2(px.x, 0.)), far(vUv - vec2(px.x, 0.))), min(far(vUv + vec2(0., px.y)), far(vUv - vec2(0., px.y)))));   // an edge pixel belongs to whatever is in front
      gl_FragColor = vec4(texture2D(picture, vUv).rgb * mix(vec3(.30, .17, .12), vec3(1.), s), clamp((z - focus) / z * 46., -10., 10.)); }`);
    const develop = pass({ picture: graded.texture, take: 0 }, `
      void main() {
        vec4 mid = texture2D(picture, vUv); vec3 sum = mid.rgb; float n = 1.;
        for (int i = 0; i < 44; i++) { float r = sqrt((float(i) + .5) / 44.) * 10., a = float(i) * 2.39996; vec4 c = texture2D(picture, vUv + vec2(cos(a), sin(a)) * r * px);
          float blur = c.a > mid.a ? min(abs(c.a), abs(mid.a) * 2.) : abs(c.a); sum += mix(sum / n, c.rgb, smoothstep(r - 1., r + 1., blur)); n++; }
        vec3 c = sum / n; vec2 v = vUv - .5; c *= 1. - .42 * dot(v, v);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + take * 17., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .022; }`);
    renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
    const run = (material, to) => { card.material = material; renderer.setRenderTarget(to); renderer.render(flat, eye); };
    return (i, focus) => { develop.uniforms.take.value = i; grade.uniforms.focus.value = focus; renderer.setRenderTarget(shot); renderer.render(scene, camera); run(creases, shade); run(grade, graded); run(develop, null); };
  }

  // ---- moving things by hand ---------------------------------------------------------------------------------
  // A lump on the set. It keeps its takes; boil() swaps them.
  function lump(takes, material, parent) { const m = new THREE.Mesh(takes[0], material); m.takes = takes; m.castShadow = m.receiveShadow = true; if (parent) parent.add(m); return m; }
  const ORDER = [0, 2, 1, 3, 0, 1, 2, 3, 1, 0, 3, 2];
  const boil = (m, i) => { m.geometry = m.takes[ORDER[Math.floor(i) % ORDER.length] % m.takes.length]; };
  // Puts a thing somewhere, turned, and squashed (s < 1) or stretched (s > 1) with its volume kept.
  function put(o, x, y, z, { rx = 0, ry = 0, rz = 0, s = 1 } = {}) { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); }
  // Lowers or lifts a thing until its lowest point rests on the floor, whatever way up it is.
  function sit(o, floor = 0) {
    let low = Infinity; o.updateMatrixWorld(true);
    o.traverse(m => { if (!m.takes) return; const p = m.geometry.attributes.position.array, e = m.matrixWorld.elements; for (let i = 0; i < p.length; i += 3) low = Math.min(low, e[1] * p[i] + e[5] * p[i + 1] + e[9] * p[i + 2] + e[13]); });
    o.position.y += floor - low;
  }
  // Reads a list with one value per pose, starting at pose `from`. Holds the ends.
  const at = (i, from, list) => list[clamp(Math.round(i) - from, 0, list.length - 1)];

  // The film: draws a pose only when it changes, so the frames in between cost nothing. pose(i) may return the point to focus on.
  function film({ poses, poster, pose, shoot }) {
    let shown = -1;
    Stage.run({ duration: poses / FPS, poster: poster / FPS, render(t) { const i = Math.floor(t * FPS + 1e-4) % poses; if (i === shown) return; shown = i; shoot(i, pose(i)); } });
  }

  window.Clay = { noise, box, join, cut, sculpt, turn, thread, halfCrown, EDGE, clay, matter, studio, lump, boil, put, sit, at, film, FPS };
})();
