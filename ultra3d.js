/* ============================================================================
   ULTRA 3D: the whole game as a low-poly 3D world with a camera you can spin.

   index.html still runs the game. This file only looks at the game's own
   variables (entities, zones, obstacles, ...) and draws them with three.js
   (three.min.js). Classic never comes in here, and where WebGL is missing or far
   too slow the painted Ultra renderer (ultra.js) takes over.

   Coordinates: game (x, y) is world (x, z); world y is up.

   Sections: 1 drawing kit · 2 shape of the land · 3 the world · 4 people
             5 animals · 6 machines and giants · 7 camera · 8 effects
             9 frame · 10 controls · 11 hooking into the game
   ============================================================================ */
(() => {
'use strict';
const Painted = window.Ultra;
if (!window.THREE || !Painted) return;
const T3 = window.THREE, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k;
const smooth = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const rand = s => { let a = (s | 0) || 1; return () => { a = (a * 16807) % 2147483647; if (a < 0) a += 2147483647; return (a - 1) / 2147483646; }; };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

const glCanvas = document.createElement('canvas'); glCanvas.id = 'ultra-3d';
glCanvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:0;display:none;pointer-events:none';
let R3;
try { R3 = new T3.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' }); } catch (_) { return; }
document.body.appendChild(glCanvas);
R3.shadowMap.enabled = true; R3.shadowMap.type = T3.PCFShadowMap;
const scene = new T3.Scene(), cam3 = new T3.PerspectiveCamera(35, 1, 12, 5200);

/* ============================================================================
   1. DRAWING KIT
   Everything is made of a few unit-sized shapes. The same calls either draw this
   frame (one instanced mesh per shape) or bake into a fixed mesh for the scenery.
   ============================================================================ */
const _col = new Map();
function rgbOf(c) { let v = _col.get(c); if (!v) { const k = new T3.Color(c); v = [k.r, k.g, k.b]; _col.set(c, v); } return v; }
const mixCol = (a, b, k) => { const key = a + b + (k * 50 | 0); let v = _col.get(key); if (!v) { const p = rgbOf(a), q = rgbOf(b); v = [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)]; _col.set(key, v); } return v; };
const flat = g => { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); n.deleteAttribute('uv'); return n; };
const trap = (() => { const g = new T3.BoxGeometry(1, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { p.setX(i, p.getX(i) * 0.74); p.setZ(i, p.getZ(i) * 0.68); } return flat(g); })();
const flatRing = (a, b, n, t0 = 0, t1 = TAU) => { const g = new T3.RingGeometry(a, b, n, 1, t0, t1); g.rotateX(-Math.PI / 2); return flat(g); };
const starShape = (() => { const p = []; for (let i = 0; i < 8; i++) { const a = i * TAU / 8, b = (i + 1) * TAU / 8, ra = i % 2 ? 0.17 : 0.5, rb = i % 2 ? 0.5 : 0.17; p.push(0, 0.06, 0, Math.cos(b) * rb, 0, Math.sin(b) * rb, Math.cos(a) * ra, 0, Math.sin(a) * ra, 0, -0.06, 0, Math.cos(a) * ra, 0, Math.sin(a) * ra, Math.cos(b) * rb, 0, Math.sin(b) * rb); } const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; })();
const crescent = (() => { const g = flatRing(0.62, 1, 12, -1.15, 1.5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(-z, x), r = Math.hypot(x, z); if (r < 0.8) { const k = lerp(0.98, 0.7, Math.sin(clamp((a + 1.15) / 1.5, 0, 1) * Math.PI)); p.setX(i, x / r * k); p.setZ(i, z / r * k); } } return g; })();
const SHAPES = {
    box: flat(new T3.BoxGeometry(1, 1, 1)), trap,
    cyl: flat(new T3.CylinderGeometry(0.5, 0.5, 1, 7)), taper: flat(new T3.CylinderGeometry(0.34, 0.5, 1, 7)), cone: flat(new T3.ConeGeometry(0.5, 1, 7)),
    spike: flat(new T3.ConeGeometry(0.5, 1, 4)), lump: flat(new T3.IcosahedronGeometry(0.5, 0)), ball: flat(new T3.IcosahedronGeometry(0.5, 1)),
    dome: flat(new T3.SphereGeometry(0.5, 8, 3, 0, TAU, 0, Math.PI / 2)), roof: flat(new T3.ConeGeometry(0.5, 1, 12)), drum: flat(new T3.CylinderGeometry(0.5, 0.5, 1, 12)),
    star: starShape, hoop: flat(new T3.TorusGeometry(0.46, 0.05, 4, 14)),
    ring: flatRing(0.90, 1, 40), band: flatRing(0.97, 1, 64), disc: (() => { const g = new T3.CircleGeometry(1, 20); g.rotateX(-Math.PI / 2); return flat(g); })(), arc: crescent
};
// matrix stack: x axis, y axis, z axis, origin
const STACK = Array.from({ length: 40 }, () => new Float64Array(12)); let sp = 0, m = STACK[0];
const home = () => { sp = 0; m = STACK[0]; m.fill(0); m[0] = m[4] = m[8] = 1; }; home();
const push = () => { const n = STACK[++sp]; n.set(m); m = n; }, pop = () => { m = STACK[--sp]; };
const tr = (x, y, z) => { for (let i = 0; i < 3; i++) m[9 + i] += m[i] * x + m[3 + i] * y + m[6 + i] * z; };
const sc = (x, y = x, z = x) => { for (let i = 0; i < 3; i++) { m[i] *= x; m[3 + i] *= y; m[6 + i] *= z; } };
const spin2 = (p, q, a) => { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 3; i++) { const u = m[p + i], v = m[q + i]; m[p + i] = u * c + v * s; m[q + i] = v * c - u * s; } };
const ry = a => spin2(0, 6, a);      // turn to face game angle a
const rz = a => spin2(0, 3, a);      // tip the nose up
const rx = a => spin2(3, 6, a);      // roll sideways

let flash = 0, tint = 1;             // 0..1 towards white; brightness
let sink = null;                     // where shapes go: a layer's instanced meshes, or a Bake
class Layer {
    constructor(material, shadows, caps, order = 0) { Object.assign(this, { k: {}, material, shadows, order }); for (const n in caps) this.make(n, caps[n]); }
    make(n, cap) {
        const im = new T3.InstancedMesh(SHAPES[n], this.material, cap); im.instanceMatrix.setUsage(T3.DynamicDrawUsage);
        im.instanceColor = new T3.InstancedBufferAttribute(new Float32Array(cap * 3), 3); im.instanceColor.setUsage(T3.DynamicDrawUsage);
        im.frustumCulled = false; im.castShadow = im.receiveShadow = this.shadows; im.renderOrder = this.order; im.count = 0; scene.add(im);
        return this.k[n] = { im, cap, n: 0, M: im.instanceMatrix.array, C: im.instanceColor.array };
    }
    begin() { for (const n in this.k) this.k[n].n = 0; }
    end() { for (const n in this.k) { const q = this.k[n], a = q.im.instanceMatrix, c = q.im.instanceColor; q.im.count = q.n; q.im.visible = q.n > 0; if (q.n) { a.clearUpdateRanges(); a.addUpdateRange(0, q.n * 16); a.needsUpdate = true; c.clearUpdateRanges(); c.addUpdateRange(0, q.n * 3); c.needsUpdate = true; } } }
    emit(n, a, b, c, d, e, f, g, h, i, x, y, z, col) {
        const q = this.k[n] || this.make(n, 200); if (q.n >= q.cap) return; const o = q.n * 16, M = q.M, C = q.C, u = q.n * 3; q.n++;
        M[o] = a; M[o + 1] = b; M[o + 2] = c; M[o + 3] = 0; M[o + 4] = d; M[o + 5] = e; M[o + 6] = f; M[o + 7] = 0; M[o + 8] = g; M[o + 9] = h; M[o + 10] = i; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
        C[u] = lerp(col[0] * tint, 1, flash); C[u + 1] = lerp(col[1] * tint, 1, flash); C[u + 2] = lerp(col[2] * tint, 1, flash);
    }
}
class Bake {
    constructor(seed = 1, jitter = 0.07) { this.p = []; this.n = []; this.c = []; this.s = []; this.r = rand(seed); this.j = jitter; this.shade = null; this.sway = 0; }
    tri(ax, ay, az, bx, by, bz, cx, cy, cz, col, k = 1) {
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
        this.p.push(ax, ay, az, bx, by, bz, cx, cy, cz); this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
        const j = k * (1 + (this.r() - 0.5) * 2 * this.j);
        for (const y of [ay, by, cy]) { const q = j * (this.shade ? this.shade(y) : 1); this.c.push(col[0] * q, col[1] * q, col[2] * q); if (this.sway) this.s.push(Math.max(0, y) * this.sway); }
    }
    emit(n, a, b, c, d, e, f, g, h, i, x, y, z, col) {
        const P = SHAPES[n].attributes.position.array;
        for (let k = 0; k < P.length; k += 9) { const v = []; for (let j = 0; j < 9; j += 3) { const u = P[k + j], w = P[k + j + 1], q = P[k + j + 2]; v.push(a * u + d * w + g * q + x, b * u + e * w + h * q + y, c * u + f * w + i * q + z); } this.tri(...v, col, tint); }
    }
    quad(x0, y0, x1, y1, h, col) { this.tri(x0, h, y0, x0, h, y1, x1, h, y1, col); this.tri(x0, h, y0, x1, h, y1, x1, h, y0, col); }
    geometry() {
        const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T3.Float32BufferAttribute(this.c, 3));
        if (this.s.length) g.setAttribute('sway', new T3.Float32BufferAttribute(this.s, 1)); return g;
    }
}
const bakeInto = (b, f) => { const s = sink, d = sp, q = m; sink = b; const n = STACK[sp + 1]; sp++; m = n; m.fill(0); m[0] = m[4] = m[8] = 1; try { f(b); } finally { sink = s; sp = d; m = q; } return b; };
// a shape centred on (x, y, z), w long (x), h tall (y), d wide (z)
function put(n, x, y, z, w, h, d, col) {
    const c = typeof col === 'string' ? rgbOf(col) : col; if (h < 0) d = -d;      // upside down is a half turn, not a mirror image
    sink.emit(n, m[0] * w, m[1] * w, m[2] * w, m[3] * h, m[4] * h, m[5] * h, m[6] * d, m[7] * d, m[8] * d, m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11], c);
}
// a shape stretched from one point to another (its own y axis runs along the way)
function limb(n, x1, y1, z1, x2, y2, z2, w, d, col) {
    const ux = x2 - x1, uy = y2 - y1, uz = z2 - z1, L = Math.hypot(ux, uy, uz) || 1e-3, yx = ux / L, yy = uy / L, yz = uz / L;
    let ax = 0, ay = 0, az = 1; if (Math.abs(yz) > 0.92) { ax = 1; az = 0; }
    const k = ax * yx + az * yz; let zx = ax - yx * k, zy = ay - yy * k, zz = az - yz * k; const q = Math.hypot(zx, zy, zz); zx /= q; zy /= q; zz /= q;
    const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, cz = (z1 + z2) / 2, c = typeof col === 'string' ? rgbOf(col) : col;
    const X = (a, b, g, i) => m[i] * a + m[3 + i] * b + m[6 + i] * g;
    sink.emit(n, X(xx, xy, xz, 0) * w, X(xx, xy, xz, 1) * w, X(xx, xy, xz, 2) * w, X(yx, yy, yz, 0) * L, X(yx, yy, yz, 1) * L, X(yx, yy, yz, 2) * L, X(zx, zy, zz, 0) * d, X(zx, zy, zz, 1) * d, X(zx, zy, zz, 2) * d,
        X(cx, cy, cz, 0) + m[9], X(cx, cy, cz, 1) + m[10], X(cx, cy, cz, 2) + m[11], c);
}
const matLit = new T3.MeshLambertMaterial({ color: 0xffffff });
const matBaked = new T3.MeshLambertMaterial({ vertexColors: true });
const matBright = new T3.MeshBasicMaterial({ vertexColors: true });
const matGlow = new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide, fog: false });
const matMark = new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: T3.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
const matShade = new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
const time3 = { value: 0 };
const matGrass = new T3.MeshLambertMaterial({ vertexColors: true, side: T3.DoubleSide });
matGrass.onBeforeCompile = s => { s.uniforms.uT = time3; s.vertexShader = 'attribute float sway;uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat w = sin(uT*1.7+position.x*.045+position.z*.03)+.5*sin(uT*2.9+position.z*.09); transformed.x += w*sway*.09; transformed.z += w*sway*.05;'); };
const Solid = new Layer(matLit, true, { box: 9000, trap: 900, cyl: 5000, taper: 2500, cone: 2500, spike: 2500, lump: 2500, ball: 3000, dome: 1200, roof: 60, drum: 900, star: 300, hoop: 160 });
const Glow = new Layer(matGlow, false, { box: 500, cyl: 160, lump: 500, ball: 260, ring: 120, band: 60, disc: 120, arc: 160, cone: 80, hoop: 40 }, 5);
const Mark = new Layer(matMark, false, { ring: 420, band: 60, disc: 60, box: 900 }, 3);
const Shade = new Layer(matShade, false, { disc: 420 }, 2);
const on = (layer, f) => { const s = sink; sink = layer; try { f(); } finally { sink = s; } };
sink = Solid;

/* ============================================================================
   2. SHAPE OF THE LAND
   ============================================================================ */
const WATER = -4.5, HILL_H = 26;
const wild = () => !isIslandMode && !isCity();
const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j); return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v); };
const outside = (x, y) => Math.max(FIELD.minX - x, x - FIELD.maxX, FIELD.minY - y, y - FIELD.maxY);
const hillEdge = (z, a) => 1 + 0.05 * Math.sin(a * 3 + z.seed) + 0.035 * Math.sin(a * 5 + z.seed * 1.7);
function baseHeight(x, y) {          // the land without its lookout hills
    if (isCity()) return 0;
    if (isIslandMode) { const d = Math.hypot(x, y) - ISLAND_RADIUS; return d < -46 ? 1.6 * noise(x * 0.02, y * 0.02) : Math.max(-30, -(d + 46) * 0.16); }
    let h = 0; const out = outside(x, y), sd = hasSea() ? seaDepth(x, y) : -1e9;
    if (out > 20) h = Math.min(1, (out - 20) / 420) * (noise(x * 0.0045 + 7, y * 0.0045 + 3) * 150 - 18) * clamp((-sd - 60) / 260, 0, 1);
    if (riverActive()) { const off = Math.abs(y - riverY(x)); if (off < 150 && h > 0) h *= smooth((off - 40) / 110); if (off < RIVER.halfW + 8) h = Math.min(h, -15 * smooth((RIVER.halfW + 8 - off) / 17)); }
    if (sd > -34) h = Math.min(h, Math.max(-32, -(sd + 34) * 0.17));
    return h;
}
function heightAt(x, y) {
    let h = baseHeight(x, y);
    for (const z of zones) if (z.kind === 'hill') { const dx = x - z.x, dy = y - z.y, d2 = dx * dx + dy * dy; if (d2 < z.r * z.r * 1.3) { const d = Math.sqrt(d2) / hillEdge(z, Math.atan2(dy, dx)); h = Math.max(h, HILL_H * smooth((z.r * 1.03 - d) / (z.r * 0.24))); } }
    return h;
}
function standAt(x, y) {             // what someone here stands on: ground, or a bridge deck
    if (riverActive()) { const b = nearBridge(x, 3); if (b !== null) { const o = Math.abs(y - riverY(b)), L = RIVER.halfW + 16; if (o < L) return deckAt(o / L); } }
    return heightAt(x, y);
}
const deckAt = k => 2.4 + 5 * (1 - k * k);
const wetAt = (x, y) => isCity() ? -1 : Math.max(hasSea() ? seaDepth(x, y) : -999, riverActive() ? (nearBridge(x, 3) === null ? RIVER.halfW - Math.abs(y - riverY(x)) : Math.min(-1, RIVER.halfW - Math.abs(y - riverY(x)))) : -999);

/* ============================================================================
   3. THE WORLD: baked once per battlefield
   ============================================================================ */
const LOOK = {
    wa:  { sun: '#ffe2b8', si: 2.7, sky: '#ffd9b8', ground: '#a5512c', hi: 1.55, haze: '#eebd94', water: '#2f8f9c', leaf: ['#7d8f3a', '#94a045', '#6c8236'], bark: '#9a7a5c', weather: 'dust' },
    nt:  { sun: '#fff0c4', si: 2.7, sky: '#fff0d0', ground: '#8f7434', hi: 1.55, haze: '#f0dba6', water: '#2c93a3', leaf: ['#5f8f35', '#7ba23f', '#4d7d33'], bark: '#7d6242', weather: 'dust' },
    sa:  { sun: '#fff0cc', si: 2.6, sky: '#eaf0ff', ground: '#8a7044', hi: 1.55, haze: '#ecdfbd', water: '#4f8f86', leaf: ['#6f8c44', '#87a052', '#5a7a3c'], bark: '#a8917a', weather: '' },
    act: { sun: '#fff6e0', si: 2.5, sky: '#e0ecff', ground: '#5f7238', hi: 1.6, haze: '#cfe0ec', water: '#3a7f9e', leaf: ['#7f9a6a', '#93ab7a', '#6a8759'], bark: '#e6e0d2', weather: 'leaf' },
    qld: { sun: '#fff3d0', si: 2.5, sky: '#d6f4ff', ground: '#3f7a35', hi: 1.6, haze: '#c5e8ec', water: '#1fa3b8', leaf: ['#2f8a3a', '#3f9f45', '#257434'], bark: '#6b5138', weather: 'rain' },
    nsw: { sun: '#fff2d6', si: 2.5, sky: '#e0f0ff', ground: '#a8905c', hi: 1.5, haze: '#cfe4f2', water: '#2388b0', leaf: ['#5c8c48', '#72a154', '#497a3e'], bark: '#c98a62', weather: '' },
    tas: { sun: '#f0f4ff', si: 2.2, sky: '#dbe9ff', ground: '#5b6a48', hi: 1.75, haze: '#c6d3de', water: '#34708c', leaf: ['#2f5f42', '#3c7350', '#275238'], bark: '#5e4a3a', weather: 'snow' },
    mel: { sun: '#ffbf94', si: 1.9, sky: '#a9a4e6', ground: '#54486a', hi: 1.75, haze: '#8a6d94', water: '#34708c', leaf: ['#5f8a56', '#74a066', '#4d7748'], bark: '#d9d2c2', weather: '' }
};
const regionKey = () => { if (isIslandMode) return 'qld'; const R = region(); for (const k in REGIONS) if (REGIONS[k] === R) return k; return 'wa'; };
const hemi = new T3.HemisphereLight(0xffffff, 0x777766, 1.6), sun = new T3.DirectionalLight(0xffffff, 2.5); scene.add(hemi, sun, sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 1.2;
const SUN_DIR = new T3.Vector3(-0.36, 1.0, 0.70).normalize();

/* ---------- trees: a few shapes per region, planted hundreds of times ---------- */
const TREES = {      // draws one tree about 60 units tall, foot at 0; returns the canopy as [radius, bottom, top] for "what is hidden behind it"
    boab(L, r) { limb('taper', 0, -3, 0, 0, 30, 0, 26, 25, '#a8876a'); limb('taper', 0, 28, 0, 1, 42, 0, 14, 13, '#9c7a5e'); for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(), d = 12 + r() * 8, y = 47 + r() * 11; limb('taper', 0, 36, 0, Math.cos(a) * d, y, Math.sin(a) * d, 5, 5, '#94735a'); put('lump', Math.cos(a) * d * 1.1, y + 4, Math.sin(a) * d * 1.1, 21, 13, 20, L.leaf[i % 3]); } return [24, 40, 66, 12]; },
    pandanus(L, r) { const lean = (r() - 0.5) * 8; for (let i = 0; i < 4; i++) { const a = i * 1.57; limb('cyl', Math.cos(a) * 6, -2, Math.sin(a) * 6, 0, 14, 0, 2, 2, '#8a6d4c'); } limb('taper', 0, 10, 0, lean, 38, 0, 7, 7, '#7a6044'); for (const [x, y, k] of [[lean, 40, 1], [lean - 9, 33, 0.7], [lean + 9, 35, 0.7]]) for (let i = 0; i < 9; i++) { const a = i * 0.7 + r(), u = 0.3 + r() * 0.9; limb('spike', x, y, 0, x + Math.cos(a) * 21 * k, y + Math.cos(u * 2) * 17 * k + 3, Math.sin(a) * 21 * k, 5, 3, L.leaf[i % 3]); } return [20, 28, 58, 5]; },
    redgum(L, r) { limb('taper', 0, -3, 0, 2, 26, 0, 15, 14, '#b7a48e'); for (let i = 0; i < 4; i++) { const a = i * 1.6 + r(), d = 13 + r() * 9, y = 42 + r() * 10; limb('taper', 2, 23, 0, Math.cos(a) * d, y, Math.sin(a) * d, 6, 6, '#c6b6a2'); put('ball', Math.cos(a) * d * 1.15, y + 8, Math.sin(a) * d * 1.15, 32, 20, 30, L.leaf[i % 3]); } put('ball', 0, 64, 0, 34, 20, 32, L.leaf[1]); return [31, 40, 74, 7]; },
    snowgum(L, r) { const b = (r() - 0.5) * 10; limb('taper', 0, -3, 0, b, 20, 3, 9, 9, '#e9e3d6'); for (let i = 0; i < 4; i++) { const a = i * 1.55 + r(), d = 9 + r() * 7, y = 32 + r() * 9; limb('taper', b, 18, 3, Math.cos(a) * d, y, Math.sin(a) * d, 4.4, 4.4, i % 2 ? '#d8c9b4' : '#f1ece0'); put('lump', Math.cos(a) * d * 1.1, y + 6, Math.sin(a) * d * 1.1, 24, 18, 23, L.leaf[i % 3]); } put('ball', 0, 49, 0, 26, 17, 25, L.leaf[1]); return [23, 30, 59, 5]; },
    rainforest(L, r) { for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); limb('spike', Math.cos(a) * 11, -3, Math.sin(a) * 11, 0, 15, 0, 6, 5, '#5e4631'); } limb('taper', 0, -3, 0, 0, 48, 0, 10, 10, L.bark); for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(), d = 13 + r() * 6; put('ball', Math.cos(a) * d, 50 + r() * 9, Math.sin(a) * d, 29, 19, 28, L.leaf[i % 3]); } put('ball', 0, 66, 0, 34, 21, 33, L.leaf[1]); return [29, 41, 77, 5]; },
    angophora(L, r) { const b = 5 - r() * 10; limb('taper', 0, -3, 0, b, 17, 2, 11, 11, '#c98a62'); limb('cyl', b, 16, 2, -b, 31, -2, 7, 7, '#d99a70'); for (let i = 0; i < 4; i++) { const a = i * 1.5 + r(), d = 14 + r() * 7, y = 42 + r() * 7; limb('taper', -b, 29, -2, Math.cos(a) * d, y, Math.sin(a) * d, 4.6, 4.6, '#cf8f66'); put('ball', Math.cos(a) * d, y + 7, Math.sin(a) * d, 28, 17, 27, L.leaf[i % 3]); } put('ball', 0, 57, 0, 29, 18, 28, L.leaf[1]); return [27, 38, 67, 6]; },
    pine(L, r) { limb('taper', 0, -3, 0, 0, 20, 0, 8, 8, L.bark); for (let i = 0; i < 5; i++) put('cone', 0, 21 + i * 11.5, 0, 38 - i * 6.6, 21, 38 - i * 6.6, L.leaf[i % 3]); return [16, 11, 78, 5]; },
    palm(L, r) { let x = 0; for (let i = 0; i < 5; i++) { limb('taper', x, i * 10 - 2, 0, x + 1 + i, i * 10 + 9, 0, 7 - i * 0.6, 7 - i * 0.6, i % 2 ? '#a08050' : '#8f7046'); x += 1 + i; } for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + r() * 0.3, c = Math.cos(a), s = Math.sin(a); limb('spike', x + c * 10, 53, s * 10, x, 49, 0, 7, 2, L.leaf[i % 3]); limb('box', x, 50, 0, x + c * 13, 54, s * 13, 1.6, 6.5, L.leaf[i % 3]); limb('spike', x + c * 12, 54.5, s * 12, x + c * 28, 43 - r() * 5, s * 28, 1.8, 7, L.leaf[(i + 1) % 3]); } for (let i = 0; i < 3; i++) put('lump', x + Math.cos(i * 2) * 3, 47, Math.sin(i * 2) * 3, 4.6, 5, 4.6, '#6b4a2a'); return [24, 42, 58, 4]; }
};
TREES.city = TREES.snowgum;
class Forest {        // one kind of tree: 3 shapes, any number of places; only the ones in view are sent to the graphics card
    constructor(style, L, spots) {
        this.v = [];
        for (let k = 0; k < 3; k++) {
            const r = rand(k * 71 + style.length * 13 + 5); let canopy; const b = new Bake(k + 3, 0.09); b.shade = y => 0.72 + 0.42 * clamp(y / 62, 0, 1);
            bakeInto(b, () => { canopy = TREES[style](L, r); }); const mine = spots.filter((_, i) => i % 3 === k); if (!mine.length) continue;
            const im = new T3.InstancedMesh(b.geometry(), matBaked, mine.length); im.frustumCulled = false; im.castShadow = im.receiveShadow = true; im.instanceMatrix.setUsage(T3.DynamicDrawUsage);
            for (const t of mine) { const y = heightAt(t.x, t.y), c = Math.cos(t.a) * t.s, s = Math.sin(t.a) * t.s; t.h = y; t.top = y + canopy[2] * t.s; t.M = [c, 0, s, 0, 0, t.s * t.tall, 0, 0, -s, 0, c, 0, t.x, y, t.y, 1]; if (t.occ) { occ(t.x, t.y, canopy[0] * t.s * 0.86, y + canopy[1] * t.s * t.tall, y + canopy[2] * t.s * t.tall, t); occ(t.x, t.y, canopy[3] * t.s, y, y + canopy[1] * t.s * t.tall, t); } }
            world.add(im); this.v.push({ im, mine });
        }
    }
    cull() { for (const q of this.v) { const M = q.im.instanceMatrix.array; let n = 0; for (const t of q.mine) { if (t.gone || !seen(t.x, t.h + 30, t.y, 75)) continue; M.set(t.M, n * 16); n++; } q.im.count = n; q.im.visible = n > 0; const a = q.im.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = n > 0; } }
}
let world = new T3.Group(), forests = [], occluders = [], fieldTrees = [], waterMesh = null, foam = [], look = LOOK.wa, rkey = 'wa', signs = [];
scene.add(world);
const occ = (x, y, r, h0, h1, tree) => occluders.push({ x, y, r, h0, h1, tree });
const mesh = (b, mat = matBaked, cast = true) => { const o = new T3.Mesh(b.geometry(), mat); o.castShadow = cast; o.receiveShadow = mat !== matBright && mat !== matGlow; world.add(o); return o; };

/* ---------- the ground ---------- */
function gridLines(a, b, lo, hi, step) {     // fine over the battlefield, coarser out in the scenery
    const v = []; for (let x = a; x <= b + 0.1; x += step) v.push(x); let s = step; const out = [];
    for (let x = a - s; x > lo; s = Math.min(90, s * 1.28), x -= s) out.unshift(x); s = step; for (let x = v[v.length - 1] + s; x < hi; s = Math.min(90, s * 1.28), x += s) v.push(x); return out.concat(v);
}
function buildGround(L, seed) {
    const R = region(), city = isCity(), isl = isIslandMode, X = gridLines(FIELD.minX, FIELD.maxX, -1900, 1900, 19), Y0 = gridLines(FIELD.minY, FIELD.maxY, -1800, 1750, 19), nx = X.length, ny = Y0.length;
    const PX = new Float32Array(nx * ny), PY = new Float32Array(nx * ny), PH = new Float32Array(nx * ny), r = rand(seed);
    for (let i = 0; i < nx; i++) {
        const ys = Y0.slice();
        if (riverActive()) for (const o of [-(RIVER.halfW + 8), -(RIVER.halfW - 9), RIVER.halfW - 9, RIVER.halfW + 8]) { const t = riverY(X[i]) + o; let b = 0; for (let j = 1; j < ny; j++) if (Math.abs(Y0[j] - t) < Math.abs(Y0[b] - t)) b = j; ys[b] = t; }
        for (let j = 0; j < ny; j++) { const k = i * ny + j, inF = outside(X[i], ys[j]) < -10; PX[k] = X[i] + (inF ? (r() - 0.5) * 7 : 0); PY[k] = ys[j] + (inF && ys[j] === Y0[j] ? (r() - 0.5) * 7 : 0); PH[k] = baseHeight(PX[k], PY[k]) + (inF && !city && wetAt(PX[k], PY[k]) < -30 ? (r() - 0.5) * 1.3 : 0); }
    }
    const b = new Bake(seed, 0.045), field = isl ? '#ecd9a0' : city ? '#6f8a50' : R.field, T = isl ? ['#d9c07e', '#e6cf92'] : city ? ['#7c9a58', '#617d47'] : R.tuft, floor = isl ? '#d9c07e' : city ? '#5b7748' : R.floor, edge = isl ? '#c8ae6c' : city ? '#5b7748' : R.edge;
    const lushFloor = mixCol(floor, L.leaf[1], 0.42), sand = rgbOf(rkey === 'wa' ? '#e0a878' : '#ead7a4'), bed = mixCol(edge, '#1f2a24', 0.45), deep = mixCol(L.water, '#0f3a4c', 0.4), dirt = isl || city ? null : mixCol(field, edge, 0.62);
    const mix3 = (a, c, k) => [lerp(a[0], c[0], k), lerp(a[1], c[1], k), lerp(a[2], c[2], k)], muds = zones.filter(z => z.kind === 'mud'), bushes = zones.filter(z => z.kind === 'bush');
    const F0 = rgbOf(field), F1 = mixCol(field, T[0], 0.42), F2 = mixCol(field, T[1], 0.5), rockC = R.stone ? mixCol(R.stone, field, 0.3) : lushFloor;
    const paint = (x, y, h) => {
        const n = noise(x * 0.012, y * 0.012), n2 = noise(x * 0.05 + 40, y * 0.05); let c = n < 0.5 ? mix3(F1, F0, n * 2) : mix3(F0, F2, n * 2 - 1); c = mix3(c, F0, 0.25 + n2 * 0.4);
        const out = outside(x, y); if (out > -14 && !city && !isl) c = mix3(c, h > 46 ? mix3(lushFloor, rockC, clamp((h - 46) / 40, 0, 0.8)) : lushFloor, smooth((out + 14) / 46));
        if (dirt && y < 372 && y > -420) { const w = Math.abs(x - 9 * Math.sin(y * 0.02)) - 15 - 5 * n2; if (w < 8) c = mix3(c, dirt, 0.8 * smooth((8 - w) / 12)); }
        for (const bs of [[playerBase, 74], [enemyBase, 74]]) if (bs[0] && dirt) { const d = Math.hypot(x - bs[0].pos.x, y - bs[0].pos.y); if (d < bs[1]) c = mix3(c, dirt, 0.75 * smooth((bs[1] - d) / 26)); }
        for (const z of bushes) { const d = Math.hypot(x - z.x, y - z.y); if (d < z.r) c = mix3(c, mixCol(T[1], '#24481c', 0.5), 0.8 * smooth((z.r - d) / 18)); }
        for (const z of muds) { const d = Math.hypot(x - z.x, y - z.y) / hillEdge(z, Math.atan2(y - z.y, x - z.x)); if (d < z.r + 10) c = mix3(c, rgbOf(d < z.r * 0.7 ? '#3c2714' : '#54391f'), smooth((z.r + 10 - d) / 14)); }
        if (hasSea()) { const sd = seaDepth(x, y); if (sd > -74) c = mix3(c, sand, smooth((sd + 74) / 34)); if (sd > 6) c = mix3(c, deep, smooth((sd - 6) / 130)); }
        if (riverActive()) { const o = Math.abs(y - riverY(x)); if (o < RIVER.halfW + 16) { const k = smooth((RIVER.halfW + 16 - o) / 13); if (!hasSea() || seaDepth(x, y) < -30) c = mix3(c, o < RIVER.halfW + 2 ? bed : rgbOf(edge), k); } }
        return c;
    };
    for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) {
        const a = i * ny + j, c = a + ny, q = [a, a + 1, c + 1, c], f = (i + j) % 2 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
        for (const t of f) { const [u, v, w] = t.map(k => q[k]); b.tri(PX[u], PH[u], PY[u], PX[v], PH[v], PY[v], PX[w], PH[w], PY[w], paint((PX[u] + PX[v] + PX[w]) / 3, (PY[u] + PY[v] + PY[w]) / 3, (PH[u] + PH[v] + PH[w]) / 3)); }
    }
    mesh(b, matBaked, false);
}
/* ---------- rivers and sea ---------- */
function buildWater(L) {
    waterMesh = null; foam = []; const sea = hasSea(); if (!sea && !riverActive()) return;
    const x0 = -1900, x1 = 1900, y0 = sea ? -1800 : -190, y1 = sea ? 1750 : 150, S = sea ? 58 : 38, nx = Math.ceil((x1 - x0) / S), ny = Math.ceil((y1 - y0) / (sea ? S : 26));
    const g = new T3.PlaneGeometry(x1 - x0, y1 - y0, nx, ny); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, WATER, (y0 + y1) / 2);
    const mt = new T3.MeshPhongMaterial({ color: L.water, transparent: true, opacity: 0.8, flatShading: true, shininess: 45, specular: 0x4f7078, depthWrite: false }), o = new T3.Mesh(g, mt); o.receiveShadow = true; o.renderOrder = 1; world.add(o);
    waterMesh = { o, p: g.attributes.position, base: g.attributes.position.array.slice(), sea };
    if (sea) {                       // lines of foam that wash in and out
        const sides = isIslandMode ? [0] : seaSides();
        for (const side of sides) for (const [off, w] of [[4, 5], [22, 3]]) {
            const b = new Bake(9, 0.02), at = (t, d) => side ? [shoreX(side, t) + side * d, t] : [Math.cos(t) * (ISLAND_RADIUS + d), Math.sin(t) * (ISLAND_RADIUS + d)], t0 = side ? -1700 : 0, t1 = side ? 1700 : TAU, st = side ? 22 : 0.075;
            for (let t = t0; t < t1; t += st) { const e = Math.min(t1, t + st), k = q => w * (0.5 + 0.6 * noise(q * (side ? 0.03 : 9), off)), p = at(t, off - k(t)), q = at(t, off + k(t)), u = at(e, off - k(e)), v = at(e, off + k(e)); b.tri(p[0], 0, p[1], q[0], 0, q[1], u[0], 0, u[1], [1, 1, 1]); b.tri(q[0], 0, q[1], v[0], 0, v[1], u[0], 0, u[1], [1, 1, 1]); }
            const f = new T3.Mesh(b.geometry(), new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, side: T3.DoubleSide, depthWrite: false })); f.renderOrder = 2; f.position.y = WATER + 1.1; world.add(f); foam.push({ f, side, off });
        }
    }
}
function waves(t) {
    if (!waterMesh) return; const { p, base, sea } = waterMesh, a = p.array, k = sea ? 1.5 : 0.7;
    for (let i = 0; i < a.length; i += 3) { const x = base[i], z = base[i + 2]; a[i + 1] = WATER + k * (Math.sin(x * 0.035 + t * 1.3 + z * 0.02) + 0.7 * Math.sin(z * 0.06 - t * 1.7 + x * 0.013)) - (sea ? 0 : 0.6); }
    p.needsUpdate = true;
    for (const q of foam) { const s = Math.sin(t * 0.8 + q.off); q.f.position.x = q.side * s * 5; if (!q.side) q.f.scale.setScalar(1 + s * 0.012); q.f.material.opacity = 0.42 + 0.28 * s; }
}
/* ---------- lookouts, mud, long grass, bridges, rocks ---------- */
function buildHill(b, z, R) {
    const n = 22, r = rand(z.seed), stone = R.stone || '#8f8a80', field = isCity() ? '#7f9c5a' : R.field, top = mixCol(field, '#fff2c4', 0.24), top2 = mixCol(field, (R.tuft || ['#9ab060'])[0], 0.35);
    const rings = [[1.04, -4, 0], [0.98, 9, 3], [0.90, 17, 3], [0.80, HILL_H, 1.2]].map(([k, h, j]) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, e = hillEdge(z, a) * z.r * k; return [z.x + Math.cos(a) * e + (r() - 0.5) * j * 2, h + (r() - 0.5) * j, z.y + Math.sin(a) * e + (r() - 0.5) * j * 2]; }));
    const C = [mixCol(stone, '#20150c', 0.42), mixCol(stone, '#20150c', 0.16), mixCol(stone, '#fff4e0', 0.18)];
    for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, p = rings[k][i], q = rings[k][j], u = rings[k + 1][i], v = rings[k + 1][j], c = C[Math.min(2, k + (r() < 0.25 ? 1 : 0))]; b.tri(...p, ...u, ...q, c); b.tri(...q, ...u, ...v, c); }
    const mid = Array.from({ length: n }, (_, i) => { const p = rings[3][i]; return [lerp(z.x, p[0], 0.55), HILL_H + r() * 0.5, lerp(z.y, p[2], 0.55)]; });
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, p = rings[3][i], q = rings[3][j]; b.tri(...p, ...mid[i], ...q, r() < 0.5 ? top : top2); b.tri(...q, ...mid[i], ...mid[j], r() < 0.5 ? top : top2); b.tri(...mid[i], z.x, HILL_H + 0.4, z.y, ...mid[j], top); }
    for (let i = 0; i < 12; i++) { const a = r() * TAU, d = z.r * (0.98 + r() * 0.12), s = 6 + r() * 9; put('lump', z.x + Math.cos(a) * d, s * 0.2, z.y + Math.sin(a) * d, s * 1.4, s, s * 1.2, C[1 + i % 2]); }
    occ(z.x, z.y, z.r * 0.84, 0, HILL_H - 1);
}
function buildMud(b, z) {
    const r = rand(z.seed); for (let i = 0; i < 9; i++) { const a = r() * TAU, d = Math.sqrt(r()) * z.r * 0.72, s = 9 + r() * 15; put('drum', z.x + Math.cos(a) * d, 0.5, z.y + Math.sin(a) * d, s * 2, 0.7, s * 1.3, i % 3 ? '#2c1b0d' : '#5b6f74'); }
    for (let i = 0; i < 14; i++) { const a = r() * TAU, d = z.r * (0.8 + r() * 0.22); put('lump', z.x + Math.cos(a) * d, 0.5, z.y + Math.sin(a) * d, 9 + r() * 8, 4, 8 + r() * 6, '#5e4126'); }
}
function buildGrass(R) {
    const T = R.tuft || ['#9aa65a', '#7c8a40'], b = new Bake(4, 0.1); b.shade = y => 0.5 + 0.62 * clamp(y / 32, 0, 1); let any = false; b.sway = 1;
    for (const z of zones) if (z.plants) z.plants.forEach((q, n) => {
        any = true; const r = rand(n * 31 + 7), h0 = 0;
        for (let i = 0; i < 9; i++) { const a = r() * TAU, d = r() * 7, x = q.x + Math.cos(a) * d, y = q.y + Math.sin(a) * d, h = (27 + r() * 15) * q.s, w = 1.5 + r() * 1.2, lx = (r() - 0.5) * 11, ly = (r() - 0.5) * 11, u = Math.cos(a * 3) * w, v = Math.sin(a * 3) * w, c = mixCol(T[i % 2], '#2f5a22', 0.1 + 0.4 * r()); b.tri(x - u, h0, y - v, x + u, h0, y + v, x + lx, h, y + ly, c); if (i % 4 === 0) b.tri(x + lx - u, h - 7, y + ly - v, x + lx + u, h - 7, y + ly + v, x + lx * 1.12, h + 5, y + ly * 1.12, rgbOf('#e6d08a')); }
    });
    if (any) { const o = mesh(b, matGrass, true); o.receiveShadow = true; }
}
function buildBridges(b) {
    for (const x of BRIDGES) {
        const y0 = riverY(x), L = RIVER.halfW + 16; 
        for (let i = -8; i < 8; i++) { const k = (i + 0.5) / 8, k2 = i / 8, k3 = (i + 1) / 8; limb('box', x, deckAt(k2) - 1.6, y0 + k2 * L, x, deckAt(k3) - 1.6, y0 + (k3 - 0.012) * L, 2.6, BRIDGE_HALF * 2, '#8a6136'); limb('box', x - BRIDGE_HALF, deckAt(k) - 0.1, y0 + k * L, x + BRIDGE_HALF, deckAt(k) - 0.1, y0 + k * L, 0.9, L / 9, i % 2 ? '#a87a48' : '#94693b'); }
        for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const k = (i - 2) / 2, px = x + s * (BRIDGE_HALF + 1), py = y0 + k * L; put('cyl', px, deckAt(k) + 4, py, 3, 26, 3, '#4a3018'); put('spike', px, deckAt(k) + 18.5, py, 3.6, 4, 3.6, '#d8b06a'); if (i < 4) { const k2 = (i - 1) / 2; for (const h of [13, 7]) limb('cyl', px, deckAt(k) + h, py, px, deckAt(k2) + h - 0.5, y0 + k2 * L, 1.3, 1.3, '#d2b27a'); } }
    }
}
const ROCKS = {      // what stands in the way in each state: (size 1 = small rock, 2.5 = the big landform); returns its height
    dome(r, big) { const D = big ? [[0, 0, 27, 74], [22, 12, 19, 52], [-21, 15, 18, 46], [3, -24, 17, 41]] : [[0, 0, 15, 42], [11, 6, 9, 24]]; for (const [x, z, w, h] of D) { const n = Math.round(h / 7.5); for (let i = 0; i < n; i++) { const k = i / n, k2 = (i + 1) / n, q = 1.9 * w * Math.pow(1 - Math.pow(k2 * 0.94, 2.3), 0.5); put('drum', x, h * (k + k2) / 2 - 1, z, q + 3, h / n + 0.4, q + 3, i % 2 ? '#4f2a1a' : '#d2662f'); } put('ball', x, h - 2, z, w * 0.8, 9, w * 0.8, '#c65d2b'); } return D[0][3]; },
    termite(r, big) { const n = big ? 7 : 3; let top = 0; for (let i = 0; i < n; i++) { const a = i * 2.4, d = i ? (big ? 12 + r() * 20 : 8) : 0, h = (big ? 78 : 46) * (i ? 0.42 + r() * 0.36 : 1), w = big ? 19 : 13; top = Math.max(top, h); push(); tr(Math.cos(a) * d, 0, Math.sin(a) * d); ry(r() * 3); put('cone', 0, h / 2 - 2, 0, w * 1.5, h, w, i % 2 ? '#a5673a' : '#8f5530'); put('cone', w * 0.35, h * 0.32, 2, w, h * 0.68, w * 0.8, '#9a5e35'); put('cone', -w * 0.34, h * 0.26, -2, w, h * 0.55, w * 0.8, '#b57444'); pop(); } return top; },
    ranges(r, big) { const n = big ? 6 : 3, k = big ? 1 : 0.52; for (let i = 0; i < n; i++) { push(); tr((i - (n - 1) / 2) * 15 * k, 0, (r() - 0.5) * 24 * k); ry(0.35 + r() * 0.3); rz(0.26); const h = (52 + r() * 24) * k; for (let j = 0; j < 4; j++) put('box', 0, h * (j + 0.5) / 4 - 4, 0, (21 - j * 2.5) * k, h / 4 + 0.5, (52 - j * 9) * k, ['#8c5a44', '#a96e50', '#9a6048', '#bb7f5d'][j]); pop(); } return big ? 68 : 36; },
    granite(r, big) { const D = big ? [[0, 17, 0, 46, 36, 42], [26, 12, 10, 32, 26, 28], [-24, 13, 13, 34, 28, 30], [6, 43, 2, 32, 25, 30], [3, 62, 0, 20, 16, 20], [-6, 11, -27, 30, 24, 26]] : [[0, 9, 0, 27, 22, 25], [10, 6, 10, 17, 14, 16], [1, 25, 1, 17, 14, 16]]; for (const [x, y, z, w, h, d] of D) put('ball', x, y, z, w, h, d, ['#a4a29b', '#8d8b85', '#b5b2a9'][Math.floor(r() * 3)]); return big ? 68 : 30; },
    sandstone(r, big) { const n = big ? 6 : 3, k = big ? 1 : 0.46; let y = -3; for (let i = 0; i < n; i++) { const h = (9 + r() * 6) * (big ? 1 : 0.95), w = (72 - i * 7 + (i % 2 ? 9 : 0)) * k; push(); ry(i * 0.37 + r()); put('trap', (r() - 0.5) * 7 * k, y + h / 2, (r() - 0.5) * 7 * k, w, h, w * 0.84, ['#c79a5e', '#dcb478', '#b3854c'][i % 3]); pop(); y += h - 0.5; } return y; },
    dolerite(r, big) { const n = big ? 26 : 8, w = big ? 12 : 9, S = big ? 34 : 12; let top = 0; for (let i = 0; i < n; i++) { const a = i * 2.4, d = Math.sqrt(i / n) * S, h = (big ? 80 : 40) * (1 - 0.55 * d / S) * (0.8 + r() * 0.35); top = Math.max(top, h); put('cyl', Math.cos(a) * d, h / 2 - 2, Math.sin(a) * d, w * 1.15, h, w * 1.15, ['#77736d', '#635f5a', '#8a857d'][i % 3]); } return top; },
    rainforest(r, big) { for (let i = 0; i < (big ? 7 : 3); i++) { const a = i * 2.4, d = i ? (big ? 26 : 10) : 0, s = big ? 28 - i : 18; put('lump', Math.cos(a) * d, s * 0.3, Math.sin(a) * d, s * 1.2, s, s, i % 2 ? '#4f6b3c' : '#6f7a68'); } return big ? 24 : 15; }
};
const rockKind = () => isIslandMode ? 'rainforest' : ROCKS[region().feature] ? region().feature : 'granite';
function plantTree(x, y, s, r, o) { return Object.assign({ x, y, s, a: r() * TAU, tall: 0.9 + r() * 0.25 }, o); }
function buildScenery(L, R, seed) {
    const b = new Bake(seed + 1, 0.08), r = rand(seed + 77), style = isCity() ? 'city' : isIslandMode ? 'palm' : R.tree, trees = [], kind = rockKind();
    b.shade = null;
    bakeInto(b, () => {
        for (const z of zones) { if (z.kind === 'hill') buildHill(b, z, R); else if (z.kind === 'mud') buildMud(b, z); }
        if (riverActive()) buildBridges(b);
        for (const o of obstacles) {
            const big = o.type === 'mesa', q = rand(Math.abs(o.pos.x * 13 + o.pos.y * 7 | 0) + 1); push(); tr(o.pos.x, heightAt(o.pos.x, o.pos.y), o.pos.y); ry(q() * TAU); const h = ROCKS[kind](q, big); pop();
            occ(o.pos.x, o.pos.y, o.radius * 0.78, 0, h * 0.8);
            o.trees.forEach((t, i) => { if (big ? i % 2 : i !== 1) return; const a = Math.atan2(t.y, t.x), d = o.radius * (big ? 0.92 : 0.8); trees.push(plantTree(o.pos.x + Math.cos(a) * d, o.pos.y + Math.sin(a) * d, 0.62 + t.s * 0.017, r, { occ: 1 })); });
        }
        if (wild()) {
            const stone = R.stone; let n = 0;
            // groves on the battlefield itself: something to lose sight of an enemy behind
            for (let i = 0; i < 260 && n < 30; i++) {
                const x = lerp(FIELD.minX + 40, FIELD.maxX - 40, r()), y = lerp(FIELD.minY + 40, FIELD.maxY - 60, r());
                if (Math.abs(x) < 52 || wetAt(x, y) > -62 || zones.some(z => Math.hypot(z.x - x, z.y - y) < z.r + 12) || obstacles.some(o => Math.hypot(o.pos.x - x, o.pos.y - y) < o.radius + 22)) continue;
                if ([playerBase, enemyBase].some(q => q && Math.hypot(q.pos.x - x, q.pos.y - y) < 125) || BRIDGES.some(q => riverActive() && Math.hypot(q - x, riverY(q) - y) < 110) || trees.some(t => Math.hypot(t.x - x, t.y - y) < 34)) continue;
                n++; const t = plantTree(x, y, 0.86 + r() * 0.42, r, { occ: 1, field: 1 }); trees.push(t); if (r() < 0.55) { const a = r() * TAU, u = x + Math.cos(a) * 34, v = y + Math.sin(a) * 34; if (wetAt(u, v) < -50 && Math.abs(u) > 40) trees.push(plantTree(u, v, 0.7 + r() * 0.35, r, { occ: 1, field: 1 })); }
            }
            for (const t of jungleTrees) { if (outside(t.x, t.y) > 640 || (hasSea() && seaDepth(t.x, t.y) > -70) || wetAt(t.x, t.y) > -12) continue; trees.push(plantTree(t.x, t.y, t.s / 24, r, { occ: outside(t.x, t.y) < 90 ? 1 : 0 })); }
            for (let i = 0; i < 420; i++) {                     // stones, tufts and flowers underfoot
                const x = lerp(FIELD.minX, FIELD.maxX, r()), y = lerp(FIELD.minY, FIELD.maxY, r()); if (wetAt(x, y) > -26 || zones.some(z => z.kind !== 'hill' && Math.hypot(z.x - x, z.y - y) < z.r)) continue; const h = heightAt(x, y), q = r();
                if (h > 0.9 && h < HILL_H - 2) continue;
                if (q < 0.24) { const s = 3 + r() * r() * 12; put('lump', x, h + s * 0.18, y, s * 1.4, s * 0.9, s, r() < 0.5 ? mixCol(stone, '#ffffff', 0.12) : stone); }
                else if (q < 0.84) for (let k = 0; k < 5; k++) { const a = k * 1.26 + r(), l = 7 + r() * 7; limb('spike', x + Math.cos(a) * 1.5, h - 1, y + Math.sin(a) * 1.5, x + Math.cos(a) * l * 0.55, h + l, y + Math.sin(a) * l * 0.55, 2.4, 1.2, R.tuft[k % 2]); }
                else { const c = ['#f4c531', '#e8563f', '#f3f0e6', '#a678d8'][Math.floor(r() * 4)]; for (let k = 0; k < 5; k++) { const u = x + (r() - 0.5) * 15, v = y + (r() - 0.5) * 15, l = 4 + r() * 4; limb('box', u, h, v, u, h + l, v, 0.7, 0.7, '#4d7a35'); put('lump', u, h + l, v, 3.2, 2.2, 3.2, c); } }
            }
            if (R.vines) for (let k = 0; k < 7; k++) for (let i = 0; i < 12; i++) { const x = -1010 + k * 26, y = -40 + i * 30; put('box', x, heightAt(x, y) + 6, y, 1.6, 13, 1.6, '#6b4a2a'); put('lump', x, heightAt(x, y) + 11, y, 11, 10, 24, L.leaf[i % 3]); }
        } else if (isIslandMode) {
            for (let i = 0; i < 26; i++) { const a = r() * TAU, d = 250 + r() * 105; trees.push(plantTree(Math.cos(a) * d, Math.sin(a) * d, 0.85 + r() * 0.5, r, { occ: 1, field: 1 })); }
            for (let i = 0; i < 90; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 350, x = Math.cos(a) * d, y = Math.sin(a) * d, s = 2 + r() * 6; if (i % 3) for (let k = 0; k < 4; k++) limb('spike', x, 0, y, x + Math.cos(k * 1.6 + a) * 6, 8 + s, y + Math.sin(k * 1.6 + a) * 6, 2.2, 1, '#8fa04a'); else put('lump', x, s * 0.3, y, s * 1.5, s, s, i % 2 ? '#f3ead2' : '#c9b99a'); }
            for (let i = 0; i < 10; i++) { const a = i * 0.63 + 0.2, d = 470 + r() * 320; put('lump', Math.cos(a) * d, -6, Math.sin(a) * d, 60 + r() * 60, 26 + r() * 30, 50 + r() * 50, i % 2 ? '#5f6b58' : '#6f6a5e'); }
        } else buildCity(b, L, trees);
        buildSkyline(b, r);
    });
    mesh(b);
    if (wild() && R.tree !== 'pine' && palms.length) forests.push(new Forest('palm', L, palms.filter(p => riverActive() ? Math.abs(p.y - riverY(p.x)) > 50 : true).map(p => plantTree(p.x, p.y, p.s * 1.05, r, { occ: 1, field: outside(p.x, p.y) < 0 ? 1 : 0 }))));
    forests.push(new Forest(style, L, trees)); fieldTrees = trees.filter(t => t.field);
    buildGrass(R);
}
/* ---------- Doncaster ---------- */
const CITY_TALL = 30;                // the shops are drawn taller than their old flat selves, so they can hide someone
const storeH = st => CITY_TALL + st.full.h * 0.42;
function signTexture(st) {
    const W = 512, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); let s = STORE_SIGNS[st.style]; if (!s && st.sign) s = { bg: st.sign.bg, stripe: st.stripe, rows: [[st.sign.text, st.sign.fg, 900, 16]] }; if (!s) return null;
    g.fillStyle = s.bg; g.fillRect(0, 0, W, H); if (s.border) { g.strokeStyle = s.border; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10); } if (s.stripe) s.stripe.forEach((q, i) => { g.fillStyle = q; g.fillRect(0, H - 12 * (s.stripe.length - i), W, 12); });
    const tot = s.rows.reduce((a, r) => a + r[3] + 4, 0), k = Math.min(6.4, (H - 18) / tot); let y = (H - tot * k) / 2; g.textAlign = 'center'; g.textBaseline = 'top';
    for (const [txt, col, wt, sz, band, fam] of s.rows) { let f = sz * k; const font = () => { g.font = `${wt} ${f}px ${fam || 'Inter, system-ui, sans-serif'}`; }; font(); while (g.measureText(txt).width > W - 40) { f *= 0.92; font(); } if (band) { const w = g.measureText(txt).width + 20; g.fillStyle = band; g.fillRect(W / 2 - w / 2, y - 4, w, f + 8); } g.fillStyle = col; g.fillText(txt, W / 2, y); y += (sz + 4) * k; }
    const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 4; return t;
}
function buildCar(c, k = 1) { put('box', 0, 4.2 * k, 0, 24 * k, 4.6 * k, 10.5 * k, c); put('trap', -1 * k, 8.4 * k, 0, 13 * k, -4.2 * k, 9 * k, '#1f2a38'); put('box', -1 * k, 10.4 * k, 0, 9.4 * k, 0.7, 6.4 * k, c); for (const x of [-7.4, 7.4]) for (const z of [-5, 5]) limb('cyl', x * k, 2.4 * k, z * k - 0.8, x * k, 2.4 * k, z * k + 0.8, 5 * k, 5 * k, '#15161a'); put('box', 12.1 * k, 4.6 * k, 0, 0.6, 1.4 * k, 8 * k, '#fff3c4'); put('box', -12.1 * k, 4.6 * k, 0, 0.6, 1.4 * k, 8 * k, '#d62222'); }
function buildCity(b, L, trees) {
    const X0 = FIELD.minX - 500, X1 = FIELD.maxX + 500, Y0 = FIELD.minY - 500, Y1 = FIELD.maxY + 500, W = ROAD_HALF, path = rgbOf('#a7a29c'), tar = rgbOf('#3d3d43'), white = rgbOf('#dedbd2');
    const bright = new Bake(5, 0.02), glow = new Bake(6, 0), strip = (x0, y0, x1, y1, h, col, step) => { if (x1 - x0 > y1 - y0) for (let x = x0; x < x1; x += step) b.quad(x, y0, Math.min(x1, x + step), y1, h, col); else for (let y = y0; y < y1; y += step) b.quad(x0, y, x1, Math.min(y1, y + step), h, col); };
    for (const st of CITY_STORES) { const l = st.lot; for (let x = l.x0; x < l.x1; x += 30) for (let y = l.y0; y < l.y1; y += 30) b.quad(x, y, Math.min(l.x1, x + 30), Math.min(l.y1, y + 30), 0.35, rgbOf('#55565c'));
        for (let y = l.y0 + 14; y + 28 < l.y1; y += 40) for (let x = l.x0 + 8; x + 13 < l.x1 + 1; x += 17) { if (x + 13 > st.x0 - 14 && x < st.x1 + 14 && y + 28 > st.y0 - 14 && y < st.y1 + 26) continue; b.quad(x - 0.5, y, x + 0.5, y + 28, 0.7, white); }
        b.quad(st.x0 - 9, st.y0 - 9, st.x1 + 9, st.y1 + 13, 0.8, path); }
    for (const c of CITY_ROADS_X) { strip(c - W - 10, Y0, c + W + 10, Y1, 0.9, path, 40); strip(c - W, Y0, c + W, Y1, 1.2, tar, 40); }
    for (const c of CITY_ROADS_Y) { strip(X0, c - W - 10, X1, c + W + 10, 0.9, path, 40); strip(X0, c - W, X1, c + W, 1.2, tar, 40); }
    const nearX = x => CITY_ROADS_X.some(c => Math.abs(x - c) < W + 8), nearY = y => CITY_ROADS_Y.some(c => Math.abs(y - c) < W + 8);
    for (const c of CITY_ROADS_X) for (let y = Y0; y < Y1; y += 28) if (!nearY(y + 7)) b.quad(c - 1, y, c + 1, y + 14, 1.6, white);
    for (const c of CITY_ROADS_Y) for (let x = X0; x < X1; x += 28) if (!nearX(x + 7)) b.quad(x, c - 1, x + 14, c + 1, 1.6, white);
    for (const c of CITY_ROADS_X) for (const d of CITY_ROADS_Y) for (const s of [-1, 1]) for (let k = -30; k <= 30; k += 10) { b.quad(c + k - 3, d + s * (W + 5) - 8, c + k + 3, d + s * (W + 5) + 8, 1.7, white); b.quad(c + s * (W + 5) - 8, d + k - 3, c + s * (W + 5) + 8, d + k + 3, 1.7, white); }
    for (const st of CITY_STORES) {
        const ruined = st.style === 'school' && finaleStage >= 2 && (!schoolBld || schoolBld.isDead), w = st.x1 - st.x0, d = st.y1 - st.y0, H = storeH(st), cx = st.cx, cy = st.cy, r = rand(cx * 3 + cy + 5000);
        for (const k of st.cars) { push(); tr(k.x + 5, 1, k.y + 11); ry(Math.PI / 2); sc(0.9); buildCar(k.c); pop(); }
        if (ruined) { for (let i = 0; i < 46; i++) { const x = st.x0 + r() * w, y = st.y0 + r() * d, s = 5 + r() * 12; push(); tr(x, s * 0.3, y); ry(r() * 3); rz(r() - 0.5); put(i % 3 ? 'box' : 'lump', 0, 0, 0, s * 1.4, s * 0.8, s, ['#b8aca0', '#8f857b', '#6f7f7a', '#c8bfae'][i % 4]); pop(); } for (const x of [st.x0, st.x1]) put('box', x, 11, cy + 8, 3, 24, 22, '#c8bfae'); continue; }
        const wall = st.wall || { bunnings: '#3f6b52', chemist: '#f2c91a', coles: '#ece8e4', woolworths: '#e6e7e2', school: '#d9b48c' }[st.style], band = st.band || { bunnings: '#0b5d33', chemist: '#1e3d96', coles: '#e01a22', woolworths: '#178841', school: '#1d4e89' }[st.style], glass = '#ffdf9e';
        put('box', cx, H / 2, cy, w, H, d, wall); put('box', cx, H + 1.2, cy, w + 3, 2.6, d + 3, band); put('box', cx, H + 1.8, cy, w - 4, 2.6, d - 4, st.roof); put('box', cx, H * 0.66, cy, w + 0.9, 3, d + 0.9, band);
        for (let i = 0; i < 4; i++) put('box', lerp(st.x0 + 12, st.x1 - 12, r()), H + 6, lerp(st.y0 + 10, st.y1 - 10, r()), 9, 6, 8, '#9aa0a6');
        if (st.style === 'school') { push(); tr(cx, H, cy); put('spike', 0, 12, 0, w * 0.52, 22, d * 0.6, '#7d4a3a'); pop(); put('cyl', st.x0 + 6, H + 20, st.y1 - 5, 1.2, 40, 1.2, '#e5e7eb'); put('box', st.x0 + 14, H + 35, st.y1 - 5, 15, 9, 0.8, '#1d4e89'); }
        sink = bright; for (const [s, z] of [[1, st.y1 + 0.7], [-1, st.y0 - 0.7]]) { const n = Math.floor(w / 13); for (let i = 0; i < n; i++) { const x = st.x0 + (i + 0.5) * w / n, door = s > 0 && Math.abs(x - cx) < 9; put('box', x, door ? 9.5 : 11.5, z, 9.5, door ? 17 : 11, 0.7, door ? '#bfe6ff' : r() < 0.82 ? glass : '#c98f55'); } } for (const x of [st.x0 - 0.7, st.x1 + 0.7]) for (let i = 0; i < 3; i++) if (r() < 0.7) put('box', x, 12, st.y0 + (i + 0.5) * d / 3, 0.7, 9, 9, glass); sink = b;
        const t = signTexture(st);
        if (t) { const sw = Math.min(w * 0.82, 84), sh = sw / 4, mt = new T3.MeshBasicMaterial({ map: t }); signs.push(t, mt); const put4 = (x, y, z, a) => { const o = new T3.Mesh(signGeo, mt); o.scale.set(sw, sh, 1); o.position.set(x, y, z); o.rotation.y = a; world.add(o); }; put4(cx, H + sh / 2 + 3, st.y1 - 1, 0); put4(cx, H + sh / 2 + 3, st.y1 - 3, Math.PI); put4(st.x1 + 1.2, H * 0.72, cy, Math.PI / 2); put4(st.x0 - 1.2, H * 0.72, cy, -Math.PI / 2); for (const q of [-1, 1]) put('box', cx + q * sw * 0.35, H + 5, st.y1 - 2, 1.6, 10, 1.4, '#5f6670'); put('box', cx, H + sh / 2 + 3, st.y1 - 2, sw + 2, sh + 2, 1.2, '#2b2f36'); }
        occluders.push({ x: cx, y: cy, r: Math.hypot(w, d) / 2, h0: 0, h1: H, box: [st.x0, st.y0, st.x1, st.y1] });
    }
    lamps = [];
    for (const c of CITY_ROADS_X) for (let y = -520; y <= 480; y += 150) if (!nearY(y)) lamps.push([c + W + 5, y, Math.PI]);
    for (const c of CITY_ROADS_Y) for (let x = -700; x <= 720; x += 150) if (!nearX(x)) lamps.push([x, c - W - 5, Math.PI / 2]);
    for (const [x, y, a] of lamps) { push(); tr(x, 0, y); ry(a); put('cyl', 0, 34, 0, 2.2, 68, 2.2, '#3f4650'); limb('cyl', 0, 67, 0, 15, 71, 0, 1.6, 1.6, '#3f4650'); put('box', 16, 70.4, 0, 9, 1.8, 4, '#2c323a'); sink = bright; put('box', 16, 69.2, 0, 7.4, 1, 3.2, '#ffe7b0'); sink = glow; put('disc', 16, 2.2, 0, 44, 1, 34, '#4a3114'); put('disc', 16, 2.4, 0, 24, 1, 19, '#4a3114'); put('cone', 16, 36, 0, 40, 66, 34, '#1a1108'); sink = b; pop(); }
    for (const [x, y, a] of [[-180, -45, 0], [-45, 360, Math.PI / 2]]) { push(); tr(x, 0, y); ry(a); put('cyl', 0, 17, 0, 1.8, 34, 1.8, '#6b7280'); put('box', 0, 34, 0, 40, 8, 1.4, '#14603a'); pop(); }
    for (const t of CITY_TREES) trees.push(plantTree(t.x, t.y, t.s / 17, rand(t.x * 9 + 7000), { occ: 1, field: 1 }));
    const r = rand(515); for (let i = 0; i < 150; i++) {      // the suburbs all round
        const x = lerp(X0, X1, r()), y = lerp(Y0, Y1, r()), o = outside(x, y); if (o < 40 || nearX(x - 20) || nearX(x + 20) || nearX(x) || nearY(y) || nearY(y + 20) || nearY(y - 20)) continue;
        if (i % 2) { const w = 40 + r() * 16, c = ['#c99a78', '#e4d6be', '#b8c4c0', '#d8b49a'][i % 4]; push(); tr(x, 0, y); if (r() < 0.5) ry(Math.PI / 2); put('box', 0, 10, 0, w, 20, 32, c); put('spike', 0, 29, 0, w * 1.45, 19, 48, ['#8a4b3a', '#5b5f6a', '#75503e'][i % 3]); sink = bright; for (const q of [-1, 1]) for (const z of [-16.3, 16.3]) put('box', q * w * 0.25, 10, z, 8, 7, 0.6, '#ffd98f'); sink = b; pop(); } else trees.push(plantTree(x, y, 0.9 + r() * 0.5, r, {}));
    }
    mesh(bright, matBright, false); const g = mesh(glow, matBakedGlow, false); g.renderOrder = 3;
}
let lamps = []; const signGeo = new T3.PlaneGeometry(1, 1), matBakedGlow = new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide, fog: false });
/* ---------- the capital on the horizon: seen when you tip the camera low ---------- */
function buildSkyline(b, r) {
    if (isIslandMode) return; const S = region().skyline, x0 = isCity() ? -900 : -640, y0 = isCity() ? -1500 : -1560; push(); tr(x0, 24, y0); ry(-0.32);
    const col = ['#8fa3b8', '#a9b8c6', '#7b8ea6', '#c0c7cc'], big = { hobart: 0.45, darwin: 0.45, canberra: 0.35 }[S] || 1;
    for (let i = 0; i < 38; i++) { const a = (i / 37 - 0.5), x = a * 1300, h = (60 + r() * 210 * Math.exp(-a * a * 9)) * big + 20, w = 26 + r() * 26, z = (r() - 0.5) * 170; put('box', x, h / 2 - 30, z, w, h + 60, w * 0.9, col[i % 4]); if (r() < 0.4) put('box', x, h + 9, z, w * 0.55, 18, w * 0.5, col[(i + 1) % 4]); }
    if (S === 'sydney') { for (let i = 0; i < 6; i++) { push(); tr(420 + i * 30, 0, 130); rz(0.4); put('spike', 0, 38 - Math.abs(i - 2) * 7, 0, 46, 96 - Math.abs(i - 2) * 15, 60, '#f7f5ee'); pop(); } for (let i = -9; i < 9; i++) { const f = k => 120 * (1 - k * k / 81); limb('box', -420 + i * 24, f(i), 120, -396 + i * 24, f(i + 1), 120, 8, 12, '#5b6672'); limb('box', -420 + i * 24, 14, 120, -420 + i * 24, f(i), 120, 3, 3, '#5b6672'); } put('box', -420, 14, 120, 440, 7, 20, '#5b6672'); put('cyl', 60, 160, 0, 9, 320, 9, '#c8b27a'); put('drum', 60, 300, 0, 36, 24, 36, '#d9b45a'); }
    else if (S === 'melbourne') { put('box', 80, 180, 0, 38, 380, 34, '#4f7fa8'); put('box', 80, 340, 0, 39, 46, 35, '#e3b341'); put('cone', -260, 120, 60, 46, 260, 46, '#cfd8e6'); put('drum', 330, 26, 90, 170, 60, 130, '#6f7f8f'); }
    else if (S === 'brisbane') { put('hoop', -300, 74, 120, 150, 150, 10, '#f2f4f6'); put('box', 0, 170, 0, 40, 360, 34, '#7fa3c4'); }
    else if (S === 'canberra') { put('trap', 0, 12, 60, 420, -46, 200, '#7f9a5e'); for (const s of [-1, 1]) limb('cyl', s * 34, 30, 60, 0, 190, 60, 6, 6, '#dfe5ea'); put('box', 0, 206, 60, 46, 26, 2, '#1d3f8f'); }
    else if (S === 'perth') { put('box', -30, 190, 0, 46, 390, 40, '#56728f'); put('taper', 60, 150, 0, 60, 330, 50, '#7a94ad'); put('cone', 380, 46, 110, 24, 110, 24, '#6fbf9a'); }
    else if (S === 'adelaide') { for (const s of [-1, 1]) put('cone', s * 34 + 240, 90, 60, 24, 180, 24, '#d9c7a3'); for (let i = 0; i < 4; i++) put('dome', -260 + i * 66, 20, 90, 76, 80, 80, '#f3f1ea'); }
    else if (S === 'hobart') { put('cone', -120, 130, -260, 1300, 460, 700, '#6f8193'); put('cone', -120, 318, -260, 370, 132, 200, '#f1f5f8'); }
    else if (S === 'darwin') { put('box', -120, 70, 40, 70, 150, 50, '#dfe7ea'); put('box', 180, 90, 20, 44, 200, 40, '#9fc3cf'); }
    pop();
}
/* ---------- sky ---------- */
let skyDome = null;
function buildSky(L) {
    if (skyDome) { scene.remove(skyDome); skyDome.geometry.dispose(); }
    const S = isIslandMode ? ['#1f84d0', '#8bd0f2', '#eef8f2'] : region().sky, g = new T3.SphereGeometry(4300, 24, 14).toNonIndexed(), p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const k = p.getY(i) / 4300, q = k < 0.02 ? rgbOf(L.haze) : k < 0.22 ? mixCol(L.haze, S[1], smooth((k - 0.02) / 0.2)) : mixCol(S[1], S[0], smooth((k - 0.22) / 0.5)); c.set(q, i * 3); }
    g.setAttribute('color', new T3.BufferAttribute(c, 3)); skyDome = new T3.Mesh(g, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.BackSide, fog: false, depthWrite: false })); skyDome.renderOrder = -5; scene.add(skyDome);
    clouds = []; const r = rand(88); if (rkey !== 'mel') for (let i = 0; i < 22; i++) { const a = r() * TAU, d = 1900 + r() * 1100; clouds.push({ a, d, y: 420 + r() * 420, s: 1 + r() * 1.5, k: 3 + Math.floor(r() * 3) }); }
}
let clouds = [];

/* ---------- build it all when the battlefield changes ---------- */
let built = null;
const signature = () => [currentLevel, isIslandMode, isCity(), currentTerrain, zones, obstacles, jungleTrees, palms, BRIDGES, CITY_STORES.length, isCity() && finaleStage >= 2 && (!schoolBld || schoolBld.isDead), MAPV.rY, MAPV.rP];
function refreshWorld(force) {
    const s = signature(); if (!force && built && s.every((v, i) => v === built[i])) return false;
    const fresh = !built || built[0] !== s[0] || built[1] !== s[1] || built[2] !== s[2] || built[4] !== s[4]; built = s;
    world.traverse(o => { if (o.isMesh && o.geometry !== signGeo) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); else if (![matBaked, matBright, matGlow, matGrass, matBakedGlow].includes(o.material) && !signs.includes(o.material)) o.material.dispose(); } }); signs.forEach(o => o.dispose()); signs = [];
    scene.remove(world); world = new T3.Group(); scene.add(world); forests = []; occluders = []; fieldTrees = [];
    rkey = regionKey(); look = LOOK[rkey]; const R = isIslandMode ? Object.assign({}, REGIONS.qld, { tuft: ['#8fa04a', '#a8b45c'] }) : region(), seed = currentLevel * 97 + (isIslandMode ? 5 : 0) + Math.abs(Math.round(MAPV.rY * 7 + MAPV.rP * 1000));
    hemi.color.set(look.sky); hemi.groundColor.set(look.ground); hemi.intensity = look.hi; sun.color.set(look.sun); sun.intensity = look.si;
    scene.fog = new T3.Fog(new T3.Color(look.haze), 1500, 4200); scene.background = new T3.Color(look.haze);
    buildGround(look, seed); buildWater(look); buildScenery(look, R, seed); buildSky(look);
    return fresh;
}

/* ============================================================================
   4. PEOPLE: built from about twenty blocks each, every frame, facing +x
   ============================================================================ */
let clock = 0, detail = 2;           // seconds; how much small detail this device gets
const STEEL = '#d5dbe2', WOOD = '#7a5230';
function weapon(kind, x, y, z, a, o) {        // held at (x, y, z), pointing along angle a in the up/forward plane
    const c = Math.cos(a), s = Math.sin(a), at = (k, u = 0) => [x + c * k - s * u, y + s * k + c * u, z], bar = (n, k0, k1, w, d, col, u = 0) => limb(n, ...at(k0, u), ...at(k1, u), w, d, col);
    switch (kind) {
        case 'bow': { const u = 7.6, pull = o.pull || 0; for (const q of [-1, 1]) { limb('box', x + 1.4, y, z, x, y + q * 4.6, z, 1, 1, '#6b4423'); limb('box', x, y + q * 4.6, z, x - 2.6, y + q * u, z, 0.8, 0.8, '#6b4423'); limb('box', x - 2.6, y + q * u, z, x - 2.6 - pull * 5.4, y, z, 0.28, 0.28, '#f1f5f9'); } if (pull > 0.2) { limb('box', x - 2.6 - pull * 5.4, y, z, x + 7 - pull * 5.4, y, z, 0.5, 0.5, '#c9a262'); put('spike', x + 7.6 - pull * 5.4, y, z, 1.4, 1.4, 1.4, STEEL); } return; }
        case 'spear': bar('cyl', -9, 14, 0.95, 0.95, WOOD); limb('spike', ...at(13), ...at(19), 2.6, 1.1, STEEL); bar('box', 12, 13.2, 1.7, 1.7, o.trim || '#b91c1c'); return;
        case 'nunchucks': bar('box', 0, 6, 1.1, 1.1, '#3b2a1a'); { const w = a + 1.3 + Math.sin(clock * 14) * 0.7, e = at(6); limb('box', ...e, e[0] + Math.cos(w) * 6.5, e[1] + Math.sin(w) * 6.5, z, 1.1, 1.1, '#3b2a1a'); } return;
        case 'karambit': bar('box', -1, 1.6, 1, 1, '#1f2937'); bar('box', 1.4, 4, 1.4, 0.5, STEEL, 0.5); limb('spike', ...at(3.6, 0.6), ...at(6, 3), 1.3, 0.5, STEEL); return;
        case 'butterfly_knife': bar('box', -1, 2, 1.1, 0.8, '#9aa3ad'); limb('spike', ...at(2), ...at(7), 1.4, 0.5, STEEL); return;
        case 'shuriken': push(); tr(x + 1, y, z); rx(Math.PI / 2 - 0.4); put('star', 0, 0, 0, 5, 3, 5, '#cbd5e1'); pop(); return;
        case 'pistol': case 'revolver': bar('box', -0.6, 4.2, 1.3, 1, '#23262b', 0.6); bar('box', -0.6, 0.6, 2.4, 0.9, '#4b3320', -0.6); break;
        case 'musket': bar('box', -5, 2, 1.7, 1.2, '#6b4423'); bar('box', 1, 12, 1, 0.9, '#3a3f46', 0.3); limb('spike', ...at(12, 0.3), ...at(15.5, 0.3), 0.7, 0.7, STEEL); break;
        case 'rifle': bar('box', -5, 3, 1.8, 1.2, '#6b4423'); bar('box', 2, 10.5, 1, 0.9, '#2d3238', 0.3); break;
        case 'smg': bar('box', -4, 6, 1.8, 1.3, '#2d3238'); bar('box', 1, 2.2, 5, 1, '#1b1e22', -2.6); break;
        case 'assault': bar('box', -5, 8.5, 1.9, 1.3, '#1f2226'); bar('box', 1, 2.4, 4.6, 1, '#111316', -2.4); bar('box', 0, 4, 0.9, 0.8, '#0c0d0f', 1.7); break;
        case 'lmg': bar('box', -5, 11, 2.1, 1.5, '#1f2226'); put('box', ...at(1.6, -2.6), 4, 4, 3, '#3f4a2c'); bar('box', 8, 12.5, 1, 1, '#0c0d0f'); break;
        default:                     // sword
            if (o.king) { bar('box', 2, 13, 2.5, 0.7, '#e8edf3'); limb('spike', ...at(13), ...at(18), 2.5, 0.7, '#e8edf3'); bar('box', 1.2, 2.2, 5.6, 1.4, '#eab308'); put('lump', ...at(-1.8), 1.9, 1.9, 1.9, '#eab308'); }
            else { bar('box', 1.4, 10, 1.7, 0.55, STEEL); limb('spike', ...at(10), ...at(13), 1.7, 0.55, STEEL); bar('box', 1, 1.8, 4.2, 1.2, o.trim || '#a16207'); }
            bar('box', -1.4, 1.2, 1.1, 1.1, '#3b2614'); return;
    }
    if (o.fire > 0.55) on(Glow, () => put('lump', ...at(kind === 'pistol' || kind === 'revolver' ? 6 : 14.5, 0.4), 5.4, 4.2, 4.2, '#ffc45a'));
}
function headgear(k, L, y) {        // y = centre of the head
    switch (k) {
        case 'band': put('box', 0, y + 1.7, 0, 7, 1.2, 6.8, '#5b3a1e'); limb('spike', -3, y + 2, 1.5, -4.6, y + 8, 2.4, 1.6, 0.5, '#e7dcc4'); break;
        case 'bronze': put('dome', 0, y + 0.6, 0, 7.8, 8.6, 7.6, '#c06a1c'); for (let i = 0; i < 4; i++) put('box', 2 - i * 2.2, y + 5.6 - i * i * 0.35, 0, 2.3, 3, 1.1, '#e7dcc4'); break;
        case 'legion': put('dome', 0, y + 0.6, 0, 7.8, 8, 7.6, '#a7afba'); put('box', -0.3, y + 5.7, 0, 1.6, 2.6, 8.6, '#dc2626'); for (const z of [-3.2, 3.2]) put('box', 1.4, y - 1.4, z, 2.6, 3.6, 0.8, '#a7afba'); break;
        case 'greathelm': put('drum', 0, y + 0.3, 0, 7.8, 8.6, 7.8, '#a7afba'); put('drum', 0, y + 4.8, 0, 7, 0.9, 7, '#d6dbe2'); put('box', 3.7, y + 0.9, 0, 0.8, 0.9, 5, '#101216'); put('box', 3.8, y - 1.2, 0, 0.7, 4.4, 0.8, '#d6dbe2'); break;
        case 'tricorn': put('dome', 0, y + 1.4, 0, 7, 6, 7, '#1c1a20'); for (const a of [0.52, 2.62, 4.71]) { push(); tr(0, y + 2.4, 0); ry(a); put('box', 4, 0.6, 0, 1, 2.8, 8.4, '#26232b'); put('box', 4.2, 2, 0, 0.7, 0.6, 8.4, '#d9b45a'); pop(); } break;
        case 'shako': put('drum', 0, y + 5.4, 0, 6.6, 7, 6.6, '#161a24'); put('box', 3.5, y + 2, 0, 3, 0.7, 5.6, '#0d0f15'); put('box', 3.3, y + 5.6, 0, 0.6, 2.4, 2.4, '#e0b13c'); put('cone', 0.8, y + 10.6, 0, 1.7, 4, 1.7, '#dc2626'); break;
        case 'kelly': put('drum', 0, y + 0.6, 0, 8.6, 9.4, 8.6, '#59616c'); put('drum', 0, y + 5.5, 0, 9.3, 1.2, 9.3, '#7a838f'); put('box', 4.1, y + 1, 0, 0.7, 1.1, 5.6, '#08090b'); put('box', 2.9, 19, 0, 1, 8, 7.6, '#6b7480'); break;
        case 'brodie': put('drum', 0, y + 2.4, 0, 12, 0.9, 12, '#66663a'); put('dome', 0, y + 2.4, 0, 7.6, 5, 7.6, '#66663a'); break;
        case 'slouch': put('drum', 0, y + 2.3, 0, 12, 0.8, 11, '#86734c'); put('drum', 0, y + 4.2, 0, 6.8, 3.6, 6.4, '#86734c'); put('box', 0, y + 3.9, -5, 10, 5, 0.8, '#7a6843'); put('drum', 0, y + 3, 0, 7.1, 0.9, 6.7, '#4c3f28'); break;
        case 'ct': put('dome', -0.2, y + 0.6, 0, 8.2, 8.6, 8, '#26282d'); put('ball', 0, y - 0.6, 0, 6.8, 7, 6.6, '#17181b'); put('box', 3.2, y + 0.6, 0, 1.4, 2, 5.4, '#3aa7dc'); break;
        case 'silver': put('dome', -0.1, y - 0.2, 0, 8, 9.4, 7.8, '#dbe3ec'); put('box', 3.2, y - 0.2, 0, 1.4, 1.3, 5.2, '#1c5f94'); put('box', 3.2, y - 2.2, 0, 1.4, 2.4, 4.4, '#aeb9c6'); for (let i = 0; i < 3; i++) put('box', 1.2 - i * 2.3, y + 5 - i * 0.7, 0, 2.6, 2.6, 1, '#3b9df5'); break;
        default:
    }
}
function human(e, y) {
    const mine = e.type === 'friendly', form = mine ? 'friendly' : (e.origType || e.type), size = e.origType || e.type, king = e.type === 'player', boss = e.isBoss, fierce = (boss || form === 'barbarian') && form !== 'modern';
    const s = (e.radius / 9) * (size === 'player' ? 1.35 : size === 'friendly' ? 1.15 : 1) * UNIT_DRAW_SCALE * 0.9, L = mine && e.origType && e.origType !== 'friendly' ? robotLook() : (e.look || robotLook()), gold = king && isEmpowered;
    const p = e.attackAnim || 0, hit = p > 0 ? Math.sin((1 - p) * Math.PI) : 0, ease = p > 0 ? 1 - Math.pow(p, 3) : 0, mv = p > 0 ? e.moveType : null, sw = e.isMoving ? Math.sin(e.walkPhase) : 0, bob = e.isMoving ? Math.abs(Math.cos(e.walkPhase)) * 0.9 : Math.sin(clock * 2.4 + e.radius * 9 + (e._id3 || 0)) * 0.16;
    push(); tr(e.pos.x, y, e.pos.y); ry(e._a3); sc(s);
    if (e.leap) rz(-0.25); else if (mv === 'kick') rz(0.16 * hit); else if (p > 0) rz(-0.14 * hit);
    tr(mv && mv !== 'kick' ? 1.6 * hit : 0, bob, 0);
    const skin = L.skin, plate = gold ? '#ffd23f' : king ? '#566173' : '#c3ccd6', plate2 = gold ? '#e0a51c' : king ? '#333c4a' : '#8d99a8', trim = king ? (gold ? '#fff3b0' : '#38bdf8') : '#3b9df5', uni = form === 'modern', arm3 = mine || king;
    const legC = arm3 ? plate2 : L.legs || skin, shinC = arm3 ? plate : uni ? '#26221e' : skin, foot = arm3 ? plate2 : uni ? '#17140f' : L.dark;
    // legs
    const leg = (z, a, bend, c1, c2) => { const kx = 6.2 * Math.sin(a), ky = 13 - 6.2 * Math.cos(a), b = a - bend, fx = kx + 6 * Math.sin(b), fy = Math.max(0.9, ky - 6 * Math.cos(b)); limb('box', 0, 13.2, z, kx, ky, z, 3.3, 3.1, c1); limb('box', kx, ky, z, fx, fy, z, 2.8, 2.7, c2); put('box', fx + 0.9, fy - 0.1, z, 4.4, 1.6, 2.7, foot); };
    if (e.leap) { leg(2, 0.9, 1.5, legC, shinC); leg(-2, 0.1, 1.1, legC, shinC); }
    else { leg(2, mv === 'kick' ? 1.75 * hit : sw * 0.62, mv === 'kick' ? 0.3 * (1 - hit) : Math.max(0, -sw) * 0.7 + 0.06, legC, shinC); leg(-2, mv === 'kick' ? -0.15 : -sw * 0.62, Math.max(0, sw) * 0.7 + 0.06, legC, shinC); }
    // body
    const W = fierce ? 9.6 : arm3 ? 8.6 : 7.6;
    if (arm3) {
        put('trap', 0, 18.6, 0, 5.8, 9.4, W, plate); put('box', 2.7, 20, 0, 0.8, 3.6, W * 0.62, king ? plate2 : '#e8eef5'); put('box', 0, 13.8, 0, 5.2, 1.4, W * 0.8, trim);
        for (let i = 0; i < 4; i++) for (const q of [-1, 1]) if (detail > 0 || i < 2) put('box', q * 2.1, 11.6, (i - 1.5) * 1.9, 0.9, 3.8, 1.7, i % 2 ? plate2 : trim);
        for (const z of [-1, 1]) put('lump', 0, 22.4, z * (W / 2 + 0.5), 4.8, 4, 4.4, king ? trim : '#e8eef5');
        const cw = sw * 1.3 + (e.isMoving ? 2.6 : 0.4), cl = king ? '#1c1f2b' : '#2563eb', hem = king ? '#38bdf8' : '#60a5fa'; limb('trap', -4.4 - cw, king ? 4.5 : 9.5, 0, -2.8, 23.2, 0, 0.9, king ? 9.6 : 7.4, gold ? '#b4530a' : cl); limb('box', -4.6 - cw, king ? 3.6 : 8.8, 0, -4.4 - cw, king ? 5 : 10, 0, 1.1, king ? 7.4 : 5.8, hem);
    } else if (uni) { put('trap', 0, 18.4, 0, 5.2, 10, W, L.uniform); put('box', 0, 13.6, 0, 5, 1.3, W * 0.74, '#2a2018'); if (detail > 0) { put('box', 2.5, 18.4, 0, 0.5, 8, 1, '#1f1a16'); put('box', -3.2, 18, 0, 2.4, 6.4, 5.4, L.head === 'ct' || L.head === 'brodie' || L.head === 'slouch' ? L.legs : L.uniform); } }
    else {
        put('trap', 0, 18.4, 0, 5.2, 9.8, W, form === 'jie' ? '#2b2833' : skin); put('taper', 0, 11.4, 0, 6.4, 5.4, W * 0.9, L.cloth); put('box', 0, 14, 0, 5.4, 1.2, W * 0.8, '#3b2614');
        if (fierce) { put('lump', -0.4, 22.8, 0, 7, 4.6, W + 2.6, '#6b5138'); } else limb('box', 2.6, 23, -3, 2.6, 14.6, 2.6, 0.7, 1.3, L.paint);
        if (form === 'jie') { put('box', -2.8, 14.5, 0, 0.8, 15, 7, '#1c1a24'); put('box', 2.7, 18, 0, 0.6, 7, 1.4, L.paint); }
    }
    // head
    const hy = 27.7; put('box', 0, 24.2, 0, 2.6, 2.4, 2.6, arm3 ? plate2 : L.dark);
    const kind = mine ? 'silver' : uni ? L.head : null;
    if (kind !== 'greathelm' && kind !== 'kelly') { put('ball', 0, hy, 0, 6.6, 7.2, 6.4, skin); if (detail > 0 && kind !== 'ct' && kind !== 'silver') { for (const z of [-1.4, 1.4]) put('box', 3, hy + 0.5, z, 0.7, 1.1, 0.9, form === 'jie' ? '#d07bff' : '#140f0c'); put('box', 3.3, hy - 0.7, 0, 0.9, 1.4, 1, skin); } }
    if (king) { put('dome', -0.2, hy - 0.1, 0, 8, 9, 7.8, plate); put('box', 3, hy + 2, 0, 1.6, 1.6, 6, plate2); for (const z of [-3.2, 3.2]) put('box', 1.8, hy - 1.6, z, 3, 4.6, 0.8, plate); for (let i = 0; i < 6; i++) put('box', 3.2 - i * 2, hy + 6.4 - i * i * 0.34, 0, 2.3, 4 - i * 0.12, 1.4, i % 2 ? '#2491d8' : trim); for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.62; put('spike', 3.5 * Math.cos(a), hy + 4.6, 3.5 * Math.sin(a), 1.7, 3.6, 1.7, '#ffcf33'); } }
    else if (kind) headgear(kind, L, hy);
    else if (form === 'jie') { put('cone', -0.8, hy + 2.4, 0, 9, 9.6, 8.6, '#26222f'); }
    else { put('dome', -0.7, hy + 0.2, 0, 7.4, 8.6, 7.2, '#1a120d'); if (fierce) { for (const z of [-1, 1]) { limb('taper', 0, hy + 2, z * 3.2, 0.6, hy + 4, z * 6, 2, 2, '#e9dfc6'); limb('spike', 0.6, hy + 4, z * 6, 1.4, hy + 8.6, z * 6.2, 1.8, 1.8, '#e9dfc6'); } put('lump', 2.6, hy - 3, 0, 3, 4, 4.6, '#2b1b10'); } else { put('box', 0.2, hy + 1.8, 0, 6.8, 1.1, 6.8, L.paint); limb('spike', -2.4, hy + 3, 0, -4.4, hy + 9, 1, 1.8, 0.6, L.paint); } }
    if (boss) for (let i = 0; i < 5; i++) limb('spike', -2.6, hy + 1, (i - 2) * 1.5, -6 + Math.abs(i - 2), hy + 9.6 - Math.abs(i - 2) * 1.4, (i - 2) * 3.6, 1.9, 0.8, mine ? '#38bdf8' : i % 2 ? '#fbbf24' : '#dc2626');
    // arms and what they hold
    const zs = W / 2 + 0.9, upC = arm3 ? plate2 : uni ? L.uniform : form === 'jie' ? '#2b2833' : skin, loC = arm3 ? plate : uni && L.head !== 'band' ? L.uniform : skin, glove = arm3 ? trim : skin;
    const arm = (z, hx, hy2, hz) => { const sx = 0, sy = 22.2, dx = hx - sx, dy = hy2 - sy, d = Math.hypot(dx, dy) || 1, bend = Math.sqrt(Math.max(0, 25 - Math.min(24, d * d / 4))), ex = sx + dx / 2 - (-dy / d) * -bend * 0.55, ey = sy + dy / 2 - Math.abs(dx / d) * bend * 0.75 - 0.2, ez = z + (hz - z) * 0.35 + Math.sign(z) * bend * 0.3; limb('box', sx, sy, z, ex, ey, ez, 2.5, 2.5, upC); limb('box', ex, ey, ez, hx, hy2, hz, 2.2, 2.2, loC); put('lump', hx, hy2, hz, 2.6, 2.6, 2.6, glove); };
    const w = e.weapon, gun = WEAPON_PROFILES[w] && WEAPON_PROFILES[w].mode === 'gun', aimed = e.currentTarget && !e.currentTarget.isDead, o = { king, trim: arm3 ? trim : L.paint, fire: p };
    if (w === 'bow') { let pull = 0.15; if (aimed) { pull = clamp(1 - e.attackCooldown * e.attackSpeed, 0, 1); if (p > 0 && 1 - p < 0.25) pull = 0; } const lift = aimed ? 21.6 : 17; arm(-zs, 8.6, lift, -1.6); arm(zs, 5.6 - pull * 5.4, lift, -0.8); o.pull = pull; weapon('bow', 8.8, lift, -1.6, 0, o); limb('cyl', -3.6, 15, 2.4, -3.6, 25, -2.4, 2.8, 2.8, '#6b4423'); }
    else if (gun) { const one = w === 'pistol' || w === 'revolver', gy = aimed || p > 0 ? 21 : 17.4, k = p > 0.5 ? (p - 0.5) * 4 : 0, a = aimed || p > 0 ? 0.02 + k * 0.08 : -0.35; if (one) { arm(zs, 9 - k, gy + 0.6, 2.4); arm(-zs, 1 + sw * 3, 13.6, -zs - 0.6); weapon(w, 9.6 - k, gy + 0.9, 2.4, a, o); } else { arm(zs, 3.2 - k, gy - 1, 2.4); arm(-zs, 8.6 - k, gy - 0.6 + Math.sin(a) * 5, 1.4); weapon(w, 4 - k, gy, 2, a, o); } }
    else {
        let hx = 3.4 - sw * 2.4, hy2 = 14.4, a = 0.95;           // resting: blade up and forward
        if (w === 'spear') { a = 0.1; hy2 = 16.6; hx = 2.4; if (p > 0) { hx = -1 + 10.4 * hit; hy2 = 19.4; a = -0.04; } else if (!aimed) { a = 1.3; hx = 4; hy2 = 16; } }
        else if (mv === 'punch' || mv === 'kick') { hy2 = 17; }
        else if (mv === 'stab') { hx = -1 + 10 * hit; hy2 = 19; a = 0; }
        else if (p > 0) { const q = lerp(2.75, 0.35, ease); hx = 9.2 * Math.sin(q) * 0.98; hy2 = 22.2 - 9.2 * Math.cos(q); a = lerp(2.3, -0.55, ease); }
        if (e.stunned > 0) { hx = 1; hy2 = 13; a = -1; }
        arm(zs, hx, hy2, zs - 0.6); if (w && w !== 'none') weapon(w, hx + 0.4, hy2, zs - 0.4, a, o);
        const lx = mv === 'punch' ? 1 + 9 * hit : 2.6 + sw * 2.4, ly = mv === 'punch' ? 20.8 : 15; arm(-zs, lx, ly, -zs + 0.4);
        if (king) { push(); tr(lx + 1, ly + 1.6, -zs - 1.7); rx(Math.PI / 2); put('drum', 0, 0, 0, 13, 1.3, 13, plate2); put('drum', 0, 0, 0, 10.6, 1.9, 10.6, gold ? '#ffd23f' : '#4b586a'); put('lump', 0, 0, 0, 4, 3.6, 4, trim); rx(-Math.PI / 2); put('hoop', 0, 0, 0, 14, 14, 14, trim); pop(); }
        else if (mine && w === 'sword' || form === 'modern' && (L.head === 'legion' || L.head === 'bronze' || L.head === 'greathelm')) { const c = mine ? '#3b82f6' : L.uniform; push(); tr(lx + 1.6, ly + 1.4, -zs - 1.4); put('box', 0, 0, 0, 7.4, 10, 0.9, mine ? '#dbe3ec' : '#c9a24a'); put('box', 0, 0, -0.3, 5.6, 8.2, 0.9, c); put('lump', 0, 0, -0.8, 2, 2, 1.2, mine ? '#f8fafc' : '#c9a24a'); pop(); }
    }
    pop(); return s;
}

/* ============================================================================
   5. ANIMALS: a few body plans, dressed for each species
   ============================================================================ */
const QUADS = {      // L length, W width, H depth of body, g leg length, c coat, b belly/legs, h head size, n neck lift, m muzzle, t tail length, u tail angle, w tail width, e ears
    dingo: { L: 17, W: 6, H: 6.6, g: 9, c: '#cf8f4a', b: '#f0d5a8', h: 6, n: 5, m: 4.4, t: 10, u: 0.5, w: 2.6, e: 'point' }, devil: { L: 13, W: 7, H: 7, g: 5, c: '#1d1a1c', b: '#2b2628', h: 7, n: 2, m: 3, t: 8, u: 0.1, w: 2, e: 'red', bib: 1 },
    wombat: { L: 18, W: 10.4, H: 10, g: 4, c: '#7d6552', b: '#5f4a3a', h: 8.4, n: 1.4, m: 2.4, t: 0, e: 'small' }, sheep: { L: 15, W: 10, H: 10, g: 7, c: '#f0eadb', b: '#2a2a2a', h: 5.6, n: 3.6, m: 3, t: 0, e: 'flop', wool: 1, face: '#2a2a2a' },
    possum: { L: 11, W: 5.6, H: 6, g: 4, c: '#8d9197', b: '#d8c9c0', h: 5.4, n: 2, m: 2.6, t: 14, u: 1.0, w: 2.8, e: 'round', tc: '#1c1917' }, koala: { L: 10, W: 8, H: 9, g: 5, c: '#a3abb5', b: '#e4e7ea', h: 9, n: 5, m: 1, t: 0, e: 'big', koala: 1 },
    platypus: { L: 14, W: 7.4, H: 5, g: 2.2, c: '#6b4a2f', b: '#8f6a48', h: 5, n: 0, m: 0, t: 8, u: -0.05, w: 6, e: '', bill: 1 },
    sabretooth: { L: 26, W: 9.6, H: 11, g: 12, c: '#c68f4c', b: '#ead6b2', h: 10, n: 5, m: 4.4, t: 6, u: 0.2, w: 2.4, e: 'small', fangs: 1 }, horse: { L: 24, W: 8.6, H: 10, g: 15, c: '#7c4a24', b: '#5b3418', h: 6.4, n: 13, m: 8, t: 12, u: -0.9, w: 2.8, e: 'point', mane: 1 },
    croc: { L: 32, W: 13, H: 8, g: 4, c: '#5b6e33', b: '#a3a86c', h: 9, n: 0, m: 22, t: 30, u: -0.03, w: 8, e: '', low: 1, jaw: 1, spikes: '#38451d' }, goanna: { L: 18, W: 6.4, H: 5, g: 3.6, c: '#4a4a34', b: '#d4b84a', h: 5, n: 1.6, m: 5, t: 24, u: 0, w: 3.4, e: '', low: 1, bands: '#d4b84a' },
    bluetongue: { L: 14, W: 5, H: 4, g: 1.8, c: '#8a745a', b: '#c0a988', h: 4.6, n: 0.6, m: 2.6, t: 10, u: 0, w: 3, e: '', low: 1, bands: '#3b2f22', tongue: '#2563eb' }, frilled: { L: 13, W: 4.4, H: 4.4, g: 4, c: '#b08d60', b: '#e3c795', h: 4.4, n: 2.4, m: 3, t: 14, u: 0.1, w: 1.9, e: '', low: 1, frill: 1 },
    bearded: { L: 12, W: 6, H: 4, g: 2.2, c: '#c7ae80', b: '#e6d5ac', h: 5, n: 1, m: 2.4, t: 11, u: 0.05, w: 2, e: '', low: 1, spikes: '#8f7a55' }, thorny: { L: 11, W: 6.6, H: 5, g: 2.6, c: '#cf7a42', b: '#f0c080', h: 4, n: 1, m: 1.6, t: 8, u: 0.4, w: 2, e: '', low: 1, spikes: '#7a3a17', bands: '#eab36f' }
};
const BIRDS = { blacktoo: { k: 1.25, c: '#1a2130', d: '#2b3445', t: '#dc2626', r: '#2b3445', b: '#9ca3af' }, sulphur: { k: 1.05, c: '#fbfcfe', d: '#e8edf2', t: '#f1f5f9', r: '#facc15', b: '#3f3f46' }, galah: { k: 0.95, c: '#a4acb8', d: '#ec5c9e', t: '#9ca3af', r: '#fbcfe8', b: '#e5e7eb', h: '#f9a8d4' }, lorikeet: { k: 0.8, c: '#1fae50', d: '#f97316', t: '#15803d', b: '#ef4444', h: '#2563eb' }, budgie: { k: 0.6, c: '#7ccf3a', d: '#a5e562', t: '#1e40af', b: '#d6c35a', h: '#f5e050' }, magpie: { k: 1, c: '#17171b', d: '#f5f5f5', t: '#17171b', b: '#c9d1da' }, kookaburra: { k: 1.1, c: '#86613d', d: '#f0e6d2', t: '#8b5a2b', b: '#4a4038', h: '#f0e6d2' } };
const SHARKS = { greatwhite: { L: 50, c: '#6b7c92', b: '#e8edf0' }, tiger: { L: 42, c: '#828b72', b: '#dfe3d4', s: '#575e4c' }, bullshark: { L: 36, c: '#737c8a', b: '#dfe3e6' }, hammerhead: { L: 40, c: '#7690a4', b: '#e2e9ec', hammer: 1 }, greynurse: { L: 36, c: '#a9b3bc', b: '#eef1f2', s: '#7f8a94' }, dolphin: { L: 34, c: '#8497a8', b: '#dbe4ea', beak: 1 }, whale: { L: 84, c: '#34435a', b: '#a8b5c2', whale: 1 } };
function quad(Q, e, hit, mv) {
    const { L, W, H, g } = Q, y = g + H / 2, sw = e.isMoving ? e.walkPhase : 0, amp = e.isMoving ? 0.55 : 0, leg = Q.b2 || (Q.wool || Q.koala || Q.low ? (Q.low ? Q.c : Q.wool ? Q.b : Q.c) : Q.c), lw = Math.max(1.5, W * (Q.low ? 0.24 : 0.28)), bite = mv === 'bite' || mv === 'leap' || mv === 'roll' ? hit : 0;
    if (mv === 'roll') { tr(0, y, 0); rx((1 - e.attackAnim) * TAU); tr(0, -y, 0); }
    for (const [fx, z, ph] of [[0.33, 1, 0], [0.33, -1, Math.PI], [-0.33, 1, Math.PI], [-0.33, -1, 0]]) { const a = Math.sin(sw + ph) * amp, zz = z * W * 0.33, out = Q.low ? z * W * 0.36 : 0; limb('box', fx * L, y - H * 0.1, zz, fx * L + Math.sin(a) * g, Math.max(0.4, y - (y) * Math.cos(a * 0.6)), zz + out, lw, lw, leg); put('box', fx * L + Math.sin(a) * g + 0.7, 0.6, zz + out, lw * 1.5, 1.2, lw * 1.1, Q.wool ? '#1b1b1b' : Q.c); }
    if (Q.wool) { put('ball', 0, y, 0, L, H, W, Q.c); for (const [x, u, z] of [[-4, 2, 3], [4, 2, -3], [0, 3, 0], [-5, 0, -3], [5, 0, 3]]) put('lump', x, y + u, z, 7.4, 7.4, 7.4, '#fbf7ec'); }
    else { put(Q.low ? 'ball' : 'ball', 0, y, 0, L, H, W, Q.c); put('ball', 0, y - H * 0.16, 0, L * 0.86, H * 0.78, W * 0.86, Q.low || Q.koala || Q.b === Q.c ? Q.b : mixCol(Q.c, Q.b, 0.6)); if (!Q.low) { put('ball', L * 0.27, y + H * 0.06, 0, L * 0.5, H * 1.04, W * 1.04, Q.c); put('ball', -L * 0.28, y + H * 0.02, 0, L * 0.46, H * 1.02, W * 1.06, Q.c); } }
    if (Q.bib) put('box', L * 0.44, y - 0.6, 0, 1.2, 1.6, W * 0.9, '#f4f1ea');
    if (Q.bands) for (let i = -2; i <= 2; i++) put('box', i * L * 0.17, y + H * 0.36, 0, L * 0.05, H * 0.3, W * 0.74, Q.bands);
    if (Q.spikes) for (let i = 0; i < 7; i++) { const x = L * (0.42 - i * 0.15); for (const z of [-1, 1]) put('spike', x, y + H * 0.5, z * W * 0.2, 1.8, 2.8, 1.6, Q.spikes); }
    // tail
    if (Q.t) { const a = Q.u + (e.isMoving ? Math.sin(sw) * 0.05 : 0), wag = Math.sin(sw * 0.9 + clock * 1.6) * Q.t * (Q.low ? 0.22 : 0.1) + (mv === 'tailwhip' ? hit * Q.t * 0.7 : 0), x0 = -L * 0.44, c = Q.tc || Q.c, x1 = x0 - Math.cos(a) * Q.t * 0.5, y1 = y + Math.sin(a) * Q.t * 0.5 - (Q.low ? 0.6 : 0), hh = Q.bill ? 1.8 : Q.low ? Q.w * 0.7 : Q.w; limb(Q.bill ? 'box' : 'cyl', x0 + 2, y + H * 0.08, 0, x1, y1, wag * 0.35, hh, Q.w, c); limb('spike', x1 + 0.6, y1, wag * 0.35, x0 - Math.cos(a) * Q.t, Math.max(0.8, y + Math.sin(a * 1.5) * Q.t - (Q.low ? 1.4 : 0)), wag, hh * 0.95, Q.w * 0.95, c); if (Q.spikes && Q.jaw) for (let i = 0; i < 4; i++) put('spike', x0 - i * 6, y + 3 - i * 0.9, wag * i * 0.12, 2.6, 3.4, 1.4, Q.spikes); }
    // neck and head
    const hx = L * 0.5 + (Q.mane ? 5 : 1.4) + bite * 3 + (mv === 'ram' || mv === 'nudge' ? hit * 3 : 0), hy = y + H * 0.14 + Q.n, fc = Q.face || Q.c, hs = Q.h;
    if (Q.n > 1.5) limb('box', L * 0.36, y + H * 0.12, 0, hx - 0.6, hy, 0, hs * 0.72, hs * (Q.mane ? 0.5 : 0.8), Q.c);
    if (Q.frill) { const f = mv || (e.currentTarget && !e.currentTarget.isDead) ? 1 : 0.45; push(); tr(hx - 1.6, hy, 0); rz(-Math.PI / 2); put('cone', 0, 0, 0, 17 * f, 3, 17 * f, '#e07a2c'); put('cone', 0, 0.5, 0, 11 * f, 3, 11 * f, '#f6b04e'); pop(); }
    put(Q.low ? 'box' : 'ball', hx, hy, 0, hs * (Q.low ? 0.95 : 1.05), hs * (Q.low ? 0.66 : 0.96), hs * (Q.low ? 0.92 : 0.94), fc);
    if (Q.koala) { put('ball', hx + hs * 0.44, hy - hs * 0.05, 0, 2, 3.8, 2.8, '#22262d'); for (const z of [-1, 1]) { put('ball', hx - 0.6, hy + hs * 0.36, z * hs * 0.52, 2.4, 5.4, 5.4, '#c2c9d1'); put('ball', hx + 0.3, hy + hs * 0.36, z * hs * 0.52, 2, 3.4, 3.4, '#f2f4f6'); } }
    if (Q.jaw) { const a = bite * 0.55; push(); tr(hx + 2, hy - 0.6, 0); push(); rz(a); put('trap', Q.m / 2, 1.2, 0, Q.m, -2.8, hs * 0.72, Q.c); for (let i = 0; i < 5; i++) for (const z of [-1, 1]) put('spike', 4 + i * 4, -0.8, z * hs * 0.26, 1.1, -2, 1, '#fffbe6'); pop(); push(); rz(-a * 0.5); put('box', Q.m / 2 - 0.6, -1.6, 0, Q.m, 1.6, hs * 0.6, '#8f955c'); pop(); pop(); for (const z of [-1, 1]) { put('lump', hx, hy + hs * 0.36, z * 2.4, 2.8, 2.6, 2.4, Q.c); put('box', hx + 1.1, hy + hs * 0.42, z * 2.7, 0.8, 1, 0.8, '#ffd21f'); } }
    else if (Q.bill) put('box', hx + 5, hy - 0.4, 0, 7 + bite * 2, 1.4, 5.4, '#2f3238');
    else if (Q.m) { put('box', hx + hs * 0.4 + Q.m * 0.34, hy - hs * 0.14, 0, Q.m, hs * 0.42, hs * 0.5, Q.wool ? Q.face : Q.low ? Q.c : mixCol(Q.c, Q.b, 0.7)); if (!Q.low) put('lump', hx + hs * 0.4 + Q.m * 0.84, hy - hs * 0.02, 0, 1.3, 1.3, 1.6, Q.e === 'round' ? '#f9a8d4' : '#16110e'); }
    if (Q.tongue && (mv || Math.sin(clock * 3 + (e._id3 || 0)) > 0.8)) put('box', hx + hs * 0.5 + Q.m + 1, hy - 0.9, 0, 3.4, 0.6, 1.4, Q.tongue);
    if (!Q.jaw && detail > 0) for (const z of [-1, 1]) put('box', hx + hs * 0.3, hy + hs * 0.14, z * hs * (Q.low ? 0.46 : 0.34), 1, 1.1, 0.7, Q.wool ? '#f2d05a' : '#0d0b0a');
    if (Q.e === 'point') for (const z of [-1, 1]) put('spike', hx - hs * 0.2, hy + hs * 0.62, z * hs * 0.26, 2, 3.8, 1.8, Q.c); else if (Q.e === 'red') for (const z of [-1, 1]) put('lump', hx - 1.4, hy + hs * 0.48, z * hs * 0.36, 1.6, 3, 2.6, '#c9555a'); else if (Q.e === 'small' || Q.e === 'round') for (const z of [-1, 1]) put('lump', hx - 1.4, hy + hs * 0.48, z * hs * 0.32, 1.5, Q.e === 'round' ? 4.4 : 2.6, 2.4, Q.e === 'round' ? '#f0cfc4' : Q.b); else if (Q.e === 'flop') for (const z of [-1, 1]) put('box', hx - 1, hy + 0.8, z * hs * 0.6, 1.4, 1.2, 3.2, Q.face);
    if (Q.fangs) for (const z of [-1, 1]) limb('spike', hx + hs * 0.62, hy - 2, z * 1.6, hx + hs * 0.58, hy - 9.4, z * 1.6, 1.5, 1.3, '#fffbea');
    if (Q.mane) { for (let i = 0; i < 4; i++) put('box', lerp(L * 0.32, hx - 2, i / 3), lerp(y + H * 0.55, hy + 3.4, i / 3), 0, 3.6, 4, 1.4, '#241812'); }
}
function animal(e, y) {
    const sp = e.species, A = ANIMALS[sp], k = UNIT_DRAW_SCALE * 0.98 * clamp(e.radius / A.r, 0.6, 2.4), p = e.attackAnim || 0, hit = p > 0 ? Math.sin((1 - p) * Math.PI) : 0, mv = p > 0 ? e.moveType : null, mvg = e.isMoving, ph = e.walkPhase || 0;
    push(); tr(e.pos.x, y, e.pos.y); ry(e._a3); sc(k);
    if (e.latch) { tr(-2, Math.min(1, e.latch.age / 0.15) * e.latch.z, 0); rz(0.7); } else if (mv === 'leap') tr(hit * 4, hit * 12, 0); else if (mv === 'crash' || mv === 'ram' || mv === 'nudge') tr(hit * 7, 0, 0);
    const legs2 = (h, z, w, col, kick) => { for (const q of [-1, 1]) { const a = mvg ? Math.sin(ph + (q > 0 ? 0 : Math.PI)) * 0.6 : 0, kk = q > 0 && kick ? hit : 0, kx = Math.sin(a + kk) * h * 0.5, ky = h - Math.cos(a + kk) * h * 0.5, fx = kx + Math.sin(a * 0.6 + kk * 1.4) * h * 0.5, fy = Math.max(0.6, ky - Math.cos(a * 0.6 + kk * 1.4) * h * 0.5); limb('cyl', 0, h + 2, q * z, kx, ky, q * z, w * 1.25, w * 1.25, col); limb('cyl', kx, ky, q * z, fx, fy, q * z, w, w, col); for (const t of [-0.5, 0, 0.5]) limb('spike', fx, fy, q * z, fx + 3.6 * Math.cos(t), Math.max(0.3, fy - 0.4), q * z + 3.6 * Math.sin(t), w * 0.8, w * 0.8, col); } };
    if (QUADS[sp]) quad(QUADS[sp], e, hit, mv);
    else if (sp === 'kangaroo' || sp === 'wallaby' || sp === 'quokka') {
        const C = { kangaroo: [1, '#c05f35', '#eec09a'], wallaby: [0.78, '#94806b', '#d6c6ae'], quokka: [0.56, '#97744f', '#d3b690'] }[sp], hop = mvg ? Math.abs(Math.sin(ph * 0.8)) : 0, kick = mv === 'kick' ? hit : 0, pu = mv === 'punch' ? hit : 0; sc(C[0]); tr(0, hop * 9, 0); rz(0.45 * kick - 0.12 * hop);
        limb('taper', -20, 1.4 + hop * 5, 0, -4, 12, 0, 6, 5.4, C[1]); limb('spike', -19, 1.6 + hop * 5, 0, -29, 2 + hop * 12, 0, 3.2, 3, C[1]);
        for (const z of [-3.4, 3.4]) { put('ball', -0.5, 11.4, z, 11, 13, 5.4, C[1]); limb('box', -1, 6, z, 6 * kick + 1.5 - hop * 4, 2 + kick * 6 - hop * 2, z, 2.6, 2.4, C[1]); put('box', 6 * kick + 5 - hop * 5, 1.2 + kick * 7 - hop * 3, z, 11, 1.7, 2.4, '#4a3022'); }
        push(); tr(1.6, 21, 0); rz(-0.32); put('ball', 0, 0, 0, 10, 20, 9.4, C[1]); put('ball', 1.7, -0.5, 0, 8.2, 16, 7.6, C[2]); pop();
        for (const z of [-1, 1]) { const j = z > 0 ? pu : 0; limb('box', 4.4, 26, z * 4, 8.6 + j * 3, 21.6 + j * 4, z * 4.2, 2, 2, C[1]); limb('box', 8.6 + j * 3, 21.6 + j * 4, z * 4.2, 11 + j * 9, 20.6 + j * 5, z * 3.2, 1.8, 1.8, C[1]); put('lump', 11.4 + j * 9, 20.6 + j * 5, z * 3.2, 2.6, 2.6, 2.6, '#5c2f1a'); }
        limb('taper', 3, 28, 0, 6.6, 34, 0, 5, 4.8, C[1]); put('ball', 7.6, 35.6, 0, sp === 'quokka' ? 10 : 8.4, sp === 'quokka' ? 9.4 : 7, sp === 'quokka' ? 9 : 6, C[1]); put('box', 11.8, 34.6, 0, 4.6, 3.6, 3.4, C[2]); put('lump', 14.2, 35.4, 0, 1.3, 1.4, 1.8, '#17110d'); for (const z of [-1, 1]) { limb(sp === 'quokka' ? 'cyl' : 'spike', 5.6, 38, z * 1.7, 4.6, sp === 'quokka' ? 42 : 46, z * 3, 2.6, 1.6, C[1]); put('box', 9.6, 36.8, z * 2.7, 1, 1.2, 0.7, '#0d0b0a'); }
    } else if (sp === 'cassowary' || sp === 'emu') {
        const cas = sp === 'cassowary', c = cas ? '#191c24' : '#75634b', d = cas ? '#262b36' : '#8b785c', neck = cas ? '#2563eb' : '#6f7d8f'; legs2(16, 2.6, 2.2, cas ? '#9ca3af' : '#6b6259', true); put('ball', -1, 23, 0, 23, 15, 14, c); for (let i = 0; i < 5; i++) limb('spike', -4 - i, 25 - i * 0.6, (i - 2) * 3, -15, 17 - Math.abs(i - 2), (i - 2) * 4, 6, 4, i % 2 ? d : c); limb('taper', 6, 26, 0, 10 + hit * 4, 40, 0, 5, 5, neck); if (cas) { put('lump', 9.6, 32, 0, 3, 4.6, 2.6, '#dc2626'); }
        put('ball', 11 + hit * 4, 41.4, 0, 6.4, 5.4, 5, cas ? '#1d4ed8' : '#4d5a6b'); limb('spike', 13 + hit * 4, 41.2, 0, 19 + hit * 4, 40.4, 0, 2.4, 2.2, '#22201e'); if (cas) put('spike', 10.4 + hit * 4, 46, 0, 5.6, 7, 2.4, '#b9782a'); for (const z of [-1, 1]) put('box', 12.6 + hit * 4, 42.4, z * 2.2, 1, 1.1, 0.8, '#f8a51c');
    } else if (sp === 'ibis') {
        const pk = !mvg && Math.sin(clock * 1.7 + (e._id3 || 0)) > 0.4 ? 1 : 0; legs2(12, 1.8, 1.2, '#2a2624', false); put('ball', 0, 17, 0, 17, 9.4, 8.6, '#f7f6f0'); limb('spike', -6, 17.6, 0, -13, 14.6, 0, 4, 4, '#1f1f1f'); limb('cyl', 6, 19.5, 0, 10 + pk * 3, 27 - pk * 9, 0, 2.6, 2.6, '#25221f'); put('ball', 11 + pk * 3.6, 28 - pk * 10, 0, 4.6, 4.2, 3.8, '#25221f'); limb('box', 13 + pk * 3.6, 27.6 - pk * 10, 0, 18 + pk * 3, 25 - pk * 11, 0, 1, 1, '#25221f'); limb('spike', 18 + pk * 3, 25 - pk * 11, 0, 20 + pk * 2, 21 - pk * 11, 0, 1, 1, '#25221f');
    } else if (BIRDS[sp]) {
        const B = BIRDS[sp], f = Math.sin(clock * (13 / Math.sqrt(B.k)) + (e._id3 || 0)), h = B.h || B.c; sc(B.k); tr(0, -hit * 14 / B.k, 0); rz(-0.1 - hit * 0.5);
        put('ball', 0, 0, 0, 15, 7.4, 7.6, B.c); put('ball', 1.6, -1, 0, 12, 6.2, 6.8, B.d); put('ball', 8, 2.4, 0, 6.8, 6.4, 6, h); limb('spike', 10.4, 2.2, 0, 15, sp === 'magpie' || sp === 'kookaburra' ? 1.8 : -0.4, 0, 2.6, 2.4, B.b); for (const z of [-1, 1]) put('box', 9.8, 3.4, z * 2.5, 1, 1.1, 0.8, '#0c0b0a'); limb('trap', -14, 0.4, 0, -5, 0.6, 0, 1.2, 6, B.t);
        if (B.r) for (let i = 0; i < 3; i++) limb('spike', 7 - i, 4.6, 0, 4.4 - i * 2.4, 10 - i * 1.4, 0, 2, 1.2, B.r);
        for (const z of [-1, 1]) { const a = f * 0.75, y1 = Math.sin(a) * 9, z1 = Math.cos(a) * 9; limb('box', 0.4, 1.6, z * 3, -0.4, 1.6 + y1, z * (3 + z1), 1.1, 8, B.c); limb('trap', -3, 1.6 + y1 + Math.sin(a * 1.5) * 9, z * (3 + z1 + Math.cos(a * 1.5) * 9), -0.4, 1.6 + y1, z * (3 + z1), 0.9, 7.4, sp === 'magpie' ? '#f5f5f5' : sp === 'kookaburra' ? '#5fa9c9' : B.c); }
    } else if (sp === 'snake') {
        const c = '#a07a43', d = '#7d5a2c'; if (mvg) { let q = null; for (let i = 0; i <= 9; i++) { const n = [12 - i * 4.2, 1.8, Math.sin(ph * 1.3 - i * 0.8) * 4.4]; if (q) limb('cyl', ...q, ...n, 3.8 - i * 0.22, 3.8 - i * 0.22, i % 2 ? c : d); q = n; } put('box', 15, 2.6, Math.sin(ph * 1.3 + 0.5) * 3.8, 6, 3, 4.4, d); }
        else { push(); rx(Math.PI / 2); for (let i = 0; i < 3; i++) put('hoop', 0, 0, -1.8 - i * 2.6, 20 - i * 4.4, 20 - i * 4.4, 34, i % 2 ? d : c); pop(); const hx = 3 + hit * 15, hy = 17 - hit * 7; limb('cyl', 0, 6, 0, hx - 1, hy, 0, 3.6, 3.6, c); put('box', hx + 1.6, hy + 0.6, 0, 6.4, 3, 4.6, d); limb('box', hx + 4, hy + 0.2, 0, hx + 8, hy - 0.2, 0, 0.5, 0.9, '#dc2626'); for (const z of [-1, 1]) put('box', hx + 2.6, hy + 1.6, z * 2.2, 0.9, 0.9, 0.7, '#ffe27a'); }
    } else if (SHARKS[sp]) {
        const S = SHARKS[sp], L = S.L, sw = Math.sin((mvg ? ph : 0) + clock * 3 + (e._id3 || 0)) * 0.16, up = mv === 'breach' ? hit * 13 : sp === 'dolphin' && mvg ? Math.max(0, Math.sin(clock * 2.4 + (e._id3 || 0))) * 11 : 0, H = L * (S.whale ? 0.25 : 0.22), W = L * (S.whale ? 0.27 : 0.2); tr(0, up - H * (S.whale ? 0.1 : 0.12), 0); if (up) rz(mv ? 0.5 * hit : Math.cos(clock * 2.4 + (e._id3 || 0)) * 0.35);
        put('ball', L * 0.06, 0, 0, L * 0.72, H, W, S.c); put('ball', L * 0.08, -H * 0.13, 0, L * 0.66, H * 0.82, W * 0.93, S.b); limb('cone', L * 0.3, 0, 0, L * 0.54, H * 0.02, 0, H * 0.72, W * 0.78, S.c); push(); tr(-L * 0.24, 0, 0); ry(sw); limb('cone', L * 0.06, 0, 0, -L * 0.3, H * 0.05, 0, H * 0.66, W * 0.62, S.c); tr(-L * 0.28, H * 0.05, 0); ry(sw); if (S.beak || S.whale) for (const z of [-1, 1]) limb('spike', 2, 0, z, -L * 0.1, 0, z * L * 0.14, L * 0.03, L * 0.1, S.c); else { limb('spike', 2, 0, 0, -L * 0.13, L * 0.17, 0, L * 0.1, 1.8, S.c); limb('spike', 2, 0, 0, -L * 0.07, -L * 0.1, 0, L * 0.08, 1.6, S.c); } pop();
        limb('spike', L * 0.06, H * 0.36, 0, -L * 0.05, H * (S.whale ? 0.72 : 1.05), 0, L * (S.whale ? 0.09 : 0.15), 2, S.c); for (const z of [-1, 1]) { limb('spike', L * 0.14, -H * 0.12, z * W * 0.36, -L * 0.02, -H * 0.4, z * (W * 0.5 + L * (S.whale ? 0.28 : 0.15)), L * 0.03, L * 0.12, S.c); put('box', L * 0.4, H * 0.1, z * W * 0.24, 1.6, 1.6, 1.2, '#0b0c0e'); }
        if (S.hammer) put('box', L * 0.5, 0, 0, L * 0.09, H * 0.3, L * 0.34, S.c); if (S.beak) limb('cone', L * 0.44, -0.6, 0, L * 0.64, -0.8, 0, 3, 3, S.c); if (S.s) for (let i = 0; i < 4; i++) put('box', L * (0.16 - i * 0.12), H * 0.28, 0, L * 0.03, H * 0.42, W * 0.8, S.s); if (hit > 0.1 && !S.whale) { put('box', L * 0.42, -H * 0.26, 0, L * 0.12, H * 0.2, W * 0.4, '#7f1d1d'); for (let i = 0; i < 3; i++) put('spike', L * (0.38 + i * 0.04), -H * 0.18, W * 0.12, 1.4, -2.6, 1.2, '#ffffff'); }
        if (S.whale && Math.sin(clock * 1.3 + (e._id3 || 0)) > 0.75) for (let i = 0; i < 5; i++) put('lump', L * 0.24 + Math.cos(i * 2.2) * 3, H * 0.6 + 5 + i * 5, Math.sin(i * 2.2) * 3, 5, 6, 5, '#e6f4fa');
    } else if (sp === 'seaturtle' || sp === 'longneck') {
        const sea = sp === 'seaturtle', c = sea ? '#5b8046' : '#4a3f31', s = sea ? '#9db07a' : '#75695a', k2 = sea ? 1.25 : 0.95, fl = Math.sin(ph) * (mvg ? 0.5 : 0.1); sc(k2); put('dome', 0, 3, 0, 20, 14, 16, c); put('drum', 0, 3, 0, 20.6, 2, 16.6, s); for (const [x, z] of [[4, 0], [-4, 0], [0, 4.4], [0, -4.4]]) put('lump', x, 8.4 - Math.abs(z) * 0.4, z, 5.4, 2.4, 4.6, sea ? '#7ba35e' : '#5f5140'); for (const z of [-1, 1]) { limb('box', 6, 3, z * 6, 5 - fl * 8, 1.6, z * (sea ? 17 : 11), 1.4, 5, s); limb('box', -7, 3, z * 5.6, -10 + fl * 4, 1.4, z * 10, 1.4, 3.6, s); } limb('cyl', 8, 4, 0, sea ? 13 : 17, 6.4, 0, sea ? 3.8 : 2.8, sea ? 3.8 : 2.8, s); put('ball', sea ? 14.6 : 18.6, 7, 0, 6.2, 5, 5, s); for (const z of [-1, 1]) put('box', sea ? 16.4 : 20.4, 7.9, z * 1.9, 0.9, 1, 0.8, '#0c0c0c');
    } else if (sp === 'mudcrab' || sp === 'blueswimmer') {
        const mud = sp === 'mudcrab', c = mud ? '#5c6236' : '#2f6df0', d = mud ? '#7d5230' : '#4c94ff'; if (!mud) sc(0.8); for (const z of [-1, 1]) for (let i = 0; i < 3; i++) { const a = mvg ? Math.sin(ph * 1.6 + i * 1.7 + z) * 1.6 : 0; limb('box', -4 + i * 3.6, 5, z * 7, -6 + i * 5 + a, 7, z * 11.4, 1.3, 1.3, d); limb('spike', -6 + i * 5 + a, 7, z * 11.4, -7 + i * 6 + a, 0.3, z * 14.6, 1.3, 1.3, d); } put('ball', 0, 5.4, 0, 14, 7, 20, c); put('box', 5.4, 5.6, 0, 2, 2, 11, mud ? '#7a8048' : '#e0f2fe'); for (const z of [-1, 1]) { limb('box', 5, 5.6, z * 8, 10, 7, z * 10, 2.4, 2.4, d); push(); tr(12 + hit * 5, 7.4, z * 8.6); put('ball', 0, 0, 0, 8.6, 6, 5, d); limb('spike', 3, 1.4, 0, 9, 1 + hit * 2, -z * 1.6, 2.2, 2.2, mud ? '#efe2c4' : '#f2f8ff'); limb('spike', 3, -1, 0, 8.4, -1.4, -z * 1.6, 1.8, 1.8, mud ? '#efe2c4' : '#f2f8ff'); pop(); limb('box', 5.6, 7.6, z * 2.4, 6.4, 10.4, z * 2.6, 0.9, 0.9, '#101010'); }
    } else if (sp === 'lobster') {
        for (let i = 0; i < 4; i++) put('ball', -5 - i * 4, 4 - i * 0.4, 0, 6, 5 - i * 0.6, 7 - i * 0.9, i % 2 ? '#d0602e' : '#b4441b'); put('box', -21, 2.4, 0, 5, 1.2, 8, '#d0602e'); put('ball', 2, 4.6, 0, 13, 6.4, 8, '#b4441b'); for (const z of [-1, 1]) { limb('box', 7, 6, z * 2, 22, 13, z * 9, 0.7, 0.7, '#e8a13c'); for (let i = 0; i < 4; i++) limb('spike', -3 + i * 3, 3.6, z * 3, -5 + i * 4 + (mvg ? Math.sin(ph * 1.6 + i) * 1.6 : 0), 0.3, z * 9, 1.1, 1.1, '#d0602e'); put('box', 8, 6.6, z * 1.8, 1, 1.2, 0.9, '#111111'); }
    } else if (sp === 'octopus' || sp === 'blueringed') {
        const blue = sp === 'blueringed', c = blue ? '#d8b354' : '#c65f33', d = blue ? '#e8cc7c' : '#dd8052'; sc(blue ? 0.72 : 1); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.2, w = Math.sin(clock * 3 + i * 1.3) * 2 + (mvg ? Math.sin(ph + i) * 2 : 0), r1 = 8, r2 = 15 + hit * 7; limb('taper', Math.cos(a) * r1, 2.2, Math.sin(a) * r1, Math.cos(a) * 3, 7, Math.sin(a) * 3, 3.6, 3.6, c); limb('spike', Math.cos(a) * r1, 2.2, Math.sin(a) * r1, Math.cos(a + 0.2) * r2, 2.4 + w * 0.6, Math.sin(a + 0.2) * r2, 2.8, 2.8, d); } put('ball', -2, 14, 0, 12, 15, 11, c); put('ball', 1.4, 8.4, 0, 10, 8, 10, d); for (const z of [-1, 1]) { put('ball', 5.4, 9.6, z * 3, 3, 3.4, 2.8, '#fbf6e2'); put('box', 6.8, 9.6, z * 3.2, 0.8, 1.2, 1.8, '#111111'); } if (blue) for (const [x, u, z] of [[-1, 20, 3], [-6, 15, 3.6], [2, 15, 4.6], [2, 15, -4.6], [-6, 15, -3.6], [-1, 20, -3]]) put('lump', x, u, z, 2.8, 2.8, 2.8, '#2f8bff');
    }
    pop(); return k;
}

/* ============================================================================
   6. MACHINES, BOATS, GIANTS AND BUILDINGS
   ============================================================================ */
const wheel = (x, y, z, r, a, col = '#4a3018') => { push(); tr(x, y, z); rz(-a); put('hoop', 0, 0, 0, r * 2.1, r * 2.1, r * 4, col); for (let i = 0; i < 2; i++) { const q = i * Math.PI / 2; limb('box', -Math.cos(q) * r * 0.9, -Math.sin(q) * r * 0.9, 0, Math.cos(q) * r * 0.9, Math.sin(q) * r * 0.9, 0, 1.2, 1.2, col); } put('lump', 0, 0, 0, 2.8, 2.8, 2.8, '#c9a24a'); pop(); };
const rider = (x, y, z, coat, hat) => { put('trap', x, y + 5, z, 4, 8, 6, coat); put('ball', x, y + 11.6, z, 4.8, 5.2, 4.6, '#e0b48a'); put('dome', x, y + 12, z, 5.8, 6, 5.6, hat); for (const q of [-1, 1]) limb('box', x, y + 8, z + q * 3.2, x + 4.4, y + 5, z + q * 2, 1.7, 1.7, coat); };
const muzzle = (x, y, z, s) => on(Glow, () => { put('lump', x, y, z, s, s, s, '#ffb347'); put('lump', x, y, z, s * 1.7, s * 1.7, s * 1.7, '#7a3a10'); });
function vehicle(e, y) {
    const k = 1.12, fire = (e.attackAnim || 0) > 0.5, roll = e.isMoving ? clock * 7 : 0, hit = e.attackAnim > 0 ? Math.sin(e.attackAnim * Math.PI) : 0, r = clock * 38; push(); tr(e.pos.x, y, e.pos.y); ry(e._a3); sc(k);
    switch (e.vehicle) {
        case 'tank': { for (const z of [-1, 1]) { put('box', 0, 5, z * 11.5, 54, 8, 7, '#24272c'); put('box', 0, 9.6, z * 11.5, 57, 1.6, 8, '#565f2b'); for (let i = 0; i < 5; i++) put('cyl', -20 + i * 10, 4.6, z * 15.2, 8, 1, 8, '#4a4f56'); for (let i = 0; i < 5; i++) { push(); tr(-20 + i * 10, 4.6, z * 15.2); rx(Math.PI / 2); put('drum', 0, 0, 0, 7.6, 1.2, 7.6, '#5a6068'); pop(); } } put('trap', -1, 11, 0, 50, 8, 20, '#5d672f'); put('box', 22, 12, 0, 10, 4, 18, '#6d7838');
            const t = e.currentTarget && !e.currentTarget.isDead ? Math.atan2(e.currentTarget.pos.y - e.pos.y, e.currentTarget.pos.x - e.pos.x) : (e.turret === undefined ? e._a3 : e.turret); e.turret = t; push(); ry(t - e._a3); put('trap', -2, 19, 0, 25, -9, 20, '#6d7838'); put('drum', -5, 24.6, -3, 8, 3, 8, '#4f5828'); const b = fire ? 4 : 0; limb('cyl', 9 - b, 19.6, 0, 37 - b, 20.4, 0, 3.4, 3.4, '#3a4019'); limb('cyl', 34 - b, 20.3, 0, 39 - b, 20.5, 0, 4.8, 4.8, '#2c3114'); limb('box', -10, 24, 6, -13, 42, 6, 0.6, 0.6, '#1b1d14'); if (fire) muzzle(43, 20.6, 0, 11); pop(); break; }
        case 'heli': { tr(0, Math.sin(clock * 4) * 2, 0); rz(-0.09); put('ball', 0, 0, 0, 34, 16, 14, '#4d5640'); put('ball', 10, 1.6, 0, 15, 11.6, 11, '#8ec7f0'); limb('taper', -12, 1, 0, -38, 5, 0, 7, 5, '#4d5640'); limb('spike', -36, 4, 0, -41, 16, 0, 7, 1.4, '#3a4231'); put('box', -37, 5, 0, 5, 1, 14, '#3a4231'); push(); tr(-39, 13, 1.6); rz(r); put('box', 0, 0, 0, 13, 1, 0.6, '#1d1f1a'); pop(); for (const z of [-1, 1]) { limb('box', -10, -10, z * 7, 14, -10, z * 7, 1.2, 1.2, '#1f221b'); for (const x of [-5, 7]) limb('box', x, -10, z * 7, x, -4, z * 4, 1, 1, '#1f221b'); limb('cyl', -4, -3, z * 11, 8, -3, z * 11, 4, 4, '#2c3126'); put('box', 0, -1.4, z * 8, 5, 1, 7, '#3a4231'); } put('cyl', 0, 10, 0, 2.6, 6, 2.6, '#1f221b'); push(); tr(0, 13, 0); ry(r); for (const a of [0, Math.PI / 2]) { push(); ry(a); put('box', 0, 0, 0, 66, 0.7, 3, '#22251f'); pop(); } pop(); limb('cyl', 14, -6, 0, 23, -7, 0, 2, 2, '#1b1d18'); if (fire) muzzle(26, -7, 0, 6); break; }
        case 'jet': { limb('cone', -8, 0, 0, 40, 0, 0, 8, 11, '#77808c'); put('box', -10, 0, 0, 34, 6.4, 11, '#6b7480'); put('ball', 10, 3.6, 0, 16, 6, 6, '#e8b54a'); for (const z of [-1, 1]) { limb('trap', -8, 0, z * 32, -4, 0, z * 4, 1.4, 22, '#5d6672'); limb('box', -24, 1, z * 5, -30, 14, z * 9, 9, 1.2, '#5d6672'); limb('box', -26, 0, z * 5, -30, 0, z * 17, 1.2, 9, '#5d6672'); limb('cyl', -24, 0, z * 3.4, -30, 0, z * 3.4, 5.4, 5.4, '#2c3138'); on(Glow, () => limb('cone', -29, 0, z * 3.4, -44 - Math.random() * 9, 0, z * 3.4, 5, 5, '#ff9a3c')); } break; }
        case 'mammoth': { const st = e.isMoving ? clock * 5 : 0, c = '#7a4d28', d = '#5e3a1c'; for (const [x, z, p] of [[17, 9, 0], [17, -9, 3], [-17, 9, 3], [-17, -9, 0]]) { const a = Math.sin(st + p) * 0.3 * (e.isMoving ? 1 : 0); limb('taper', x + Math.sin(a) * 14, 1, z, x, 27, z, 12, 12, d); put('drum', x + Math.sin(a) * 14, 1.4, z, 11, 2.8, 11, '#4a2f17'); } put('ball', 0, 34, 0, 58, 36, 33, c); put('ball', 6, 45, 0, 34, 24, 27, '#8a5a31'); for (let i = 0; i < 9; i++) for (const z of [-1, 1]) limb('spike', -22 + i * 5.4, 28, z * 14, -23 + i * 5.4, 12, z * 14.5, 6, 3, i % 2 ? c : d); put('ball', 32, 46, 0, 24, 28, 23, c); put('ball', 30, 58, 0, 16, 13, 14, '#8a5a31'); let q = [42, 42, 0]; for (let i = 1; i < 5; i++) { const n = [42 + i * 2.4 + hit * i * 3, 42 - i * 8.4 + hit * i * 5, 0]; limb('cyl', ...q, ...n, 8 - i, 8 - i, d); q = n; } for (const z of [-1, 1]) { limb('cyl', 38, 36, z * 7, 52, 26, z * 10, 4, 4, '#f5ecd6'); limb('cyl', 52, 26, z * 10, 63, 32 + hit * 7, z * 9, 3.4, 3.4, '#f5ecd6'); limb('spike', 63, 32 + hit * 7, z * 9, 65, 44 + hit * 9, z * 5, 2.8, 2.8, '#f5ecd6'); put('box', 41, 51, z * 9, 2, 2, 1.6, '#0e0b09'); put('box', 27, 48, z * 13.5, 9, 13, 1.8, d); } break; }
        case 'sabretooth': tr(hit * 7, hit * 8, 0); quad(QUADS.sabretooth, e, hit, hit ? 'bite' : null); break;
        case 'chariot': { for (const [z, c] of [[-6, '#7c4a24'], [6, '#5b3418']]) { push(); tr(22, 0, z); quad(Object.assign({}, QUADS.horse, { c }), e, 0, null); pop(); } limb('cyl', -8, 9, 0, 16, 14, 0, 1.8, 1.8, '#3b2a1a'); put('box', -16, 9, 0, 20, 2, 18, '#8a4a16'); put('box', -7, 16, 0, 2, 13, 18, '#c96a12'); for (const z of [-1, 1]) { put('box', -15, 14, z * 8.6, 16, 10, 1.6, '#c96a12'); put('box', -14, 19.6, z * 8.6, 18, 1.8, 2, '#f0b13c'); wheel(-16, 8, z * 11.4, 8, roll, '#3b2a1a'); } rider(-18, 10, -4, '#a16207', '#ca8a04'); rider(-13, 10, 4, '#7c2d12', '#ca8a04'); limb('cyl', -14, 20, 7, 12 + hit * 12, 25, 7, 1.2, 1.2, WOOD); limb('spike', 12 + hit * 12, 25, 7, 19 + hit * 12, 26, 7, 2.6, 1.4, STEEL); break; }
        case 'catapult': case 'trebuchet': { const tre = e.vehicle === 'trebuchet', q = tre ? 1.55 : 1, sw = fire ? 1 : clamp((e.attackAnim || 0) * 2, 0, 1); for (const z of [-1, 1]) { put('box', 0, 8, z * 9, 46 * q, 4, 3.4, '#8a5630'); for (const x of [-1, 1]) { limb('box', x * 13 * q, 8, z * 9, 0, 31 * q, z * 9, 3, 3, '#6b3f1e'); wheel(x * 17 * q, 5.6, z * 13, 6, roll); } } limb('cyl', 0, 30 * q, -11, 0, 30 * q, 11, 3.4, 3.4, '#4a2c14'); for (const x of [-1, 1]) put('box', x * 17 * q, 8, 0, 3.4, 3.4, 20, '#6b3f1e'); push(); tr(0, 30 * q, 0); rz((tre ? 3.6 : 2.7) - sw * (tre ? 2.2 : 1.5)); limb('taper', -14 * q, 0, 0, 30 * q, 0, 0, 3.6, 3.6, '#a8733c'); if (tre) put('box', -15 * q, -3, 0, 12, 13, 13, '#5b6068'); if (!fire) put('lump', 30 * q, 4, 0, 9, 9, 9, '#8b8680'); else put('dome', 30 * q, 0, 0, 9, -6, 9, '#6b3f1e'); pop(); rider(-28 * q, 0, 0, '#7f1d1d', '#6b7280'); break; }
        case 'cannon': { const b = fire ? 4 : 0; limb('box', -26, 3, 0, 4, 11, 0, 5, 6, '#7a4d28'); push(); tr(-b, 13, 0); rz(0.14); limb('taper', 28, 0, 0, -9, 0, 0, 10, 10, '#2b3340'); limb('drum', 25, 0, 0, 29, 0, 0, 9, 9, '#3d4756'); put('ball', -10, 0, 0, 9, 9, 9, '#2b3340'); if (fire) muzzle(35, 0, 0, 13); pop(); for (const z of [-1, 1]) wheel(0, 9, z * 9, 9, roll); rider(-27, 0, 7, e.era === 6 ? '#b91c1c' : '#e7e0d0', '#111827'); break; }
        case 'coach': { for (const [z, c] of [[-6, '#7c4a24'], [6, '#33231a']]) { push(); tr(34, 0, z); quad(Object.assign({}, QUADS.horse, { c }), e, 0, null); pop(); } limb('cyl', 8, 10, 0, 30, 14, 0, 1.8, 1.8, '#3b2a1a'); put('trap', -8, 21, 0, 34, 20, 20, '#c0211f'); put('box', -8, 12.4, 0, 36, 3, 18, '#facc15'); put('box', -8, 32, 0, 38, 2, 22, '#facc15'); for (const z of [-1, 1]) { for (const x of [-15, -1]) put('box', x, 23, z * 10.2, 8, 8, 0.8, '#243248'); wheel(-18, 8, z * 12.4, 8, roll, '#3b2a1a'); wheel(4, 7, z * 12.4, 7, roll, '#3b2a1a'); } put('box', -11, 36, 0, 22, 6, 14, '#7a4312'); put('box', 11, 20, 0, 6, 3, 14, '#5b3418'); rider(12, 21, 0, '#3f3a36', '#4b5563'); if (fire) muzzle(-28, 26, 0, 7); break; }
        case 'mortar': { for (let i = 0; i < 9; i++) { const a = 0.6 + i * 0.62; put('ball', Math.cos(a) * 16, 3 + (i % 2) * 3.6, Math.sin(a) * 16, 11, 6, 8, i % 2 ? '#b8a988' : '#a69673'); } put('box', 0, 1.4, 0, 14, 2, 14, '#3d4650'); limb('cyl', -3, 3, 0, 10, 26, 0, 6, 6, '#58622d'); for (const z of [-1, 1]) limb('box', 5, 16, 0, 12, 1, z * 7, 1.4, 1.4, '#3d4650'); if (fire) muzzle(12, 30, 0, 10); rider(-9, 0, 8, '#6b6b3a', '#5b5b32'); break; }
        case 'drone': { tr(0, Math.sin(clock * 3 + (e._id3 || 0)) * 3, 0); put('box', 0, 0, 0, 14, 5, 9, '#2c3441'); put('ball', 6, -2.4, 0, 5, 5, 5, Math.floor(clock * 4) % 2 ? '#ff4b4b' : '#7f1d1d'); for (const x of [-1, 1]) for (const z of [-1, 1]) { limb('box', 0, 0.6, 0, x * 11, 2, z * 11, 1.4, 1.4, '#171b22'); push(); tr(x * 11, 4, z * 11); ry(r * x * z); put('box', 0, 0, 0, 15, 0.6, 1.8, '#8b93a0'); pop(); } if (fire) muzzle(10, -3, 0, 5); break; }
        case 'biplane': { limb('taper', -28, 1, 0, 16, 0, 0, 10, 9, '#b5761c'); put('cyl', 15, 0, 0, 7, 9, 9, '#6d4710'); put('box', 4, 8.6, 0, 13, 1.2, 62, '#e0a030'); put('box', 4, -4.6, 0, 12, 1.2, 56, '#d08f22'); for (const z of [-1, 1]) { for (const x of [0, 8]) limb('box', x, -4, z * 20, x, 8, z * 20, 1, 1, '#5b3a12'); put('drum', 4, 9.4, z * 23, 9, 0.6, 9, '#dc2626'); limb('box', 6, -5, z * 6, 5, -12, z * 7, 1, 1, '#3b2a14'); push(); tr(5, -13, z * 7); rx(Math.PI / 2); put('drum', 0, 0, 0, 7, 2, 7, '#1b1b1b'); pop(); } put('box', -26, 1.6, 0, 8, 1, 22, '#d08f22'); limb('spike', -25, 2, 0, -29, 14, 0, 9, 1.2, '#e0a030'); put('ball', -4, 7, 0, 5, 6, 5, '#7a4a20'); push(); tr(20, 0, 0); rx(r); put('box', 0, 0, 0, 1, 24, 2.6, '#4a2f10'); pop(); if (fire) muzzle(22, 5, 0, 6); break; }
        default: put('box', 0, 10, 0, 34, 16, 18, '#6b7480');
    }
    pop();
}
function canoe(b) {
    const big = b.lapis || b.carried, n = b.passengers.length || (b.state === 'out' ? 1 : 0), a = b._a3; push(); tr(b.pos.x, WATER + 1 + Math.sin(clock * 2 + b.pos.x) * 0.7, b.pos.y); ry(a); sc(big ? 1.9 : 1.25); rx(Math.sin(clock * 1.7 + b.pos.y) * 0.06);
    put('trap', 0, 1.6, 0, 40, 6, 12, '#6b4423'); for (const x of [-1, 1]) limb('spike', x * 18, 2, 0, x * 32, 7.6, 0, 6, 9, '#6b4423'); put('box', 0, 4.9, 0, 38, 0.8, 9, '#3d2814'); for (const x of [-1, 1]) put('spike', x * 31, 10, 0, 3, 7, 2, '#dc2626');
    if (b.lapis) lapis(28, {}); for (let i = 0; i < n; i++) { const x = -14 + (i % 5) * 7.4, z = n > 5 ? (i > 4 ? 2.4 : -2.4) : 0, k = Math.sin(b.paddle + i) * 4; put('trap', x, 8.6, z, 3.6, 7.4, 5, '#7a4a2a'); put('ball', x, 14.4, z, 4.2, 4.6, 4, '#7a4a2a'); put('box', x, 15.2, z, 4.6, 1, 4.4, '#dc2626'); const s = i % 2 ? 1 : -1; limb('box', x + 2, 12, z + s * 2.4, x - 2 + k, -1, s * 9.4, 0.9, 0.9, '#b8803a'); put('box', x - 2 + k, -2, s * 9.6, 2.6, 4.6, 1, '#b8803a'); } pop();
}
function transport(v) {
    push(); tr(v.pos.x, 1.2, v.pos.y); ry(v._a3); sc(1.2); const roll = v.state === 'unload' ? 0 : clock * 8;
    for (const x of [-16, 17]) for (const z of [-1, 1]) { push(); tr(x, 4.6, z * 11); rx(Math.PI / 2); ry(roll); put('cyl', 0, 0, 0, 9.4, 3.6, 9.4, '#17181c'); put('lump', 0, 0, 0, 5, 4.4, 5, '#8d95a0'); pop(); }
    if (v.kind === 'van') { put('box', -2, 14, 0, 46, 18, 22, '#f1f5f9'); put('trap', 25, 10, 0, 12, 9, 21, '#e2e8f0'); put('box', 21.4, 17.6, 0, 1, 7, 19, '#22304a'); for (let i = 0; i < 8; i++) for (const z of [-1, 1]) for (const h of [0, 1]) put('box', -21 + i * 5.6, 10 + h * 2.4, z * 11.2, 5.6, 2.4, 0.6, (i + h) % 2 ? '#1d4ed8' : '#ffffff'); const f = Math.floor(v.t * 6) % 2; put('box', 4, 24, -4.6, 5, 2.6, 8, f ? '#ff3b3b' : '#5c1414'); put('box', 4, 24, 4.6, 5, 2.6, 8, f ? '#14265c' : '#3b7bff'); on(Glow, () => put('lump', 4, 25, f ? -5 : 5, 24, 14, 24, f ? '#6b1414' : '#14306b')); }
    else { put('box', 0, 8, 0, 56, 4, 20, '#3f461b'); put('box', -8, 17, 0, 38, 14, 22, '#777d4a'); push(); tr(-8, 24, 0); sc(1, 0.5, 1); push(); rz(Math.PI / 2); put('cyl', 0, 0, 0, 22, 38, 22, '#6b7040'); pop(); pop(); for (let i = 0; i < 4; i++) for (const z of [-1, 1]) put('box', -24 + i * 10.4, 16, z * 11.2, 1.2, 15, 0.8, '#4d5130'); put('box', 20, 14, 0, 15, 12, 20, '#5b662c'); put('box', 24.6, 19.6, 0, 6.4, 7, 18, '#22304a'); put('box', 21, 24, 0, 13, 1.6, 20, '#5b662c'); }
    if (v.state === 'unload') for (const z of [-1, 1]) { push(); tr(v.kind === 'van' ? -25 : -28, 14, z * 11); ry(z * 1.1); put('box', -5, 0, 0, 10, 16, 1, v.kind === 'van' ? '#e2e8f0' : '#6b7040'); pop(); } pop();
}
const stone3 = (x, y, z, s, a) => { push(); tr(x, y, z); ry(a); rx(a * 0.7); put('box', 0, 0, 0, s, s, s, '#8d949b'); put('box', s * 0.2, s * 0.22, 0, s * 0.72, s * 0.7, s * 1.06, '#2f5bea'); put('box', -s * 0.22, -s * 0.2, 0, s * 0.5, s * 0.5, s * 1.06, '#3f74ff'); pop(); };
function lapis(H, o) {               // the old master: bald crown, long white hair and beard, orange robe over one shoulder
    const t = clock, st = o.strike || 0, th = o.throwA || 0, sk = '#7a5036', robe = '#e06a22', rd = '#b04c1c', hair = '#f2f1ec', u = H / 100, sw = o.walk || 0; push(); sc(u);
    for (const z of [-1, 1]) put('box', 3 + z * sw * 9, 2, z * 7, 13, 4, 7, '#3b2416'); put('taper', 0, 24, 0, 30, 46, 36, robe); put('taper', 0, 25, 0, 31, 46, 28, rd); put('trap', 0, 59, 0, 21, 30, 33, robe); put('box', 5, 66, 7, 13, 14, 14, sk); limb('box', 9, 75, -13, 10, 50, 13, 4, 9, rd); put('box', 0, 45, 0, 22, 4, 28, '#5b2a10');
    put('lump', 0, 71, 16, 13, 12, 12, sk); put('lump', 0, 71, -16, 14, 13, 13, robe); limb('box', 0, 71, 18, 7 + st * 6, 58 + st * 8, 21, 7, 7, sk); limb('box', 7 + st * 6, 58 + st * 8, 21, 17 + st * 20, 53 + st * 18, 16, 6, 6, sk); put('lump', 19 + st * 21, 53 + st * 19, 16, 8, 9, 7, '#8f6245'); limb('box', 0, 71, -18, 6 + th * 6, 59 + th * 17, -21, 9, 9, robe); limb('box', 6 + th * 6, 59 + th * 17, -21, 16 + th * 14, 54 + th * 34, -16, 9, 9, robe); put('lump', 18 + th * 15, 55 + th * 36, -15, 7, 7, 7, '#8f6245');
    put('box', 0, 77, 0, 8, 6, 8, sk); put('ball', 0, 87, 0, 16, 18, 15, sk); limb('trap', -5, 60, 0, -4, 90, 0, 6, 19, hair); for (const z of [-1, 1]) limb('box', -1, 90, z * 7.4, 0, 66, z * 9, 6, 4, hair); limb('spike', 7, 84, 0, 10 + Math.sin(t * 1.5), 54, 0, 9, 13, hair); put('box', 8, 82, 0, 3.4, 3, 10, hair); for (const z of [-1, 1]) { put('box', 7.4, 90.6, z * 3.2, 1.6, 1.4, 4, hair); if (!o.cry) put('box', 7.7, 88, z * 3.2, 1, 1.4, 2, '#20130b'); else put('box', 8.4, 84 - (t * 9 + z) % 5, z * 3.6, 1.2, 4, 1.4, '#9cc8ff'); } put('box', 8.6, 86, 0, 2.6, 3.6, 2.6, '#8f6245');
    if (o.halo) on(Glow, () => { push(); tr(0, 103, 0); rx(Math.PI / 2); put('hoop', 0, 0, 0, 24, 24, 12, '#ffd95a'); pop(); });
    if (!o.cry) for (let i = 0; i < 3; i++) { const a = t * 0.9 + i * TAU / 3; stone3(Math.cos(a) * 36, 62 + Math.sin(t * 2 + i) * 4, Math.sin(a) * 36, 9, a); } pop();
}
function pyjamaBoy(H, o) {           // Isaac: striped pyjamas, wild black hair, arms out in front
    const u = H / 100, A = clamp(o.anger || 0, 0, 1), sk = '#edbd97', face = A > 0.02 ? mixCol(sk, '#e2402f', A) : sk, pj = '#7aa7d9', wt = '#e6f0fa', dk = '#5b87bd', w = o.walk || 0, kick = o.kick || 0, t = clock; push(); sc(u); rx(Math.sin(t * 1.3) * 0.04);
    for (const z of [-1, 1]) { const a = z > 0 && kick ? -kick * 1.35 : z * w * 0.4; push(); tr(0, 45, z * 6); rz(-a); for (let i = 0; i < 6; i++) put('box', 0, -3.6 - i * 6.4, 0, 9.6, 6.4, 9, i % 2 ? wt : pj); put('box', 3, -43, 0, 15, 4.6, 8, sk); pop(); }
    for (let i = 0; i < 6; i++) put('box', 0, 48 + i * 6, 0, 13 + i * 0.5, 6, 23 + i, i % 2 ? wt : pj); put('box', 6.8, 65, 0, 1.4, 32, 2.6, dk); for (let i = 0; i < 4; i++) put('lump', 7.8, 54 + i * 7, 0, 1.6, 2, 2, '#ffffff'); put('box', 0, 45.6, 0, 14, 2.6, 24, dk);
    for (const z of [-1, 1]) { const y = 76 + Math.sin(t * 2 + z) * 1.2 - 2; for (let i = 0; i < 4; i++) limb('box', i * 6, y - i * 0.7, z * 13, 6 + i * 6, y - 0.7 - i * 0.7, z * 12.6, 7.4, 7.4, i % 2 ? wt : pj); put('lump', 28, y - 5, z * 12, 7, 6 , 5.6, sk); put('box', 27, y - 3, z * 12, 7, 5, 5.4, sk); }
    put('box', 0, 81, 0, 6, 5, 6, sk); put('ball', 0, 91, 0, 19, 20, 19, face); for (const z of [-1, 1]) put('lump', 0, 90, z * 9.6, 4, 5, 3, face); const hc = '#141416'; put('dome', -0.8, 91.5, 0, 21, 25, 21.4, hc); put('box', -7.4, 88, 0, 6, 14, 18, hc); for (let i = 0; i < 6; i++) limb('spike', 6, 99, -8 + i * 3.2, 10.4, 92.6 - (i % 3) * 1.4 - i * 0.3, -9 + i * 3.4, 4.6, 4.6, hc); for (let i = 0; i < 9; i++) { const a = i * 2.4, d = 3 + (i % 3) * 2.6; limb('spike', Math.cos(a) * d, 99, Math.sin(a) * d, Math.cos(a) * d * 2.1, 109 + (i % 2) * 3, Math.sin(a) * d * 2.1, 5, 5, hc); }
    for (const z of [-1, 1]) { put('box', 9.4, 90.4, z * 3.8, 0.9, A > 0.4 ? 1.9 : 0.8, 3.2, '#1c1410'); if (A > 0.3) limb('box', 9.8, 92.4, z * 1.6, 9.8, 94, z * 5.6, 1, 1.2, '#1c1410'); } put('lump', 9.8, 87.6, 0, 3, 2.6, 3, face); put('box', 9.2, 84, 0, 1.2, 1.2 + 2.2 * (o.mouth || 0), 4.6, '#d07a78'); pop();
}
function hut(b, y) {
    const mine = b.isPlayer, r = 35, wall = mine ? '#8f6a45' : '#6b4b33', band = mine ? '#2f74f0' : '#b32020'; push(); tr(b.pos.x, y, b.pos.y);
    const lv = mine ? baseLevel : 1;
    push(); ry(Math.PI / 4); put('drum', 0, 1.6, 0, r * 2.5, 4, r * 2.5, '#6d5236'); put('drum', 0, 17, 0, r * 1.9, 32, r * 1.9, wall); put('drum', 0, 20, 0, r * 1.94, 5, r * 1.94, band); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + 0.26; limb('box', Math.cos(a) * r * 0.97, 2, Math.sin(a) * r * 0.97, Math.cos(a) * r * 0.97, 34, Math.sin(a) * r * 0.97, 3.4, 3.4, '#4c3220'); }
    put('box', r * 0.95, 13, 0, 5, 25, 17, '#150d08'); put('box', r * 0.98, 26.6, 0, 6, 3.6, 22, '#4c3220'); on(Glow, () => put('box', r * 1.02, 12, 0, 1, 20, 12, '#5a2c08'));
    put('roof', 0, 54, 0, r * 2.9, 46, r * 2.9, '#bd9449'); put('roof', 0, 63, 0, r * 2.05, 40, r * 2.05, '#cda556'); put('roof', 0, 72, 0, r * 1.2, 30, r * 1.2, '#dab567'); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; limb('spike', Math.cos(a) * r * 1.38, 33.4, Math.sin(a) * r * 1.38, Math.cos(a) * r * 1.3, 25, Math.sin(a) * r * 1.3, 11, 5, i % 2 ? '#a57f3a' : '#b98f45'); }
    for (const z of [-1, 1]) { push(); tr(r * 0.75, 0, z * (r + 17)); for (let i = 0; i < 4; i++) put('cyl', 0, 7 + i * 13, 0, 8.4 - (i % 2), 13, 8.4 - (i % 2), i % 2 ? band : '#6b4526'); if (mine) { for (let i = 0; i < 4; i++) put('box', -3 - i * 5, 50 + Math.sin(clock * 4 - i) * 1.2, z * 0.2 + Math.sin(clock * 5 - i * 0.9) * i * 0.7, 5.2, 11 - i * 2, 0.9, i % 2 ? '#60a5fa' : '#2f74f0'); } else { put('ball', 0, 58, 0, 12, 12, 11, '#efe5cd'); for (const q of [-1, 1]) put('box', 5.6, 59, q * 2.6, 1.4, 3, 2.8, '#1a0f08'); limb('spike', 0, 62, 5, 0, 72, 9, 3, 3, '#efe5cd'); limb('spike', 0, 62, -5, 0, 72, -9, 3, 3, '#efe5cd'); } pop(); }
    if (lv >= 2) for (let i = 0; i < 18; i++) { const a = i / 18 * TAU + 0.17; if (Math.abs(angDiff(a, 0)) < 0.3) continue; push(); tr(Math.cos(a) * r * 1.85, 0, Math.sin(a) * r * 1.85); ry(a); put('lump', 0, 4, 0, 13, 13, 19, i % 2 ? '#9a958b' : '#837e75'); if (lv >= 3) { put('cyl', 0, 15, 0, 5, 24, 5, '#7a5230'); put('spike', 0, 30, 0, 5.4, 7, 5.4, '#facc15'); } pop(); }
    if (lv >= 4) for (const a of [2.2, -2.2, 3.14]) { push(); ry(a); put('cyl', r * 1.6, 34, 0, 3, 68, 3, '#5b3a1e'); put('box', r * 1.6, 54, 7, 1, 22, 13, '#2f74f0'); put('lump', r * 1.6, 54, 7, 2, 9, 7, '#facc15'); pop(); }
    pop();
    if (lv >= 5) on(Glow, () => put('ball', 0, 20, 0, r * 5, r * 4.4, r * 5, [0.02, 0.07 + 0.02 * Math.sin(clock * 2), 0.16]));
    push(); tr(0, 91, 0); ry(b.wormRot); worm3(0.85); pop(); pop();
}
function worm3(k) { let q = null; for (let i = 0; i <= 9; i++) { const n = [(-15 + i * 3.4) * k, (5 + Math.sin(i * 0.95 + clock * 3) * 5) * k, Math.cos(i * 0.95 + clock * 3) * 4 * k]; if (q) limb('cyl', ...q, ...n, (4 + (i < 9 ? 1.6 : 0.6)) * k, (4 + (i < 9 ? 1.6 : 0.6)) * k, i % 2 ? '#22c55e' : '#4ade80'); q = n; } put('ball', q[0] + 2 * k, q[1] + k, q[2], 8 * k, 7.4 * k, 7.6 * k, '#4ade80'); for (const z of [-1, 1]) put('box', q[0] + 5 * k, q[1] + 2.4 * k, q[2] + z * 2.4 * k, 1.4 * k, 2 * k, 1.6 * k, '#0b2413'); }
function tower(b, y, ghost) {
    const mine = b.isPlayer, c = mine ? '#2f74f0' : '#c02424'; push(); tr(b.pos.x, y, b.pos.y);
    if (b.type === 'wall') { ry(Math.PI / 4); for (let i = 0; i < 6; i++) { const h = 28 + (i * 7 % 5); put('cyl', 0, h / 2, -20 + i * 8, 7.6, h, 7.6, i % 2 ? '#7a5130' : '#94673c'); put('cone', 0, h + 4, -20 + i * 8, 7.6, 8, 7.6, i % 2 ? '#a5774a' : '#b98a58'); } for (const h of [9, 21]) put('box', 3.6, h, 0, 1.6, 2.4, 48, '#c8a46a'); put('box', 4.4, 16, 0, 1, 13, 10, c); pop(); return; }
    const top = 46, C = ['#b0954a', '#94793a']; for (const x of [-1, 1]) for (const z of [-1, 1]) limb('cyl', x * 16, -1, z * 16, x * 11, top, z * 11, 4, 4, C[0]);
    for (const [x0, z0, x1, z1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { limb('cyl', x0 * 15, 8, z0 * 15, x1 * 12, 38, z1 * 12, 2, 2, C[1]); limb('cyl', x1 * 15, 8, z1 * 15, x0 * 12, 38, z0 * 12, 2, 2, C[1]); limb('box', x0 * 14, 23, z0 * 14, x1 * 14, 23, z1 * 14, 2.4, 2.4, C[0]); }
    put('box', 0, top, 0, 34, 3, 34, '#7a5529'); for (const [x, z, w, d] of [[15.6, 0, 2, 33], [-15.6, 0, 2, 33], [0, 15.6, 33, 2], [0, -15.6, 33, 2]]) { put('box', x, top + 7, z, w, 9, d, '#94693b'); put('box', x * 1.05, top + 7, z * 1.05, w === 2 ? 1 : 12, 7, d === 2 ? 1 : 12, c); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) put('cyl', x * 13.6, top + 17, z * 13.6, 2.4, 32, 2.4, C[1]); push(); ry(Math.PI / 4); put('spike', 0, top + 42, 0, 58, 20, 58, '#c39a4c'); put('spike', 0, top + 47, 0, 38, 16, 38, '#d6b062'); pop(); put('cyl', 0, top + 58, 0, 1.6, 16, 1.6, '#5b3a1e'); put('box', -5, top + 62, Math.sin(clock * 4) * 0.7, 10, 7, 0.9, c);
    if (!ghost) { const A = b._arch || (b._arch = { pos: { x: 0, y: 0 }, radius: 8, type: mine ? 'friendly' : 'hunter', weapon: 'bow', walkPhase: 0, isMoving: false, look: mine ? null : { skin: '#7a4a2a', dark: '#4f2f19', paint: '#dc2626', cloth: '#7c5a35' }, attackSpeed: 1 }); A._a3 = b.angle; A.attackAnim = b.shotAnim || 0; A.attackCooldown = Math.max(0, b.cooldown); A.currentTarget = { isDead: false }; human(A, top + 1.5); } pop();
}
function timeGate(t) { push(); tr(t.x, 1, t.y); put('drum', 0, 3, 0, 84, 6, 84, '#3b475a'); put('drum', 0, 7, 0, 66, 4, 66, '#64748b'); for (let k = 0; k < 3; k++) { push(); tr(0, 48, 0); ry(clock * (k % 2 ? 1.1 : -0.8) + k); rx(k * 0.5); put('hoop', 0, 0, 0, 82 - k * 15, 82 - k * 15, 60, ['#7dd3fc', '#38bdf8', '#e0f2fe'][k]); pop(); } on(Glow, () => { put('ball', 0, 48, 0, 46 + Math.sin(clock * 5) * 5, 46, 46, '#1b6fa8'); put('ball', 0, 48, 0, 26, 26, 26, '#bfe9ff'); }); pop(); }
function sizzle() {
    push(); tr(SIZZLE_STAND.x, 1, SIZZLE_STAND.y); for (const x of [-16, 16]) for (const z of [-6, 6]) put('cyl', x, 6, z, 1.4, 12, 1.4, '#4b5563'); put('box', 0, 12.4, 0, 38, 1.8, 17, '#d1d5db'); put('box', -3, 13.8, 0, 26, 1.4, 13, '#2a2a2e'); for (let i = 0; i < 6; i++) limb('cyl', -13 + i * 4, 15.2, -4.4, -13 + i * 4, 15.2, 4.4, 2.4, 2.4, i % 2 ? '#8f3a18' : '#a84a22'); for (let i = 0; i < 4; i++) put('box', 14, 14.4 + i * 1.5, 0, 6, 1.4, 8, '#f0dcb0');
    put('cyl', 22, 26, 6, 1.6, 52, 1.6, '#e5e7eb'); push(); tr(22, 54, 6); put('roof', 0, 0, 0, 66, 15, 66, '#0f7a70'); put('roof', 0, 2.2, 0, 34, 12, 34, '#f4f4f0'); pop(); put('trap', -2, 10, -17, 5, 11, 7, '#0b5d33'); put('ball', -2, 18.6, -17, 5.4, 6, 5.2, '#e0b48a'); put('dome', -2, 19.4, -17, 6.2, 6, 6, '#d71920'); push(); tr(-28, 8, 12); rz(0.2); put('box', 0, 0, 0, 1.4, 17, 14, '#1f2937'); pop();
    push(); tr(0, 76 + Math.sin(clock * 3) * 3, 0); ry(clock * 1.2); limb('cyl', -11, 0, 0, 11, 0, 0, 7, 7, '#a84a22'); for (const z of [-1, 1]) limb('box', -9, -1.4, z * 3.4, 9, -1.4, z * 3.4, 9, 3, '#f0dcb0'); pop(); pop();
}
function pickup3(p) { push(); tr(p.pos.x, 11 + Math.sin(clock * 5 + p.pos.x) * 2, p.pos.y); ry(clock * 1.5); if (p.kind === 'dimsim') { put('box', 0, -3, 0, 22, 2, 15, '#fbfbf7'); for (const [x, z] of [[-5, -3], [5, -3], [0, 4]]) { put('ball', x, 1, z, 9, 8, 8, '#d99a4a'); put('lump', x, 4.6, z, 4, 3, 4, '#edbf7c'); } } else { put('trap', 0, 0, 0, 17, 13, 15, '#fbfbf7'); put('box', 7.6, 0, 0, 2.4, 7, 6, '#dc2626'); put('ball', 0, 6.4, 0, 14, 6, 12, '#ffd83d'); for (let i = 0; i < 6; i++) put('box', Math.cos(i) * 4, 9, Math.sin(i * 1.9) * 4, 2, 1.6, 2, ['#16a34a', '#f97316', '#dc2626'][i % 3]); } on(Glow, () => put('lump', 0, 2, 0, 38, 30, 38, '#33240a')); pop(); }

/* ============================================================================
   7. CAMERA: spin, tip and zoom around the King. The game keeps asking toIso and
   fromIso where things are on screen; in 3D those answer through this camera.
   ============================================================================ */
const FOV = 35, TANF = Math.tan(FOV * Math.PI / 360), PITCH0 = 0.72, PITCH_MIN = 0.2, PITCH_MAX = 1.3, ZOOM_MIN = 0.42, ZOOM_MAX = 2.1;
const view = { yaw: 0, yawT: 0, pitch: PITCH0, pitchT: PITCH0, zoom: 1, zoomT: 1, giant: 1, gh: 0, vel: 0 };
const P = new Float64Array(16), eye = new T3.Vector3(), fwd = new T3.Vector3(), rgt = new T3.Vector3(), upv = new T3.Vector3(), aimAt = new T3.Vector3(), PV = new T3.Matrix4();
let focal = 1, camReady = false, flat2d = 0, joyCall = false, active = false;
const LIVE = new Set(['playing', 'paused', 'quiz', 'transitioning', 'gameover', 'victory']);
const in3D = () => active && camReady && !flat2d && LIVE.has(gameState) && gfxMode === 'ultra';
const isPhone = () => document.body.classList.contains('phone'), isTablet = () => document.body.classList.contains('tablet');
// how far back the camera sits by default: small screens see more of the field, big monitors come a little closer
const roomy = () => { const s = Math.min(viewW, viewH); return isPhone() ? 1.35 : s < 700 ? 1.15 : s < 950 ? 1 : 0.88; };
const eyeAt = (yaw, pitch, out) => { const D = viewH / (2 * Math.SQRT2 * TANF) * 1.1 * view.zoom * view.giant * roomy(), a = yaw + Math.PI / 4, cp = Math.cos(pitch); out.set(aimAt.x + D * cp * Math.sin(a), aimAt.y + D * Math.sin(pitch), aimAt.z + D * cp * Math.cos(a)); const floor = heightAt(out.x, out.z) + 26; if (out.y < floor) out.y = floor; return out; };
function placeCamera(dt) {
    const k = calm ? 1 : 1 - Math.exp(-dt * 11);
    view.yaw += (view.yawT - view.yaw) * k; view.pitch += (view.pitchT - view.pitch) * k; view.zoom += (view.zoomT - view.zoom) * k;
    const giant = [isaac, ...entities.filter(e => e.lapis)].find(g => g && !g.isDead && player && g.pos.distanceTo(player.pos) < 700), gz = giant ? (giant.isaac ? 1.55 : 1.15) : 1; view.giant += (gz - view.giant) * Math.min(1, dt * 2);
    const g = standAt(camera.x, camera.y); view.gh += (Math.max(-6, g) - view.gh) * Math.min(1, dt * 5 + 0.02);
    aimAt.set(camera.x, view.gh + 4, camera.y); eyeAt(view.yaw, view.pitch, eye);
    cam3.position.copy(eye); cam3.up.set(0, 1, 0); cam3.lookAt(aimAt); cam3.updateMatrixWorld(); cam3.updateProjectionMatrix(); PV.multiplyMatrices(cam3.projectionMatrix, cam3.matrixWorldInverse); P.set(PV.elements);
    const E = cam3.matrixWorld.elements; rgt.set(E[0], E[1], E[2]); upv.set(E[4], E[5], E[6]); fwd.set(-E[8], -E[9], -E[10]); focal = viewH / 2 / TANF; camReady = true;
}
const _p = { x: 0, y: 0, k: 1, ok: true };       // pixels from the middle of the view; k = pixels per unit at that depth
function proj(x, h, y, o = _p) { const w = P[3] * x + P[7] * h + P[11] * y + P[15]; if (w < 14) { o.x = 1e5; o.y = 1e5; o.k = 0; o.ok = false; return o; } o.x = (P[0] * x + P[4] * h + P[8] * y + P[12]) / w * viewW / 2; o.y = -(P[1] * x + P[5] * h + P[9] * y + P[13]) / w * viewH / 2; o.k = focal / w; o.ok = true; return o; }
function seen(x, h, y, r) { const p = proj(x, h, y); return p.ok && Math.abs(p.x) < viewW / 2 + r * p.k && Math.abs(p.y) < viewH / 2 + r * p.k; }
function unproject(sx, sy) {         // follow the line of sight to the first ground it meets
    const dx = fwd.x + rgt.x * sx / focal - upv.x * sy / focal, dy = fwd.y + rgt.y * sx / focal - upv.y * sy / focal, dz = fwd.z + rgt.z * sx / focal - upv.z * sy / focal;
    if (dy > -0.03) return { x: eye.x + dx * 1500, y: eye.z + dz * 1500 };
    const over = t => eye.y + dy * t - Math.max(standAt(eye.x + dx * t, eye.z + dz * t), WATER); let a = Math.max(0, (HILL_H + 6 - eye.y) / dy), b = Math.min(2600, (WATER - 1 - eye.y) / dy);
    for (let i = 1, n = 48, t0 = a, s = (b - a) / n; i <= n; i++) { const t = t0 + s * i; if (over(t) <= 0) { b = t; break; } a = t; }
    for (let i = 0; i < 9; i++) { const t = (a + b) / 2; if (over(t) > 0) a = t; else b = t; }
    return { x: eye.x + dx * b, y: eye.z + dz * b };
}
// Is this point hidden from the camera by a tree, a rock, a hill or a building?
function covered(x, h, y) {
    const dx = eye.x - x, dy = eye.z - y, dh = eye.y - h, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, sl = dh / L, far = Math.min(L - 30, 150 / Math.max(0.12, sl));
    for (const o of near) {
        const R = o.tree ? o.r * 0.72 : o.r, ox = o.x - x, oy = o.y - y, t = ox * ux + oy * uy; if (t < -R || t > far + R) continue; const off = Math.abs(ox * uy - oy * ux); if (off > R) continue;
        if (o.box) { const [x0, y0, x1, y1] = o.box; if (x > x0 && x < x1 && y > y0 && y < y1) continue; let a = 0, b = 1e9; for (const [p, d, lo, hi] of [[x, ux, x0, x1], [y, uy, y0, y1]]) { if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) b = -1; continue; } const q = (lo - p) / d, s = (hi - p) / d; a = Math.max(a, Math.min(q, s)); b = Math.min(b, Math.max(q, s)); } if (b > a && h + sl * a < o.h1) return true; continue; }
        const half = Math.sqrt(R * R - off * off), t0 = Math.max(o.h0 > 4 ? 0 : 2, t - half), t1 = t + half; if (t1 <= t0) continue; if (o.h0 <= 4 && t - half < 0 && Math.hypot(ox, oy) < R) continue;      // standing on or inside it
        const h0 = h + sl * t0, h1 = h + sl * t1; if (h0 < o.h1 && h1 > o.h0) return true;
    }
    return false;
}
let near = [], turn = 0;
const tallOf = e => e.isaac || e.lapis ? giantHeight(e) * 0.8 : e.vehicle ? { mammoth: 64, trebuchet: 60, catapult: 44, heli: 20, jet: 16, drone: 12, biplane: 20 }[e.vehicle] || 34 : e.species ? (ANIMALS[e.species].hab === 'air' ? 12 : (ANIMAL_HEIGHT[e.species] || 20)) * UNIT_DRAW_SCALE * clamp(e.radius / ANIMALS[e.species].r, 0.6, 2.4) : e.radius * 3.7 * (e.type === 'player' ? 1.3 : 1);
const altOf = e => e.leap ? e.leapAlt : e.vehicle ? { heli: 56, jet: 96, drone: 46, biplane: 76 }[e.vehicle] || 0 : e.species && ANIMALS[e.species].hab === 'air' && !e.latch ? 30 : 0;
function footOf(e) {
    const alt = altOf(e), x = e.pos.x, y = e.pos.y; if (alt && !e.leap) return Math.max(0, heightAt(x, y)) + alt; const g = standAt(x, y);
    if (e.species) { const hab = habitatOf(e); if (hab === 'sea') return WATER - 1; if (g < WATER && (ANIMALS[e.species].swims || hab !== 'land')) return WATER - (e.species === 'croc' ? 7 : 3.4); }
    return Math.max(g, WATER - 9) + alt;
}
function sightLines() {              // whose view is blocked; a few units each frame, everyone several times a second
    const R = viewReach() + 260; near = occluders.filter(o => !(o.tree && o.tree.gone) && Math.abs(o.x - camera.x) < R && Math.abs(o.y - camera.y) < R); for (const b of [playerBase, enemyBase]) if (b && !b.isDead) near.push({ x: b.pos.x, y: b.pos.y, r: 36, h0: 0, h1: 66 }); for (const b of buildings) if (!b.isDead && b.type === 'cannon') near.push({ x: b.pos.x, y: b.pos.y, r: 12, h0: 42, h1: 72 });
    turn = (turn + 1) % 4; let n = 0;
    for (let i = 0; i < entities.length; i++) { const e = entities[i]; if (e.isDead) continue; if (i % 4 === turn || e._hid === undefined) { const h = tallOf(e), f = e._foot === undefined ? footOf(e) : e._foot; e._hid = !e.isaac && !e.lapis && Math.abs(e.pos.x - camera.x) < R && Math.abs(e.pos.y - camera.y) < R && covered(e.pos.x, f + h * 0.85, e.pos.y) && covered(e.pos.x, f + h * 0.4, e.pos.y); } if (e._hid && !isBlueSide(e) && e.type !== 'wild' && e._see) n++; }
    return n;
}
// turn to the nearest angle from which the fewest enemies are out of sight
function reveal() {
    const R = viewReach(), foes = entities.filter(e => !e.isDead && !isBlueSide(e) && e.type !== 'wild' && !e.isaac && !e.lapis && Math.hypot(e.pos.x - camera.x, e.pos.y - camera.y) < R); if (!foes.length) return;
    const real = eye.clone(); let best = null;
    try { for (const p of [view.pitchT, 1.05]) for (let i = 0; i < 24; i++) { const y = view.yaw + i * TAU / 24; eyeAt(y, p, eye); let n = 0; for (const e of foes) { const h = tallOf(e), f = e._foot === undefined ? footOf(e) : e._foot; if (covered(e.pos.x, f + h * 0.85, e.pos.y) && covered(e.pos.x, f + h * 0.4, e.pos.y)) n++; } const turnBy = angDiff(view.yaw, y), s = n * 10 + Math.abs(turnBy) + (p !== view.pitchT ? 3 : 0); if (!best || s < best.s) best = { s, y: view.yaw + turnBy, p }; } }
    finally { eye.copy(real); }
    view.vel = 0; view.yawT = best.y; view.pitchT = best.p;
}
const viewReach = () => Math.max(240, Math.sqrt(viewW * viewH / Math.PI) * 0.92) * roomy();

/* ============================================================================
   8. EFFECTS
   ============================================================================ */
let fx = [];
const addFx = o => { if (fx.length < 420) fx.push(Object.assign({ t: 0, life: 1, vx: 0, vy: 0, vz: 0, r: 8, rot: Math.random() * 6, col: '#ffffff' }, o)); };
function blast(pos, k = 1) {
    const h = standAt(pos.x, pos.y) + 6; addFx({ k: 'glow', x: pos.x, z: h + 8, y: pos.y, r: 62 * k, life: 0.24, col: '#ffcf7a' });
    for (let i = 0; i < 9; i++) { const a = Math.random() * TAU, v = 20 + Math.random() * 60 * k; addFx({ k: 'fire', x: pos.x, y: pos.y, z: h + Math.random() * 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 40 + Math.random() * 70, r: (13 + Math.random() * 13) * k, life: 0.4 + Math.random() * 0.3 }); }
    for (let i = 0; i < 7; i++) { const a = Math.random() * TAU; addFx({ k: 'puff', x: pos.x + Math.cos(a) * 8, y: pos.y + Math.sin(a) * 8, z: h, vx: Math.cos(a) * 22, vy: Math.sin(a) * 22, vz: 34 + Math.random() * 22, r: (13 + Math.random() * 9) * k, life: 1.1 + Math.random() * 0.6, col: i % 2 ? '#57524e' : '#78716c' }); }
    for (let i = 0; i < 9; i++) { const a = Math.random() * TAU, v = 60 + Math.random() * 90; addFx({ k: 'chunk', x: pos.x, y: pos.y, z: h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 110 + Math.random() * 130, r: 3 + Math.random() * 4 * k, life: 1.1, col: ['#4b3a2a', '#6b5a48', '#3b342e'][i % 3] }); }
}
function drawEffects(dt) {
    for (const f of fx) {
        f.t += dt; const k = f.t / f.life; if (k >= 1) continue; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
        if (f.k === 'chunk') { f.vz -= 420 * dt; const g = standAt(f.x, f.y) + 1; if (f.z < g) { f.z = g; f.vz *= -0.35; f.vx *= 0.6; f.vy *= 0.6; } push(); tr(f.x, f.z, f.y); ry(f.rot + f.t * 6); rz(f.t * 7); const s = f.r * Math.min(1, (1 - k) * 3); put('lump', 0, 0, 0, s * 1.3, s, s, f.col); pop(); }
        else if (f.k === 'puff') { const s = f.r * (0.5 + k * 1.3) * Math.min(1, (1 - k) * 2.4); push(); tr(f.x, f.z, f.y); ry(f.rot); put('lump', 0, 0, 0, s, s * 0.9, s, f.col); pop(); f.vz *= 1 - dt * 1.4; }
        else if (f.k === 'fire') { const s = f.r * (0.7 + k) * (1 - k * k); push(); tr(f.x, f.z, f.y); ry(f.rot); put('lump', 0, 0, 0, s, s, s, k < 0.3 ? '#ffe28a' : k < 0.6 ? '#ff9a2e' : '#d9481c'); pop(); on(Glow, () => put('lump', f.x, f.z, f.y, s * 1.7, s * 1.7, s * 1.7, dim('#ff7a1c', 0.5 * (1 - k)))); }
        else if (f.k === 'glow') on(Glow, () => { const s = f.r * (0.6 + k * 0.8); put('ball', f.x, f.z, f.y, s, s, s, dim(f.col, (1 - k) * 0.8)); });
        else if (f.k === 'hit') on(Glow, () => { push(); tr(f.x, f.z, f.y); rx(f.rot); ry(f.rot); const s = f.r * (0.6 + k); put('star', 0, 0, 0, s * 2, s * 2, s * 2, dim('#fff0b8', 1 - k)); pop(); });
        else if (f.k === 'ripple') on(Mark, () => put('ring', f.x, WATER + 1.8, f.y, f.r * (0.4 + k), 1, f.r * (0.4 + k), mixCol(look.water, '#ffffff', 0.75 * (1 - k))));
    }
    fx = fx.filter(f => f.t < f.life);
}
const dim = (c, k) => { const q = rgbOf(c); k = Math.max(0, k); return [q[0] * k, q[1] * k, q[2] * k]; };
const ring = (x, y, r, col, h = 1.6, shape = 'ring') => on(Mark, () => put(shape, x, standAt(x, y) + h, y, r, 1, r, col));
function ringOnLand(x, y, r, col, n = 64, w = 2.6, dash = 0) {      // a wide circle that climbs over hills and banks
    on(Mark, () => { let q = null; for (let i = 0; i <= n; i++) { const a = i / n * TAU + (dash ? clock * 0.12 : 0), u = x + Math.cos(a) * r, v = y + Math.sin(a) * r, p = [u, Math.max(standAt(u, v), WATER) + 2, v]; if (q && !(dash && i % 2)) limb('box', ...q, ...p, 0.7, w, col); q = p; } });
}
function shotsAndSparks() {
    for (const p of projectiles) {
        if (!p.active) continue; const x = p.pos.x, y = p.pos.y, k = clamp(p.travelled / p.flight, 0, 1), a = Math.atan2(p.aim.y - y, p.aim.x - x) || Math.atan2(p.dir.y, p.dir.x), t = p.target && p.target.pos ? p.target : null;
        const h0 = p._h0 === undefined ? (p._h0 = p.owner ? standAt(p.owner.pos.x, p.owner.pos.y) + (p.owner instanceof Entity ? altOf(p.owner) + (altOf(p.owner) ? 0 : 21 * p.owner.radius / 9) : 54) : 20) : p._h0, h1 = t ? standAt(p.aim.x, p.aim.y) + (t instanceof Entity ? altOf(t) + Math.min(60, tallOf(t) * 0.55) : 24) : 16;
        const lob = p.lapisBlock ? Math.min(120, p.flight * 0.35) : p.kind === 'rock' ? Math.min(46, p.flight * 0.18) : p.kind === 'arrow' ? Math.min(34, p.flight * 0.12) : p.kind === 'missile' ? 12 : 0, h = lerp(h0, h1, k) + Math.sin(Math.PI * k) * lob, sl = Math.atan2(h1 - h0 + Math.cos(Math.PI * k) * Math.PI * lob, p.flight), blue = p.ownerBlue ? '#4aa8ff' : '#ff7a4a';
        push(); tr(x, h, y); ry(a);
        if (p.lapisBlock) stone3(0, 0, 0, 14, p.spin);
        else if (p.kind === 'arrow') { rz(sl); limb('box', -13, 0, 0, 8, 0, 0, 1.3, 1.3, '#d7ab63'); limb('spike', 8, 0, 0, 14, 0, 0, 3.2, 3.2, STEEL); for (const q of [0, 1]) put('box', -12, 0, 0, 5, q ? 4 : 0.5, q ? 0.5 : 4, p.color); on(Glow, () => limb('spike', -12, 0, 0, -46, 0, 0, 2, 2, dim(blue, 0.55))); }
        else if (p.kind === 'shuriken') { ry(p.spin); put('star', 0, 0, 0, 12, 9, 12, '#e2e8f0'); }
        else if (p.kind === 'bullet') on(Glow, () => { rz(sl); limb('box', -28, 0, 0, 2, 0, 0, 1.6, 1.6, '#ffd75a'); put('lump', 2, 0, 0, 4.4, 3.4, 3.4, '#fff3c0'); });
        else if (p.kind === 'shell') { put('ball', 0, 0, 0, 8, 8, 8, '#1f2937'); on(Glow, () => limb('spike', 0, 0, 0, -34, 0, 0, 7, 7, '#c45a14')); }
        else if (p.kind === 'missile') { rz(sl); limb('cyl', -9, 0, 0, 7, 0, 0, 4, 4, '#e5e7eb'); limb('cone', 7, 0, 0, 13, 0, 0, 4, 4, '#dc2626'); put('box', -8, 0, 0, 4, 9, 0.8, '#94a3b8'); put('box', -8, 0, 0, 4, 0.8, 9, '#94a3b8'); on(Glow, () => limb('cone', -9, 0, 0, -32, 0, 0, 7, 7, '#ff9a3c')); if (Math.random() < 0.6) addFx({ k: 'puff', x, y, z: h, r: 7, life: 0.6, col: '#d6d3d1', vz: 6 }); }
        else if (p.kind === 'rock') { rz(p.spin * 0.4); put('lump', 0, 0, 0, 9.4, 8.4, 8.4, '#8a827a'); }
        else { put('ball', 0, 0, 0, 7, 7, 7, p.color || '#60a5fa'); on(Glow, () => put('ball', 0, 0, 0, 14, 14, 14, dim(p.color || '#60a5fa', 0.5))); }
        pop();
    }
    for (const q of particles) { const h = standAt(q.pos.x, q.pos.y) + q.z + 1, s = q.size * (0.5 + 0.9 * clamp(q.life, 0, 1)); push(); tr(q.pos.x, h, q.pos.y); ry(q.size * 9 + q.z * 0.1); put('lump', 0, 0, 0, s * 1.5, s * 1.3, s * 1.3, q.color); pop(); }
    for (const l of attackLines) { const a = l.start, b = l.end; on(Glow, () => { limb('box', a.x, standAt(a.x, a.y) + 20, a.y, b.x, standAt(b.x, b.y) + 16, b.y, 1.6, 1.6, dim(l.color, l.life)); limb('box', a.x, standAt(a.x, a.y) + 20, a.y, b.x, standAt(b.x, b.y) + 16, b.y, 5, 5, dim(l.color, l.life * 0.3)); }); }
    for (const f of slashEffects) { const l = clamp(f.life, 0, 1), h = standAt(f.pos.x, f.pos.y) + 17; on(Glow, () => { push(); tr(f.pos.x, h, f.pos.y); ry(f.angle); if (f.claw) for (let k = -1; k <= 1; k++) limb('spike', -f.size * 0.4, 9 + k, k * 4.5, -f.size * 0.2, -8, k * 4.5 + 4, 1.6, 2.6, dim(f.color, l)); else { tr(-f.size * 0.45, 0, 0); rx(0.45); ry((1 - l) * -1.3 + 0.5); put('arc', 0, 0, 0, f.size * 1.35, 1, f.size * 1.35, dim(f.color, l)); } pop(); }); }
}
const DROPS = Array.from({ length: 170 }, (_, i) => [hash2(i, 1), hash2(i, 2), hash2(i, 3), hash2(i, 4)]);
function weather() {
    const w = look.weather; if (!w || calm) return; const S = 760, H = 330, n = detail < 1 ? 60 : detail < 2 ? 110 : 170, wrap = (v, c) => { const q = (v - c + S / 2) % S; return c - S / 2 + (q < 0 ? q + S : q); };
    for (let i = 0; i < n; i++) { const [a, b, c, d] = DROPS[i], v = w === 'rain' ? 380 : w === 'snow' ? 34 : w === 'leaf' ? 22 : 7, h = view.gh + H - ((c * H + clock * v * (0.7 + d * 0.6)) % H), dr = clock * (w === 'dust' ? 46 : w === 'snow' ? 18 : w === 'leaf' ? 14 : 30), x = wrap(a * S + dr + Math.sin(clock + i) * 8, camera.x), y = wrap(b * S + dr * 0.4, camera.y);
        if (w === 'rain') on(Glow, () => limb('box', x, h, y, x + 1.6, h + 17, y, 0.5, 0.5, '#4f6f7c')); else if (w === 'snow') put('lump', x, h, y, 2.8, 2.8, 2.8, '#ffffff'); else if (w === 'leaf') { push(); tr(x, h, y); rx(clock * 2 + i); rz(clock + i); put('box', 0, 0, 0, 5, 0.5, 2.4, i % 2 ? '#c9a13b' : '#8fa24a'); pop(); } else on(Glow, () => put('lump', x, h * 0.5 + 10, y, 1.8, 1.8, 1.8, '#6b4a2a')); }
}

/* ============================================================================
   9. ONE FRAME
   ============================================================================ */
function units(dt) {
    let id = 0;
    for (const e of entities) {
        if (e._id3 === undefined) e._id3 = (Math.random() * 1000) % 97; id++;
        if (e.isDead) continue; if (e._a3 === undefined) e._a3 = e.angle || 0; e._a3 += angDiff(e._a3, e.angle || 0) * Math.min(1, dt * (e.isaac || e.lapis ? 4 : 13));
        const y = e._foot = footOf(e), big = e.isaac || e.lapis; e._see = seen(e.pos.x, y + 14, e.pos.y, big ? 260 : 40); if (!e._see) continue;
        flash = e.hitFlash > 0 ? big ? 0.12 : e.isBoss || e.vehicle ? 0.3 : 0.62 : 0; const x = e.pos.x, z = e.pos.y, blue = isBlueSide(e);
        if (big) { push(); tr(x, y, z); ry(e._a3); const w = e.isMoving ? Math.sin(clock * 3.4) : 0; if (e.lapis) lapis(giantHeight(e) * 0.8, { strike: Math.sin((e.attackAnim || 0) * Math.PI), throwA: Math.sin((e.throwAnim || 0) * Math.PI), walk: w }); else { if (e.kickDir && e.attackAnim > 0) ry(angDiff(e._a3, Math.atan2(e.kickDir.y, e.kickDir.x))); pyjamaBoy(giantHeight(e) * 0.8, { kick: Math.sin((e.attackAnim || 0) * Math.PI), anger: e.anger, mouth: e.mumbleAge < 2.2 ? 0.5 + 0.5 * Math.sin(clock * 14) : 0, walk: w }); } pop(); }
        else if (e.species) animal(e, y); else if (e.vehicle) vehicle(e, y); else human(e, y);
        flash = 0; const air = altOf(e) > 0, g = air ? standAt(x, z) : y, wet = !air && y < 0 && wetAt(x, z) > 0;
        if (!R3.shadowMap.enabled || air) on(Shade, () => { const r = (big ? 60 : e.radius * (e.vehicle ? 1.5 : 1.15)); put('disc', x, Math.max(g, WATER) + 0.9, z, r, 1, r, '#000000'); });
        // whose side: rings lie on the ground, so trees and walls hide them too
        const gy = Math.max(g, WATER) + 1.4, mark = (r, c, n = 'ring') => on(Mark, () => put(n, x, gy, z, r, 1, r, c));
        if (e.type === 'player') { mark(19, isEmpowered ? '#ffd23f' : '#6fd0ff'); if (isEmpowered) on(Glow, () => { put('disc', x, gy, z, 34, 1, 34, '#6b4a08'); push(); tr(x, gy + 1, z); ry(clock * 1.4); put('hoop', 0, 26 + Math.sin(clock * 4) * 9, 0, 1, 1, 1, '#000000'); pop(); put('cone', x, y + 26, z, 44, 60, 44, '#33240a'); }); }
        else if (e.isBoss && !big) mark(e.radius * 1.5 + Math.sin(clock * 5) * 1.2, blue ? '#4aa3ff' : '#ff4040'); else if (e.type !== 'wild' && !big && (e.species || e.vehicle || blue && e.origType && e.origType !== e.type)) mark(e.radius * (e.vehicle ? 1.35 : 1.25) + 2, blue ? '#4aa3ff' : '#ff5050');
        if (e.stunned > 0) for (let i = 0; i < 3; i++) { const a = clock * 4 + i * TAU / 3, h = y + tallOf(e) + 8; push(); tr(x + Math.cos(a) * 11, h, z + Math.sin(a) * 11); rx(1.2); put('star', 0, 0, 0, 7, 9, 7, i ? '#93c5fd' : '#fde047'); pop(); }
        if (e.armourFlash > 0) { const k = e.armourFlash / 1.4; on(Glow, () => { put('ball', x, y + 24, z, 60 + 40 * (1 - k), 90, 60 + 40 * (1 - k), dim('#ffd75a', k * 0.7)); put('ring', x, gy, z, 20 + (1 - k) * 90, 1, 20 + (1 - k) * 90, dim('#fff0b0', k)); }); }
        if (e.leap && Math.random() < 0.5) addFx({ k: 'glow', x, y: z, z: y + 10, r: 22, life: 0.35, col: '#4ade80' });
        if (dt && e.isMoving && !air && Math.random() < 0.05) wet ? addFx({ k: 'ripple', x, y: z, r: e.radius * 1.7, life: 1 }) : isCity() || addFx({ k: 'puff', x, y: z, z: g + 2, r: 5.5, vz: 10, life: 0.6, col: isIslandMode ? '#ecd9a0' : region().field });
    }
}
function structures() {
    for (const b of [playerBase, enemyBase]) if (b && !b.isDead && seen(b.pos.x, 40, b.pos.y, 120)) hut(b, heightAt(b.pos.x, b.pos.y));
    let k = buildings.length; for (const b of buildings) if (!b.isDead) { k += b.pos.x; if (b.type !== 'school' && seen(b.pos.x, 40, b.pos.y, 60)) tower(b, heightAt(b.pos.x, b.pos.y)); }
    if (k !== structures.k) { structures.k = k; for (const t of fieldTrees) t.gone = buildings.some(b => !b.isDead && Math.hypot(b.pos.x - t.x, b.pos.y - t.y) < b.radius + 16); }        // a tower needs its trees cleared
    for (const v of boats) { if (v._a3 === undefined) v._a3 = v.angle; v._a3 += angDiff(v._a3, v.angle) * 0.15; v instanceof Transport ? transport(v) : canoe(v); if (!(v instanceof Transport) && Math.random() < 0.1) addFx({ k: 'ripple', x: v.pos.x, y: v.pos.y, r: 30, life: 1.4 }); }
    if (isCity()) { for (const p of pickups) pickup3(p); if (timeMachine) timeGate(timeMachine); sizzle(); if (sleepingIsaac) { push(); tr(sleepingIsaac.x, 16, sleepingIsaac.y); ry(-0.6); push(); tr(-isaacHeight() * 0.25, 0, 0); rz(-Math.PI / 2); pyjamaBoy(isaacHeight() * 0.55, { mouth: 0.4 + 0.3 * Math.sin(clock * 1.5) }); pop(); pop(); } }
    if (droppedWorm) { const h = standAt(droppedWorm.x, droppedWorm.y); push(); tr(droppedWorm.x, h + 13 + Math.sin(clock * 3) * 3, droppedWorm.y); ry(clock * 1.6); worm3(1.5); pop(); if (!bossWaveCleared) { ring(droppedWorm.x, droppedWorm.y, 30, '#ff4a4a'); on(Glow, () => put('ball', droppedWorm.x, h + 8, droppedWorm.y, 62, 58, 62, dim('#ff3030', 0.24 + 0.1 * Math.sin(clock * 6)))); } else on(Glow, () => put('cyl', droppedWorm.x, h + 170, droppedWorm.y, 26, 340, 26, '#0b3019')); }
    for (const c of clouds) { const a = c.a + clock * 0.0016, x = camera.x + Math.cos(a) * c.d, y = camera.y + Math.sin(a) * c.d; for (let i = 0; i < c.k; i++) { const q = i - (c.k - 1) / 2; if (seen(x, c.y, y, 400)) put('lump', x + q * 120 * c.s, c.y - Math.abs(q) * 14, y + (i % 2) * 50, (210 - Math.abs(q) * 40) * c.s, 80 * c.s, 150 * c.s, '#ffffff'); } }
}
function orders(dt) {                // everything that lies on the ground to show orders, plus heal, leap and the like
    const at = t => { const u = t instanceof Entity; return (t.radius || 12) * (u ? 1.35 : 1.25) + 6; };
    for (const u of selectedUnits) { if (u.isDead) { selectedUnits.delete(u); continue; } ring(u.pos.x, u.pos.y, u.radius * 1.6, '#4ade80'); }
    if (squadFlag) { squadFlag.t += dt; if (squadFlag.t > 1.6) squadFlag = null; else ring(squadFlag.pos.x, squadFlag.pos.y, 10 + 14 * squadFlag.t, '#4ade80'); }
    const t = kingOrder && !kingOrder.isDead ? kingOrder : strike && strike.targets.find(q => !q.isDead); if (t) { const r = (t.isaac || t.lapis ? giantHeight(t) * 0.18 : at(t)) * (1 + 0.07 * Math.sin(clock * 12)); ring(t.pos.x, t.pos.y, r, '#ff3b3b', 2.4); ring(t.pos.x, t.pos.y, r * 0.86, '#ff3b3b', 2.4); }
    if (activeTactic() === 'tac-towers' && baseFocus && !baseFocus.isDead && !strike) ring(baseFocus.pos.x, baseFocus.pos.y, at(baseFocus) + 3, '#fb923c', 2.2);
    if (player && !player.isDead && !kingOrder && !player.leap && gameState === 'playing' && !joyVec.on && player.pos.distanceTo(player.dest) > 16) ring(player.dest.x, player.dest.y, 8 + Math.sin(clock * 7) * 1.4, '#8fdcff');
    if ((buildMode === 'cannon' || pendingBuild && pendingBuild.kind === 'cannon') && player && !player.isDead) ringOnLand(player.pos.x, player.pos.y, GRID_UNIT * 2, '#86efac', 96, 3, 1);
    const ghost = (kind, x, y, col) => { const g = { type: kind, isPlayer: true, pos: { x, y } }, s = sink; sink = Ghost; try { tower(g, heightAt(x, y), true); } finally { sink = s; } ring(x, y, 27, col, 2.4); };
    if (pendingBuild) ghost(pendingBuild.kind, pendingBuild.x, pendingBuild.y, '#fdba74');
    if (buildMode && hoverScreen && gameState === 'playing') { const w = screenToWorld(hoverScreen.x, hoverScreen.y), c = placementCheck(buildMode, w.x, w.y), walk = !c.ok && c.tooFar; ghost(buildMode, w.x, w.y, c.ok ? '#86efac' : walk ? '#fdba74' : '#f87171'); orders.build = { x: w.x, y: w.y, c, walk }; ringOnLand(w.x, w.y, towerRange({ range: TOWER_RANGE, pos: w }), c.ok ? '#bfe9ff' : '#8b95a1', 72, 1.6); } else orders.build = null;
    if (isEmpowered && stompsLeft > 0 && !buildMode && hoverScreen && gameState === 'playing' && player && !player.isDead) { const w = screenToWorld(hoverScreen.x, hoverScreen.y), l = player.leap ? w : leapLanding(w.x, w.y), ready = !player.leap && !(player.leapCd > 0); ringOnLand(player.pos.x, player.pos.y, LEAP_MAX, '#5f9f78', 90, 1.6, 1); ringOnLand(l.x, l.y, SHOCK_RADIUS, ready ? '#86efac' : '#94a3b8', 56, 3, 1); ring(l.x, l.y, 12, ready ? '#86efac' : '#94a3b8'); orders.leap = { x: l.x, y: l.y, ready }; } else orders.leap = null;
    for (const w of shockwaves) { w.t += dt / 0.6; const k = clamp(w.t, 0, 1), r = (w.r || SHOCK_RADIUS) * (1 - (1 - k) * (1 - k)), c = w.foe ? '#ff6a4d' : '#6dffa0', h = standAt(w.x, w.y) + 3; if (!w._3) { w._3 = 1; for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; addFx({ k: i % 2 ? 'puff' : 'chunk', x: w.x + Math.cos(a) * 20, y: w.y + Math.sin(a) * 20, z: h, vx: Math.cos(a) * 140, vy: Math.sin(a) * 140, vz: i % 2 ? 18 : 130, r: i % 2 ? 14 : 6, life: 0.9, col: i % 2 ? '#b8a688' : '#6b5a48' }); } } on(Glow, () => { put('ring', w.x, h, w.y, r, 1, r, dim(c, 1 - k)); put('ring', w.x, h + 6, w.y, r * 0.8, 1, r * 0.8, dim('#fff3b0', (1 - k) * 0.8)); put('ball', w.x, h, w.y, r * 1.5, 60 * (1 - k), r * 1.5, dim(c, (1 - k) * 0.25)); }); }
    shockwaves = shockwaves.filter(w => w.t < 1);
    for (const q of healSparks) { q.life -= dt * 0.9; q.z += dt * 60; } healSparks = healSparks.filter(q => q.life > 0);
    for (const q of healSparks) { push(); tr(q.x, standAt(q.x, q.y) + q.z, q.y); ry(clock * 3 + q.s); rx(Math.PI / 2); on(Glow, () => put('star', 0, 0, 0, q.s * 6 * q.life, 8, q.s * 6 * q.life, '#a8ff9a')); pop(); }
    if (healTimer > 0 && player) { ringOnLand(player.pos.x, player.pos.y, HEAL_RADIUS, '#b9ffb0', 60, 3, 1); on(Glow, () => { put('disc', player.pos.x, standAt(player.pos.x, player.pos.y) + 3, player.pos.y, HEAL_RADIUS, 1, HEAL_RADIUS, '#0c3312'); put('ball', player.pos.x, player._foot + 24, player.pos.y, 62, 84, 62, '#1f5a22'); }); }
    for (const a of ascensions) {
        a.t += dt; const H = a.H * UNIT_DRAW_SCALE * 0.8, h = standAt(a.x, a.y), up = a.t - LAPIS_CRY; push(); tr(a.x, h, a.y); ry(0.7);
        if (up < 0) { const f = Math.min(1, a.t / 0.6); for (let i = 0; i < 3; i++) stone3(H * (0.25 + i * 0.1), H * 0.045, H * 0.2, H * 0.08, i); tr(0, H * 0.13 * f + Math.abs(Math.sin(a.t * 7)) * H * 0.012, 0); rz(1.45 * f * f); lapis(H, { cry: 1 }); }
        else { if (!a.rose) { a.rose = true; playSound('lapis'); showToast('Lapis is at peace'); } const k = Math.min(1, up / 5), tip = Math.min(1, up / 0.6); on(Glow, () => put('cyl', 0, 500, 0, H * 0.5, 1000, H * 0.5, dim('#fff0b0', 0.08 * clamp(5 - up, 0, 1)))); tr(0, k * k * 800, 0); rz(1.45 * (1 - tip)); lapis(H, { halo: 1 }); }
        pop();
    }
    ascensions = ascensions.filter(a => a.t < LAPIS_CRY + 5.2);
}
const Ghost = new Layer(new T3.MeshLambertMaterial({ transparent: true, opacity: 0.5, depthWrite: false }), false, { box: 120, cyl: 120, spike: 8, cone: 16 }, 4);

/* ---------- words and bars, drawn flat on top ---------- */
function bar(x, px, py, w, k, col) { x.fillStyle = 'rgba(10,8,14,0.72)'; x.fillRect(px - w / 2 - 1, py - 1, w + 2, 6); x.fillStyle = col; x.fillRect(px - w / 2, py, w * clamp(k, 0, 1), 4); }
function words(x, hidden) {
    const say = (t, px, py, col, size = 11, wt = 700, lw = 3) => { x.font = `${wt} ${size}px Inter, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineWidth = lw; x.lineJoin = 'round'; x.strokeStyle = 'rgba(10,8,16,0.68)'; x.strokeText(t, px, py); x.fillStyle = col; x.fillText(t, px, py); };
    for (const e of entities) {
        if (e.isDead || !e._see || e.isaac || e.lapis) continue; const king = e.type === 'player'; if (e._hid && !king) continue;
        const p = proj(e.pos.x, e._foot + tallOf(e) + 5, e.pos.y), px = p.x, py = p.y - 3; if (!p.ok) continue;
        if (king) { const y = py - 16 + Math.sin(clock * 4) * 2.5; x.save(); x.translate(px, y); x.fillStyle = '#ffd23f'; x.strokeStyle = '#6b3f08'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(-9, 5); x.lineTo(-10, -5); x.lineTo(-5, 0); x.lineTo(0, -8); x.lineTo(5, 0); x.lineTo(10, -5); x.lineTo(9, 5); x.closePath(); x.fill(); x.stroke(); x.restore(); }
        else if (e.type === 'wild' && p.k > 0.85) { const A = ANIMALS[e.species]; if (A) say(A.name, px, py - (e.hp < e.maxHp * 0.985 ? 8 : 0), A.aggro ? '#ffd0c4' : '#fff6de', 10.5); }
        if (e.stunned > 0 && Math.floor(clock / 0.9 + e.radius) % 3 !== 2) say('La Peace...', px, py - 16, '#bfdbfe', 10);
        if (e.hp < e.maxHp * 0.985 && e.hp > 0) bar(x, px, py - 2, e.isBoss || e.vehicle ? 46 : 20, e.hp / e.maxHp, isBlueSide(e) ? '#5cc0ff' : e.type === 'wild' ? '#ffd15c' : '#ff5a4d');
    }
    for (const b of buildings) if (!b.isDead && b.hp < b.maxHp) { const s = b.type === 'school', p = proj(b.pos.x, heightAt(b.pos.x, b.pos.y) + (s ? 100 : b.type === 'wall' ? 44 : 112), b.pos.y); if (p.ok) bar(x, p.x, p.y, s ? 120 : 38, b.hp / b.maxHp, b.isPlayer ? '#5cc0ff' : '#ff5a4d'); }
    for (const b of [playerBase, enemyBase]) if (b && !b.isDead && b.hp < b.maxHp) { const p = proj(b.pos.x, 116, b.pos.y); if (p.ok) bar(x, p.x, p.y, 74, b.hp / b.maxHp, b.isPlayer ? '#5cc0ff' : '#ff5a4d'); }
    if (isCity()) { for (const k of pickups) { const p = proj(k.pos.x, 30, k.pos.y); if (p.ok) say(k.kind === 'dimsim' ? 'Dim sims' : 'Special fried rice', p.x, p.y, '#ffffff', 10); } if (timeMachine) { const p = proj(timeMachine.x, 104, timeMachine.y); if (p.ok) say('TIME MACHINE', p.x, p.y, '#e0f2fe', 13, 800); } { const p = proj(SIZZLE_STAND.x, 90, SIZZLE_STAND.y); if (p.ok && p.k > 0.6) say(`SAUSAGE SIZZLE · ${SIZZLE_COST} juice`, p.x, p.y, '#fef3c7', 10.5); } for (const [a, b, t] of [[-180, -45, 'Doncaster Rd'], [-45, 360, 'Williamsons Rd']]) { const p = proj(a, 42, b); if (p.ok && p.k > 0.6) say(t, p.x, p.y, '#d9f7e2', 10.5); } }
    if (isaac && !isaac.isDead && isaac._see) { drawIsaacBar(x, isaac); if (isaac.mumbleAge < 2.2 && isaac.mumble) { const p = proj(isaac.pos.x, giantHeight(isaac) * 0.84, isaac.pos.y); if (p.ok) bubble(x, p.x + 34, p.y - 10, isaac.mumble, (isaac.anger || 0) > 0.5 ? '#b91c1c' : '#1e3a8a'); } }
    for (const g of entities) if (g.lapis && !g.isDead && g._see) drawIsaacBar(x, g, 'LAPIS · the old master', '#2563eb');
    for (const a of ascensions) if (a.t < LAPIS_CRY && Math.floor(a.t * 1.4) % 2) { const p = proj(a.x, 50, a.y); if (p.ok) say('*sob*', p.x, p.y, '#bfdbfe', 14); }
    if (sleepingIsaac && isCity()) for (let i = 0; i < 3; i++) { const k = (clock * 0.6 + i / 3) % 1, p = proj(sleepingIsaac.x, 60 + k * 60, sleepingIsaac.y); x.globalAlpha = 1 - k; if (p.ok) say('Z', p.x + i * 10 + k * 26, p.y, '#ffffff', 22, 800); x.globalAlpha = 1; }
    const o = orders.build; if (o && !o.c.ok && o.walk) { const p = proj(o.x, 124, o.y); if (p.ok) say('KING WALKS OVER', p.x, p.y, '#fed7aa', 11, 800); }
    const l = orders.leap; if (l) { const p = proj(l.x, standAt(l.x, l.y), l.y); if (p.ok) say(l.ready ? `LEAP · ${stompsLeft} LEFT` : '...', p.x, p.y - 14, l.ready ? '#bbf7d0' : '#cbd5e1', 11, 800); }
    drawGroundTags(x); drawAimBrackets(x, performance.now());
}
function bubble(x, px, py, t, col) { x.font = 'italic 700 14px Inter, system-ui, sans-serif'; const w = x.measureText(t).width + 20; x.fillStyle = 'rgba(255,255,255,0.94)'; x.beginPath(); x.roundRect ? x.roundRect(px, py - 28, w, 28, 13) : x.rect(px, py - 28, w, 28); x.fill(); x.beginPath(); x.moveTo(px + 10, py - 2); x.lineTo(px - 8, py + 12); x.lineTo(px + 26, py - 2); x.fill(); x.fillStyle = col; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillText(t, px + 10, py - 9); }

/* ---------- the renderer the game talks to ---------- */
const Ultra3D = {
    ready: true, is3D: true, tier: 2, lockTier: false, view, _at: NaN, _ms: 0, _n: 0, _skip: 0, _slow: 0,
    pixelScale() {
        const d = window.devicePixelRatio || 1; let q = Math.min(d, (isPhone() ? [1.25, 1.6, 2] : [1, 1.35, 2])[this.tier]); const most = isTablet() ? 3.4e6 : 4.4e6; if (viewW * viewH * q * q > most) q = Math.sqrt(most / (viewW * viewH));      // phones: small sharp screens; tablets: many pixels, modest graphics chips
        R3.setPixelRatio(q); R3.setSize(viewW, viewH, false); cam3.aspect = viewW / Math.max(1, viewH); cam3.updateProjectionMatrix();
        const s = this.tier > 0; if (R3.shadowMap.enabled !== s) { R3.shadowMap.enabled = s; sun.castShadow = s; for (const k of [matLit, matBaked, matGrass]) k.needsUpdate = true; } const z = this.tier > 1 ? isPhone() ? 1536 : 2048 : 1024; if (sun.shadow.mapSize.x !== z) { sun.shadow.mapSize.set(z, z); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } detail = isPhone() ? Math.min(1, this.tier) : this.tier;
        return Math.min(d, 2);
    },
    modeChanged() { active = gfxMode === 'ultra'; glCanvas.style.display = active ? 'block' : 'none'; Painted.ready = false; Painted.modeChanged(); if (active) { this.tier = 2; this._n = this._ms = this._slow = 0; this._at = NaN; built = null; } panel.sync(); },
    pace() {      // step the quality down where a device cannot keep up; if even the lowest is a slideshow, go back to the painted Ultra
        const now = performance.now(), gap = now - this._at; this._at = now; if (this.lockTier || document.hidden || !(gap < 1500) || gameState !== 'playing') return; if (this._skip > 0) { this._skip--; return; }
        this._ms += gap; if (++this._n < 60 && this._ms < 5000) return; const avg = this._ms / this._n; this._ms = this._n = 0;
        if (avg > 34 && this.tier > 0) { this.tier--; this._skip = 20; resizeCanvas(); } else if (avg > 95 && this.tier === 0) { if (++this._slow > 1) usePainted('This device is too slow for 3D, so Ultra is using the painted graphics'); } else this._slow = 0;
    },
    render(t, dt) {
        if (!LIVE.has(gameState)) { panel.sync(); return; }
        const d = gameState === 'paused' ? 0 : dt, c = ctx; this.pace(); clock += d; time3.value = clock;
        if (refreshWorld()) { this._skip = 40; view.gh = Math.max(-6, standAt(camera.x, camera.y)); fx = []; if (!calm) { view.yaw = view.yawT - 0.75; view.zoom = view.zoomT * 1.45; view.pitch = view.pitchT + 0.18; } panel.hint(); }
        steer(dt); placeCamera(dt);
        const r = Math.min(760, viewReach() * 1.25 * Math.max(1, view.zoom * view.giant) + 90), s = sun.shadow.camera, tx = r * 2 / sun.shadow.mapSize.x, cx = Math.round((camera.x - fwd.x * 60) / tx) * tx, cz = Math.round((camera.y - fwd.z * 60) / tx) * tx;
        sun.target.position.set(cx, 0, cz); sun.position.set(cx + SUN_DIR.x * 1100, SUN_DIR.y * 1100, cz + SUN_DIR.z * 1100); if (Math.abs(s.right - r) > 1) { s.left = -r; s.right = r; s.top = r; s.bottom = -r; s.near = 200; s.far = 2100; s.updateProjectionMatrix(); }
        skyDome.position.set(eye.x, 0, eye.z); waves(clock); for (const f of forests) f.cull();
        const L = [Solid, Glow, Mark, Shade, Ghost]; for (const k of L) k.begin(); home(); sink = Solid; flash = 0; tint = 1;
        structures(); units(d); shotsAndSparks(); drawEffects(d); orders(d); weather(); for (const k of L) k.end();
        R3.render(scene, cam3);
        const q = canvas.width / viewW, hid = sightLines(); c.setTransform(q, 0, 0, q, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.shadowBlur = 0; c.clearRect(0, 0, viewW, viewH); c.save(); c.translate(viewW / 2, viewH / 2); words(c); c.restore();
        if (gameState === 'transitioning') { c.fillStyle = `rgba(255,255,255,${clamp(cameraShake / 100, 0, 1)})`; c.fillRect(0, 0, viewW, viewH); }
        panel.update(hid);
    }
};

/* ============================================================================
   10. CONTROLS: right-drag, Q / E or one finger to spin; wheel or pinch to zoom
   ============================================================================ */
const held = { turn: 0, key: 0 }, KEYS = new Set();
const spinBy = (dx, dy) => { view.yawT -= dx * 0.0062; view.pitchT = clamp(view.pitchT + dy * 0.0046, PITCH_MIN, PITCH_MAX); used(); };
const zoomBy = k => { view.zoomT = clamp(view.zoomT * k, ZOOM_MIN, ZOOM_MAX); };
const resetView = () => { view.yawT = Math.round(view.yaw / TAU) * TAU; view.pitchT = PITCH0; view.zoomT = 1; };
let spun = 0; const used = () => { if (++spun === 24) panel.done(); };
function steer(dt) {
    const d = (KEYS.has('e') ? 1 : 0) - (KEYS.has('q') ? 1 : 0) + held.turn; if (d) { view.yawT += clamp(d, -1, 1) * dt * 2.1; used(); }
    if (view.vel) { view.yawT += view.vel * dt; view.vel *= Math.exp(-dt * 4.5); if (Math.abs(view.vel) < 0.03) view.vel = 0; }
}
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '');
document.addEventListener('keydown', e => { if (!in3D() || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return; const k = e.key.toLowerCase(); if (k === 'q' || k === 'e') KEYS.add(k); else if (k === 'r' && !e.repeat) resetView(); else if (k === 'v' && !e.repeat) reveal(); });
document.addEventListener('keyup', e => KEYS.delete(e.key.toLowerCase())); window.addEventListener('blur', () => { KEYS.clear(); held.turn = 0; mouse.on = false; touches.clear(); });
const mouse = { on: false, x: 0, y: 0, moved: 0 }, touches = new Map(); const ABOVE = 46; let synth = false, pinch = null;
const stop = e => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
function click3(e, type = 'touch') { synth = true; try { const o = { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, button: 0, pointerId: e.pointerId, pointerType: type, isPrimary: true }; canvas.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ buttons: 1 }, o))); canvas.dispatchEvent(new PointerEvent('pointerup', Object.assign({ buttons: 0 }, o))); } finally { synth = false; } }
document.addEventListener('pointerdown', e => {
    if (synth || e.target !== canvas || !in3D()) return;
    if (e.pointerType === 'touch') { touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), drag: false }); view.vel = 0; pinch = null; if (touches.size > 1) { for (const t of touches.values()) { t.drag = true; t.build = false; } if (buildMode) hoverScreen = null; } else if (buildMode) { touches.get(e.pointerId).build = true; hoverScreen = { x: e.clientX, y: e.clientY }; } stop(e); return; }
    if (e.button !== 0) { Object.assign(mouse, { on: true, x: e.clientX, y: e.clientY, moved: 0 }); try { canvas.setPointerCapture(e.pointerId); } catch (_) {} stop(e); }
}, true);
document.addEventListener('pointermove', e => {
    if (synth || !in3D()) return;
    if (e.pointerType === 'touch') {
        const t = touches.get(e.pointerId); if (!t) return; stop(e); const dx = e.clientX - t.x, dy = e.clientY - t.y;
        if (!t.drag && Math.hypot(e.clientX - t.x0, e.clientY - t.y0) < 9) return; if (!t.drag) { t.drag = true; t.x = e.clientX; t.y = e.clientY; t.at = performance.now(); return; }
        t.x = e.clientX; t.y = e.clientY;
        if (t.build && buildMode) { hoverScreen = { x: t.x, y: t.y - ABOVE }; return; }      // the tower floats just above the finger
        if (touches.size === 1) { const now = performance.now(), el = Math.max(8, now - (t.at || now)); t.at = now; t.v = lerp(t.v || 0, -dx * 0.0062 / el * 1000, 0.4); spinBy(dx, dy * 0.7); }
        else { const [a, b] = [...touches.values()], q = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), y: (a.y + b.y) / 2 }; if (pinch) { zoomBy(pinch.d / q.d); view.yawT -= angDiff(pinch.a, q.a); view.pitchT = clamp(view.pitchT + (q.y - pinch.y) * 0.005, PITCH_MIN, PITCH_MAX); used(); } pinch = q; }
        return;
    }
    if (!mouse.on && (e.buttons & 6) && e.target === canvas) Object.assign(mouse, { on: true, x: e.clientX, y: e.clientY, moved: 9 });
    if (mouse.on) { if (!(e.buttons & 6)) { mouse.on = false; return; } const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y; mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved += Math.abs(dx) + Math.abs(dy); if (mouse.moved > 5) { if (!buildMode) canvas.style.cursor = 'grabbing'; spinBy(dx, dy); } stop(e); }
}, true);
const lift = e => {
    if (synth) return;
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); if (!t) return; touches.delete(e.pointerId); pinch = null; if (t.build) hoverScreen = null; if (e.type === 'pointerup') { stop(e); if (t.build && buildMode && in3D()) click3({ clientX: e.clientX, clientY: e.clientY - (t.drag ? ABOVE : 0), pointerId: e.pointerId }); else if (!t.drag && in3D()) click3(e); else if (!touches.size && t.at && performance.now() - t.at < 70 && !calm) view.vel = clamp(t.v || 0, -5, 5); } for (const q of touches.values()) { q.at = 0; q.v = 0; } return; }
    if (mouse.on && !(e.buttons & 6)) { mouse.on = false; canvas.style.cursor = buildMode ? 'none' : ''; if (e.type === 'pointerup' && mouse.moved <= 5 && e.button === 2 && in3D()) click3(e, 'mouse'); stop(e); }        // a plain right click still sends the King there
};
document.addEventListener('pointerup', lift, true); document.addEventListener('pointercancel', lift, true);
canvas.addEventListener('wheel', e => { if (!in3D()) return; e.preventDefault(); const u = e.deltaMode === 1 ? 30 : 1; if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { view.yawT += (e.deltaX || e.deltaY) * u * 0.004; used(); } else zoomBy(Math.exp(clamp(e.deltaY * u, -240, 240) * (e.ctrlKey ? 0.01 : 0.0013))); }, { passive: false });

const panel = (() => {
    const css = document.createElement('style'); css.textContent = `
    #cam3 { position: absolute; right: 10px; top: 36%; display: none; align-items: center; gap: 5px; pointer-events: none; }
    #cam3 button { pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; cursor: pointer; color: #ffe9c4; background: rgba(26,17,10,0.82); border: 1px solid rgba(214,170,110,0.4); border-radius: 50%; width: 38px; height: 38px; font-size: 20px; line-height: 1; padding: 0; display: grid; place-items: center; box-shadow: 0 3px 12px rgba(0,0,0,0.45); }
    #cam3 button:hover { background: rgba(66,42,20,0.95); } #cam3 button:active { background: #b4701f; }
    #cam3 button:focus-visible { outline: 2px solid #ffd873; outline-offset: 2px; }
    #cam3 #cam-home { width: 50px; height: 50px; } #cam3 svg { width: 46px; height: 46px; display: block; }
    #hid3 { pointer-events: auto; cursor: pointer; touch-action: manipulation; position: absolute; right: 10px; top: calc(36% + 60px); display: none; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 99px; background: rgba(120,20,16,0.9); border: 1px solid rgba(255,170,140,0.6); color: #fff; font: 700 12px Inter, system-ui, sans-serif; box-shadow: 0 3px 12px rgba(0,0,0,0.45); }
    #hint3 { position: absolute; right: 10px; top: calc(36% + 96px); width: 196px; padding: 9px 13px; border-radius: 12px; background: rgba(26,17,10,0.9); border: 1px solid rgba(255,214,150,0.45); color: #fff3e2; font: 600 12px/1.45 Inter, system-ui, sans-serif; transition: opacity 0.5s; box-shadow: 0 6px 22px rgba(0,0,0,0.5); }
    #hint3 b { color: #ffd873; display: block; font-size: 13px; margin-bottom: 2px; }`; document.head.appendChild(css);
    const box = document.createElement('div'); box.id = 'cam3'; box.innerHTML = `<button id="cam-l" title="Spin left (Q)" aria-label="Spin left (Q)">⟲</button><button id="cam-home" title="Reset the view (R)" aria-label="Reset the view (R)"><svg viewBox="-23 -23 46 46" aria-hidden="true"><g id="cam-dial" stroke="#d6aa6e" stroke-width="1.6"><path d="M0-20V-15M0 20V15M-20 0H-15M20 0H15"/></g><path id="cam-foe" d="M0-14L6 4L0 0L-6 4Z" fill="#ff5a4d" stroke="#2a0a08" stroke-width="1"/><circle r="2.6" fill="#6fd0ff"/></svg></button><button id="cam-r" title="Spin right (E)" aria-label="Spin right (E)">⟳</button>`;
    const chip = document.createElement('button'); chip.id = 'hid3'; chip.title = 'Turn the view to where you can see them (V)'; chip.innerHTML = '<span aria-hidden="true">👁</span><b></b><span></span>'; chip.addEventListener('click', () => { reveal(); chip.blur(); }); hud.append(box, chip);
    const q = s => box.querySelector(s), num = chip.querySelector('b'), dial = q('#cam-dial'), foe = q('#cam-foe');
    for (const [s, d] of [['#cam-l', -1], ['#cam-r', 1]]) { const b = q(s), up = () => { held.turn = 0; }; b.addEventListener('pointerdown', e => { held.turn = d; try { b.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, up); b.addEventListener('contextmenu', e => e.preventDefault()); b.addEventListener('click', e => { if (e.detail === 0) view.yawT += d * 0.5; }); }
    q('#cam-home').addEventListener('click', e => { resetView(); e.currentTarget.blur(); });
    let word = '', hints = 0, tip = null, timer = 0, n0 = -1, since = 0;
    return {
        sync() { const s = active && LIVE.has(gameState) ? 'flex' : 'none'; if (box.style.display !== s) box.style.display = s; if (s === 'none') { chip.style.display = 'none'; n0 = -1; } },
        update(n) {
            this.sync(); const a = view.yaw + Math.PI / 4; dial.setAttribute('transform', `rotate(${(view.yaw * 180 / Math.PI).toFixed(1)})`);
            if (player && enemyBase && !enemyBase.isDead) { const dx = enemyBase.pos.x - camera.x, dy = enemyBase.pos.y - camera.y; foe.style.display = ''; foe.setAttribute('transform', `rotate(${(Math.atan2(dx * Math.cos(a) - dy * Math.sin(a), -dx * Math.sin(a) - dy * Math.cos(a)) * 180 / Math.PI).toFixed(1)})`); } else foe.style.display = 'none';
            if (n !== n0 && performance.now() - since > (n > n0 ? 350 : 700)) { since = performance.now(); n0 = n; num.textContent = n; if (n > 0) { const w = document.body.classList.contains('touch') ? 'hidden: tap to look' : 'hidden: click to look'; if (word !== w) chip.lastChild.textContent = word = w; } chip.style.display = n > 0 && gameState === 'playing' ? 'flex' : 'none'; }
        },
        hint() {
            if (hints++ > 1) return; tip?.remove(); clearTimeout(timer);
            if (isPhone()) timer = setTimeout(() => { if (LIVE.has(gameState) && active) this.show(); }, 9200); else this.show();      // a phone has room for one card at a time
        },
        show() {
            const touch = document.body.classList.contains('touch'); tip = document.createElement('div'); tip.id = 'hint3'; const b = document.createElement('b'), p = document.createElement('span');
            b.textContent = 'Spin the world to find hidden enemies'; p.textContent = touch ? 'Drag one finger to spin. Use two fingers to zoom and tilt. Tap to move or attack.' : 'Drag with the right mouse button, or hold Q or E. Scroll to zoom, R to reset. Arrow keys walk the King.'; tip.append(b, p); hud.appendChild(tip); timer = setTimeout(() => this.done(), 11000);
        },
        done() { if (tip) { const t = tip; tip = null; t.style.opacity = '0'; setTimeout(() => t.remove(), 600); } }
    };
})();

/* ============================================================================
   11. JOINING THE GAME: the same functions, answered through the 3D camera
   ============================================================================ */
const _toIso = toIso, _fromIso = fromIso, _inView = inView, _clampToView = clampToView, _inside = insideViewBox, _pickAt = pickAt, _aimBox = aimBox, _camT = cameraTarget, _joy = applyJoystick;
toIso = function (x, y) { if (!in3D()) return _toIso(x, y); if (x === camera.x && y === camera.y) return { x: 0, y: 0 }; const p = proj(x, Math.max(standAt(x, y), WATER), y); return { x: p.x, y: p.y }; };
fromIso = function (sx, sy) { if (!in3D()) return _fromIso(sx, sy); if (joyCall) { const a = view.yaw + Math.PI / 4, c = Math.cos(a), s = Math.sin(a); return { x: c * sx + s * sy, y: -s * sx + c * sy }; } return unproject(sx, sy); };
applyJoystick = function () { joyCall = true; try { return _joy(); } finally { joyCall = false; } };
inView = function (v, margin = 0) { return in3D() ? Math.hypot(v.x - camera.x, v.y - camera.y) <= viewReach() - margin : _inView(v, margin); };
insideViewBox = function (v, mx = 40, my = 60) { return in3D() ? Math.hypot(v.x - camera.x, v.y - camera.y) <= viewReach() - (mx + my) / 2 : _inside(v, mx, my); };
clampToView = function (v, mx = 40, my = 60) { if (!in3D()) return _clampToView(v, mx, my); const R = Math.max(80, viewReach() - (mx + my) / 2), dx = v.x - camera.x, dy = v.y - camera.y, d = Math.hypot(dx, dy); if (d > R) { v.x = camera.x + dx * R / d; v.y = camera.y + dy * R / d; } return v; };
cameraTarget = function () { const t = _camT(); if (!in3D() || !player || t === player.pos) return t; const g = entities.find(q => q.lapis && !q.isDead && player.pos.distanceTo(q.pos) < 600) || isaac; if (!g) return t; const a = view.yaw + Math.PI / 4, d = giantHeight(g) * 0.3; return new Vec2(t.x + d - d * Math.SQRT2 * Math.sin(a), t.y + d - d * Math.SQRT2 * Math.cos(a)); };
// body of a target on screen: top and bottom through the camera
function bodyBox(t) {
    const unit = t instanceof Entity, f = unit ? t._foot === undefined ? footOf(t) : t._foot : heightAt(t.pos.x, t.pos.y), h = unit ? tallOf(t) : t.type === 'cannon' ? 100 : t.type === 'wall' ? 36 : t.type === 'school' ? 60 : 78, a = proj(t.pos.x, f, t.pos.y, {}), b = proj(t.pos.x, f + h, t.pos.y, {}); if (!a.ok || !b.ok) return null;
    const w = (unit ? t.isaac || t.lapis ? h * 0.42 : t.species ? Math.max(t.radius * 2.6, 16) * UNIT_DRAW_SCALE : t.radius * (t.vehicle ? 2.6 : 3) : (t.radius || 20) * 2.2) * a.k; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w, h: Math.abs(a.y - b.y) + w * 0.3 };
}
pickAt = function (mx, my) {
    if (!in3D()) return _pickAt(mx, my); let best = null, bd = Infinity; const x = mx - viewW / 2, y = my - viewH / 2;
    for (const c of commandCandidates()) { const unit = c instanceof Entity; if (unit && c._hid) continue; const b = bodyBox(c); if (!b) continue; const rx = Math.max(17, b.w / 2 + 5), ry = Math.max(18, b.h / 2 + 5), d = Math.hypot((x - b.x) / rx, (y - b.y) / ry); if (d > 1) continue; const s = d * Math.min(rx, 60) + (unit ? 0 : 14); if (s < bd) { bd = s; best = c; } }
    return best;
};
aimBox = function (t) { if (!in3D()) return _aimBox(t); const b = bodyBox(t); return b ? { x: b.x, y: b.y, w: Math.max(16, b.w) + 6, h: Math.max(18, b.h) + 6 } : { x: 1e5, y: 1e5, w: 1, h: 1 }; };
// the flat portraits (animal book, cards) still use the flat map
const flatly = f => function (...a) { flat2d++; try { return f.apply(this, a); } finally { flat2d--; } };
drawAnimal = flatly(drawAnimal); drawVehicle = flatly(drawVehicle); Entity.prototype.draw = flatly(Entity.prototype.draw); Entity.prototype.drawBody = flatly(Entity.prototype.drawBody);
const mine3 = () => window.Ultra === Ultra3D && ultraOn();
const _explode3 = explode; explode = function (pos, radius, dmg, owner) { if (mine3()) blast(pos, clamp(radius / 70, 0.6, 1.7)); return _explode3(pos, radius, dmg, owner); };
const _spawn3 = spawnParticles; spawnParticles = function (pos, color, count) { if (mine3()) { if (count >= 40) blast(pos, 1.7); else addFx({ k: 'hit', x: pos.x, y: pos.y, z: standAt(pos.x, pos.y) + 18, r: 9 + Math.min(count, 16), life: 0.16 }); count = Math.min(count, 26); } return _spawn3(pos, color, count); };

btnCannon.addEventListener('click', () => { if (in3D() && buildMode && document.body.classList.contains('touch')) showToast('Drag to place the tower, then let go'); });
function usePainted(why) {      // the painted Ultra is always there to fall back on
    if (window.Ultra !== Ultra3D) return; active = false; glCanvas.style.display = 'none'; panel.sync(); window.Ultra = Painted; Painted.ready = true; setGfxMode(gfxMode); if (why && gameState === 'playing') showToast(why);
}
glCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); usePainted(); });
Ultra3D._debug = { reveal, scene, cam3, R3, proj, heightAt, standAt, covered, get fx() { return fx; }, layers: { Solid, Glow, Mark, Shade, Ghost }, usePainted, get occluders() { return occluders; }, refreshWorld };
window.Ultra = Ultra3D; Painted.ready = false; setGfxMode(gfxMode);
})();
