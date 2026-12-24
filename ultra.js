/* ============================================================================
   ULTRA GRAPHICS
   A second renderer for the same game. Nothing here changes the rules of play:
   gameLoop() runs the battle, then hands the frame to Ultra.render() instead of
   the classic drawing code. Layers, back to front:
     1. #ultra-gl     WebGL ground: earth, grass, river, sea, streets, cloud shadow
     2. #game-canvas  sprites: cast shadows, scenery, lit units, effects, labels
     3. #ultra-veil   CSS vignette
   Uses the game's own globals (entities, player, region(), toIso() ...).
   ============================================================================ */
(function () {
'use strict';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => a + (b - a) * t;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mixC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const rand = seed => { let s = (seed * 9301 + 49297) % 233280 || 7; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };

/* ---------- Mood of each region: light, haze, how green, and the weather ---------- */
const MOODS = {
    wa:  { amb: [1.06, 0.97, 0.88], tint: 'rgba(255,150,70,0.07)',  haze: '#f3b98c', lush: 0.10, weather: 'dust' },
    nt:  { amb: [1.05, 1.00, 0.88], tint: 'rgba(255,190,80,0.07)',  haze: '#f4d79a', lush: 0.45, weather: 'seeds' },
    sa:  { amb: [1.05, 1.00, 0.92], tint: 'rgba(255,205,130,0.06)', haze: '#f0ddb0', lush: 0.35, weather: 'pollen' },
    act: { amb: [1.00, 1.01, 0.96], tint: 'rgba(190,215,255,0.05)', haze: '#d5e2ea', lush: 0.60, weather: 'leaves' },
    qld: { amb: [0.94, 1.02, 0.95], tint: 'rgba(60,150,120,0.07)',  haze: '#cfe9df', lush: 1.00, weather: 'rain' },
    nsw: { amb: [1.05, 1.01, 0.95], tint: 'rgba(255,220,170,0.05)', haze: '#d9ecf5', lush: 0.00, weather: 'spray' },
    tas: { amb: [0.90, 0.97, 1.04], tint: 'rgba(90,130,190,0.12)',  haze: '#d3dfe8', lush: 0.70, weather: 'snow' },
    mel: { amb: [0.80, 0.76, 0.92], tint: 'rgba(38,30,92,0.26)',    haze: '#6f5a8c', lush: 0.80, weather: 'dusk' }
};
const regionKey = () => { if (isIslandMode) return 'qld'; const R = region(); for (const k in REGIONS) if (REGIONS[k] === R) return k; return 'wa'; };

/* ============================================================================
   1. GROUND SHADER
   ============================================================================ */
function noiseTexture(N) {
    const out = new Uint8Array(N * N * 4);
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    const perlin = (freq, seed) => {              // tileable gradient noise
        const r = rand(seed), g = [];
        for (let i = 0; i < freq * freq; i++) { const a = r() * TAU; g.push([Math.cos(a), Math.sin(a)]); }
        return (x, y) => {
            const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fade(fx), v = fade(fy);
            const d = (ix, iy) => { const q = g[((Y + iy) % freq) * freq + (X + ix) % freq]; return q[0] * (fx - ix) + q[1] * (fy - iy); };
            return mix(mix(d(0, 0), d(1, 0), u), mix(d(0, 1), d(1, 1), u), v);
        };
    };
    const fbm = (f0, oct, seed) => {
        const L = []; for (let i = 0; i < oct; i++) L.push(perlin(f0 << i, seed + i * 17));
        return (x, y) => { let s = 0, a = 1; for (let i = 0; i < oct; i++) { const f = f0 << i; s += L[i](x * f, y * f) * a; a *= 0.55; } return clamp(0.5 + s * 0.72, 0, 1); };
    };
    const R = fbm(4, 4, 11), G = fbm(20, 3, 71), A = fbm(6, 4, 201);
    const C = 14, rr = rand(5), pts = []; for (let i = 0; i < C * C; i++) pts.push([rr(), rr()]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N, i = (y * N + x) * 4;
        const cx = Math.floor(u * C), cy = Math.floor(v * C); let best = 9;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
            const p = pts[((cy + oy + C) % C) * C + (cx + ox + C) % C];
            const d = Math.hypot(cx + ox + p[0] - u * C, cy + oy + p[1] - v * C); if (d < best) best = d;
        }
        out[i] = R(u, v) * 255; out[i + 1] = G(u, v) * 255; out[i + 2] = clamp(best, 0, 1) * 255; out[i + 3] = A(u, v) * 255;
    }
    return out;
}

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `
precision highp float;
uniform vec2 uView, uCam; uniform float uScale, uT;
uniform vec3 uField, uFloor, uTuftA, uTuftB, uAmb, uHaze, uStone;
uniform float uLush; uniform int uSea, uRiv, uCity;
uniform float uM[14]; uniform vec4 uF; uniform vec4 uLots[9]; uniform vec4 uBase;
uniform sampler2D uN;
vec4 N(vec2 p){ return texture2D(uN, p); }
float riverY(float x){ return uM[0] + uM[1]*sin(x*0.006+uM[2]) + uM[3]*sin(x*0.017+uM[4]); }
float coastE(float y){ return 430.0+uM[5]+50.0*sin(y*0.009+uM[6])+25.0*sin(y*0.023+uM[7]); }
float coastW(float y){ return -(400.0+uM[8]+45.0*sin(y*0.011+uM[9])+20.0*sin(y*0.027+uM[10])); }
float sandE(float y){ return 165.0+35.0*sin(y*0.01+uM[11])+15.0*sin(y*0.031+uM[12]); }
float sandW(float y){ return -(165.0+30.0*sin(y*0.012+uM[13])+15.0*sin(y*0.027+uBase.w)); }
float seaD(vec2 w){
  if(uSea==0) return -9999.0;
  if(uSea==4) return length(w)-385.0;
  if(uSea==3) return max(w.x-sandE(w.y), sandW(w.y)-w.x);
  float d = w.x-coastE(w.y);
  if(uSea==2) d = max(d, coastW(w.y)-w.x);
  return d;
}
float box(vec2 p, vec4 r){ vec2 c=(r.xy+r.zw)*0.5, h=(r.zw-r.xy)*0.5; vec2 q=abs(p-c)-h; return length(max(q,0.0))+min(max(q.x,q.y),0.0); }
// light from the upper left, across a height field sampled from the noise
float relief(vec2 q, float e){ return (N(q+vec2(e,e*0.8)).g - N(q-vec2(e,e*0.8)).g); }

vec3 water(vec2 w, vec2 iso, float depth01, vec2 flow, vec3 shallow, vec3 deep, float calm){
  vec2 a = iso*vec2(0.0042,0.0084);
  float n1 = N(a + flow*uT*0.011).a, n2 = N(a*2.3 - flow.yx*uT*0.017 + 0.37).a, n3 = N(a*5.1 + flow*uT*0.03).g;
  float h = n1*0.5+n2*0.32+n3*0.18;
  vec3 c = mix(shallow, deep, smoothstep(0.0,1.0,depth01 + (h-0.5)*0.35));
  // slopes facing the sky pick up its colour
  float s1 = N(a*2.3 - flow.yx*uT*0.017 + 0.37 + vec2(0.0,0.012)).a - n2;
  float s2 = N(a*5.1 + flow*uT*0.03 + vec2(0.0,0.02)).g - n3;
  float sl = s1*2.2 + s2*1.4;
  c += uHaze*max(sl,0.0)*0.55*calm; c *= 1.0 - max(-sl,0.0)*0.55;
  float glint = pow(clamp(n3*0.62+n2*0.52+sl*0.4,0.0,1.0), 15.0)*3.0;
  c += vec3(1.0,0.95,0.82)*min(glint,0.9)*calm;
  return c;
}
float caustic(vec2 w){
  float a = N(w*0.0052 + vec2(uT*0.012, uT*0.007)).b, b = N(w*0.0061*vec2(-1.0,1.0) + vec2(uT*0.009,-uT*0.011)).b;
  return pow(clamp(max(a,b)*1.05,0.0,1.0),4.0);
}

vec3 earth(vec2 w, vec2 iso, float ds){
  float macro = N(w/1150.0).r, mid = N(w/330.0+0.31).a, fine = N(vec2(w.x*0.8-w.y*0.6, w.x*0.6+w.y*0.8)/260.0).g, grain = N(vec2(w.x*0.38-w.y*0.92, w.x*0.92+w.y*0.38)/150.0).g;
  vec2 wr = vec2(w.x*0.8-w.y*0.6, w.x*0.6+w.y*0.8);
  float lite = (N(wr/900.0+0.006).a - N(wr/900.0-0.006).a)*0.8 + relief(wr/520.0,0.006)*0.45;
  vec3 dry = uField*mix(0.86,1.12,smoothstep(0.25,0.75,macro*0.6+mid*0.4));
  dry = mix(dry, dry*vec3(1.07,1.0,0.91), smoothstep(0.42,0.7,mid));
  dry *= 0.94+0.12*grain;
  // embedded pebbles
  vec4 cell = N(w/210.0); float peb = smoothstep(0.17,0.09,cell.b)*step(0.52,mid);
  dry = mix(dry, uStone*(0.85+0.9*lite+0.35*grain), peb*0.75);
  // grass: tall thin noise on the screen, so it reads as blades standing up
  vec2 q1 = vec2(iso.x*0.80-iso.y*0.60, iso.x*0.60+iso.y*0.80), q2 = vec2(iso.x*0.45+iso.y*0.89, -iso.x*0.89+iso.y*0.45);
  float blades = N(q1/620.0).g*0.5 + N(q2/390.0).a*0.5;
  float cover = smoothstep(0.60-uLush*0.60, 0.86-uLush*0.42, mid*0.62+macro*0.38+ (fine-0.5)*0.22);
  vec3 g1 = mix(uField, uTuftB, 0.40)*0.84, g2 = mix(uField, uTuftA, 0.42)*1.07;
  vec3 grass = mix(g1, g2, smoothstep(0.30,0.72,blades));
  grass = mix(grass, grass*vec3(1.10,1.04,0.84), smoothstep(0.45,0.75,macro));
  vec3 c = mix(dry, grass, cover*0.85);
  c *= 1.0 + clamp(lite,-0.25,0.25)*0.62;
  return c;
}
vec3 litter(vec2 w, vec2 iso){
  float a = N(w/240.0).a, b = N(vec2(w.x*0.8-w.y*0.6, w.x*0.6+w.y*0.8)/190.0).g, l = relief(vec2(w.x*0.38-w.y*0.92, w.x*0.92+w.y*0.38)/330.0,0.006);
  vec3 c = uFloor*mix(0.72,1.40,a)*(0.85+0.3*b);
  float leaf = smoothstep(0.24,0.12,N(w/150.0+0.4).b);
  c = mix(c, mix(uFloor,uTuftB,0.5)*1.1, leaf*0.5);
  return c*(1.0+l*0.8);
}

vec3 city(vec2 w, vec2 iso){
  float g = N(w/60.0).g, m = N(w/400.0).a, l = relief(w/50.0,0.02);
  float mow = 0.5+0.5*sin((w.x+w.y)*0.16);
  float bl = N(vec2(iso.x*0.8-iso.y*0.6, iso.x*0.6+iso.y*0.8)/420.0).g;
  vec3 c = mix(vec3(0.27,0.37,0.17), vec3(0.34,0.44,0.20), smoothstep(0.25,0.75,bl))*(0.86+0.3*m)*(0.95+0.07*mow);
  vec3 tar = vec3(0.225,0.228,0.25)*(0.80+0.32*g+0.22*(m-0.5));
  tar *= 1.0+l*0.4; tar = mix(tar, tar*0.72, smoothstep(0.62,0.8,N(w/130.0+0.2).a));
  float crack = smoothstep(0.035,0.0,abs(N(w/520.0+0.7).r-0.5))*step(0.5,N(w/700.0).a); tar *= 1.0-0.35*crack;
  for(int i=0;i<9;i++){ float d=box(w,uLots[i]); c=mix(c, vec3(0.62,0.60,0.57)*(0.9+0.2*g), smoothstep(5.0,4.0,d)); c=mix(c, tar*1.12, smoothstep(0.8,-0.8,d)); }
  vec2 q=vec2(1e4); for(int i=-1;i<=1;i++){ q.x=min(q.x,abs(w.x-float(i)*400.0)); q.y=min(q.y,abs(w.y-float(i)*300.0)); }
  float r=min(q.x,q.y);
  if(r<46.0){
    float slab = step(0.94,fract((q.x<q.y?w.y:w.x)/14.0));
    vec3 path = vec3(0.66,0.64,0.61)*(0.88+0.24*g)*(1.0-0.22*slab);
    c = mix(c, path, smoothstep(46.0,45.0,r));
    c = mix(c, vec3(0.80,0.79,0.76), smoothstep(37.5,36.5,r));          // kerb
    c = mix(c, tar*0.55, smoothstep(35.6,34.6,r));                       // gutter
    c = mix(c, tar, smoothstep(33.0,31.0,r));
    bool cross1 = q.x<35.0 && q.y<35.0;
    float wear = 0.55+0.45*smoothstep(0.3,0.55,g);
    if(!cross1 && r<35.0){
      float along = q.x<q.y? w.y : w.x, off = r;
      float dash = step(fract(along/28.0),0.5)*smoothstep(1.5,0.9,off);
      float edge = smoothstep(1.2,0.6,abs(off-30.0));
      c = mix(c, vec3(0.93,0.91,0.84), max(dash,edge*0.75)*wear);
      float o = q.x<q.y? abs(q.y) : abs(q.x);
      if(o>39.0 && o<55.0){ float z=step(fract((q.x<q.y?w.x:w.y)/10.0+0.25),0.55); c=mix(c,vec3(0.92),z*wear*0.9); }
    }
  }
  // rain-washed patches mirror the evening sky
  float wet = smoothstep(0.52,0.80,N(w/520.0+0.13).r)*smoothstep(34.0,26.0,r);
  float rip = N(iso*vec2(0.01,0.02)+uT*0.01).a;
  c = mix(c, mix(vec3(0.24,0.23,0.36),vec3(0.62,0.50,0.62),smoothstep(0.30,0.8,rip)), wet*0.42);
  return c;
}

void main(){
  vec2 sp = vec2(gl_FragCoord.x, uView.y*uScale-gl_FragCoord.y)/uScale;
  vec2 iso = sp-uView*0.5+uCam;
  vec2 w = vec2(iso.y+iso.x*0.5, iso.y-iso.x*0.5);
  vec3 c;
  float wob = N(w/170.0).a-0.5, wob2 = N(w/48.0).g-0.5;
  float ds = seaD(w);
  if(uCity==1){ c = city(w, iso); }
  else {
    float outside = uSea==4 ? -99.0 : max(max(uF.x-w.x, w.x-uF.y), max(uF.z-w.y, w.y-uF.w));
    c = earth(w, iso, ds);
    if(uSea!=4){
      // worn trail and trampled ground around both villages
      float along = clamp(w.y,-400.0,350.0);
      float td = length(vec2(w.x+wob*26.0+sin(w.y*0.02)*5.0, w.y-along)) + wob2*9.0;
      float yard = min(length(w-uBase.xy), length(w-vec2(uBase.x,uBase.z)))-62.0+wob*34.0+wob2*14.0;
      float worn = max(smoothstep(21.0,11.0,td), smoothstep(14.0,-10.0,yard));
      vec3 tr = mix(uField, vec3(0.60,0.45,0.30), 0.45)*(0.90+0.20*N(w/80.0).g)*(1.0+relief(w/90.0,0.014)*0.5);
      tr *= 1.0-0.22*smoothstep(3.0,1.0,abs(abs(w.x+wob*26.0+sin(w.y*0.02)*5.0)-6.5))*step(abs(w.y+25.0),370.0);
      c = mix(c, tr, worn*0.80);
      // forest floor beyond the clearing, with a ragged, shaded edge
      float e = outside + wob*46.0 + wob2*16.0;
      vec3 fl = litter(w, iso);
      c *= 1.0-0.30*smoothstep(-85.0,-4.0,e);
      c = mix(c, fl, smoothstep(-9.0,9.0,e));
      c *= 1.0-0.28*smoothstep(20.0,150.0,e);
    }
    // beach
    if(uSea>0){
      float b = ds + wob*24.0 + wob2*8.0;
      float rip = N(vec2(w.x/95.0+wob*0.4, w.y/260.0)).g;
      vec3 sand = vec3(0.90,0.80,0.58)*(0.93+0.12*rip)*(1.0+relief(w/130.0,0.012)*0.45);
      float full = uSea==3||uSea==4 ? 0.0 : 1.0;
      float sandy = full>0.5 ? smoothstep(-60.0,-44.0,b) : max(0.35, smoothstep(-70.0,-30.0,b));
      c = mix(c, sand, sandy);
    }
    // river
    if(uRiv==1){
      float ry=riverY(w.x), sgn=w.y-ry, d=abs(sgn)-32.0;
      float nd = d + wob*7.0 + wob2*4.0;
      if(d<34.0 && ds<4.0){
        vec3 mud = vec3(0.34,0.245,0.15)*(0.85+0.34*N(w/60.0).g)*(1.0+relief(w/70.0,0.016)*0.8);
        c = mix(c, mix(c,mud,0.9), smoothstep(20.0,7.0,nd));
        c *= 1.0+0.20*smoothstep(4.0,0.0,abs(nd-13.0))*(sgn<0.0?-1.0:1.0);   // lip of the bank catches light on the near side
        c *= 1.0-0.45*smoothstep(7.0,0.5,nd);                                   // wet edge
        float wd = d + wob2*3.0;
        float k = clamp(-wd/30.0,0.0,1.0);
        vec3 wc = water(w, iso, k*1.15, vec2(1.0,0.12), vec3(0.23,0.47,0.44), vec3(0.055,0.23,0.29), 0.85);
        wc += vec3(0.55,0.75,0.6)*caustic(w)*0.35*(1.0-k);
        wc *= 1.0-0.42*smoothstep(-15.0,0.0,wd)*(sgn<0.0?1.0:0.35);             // bank shadow
        float foam = smoothstep(0.60,0.72,N(vec2(w.x/75.0-uT*0.09, w.y/60.0)).g + 0.16*smoothstep(-7.0,0.0,wd)-0.05);
        wc = mix(wc, vec3(0.86,0.94,0.92), foam*smoothstep(-9.0,-1.0,wd)*0.6);
        c = mix(c, wc, smoothstep(1.2,-1.2,wd));
      }
    }
    if(uSea>0){
      float swash = 5.0*sin(uT*0.9 + w.y*0.012) + wob2*9.0;
      float s = ds - swash*0.6;
      c = mix(c, c*vec3(0.62,0.60,0.62)+uHaze*0.06, smoothstep(-17.0,-5.0,s)*step(ds,30.0)*(uRiv==1? smoothstep(28.0,40.0,abs(w.y-riverY(w.x))) : 1.0));
      if(s>-3.0){
        float k = clamp(ds/210.0,0.0,1.0);
        vec3 shallow = mix(vec3(0.42,0.80,0.76), vec3(0.09,0.52,0.63), smoothstep(0.0,0.30,k));
        vec3 wc = water(w, iso, smoothstep(0.12,1.0,k), vec2(-0.7,0.35), shallow, vec3(0.018,0.20,0.36), 1.0);
        wc += vec3(0.8,1.0,0.9)*caustic(w)*0.42*smoothstep(85.0,5.0,ds);
        wc = mix(mix(vec3(0.80,0.74,0.55),wc,0.45), wc, smoothstep(0.0,22.0,ds));
        // breakers rolling in
        float ph = ds*0.085 + uT*0.75 + N(w/300.0).r*7.0;
        float crest = pow(0.5+0.5*sin(ph), 7.0)*smoothstep(125.0,12.0,ds);
        float lace = smoothstep(0.36,0.66,N(w/90.0+vec2(uT*0.012,0.0)).g + 0.10*crest);
        wc = mix(wc, vec3(0.95,0.99,0.98), clamp(crest*lace*1.15,0.0,0.92));
        wc *= 1.0-0.16*pow(0.5+0.5*sin(ph+0.9),6.0)*smoothstep(125.0,12.0,ds);
        // lacy edge of the last wave
        float edge = smoothstep(11.0,0.0,s)*smoothstep(0.30,0.58,N(w/62.0+uT*0.006).g+0.22*smoothstep(5.0,0.0,s));
        wc = mix(wc, vec3(0.98), edge*0.92);
        // whitecaps far out
        wc = mix(wc, vec3(0.9,0.97,1.0), smoothstep(0.735,0.80,N(iso*vec2(0.0045,0.012)+vec2(uT*0.006,0.0)).g)*smoothstep(140.0,320.0,ds)*0.55);
        c = mix(c, wc, smoothstep(-2.5,1.5,s));
      }
    }
  }
  // drifting cloud shadow
  float cl = N(w/2100.0+vec2(uT*0.0042,uT*0.0024)).r*0.75 + N(w/800.0+vec2(uT*0.006,0.0)).a*0.25;
  c *= 1.0-0.24*smoothstep(0.50,0.66,cl);
  c += vec3(1.0,0.86,0.6)*0.045*smoothstep(0.46,0.34,cl);
  c *= uAmb;
  // a little distance haze towards the top of the view
  c = mix(c, uHaze*uAmb, 0.13*smoothstep(0.55,0.0,sp.y/uView.y));
  c = mix(vec3(dot(c,vec3(0.3,0.59,0.11))), c, 1.03);
  gl_FragColor = vec4(c,1.0);
}`;

const Ground = {
    cv: null, gl: null, ok: false, u: {}, res: 1,
    init() {
        const cv = this.cv = document.createElement('canvas'); cv.id = 'ultra-gl';
        cv.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;z-index:0;pointer-events:none;display:none';
        canvas.parentNode.insertBefore(cv, canvas);
        cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ok = false; });
        cv.addEventListener('webglcontextrestored', () => this.build());
        const o = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
        this.gl = cv.getContext('webgl', o);
        this.build();
    },
    build() {
        const gl = this.gl; if (!gl) return;
        try {
            const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
            const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
            gl.useProgram(p);
            const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            const a = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
            const N = 512; this.noise = this.noise || noiseTexture(N);
            gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.noise);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.REPEAT);
            this.u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
            for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace('[0]', ''); this.u[nm] = gl.getUniformLocation(p, nm); }
            this.ok = true;
        } catch (err) { console.warn('Ultra ground shader unavailable, using the classic ground:', err.message); this.ok = false; }
    },
    resize(q) {
        if (!this.gl) return;
        this.res = Math.min(q, 1.5);
        this.cv.width = Math.round(viewW * this.res); this.cv.height = Math.round(viewH * this.res);
        this.gl.viewport(0, 0, this.cv.width, this.cv.height);
    },
    draw(cam, time) {
        const gl = this.gl, u = this.u, M = MAPV, R = isIslandMode ? REGIONS.qld : region(), md = MOODS[regionKey()];
        const c3 = (n, h) => { const c = rgb(h); gl.uniform3f(u[n], c[0] / 255, c[1] / 255, c[2] / 255); };
        gl.uniform2f(u.uView, viewW, viewH); gl.uniform2f(u.uCam, cam.x, cam.y); gl.uniform1f(u.uScale, this.res); gl.uniform1f(u.uT, (time * 0.001) % 100000);
        c3('uField', R.field || '#55683c'); c3('uFloor', R.floor || '#33432a'); c3('uTuftA', (R.tuft || ['#8f9a4a'])[0]); c3('uTuftB', (R.tuft || ['', '#77823c'])[1]);
        c3('uStone', R.stone || '#8a8a84'); c3('uHaze', md.haze); gl.uniform3f(u.uAmb, ...md.amb); gl.uniform1f(u.uLush, md.lush);
        gl.uniform1i(u.uSea, isIslandMode ? 4 : { coast: 1, islands: 2, sandbank: 3 }[currentTerrain] || 0);
        gl.uniform1i(u.uRiv, riverActive() ? 1 : 0); gl.uniform1i(u.uCity, isCity() ? 1 : 0);
        gl.uniform1fv(u.uM, [M.rY, M.rA, M.rP, M.rA2, M.rP2, M.cW, M.cP, M.cP2, M.wW, M.wP, M.wP2, M.sP, M.sP2, M.tP]);
        gl.uniform4f(u.uF, FIELD.minX, FIELD.maxX, FIELD.minY, FIELD.maxY); gl.uniform4f(u.uBase, 0, 350, -400, M.tP2);
        gl.uniform4fv(u.uLots, CITY_STORES.flatMap(s => [s.lot.x0, s.lot.y0, s.lot.x1, s.lot.y1]));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
};

/* ============================================================================
   2. PAINTED SPRITES  (made once, at high resolution, then stamped)
   ============================================================================ */
const _sp = new Map();
const cached = (key, fn) => { let v = _sp.get(key); if (!v) { v = fn(); _sp.set(key, v); } return v; };
/* A sprite: canvas, the scale it was painted at, the ground anchor, and a small black copy for its shadow */
function sprite(w, h, ax, ay, k, paint, light = 1) {
    const c = mk(w * k, h * k), x = c.getContext('2d');
    x.scale(k, k); x.translate(ax, ay); x.lineCap = 'round'; x.lineJoin = 'round';
    paint(x);
    if (light) rim(c, k, light);
    const s = mk(w * k / 3, h * k / 3), y = s.getContext('2d');
    y.drawImage(c, 0, 0, s.width, s.height); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#000'; y.fillRect(0, 0, s.width, s.height);
    return { c, s, w, h, ax, ay };
}
/* Edge light from the upper left, soft shade to the lower right */
function rim(c, k, amt) {
    const w = c.width, h = c.height, t = mk(w, h), x = t.getContext('2d'), y = c.getContext('2d');
    const pass = (dx, dy, col) => {
        x.globalCompositeOperation = 'copy'; x.drawImage(c, 0, 0); x.globalCompositeOperation = 'destination-out'; x.drawImage(c, dx * k, dy * k);
        x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, w, h);
        y.save(); y.setTransform(1, 0, 0, 1, 0, 0); y.globalCompositeOperation = 'source-atop'; y.drawImage(t, 0, 0); y.restore();
    };
    pass(-3, -1.6, `rgba(12,10,40,${0.24 * amt})`); pass(-1.4, -0.8, `rgba(12,10,40,${0.22 * amt})`); pass(1, 1.2, `rgba(255,240,205,${0.42 * amt})`);
}
function stamp(x, sp, px, py, s = 1, sway = 0, flip = 1) {
    if (sway || flip !== 1) { x.save(); x.transform(flip, 0, -sway, 1, px, py); x.drawImage(sp.c, -sp.ax * s, -sp.ay * s, sp.w * s, sp.h * s); x.restore(); }
    else x.drawImage(sp.c, px - sp.ax * s, py - sp.ay * s, sp.w * s, sp.h * s);
}
/* Cast shadow of a sprite: laid down on the ground, to the right and slightly back */
const SHX = 0.72, SHY = 0.26;
function castSprite(x, sp, px, py, s = 1, flip = 1) {
    x.save(); x.transform(flip, 0, -SHX, SHY, px, py); x.drawImage(sp.s, -sp.ax * s, -sp.ay * s, sp.w * s, sp.h * s); x.restore();
}

/* A crown of leaves: each clump is shaded as a ball lit from the upper left */
function foliage(x, clumps, pal, r, o = {}) {
    const size = o.leaf || 2.6, dens = o.density || 0.11, P = pal.map(rgb), n = P.length - 1;
    const minY = Math.min(...clumps.map(c => c[1] - c[2])), maxY = Math.max(...clumps.map(c => c[1] + c[2]));
    for (const [cx, cy, cr] of clumps) {
        if (o.base !== 0) { x.fillStyle = css(P[0], o.base || 0.9); x.beginPath(); x.ellipse(cx, cy, cr * 0.86, cr * 0.76, 0, 0, TAU); x.fill(); }
        const L = [];
        for (let i = 0, N = cr * cr * dens * Math.PI; i < N; i++) {
            const a = r() * TAU, d = Math.sqrt(r()) * 1.04, ux = Math.cos(a) * d, uy = Math.sin(a) * d, z = Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy));
            const hgt = 1 - (cy + uy * cr - minY) / (maxY - minY);
            L.push([ux, uy, clamp((ux * -0.5 + uy * -0.62 + z * 0.55) * 0.5 + 0.28 + hgt * 0.24 + (r() - 0.5) * 0.34, 0, 0.999)]);
        }
        L.sort((p, q) => p[2] - q[2]);
        for (const [ux, uy, l] of L) {
            const f = l * n, i = Math.floor(f); x.fillStyle = css(mixC(P[i], P[Math.min(n, i + 1)], f - i));
            x.beginPath(); x.ellipse(cx + ux * cr, cy + uy * cr * 0.88, size * (0.7 + r() * 0.6), size * (o.thin || 0.5), (o.droop ? 1.2 + (r() - 0.5) : r() * 3.14), 0, TAU); x.fill();
        }
    }
}
/* Tapered, shaded limb with bark */
function limb(x, pts, w0, w1, dark, light, r) {
    const N = 14, P = [], at = t => { const n = pts.length - 1; if (n === 1) return [mix(pts[0][0], pts[1][0], t), mix(pts[0][1], pts[1][1], t)]; const [a, b, c] = pts, u = 1 - t; return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]; };
    for (let i = 0; i <= N; i++) P.push(at(i / N));
    const side = (o0, o1, col) => {
        x.fillStyle = col; x.beginPath();
        const e = (i, o) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = mix(w0, w1, i / N); return [P[i][0] + dy / l * w * o, P[i][1] - dx / l * w * o]; };
        for (let i = 0; i <= N; i++) { const q = e(i, o0); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }
        for (let i = N; i >= 0; i--) { const q = e(i, o1); x.lineTo(q[0], q[1]); }
        x.fill();
    };
    const d = rgb(dark), l = rgb(light);
    side(-1, 1, css(d)); side(-1, 0.45, css(mixC(d, l, 0.45))); side(-0.85, -0.1, css(l));
    if (r) for (let i = 0; i < 16; i++) { const t = r(), q = at(t), w = mix(w0, w1, t); x.strokeStyle = r() < 0.5 ? css(d, 0.5) : css(mixC(l, [255, 255, 255], 0.3), 0.4); x.lineWidth = 0.5; x.beginPath(); const ox = (r() - 0.5) * w * 1.6; x.moveTo(q[0] + ox, q[1]); x.lineTo(q[0] + ox + (r() - 0.5) * 1.5, q[1] - 2 - r() * 5); x.stroke(); }
}
function frond(x, x0, y0, ang, len, drop, col, col2, w = 5) {
    const ex = x0 + Math.cos(ang) * len, ey = y0 + Math.sin(ang) * len * 0.55 + drop, mx = x0 + Math.cos(ang) * len * 0.55, my = y0 + Math.sin(ang) * len * 0.6 - len * 0.22;
    for (let i = 1; i <= 15; i++) {
        const t = i / 15, u = 1 - t, px = u * u * x0 + 2 * u * t * mx + t * t * ex, py = u * u * y0 + 2 * u * t * my + t * t * ey;
        const tx = 2 * u * (mx - x0) + 2 * t * (ex - mx), ty = 2 * u * (my - y0) + 2 * t * (ey - my), a = Math.atan2(ty, tx), L = w * 2.1 * Math.sin(Math.PI * (0.16 + t * 0.78));
        for (const sd of [-1, 1]) { const b = a + sd * 0.95; x.strokeStyle = sd < 0 ? col2 : col; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(b) * L * 0.6, py + Math.sin(b) * L * 0.5, px + Math.cos(b) * L, py + Math.sin(b) * L * 0.8 + L * 0.35); x.stroke(); }
    }
    x.strokeStyle = col2; x.lineWidth = 1; x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(mx, my, ex, ey); x.stroke();
}

const GREENS = {
    rainforest: [['#04210f', '#0c3d1c', '#186a2c', '#359040', '#8cc45a'], ['#06281a', '#0e4a2c', '#1c7540', '#48a052', '#a4d472'], ['#0a2a0c', '#1f4c12', '#3a7a1e', '#69a432', '#c2da62']],
    redgum: [['#232d17', '#3d4b24', '#5d6d35', '#869448', '#bcc277'], ['#26321c', '#445228', '#67783c', '#93a150', '#c9ca82'], ['#2a2f16', '#4b4f24', '#70733a', '#9c9c50', '#cfc884']],
    snowgum: [['#2a3a30', '#465b46', '#6a8262', '#94a981', '#c9d4a9'], ['#2c3b34', '#4c6250', '#728b70', '#a0b48e', '#d4dcb6'], ['#30392a', '#525f3f', '#7a885a', '#a5b07a', '#d8dba4']],
    angophora: [['#1d3016', '#345022', '#567634', '#82a04a', '#bfcf7c'], ['#22341a', '#3c5628', '#5f7e3c', '#8ca952', '#c9d486'], ['#2a3214', '#4b5421', '#707c36', '#9ea64c', '#d6d27e']],
    boab: [['#2f3d14', '#4d6420', '#76903a', '#a3ba58', '#d5de8e']]
};
const S0 = 64, KS = 2;      // trees are painted for a trunk size of 64
function treeSprite(style, v) {
    return cached('t:' + style + v, () => sprite(S0 * 3.6, S0 * 3.1, S0 * 1.8, S0 * 2.85, KS * 0.9, x => {
        const r = rand(style.length * 131 + v * 37 + 5), s = S0, j = a => (r() - 0.5) * a * s;
        const pals = GREENS[style], pal = pals && pals[v % pals.length];
        // roots and litter so it sits in the ground
        x.fillStyle = 'rgba(20,14,8,0.35)'; x.beginPath(); x.ellipse(0, 0, s * 0.42, s * 0.16, 0, 0, TAU); x.fill();
        if (style === 'rainforest') {
            const top = -s * (1.25 + r() * 0.2);
            for (const sd of [-1, 1]) { x.fillStyle = sd < 0 ? '#6b5138' : '#35271a'; x.beginPath(); x.moveTo(sd * s * 0.05, -s * 0.6); x.quadraticCurveTo(sd * s * 0.1, -s * 0.12, sd * s * 0.36, s * 0.02); x.lineTo(0, s * 0.03); x.fill(); }
            limb(x, [[0, 0], [j(0.15), -s * 0.7], [0, top]], s * 0.13, s * 0.08, '#33251a', '#82694c', r);
            const C = []; for (let i = 0; i < 9; i++) { const a = r() * TAU, d = r() * 0.62; C.push([Math.cos(a) * d * s, top - s * 0.2 + Math.sin(a) * d * s * 0.62, s * (0.36 + r() * 0.2)]); }
            C.sort((a, b) => a[1] - b[1]); C.push([-s * 0.2, top - s * 0.45, s * 0.46]); foliage(x, C, pal, r, { leaf: 3, density: 0.12 });
            x.strokeStyle = 'rgba(40,80,30,0.8)'; x.lineWidth = 1; for (let i = 0; i < 4; i++) { const vx = j(1), y0 = top + s * 0.25; x.beginPath(); x.moveTo(vx, y0); x.quadraticCurveTo(vx + j(0.2), y0 + s * 0.3, vx + j(0.1), y0 + s * (0.35 + r() * 0.4)); x.stroke(); }
        } else if (style === 'boab') {
            const W = 0.42 + r() * 0.12, H = 1.15 + r() * 0.2, g = x.createLinearGradient(-s * W, 0, s * W, 0);
            g.addColorStop(0, '#b9a48d'); g.addColorStop(0.32, '#d8c6ae'); g.addColorStop(0.7, '#94806c'); g.addColorStop(1, '#55463b');
            x.fillStyle = g; x.beginPath(); x.moveTo(-s * W * 0.72, s * 0.03); x.bezierCurveTo(-s * W * 1.35, -s * 0.42, -s * W * 0.95, -s * 0.95, -s * 0.13, -s * H); x.lineTo(s * 0.13, -s * H); x.bezierCurveTo(s * W * 0.95, -s * 0.95, s * W * 1.35, -s * 0.42, s * W * 0.72, s * 0.03); x.quadraticCurveTo(0, s * 0.1, -s * W * 0.72, s * 0.03); x.fill();
            x.save(); x.clip(); for (let i = 0; i < 90; i++) { const px = j(W * 2.3), py = -r() * s * H, l = 4 + r() * 13; x.strokeStyle = r() < 0.55 ? 'rgba(70,52,40,0.28)' : 'rgba(255,240,215,0.24)'; x.lineWidth = 0.6 + r() * 0.8; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px * 1.08, py + l * 0.5, px, py + l); x.stroke(); }
            for (let i = 0; i < 3; i++) { x.strokeStyle = 'rgba(60,42,32,0.16)'; x.lineWidth = 1.4; const py = -s * (0.12 + i * 0.3); x.beginPath(); x.moveTo(-s * W, py); x.quadraticCurveTo(0, py + 7, s * W, py); x.stroke(); } x.restore();
            const tips = []; for (let i = 0; i < 9; i++) { const a = -Math.PI * (0.06 + 0.88 * (i + r() * 0.5) / 9), l = s * (0.5 + r() * 0.32), ex = Math.cos(a) * l * 1.2, ey = -s * H + Math.sin(a) * l * 0.95; limb(x, [[j(0.12), -s * H * 0.97], [ex * 0.45, -s * H + (ey + s * H) * 0.25], [ex, ey]], s * 0.055, s * 0.015, '#6a594b', '#b5a18a'); tips.push([ex, ey, s * (0.17 + r() * 0.08)]); tips.push([ex * 0.72 + j(0.1), ey * 0.98 - r() * 6, s * 0.13]); }
            foliage(x, tips, GREENS.boab[0], r, { leaf: 2.3, density: 0.17, base: 0.35 });
        } else if (style === 'pandanus') {
            const lean = (v % 3 - 1) * 0.28, tx = lean * s, ty = -s * (1.35 + r() * 0.2);
            for (let k = -3; k <= 3; k++) limb(x, [[k * s * 0.09, s * 0.02 + Math.abs(k) * -1], [lean * s * 0.1, -s * 0.36]], s * 0.025, s * 0.03, '#4d3924', '#a58660');
            limb(x, [[lean * s * 0.1, -s * 0.3], [lean * s * 0.2, -s * 0.9], [tx, ty]], s * 0.075, s * 0.055, '#54402a', '#b2946c', r);
            for (const [hx, hy, sc] of [[tx, ty, 1], [tx - s * 0.3, ty + s * 0.3, 0.72], [tx + s * 0.32, ty + s * 0.24, 0.75]]) {
                if (sc < 1) limb(x, [[lean * s * 0.5, -s * 0.9], [hx, hy + s * 0.1], [hx, hy]], s * 0.045, s * 0.035, '#54402a', '#b2946c');
                const F = []; for (let i = 0; i < 34; i++) F.push(r() * TAU); F.sort((a, b) => Math.sin(b) - Math.sin(a));
                F.forEach((a, i) => { const l = s * sc * (0.5 + r() * 0.25), up = Math.sin(a) < 0, c = up ? ['#5e8f38', '#83ad4c', '#a9c766'][i % 3] : ['#24421a', '#335a22', '#487830'][i % 3]; x.strokeStyle = c; x.lineWidth = 2.6 * sc; const ex = hx + Math.cos(a) * l, ey = hy + Math.sin(a) * l * 0.55 + (up ? 0 : s * 0.1) + s * 0.1; x.beginPath(); x.moveTo(hx, hy); x.quadraticCurveTo(hx + Math.cos(a) * l * 0.6, hy + Math.sin(a) * l * 0.7 - s * 0.14, ex, ey); x.stroke(); });
                x.fillStyle = '#c96a24'; for (let i = 0; i < 9; i++) { x.beginPath(); x.arc(hx + j(0.1), hy + s * 0.1 + j(0.1), 2.4, 0, TAU); x.fill(); } x.fillStyle = 'rgba(255,205,110,0.7)'; x.beginPath(); x.arc(hx - 2, hy + s * 0.08, 1.8, 0, TAU); x.fill();
            }
        } else if (style === 'pine') {
            const H = s * (2.1 + r() * 0.4); limb(x, [[0, 0], [0, -H * 0.9]], s * 0.075, s * 0.02, '#2c2018', '#7a5f47', r);
            const P = [['#0b2219', '#17392a', '#2a5a40', '#4c8059', '#86ab7c'], ['#0c2026', '#183a3c', '#2c5a55', '#4f7f70', '#8fb09a']][v % 2].map(rgb);
            for (let k = 0; k < 15; k++) { const t = k / 14, y = -s * 0.32 - (H - s * 0.32) * t, w = s * 0.62 * Math.pow(1 - t, 0.8) + 2;
                for (let i = 0; i < 46 * (1 - t * 0.6); i++) { const u = r() * 2 - 1, l = clamp(0.42 - u * 0.36 + (r() - 0.5) * 0.5 + t * 0.12, 0, 0.99) * 4, q = Math.floor(l); x.strokeStyle = css(mixC(P[q], P[Math.min(4, q + 1)], l - q)); x.lineWidth = 1.5; const bx = u * w * 0.8, by = y + Math.abs(u) * s * 0.17; x.beginPath(); x.moveTo(bx * 0.75, by - 3); x.lineTo(bx + u * 5 + (r() - 0.5) * 3, by + 3 + r() * 5); x.stroke(); }
                if (k % 2 && v % 3 === 0) { x.fillStyle = 'rgba(240,248,255,0.75)'; for (let i = 0; i < 7; i++) { const u = r() * 1.3 - 1; x.beginPath(); x.ellipse(u * w * 0.75, y + Math.abs(u) * s * 0.17 - 2, 2.6, 1.1, 0, 0, TAU); x.fill(); } } }
        } else {      // the gums
            const bark = { redgum: ['#8c7c68', '#f0e7d6'], snowgum: ['#8f8778', '#f7f1e4'], angophora: ['#8a4526', '#eca878'] }[style], tw = style === 'snowgum' ? 0.3 : 0.12;
            const mx = j(0.3) + (v % 2 ? tw : -tw) * s, ty = -s * 1.12, tx = j(0.15);
            const tips = [[-0.62, -1.5], [0.62, -1.46], [0.08, -1.95], [-0.32, -1.82], [0.4, -1.8], [-0.15, -1.45]].map(([a, b]) => [a * s + j(0.16), b * s + j(0.12)]);
            for (const q of tips) limb(x, [[tx, ty + s * 0.12], [tx + (q[0] - tx) * 0.35, ty - s * 0.12], q], s * 0.05, s * 0.018, bark[0], bark[1]);
            limb(x, [[0, s * 0.02], [mx, -s * 0.6], [tx, ty]], s * 0.115, s * 0.07, bark[0], bark[1], r);
            x.fillStyle = style === 'angophora' ? 'rgba(120,50,25,0.35)' : 'rgba(150,105,70,0.4)'; for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(mx * 0.45 + j(0.08), -s * (0.15 + i * 0.14), 2.4, 6, 0.2, 0, TAU); x.fill(); }
            const C = []; for (const q of tips) { C.push([q[0], q[1], s * (0.3 + r() * 0.1)]); C.push([q[0] + j(0.42), q[1] + j(0.2), s * (0.2 + r() * 0.1)]); }
            C.sort((a, b) => a[1] - b[1]); foliage(x, C, pal, r, { leaf: 3.1, thin: 0.32, density: 0.12, droop: 1, base: 0.5 });
        }
    }));
}
const palmSprite = v => cached('palm' + v, () => sprite(130, 130, 65, 118, 2.4, x => {
    const r = rand(v * 71 + 3), tx = 16 + r() * 8, ty = -66 - r() * 10;
    limb(x, [[0, 1], [2, -40], [tx, ty]], 4.6, 2.6, '#5d4528', '#c9a873');
    for (let i = 0; i < 16; i++) { const t = i / 16, u = 1 - t, px = 2 * u * t * 2 + t * t * tx, py = u * u + 2 * u * t * -40 + t * t * ty; x.strokeStyle = 'rgba(60,40,20,0.5)'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(px - 4 * u - 1.6, py); x.quadraticCurveTo(px, py + 2, px + 4 * u + 1.6, py); x.stroke(); }
    const F = [[-2.9, 40, 16], [-0.2, 40, 16], [2.7, 34, 14], [0.5, 34, 14], [-2.4, 40, 6], [-0.75, 40, 6], [-1.95, 32, 0], [-1.2, 32, 0], [3.4, 42, 20], [-0.02, 40, 22]];
    F.forEach(([a, l, d], i) => frond(x, tx, ty, a + (r() - 0.5) * 0.25, l + r() * 5, d, i < 4 ? '#1d5a26' : '#3c8a34', i < 4 ? '#2c7430' : '#8cc552', 4.6));
    for (const [a, b] of [[-3, 3], [3, 4], [0, 6]]) { x.fillStyle = '#4a2f18'; x.beginPath(); x.arc(tx + a, ty + b, 3, 0, TAU); x.fill(); x.fillStyle = 'rgba(220,170,110,0.7)'; x.beginPath(); x.arc(tx + a - 1, ty + b - 1, 1, 0, TAU); x.fill(); }
}));
/* A faceted boulder */
function boulder(x, cx, cy, w, h, base, r, moss) {
    const B = rgb(base), n = 9, P = []; for (let i = 0; i < n; i++) { const a = i / n * TAU + r() * 0.3, d = 0.84 + r() * 0.22; P.push([cx + Math.cos(a) * w * d, cy - h * 0.5 + Math.sin(a) * h * 0.56 * d]); }
    const path = () => { x.beginPath(); P.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); };
    const g = x.createLinearGradient(cx - w, cy - h, cx + w * 0.8, cy); g.addColorStop(0, css(mixC(B, [255, 248, 230], 0.42))); g.addColorStop(0.45, css(B)); g.addColorStop(1, css(mixC(B, [14, 12, 28], 0.62)));
    path(); x.fillStyle = g; x.fill(); x.save(); path(); x.clip();
    const hx = cx - w * 0.15, hy = cy - h * 0.72;
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], lum = -((a[0] + b[0]) / 2 - cx) / w * 0.5 - ((a[1] + b[1]) / 2 - (cy - h * 0.5)) / h; x.fillStyle = lum > 0 ? `rgba(255,246,225,${lum * 0.32})` : `rgba(12,10,30,${-lum * 0.42})`; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.lineTo(hx, hy); x.fill(); }
    for (let i = 0; i < w * h * 0.05; i++) { x.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.15)'; x.fillRect(cx + (r() - 0.5) * w * 2, cy - r() * h * 1.1, 1.2, 1); }
    x.strokeStyle = 'rgba(15,10,20,0.35)'; x.lineWidth = 0.7; for (let i = 0; i < 2; i++) { let px = cx + (r() - 0.5) * w, py = cy - h; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (r() - 0.5) * w * 0.4; py += h * 0.25; x.lineTo(px, py); } x.stroke(); }
    if (moss) for (let i = 0; i < w * 3; i++) { x.fillStyle = css(rgb(moss), 0.55); x.beginPath(); x.arc(cx + (r() - 0.6) * w * 1.7, cy - h * (0.8 + r() * 0.3), 1.6, 0, TAU); x.fill(); }
    x.restore();
}
const rockSprite = (col, v, moss) => cached('rk' + col + v + (moss || ''), () => sprite(56, 40, 28, 32, 2.5, x => { const r = rand(v * 53 + 9); if (v % 2) boulder(x, 11, 1, 9, 9, col, r, moss); boulder(x, -2, 2, 13 + r() * 5, 13 + r() * 7, col, r, moss); if (v % 3 === 0) boulder(x, -14, 4, 6, 5, col, r); }));
function featureSprite(kind, v) {
    return cached('f:' + kind + v, () => sprite(S0 * 3, S0 * 2.7, S0 * 1.5, S0 * 2.4, 2, x => {
        const r = rand(v * 91 + kind.length), s = S0;
        if (kind === 'dome') for (const [dx, sc, dy] of [[-0.5, 0.75, -4], [0.52, 0.8, -2], [0, 1.05, 3]]) {
            const w = s * 0.62 * sc, h = s * 1.42 * sc, cx = dx * s; x.save(); x.beginPath(); x.moveTo(cx - w, dy); x.bezierCurveTo(cx - w * 1.06, dy - h * 0.66, cx - w * 0.62, dy - h, cx, dy - h); x.bezierCurveTo(cx + w * 0.62, dy - h, cx + w * 1.06, dy - h * 0.66, cx + w, dy); x.quadraticCurveTo(cx, dy + 9, cx - w, dy); x.clip();
            for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? ['#ee8a3e', '#dd7430', '#f29c52'][i % 3] : ['#8c4a2c', '#74402c'][i >> 1 & 1]; const y = dy - h + i * h / 12; x.beginPath(); x.moveTo(cx - w, y); x.quadraticCurveTo(cx, y + 9, cx + w, y); x.lineTo(cx + w, y + h / 11 + 2); x.quadraticCurveTo(cx, y + h / 11 + 11, cx - w, y + h / 11 + 2); x.fill(); }
            const g = x.createRadialGradient(cx - w * 0.45, dy - h * 0.72, 2, cx, dy - h * 0.4, h * 0.85); g.addColorStop(0, 'rgba(255,240,205,0.5)'); g.addColorStop(0.45, 'rgba(255,200,140,0.04)'); g.addColorStop(1, 'rgba(28,8,30,0.66)'); x.fillStyle = g; x.fillRect(cx - w, dy - h, w * 2, h + 12);
            for (let i = 0; i < 90; i++) { x.fillStyle = r() < 0.5 ? 'rgba(30,10,10,0.2)' : 'rgba(255,220,180,0.18)'; x.fillRect(cx + (r() - 0.5) * w * 2, dy - r() * h, 2.4, 1); } x.restore();
        } else if (kind === 'termite') for (const [dx, sc] of [[-0.5, 0.6], [0.45, 0.72], [0, 1]]) {
            const cx = dx * s, h = s * 1.95 * sc, w = s * 0.36 * sc;
            for (let k = 0; k < 6; k++) { const o = (k - 2.5) / 2.5, hh = h * (1 - Math.abs(o) * 0.55) * (0.88 + r() * 0.2), g = x.createLinearGradient(cx + o * w - w * 0.4, 0, cx + o * w + w * 0.45, 0); g.addColorStop(0, '#e59d64'); g.addColorStop(0.5, '#b96a3a'); g.addColorStop(1, '#5e2d18'); x.fillStyle = g; x.beginPath(); x.moveTo(cx + o * w * 1.3 - w * 0.42, 3); x.quadraticCurveTo(cx + o * w - w * 0.3, -hh * 0.5, cx + o * w * 0.6, -hh); x.quadraticCurveTo(cx + o * w + w * 0.32, -hh * 0.5, cx + o * w * 1.3 + w * 0.42, 3); x.fill(); }
            for (let i = 0; i < 40; i++) { x.fillStyle = r() < 0.5 ? 'rgba(60,20,8,0.25)' : 'rgba(255,215,160,0.25)'; x.fillRect(cx + (r() - 0.5) * w * 1.7, -r() * h * 0.85, 1.4, 2.6); }
        } else if (kind === 'ranges') for (const [dx, sc, dy] of [[-0.35, 0.85, -5], [0.3, 1, 3]]) {
            const w = s * 1.02 * sc, h = s * 1.15 * sc, cx = dx * s, T = [[-1, 0], [-0.72, -0.45], [-0.5, -0.62], [-0.22, -0.98], [0.02, -0.88], [0.24, -1], [0.55, -0.66], [0.78, -0.4], [1, 0]].map(p => [cx + p[0] * w, dy + p[1] * h * (0.92 + r() * 0.16)]);
            x.save(); x.beginPath(); T.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.quadraticCurveTo(cx, dy + 9, T[0][0], T[0][1]); x.clip();
            const bg = x.createLinearGradient(cx - w * 0.6, dy - h, cx + w * 0.7, dy + 6); bg.addColorStop(0, '#e6a068'); bg.addColorStop(0.45, '#bf6a3e'); bg.addColorStop(1, '#713526'); x.fillStyle = bg; x.fillRect(cx - w, dy - h * 1.2, w * 2, h * 1.2 + 14);
            for (let i = 0; i < T.length - 1; i++) {                     // spurs and gullies running down from the ridge, fading out at the foot
                const m = (T[i][0] + T[i + 1][0]) / 2, y0 = Math.min(T[i][1], T[i + 1][1]), g = x.createLinearGradient(0, y0, 0, dy + 6), lit = i % 2 === 0;
                g.addColorStop(0, lit ? 'rgba(255,214,160,0.50)' : 'rgba(58,16,30,0.50)'); g.addColorStop(1, lit ? 'rgba(255,214,160,0)' : 'rgba(58,16,30,0.12)'); x.fillStyle = g;
                x.beginPath(); x.moveTo(T[i][0], T[i][1]); x.lineTo(T[i + 1][0], T[i + 1][1]); x.quadraticCurveTo(m + (T[i + 1][0] - cx) * 0.25, dy - h * 0.3, m + (T[i + 1][0] - cx) * 0.4 + 5, dy + 8); x.quadraticCurveTo(m - 6 + (T[i][0] - cx) * 0.2, dy - h * 0.25, T[i][0], T[i][1]); x.fill();
            }
            for (let i = 0; i < 6; i++) { const y = dy - h * (0.12 + i * 0.13); x.strokeStyle = i % 2 ? 'rgba(90,34,24,0.28)' : 'rgba(255,220,170,0.24)'; x.lineWidth = 1.3; x.beginPath(); for (let q = -1; q <= 1.01; q += 0.1) x.lineTo(cx + q * w, y + q * 5 + (r() - 0.5) * 2.4); x.stroke(); }
            for (let i = 0; i < 46; i++) { const q = (r() - 0.5) * 1.9; x.fillStyle = r() < 0.4 ? 'rgba(120,136,72,0.65)' : 'rgba(70,24,18,0.3)'; x.beginPath(); x.ellipse(cx + q * w, dy - r() * h * 0.4 * (1 - Math.abs(q) * 0.6), 1.5 + r() * 1.6, 1.1, 0, 0, TAU); x.fill(); } x.restore();
        } else if (kind === 'granite') { for (const q of [[-26, 0, 28, 30], [24, 1, 30, 27], [-4, -22, 29, 32], [4, 6, 19, 15]]) boulder(x, q[0], q[1], q[2], q[3], ['#a9a69c', '#b5b0a4', '#9d9a92'][v % 3], r, '#8f9a62'); }
        else if (kind === 'dolerite') { for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) { const w = s * 0.19, cx = (i - 4) * w * 0.98 + row * 4, h = s * (row ? 0.75 : 1.4) * (0.84 + 0.20 * Math.abs(Math.sin(i * 1.7 + v + row))), y = row * 7 - 2, g = x.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0); g.addColorStop(0, '#b4b2b0'); g.addColorStop(0.42, '#7f7b7b'); g.addColorStop(0.44, '#5a565c'); g.addColorStop(1, '#2d2a35'); x.fillStyle = g; x.beginPath(); x.moveTo(cx - w / 2, y); x.lineTo(cx - w / 2, y - h); x.lineTo(cx, y - h - 4); x.lineTo(cx + w / 2, y - h); x.lineTo(cx + w / 2, y); x.lineTo(cx, y + 4); x.fill(); x.fillStyle = '#c4c0ba'; x.beginPath(); x.moveTo(cx - w / 2, y - h); x.lineTo(cx, y - h - 4); x.lineTo(cx + w / 2, y - h); x.lineTo(cx, y - h + 3); x.fill(); if ((i + v) % 2) { x.fillStyle = 'rgba(110,146,72,0.85)'; x.beginPath(); x.ellipse(cx, y - h - 1, w * 0.5, 3, 0, 0, TAU); x.fill(); } for (let k = 1; k < 5; k++) { x.strokeStyle = 'rgba(15,12,25,0.35)'; x.lineWidth = 0.7; x.beginPath(); x.moveTo(cx - w / 2, y - h * k / 5); x.lineTo(cx, y - h * k / 5 + 3); x.lineTo(cx + w / 2, y - h * k / 5); x.stroke(); } } }
        else { for (let i = 0; i < 4; i++) { const w = s * (1.05 - i * 0.19), y = -i * s * 0.27 + 4, h = s * 0.3, ox = (r() - 0.5) * 12, g = x.createLinearGradient(-w, 0, w, 0); g.addColorStop(0, '#f7d79c'); g.addColorStop(0.5, '#d9a45e'); g.addColorStop(1, '#8a5630'); x.fillStyle = g; x.beginPath(); x.moveTo(ox - w, y); x.quadraticCurveTo(ox - w * 1.05, y - h * 0.6, ox - w * 0.9, y - h); x.lineTo(ox + w * 0.9, y - h); x.quadraticCurveTo(ox + w * 1.05, y - h * 0.5, ox + w, y); x.quadraticCurveTo(ox, y + 8, ox - w, y); x.fill(); x.fillStyle = 'rgba(255,240,205,0.55)'; x.beginPath(); x.ellipse(ox, y - h, w * 0.9, 4, 0, 0, TAU); x.fill(); for (let k = 0; k < 9; k++) { x.strokeStyle = ['rgba(150,70,30,0.35)', 'rgba(255,235,190,0.4)', 'rgba(190,100,45,0.35)'][k % 3]; x.lineWidth = 1; const yy = y - r() * h; x.beginPath(); x.moveTo(ox - w * 0.95, yy); x.bezierCurveTo(ox - w * 0.3, yy + 5, ox + w * 0.3, yy - 3, ox + w * 0.95, yy + 1); x.stroke(); } } }
    }));
}
/* Small ground dressing */
const tuftSprite = (ka, kb, v) => cached('tf' + ka + kb + v, () => sprite(34, 28, 17, 24, 2.6, x => {
    const r = rand(v * 17 + 2), A = rgb(ka), B = rgb(kb), n = 15 + v * 2;
    for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1, h = (9 + r() * 10) * (1 - Math.abs(u) * 0.4), c = mixC(mixC(B, [10, 20, 0], 0.4), mixC(A, [255, 250, 200], 0.25), r()); x.strokeStyle = css(c); x.lineWidth = 1.05; x.beginPath(); x.moveTo(u * 4, 0); x.quadraticCurveTo(u * 6, -h * 0.6, u * 11 + (r() - 0.5) * 4, -h); x.stroke(); }
}, 0));
const flowerSprite = (col, v) => cached('fl' + col + v, () => sprite(30, 28, 15, 24, 2.6, x => {
    const r = rand(v * 29 + 1); for (let i = 0; i < 8; i++) { const ex = (r() - 0.5) * 20, h = 7 + r() * 11; x.strokeStyle = r() < 0.5 ? '#4e7030' : '#6c8c3c'; x.lineWidth = 0.9; x.beginPath(); x.moveTo(ex * 0.3, 0); x.quadraticCurveTo(ex * 0.5, -h * 0.6, ex, -h); x.stroke(); if (i < 6) { x.fillStyle = col; for (let k = 0; k < 5; k++) { const a = k * TAU / 5 + r(); x.beginPath(); x.ellipse(ex + Math.cos(a) * 1.7, -h + Math.sin(a) * 1.4, 1.5, 1.1, a, 0, TAU); x.fill(); } x.fillStyle = '#fff3b0'; x.beginPath(); x.arc(ex, -h, 0.9, 0, TAU); x.fill(); } }
}, 0));
const fernSprite = v => cached('fern' + v, () => sprite(60, 40, 30, 32, 2.4, x => { const r = rand(v + 41); for (let i = 0; i < 9; i++) { const a = -Math.PI * (0.02 + i / 8 * 0.96); frond(x, 0, 0, a, 21 + r() * 6, 3 + r() * 4, '#1d6a2c', i < 5 ? '#69b04a' : '#419038', 3); } }, 0.5));
const vineSprite = v => cached('vine' + v, () => sprite(170, 104, 85, 58, 2, x => {
    const r = rand(v * 7 + 77); for (let k = -2; k <= 2; k++) {
        const a = toIso(-32, k * 11), b = toIso(32, k * 11); x.strokeStyle = 'rgba(70,45,22,0.55)'; x.lineWidth = 5; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
        for (let t = 0; t <= 1.01; t += 0.2) { const px = mix(a.x, b.x, t), py = mix(a.y, b.y, t); x.strokeStyle = '#6d4d2c'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px, py - 14); x.stroke(); }
        const C = []; for (let t = 0.02; t <= 1; t += 0.085) C.push([mix(a.x, b.x, t), mix(a.y, b.y, t) - 9 + (r() - 0.5) * 2, 5]); foliage(x, C, ['#1c3310', '#35561b', '#54792a', '#83a340', '#bccb6a'], r, { leaf: 2, density: 0.32, base: 0.8 });
        x.fillStyle = '#5d2a6e'; for (let i = 0; i < 12; i++) { const t = r(), px = mix(a.x, b.x, t), py = mix(a.y, b.y, t) - 5 + r() * 2; for (const o of [[0, 0], [1.4, 0], [0.7, 1.4]]) { x.beginPath(); x.arc(px + o[0], py + o[1], 1, 0, TAU); x.fill(); } }
    }
}, 0.4));
/* Soft round glow, and a puff of smoke */
const glowSprite = col => cached('gl' + col, () => { const c = mk(96, 96), x = c.getContext('2d'), g = x.createRadialGradient(48, 48, 0, 48, 48, 48), q = rgb(col); g.addColorStop(0, css(mixC(q, [255, 255, 255], 0.6), 1)); g.addColorStop(0.18, css(q, 0.62)); g.addColorStop(0.5, css(q, 0.16)); g.addColorStop(1, css(q, 0)); x.fillStyle = g; x.fillRect(0, 0, 96, 96); return c; });
const puffSprite = (col, v) => cached('pf' + col + v, () => { const c = mk(96, 96), x = c.getContext('2d'), r = rand(v + 3), q = rgb(col); for (let i = 0; i < 16; i++) { const a = r() * TAU, d = r() * 22, px = 48 + Math.cos(a) * d, py = 48 + Math.sin(a) * d, R = 14 + r() * 12, g = x.createRadialGradient(px - 4, py - 5, 0, px, py, R), m = mixC(q, r() < 0.5 ? [255, 255, 255] : [0, 0, 0], r() * 0.22); g.addColorStop(0, css(m, 0.34)); g.addColorStop(1, css(m, 0)); x.fillStyle = g; x.fillRect(0, 0, 96, 96); } return c; });
function glow(x, px, py, r, col, a) { if (a <= 0) return; const o = x.globalCompositeOperation, ga = x.globalAlpha; x.globalCompositeOperation = 'lighter'; x.globalAlpha = Math.min(1, a); x.drawImage(glowSprite(col), px - r, py - r, r * 2, r * 2); x.globalCompositeOperation = o; x.globalAlpha = ga; }
/* ---------- Villages, towers, streets ---------- */
function thatch(x, cx, topY, baseY, R, r, dark, light) {
    const D = rgb(dark), L = rgb(light), H = baseY - topY;
    x.fillStyle = css(D); x.beginPath(); x.moveTo(cx - R, baseY); x.quadraticCurveTo(cx - R * 0.36, topY + H * 0.42, cx, topY); x.quadraticCurveTo(cx + R * 0.36, topY + H * 0.42, cx + R, baseY); x.quadraticCurveTo(cx, baseY + R * 0.62, cx - R, baseY); x.fill();
    for (let layer = 0; layer < 6; layer++) {
        const t0 = 1 - layer / 6, t1 = Math.max(0, t0 - 0.27);
        for (let i = 0; i < 26 + t0 * 78; i++) {
            const a = Math.PI * r(), c = Math.cos(a), prof = t => R * Math.pow(t, 1.18), yy = t => topY + H * t + Math.sin(a) * R * 0.31 * t;
            const lum = clamp(0.5 - c * -0.1 - (c > 0 ? c * 0.55 : c * 0.12) + (r() - 0.5) * 0.5, 0, 1), e = t0 * (0.97 + r() * 0.07);
            x.strokeStyle = css(mixC(D, L, lum)); x.lineWidth = 0.75 + r() * 0.6; x.beginPath(); x.moveTo(cx + c * prof(t1), yy(t1)); x.lineTo(cx + c * prof(e) + (r() - 0.5) * 1.5, yy(e) + 1 + r() * 2); x.stroke();
        }
        x.strokeStyle = 'rgba(30,16,4,0.32)'; x.lineWidth = 1.2; x.beginPath(); for (let k = 0; k <= 16; k++) { const a = Math.PI * k / 16, px = cx + Math.cos(a) * R * Math.pow(t0, 1.18), py = topY + H * t0 + Math.sin(a) * R * 0.31 * t0 + 2; k ? x.lineTo(px, py) : x.moveTo(px, py); } if (layer) x.stroke();
    }
}
function log(x, x0, y0, x1, y1, w, dark = '#3b2614', light = '#b98a55') {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = dy / l * w / 2, ny = -dx / l * w / 2, g = x.createLinearGradient(x0 + nx, y0 + ny, x0 - nx, y0 - ny), a = Math.abs(nx) > 0.1 ? (nx < 0) : (ny < 0);
    g.addColorStop(0, a ? light : dark); g.addColorStop(0.5, css(mixC(rgb(dark), rgb(light), 0.5))); g.addColorStop(1, a ? dark : light);
    x.fillStyle = g; x.beginPath(); x.moveTo(x0 + nx, y0 + ny); x.lineTo(x1 + nx, y1 + ny); x.lineTo(x1 - nx, y1 - ny); x.lineTo(x0 - nx, y0 - ny); x.fill();
}
const hutSprite = mine => cached('hut' + mine, () => sprite(210, 180, 105, 142, 3, x => {
    const r = rand(mine ? 12 : 31), R = 37, H = 27, front = (a, rr = R) => [Math.sin(a) * rr, Math.cos(a) * rr * 0.5];
    // stone footing
    for (let i = 0; i < 23; i++) { const [px, py] = front(-1.62 + i / 22 * 3.24, R + 5); boulder(x, px, py + 3, 4.6 + r() * 1.4, 5 + r() * 3, mine ? '#a39a8b' : '#7d726a', r); }
    const g = x.createLinearGradient(-R, 0, R, 0); if (mine) { g.addColorStop(0, '#c79a6b'); g.addColorStop(0.35, '#dcb485'); g.addColorStop(1, '#6d472c'); } else { g.addColorStop(0, '#7d5a43'); g.addColorStop(0.35, '#94705a'); g.addColorStop(1, '#33201a'); }
    const drum = () => { x.beginPath(); x.moveTo(-R, -H); x.lineTo(-R, 0); for (let i = 0; i <= 20; i++) { const [px, py] = front(-1.571 + i / 20 * 3.142); x.lineTo(px, py); } x.lineTo(R, -H); x.closePath(); };
    x.fillStyle = g; drum(); x.fill(); x.save(); drum(); x.clip();
    for (let i = 0; i < 240; i++) { x.fillStyle = r() < 0.5 ? 'rgba(50,25,10,0.16)' : 'rgba(255,230,190,0.17)'; x.beginPath(); x.ellipse((r() - 0.5) * R * 2, -H + r() * (H + R * 0.5), 1 + r() * 2.6, 0.7, 0, 0, TAU); x.fill(); }
    // painted frieze that follows the curve of the wall
    const band = (y, h, col) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i <= 20; i++) { const [px, py] = front(-1.571 + i / 20 * 3.142); x.lineTo(px, py + y); } for (let i = 20; i >= 0; i--) { const [px, py] = front(-1.571 + i / 20 * 3.142); x.lineTo(px, py + y - h); } x.fill(); };
    const c1 = mine ? '#1f55c9' : '#8f1d1d', c2 = mine ? '#eaf3ff' : '#e9c39b';
    band(-9, 9, c1); band(-8.4, 0.8, c2); band(-17.2, 0.8, c2);
    for (let i = 0; i < 25; i++) { const a = -1.5 + i / 24 * 3, [px, py] = front(a), [qx, qy] = front(a + 0.062), [rx, ry] = front(a + 0.125); x.fillStyle = c2; x.beginPath(); x.moveTo(px, py - 10.4); x.lineTo(qx, qy - 15.6); x.lineTo(rx, ry - 10.4); x.fill(); }
    x.fillStyle = 'rgba(15,5,20,0.42)'; x.fillRect(-R, -H, R * 2, 9 + R * 0.12); x.restore();
    // doorway with firelight inside
    const [, dy] = front(-0.12); const d = x.createRadialGradient(-4, dy - 4, 1, -4, dy - 8, 20); d.addColorStop(0, '#ffd27a'); d.addColorStop(0.35, '#d9752a'); d.addColorStop(1, '#241006');
    x.fillStyle = d; x.beginPath(); x.moveTo(-13, dy); x.lineTo(-13, dy - 17); x.quadraticCurveTo(-4, dy - 27, 5, dy - 17); x.lineTo(5, dy + 1); x.fill(); log(x, -13.5, dy + 1, -13.5, dy - 19, 3.4); log(x, 5.5, dy + 2, 5.5, dy - 18, 3.4); log(x, -16.5, dy - 19, 8.5, dy - 18.4, 3.6);
    // props
    if (mine) { for (const [px, py, s] of [[24, 17, 1], [31, 13, 0.75]]) { const pg = x.createLinearGradient(px - 6, 0, px + 6, 0); pg.addColorStop(0, '#e59a63'); pg.addColorStop(1, '#6b3218'); x.fillStyle = pg; x.beginPath(); x.ellipse(px, py - 5 * s, 5.5 * s, 6 * s, 0, 0, TAU); x.fill(); x.fillStyle = '#3a1a0c'; x.beginPath(); x.ellipse(px, py - 10.4 * s, 3 * s, 1.2 * s, 0, 0, TAU); x.fill(); x.strokeStyle = '#1f55c9'; x.lineWidth = 1.1; x.beginPath(); x.ellipse(px, py - 5 * s, 5.4 * s, 1.6 * s, 0, 0.1, Math.PI - 0.1); x.stroke(); } }
    else for (const [px, py] of [[24, 17], [31, 14], [27, 10]]) skull(x, px, py - 3, 3.6);
    for (const [px, py] of [[-27, 14]]) { x.fillStyle = mine ? '#1f55c9' : '#7f1d1d'; x.beginPath(); x.ellipse(px, py - 6, 6, 9, 0.18, 0, TAU); x.fill(); x.strokeStyle = '#d9c08a'; x.lineWidth = 1.4; x.stroke(); x.fillStyle = '#e8d9b0'; x.beginPath(); x.ellipse(px, py - 6, 2, 3.2, 0.18, 0, TAU); x.fill(); }
    // rafters and a deep thatched roof
    for (let i = 0; i < 15; i++) { const a = -1.5 + i / 14 * 3, [px, py] = front(a, R * 1.36); log(x, px * 0.8, py - H - 5, px, py - H + 5.5, 2.4); }
    if (mine) thatch(x, 0, -H - 59, -H + 1, R * 1.42, r, '#5f431a', '#f3d68c'); else thatch(x, 0, -H - 59, -H + 1, R * 1.42, r, '#2f2116', '#a98355');
    x.strokeStyle = mine ? '#dfe9ff' : '#a02020'; x.lineWidth = 1.6; for (const t of [0.12, 0.17]) { x.beginPath(); x.ellipse(0, -H - 59 + 60 * t, R * 1.42 * Math.pow(t, 1.18) + 1, 3 + t * 8, 0, 0, Math.PI); x.stroke(); }
    // carved totems
    for (const sx of [-1, 1]) {
        const px = sx * (R + 21); boulder(x, px, 6, 8, 6, '#8d8478', r); log(x, px, 3, px, -52, 7.5, '#412713', '#c08a55');
        for (let k = 0; k < 3; k++) { const y = -10 - k * 15; x.fillStyle = [c1, mine ? '#e8b53a' : '#d9c7a4', c1][k]; x.fillRect(px - 4.4, y - 8, 8.8, 9); x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.ellipse(px - 2, y - 5, 1.5, 1.2, 0, 0, TAU); x.ellipse(px + 2, y - 5, 1.5, 1.2, 0, 0, TAU); x.fill(); x.fillStyle = '#150a05'; x.beginPath(); x.arc(px - 1.8, y - 5, 0.7, 0, TAU); x.arc(px + 2.2, y - 5, 0.7, 0, TAU); x.fill(); x.fillRect(px - 2.5, y - 2, 5, 1.1); }
        x.fillStyle = 'rgba(0,0,20,0.25)'; x.fillRect(px + 1.2, -50, 3.2, 50); if (!mine) skull(x, px, -57, 5.4);
    }
}));
function skull(x, px, py, s) { const g = x.createRadialGradient(px - s * 0.4, py - s * 0.5, 0, px, py, s * 1.2); g.addColorStop(0, '#fffaea'); g.addColorStop(1, '#a8977a'); x.fillStyle = g; x.beginPath(); x.arc(px, py - s * 0.15, s, 0, TAU); x.fill(); x.fillRect(px - s * 0.55, py + s * 0.5, s * 1.1, s * 0.65); x.fillStyle = '#1a0f0a'; x.beginPath(); x.ellipse(px - s * 0.38, py, s * 0.28, s * 0.33, 0, 0, TAU); x.ellipse(px + s * 0.38, py, s * 0.28, s * 0.33, 0, 0, TAU); x.fill(); x.fillRect(px - s * 0.08, py + s * 0.4, s * 0.16, s * 0.25); }
const towerSprite = (mine, roof) => cached('tw' + mine + roof, () => sprite(90, 130, 45, 112, 3, x => {
    const r = rand(8), R = 18, Y = -44; if (!roof) {
        for (const [a, b] of [[-R, 4], [R, 4], [-R * 0.6, -3], [R * 0.6, -3]]) boulder(x, a, b + 3, 5, 4, '#8f877a', r);
        log(x, -R * 0.6, -4, -R * 0.42, Y, 3); log(x, R * 0.6, -4, R * 0.42, Y, 3); log(x, -R * 0.9, -7, R * 0.74, Y + 9, 2.4, '#4a3115', '#c39a5c'); log(x, R * 0.9, -7, -R * 0.74, Y + 9, 2.4, '#4a3115', '#c39a5c');
        log(x, -R, 4, -R * 0.74, Y, 4.6, '#4a3115', '#d8b06d'); log(x, R, 4, R * 0.74, Y, 4.6, '#3c2610', '#b18a50');
        for (const y of [-14, -30]) log(x, -R * 0.9, y, R * 0.9, y, 2.6, '#4a3115', '#c39a5c');
        x.strokeStyle = '#e4d2a2'; x.lineWidth = 1.1; for (const y of [-14, -30]) for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) { x.beginPath(); x.moveTo(s * R * 0.85 - 3, y + k * 1.3 - 1); x.lineTo(s * R * 0.85 + 3, y + k * 1.3 + 1); x.stroke(); }
        for (let i = 0; i < 9; i++) log(x, -R * 1.05 + i * R * 0.2625, Y - 6, -R * 1.05 + i * R * 0.2625 + 1.5, Y + 4, 4.4, '#4d3216', '#c0935a'); log(x, -R * 1.15, Y + 4, R * 1.15, Y + 4, 3.4, '#4a3115', '#d8b06d');
        for (const s of [-1, 1]) log(x, s * R, Y + 2, s * R * 0.98, Y - 25, 2.8, '#4a3115', '#c39a5c');
    } else {
        log(x, -R * 1.05, Y - 5, R * 1.05, Y - 5, 2.4, '#4a3115', '#d8b06d');
        x.fillStyle = mine ? '#1f55c9' : '#a51d1d'; x.beginPath(); x.moveTo(-9, Y - 3); x.lineTo(9, Y - 3); x.lineTo(8, Y + 13); x.lineTo(0, Y + 18); x.lineTo(-8, Y + 13); x.fill(); x.strokeStyle = '#f0d58a'; x.lineWidth = 1; x.stroke(); x.fillStyle = '#f0d58a'; x.beginPath(); for (let k = 0; k < 10; k++) { const a = -1.57 + k * 0.6283, q = k % 2 ? 1.8 : 4.4; x.lineTo(Math.cos(a) * q, Y + 5 + Math.sin(a) * q); } x.fill();
        if (mine) thatch(x, 0, Y - 46, Y - 22, R * 1.5, r, '#5f431a', '#f3d68c'); else thatch(x, 0, Y - 46, Y - 22, R * 1.5, r, '#2f2116', '#a98355');
    }
}));
const carSprite = col => cached('car' + col, () => sprite(60, 44, 30, 28, 3, x => {
    const P = (a, b, z) => { const q = toIso(a, b); return [q.x, q.y - z]; }, B = rgb(col);
    const poly = (p, c) => { x.fillStyle = c; x.beginPath(); p.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); x.fill(); };
    const box = (x0, x1, y0, y1, a, b, i, top, sf, se) => { poly([P(x0, y1, a), P(x1, y1, a), P(x1 - i, y1 - i, b), P(x0 + i, y1 - i, b)], sf); poly([P(x1, y0, a), P(x1, y1, a), P(x1 - i, y1 - i, b), P(x1 - i, y0 + i, b)], se); poly([P(x0 + i, y0 + i, b), P(x1 - i, y0 + i, b), P(x1 - i, y1 - i, b), P(x0 + i, y1 - i, b)], top); };
    const sh = k => css(mixC(B, k < 0 ? [8, 8, 24] : [255, 255, 255], Math.abs(k)));
    for (const wy of [-7, 7]) for (const wx of [-5, 5]) { const q = P(wx, wy, 1.4); x.fillStyle = '#0c0c10'; x.beginPath(); x.ellipse(q[0], q[1], 2.2, 2.3, 0, 0, TAU); x.fill(); }
    box(-5, 5, -11, 11, 1.4, 5, 0.5, sh(0.22), sh(-0.12), sh(-0.42)); box(-4.4, 4.4, -5, 7.5, 5, 8.6, 1.4, sh(0.34), '#1c2a3c', '#0f1826');
    let q = P(-1.5, 6.9, 7); x.fillStyle = 'rgba(190,220,255,0.75)'; x.beginPath(); x.ellipse(q[0], q[1], 1.6, 0.8, 0.45, 0, TAU); x.fill();
    for (const wx of [-3.4, 3.4]) { q = P(wx, 11, 3.6); x.fillStyle = '#fff6d0'; x.beginPath(); x.arc(q[0], q[1], 0.95, 0, TAU); x.fill(); }
}, 0.6));
const lampSprite = () => cached('lamp', () => sprite(40, 100, 20, 94, 3, x => { log(x, 0, 0, 0, -84, 2.6, '#22262e', '#8b95a3'); x.fillStyle = '#30353f'; x.beginPath(); x.ellipse(0, 0, 4, 2, 0, 0, TAU); x.fill(); x.strokeStyle = '#5c6673'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -83); x.quadraticCurveTo(1, -90, 11, -89); x.stroke(); x.fillStyle = '#fff2c4'; x.beginPath(); x.ellipse(13, -87.5, 5, 1.8, 0.1, 0, TAU); x.fill(); }));
const storeSprite = st => cached('st' + st.name + lang, () => { const c = toIso(st.cx, st.cy); return sprite(300, 230, 150, 150, 2.4, x => { x.translate(-c.x, -c.y); drawStore(x, Object.assign(Object.create(st), { sizzle: false })); }, 0.8); });

/* ============================================================================
   3. THE SCENE: everything that stands still, rebuilt when the level changes
   ============================================================================ */
const Scene = {
    key: '', ground: [], trees: [], lamps: [],
    refresh() {
        const k = [currentLevel, currentTerrain, isIslandMode, MAPV.rP, MAPV.cP, jungleTrees.length && jungleTrees[0].x].join('|');
        if (k === this.key) return; this.key = k; this.build();
    },
    build() {
        const R = isIslandMode ? REGIONS.qld : region(), rk = regionKey(), r = rand(currentLevel * 77 + 13), T = R.tuft || ['#9aa65a', '#7c8a40'], G = this.ground = [], city = isCity();
        const add = (sp, x, y, s = 1, sh = true) => { const p = toIso(x, y); G.push({ sp, x: p.x, y: p.y, s, f: r() < 0.5 ? -1 : 1, sh }); };
        this.trees = []; this.lamps = []; _fx.length = 0; decals.length = 0; weather.length = 0;
        const flowers = { wa: ['#ff4d4d', '#ffd84a'], nt: ['#ffb13d', '#f6e7ff'], sa: ['#ff7fb0', '#ffe066'], act: ['#ffe14d', '#ffffff', '#b79cff'], qld: ['#ff6fc4', '#ff9f43'], nsw: ['#f04da5', '#ffe066'], tas: ['#ffffff', '#ffd0e4'], mel: ['#ffe14d', '#ffffff', '#ff8fb7'] }[rk];
        const roadClear = (x, y, m) => CITY_ROADS_X.some(c => Math.abs(x - c) < ROAD_HALF + m) || CITY_ROADS_Y.some(c => Math.abs(y - c) < ROAD_HALF + m) || CITY_STORES.some(s => x > s.lot.x0 - 8 && x < s.lot.x1 + 8 && y > s.lot.y0 - 8 && y < s.lot.y1 + 8);
        const lush = MOODS[rk].lush;
        for (let i = 0; i < 1500; i++) {
            const x = mix(FIELD.minX - 130, FIELD.maxX + 130, r()), y = mix(FIELD.minY - 130, FIELD.maxY + 130, r()), k = r(), z = r();
            if (city) { if (roadClear(x, y, 16)) continue; }
            else {
                if (riverActive() && Math.abs(y - riverY(x)) < RIVER.halfW + 13) continue;
                if (hasSea() && seaDepth(x, y) > -62) continue;
                if (Math.abs(x) < 24 && y > -400 && y < 350) continue;
                if (Math.min(Math.hypot(x, y - 350), Math.hypot(x, y + 400)) < 82) continue;
            }
            const patch = Math.sin(x * 0.011 + y * 0.004) + Math.sin(y * 0.013 - x * 0.006);     // plants grow in drifts
            if (k < 0.42 + lush * 0.2) { if (patch > -0.6 || z < 0.25) add(tuftSprite(T[0], T[1], i % 5), x, y, 0.6 + z * 0.75, false); }
            else if (k < 0.68 && patch > 0.35) add(flowerSprite(flowers[i % flowers.length], i % 4), x, y, 0.65 + z * 0.4, false);
            else if (k < 0.76 && lush > 0.6 && !city) add(fernSprite(i % 4), x, y, 0.4 + z * 0.35, false);
            else if (k > 0.93 && !city) add(rockSprite(R.stone || '#8a8a84', i % 5, lush > 0.5 ? '#7f9a4c' : ''), x, y, 0.25 + z * z * 0.6);
        }
        if (R.vines) for (const g of groundDecals) if (g.kind === 'dirt' && !(hasSea() && seaDepth(g.x, g.y) > -90) && Math.abs(g.x) > 60 && Math.hypot(g.x, g.y - 350) > 130 && Math.hypot(g.x, g.y + 400) > 130 && Math.abs(g.y - riverY(g.x)) > 72) add(vineSprite((g.s | 0) % 3), g.x, g.y, 0.86);
        if (hasSea() && !isIslandMode) for (const side of seaSides()) {
            // the same rocky stretches the classic shore has, plus shells, starfish and driftwood
            const rnd = seededRand(side > 0 ? 31 : 57);
            for (let y = -900; y <= 900; y += 16) {
                const r1 = rnd(), r2 = rnd(), cx = shoreX(side, y); if (riverActive() && Math.abs(y - riverY(cx)) < RIVER.halfW + 22) continue;
                if (isRockyShore(y * side)) { add(rockSprite(rk === 'wa' ? '#a8664a' : '#8d8a84', (y + 900) / 16 % 6 | 0, r2 < 0.4 ? '#5f7a48' : ''), cx - side * (4 + r1 * 34), y, 0.62 + r2 * 0.7); if (r2 > 0.7) add(rockSprite('#6f7076', 3, '#4f6b4c'), cx + side * (8 + r1 * 20), y + 6, 0.5); }
                else if (r1 < 0.32) add(shellSprite(r2 * 4 | 0), cx - side * (8 + r2 * 36), y, 0.8, false);
            }
        }
        G.sort((a, b) => a.y - b.y);
        if (city) {
            for (const t of CITY_TREES) this.trees.push({ d: cityDepth(t.x, t.y, toIso(t.x, t.y).y), p: toIso(t.x, t.y), sp: treeSprite(t.s > 18 ? 'snowgum' : 'redgum', Math.abs(t.x | 0) % 5), s: t.s * 1.35 / S0, f: 1, ph: r() * 6 });
            for (const cx of CITY_ROADS_X) for (let y = -540; y <= 540; y += 120) if (!CITY_ROADS_Y.some(c => Math.abs(y - c) < 48)) this.lamps.push({ x: cx + 41, y });
            for (const cy of CITY_ROADS_Y) for (let x = -700; x <= 700; x += 140) if (!CITY_ROADS_X.some(c => Math.abs(x - c) < 48)) this.lamps.push({ x, y: cy - 41 });
            this.lamps.forEach(l => { l.p = toIso(l.x, l.y); l.d = cityDepth(l.x, l.y, l.p.y); });
        } else if (!isIslandMode) for (const t of jungleTrees) {
            if (hasSea() && seaDepth(t.x, t.y) > -70) continue;
            const h = Math.abs(Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5) % 1, p = toIso(t.x, t.y);
            this.trees.push({ d: p.y, p, sp: treeSprite(R.tree, h * 6 | 0), s: t.s * 1.32 / S0, f: h * 100 % 1 < 0.5 ? -1 : 1, ph: h * 6 });
        }
    }
};
const shellSprite = v => cached('sh' + v, () => sprite(20, 16, 10, 10, 3, x => {
    if (v === 0) { x.fillStyle = '#e0633c'; x.beginPath(); for (let k = 0; k < 10; k++) { const a = k * TAU / 10, q = k % 2 ? 2 : 5; x.lineTo(Math.cos(a) * q, Math.sin(a) * q * 0.7); } x.fill(); x.fillStyle = '#ffc9a0'; for (let k = 0; k < 5; k++) { const a = k * TAU / 5; x.beginPath(); x.arc(Math.cos(a) * 2, Math.sin(a) * 1.4, 0.5, 0, TAU); x.fill(); } }
    else if (v === 3) { log(x, -8, 1, 8, -2, 2.6, '#7a6a55', '#e6d8bf'); log(x, 2, -1, 6, -6, 1.4, '#7a6a55', '#e6d8bf'); }
    else { const c = v === 1 ? ['#fff4ea', '#d59a86'] : ['#fbe7f0', '#b786a6']; const g = x.createLinearGradient(-4, -4, 4, 3); g.addColorStop(0, c[0]); g.addColorStop(1, c[1]); x.fillStyle = g; x.beginPath(); x.moveTo(0, 2); x.quadraticCurveTo(-6, -1, -3.5, -4); x.quadraticCurveTo(0, -6.5, 3.5, -4); x.quadraticCurveTo(6, -1, 0, 2); x.fill(); x.strokeStyle = 'rgba(120,60,60,0.4)'; x.lineWidth = 0.4; for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(0, 2); x.lineTo(k * 1.7, -4.6); x.stroke(); } }
}, 0.7));

/* ============================================================================
   4. UNITS: every body is drawn into one sheet each frame, lit as a whole,
      then stamped into the world with a shadow cast from its own outline
   ============================================================================ */
const Sheet = {
    a: mk(4, 4), b: mk(4, 4), s: mk(4, 4), q: 1.5, W: 2048, cells: new Map(),
    build(list, tier) {
        this.cells.clear(); if (!list.length) return;
        const q = this.q = Math.min(Ultra.q, list.length > 70 ? 1.5 : 2), M = 2;
        const boxes = list.map(e => { const k = e.vehicle ? 2.1 : clamp((e.radius / 9) * (e.type === 'player' ? 1.35 : 1) * (e.species ? 0.95 : 1.05), 0.95, 2.6); return { e, w: Math.ceil(116 * k), h: Math.ceil((e.species ? 92 : 82) * k + (e.vehicle === 'jet' ? 40 : 0)), k }; });
        boxes.sort((m, n) => m.h - n.h);
        const W = q > 1.5 ? 3072 : 2048; let x = 0, y = 0, row = 0;
        for (const b of boxes) { const w = Math.ceil(b.w * q) + M, h = Math.ceil(b.h * q) + M; if (x + w > W) { x = 0; y += row; row = 0; } b.x = x; b.y = y; b.pw = w - M; b.ph = h - M; x += w; row = Math.max(row, h); }
        const H = Math.min(4096, y + row), A = this.a, a = this.ax || (this.ax = A.getContext('2d'));
        if (A.width !== W || A.height < H) { for (const c of [this.a, this.b]) { c.width = W; c.height = Math.ceil(H / 256) * 256; } this.s.width = W / 4; this.s.height = this.a.height / 4; }
        a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over'; a.globalAlpha = 1; a.clearRect(0, 0, W, A.height);
        bodyOnly = true;
        try {
            for (const b of boxes) {
                const e = b.e, i = toIso(e.pos.x, e.pos.y), U = UNIT_DRAW_SCALE; b.ay = b.h - Math.min(18 * b.k, 34); b.axl = b.w / 2;
                a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.beginPath(); a.rect(b.x, b.y, b.pw, b.ph); a.clip();
                a.setTransform(q * U, 0, 0, q * U, b.x + (b.axl - i.x * U) * q, b.y + (b.ay - i.y * U) * q);
                try { drawUnitBody(a, e); } catch (_) {}
                a.restore();
                const wade = wading(e);
                if (wade) { a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'destination-out'; const wy = b.y + (b.ay - wade * U) * q, g = a.createLinearGradient(0, wy - 3 * q, 0, wy + 4 * q); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.86)'); a.fillStyle = g; a.fillRect(b.x, wy - 3 * q, b.pw, b.y + b.ph - wy + 3 * q); a.globalCompositeOperation = 'source-over'; }
                this.cells.set(e, b);
            }
        } finally { bodyOnly = false; }
        a.setTransform(1, 0, 0, 1, 0, 0);
        // silhouettes for the shadows
        const s = this.sx || (this.sx = this.s.getContext('2d')); s.globalCompositeOperation = 'copy'; s.drawImage(A, 0, 0, W, A.height, 0, 0, this.s.width, this.s.height); s.globalCompositeOperation = 'source-in'; s.fillStyle = '#000'; s.fillRect(0, 0, this.s.width, this.s.height);
        if (tier > 0) {
            const bx = this.bx || (this.bx = this.b.getContext('2d'));
            const pass = (dx, dy, col) => {
                bx.globalCompositeOperation = 'copy'; bx.drawImage(A, 0, 0, W, H, 0, 0, W, H); bx.globalCompositeOperation = 'destination-out'; bx.drawImage(A, 0, 0, W, H, dx * q, dy * q, W, H);
                bx.globalCompositeOperation = 'source-in'; bx.fillStyle = col; bx.fillRect(0, 0, W, H); a.globalCompositeOperation = 'source-atop'; a.drawImage(this.b, 0, 0, W, H, 0, 0, W, H);
            };
            if (tier > 1) pass(-1.8, -1.0, 'rgba(30,14,30,0.16)');
            pass(-0.7, -0.45, 'rgba(28,12,26,0.30)'); pass(0.45, 0.55, 'rgba(255,238,200,0.42)');
            // a thin dark contour keeps every figure readable against busy ground
            bx.globalCompositeOperation = 'copy'; bx.drawImage(A, 0, 0, W, H, 0, 0, W, H); bx.globalCompositeOperation = 'source-in'; bx.fillStyle = 'rgba(22,12,18,0.55)'; bx.fillRect(0, 0, W, H); a.globalCompositeOperation = 'destination-over';
            const o = 0.75 * q; for (const [ox, oy] of [[o, 0], [-o, 0], [0, o], [0, -o]]) a.drawImage(this.b, 0, 0, W, H, ox, oy, W, H);
            // bodies darken towards the ground; struck units flash
            a.globalCompositeOperation = 'source-atop'; let ry = -1;
            for (const b of boxes) {
                if (b.y !== ry) { ry = b.y; const g = a.createLinearGradient(0, b.y, 0, b.y + b.ph); g.addColorStop(0, 'rgba(255,245,220,0.10)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,10,26,0.20)'); a.fillStyle = g; }
                if (tier > 1) a.fillRect(b.x, b.y, b.pw, b.ph);
            }
            for (const b of boxes) if (b.e.hitFlash > 0) { a.fillStyle = `rgba(255,255,255,${Math.min(0.38, b.e.hitFlash * 2)})`; a.fillRect(b.x, b.y, b.pw, b.ph); }
            a.globalCompositeOperation = 'source-over';
        }
    },
    draw(x, e, i) { const b = this.cells.get(e); if (!b) return false; const br = e.isMoving || e.vehicle || e.isDead ? 1 : 1 + Math.sin(performance.now() * 0.0026 + (e.walkPhase || 0)) * 0.012; x.drawImage(this.a, b.x, b.y, b.pw, b.ph, i.x - b.axl, i.y - b.ay * br, b.w, b.h * br); return true; },
    shadow(x, e, i) { const b = this.cells.get(e); if (!b) return; x.save(); x.transform(1, 0, -SHX, SHY, i.x, i.y); x.drawImage(this.s, b.x / 4, b.y / 4, b.pw / 4, b.ph / 4, -b.axl, -b.ay, b.w, b.h); x.restore(); }
};
function wading(e) {      // height of the waterline on a body standing in water, or 0
    if (!e.species || habitatOf(e) === 'air') return 0;
    const sp = e.species, hab = habitatOfSpecies(sp); if (hab === 'sea' || sp === 'dolphin') return 0;
    return (hasSea() && seaDepth(e.pos.x, e.pos.y) > 3) || (ANIMALS[sp].swims && inRiver(e.pos.x, e.pos.y, -4)) ? 3 : 0;
}
/* ---------- People, repainted: jointed limbs, layered armour, shaded volumes.
   Poses follow the same timers as the classic painter, so a blow lands when it looks like it does. ---------- */
const RAMPS = new Map();
const ramp = h => {
    let r = RAMPS.get(h);
    if (!r) {
        const c = /^#[0-9a-f]{6}$/i.test(h || '') ? rgb(h) : [120, 90, 60];
        r = { o: css(mixC(c, [18, 10, 20], 0.74)), d: css(mixC(c, [30, 16, 34], 0.42)), m: css(c), l: css(mixC(c, [255, 240, 214], 0.30)), h: css(mixC(c, [255, 250, 236], 0.62)) };
        RAMPS.set(h, r);
    }
    return r;
};
const STEEL = '#aeb9c6', INK = '#141821';
function limb2(x, a, k, b, w0, w1, col, far) {      // a tapered two-bone limb: outline, body, light
    const c = ramp(col);
    x.lineCap = 'round'; x.lineJoin = 'round';
    x.strokeStyle = c.o; x.lineWidth = w0 + 0.75; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(k[0], k[1]); x.stroke();
    x.lineWidth = w1 + 0.75; x.beginPath(); x.moveTo(k[0], k[1]); x.lineTo(b[0], b[1]); x.stroke();
    x.strokeStyle = far ? c.d : c.m; x.lineWidth = w0; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(k[0], k[1]); x.stroke();
    x.lineWidth = w1; x.beginPath(); x.moveTo(k[0], k[1]); x.lineTo(b[0], b[1]); x.stroke();
    if (!far) { x.strokeStyle = c.l; x.lineWidth = w1 * 0.34; const o = w1 * 0.22; x.beginPath(); x.moveTo(a[0] + o, a[1]); x.lineTo(k[0] + o, k[1]); x.lineTo(b[0] + o, b[1]); x.stroke(); }
}
function plateOn(x, k, b, t0, t1, w, col, far) {    // a piece of armour round part of a bone
    const c = ramp(col), p = t => [mix(k[0], b[0], t), mix(k[1], b[1], t)], m = p(t0), n = p(t1);
    x.lineCap = 'round';
    for (const [st, lw] of [[c.o, w + 0.7], [far ? c.d : c.m, w]]) { x.strokeStyle = st; x.lineWidth = lw; x.beginPath(); x.moveTo(m[0], m[1]); x.lineTo(n[0], n[1]); x.stroke(); }
    if (!far) { x.strokeStyle = c.h; x.lineWidth = w * 0.26; x.beginPath(); x.moveTo(m[0] + w * 0.22, m[1]); x.lineTo(n[0] + w * 0.22, n[1]); x.stroke(); }
}
const joint = (a, b, l1, l2, dir) => {              // elbow or knee between two points
    const dx = b[0] - a[0], dy = b[1] - a[1], D = Math.hypot(dx, dy) || 0.01, d = Math.min(D, l1 + l2 - 0.05);
    const m = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - m * m)) * dir;
    return [a[0] + dx / D * m - dy / D * h, a[1] + dy / D * m + dx / D * h];
};
function poly(x, pts, fill, line, lw) {
    x.beginPath(); pts.forEach((p, i) => p.length > 2 ? x.quadraticCurveTo(p[0], p[1], p[2], p[3]) : i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath();
    if (line) { x.strokeStyle = line; x.lineWidth = lw || 0.8; x.lineJoin = 'round'; x.stroke(); }
    x.fillStyle = fill; x.fill();
}
const gradV = (x, y0, y1, ...c) => { const g = x.createLinearGradient(-3, y0, 3, y1); c.forEach((k, i) => g.addColorStop(i / (c.length - 1), k)); return g; };
function ember(x, path, col, w) {                   // a glowing seam without the cost of a blur
    x.beginPath(); path(); x.lineCap = 'round'; x.lineJoin = 'round';
    x.strokeStyle = col; x.globalAlpha = 0.28; x.lineWidth = w * 3.2; x.stroke(); x.globalAlpha = 1; x.lineWidth = w; x.stroke();
}
function disc(x, cx, cy, r, blue) {                 // the soldiers' round shield
    x.fillStyle = INK; x.beginPath(); x.ellipse(cx, cy, r * 0.68 + 0.4, r + 0.4, 0, 0, TAU); x.fill();
    x.fillStyle = gradV(x, cy - r, cy + r, '#f4f8fc', '#9eabba', '#5a6676'); x.beginPath(); x.ellipse(cx, cy, r * 0.68, r, 0, 0, TAU); x.fill();
    x.fillStyle = gradV(x, cy - r, cy + r, blue ? '#3f7fe0' : '#d9453a', blue ? '#173a86' : '#7c1a18'); x.beginPath(); x.ellipse(cx, cy, r * 0.52, r * 0.78, 0, 0, TAU); x.fill();
    x.strokeStyle = 'rgba(230,240,250,0.8)'; x.lineWidth = 0.45; x.beginPath(); x.moveTo(cx, cy - r * 0.72); x.lineTo(cx, cy + r * 0.72); x.moveTo(cx - r * 0.48, cy); x.lineTo(cx + r * 0.48, cy); x.stroke();
    x.fillStyle = '#e8eef5'; x.beginPath(); x.ellipse(cx, cy, r * 0.2, r * 0.28, 0, 0, TAU); x.fill();
}
function plume(x, y, ang, len, col) {
    const c = ramp(col);
    x.save(); x.translate(y[0], y[1]); x.rotate(ang);
    x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.45, -len * 0.26, len, 0); x.quadraticCurveTo(len * 0.5, len * 0.2, 0, 0);
    x.strokeStyle = c.o; x.lineWidth = 0.6; x.stroke(); x.fillStyle = c.m; x.fill(); x.strokeStyle = c.h; x.lineWidth = 0.3; x.beginPath(); x.moveTo(0, 0); x.lineTo(len * 0.9, 0); x.stroke(); x.restore();
}
function weaponArt(x, e, w, king, blue, attacking, prog, bow) {
    if (w === 'sword' && king) { drawAgamemnonSword(x, 1); return; }
    if (w === 'sword') {
        poly(x, [[-1.8, -0.7], [2.6, -0.75], [2.6, 0.75], [-1.8, 0.7]], '#4a2d18', INK, 0.7);
        x.strokeStyle = '#c9a368'; x.lineWidth = 0.4; for (let k = -1; k < 2.4; k += 0.9) { x.beginPath(); x.moveTo(k, -0.7); x.lineTo(k + 0.4, 0.7); x.stroke(); }
        for (const d of [-1, 1]) { x.fillStyle = '#20262f'; x.beginPath(); for (let k = 3.2; k < 13; k += 2.1) { x.moveTo(k, d * 1.1); x.lineTo(k + 1.1, d * 2.7); x.lineTo(k + 2.1, d * 1.1); } x.fill(); x.strokeStyle = 'rgba(190,210,230,0.75)'; x.lineWidth = 0.3; x.beginPath(); for (let k = 3.2; k < 13; k += 2.1) { x.moveTo(k + 0.1, d * 1.2); x.lineTo(k + 1.1, d * 2.6); } x.stroke(); }
        poly(x, [[2.4, -1], [12.8, -1.45], [14.6, 0, 12.8, 1.45], [2.4, 1]], gradV(x, -1.4, 1.4, '#c08c56', '#8a5a32', '#5d3a20'), INK, 0.6);
    } else if (w === 'butterfly_knife' || w === 'karambit') {
        x.fillStyle = '#e7dcc4'; x.fillRect(-1.2, -0.65, 3.2, 1.3);
        poly(x, w === 'karambit' ? [[2, -0.8], [6, -1.2, 7.4, 2.7], [5, 0.7, 2, 0.8]] : [[2, -0.9], [6.5, -0.9], [8.6, 0.2], [2, 0.9]], gradV(x, -1, 1, '#eef3f8', '#7e8b99'), INK, 0.5);
    } else if (w === 'nunchucks') {
        const f = attacking ? 0.2 : 1.2 + Math.sin(performance.now() * 0.004) * 0.2, bx = 5 + Math.cos(f) * 1.8, by = Math.sin(f) * 1.8;
        limb2(x, [0, 0], [2.5, 0], [5, 0], 1.5, 1.4, '#7a4c28'); x.strokeStyle = '#cfd6de'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(5, 0); x.lineTo(bx, by); x.stroke();
        limb2(x, [bx, by], [bx + Math.cos(f) * 2.5, by + Math.sin(f) * 2.5], [bx + Math.cos(f) * 5, by + Math.sin(f) * 5], 1.4, 1.5, '#7a4c28');
    } else if (w === 'spear') {
        limb2(x, [-9, 0], [4, 0], [18, 0], 1.05, 0.95, '#8a6238');
        x.fillStyle = blue ? '#2f74e6' : '#d23a30'; x.beginPath(); x.moveTo(16, 0.3); x.lineTo(14.4, 3.6); x.lineTo(15.6, 3); x.lineTo(16.4, 3.9); x.lineTo(17.4, 0.3); x.fill();
        poly(x, [[17.4, -0.6], [19.2, -1.8], [24.6, 0], [19.2, 1.8], [17.4, 0.6]], gradV(x, -1.6, 1.6, '#f3f7fb', '#8c98a6'), INK, 0.6); x.strokeStyle = 'rgba(40,50,64,0.6)'; x.lineWidth = 0.3; x.beginPath(); x.moveTo(18, 0); x.lineTo(24, 0); x.stroke();
    } else if (w === 'bow') {
        const c = ramp('#8a5528'), arc = () => { x.beginPath(); x.moveTo(-0.9, -8.2); x.quadraticCurveTo(-1.6, -6.6, 1.4, -5); x.quadraticCurveTo(4.4, -2.6, 3.6, 0); x.quadraticCurveTo(4.4, 2.6, 1.4, 5); x.quadraticCurveTo(-1.6, 6.6, -0.9, 8.2); };
        for (const [st, lw] of [[c.o, 1.9], [c.m, 1.25], [c.h, 0.35]]) { arc(); x.strokeStyle = st; x.lineWidth = lw; x.stroke(); }
        x.strokeStyle = blue ? '#2f74e6' : '#c8352c'; x.lineWidth = 1.7; x.beginPath(); x.moveTo(3.75, -1.3); x.lineTo(3.75, 1.3); x.stroke();
        x.strokeStyle = '#f1f5f9'; x.lineWidth = 0.35; x.beginPath(); x.moveTo(-0.9, -8.2); x.lineTo(bow.nock, 0); x.lineTo(-0.9, 8.2); x.stroke();
        if (bow.pull > 0.3) { x.strokeStyle = '#d3a45e'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(bow.nock, 0); x.lineTo(bow.nock + 11.4, 0); x.stroke(); x.fillStyle = '#e8eef4'; x.beginPath(); x.moveTo(bow.nock + 11, -1.1); x.lineTo(bow.nock + 14, 0); x.lineTo(bow.nock + 11, 1.1); x.fill(); x.fillStyle = blue ? '#7fb2ff' : '#ff8d7f'; x.fillRect(bow.nock, -0.9, 2, 1.8); }
    } else if (w === 'shuriken') {
        if (!attacking || prog < 0.45) { x.beginPath(); for (let k = 0; k < 8; k++) { const g = k * Math.PI / 4, r = k % 2 ? 0.95 : 3; x.lineTo(Math.cos(g) * r, Math.sin(g) * r); } x.closePath(); x.strokeStyle = INK; x.lineWidth = 0.6; x.stroke(); x.fillStyle = '#c4ced9'; x.fill(); x.fillStyle = INK; x.beginPath(); x.arc(0, 0, 0.5, 0, TAU); x.fill(); }
    } else if (WEAPON_PROFILES[w] && WEAPON_PROFILES[w].mode === 'gun') {
        const M = gradV(x, -1.4, 1.4, '#7b828c', '#30343b', '#15171b'), W = gradV(x, -1, 1.4, '#a76c3c', '#6a4022', '#43270f');
        const B = (f, a, b, c, d) => { x.strokeStyle = '#0c0d10'; x.lineWidth = 0.6; x.strokeRect(a, b, c, d); x.fillStyle = f; x.fillRect(a, b, c, d); };
        const stock = () => poly(x, [[-6.4, -0.4], [-1, -0.9], [6, -0.7], [6, 0.8], [-1, 0.9], [-6.4, 2.4]], W, '#0c0d10', 0.6);
        let tip = 11;
        if (w === 'pistol' || w === 'revolver') { B(W, -0.7, -0.3, 1.5, 2.9); B(M, 0, -1.3, 5.6, 1.1); if (w === 'revolver') { x.fillStyle = '#565d67'; x.beginPath(); x.arc(1.4, -0.6, 1.1, 0, TAU); x.fill(); } tip = 5.6; }
        else if (w === 'musket') { stock(); B(M, 2, -0.9, 14, 0.8); x.strokeStyle = '#e4ebf2'; x.lineWidth = 0.5; x.beginPath(); x.moveTo(15, -0.5); x.lineTo(20.4, -0.5); x.stroke(); x.fillStyle = '#d2a63c'; x.fillRect(8, -1, 0.7, 1.7); tip = 16; }
        else if (w === 'rifle') { stock(); B(M, 1, -1, 13, 0.85); x.fillStyle = '#878f9a'; x.fillRect(1.6, -1.6, 0.8, 1); tip = 14; }
        else if (w === 'smg') { B(M, -3, -1, 7, 2); B(M, 4, -0.6, 3.4, 0.9); B(M, 1.5, 1, 1.2, 3); B(M, -0.8, 0.9, 1, 1.9); tip = 7.4; }
        else if (w === 'lmg') { B(M, -5, -1.2, 12, 2.4); B(M, 7, -0.7, 6.4, 1); B('#4c5344', 0, 1.2, 4, 3); x.strokeStyle = '#1d2025'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(10, 0.4); x.lineTo(9, 4); x.moveTo(10, 0.4); x.lineTo(11.6, 4); x.stroke(); tip = 13.4; }
        else { B(M, -5, -1, 10, 2); B(M, 5, -0.6, 6.4, 0.9); poly(x, [[2, 1], [3.5, 4.5], [5, 4], [4, 1]], '#23262b', '#0c0d10', 0.5); B(M, 1, -2.4, 4, 1.1); x.fillStyle = 'rgba(120,205,255,0.9)'; x.fillRect(4.6, -2.2, 0.5, 0.8); }
        if (attacking && prog < 0.35) { const g = x.createRadialGradient(tip + 2, -0.4, 0.2, tip + 2, -0.4, 5); g.addColorStop(0, '#fffbe6'); g.addColorStop(0.35, 'rgba(255,205,90,0.95)'); g.addColorStop(1, 'rgba(255,110,20,0)'); x.fillStyle = g; x.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 1.6 : (k ? 4 : 7); x.lineTo(tip + 2 + Math.cos(k * TAU / 10) * r, -0.4 + Math.sin(k * TAU / 10) * r * 0.7); } x.closePath(); x.fill(); }
    }
}
function swingTrail(x, e, i) {                      // the bright arc behind a swung weapon, drawn over the lit sprite
    const t = e._swing; if (!t) return;
    x.save(); x.translate(i.x, i.y); x.scale(t.f * t.s, t.s); x.translate(t.x, t.y); x.globalCompositeOperation = 'lighter'; x.fillStyle = t.col;
    for (const [al, th] of [[0.30, 5], [0.55, 1.8]]) {      // a crescent: nothing at the start of the swing, widest at the blade
        x.globalAlpha = al * Math.min(1, t.k * 1.5); x.beginPath(); x.arc(0, 0, t.r, t.a0, t.a1);
        for (let n = 10; n >= 0; n--) { const q = n / 10, a = mix(t.a0, t.a1, q), r = t.r - th * q * q; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        x.closePath(); x.fill();
    }
    x.restore();
}
function drawUnitBody(x, e) {
    if (e.isaac || e.lapis || e.species || e.vehicle) { e.drawBody(x); return; }
    const p = toIso(e.pos.x, e.pos.y), vx = Math.cos(e.angle), vy = Math.sin(e.angle), facing = Math.cos(Math.atan2((vx + vy) / 2, vx - vy)) >= 0 ? 1 : -1;
    const mine = e.type === 'friendly', t = mine ? 'friendly' : (e.origType || e.type), size = e.origType || e.type;
    const s = (e.radius / 9) * (size === 'player' ? 1.35 : size === 'friendly' ? 1.15 : 1), king = e.type === 'player', arm = t === 'friendly', blue = isBlueSide(e);
    const fierce = (e.isBoss || t === 'barbarian') && t !== 'modern', wild = fierce && !arm, jie = t === 'jie';
    const L = (mine && e.origType && e.origType !== 'friendly' ? robotLook() : e.look) || {}, uni = L.uniform && !arm && !king, now = Date.now(), w = e.weapon;
    const skin = L.skin || '#8d5a35', skinD = L.dark || '#5e3a20';
    x.save(); x.translate(p.x, p.y - (e.leap ? e.leapAlt : 0)); x.scale(facing * s, s);
    if (e.hitFlash > 0) x.translate(Math.random() - 0.5, 0);
    const ph = e.walkPhase || 0, go = e.isMoving, sw = go ? Math.sin(ph) : 0, breathe = go ? 0 : Math.sin(now * 0.0026 + ph) * 0.18;
    x.translate(0, go ? -Math.abs(Math.cos(ph)) * 0.8 : 0);
    const A = e.attackAnim, hitting = A > 0, prog = 1 - A, strike = hitting ? Math.sin(prog * Math.PI) : 0, mv = hitting ? e.moveType : null, ease = 1 - Math.pow(1 - prog, 3);
    const gun = WEAPON_PROFILES[w] && WEAPON_PROFILES[w].mode === 'gun', longGun = gun && w !== 'pistol' && w !== 'revolver', melee = ['sword', 'spear', 'nunchucks', 'butterfly_knife', 'karambit'].includes(w);
    const hip = -13, sy = -23 + breathe, hy = -27.9 + breathe, R = 3.25, bulk = wild ? 4.7 : king ? 4 : arm ? 3.9 : 3.5;
    if (mv === 'kick') x.translate(-1.5 * strike, 0); else if (mv) x.translate(1.6 * strike, 0);

    // --- capes and cloaks, behind everything ---
    const fl = sw * 1.1 + Math.sin(now * 0.003 + ph) * 0.45 + (go ? 1.6 : 0) + (e.leap ? 3 : 0);
    if (king || (arm && !longGun) || (wild && e.isBoss) || jie) {
        const c = king ? ['#3a4a78', '#141a30', '#070912'] : arm ? ['#3f7be0', '#1f4aa8', '#122a62'] : jie ? [ramp(L.hood || '#27272a').l, ramp(L.hood || '#27272a').m, ramp(L.hood || '#27272a').o] : ['#6d4a2c', '#402816', '#22130a'];
        const len = king ? -2.4 : arm ? -7.4 : -4, out = king ? -7.6 : arm ? -5.4 : -6;
        poly(x, [[1.6, sy - 0.6], [out * 0.62, sy + 1.4, out - fl, len - 0.8], [out * 0.7 - fl * 0.8, len + 1, out * 0.3 - fl * 0.5, len + 0.2], [-0.4, hip, 0.6, sy + 1.4]], gradV(x, sy, len, ...c), INK, 0.8);
        x.strokeStyle = 'rgba(0,0,0,0.28)'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(-1.2, sy + 1.6); x.quadraticCurveTo(out * 0.55, hip - 2, out * 0.62 - fl * 0.8, len); x.stroke();
        if (king || arm) { x.strokeStyle = king ? '#5cc8ff' : '#c9dcf7'; x.lineWidth = king ? 0.7 : 0.5; x.beginPath(); x.moveTo(out - fl, len - 0.8); x.quadraticCurveTo(out * 0.7 - fl * 0.8, len + 1, out * 0.3 - fl * 0.5, len + 0.2); x.stroke(); }
    }
    // --- legs ---
    const legC = arm ? '#39465c' : king ? '#1d2230' : (L.legs || skin), legD = arm ? '#2c374a' : king ? '#161a25' : (L.legs || skinD), boot = uni ? '#2a211b' : null;
    const foot = f => go ? [Math.sin(f) * 4.3, -0.7 - Math.max(0, Math.cos(f)) * 2.3] : [f > 1 ? -2 : 1.7, -0.7];
    const leg = (hx, f, far) => {
        const hp = [hx, hip + 0.4], ft = mv === 'kick' && !far ? [4 + 8.6 * strike, hip + 11.8 - 12 * strike] : foot(f), k = joint(hp, ft, 6.4, 6.7, -1), c = far ? legD : legC;
        limb2(x, hp, k, ft, 2.7, 2.05, c, far);
        if (arm || king) { plateOn(x, k, ft, 0.12, 0.86, 2.35, king ? '#343b4c' : STEEL, far); const g = ramp(king ? '#8d9bb0' : '#cfd8e2'); x.fillStyle = far ? g.d : g.m; x.beginPath(); x.arc(k[0], k[1], 1.25, 0, TAU); x.fill(); }
        else if (boot) plateOn(x, k, ft, 0.5, 1, 2.2, boot, far);
        else plateOn(x, k, ft, 0.62, 0.78, 2.1, L.paint || '#d6c7a4', far);
        const fc = ramp(arm ? '#8492a4' : king ? '#2b3140' : boot || (far ? skinD : skin)), tilt = mv === 'kick' && !far ? -0.9 * strike : 0;
        x.save(); x.translate(ft[0], ft[1]); x.rotate(tilt); poly(x, [[-1.2, -1], [1, -1], [3, -0.2, 3, 0.8], [-1.3, 0.8]], far ? fc.d : fc.m, fc.o, 0.6); x.restore();
    };
    leg(-1.2, go ? ph + Math.PI : 2, true);
    // --- far arm, with shield, bowstring or fore-grip ---
    const bs = [-bulk * 0.66, sy + 1.4]; let bh, pull = 0;
    if (w === 'bow') { pull = e.currentTarget && !e.currentTarget.isDead ? (hitting && prog < 0.25 ? 0 : clamp(1 - e.attackCooldown * e.attackSpeed, 0, 1)) : 0.15; bh = [8 - pull * 6, sy + 2]; }
    else if (longGun) bh = [bulk * 0.7 + 11.4 - strike * 1.5, sy + 2];
    else if (mv === 'punch') bh = [bs[0] + 4 + 11 * strike, sy + 1.5 - strike];
    else if (melee && (arm || king)) bh = [bs[0] + 2.6 - sw * 1.2, sy + 7.4];
    else { const q = Math.PI / 2 + 0.25 - sw * 0.6; bh = [bs[0] + Math.cos(q) * 8.2, bs[1] + Math.sin(q) * 8.2]; }
    const backArm = () => {
        const el = joint(bs, bh, 4.6, 4.8, 1), c = arm ? '#39465c' : king ? '#1d2230' : (L.uniform || skinD);
        limb2(x, bs, el, bh, 2.2, 1.8, c, true); if (arm || king) plateOn(x, el, bh, 0.15, 0.8, 2.1, king ? '#343b4c' : STEEL, true);
        x.fillStyle = ramp(arm || king ? '#5b6778' : skinD).m; x.beginPath(); x.arc(bh[0], bh[1], 1.15, 0, TAU); x.fill();
    };
    if (!longGun) backArm();
    leg(1.2, go ? ph : 0, false);
    // --- torso ---
    const body = [[-2.5, hip + 0.6], [2.6, hip + 0.6], [3.1, -17.5, bulk, sy + 1.4], [bulk - 0.4, sy - 0.7, 1.2, sy - 0.9], [-1.4, sy - 0.9], [-bulk + 0.2, sy - 0.7, -bulk, sy + 1.4], [-3, -17.5, -2.5, hip + 0.6]];
    if (wild) { x.fillStyle = '#24160d'; for (let k = 0; k < 9; k++) { const a = k / 8 * Math.PI; x.beginPath(); x.ellipse(Math.cos(a) * (bulk + 0.6), sy + 1 + Math.sin(a) * 1.6, 1.8, 2.4, a, 0, TAU); x.fill(); } }
    if (arm) {
        poly(x, body, gradV(x, sy, hip, '#f2f6fa', '#b3becb', '#66738a'), INK, 0.9);
        x.strokeStyle = 'rgba(48,60,80,0.75)'; x.lineWidth = 0.45; x.beginPath(); x.moveTo(-3, sy + 4.6); x.quadraticCurveTo(0.2, sy + 6.4, 3.2, sy + 4.4); x.moveTo(-2.5, sy + 7); x.quadraticCurveTo(0.2, sy + 8.4, 2.7, sy + 6.9); x.stroke();
        x.fillStyle = 'rgba(255,255,255,0.75)'; x.beginPath(); x.ellipse(1.7, sy + 2.2, 1.2, 0.6, -0.5, 0, TAU); x.fill();
        x.fillStyle = 'rgba(56,189,248,0.35)'; x.beginPath(); x.arc(0.3, sy + 3.5, 1.7, 0, TAU); x.fill(); x.fillStyle = '#d5f3ff'; x.beginPath(); x.arc(0.3, sy + 3.5, 0.75, 0, TAU); x.fill();
    } else if (king) {
        poly(x, body, gradV(x, sy, hip, '#59637a', '#222735', '#0b0d14'), '#05060a', 0.9);
        drawAgamemnonCuirass(x, 1, sy, hip, bulk - 0.3, now, ph);
        const q = 0.65 + 0.35 * Math.sin(now * 0.006); ember(x, () => { x.moveTo(-1.8, sy + 1.4); x.lineTo(-0.6, sy + 3.2); x.lineTo(-1.2, sy + 5); x.lineTo(0.2, hip - 0.8); x.moveTo(-0.6, sy + 3.2); x.lineTo(1.5, sy + 2.5); x.lineTo(2.4, sy + 3.8); }, `rgba(110,210,255,${q})`, 0.45);
    } else {
        const c = ramp(L.uniform || skin); poly(x, body, gradV(x, sy, hip, c.l, c.m, c.d), c.o, 0.8);
        if (!uni) {
            x.strokeStyle = c.d; x.lineWidth = 0.5; x.beginPath(); x.arc(-1, sy + 2.3, 1.7, 0.3, 2.6); x.moveTo(3.1, sy + 2.6); x.arc(1.6, sy + 2.3, 1.6, 0.3, 2.6); x.moveTo(0.3, sy + 4.4); x.lineTo(0.3, hip - 1); x.moveTo(-1.3, sy + 6.3); x.lineTo(1.8, sy + 6.3); x.stroke();
            x.strokeStyle = L.paint || '#e7dcc4'; x.lineWidth = 0.95; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(-2.7, sy + 2.6); x.lineTo(0.2, sy + 4.7); x.lineTo(3, sy + 2.6); x.moveTo(-2.2, sy + 5.6); x.lineTo(0.2, sy + 7.4); x.lineTo(2.5, sy + 5.6); x.stroke();
            x.fillStyle = '#f4ead2'; for (let k = 0; k < 5; k++) { const a = 0.45 + k * 0.56; x.beginPath(); x.arc(0.2 + Math.cos(a) * 2.5, sy - 0.8 + Math.sin(a) * 2.1, 0.45, 0, TAU); x.fill(); }
        } else if (e.era === 10) {
            poly(x, [[-3, sy + 0.8], [3.1, sy + 0.8], [2.9, sy + 8], [-2.7, sy + 8]], gradV(x, sy, hip, '#4b505a', '#25282e'), '#0b0c0e', 0.7);
            x.fillStyle = '#5d636e'; for (const k of [-2.2, -0.3, 1.5]) x.fillRect(k, sy + 5, 1.4, 2.2); x.fillStyle = blue ? '#4a90ff' : '#e04b3f'; x.fillRect(-1.6, sy + 1.8, 3.4, 1.1);
        } else {
            x.strokeStyle = c.o; x.lineWidth = 0.4; x.beginPath(); x.moveTo(0.6, sy + 0.4); x.lineTo(0.6, hip - 1); x.stroke(); x.fillStyle = '#e5c25b'; for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(1.1, sy + 1.6 + k * 2, 0.34, 0, TAU); x.fill(); }
            if (e.era >= 4) { x.strokeStyle = e.era === 4 ? '#eef0f3' : e.era === 6 ? '#f2ead8' : '#3a2a1c'; x.lineWidth = 1.1; x.beginPath(); x.moveTo(-bulk * 0.8, sy + 0.4); x.lineTo(2.3, hip - 0.8); x.stroke(); }
            if (e.era >= 8) { x.fillStyle = '#4a4128'; for (const k of [-2.3, 0.9]) { x.fillRect(k, hip - 2.7, 1.5, 1.9); } }
        }
    }
    // --- skirt, belt ---
    if (arm || king) {
        for (let k = 0; k < 5; k++) { const u = -2.75 + k * 1.15, z = u * 1.22 + sw * 0.5; poly(x, [[u, hip - 0.6], [u + 1.1, hip - 0.6], [z + 1.2, hip + 4.6], [z + 0.6, hip + 5.3], [z, hip + 4.6]], k % 2 ? (king ? '#1a2032' : '#2458bd') : (king ? '#4b566b' : '#c3cdd8'), INK, 0.45); }
    } else if (!uni) {
        const c = ramp(L.cloth || '#6b4a2b'); poly(x, [[-2.9, hip - 1], [3, hip - 1], [3, hip + 2.4], [1.7 + sw * 0.7, hip + 5.8], [0.2 + sw * 0.7, hip + 4.6], [-1.6 + sw * 0.7, hip + 5.9], [-2.9, hip + 2.4]], gradV(x, hip - 1, hip + 6, c.l, c.m, c.d), c.o, 0.7);
        if (jie) poly(x, [[-3, hip - 1], [3, hip - 1], [3.6 + sw, hip + 9.6], [-3.8 + sw, hip + 9.6]], gradV(x, hip, hip + 10, c.m, c.d, c.o), c.o, 0.7);
    } else if (e.era <= 6) { const c = ramp(L.uniform); poly(x, [[-2.8, hip - 0.6], [2.9, hip - 0.6], [3.5 + sw * 0.5, hip + 4.4], [-3.4 + sw * 0.5, hip + 4.4]], gradV(x, hip, hip + 5, c.m, c.d), c.o, 0.7); }
    x.strokeStyle = INK; x.lineWidth = 1.9; x.lineCap = 'butt'; x.beginPath(); x.moveTo(-2.8, hip - 0.8); x.lineTo(2.9, hip - 0.8); x.stroke();
    x.strokeStyle = king ? '#c7d2e0' : arm ? '#5b6a82' : uni ? '#4a3524' : '#c8a46a'; x.lineWidth = 1.15; x.beginPath(); x.moveTo(-2.7, hip - 0.8); x.lineTo(2.8, hip - 0.8); x.stroke();
    x.fillStyle = arm || king ? '#8fdcff' : '#e9c767'; x.fillRect(-0.3, hip - 1.5, 1.3, 1.4);
    // --- shield on the off arm, in front of the hip ---
    if (melee && king) drawAgamemnonShield(x, bh[0] + 0.2, bh[1] - 1.8, 1); else if (melee && arm) disc(x, bh[0] - 0.4, bh[1] - 1, 4.5, blue);
    if (mv === 'punch' && !king && !(arm && melee)) { x.fillStyle = ramp(skin).m; x.beginPath(); x.arc(bh[0], bh[1], 1.5, 0, TAU); x.fill(); }
    // --- head ---
    const c = ramp(skin);
    if (!king) {
        x.lineCap = 'butt'; x.strokeStyle = arm ? '#2c374a' : c.d; x.lineWidth = 2; x.beginPath(); x.moveTo(0.3, sy - 0.2); x.lineTo(0.4, hy + R * 0.7); x.stroke();
        if (!arm) {
            const g = x.createRadialGradient(1.2, hy - 1.2, 0.4, 0.4, hy, R * 1.25); g.addColorStop(0, c.l); g.addColorStop(0.55, c.m); g.addColorStop(1, c.d);
            poly(x, [[-2.5, hy - 0.4], [-2.5, hy - R, 0.4, hy - R], [3.1, hy - R, 3.2, hy - 0.8], [4.2, hy + 0.7], [3.3, hy + 1], [3.2, hy + 2.4], [2, hy + 3.4, 0.4, hy + 2.9], [-2.3, hy + 2, -2.5, hy - 0.4]], g, c.o, 0.7);
            if (!uni && !jie) { x.fillStyle = '#1c120c'; x.beginPath(); x.moveTo(3, hy - 1.7); x.quadraticCurveTo(1.6, hy - R - 1.5, -1.6, hy - R - 0.2); x.quadraticCurveTo(-3.9, hy - 1.4, -3, hy + 2.2); x.quadraticCurveTo(-1.4, hy + 1.4, -1.2, hy - 0.8); x.quadraticCurveTo(0.4, hy - 2, 3, hy - 1.7); x.fill(); x.fillStyle = L.paint || '#d9c9a6'; x.fillRect(0.4, hy - 1, 3, 0.95); }
            x.fillStyle = fierce ? '#ffd9c9' : '#fff'; x.beginPath(); x.ellipse(2.2, hy - 0.5, 0.75, 0.55, 0, 0, TAU); x.fill(); x.fillStyle = fierce ? (blue ? '#2f74e6' : '#e0261b') : '#120a08'; x.beginPath(); x.arc(2.45, hy - 0.5, 0.42, 0, TAU); x.fill();
            x.strokeStyle = c.o; x.lineWidth = 0.45; x.beginPath(); x.moveTo(1.3, hy - 1.4); x.lineTo(3, hy - 1.1); x.stroke();
            if (e.expressionTimer > 0) { x.fillStyle = '#2a0f08'; x.beginPath(); x.ellipse(2.4, hy + 1.7, 0.75, 0.6, 0, 0, TAU); x.fill(); } else { x.beginPath(); x.moveTo(1.9, hy + 1.7); x.lineTo(3, hy + 1.6); x.stroke(); }
        }
    }
    if (king) drawAgamemnonHead(x, 1, hy, R, now, e);
    else if (arm) {
        const crest = e.isBoss ? '#f0b429' : '#2f6fe0', cr = ramp(crest);
        poly(x, [[2, hy - R * 1.12], [0.4, hy - R * 2.15, -3, hy - R * 1.7], [-5.2, hy - R * 1.1, -5 - fl * 0.25, hy + 0.8], [-3.6, hy - R * 0.5, -2.4, hy - R * 0.9]], gradV(x, hy - R * 2, hy, cr.l, cr.m, cr.d), cr.o, 0.7);
        poly(x, [[-3.4, hy + 2.6], [-4.1, hy - 3.4, 0.2, hy - R * 1.32], [4.4, hy - 3.6, 4.2, hy - 0.4], [4, hy + 2.9], [2.2, hy + 3.7], [-1.4, hy + 3]], gradV(x, hy - R * 1.3, hy + R, '#ffffff', '#bcc7d3', '#6d7a8e'), INK, 0.9);
        poly(x, [[0.3, hy - 1.4], [4.35, hy - 1.2], [4.2, hy + 0.7], [0.6, hy + 0.5]], '#0e1a2a', null);
        ember(x, () => { x.moveTo(1, hy - 0.4); x.lineTo(4, hy - 0.3); }, '#7fdcff', 0.75);
        x.strokeStyle = 'rgba(40,52,72,0.8)'; x.lineWidth = 0.4; x.beginPath(); x.moveTo(2.4, hy + 0.8); x.lineTo(2.4, hy + 3.3); x.moveTo(3.3, hy + 0.9); x.lineTo(3.3, hy + 3); x.moveTo(-3.4, hy + 1); x.lineTo(0.4, hy + 0.9); x.stroke();
        x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.ellipse(1.4, hy - 2.8, 1.3, 0.5, 0.35, 0, TAU); x.fill();
    } else if (wild && !jie) {
        const bone = gradV(x, hy - 5, hy, '#fff8e6', '#d8c7a0', '#9c8660');
        for (const h of [[-1.6, hy - 2.6, -7.6, hy - 5.6, -5, hy - 11], [2.2, hy - 2.9, 7.4, hy - 6.2, 4.2, hy - 11.6]]) { for (const [st, lw] of [['#3b2a18', 2.3], ['#e2d3ae', 1.6], ['#fffaf0', 0.45]]) { x.strokeStyle = st; x.lineWidth = lw; x.lineCap = 'round'; x.beginPath(); x.moveTo(h[0], h[1]); x.quadraticCurveTo(h[2], h[3], h[4], h[5]); x.stroke(); } }
        poly(x, [[-3.4, hy - 0.9], [-3.4, hy - 4.8, 0.6, hy - 4.8], [4, hy - 4.6, 4.8, hy - 1.7], [4.4, hy - 0.9], [2, hy - 1.4]], bone, '#3b2a18', 0.7); x.fillStyle = '#1a0f08'; x.beginPath(); x.ellipse(2, hy - 2.7, 0.8, 0.65, 0.2, 0, TAU); x.fill();
        for (const d of [-1, 1]) poly(x, [[d * bulk * 0.6, sy - 0.2], [d * (bulk + 1.7), sy - 5], [d * (bulk + 0.4), sy + 1]], bone, '#3b2a18', 0.6);
        if (blue) plume(x, [-2, hy - 3], -2.3, 7, '#3b82f6');
    } else if (t === 'hunter') {
        x.strokeStyle = L.paint || '#dc2626'; x.lineWidth = 1.1; x.lineCap = 'butt'; x.beginPath(); x.moveTo(-2.7, hy - 1.5); x.quadraticCurveTo(0.6, hy - 2.6, 3.1, hy - 1.8); x.stroke();
        plume(x, [-1.9, hy - 1.8], -2.05, 7, '#b98246'); plume(x, [-2.2, hy - 1.4], -2.5, 6.2, '#efe3c8');
    } else if (t === 'modern') drawEraHead(x, L.head, 1, hy, R);
    else if (jie) {
        const h = ramp(L.hood || '#27272a'); poly(x, [[-3.6, hy + 3.6], [-4.8, hy - 4.4, 0.6, hy - R * 1.42], [3.4, hy - R * 1.2, 3.4, hy - 1.8], [1.2, hy - 2.2, 0.9, hy + 1], [1.2, hy + 3.6]], gradV(x, hy - 4, hy + 4, h.l, h.m, h.d), h.o, 0.7);
        poly(x, [[1, hy - 2], [4.5, hy - 1.5], [3.8, hy + 2.2], [2.2, hy + 3], [1.1, hy + 1.4]], gradV(x, hy - 2, hy + 3, '#fbf6ea', '#c3b9a6'), '#2a2430', 0.5); ember(x, () => { x.moveTo(2.2, hy - 0.4); x.lineTo(3.3, hy - 0.5); }, L.gem || '#c084fc', 0.85);
    }
    // --- near arm and weapon ---
    const sh = [bulk * 0.66, sy + 1.4]; let a = 0.55 + sw * 0.15, wa = a - 1.15, reach = 0, trail = null; const blade = w === 'sword' || w === 'butterfly_knife' || w === 'karambit';
    if (mv === 'punch' || mv === 'kick') { a = 1.2; wa = a - 1.6; }
    else if (blade && mv === 'sweep') { a = -1 + 1.9 * ease; wa = a - 0.25; trail = -1.25; }
    else if (blade && mv === 'stab') { a = 0.15; reach = strike * 7; wa = 0.05; }
    else if (blade) { if (hitting) { a = -2.4 + 3.3 * ease; trail = -3.55; } wa = a - 1.15; }
    else if (w === 'nunchucks') { if (hitting) { a = -3 + 6.6 * ease; trail = -3.6; } wa = a - 0.6; }
    else if (w === 'spear') { a = hitting ? 0.05 : 0.35; reach = hitting ? strike * 7 : 0; wa = hitting ? -0.04 : -0.3; }
    else if (gun) { a = -0.05; wa = -0.03; reach = -strike * 1.5; }
    else if (w === 'bow') { a = -0.02; wa = 0; }
    else if (w === 'shuriken') { if (hitting) a = -2.7 + 3.1 * ease; wa = a; }
    const al = longGun ? 6 : 8.3, hand = [sh[0] + Math.cos(a) * al + reach, sh[1] + Math.sin(a) * al], el = joint(sh, hand, 4.6, 4.7, longGun ? 1 : 0.8);
    if (hitting && prog < 0.85 && trail !== null) {
        const rr = 8.5 + (w === 'nunchucks' ? 9 : w === 'sword' ? 12 : 7);
        e._swing = { x: sh[0], y: sh[1], r: rr, a0: Math.max(trail, wa - 1.7), a1: wa, k: 1 - prog, s: s * UNIT_DRAW_SCALE, f: facing, col: king ? '#8fdcff' : blue ? '#d6e9ff' : '#ffdcc0' };
    } else e._swing = null;
    const weapon = () => { x.save(); x.translate(hand[0], hand[1]); x.rotate(wa); weaponArt(x, e, w, king, blue, hitting, prog, { pull, nock: bh[0] - hand[0] }); x.restore(); };
    if (longGun) { weapon(); backArm(); }
    limb2(x, sh, el, hand, 2.35, 1.9, arm ? '#39465c' : king ? '#242a3a' : (L.uniform || skin), false);
    if (arm || king) plateOn(x, el, hand, 0.12, 0.8, 2.25, king ? '#586379' : '#c3cdd9', false);
    if (!longGun) weapon();
    x.fillStyle = INK; x.beginPath(); x.arc(hand[0], hand[1], 1.5, 0, TAU); x.fill(); x.fillStyle = arm ? '#8fa0b5' : king ? '#4a5468' : c.m; x.beginPath(); x.arc(hand[0], hand[1], 1.15, 0, TAU); x.fill();
    if (arm || king) {                              // pauldron
        const g = king ? ['#8593ab', '#2c3344', '#10131c'] : ['#ffffff', '#b4c0cd', '#66748a'];
        x.fillStyle = INK; x.beginPath(); x.ellipse(sh[0] - 0.2, sh[1] - 0.5, 2.9, 2.4, 0.25, 0, TAU); x.fill(); x.fillStyle = gradV(x, sh[1] - 3, sh[1] + 2, ...g); x.beginPath(); x.ellipse(sh[0] - 0.2, sh[1] - 0.5, 2.45, 1.95, 0.25, 0, TAU); x.fill();
        x.strokeStyle = king ? '#5cc8ff' : '#2f6fe0'; x.lineWidth = 0.6; x.beginPath(); x.ellipse(sh[0] - 0.2, sh[1] - 0.5, 2, 1.5, 0.25, 0.3, 2.7); x.stroke();
    }
    x.restore();
}

/* ============================================================================
   5. EFFECTS
   ============================================================================ */
const _fx = [], decals = [];
const puff = (x, y, z, col, r, life, o = {}) => { if (_fx.length < 420) _fx.push(Object.assign({ k: 'puff', x, y, z, col, r, life, t: 0, v: Math.random() * 3 | 0, rot: Math.random() * TAU, vx: (Math.random() - 0.5) * 10, vz: 12 + Math.random() * 14, a: 0.7, grow: 1.4 }, o)); };
function burst(pos, power) {      // a real explosion: flash, fireball, smoke, embers, scorched ground
    const { x, y } = pos;
    _fx.push({ k: 'flash', x, y, z: 14, r: 120 * power, col: '#ffb347', life: 0.28, t: 0 }, { k: 'ring', x, y, r: 95 * power, col: '#ffd9a0', life: 0.45, t: 0 });
    for (let i = 0; i < 9; i++) puff(x + (Math.random() - 0.5) * 24, y + (Math.random() - 0.5) * 24, 6 + Math.random() * 16, i % 2 ? '#ff7a1c' : '#ffc14d', 15 * power, 0.42 + Math.random() * 0.25, { glow: 1, vz: 45, a: 1 });
    for (let i = 0; i < 10; i++) puff(x + (Math.random() - 0.5) * 34, y + (Math.random() - 0.5) * 34, 12, '#4a4340', 17 * power, 1.3 + Math.random() * 0.9, { vz: 34 + Math.random() * 22, a: 0.6, delay: 0.08 + Math.random() * 0.15 });
    for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, v = 60 + Math.random() * 160; _fx.push({ k: 'ember', x, y, z: 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 90 + Math.random() * 170, col: '#ffa23a', life: 0.7 + Math.random() * 0.6, t: 0, r: 1.6 }); }
    decals.push({ x, y, r: 34 * power, t: 0 }); if (decals.length > 24) decals.shift();
}
function stepFx(dt) {
    for (let i = _fx.length - 1; i >= 0; i--) { const f = _fx[i]; if (f.delay > 0) { f.delay -= dt; continue; } f.t += dt / f.life; if (f.t >= 1) { _fx.splice(i, 1); continue; } if (f.k === 'puff') { f.z += f.vz * dt; f.vz *= 1 - dt * 1.4; f.x += (f.vx + 7) * dt; f.rot += dt * 0.4; } else if (f.k === 'ember') { f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vz -= 420 * dt; if (f.z < 0) { f.z = 0; f.vz *= -0.35; f.vx *= 0.5; f.vy *= 0.5; } } }
    for (const d of decals) d.t += dt; while (decals.length && decals[0].t > 26) decals.shift();
}
function drawFx(x, f) {
    if (f.delay > 0) return; const p = toIso(f.x, f.y), k = f.t, y = p.y - (f.z || 0);
    if (f.k === 'puff') { const r = f.r * (0.55 + k * f.grow), a = f.a * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85); if (a <= 0) return; x.save(); x.globalAlpha = a; if (f.glow) x.globalCompositeOperation = 'lighter'; x.translate(p.x, y); x.rotate(f.rot); x.drawImage(puffSprite(f.col, f.v), -r, -r, r * 2, r * 2); x.restore(); }
    else if (f.k === 'flash') glow(x, p.x, y, f.r * (0.7 + k * 0.5), f.col, 1 - k);
    else if (f.k === 'ring') { const r = f.r * (1 - Math.pow(1 - k, 3)); x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = (1 - k) * 0.8; x.strokeStyle = f.col; x.lineWidth = 7 * (1 - k) + 0.5; x.beginPath(); x.ellipse(p.x, p.y, r, r / 2, 0, 0, TAU); x.stroke(); x.restore(); }
    else if (f.k === 'ripple') { const r = f.r * (0.3 + k); x.save(); x.globalAlpha = (1 - k) * 0.55; x.strokeStyle = '#e9fbff'; x.lineWidth = 1.2; x.beginPath(); x.ellipse(p.x, p.y, r, r * 0.45, 0, 0, TAU); x.stroke(); x.restore(); }
    else if (f.k === 'ember') { glow(x, p.x, y, 7 * (1 - k * 0.5), f.col, (1 - k)); x.fillStyle = `rgba(255,236,170,${1 - k})`; x.beginPath(); x.arc(p.x, y, f.r * (1 - k * 0.6), 0, TAU); x.fill(); }
    else if (f.k === 'hit') { const r = f.r * (0.5 + k); x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 1 - k; x.translate(p.x, y); x.rotate(f.rot); x.fillStyle = f.col; x.beginPath(); for (let i = 0; i < 8; i++) { const q = i % 2 ? r * 0.16 : r * (i % 4 ? 0.55 : 1); x.lineTo(Math.cos(i * TAU / 8) * q, Math.sin(i * TAU / 8) * q); } x.fill(); x.restore(); }
}
function flame(x, px, py, s, t) {
    glow(x, px, py - 5 * s, 34 * s * (0.92 + 0.1 * Math.sin(t * 0.013 + px)), '#ff8a2a', 0.75);
    x.save(); x.globalCompositeOperation = 'lighter'; for (const [w, h, c] of [[4.2, 14, 'rgba(255,92,20,0.75)'], [2.9, 10.5, 'rgba(255,170,50,0.85)'], [1.5, 6.5, 'rgba(255,246,200,0.95)']]) { const sw = Math.sin(t * 0.011 + px + h) * 2 * s, H = h * s * (0.9 + 0.18 * Math.sin(t * 0.02 + h + px)); x.fillStyle = c; x.beginPath(); x.moveTo(px - w * s, py); x.quadraticCurveTo(px - w * s * 1.1, py - H * 0.5, px + sw, py - H); x.quadraticCurveTo(px + w * s * 1.1, py - H * 0.5, px + w * s, py); x.quadraticCurveTo(px, py + 2 * s, px - w * s, py); x.fill(); } x.restore();
}
function ring(x, px, py, r, col, a = 1, t = 0) {      // a soft glowing marker lying on the ground
    x.save(); x.translate(px, py); x.scale(1, 0.48); const q = rgb(col), g = x.createRadialGradient(0, 0, r * 0.45, 0, 0, r * 1.15); g.addColorStop(0, css(q, 0)); g.addColorStop(0.74, css(q, 0.30 * a)); g.addColorStop(0.84, css(mixC(q, [255, 255, 255], 0.35), 0.95 * a)); g.addColorStop(0.9, css(q, 0.35 * a)); g.addColorStop(1, css(q, 0)); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r * 1.15, 0, TAU); x.fill();
    if (t) { x.rotate(t); x.strokeStyle = css(mixC(q, [255, 255, 255], 0.5), 0.8 * a); x.lineWidth = 2; for (let k = 0; k < 6; k++) { x.beginPath(); x.arc(0, 0, r * 1.12, k * TAU / 6, k * TAU / 6 + 0.45); x.stroke(); } } x.restore();
}
function banner(x, px, py, dir, len, h, col, t) {
    const n = 8, top = [], bot = []; for (let i = 0; i <= n; i++) { const u = i / n, w = Math.sin(t * 0.005 - u * 4.2 + px) * 3.2 * u; top.push([px + dir * len * u, py + w + u * 2]); bot.push([px + dir * len * u * (i === n ? 0.84 : 1), py + h * (1 - u * 0.25) + w + u * 2]); }
    const g = x.createLinearGradient(px, 0, px + dir * len, 0), q = rgb(col); for (let i = 0; i <= 4; i++) g.addColorStop(i / 4, css(mixC(q, i % 2 ? [255, 255, 255] : [0, 0, 30], 0.22))); x.fillStyle = g; x.beginPath(); top.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); bot.reverse().forEach(p => x.lineTo(p[0], p[1])); x.closePath(); x.fill(); x.strokeStyle = 'rgba(255,225,150,0.75)'; x.lineWidth = 0.8; x.stroke();
}
function nugaWorm(x, px, py, s, t) {
    glow(x, px, py, 46 * s, '#35e06a', 0.62 + 0.14 * Math.sin(t * 0.004)); const P = []; for (let i = 0; i <= 15; i++) { const u = i / 15; P.push([px + (u - 0.5) * 25 * s, py + Math.sin(u * 7 + t * 0.006) * 5 * s * (0.5 + u * 0.5) - Math.sin(u * 3.1) * 3 * s]); }
    P.forEach((p, i) => { const r = (2.4 + 2.2 * Math.sin((0.12 + i / 15 * 0.8) * Math.PI)) * s, g = x.createRadialGradient(p[0] - r * 0.4, p[1] - r * 0.5, 0, p[0], p[1], r); g.addColorStop(0, '#e2ffd0'); g.addColorStop(0.4, i % 2 ? '#4be36f' : '#2cc558'); g.addColorStop(1, '#0c6a30'); x.fillStyle = g; x.beginPath(); x.arc(p[0], p[1], r, 0, TAU); x.fill(); });
    const h = P[15]; x.fillStyle = '#fff'; x.beginPath(); x.arc(h[0] + s, h[1] - 1.6 * s, 1.5 * s, 0, TAU); x.fill(); x.fillStyle = '#08210f'; x.beginPath(); x.arc(h[0] + 1.4 * s, h[1] - 1.6 * s, 0.7 * s, 0, TAU); x.fill();
}

/* ---------- Buildings in play ---------- */
function drawBase(x, b, t) {
    const p = toIso(b.pos.x, b.pos.y), lv = b.isPlayer ? baseLevel : 1, r = b.radius; x.save(); x.translate(p.x, p.y);
    const wall = (a0, a1) => { for (let i = 0; i < 18; i++) { const a = a0 + i / 17 * (a1 - a0), px = Math.cos(a) * r * 2.05, py = Math.sin(a) * r * 1.02; if (Math.abs(px) < 16 && py > 0) continue; stamp(x, rockSprite('#b3aa9b', i % 6, ''), px, py + 3, 0.62); if (lv >= 3) { log(x, px, py - 2, px, py - 25, 4.6); x.fillStyle = '#ffd75e'; x.beginPath(); x.moveTo(px - 2.6, py - 24); x.lineTo(px, py - 33); x.lineTo(px + 2.6, py - 24); x.fill(); } } };
    if (lv >= 5) { const g = x.createRadialGradient(0, -r * 0.7, r, 0, -r * 0.7, r * 2.6); g.addColorStop(0, 'rgba(80,160,255,0)'); g.addColorStop(0.86, `rgba(110,185,255,${0.16 + 0.05 * Math.sin(t * 0.002)})`); g.addColorStop(1, 'rgba(190,230,255,0.42)'); x.fillStyle = g; x.beginPath(); x.ellipse(0, -2, r * 2.6, r * 2.7, 0, Math.PI, 0); x.ellipse(0, -2, r * 2.6, r * 1.25, 0, 0, Math.PI); x.fill(); }
    if (lv >= 2) wall(Math.PI, TAU);
    stamp(x, hutSprite(b.isPlayer), 0, 0);
    for (const s of [-1, 1]) { const px = s * 58; if (b.isPlayer) banner(x, px + s * 3, -51, s, 27, 15, '#2563eb', t); flame(x, s * 44, 7, 0.62, t); log(x, s * 44, 18, s * 44, 7, 2.6); }
    glow(x, -4, 6, 34, '#ff9a3c', 0.32 + 0.06 * Math.sin(t * 0.01)); nugaWorm(x, 0, -100, 0.95, t);
    if (lv >= 2) wall(0, Math.PI);
    if (lv >= 4) for (const s of [-1, 1]) { log(x, s * 74, 10, s * 74, -72, 3.4); banner(x, s * 74, -70, s, 34, 20, '#1d4ed8', t + 300); }
    if (lv > 1) { x.fillStyle = 'rgba(12,20,44,0.92)'; x.strokeStyle = '#ffd75e'; x.lineWidth = 1.8; x.beginPath(); x.arc(0, -124, 11, 0, TAU); x.fill(); x.stroke(); x.fillStyle = '#ffe58a'; x.font = '800 12px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(lv), 0, -123.5); }
    x.restore(); if (Math.random() < 0.05) puff(b.pos.x - 6, b.pos.y - 6, 78, '#b9b2aa', 9, 2.6, { a: 0.28, vz: 20 });
    if (b.hp < b.maxHp * 0.55 && Math.random() < 0.12) puff(b.pos.x + (Math.random() - 0.5) * 40, b.pos.y, 50, '#3c3634', 13, 2, { a: 0.55, vz: 30 }); if (b.hp < b.maxHp * 0.3) for (const [q, w] of [[-20, -46], [16, -56]]) flame(x, p.x + q, p.y + w, 1.2, t);
}
function drawTower(x, b, t) {
    if (b.isDead || b.type === 'school') return; const p = toIso(b.pos.x, b.pos.y), mine = b.isPlayer; x.save(); x.translate(p.x, p.y); stamp(x, towerSprite(mine, false), 0, 0);
    // the archer
    const vX = Math.cos(b.angle), vY = Math.sin(b.angle), sa = Math.atan2((vX + vY) / 2, vX - vY), f = Math.cos(sa) >= 0 ? 1 : -1, pull = 1 - (b.shotAnim || 0); x.save(); x.translate(0, -48); x.scale(f * 1.25, 1.25); x.lineCap = 'round';
    x.strokeStyle = '#4a2f1d'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(-1.5, 0); x.lineTo(-1, -6); x.moveTo(2, 0); x.lineTo(1, -6); x.stroke(); x.fillStyle = mine ? '#2c63d6' : '#a32020'; x.beginPath(); x.moveTo(-2.4, -5); x.lineTo(2.4, -5); x.lineTo(2.9, -12); x.lineTo(-2.7, -12); x.fill(); x.fillStyle = '#9a6643'; x.beginPath(); x.arc(0.3, -14.6, 2.4, 0, TAU); x.fill(); x.fillStyle = mine ? '#dfe7f2' : '#3a1712'; x.beginPath(); x.arc(0, -15.1, 2.7, Math.PI * 0.95, TAU); x.fill();
    x.strokeStyle = '#8d5c3c'; x.lineWidth = 1.7; x.beginPath(); x.moveTo(1, -11); x.lineTo(8, -10); x.moveTo(-1, -11); x.lineTo(6 - pull * 5, -10); x.stroke(); x.strokeStyle = '#70451f'; x.lineWidth = 1.4; x.beginPath(); x.arc(4, -10, 7, -1.15, 1.15); x.stroke(); x.strokeStyle = '#f4f1e6'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(6.9, -16.4); x.lineTo(6 - pull * 5, -10); x.lineTo(6.9, -3.6); x.stroke(); x.restore();
    stamp(x, towerSprite(mine, true), 0, 0); banner(x, 0, -96, 1, 17, 9, mine ? '#2f6df0' : '#c02626', t); x.restore();
    if (b.hp < b.maxHp) bar(x, p.x, p.y - 104, 40, b.hp / b.maxHp, mine ? '#4aa3ff' : '#ff5a4d');
}
function bar(x, px, py, w, k, col) { x.fillStyle = 'rgba(8,8,16,0.78)'; x.beginPath(); x.roundRect ? x.roundRect(px - w / 2 - 1, py - 1, w + 2, 5, 2.5) : x.rect(px - w / 2 - 1, py - 1, w + 2, 5); x.fill(); const W = w * clamp(k, 0, 1); if (W < 1) return; x.fillStyle = col; x.fillRect(px - w / 2, py, W, 3); x.fillStyle = 'rgba(255,255,255,0.45)'; x.fillRect(px - w / 2, py, W, 1); }
function drawObstacle(x, o, sh) {
    const p = toIso(o.pos.x, o.pos.y), R = isIslandMode ? null : region(), feat = R && R.feature !== 'rainforest' ? R.feature : null, style = R && R.tree || 'rainforest';
    o.trees.forEach((t, i) => { const q = toIso(t.x, t.y), f = feat && i % 3 !== 2, sp = f ? featureSprite(feat, (i + Math.abs(o.pos.x | 0)) % 3) : treeSprite(style, (i * 5 + Math.abs(o.pos.y | 0)) % 6), s = t.s * (f ? 1.12 : 1.25) / S0; sh ? castSprite(x, sp, p.x + q.x, p.y + q.y, s) : stamp(x, sp, p.x + q.x, p.y + q.y, s); });
}
function drawBridgesUltra(x) {
    for (const b of BRIDGES) {
        const ry = riverY(b), L = RIVER.halfW + 16, W = BRIDGE_HALF, P = (a, c, z = 0) => { const q = toIso(b + a, ry + c); return [q.x, q.y - z]; }, r = rand(Math.abs(b) + 3);
        const quad = (a, c, d, e, col) => { x.fillStyle = col; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(c[0], c[1]); x.lineTo(d[0], d[1]); x.lineTo(e[0], e[1]); x.fill(); };
        quad(P(-W + 16, -L + 12, -10), P(W + 16, -L + 12, -10), P(W + 16, L - 8, -10), P(-W + 16, L - 8, -10), 'rgba(4,16,24,0.40)');
        for (const c of [-L * 0.45, L * 0.45]) for (const a of [-W + 3, W - 3]) { const q = P(a, c), z = P(a, c, -13); log(x, z[0], z[1], q[0], q[1], 5); }
        quad(P(W, -L), P(W, L), P(W, L, -5), P(W, -L, -5), '#3a2413'); quad(P(-W, L), P(W, L), P(W, L, -5), P(-W, L, -5), '#54361d');
        for (let c = -L; c < L; c += 6.4) { const k = r(), o = (r() - 0.5) * 3, base = mixC([120, 80, 45], [196, 150, 98], k); quad(P(-W - 1 + o, c), P(W + 1 + o, c), P(W + 1 + o, c + 5.7), P(-W - 1 + o, c + 5.7), css(base)); const m = P(-W + o, c + 0.9), n = P(W + o, c + 0.9); x.strokeStyle = 'rgba(255,232,190,0.35)'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(m[0], m[1]); x.lineTo(n[0], n[1]); x.stroke(); x.strokeStyle = 'rgba(50,25,8,0.35)'; for (let g = 0; g < 2; g++) { const a0 = -W + r() * W, m2 = P(a0, c + 2 + g * 2), n2 = P(a0 + 12 + r() * 16, c + 2 + g * 2); x.lineWidth = 0.6; x.beginPath(); x.moveTo(m2[0], m2[1]); x.lineTo(n2[0], n2[1]); x.stroke(); } }
        for (const s of [-1, 1]) { const a = s * (W + 1), Q = [-L, 0, L].map(c => P(a, c)); for (const z of [17, 9]) { x.strokeStyle = '#5a3f20'; x.lineWidth = 2.6; const path = () => { x.beginPath(); x.moveTo(Q[0][0], Q[0][1] - z); for (let i = 0; i < 2; i++) x.quadraticCurveTo((Q[i][0] + Q[i + 1][0]) / 2, (Q[i][1] + Q[i + 1][1]) / 2 - z + 6, Q[i + 1][0], Q[i + 1][1] - z); x.stroke(); }; path(); x.strokeStyle = '#e2c48c'; x.lineWidth = 1; x.setLineDash([2.5, 1.6]); path(); x.setLineDash([]); } for (const q of Q) { log(x, q[0], q[1] + 3, q[0], q[1] - 21, 5); x.fillStyle = '#d9b27a'; x.beginPath(); x.ellipse(q[0], q[1] - 21, 2.5, 1.3, 0, 0, TAU); x.fill(); } }
    }
}

/* ---------- Weather ---------- */
const weather = [];
function drawWeather(x, kind, cam, dt, t, tier) {
    const W = viewW, H = viewH, n = Math.round((kind === 'rain' ? 130 : kind === 'snow' ? 90 : 46) * (tier ? 1 : 0.45) * clamp(W * H / 900000, 0.4, 1.4));
    while (weather.length < n) weather.push({ x: Math.random() * W * 1.2, y: Math.random() * H * 1.2, d: 0.4 + Math.random() * 0.6, p: Math.random() * TAU, s: Math.random() }); weather.length = Math.min(weather.length, n);
    const w = W * 1.2, h = H * 1.2, wrap = (v, m) => ((v % m) + m) % m;
    x.save();
    for (const q of weather) {
        const px = wrap(q.x - cam.x * q.d, w) - W * 0.1, py = wrap(q.y - cam.y * q.d, h) - H * 0.1;
        if (kind === 'rain') { q.x -= 190 * q.d * dt; q.y += 900 * q.d * dt; x.strokeStyle = `rgba(215,238,245,${0.13 + 0.15 * q.d})`; x.lineWidth = 0.7 + q.d * 0.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 4.6 * q.d, py - 21 * q.d); x.stroke(); if (q.s < 0.35) { const k = (t * 0.0022 + q.p) % 1; x.strokeStyle = `rgba(235,250,255,${0.34 * (1 - k)})`; x.beginPath(); x.ellipse(wrap(q.p * 997 + q.s * 3000 - cam.x, w) - W * 0.1, wrap(q.p * 577 + q.s * 5000 - cam.y, h) - H * 0.1, 7 * k, 3 * k, 0, 0, TAU); x.stroke(); } }
        else if (kind === 'snow') { q.y += 38 * q.d * dt; q.x += (Math.sin(t * 0.001 + q.p) * 16 + 16) * dt; x.fillStyle = `rgba(255,255,255,${0.35 + 0.45 * q.d})`; x.beginPath(); x.arc(px, py, 0.8 + q.d * 1.7, 0, TAU); x.fill(); }
        else if (kind === 'leaves') { q.x += 42 * q.d * dt; q.y += (14 + Math.sin(t * 0.002 + q.p) * 18) * dt; x.save(); x.translate(px, py); x.rotate(t * 0.0016 + q.p); x.scale(1, Math.cos(t * 0.003 + q.p)); x.fillStyle = ['rgba(196,160,70,0.8)', 'rgba(150,165,90,0.8)', 'rgba(190,110,60,0.8)'][q.p % 3 | 0]; x.beginPath(); x.ellipse(0, 0, 4.4 * q.d + 1, 1.5, 0, 0, TAU); x.fill(); x.restore(); }
        else if (kind === 'dusk') { if (q.s < 0.6) { q.x += Math.sin(t * 0.0007 + q.p) * 12 * dt; q.y += Math.cos(t * 0.0009 + q.p * 2) * 12 * dt; glow(x, px, py, 9, '#ffe08a', 0.45 * Math.max(0, Math.sin(t * 0.0021 + q.p * 5))); } }
        else { const c = { dust: '255,205,160', seeds: '255,240,195', pollen: '255,236,150', spray: '245,252,255' }[kind]; q.x += (kind === 'dust' ? 58 : 14) * q.d * dt; q.y += Math.sin(t * 0.0012 + q.p) * 9 * dt; const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 0.0012 + q.p)); x.fillStyle = `rgba(${c},${0.5 * tw * q.d})`; x.beginPath(); x.arc(px, py, 0.7 + q.d * 1.2, 0, TAU); x.fill(); }
    }
    // banks of mist, low sun, shafts of light
    if (tier > 0) {
        const fog = { snow: ['#dfe9f2', 0.30], rain: ['#d5ece6', 0.19], dust: ['#ffc592', 0.10], spray: ['#f4fbff', 0.10], dusk: ['#8a78b8', 0.16] }[kind];
        if (fog) for (let i = 0; i < 5; i++) { const R = 260 + i * 46, px = wrap(i * 410 + t * (0.007 + i * 0.002) - cam.x * 0.9, W + R * 2) - R, py = wrap(i * 263 - cam.y * 0.9, H + R) - R / 2; x.globalAlpha = fog[1]; x.drawImage(puffSprite(fog[0], i % 3), px - R, py - R * 0.42, R * 2, R * 0.84); }
        x.globalAlpha = 1;
        if (kind === 'rain' || kind === 'leaves' || kind === 'pollen' || kind === 'seeds') { x.globalCompositeOperation = 'lighter'; const S = cached('shaft', () => { const c = mk(64, 256), y = c.getContext('2d'), g = y.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,240,200,0.85)'); g.addColorStop(1, 'rgba(255,240,200,0)'); y.fillStyle = g; y.fillRect(0, 0, 64, 256); y.globalCompositeOperation = 'destination-in'; const m = y.createLinearGradient(0, 0, 64, 0); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.5, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); y.fillStyle = m; y.fillRect(0, 0, 64, 256); return c; }); for (let i = 0; i < 4; i++) { x.save(); x.globalAlpha = 0.085 + 0.055 * Math.sin(t * 0.0004 + i * 2); x.translate(W * (0.02 + i * 0.27) + Math.sin(t * 0.0001 + i) * 40, -40); x.rotate(-0.42); x.drawImage(S, 0, 0, 90 + i * 34, H * 1.15); x.restore(); } }
    }
    x.restore();
}

/* ============================================================================
   6. THE FRAME
   ============================================================================ */
const Ultra = window.Ultra = {
    ready: false, q: 1, tier: 2, lockTier: false, _at: NaN, _ms: 0, _n: 0,
    pixelScale() { const d = window.devicePixelRatio || 1, cap = [1, 1.35, 2][this.tier]; this.q = clamp(d, 1, cap); const area = viewW * viewH * this.q * this.q; if (area > 5.2e6) this.q = Math.max(1, Math.sqrt(5.2e6 / (viewW * viewH))); Ground.resize(this.q); return this.q; },
    modeChanged() { const on = gfxMode === 'ultra' && this.ready; Ground.cv.style.display = on && Ground.ok ? 'block' : 'none'; veil.style.display = on ? 'block' : 'none'; if (on) { this.tier = 2; this._n = this._ms = 0; this._at = NaN; Scene.key = ''; } Menu.sync(); },
    // Step quality down if this device cannot keep up; never fight it back up mid-battle
    pace() {
        const now = performance.now(), gap = now - this._at; this._at = now;
        if (this.lockTier || document.hidden || !(gap < 1000)) return;      // a pause or a switch of tabs is not a slow frame
        this._ms += gap; if (++this._n < 60 && this._ms < 5000) return;
        const avg = this._ms / this._n; this._ms = this._n = 0;
        if (avg > 33 && this.tier > 0) { this.tier--; resizeCanvas(); }
    },
    render(t, dt) {
        if (gameState !== 'playing' && gameState !== 'paused' && gameState !== 'quiz' && gameState !== 'transitioning' && gameState !== 'gameover' && gameState !== 'victory') return;
        this.pace(dt); Scene.refresh();
        const x = ctx, W = viewW, H = viewH, tier = this.tier, q = this.q, cam = toIso(camera.x, camera.y), city = isCity(), rk = regionKey(), md = MOODS[rk], paused = gameState === 'paused', d = paused ? 0 : dt;
        const seen = (px, py, m = 90) => Math.abs(px - cam.x) < W / 2 + m && py > cam.y - H / 2 - m && py < cam.y + H / 2 + m * 1.7;
        x.setTransform(q, 0, 0, q, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.shadowBlur = 0;
        x.clearRect(0, 0, W, H);
        if (Ground.ok) Ground.draw(cam, t);
        x.save(); x.translate(-cam.x + W / 2, -cam.y + H / 2);
        if (!Ground.ok) this.plainGround(x, t);
        if (riverActive()) drawBridgesUltra(x);

        /* --- lying on the ground --- */
        for (const g of decals) { const p = toIso(g.x, g.y); x.globalAlpha = Math.min(0.75, (26 - g.t) / 8); x.drawImage(puffSprite('#17100c', 1), p.x - g.r * 1.5, p.y - g.r * 0.75, g.r * 3, g.r * 1.5); } x.globalAlpha = 1;
        if (city) this.lots(x, seen);
        drawZones(x);
        const vis = [], direct = [];
        for (const e of entities) { if (e.isDead) continue; const i = toIso(e.pos.x, e.pos.y); if (!seen(i.x, i.y, e.isaac || e.lapis ? 420 : 110)) continue; e._i = i; (e.isaac || e.lapis || e.leap ? direct : vis).push(e); }
        Sheet.build(vis, tier);
        const trees = Scene.trees.filter(o => seen(o.p.x, o.p.y, 130)), palmsV = !isIslandMode && !(region() && region().tree === 'pine') ? palms.map((p, i) => ({ p: toIso(p.x, p.y), o: p, i })).filter(o => seen(o.p.x, o.p.y, 110)) : [];
        const G = Scene.ground.filter(g => seen(g.x, g.y, 80)), obs = obstacles.filter(o => { const p = toIso(o.pos.x, o.pos.y); return seen(p.x, p.y, 160); });

        /* --- one soft layer of cast shadows --- */
        const SL = this.sl || (this.sl = mk(4, 4)), sw = Math.ceil(W / 2), sh = Math.ceil(H / 2); if (SL.width !== sw || SL.height !== sh) { SL.width = sw; SL.height = sh; }
        const s = this.slx || (this.slx = SL.getContext('2d')); s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, sw, sh); s.setTransform(0.5, 0, 0, 0.5, (W / 2 - cam.x) / 2, (H / 2 - cam.y) / 2); s.fillStyle = '#000';
        const blob = (px, py, r) => { s.globalAlpha = 0.6; s.beginPath(); s.ellipse(px, py, r, r * 0.42, 0, 0, TAU); s.fill(); s.globalAlpha = 1; };
        for (const g of G) if (g.sh) castSprite(s, g.sp, g.x, g.y, g.s, g.f);
        for (const o of trees) castSprite(s, o.sp, o.p.x, o.p.y, o.s, o.f);
        for (const o of palmsV) castSprite(s, palmSprite(o.i % 4), o.p.x, o.p.y, o.o.s, o.o.lean < 0 ? -1 : 1);
        for (const o of obs) { drawObstacle(s, o, true); const p = toIso(o.pos.x, o.pos.y); blob(p.x, p.y, o.radius * 1.2); }
        for (const b of [playerBase, enemyBase]) if (b && !b.isDead) { const p = toIso(b.pos.x, b.pos.y); castSprite(s, hutSprite(b.isPlayer), p.x, p.y + 8); blob(p.x, p.y + 8, 62); }
        for (const b of buildings) if (!b.isDead && b.type !== 'school') { const p = toIso(b.pos.x, b.pos.y); castSprite(s, towerSprite(b.isPlayer, false), p.x, p.y); castSprite(s, towerSprite(b.isPlayer, true), p.x, p.y); blob(p.x, p.y, 25); }
        if (city) { for (const st of CITY_STORES) { const c = toIso(st.cx, st.cy); if (seen(c.x, c.y, 180)) castSprite(s, storeSprite(st), c.x, c.y + 14); } for (const l of Scene.lamps) if (seen(l.p.x, l.p.y)) castSprite(s, lampSprite(), l.p.x, l.p.y); }
        for (const e of vis) { Sheet.shadow(s, e, e._i); if (!e.vehicle || !e.flying) blob(e._i.x, e._i.y, Math.min(e.radius, 26) * (habitatOf(e) === 'air' ? 0 : 0.95)); }
        for (const e of direct) blob(e._i.x, e._i.y, e.leap ? 16 : giantHeight(e) * 0.22);
        for (const v of boats) if (v instanceof Transport) { const p = toIso(v.pos.x, v.pos.y); blob(p.x + 8, p.y, 40); }
        x.save(); x.setTransform(q, 0, 0, q, 0, 0); x.globalAlpha = city ? 0.46 : 0.42; x.drawImage(SL, 0, 0, sw, sh, 0, 0, sw * 2, sh * 2); x.restore();
        for (const g of G) stamp(x, g.sp, g.x, g.y, g.s, g.sh ? 0 : Math.sin(t * 0.0017 + g.x * 0.02) * 0.09, g.f);

        /* --- markers under units --- */
        for (const e of vis) {
            const i = e._i, blue = isBlueSide(e);
            if (e.type === 'player') { if (isEmpowered) { glow(x, i.x, i.y - 20, 74, '#ffcf3d', 0.75); ring(x, i.x, i.y, 34, '#ffd75e', 1, t * 0.002); } else ring(x, i.x, i.y, 21, '#7fd4ff', 0.75); }
            else if (e.isBoss) ring(x, i.x, i.y, e.radius * 2.3, blue ? '#4aa3ff' : '#ff3d3d', 0.8 + 0.2 * Math.sin(t * 0.006), t * 0.0015);
            else if (e.type !== 'wild' && (e.species || e.vehicle || (e.origType && e.origType !== e.type))) { if (e.species ? true : blue) ring(x, i.x, i.y, e.radius * (e.species ? 1.75 : 1.6), blue ? '#4aa3ff' : '#ff4d4d', 0.75); }
            if (d && e.isMoving && !e.flying && habitatOf(e) !== 'air' && Math.random() < 0.05) { const wet = wading(e) || (hasSea() && seaDepth(e.pos.x, e.pos.y) > 0); if (wet) _fx.push({ k: 'ripple', x: e.pos.x, y: e.pos.y, z: 0, r: e.radius * 1.8, life: 1, t: 0 }); else if (rk !== 'qld' && !city) puff(e.pos.x, e.pos.y, 1, region().field || '#c0a070', 5, 0.75, { a: 0.42, vz: 9 }); }
        }
        this.shock(x, d); drawSelection(x, t);

        /* --- everything that stands up, back to front --- */
        const Q = [], push = (k, f) => Q.push({ k, f });
        eachGrass((k, f) => push(k, () => f(x)));
        for (const b of [playerBase, enemyBase]) if (b && !b.isDead) push(toIso(b.pos.x, b.pos.y).y, () => drawBase(x, b, t));
        for (const b of buildings) push(toIso(b.pos.x, b.pos.y).y, () => drawTower(x, b, t));
        if (city) {
            for (const st of CITY_STORES) { const c = toIso(st.cx, st.cy); if (seen(c.x, c.y, 190)) push(toIso(st.x1, st.y1).y, () => this.store(x, st, c, t)); }
            for (const pk of pickups) push(toIso(pk.pos.x, pk.pos.y).y, () => { const p = toIso(pk.pos.x, pk.pos.y); glow(x, p.x, p.y - 8, 34, '#ffe08a', 0.5); drawPickup(x, pk); });
            if (timeMachine) push(toIso(timeMachine.x, timeMachine.y).y, () => { const p = toIso(timeMachine.x, timeMachine.y); glow(x, p.x, p.y - 26, 110, '#62d5ff', 0.7 + 0.2 * Math.sin(t * 0.005)); drawTimeMachine(x, timeMachine); });
            for (const l of Scene.lamps) if (seen(l.p.x, l.p.y, 110)) push(l.d, () => stamp(x, lampSprite(), l.p.x, l.p.y));
        }
        for (const o of trees) push(o.d, () => stamp(x, o.sp, o.p.x, o.p.y, o.s, Math.sin(t * 0.0011 + o.ph) * 0.018, o.f));
        for (const o of palmsV) push(o.p.y, () => stamp(x, palmSprite(o.i % 4), o.p.x, o.p.y, o.o.s, Math.sin(t * 0.0013 + o.o.ph) * 0.045, o.o.lean < 0 ? -1 : 1));
        for (const o of obs) push(toIso(o.pos.x, o.pos.y).y, () => drawObstacle(x, o, false));
        for (const b of boats) { const p = toIso(b.pos.x, b.pos.y); if (d && Math.random() < 0.12 && b instanceof Boat) _fx.push({ k: 'ripple', x: b.pos.x, y: b.pos.y, z: 0, r: 26, life: 1.4, t: 0 }); push(cityDepth(b.pos.x, b.pos.y, p.y), () => { bodyOnly = true; try { b.draw(x); } finally { bodyOnly = false; } }); }
        for (const e of vis) push(cityDepth(e.pos.x, e.pos.y, e._i.y), () => { Sheet.draw(x, e, e._i); if (e._swing) swingTrail(x, e, e._i); });
        for (const e of direct) push(cityDepth(e.pos.x, e.pos.y, e._i.y), () => { bodyOnly = true; try { x.save(); x.translate(e._i.x, e._i.y); x.scale(UNIT_DRAW_SCALE, UNIT_DRAW_SCALE); x.translate(-e._i.x, -e._i.y); if (e.leap) glow(x, e._i.x, e._i.y - e.leapAlt - 20, 60, '#7dffa8', 0.6); drawUnitBody(x, e); } finally { bodyOnly = false; x.restore(); } });
        for (const p of projectiles) { const i = toIso(p.pos.x, p.pos.y); if (p.active && seen(i.x, i.y)) push(i.y, () => this.shot(x, p, i)); }
        for (const p of particles) { const i = toIso(p.pos.x, p.pos.y); if (seen(i.x, i.y)) push(i.y, () => this.particle(x, p, i)); }
        stepFx(d); for (const f of _fx) { const i = toIso(f.x, f.y); if (seen(i.x, i.y, 60)) push(i.y + (f.k === 'ripple' ? -30 : 4), () => drawFx(x, f)); }
        if (droppedWorm) { const p = toIso(droppedWorm.x, droppedWorm.y); push(p.y, () => this.worm(x, p, t)); }
        Q.sort((a, b) => a.k - b.k); for (const o of Q) o.f();
        if (sleepingIsaac && city) drawSleepingIsaac(x, sleepingIsaac);

        /* --- grade the sprites to match the light of the region --- */
        x.save(); x.setTransform(q, 0, 0, q, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = md.tint; x.fillRect(0, 0, W, H); x.restore();
        if (city) this.nightLights(x, seen, t);

        /* --- glowing things and orders, unaffected by the grade --- */
        for (const l of attackLines) { const a = toIso(l.start.x, l.start.y), b = toIso(l.end.x, l.end.y); x.save(); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round'; for (const [w, a2] of [[8, 0.22], [2.2, 0.95]]) { x.globalAlpha = l.life * a2; x.strokeStyle = l.color; x.lineWidth = w; x.beginPath(); x.moveTo(a.x, a.y - 15); x.lineTo(b.x, b.y - 15); x.stroke(); } x.restore(); }
        for (const f of slashEffects) this.slash(x, f);
        for (const e of vis) { const i = e._i; if (e.stunned > 0 || e.armourFlash > 0) { x.save(); x.translate(i.x, i.y); x.scale(1.2, 1.2); x.translate(-i.x, -i.y); if (e.stunned > 0) drawDaze(x, e, performance.now()); if (e.armourFlash > 0) drawArmourFlash(x, e); x.restore(); } this.label(x, e, i, t); }
        drawAscensions(x, d); drawHeal(x, d);
        if (isaac && !isaac.isDead) drawIsaacBar(x, isaac);
        for (const g of entities) if (g.lapis && !g.isDead && inView(g.pos, -80)) drawIsaacBar(x, g, 'LAPIS · the old master', '#2563eb');
        if ((buildMode === 'cannon' || (pendingBuild && pendingBuild.kind === 'cannon')) && player && !player.isDead) { const p = toIso(player.pos.x, player.pos.y); ring(x, p.x, p.y, GRID_UNIT * 2 * Math.SQRT2 / 1.0, '#86efac', 0.55); }
        drawStrikeMarks(x, t); drawBaseFocus(x, t); drawPendingBuild(x); drawBuildGhost(x); drawGroundTags(x); drawLeapReticle(x); drawAimBrackets(x, t);
        x.restore();
        drawWeather(x, md.weather, cam, d, t, tier);
        if (gameState === 'transitioning') { x.fillStyle = `rgba(255,255,255,${clamp(cameraShake / 100, 0, 1)})`; x.fillRect(0, 0, W, H); }
    },
    plainGround(x, t) {      // no WebGL here: the classic ground, under the Ultra sprites
        if (isCity()) return drawCityGround(x);
        if (isIslandMode) { x.fillStyle = '#0f6a94'; x.fillRect(-3000, -3000, 6000, 6000); x.fillStyle = '#ecd9a0'; x.beginPath(); for (let a = 0; a < TAU; a += 0.1) { const p = toIso(Math.cos(a) * 400, Math.sin(a) * 400); x.lineTo(p.x, p.y); } x.fill(); return; }
        x.fillStyle = region().floor; x.fillRect(-6000, -6000, 12000, 12000);
        isoQuad(x, [[FIELD.minX, FIELD.minY], [FIELD.maxX, FIELD.minY], [FIELD.maxX, FIELD.maxY], [FIELD.minX, FIELD.maxY]], region().field);
        drawSea(x, t, 'sand'); if (riverActive()) drawRiver(x, t); drawSea(x, t, 'water');
    },
    lots(x, seen) {
        for (const st of CITY_STORES) {
            const L = st.lot, c = toIso(st.cx, st.cy); if (!seen(c.x, c.y, 420)) continue;
            const path = st._bays || (st._bays = (() => { const p = new Path2D(); for (let y = L.y0 + 14; y + 28 < L.y1; y += 40) for (let u = L.x0 + 8; u + 13 < L.x1 + 1; u += 17) { if (u + 13 > st.x0 - 14 && u < st.x1 + 14 && y + 28 > st.y0 - 14 && y < st.y1 + 26) continue; const a = toIso(u, y), b = toIso(u, y + 28); p.moveTo(a.x, a.y); p.lineTo(b.x, b.y); } return p; })());
            x.strokeStyle = 'rgba(240,240,232,0.5)'; x.lineWidth = 1.2; x.stroke(path);
            isoQuad(x, [[st.x0 - 7, st.y1], [st.x1 + 7, st.y1], [st.x1 + 7, st.y1 + 8], [st.x0 - 7, st.y1 + 8]], '#b9b2ab');
            for (const k of st.cars) { const p = toIso(k.x + 5, k.y + 11); if (!seen(p.x, p.y, 30)) continue; x.fillStyle = 'rgba(4,4,16,0.42)'; x.beginPath(); x.ellipse(p.x + 5, p.y + 1, 17, 7, -0.44, 0, TAU); x.fill(); stamp(x, carSprite(k.c), p.x, p.y); }
        }
        x.font = '700 11px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
        for (const [a, b, n] of [[-180, -45, 'Doncaster Rd'], [-45, 360, 'Williamsons Rd']]) { const p = toIso(a, b); log(x, p.x, p.y, p.x, p.y - 34, 2.4, '#3a4048', '#aab4c0'); x.fillStyle = '#0f5a34'; x.beginPath(); x.roundRect ? x.roundRect(p.x - 50, p.y - 47, 100, 18, 4) : x.rect(p.x - 50, p.y - 47, 100, 18); x.fill(); x.strokeStyle = '#f1f5f0'; x.lineWidth = 1; x.stroke(); x.fillStyle = '#fff'; x.fillText(n, p.x, p.y - 34); }
    },
    store(x, st, c, t) {
        const school = st.style === 'school' && (finaleStage > 0 || (schoolBld && !schoolBld.isDead));
        if (school) drawStore(x, st); else stamp(x, storeSprite(st), c.x, c.y);
        if (st.sizzle) drawSizzleStand(x);
    },
    nightLights(x, seen, t) {
        for (const l of Scene.lamps) if (seen(l.p.x, l.p.y, 130)) { x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.34; x.drawImage(glowSprite('#ffb95e'), l.p.x + 13 - 84, l.p.y + 3 - 42, 168, 84); x.restore(); glow(x, l.p.x + 13, l.p.y - 87, 20, '#ffd995', 0.85); }
        for (const st of CITY_STORES) { const p = toIso((st.x0 + st.x1) / 2, st.y1); if (seen(p.x, p.y, 120)) { x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.30; x.drawImage(glowSprite('#ffd08a'), p.x - 80, p.y - 32, 150, 78); x.restore(); const o = toIso(st.cx, st.cy); glow(x, o.x, o.y - 58, 62, { coles: '#ff4d4d', bunnings: '#3ddc84', chemist: '#ffd23d', woolworths: '#49d66a', school: '#7fb8ff' }[st.style] || { ALDI: '#5f8dff', 'BIG W': '#5f8dff', Kmart: '#ff5d6c', Target: '#ff5d5d' }[st.name] || '#ffd08a', 0.30 + 0.03 * Math.sin(t * 0.003 + st.cx)); } }
    },
    shock(x, dt) {
        for (const w of shockwaves) { w.t += dt / 0.6; const k = Math.min(1, w.t), R = (w.r || SHOCK_RADIUS) * Math.SQRT2 * (1 - Math.pow(1 - k, 2)), p = toIso(w.x, w.y), col = w.foe ? '#ff6a4d' : '#7dffa8';
            if (!w._u) { w._u = 1; decals.push({ x: w.x, y: w.y, r: (w.r || SHOCK_RADIUS) * 0.35, t: 6 }); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; puff(w.x + Math.cos(a) * 24, w.y + Math.sin(a) * 24, 3, '#b8a688', 15, 0.8, { vx: Math.cos(a) * 130, vz: 18, a: 0.6 }); } _fx.push({ k: 'flash', x: w.x, y: w.y, z: 10, r: 170, col, life: 0.35, t: 0 }); }
            x.save(); x.globalCompositeOperation = 'lighter'; for (const [m, lw, a] of [[1, 16, 0.25], [1, 5, 0.9], [0.72, 3, 0.6], [0.45, 2, 0.4]]) { x.globalAlpha = (1 - k) * a; x.strokeStyle = m < 1 ? '#fff4b0' : col; x.lineWidth = lw * (1 - k) + 0.5; x.beginPath(); x.ellipse(p.x, p.y, R * m, R * m / 2, 0, 0, TAU); x.stroke(); }
            x.globalAlpha = 1 - k; x.strokeStyle = col; x.lineWidth = 2.4; const r = rand(Math.abs(w.x * 3 + w.y) + 1); for (let i = 0; i < 9; i++) { let a = i * TAU / 9 + r() * 0.4, D = 0; x.beginPath(); x.moveTo(p.x, p.y); for (let j = 0; j < 5; j++) { D += R * 0.13; a += (r() - 0.5) * 0.5; x.lineTo(p.x + Math.cos(a) * D, p.y + Math.sin(a) * D / 2); } x.stroke(); } x.restore(); }
        shockwaves = shockwaves.filter(w => w.t < 1);
    },
    shot(x, p, i) {
        const a = toIso(p.aim.x, p.aim.y), ang = Math.atan2(a.y - i.y, a.x - i.x), hot = { bullet: '#ffd34d', shell: '#ff9a3c', missile: '#ff8a3c' }[p.kind];
        const lift = p.kind === 'missile' ? 40 : 14;
        if (p.kind !== 'rock' && !p.lapisBlock) { const L = p.kind === 'bullet' ? 44 : p.kind === 'arrow' ? 40 : 30; x.save(); x.translate(i.x, i.y - lift); x.rotate(ang); const g = x.createLinearGradient(-L, 0, 0, 0), c = rgb(hot || (p.ownerBlue ? '#9fd4ff' : '#ffb09a')); g.addColorStop(0, css(c, 0)); g.addColorStop(1, css(c, 0.75)); x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.beginPath(); x.moveTo(-L, 0); x.lineTo(0, -1.7); x.lineTo(0, 1.7); x.fill(); x.restore(); if (hot) { glow(x, i.x, i.y - lift, p.kind === 'bullet' ? 15 : 28, hot, 0.85); if (p.kind !== 'bullet' && Math.random() < 0.6) puff(p.pos.x, p.pos.y, lift, '#9a9490', 6, 0.7, { a: 0.5, vz: 6 }); } }
        p.draw(x);
    },
    particle(x, p, i) {
        const c = p.color, dull = /^#(9ca3af|6b7280|57534e|a8a29e|94a3b8)$/i.test(c), y = i.y - p.z, l = clamp(p.life, 0, 1);
        if (dull) { const r = p.size * 2.6 * (1.7 - l); x.globalAlpha = l * 0.75; x.drawImage(puffSprite(c, p.size * 10 % 3 | 0), i.x - r, y - r, r * 2, r * 2); x.globalAlpha = 1; return; }
        const v = toIso(p.velocity.x, p.velocity.y), k = 0.055; x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = l; x.strokeStyle = c; x.lineCap = 'round'; x.lineWidth = p.size * 0.5; x.beginPath(); x.moveTo(i.x, y); x.lineTo(i.x - v.x * k, y - (v.y - p.vz) * k); x.stroke(); x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.arc(i.x, y, p.size * 0.28, 0, TAU); x.fill(); x.restore(); glow(x, i.x, y, p.size * 2.8, c.length === 7 ? c : '#ffffff', l * 0.55);
    },
    slash(x, f) {
        const p = toIso(f.pos.x, f.pos.y), l = clamp(f.life, 0, 1); x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = l; x.lineCap = 'round';
        if (f.claw) { for (let k = -1; k <= 1; k++) { x.fillStyle = f.color; x.beginPath(); x.moveTo(p.x - 8 + k * 5, p.y - 27); x.quadraticCurveTo(p.x + 3 + k * 5, p.y - 19, p.x + 4 + k * 5, p.y - 6); x.quadraticCurveTo(p.x - 1 + k * 5, p.y - 18, p.x - 8 + k * 5, p.y - 27); x.fill(); } x.restore(); return; }
        const vX = Math.cos(f.angle), vY = Math.sin(f.angle), a = Math.atan2((vX + vY) / 2, vX - vY) + (1 - l) * 0.9, r = f.size * (1 + (1 - l) * 0.25); x.translate(p.x, p.y - 15); x.rotate(a);
        const g = x.createRadialGradient(0, 0, r * 0.62, 0, 0, r * 1.12); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, f.color); g.addColorStop(0.92, '#ffffff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r * 1.1, -1.35, 0.55); x.quadraticCurveTo(r * 0.72, -r * 0.38, Math.cos(-1.35) * r * 1.1, Math.sin(-1.35) * r * 1.1); x.fill(); x.restore();
    },
    label(x, e, i, t) {
        const h = (e.species ? (ANIMAL_HEIGHT[e.species] || 20) : e.radius * 4.6) * UNIT_DRAW_SCALE;
        if (e.type === 'player') { const y = i.y - h - 21 + Math.sin(t * 0.004) * 2.5; x.save(); x.translate(i.x, y); glow(x, 0, 0, 20, '#ffd75e', 0.5); const g = x.createLinearGradient(0, -8, 0, 7); g.addColorStop(0, '#fff3bf'); g.addColorStop(1, '#e39a1c'); x.fillStyle = g; x.strokeStyle = '#6b3f08'; x.lineWidth = 1; x.beginPath(); x.moveTo(-9, 5); x.lineTo(-10, -5); x.lineTo(-5, 0); x.lineTo(0, -8); x.lineTo(5, 0); x.lineTo(10, -5); x.lineTo(9, 5); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#4aa3ff'; x.beginPath(); x.arc(0, 1.5, 1.8, 0, TAU); x.fill(); x.restore(); return; }
        if (e.type === 'wild') { const A = ANIMALS[e.species]; if (!A) return; x.font = '700 10.5px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineWidth = 3; x.lineJoin = 'round'; x.strokeStyle = 'rgba(10,8,16,0.62)'; x.strokeText(A.name, i.x, i.y - h - 8); x.fillStyle = A.aggro ? '#ffd0c4' : '#fff6de'; x.fillText(A.name, i.x, i.y - h - 8); }
        if (e.hp < e.maxHp * 0.985 && e.hp > 0) { const big = e.isBoss || e.vehicle; bar(x, i.x, i.y - h - (big ? 16 : 5), big ? 46 : 20, e.hp / e.maxHp, isBlueSide(e) ? '#5cc0ff' : e.type === 'wild' ? '#ffd15c' : '#ff5a4d'); }
    },
    worm(x, p, t) {
        nugaWorm(x, p.x, p.y - 14 + Math.sin(t * 0.003) * 3, 1.3, t); if (!bossWaveCleared) { const k = 0.5 + 0.5 * Math.sin(t * 0.006), g = x.createRadialGradient(p.x, p.y - 10, 8, p.x, p.y - 10, 34); g.addColorStop(0, 'rgba(255,60,60,0)'); g.addColorStop(1, `rgba(255,70,60,${0.28 + 0.18 * k})`); x.fillStyle = g; x.beginPath(); x.ellipse(p.x, p.y - 2, 34, 36, 0, Math.PI, 0); x.ellipse(p.x, p.y - 2, 34, 16, 0, 0, Math.PI); x.fill(); ring(x, p.x, p.y, 34, '#ff5a4d', 0.9, t * 0.001); x.fillStyle = '#ffd0c4'; x.fillRect(p.x - 6, p.y - 52, 12, 9); x.strokeStyle = '#ffd0c4'; x.lineWidth = 2; x.beginPath(); x.arc(p.x, p.y - 52, 4.5, Math.PI, 0); x.stroke(); }
        else { const g = x.createLinearGradient(0, p.y - 260, 0, p.y); g.addColorStop(0, 'rgba(120,255,160,0)'); g.addColorStop(1, 'rgba(120,255,160,0.42)'); x.save(); x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.fillRect(p.x - 13, p.y - 260, 26, 260); x.restore(); }
    }
};
/* extra spectacle hung on the game's own events; the originals still do all the work */
const _explode = explode; explode = function (pos, radius, dmg, owner) { if (ultraOn() && window.Ultra === Ultra) burst(pos, clamp(radius / 70, 0.6, 1.6)); return _explode(pos, radius, dmg, owner); };
const _spawn = spawnParticles; spawnParticles = function (pos, color, count) { if (ultraOn() && window.Ultra === Ultra) { if (count >= 40) burst(pos, 1.7); else if (_fx.length < 300) _fx.push({ k: 'hit', x: pos.x, y: pos.y, z: 18, r: 9 + Math.min(count, 16), col: '#fff1c4', life: 0.16, t: 0, rot: Math.random() * TAU }); count = Math.min(count, 26); } return _spawn(pos, color, count); };
const patch = (C, f) => { const o = C.prototype.draw; C.prototype.draw = function (x) { ultraOn() && x === ctx ? f(x, this, performance.now()) : o.call(this, x); }; };
patch(Building, drawTower); patch(BaseStructure, drawBase);

const veil = document.createElement('div'); veil.id = 'ultra-veil';
veil.style.cssText = 'position:absolute;inset:0;z-index:2;pointer-events:none;display:none;background:radial-gradient(ellipse 75% 80% at 50% 46%, rgba(0,0,0,0) 52%, rgba(8,6,22,0.50) 100%)';
canvas.parentNode.insertBefore(veil, canvas.nextSibling);
/* ---------- The Ultra start screen: dusk over the outback, with the King and his warriors looking on ---------- */
const Menu = (() => {
    const sheet = document.createElement('style'); sheet.textContent = `
    body.ultra #main-menu { background: #120a14 !important; isolation: isolate; }
    #ultra-menu { position: fixed; inset: 0; width: 100%; height: 100%; z-index: -1; display: none; pointer-events: none; }
    body.ultra #ultra-menu { display: block; }
    body.ultra #main-menu h1 { background: linear-gradient(180deg, #fffdf2 8%, #ffd873 42%, #f08a2c 72%, #b8431c); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 2px 0 #4a160c) drop-shadow(0 6px 18px rgba(30,6,10,0.85)); }
    body.ultra #main-menu h2 { color: #ffe9c9; text-shadow: 0 2px 10px rgba(20,4,12,0.95), 0 0 2px #2a0a10; }
    body.ultra #main-menu #game-version { background: rgba(24,10,16,0.72); color: #ffdf9a; }
    body.ultra #main-menu .glass-panel { background: rgba(26,12,20,0.66); border-color: rgba(255,214,150,0.30); border-left-color: #ffb547; color: #fff3e2; }
    body.ultra #main-menu .gfx-pick, body.ultra #main-menu .menu-rows button:not(.sel):not(.active):not(.selected), body.ultra #main-menu #fullscreen-btn { background-color: rgba(26,10,20,0.74); }
    body.ultra #start-btn { background: linear-gradient(180deg, #57b1ff, #2563eb 55%, #173fae); border-color: #bfe2ff; box-shadow: 0 0 34px rgba(64,146,255,0.75), inset 0 1px 0 rgba(255,255,255,0.6), 0 8px 20px rgba(10,4,20,0.6); text-shadow: 0 2px 4px rgba(8,20,70,0.7); }
    body.ultra #hud .glass-panel, body.ultra .ui-layer:not(#main-menu) > .glass-panel { box-shadow: 0 10px 26px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,232,190,0.16); }`;
    document.head.appendChild(sheet);
    const host = document.getElementById('main-menu'), cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.id = 'ultra-menu'; host.prepend(cv);
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, last = 0, key = '', far, near, W, H, q, mx = 0, px = 0, cast = null;
    addEventListener('pointermove', e => { mx = (e.clientX / innerWidth - 0.5) * 2; }, { passive: true });
    const layer = f => { const c = mk((W + 80) * q, H * q), g = c.getContext('2d'); g.scale(q, q); f(g, W + 80); return c; };
    const ridge = (g, w, base, amp, seed, col, step) => { const r = rand(seed), a = [r() * 9, r() * 9, r() * 9]; g.beginPath(); g.moveTo(0, H); for (let i = 0; i <= w; i += step) g.lineTo(i, base - amp * (0.5 + 0.5 * Math.sin(i * 0.004 + a[0]) * 0.6 + 0.3 * Math.sin(i * 0.011 + a[1]) + 0.14 * Math.sin(i * 0.031 + a[2]))); g.lineTo(w, H); g.closePath(); g.fillStyle = col; g.fill(); };
    function build() {
        const hz = H * 0.66;
        far = layer((g, w) => {
            const s = g.createLinearGradient(0, 0, 0, hz); for (const [k, c] of [[0, '#1d1440'], [0.30, '#54265f'], [0.56, '#a83d58'], [0.78, '#ee7a42'], [1, '#ffb26a']]) s.addColorStop(k, c); g.fillStyle = s; g.fillRect(0, 0, w, H);
            const r = rand(77); for (let i = 0; i < 110; i++) { g.fillStyle = `rgba(255,240,220,${0.15 + r() * 0.6})`; const d = r() < 0.12 ? 1.5 : 0.8; g.fillRect(r() * w, r() * r() * hz * 0.6, d, d); }
            const sx = w * 0.70, sy = hz - H * 0.035, R = Math.min(W, H) * 0.075;
            g.globalCompositeOperation = 'lighter'; const a = g.createRadialGradient(sx, sy, 0, sx, sy, Math.max(W, H) * 0.5); a.addColorStop(0, 'rgba(255,170,90,0.80)'); a.addColorStop(0.18, 'rgba(255,110,50,0.36)'); a.addColorStop(1, 'rgba(255,90,60,0)'); g.fillStyle = a; g.fillRect(0, 0, w, H); g.globalCompositeOperation = 'source-over';
            const d = g.createLinearGradient(0, sy - R, 0, sy + R); d.addColorStop(0, '#fffbe2'); d.addColorStop(1, '#ffbd58'); g.fillStyle = d; g.beginPath(); g.arc(sx, sy, R, 0, TAU); g.fill();
            for (let i = 0; i < 16; i++) {                   // long streaks of cloud, lit from underneath
                const cx = r() * w, cy = hz * (0.24 + r() * 0.62), l = w * (0.10 + r() * 0.20), t = 3 + r() * 8;
                for (const [oy, c] of [[0, 'rgba(74,28,74,0.42)'], [t * 0.55, 'rgba(255,170,110,0.50)']]) { g.fillStyle = c; g.beginPath(); g.moveTo(cx - l, cy + oy); g.quadraticCurveTo(cx - l * 0.3, cy - t + oy, cx + l * 0.15, cy - t * 0.5 + oy); g.quadraticCurveTo(cx + l * 0.6, cy - t * 0.7 + oy, cx + l, cy + oy); g.quadraticCurveTo(cx, cy + t * 0.7 + oy, cx - l, cy + oy); g.fill(); }
            }
            ridge(g, w, hz + 4, H * 0.07, 5, '#a8505a', 6);
            // the great red rock
            const ux = w * 0.27, uw = Math.max(210, w * 0.23), uh = H * 0.155, m = g.createLinearGradient(ux - uw, 0, ux + uw, 0); m.addColorStop(0, '#5e1f36'); m.addColorStop(0.55, '#a93a34'); m.addColorStop(1, '#ee7038'); g.fillStyle = m;
            g.save(); g.beginPath(); g.moveTo(ux - uw, hz + 8); g.bezierCurveTo(ux - uw * 0.93, hz - uh * 0.7, ux - uw * 0.84, hz - uh * 0.93, ux - uw * 0.6, hz - uh); g.bezierCurveTo(ux - uw * 0.2, hz - uh * 1.09, ux + uw * 0.3, hz - uh * 1.03, ux + uw * 0.62, hz - uh * 0.9); g.bezierCurveTo(ux + uw * 0.84, hz - uh * 0.78, ux + uw * 0.9, hz - uh * 0.3, ux + uw, hz + 8); g.closePath(); g.fill(); g.clip();
            for (let i = 0; i < 46; i++) { const k = -1 + i / 23 + r() * 0.02; g.strokeStyle = i % 3 ? 'rgba(50,8,32,0.22)' : 'rgba(255,160,96,0.24)'; g.lineWidth = 1 + r() * 4; g.beginPath(); g.moveTo(ux + k * uw * 0.84, hz - uh * 1.1); g.quadraticCurveTo(ux + k * uw * 0.9 + 5, hz - uh * 0.5, ux + k * uw, hz + 8); g.stroke(); } g.restore();
            ridge(g, w, hz + H * 0.03, H * 0.04, 23, '#6d2c40', 5);
        });
        near = layer((g, w) => {
            const y0 = hz + H * 0.045, e = g.createLinearGradient(0, y0, 0, H); e.addColorStop(0, '#93412f'); e.addColorStop(0.25, '#6b2a28'); e.addColorStop(1, '#210d18');
            ridge(g, w, y0 + 6, H * 0.022, 41, e, 5); const r = rand(12);
            for (let i = 0; i < 700; i++) { const k = Math.pow(r(), 0.7), y = y0 + 10 + k * (H - y0); g.fillStyle = r() < 0.5 ? 'rgba(255,160,90,0.13)' : 'rgba(18,4,14,0.20)'; g.beginPath(); g.ellipse(r() * w, y, 3 + k * 22, 0.8 + k * 3, 0, 0, TAU); g.fill(); }
            for (let i = 0; i < 13; i++) { const X = i < 7 ? r() * w * 0.24 : w - r() * w * 0.2, k = 0.12 + r() * 0.5, S = (0.55 + k * 1.1) * Math.min(1.25, W / 900 + 0.3); stamp(g, treeSprite(['redgum', 'boab'][i % 2], i % 4), X, y0 + 8 + k * (H - y0) * 0.55, S, 0, i % 3 ? 1 : -1); }
            for (let i = 0; i < 60; i++) { const k = r(), X = r() * w; stamp(g, tuftSprite('#b98a45', '#8a5a2c', i % 4), X, y0 + 14 + k * (H - y0), 0.7 + k * 1.5); }
            g.globalCompositeOperation = 'source-atop'; const v = g.createLinearGradient(0, y0, 0, H); v.addColorStop(0, 'rgba(255,120,60,0.10)'); v.addColorStop(0.35, 'rgba(60,14,44,0.28)'); v.addColorStop(1, 'rgba(18,5,24,0.66)'); g.fillStyle = v; g.fillRect(0, 0, w, H);
        });
    }
    function actors() {
        if (cast) return cast; const u = (t, w, dx, dy, look) => { const e = new Entity(t, 0, 0); e.weapon = w; e.angle = look < 0 ? Math.PI * 0.75 : -Math.PI / 4; e.walkPhase = dx; return { e, dx, dy }; };
        return cast = { king: [u('friendly', 'spear', -1.9, -0.42, 1), u('friendly', 'bow', -1.05, -0.62, 1), u('friendly', 'sword', 0.95, -0.5, 1), u('player', 'sword', 0, 0, 1)], foe: [u('hunter', 'spear', 1.5, -0.45, -1), u('jie', 'karambit', -0.95, -0.4, -1), u('barbarian', 'sword', 0.25, 0, -1)] };
    }
    function people(list, X, Y, S) {
        for (const { e, dx, dy } of list) {
            const ax = X + dx * 27 * S, ay = Y + dy * 24 * S;
            x.fillStyle = 'rgba(12,2,14,0.45)'; x.beginPath(); x.ellipse(ax - 8 * S, ay + S, 17 * S, 4 * S, -0.08, 0, TAU); x.fill();
            x.save(); x.translate(ax, ay); x.scale(S, S); drawUnitBody(x, e); x.restore();
        }
    }
    function frame(t) {
        raf = 0; if (!ultraOn() || getComputedStyle(host).display === 'none') return;
        if (!document.hidden && t - last > 30) {
            last = t; W = innerWidth; H = innerHeight; q = Math.min(devicePixelRatio || 1, 2, 2400 / Math.max(W, H)); const k = W + 'x' + H + q; if (k !== key) { key = k; cv.width = Math.round(W * q); cv.height = Math.round(H * q); build(); }
            px += (mx - px) * 0.05; x.setTransform(q, 0, 0, q, 0, 0); x.drawImage(far, -40 - px * 8, 0, W + 80, H);
            // a flock heading home
            x.strokeStyle = 'rgba(40,10,34,0.75)'; x.lineWidth = 1.6; x.lineCap = 'round';
            for (let i = 0; i < 9; i++) { const bx = wrapTo(t * 0.018 + i * 23 - Math.abs(i - 4) * 14, W + 260) - 130, by = H * 0.2 + Math.abs(i - 4) * 9 + Math.sin(t * 0.001 + i) * 4, f = Math.sin(t * 0.008 + i * 1.7) * 4; x.beginPath(); x.moveTo(bx - 7, by - f); x.quadraticCurveTo(bx - 2, by - 2, bx, by); x.quadraticCurveTo(bx + 2, by - 2, bx + 7, by - f); x.stroke(); }
            x.drawImage(near, -40 - px * 22, 0, W + 80, H);
            const tall = W < 760, S = tall ? Math.min(2.3, W / 230) : clamp(H / 235, 2, 4.4), Y = tall ? H * 0.985 : H * 0.93, A = actors(), o = px * -30, side = H < 480 ? 0.085 : 0.155;
            const old = bodyOnly; bodyOnly = true;
            try { if (tall) people(A.king.slice(1), W * 0.24 + o, Y, S * 0.8); else { people(A.king, W * side + o, Y, S); people(A.foe, W * (1.015 - side) + o, Y, S); } } finally { bodyOnly = old; }
            // sparks from a campfire, low sun haze
            x.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 34; i++) { const c = (t * (0.00005 + (i % 5) * 0.000012) + i * 0.137) % 1, ex = (i * 173.3) % W + Math.sin(t * 0.0007 + i * 2) * 26, ey = H * (1.02 - c * 0.7), a = Math.sin(c * Math.PI); x.fillStyle = `rgba(255,${150 + i % 4 * 25},80,${a * 0.75})`; x.beginPath(); x.arc(ex, ey, 0.8 + i % 3 * 0.5, 0, TAU); x.fill(); }
            x.globalCompositeOperation = 'source-over';
            const g = x.createRadialGradient(W / 2, H * 0.40, Math.min(W, H) * 0.10, W / 2, H * 0.5, Math.max(W, H) * 0.66); g.addColorStop(0, 'rgba(18,6,20,0.34)'); g.addColorStop(0.28, 'rgba(18,6,20,0.06)'); g.addColorStop(0.6, 'rgba(18,6,20,0.06)'); g.addColorStop(1, 'rgba(12,3,16,0.46)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
        }
        if (!calm || last === 0) raf = requestAnimationFrame(frame);
    }
    const wrapTo = (v, n) => ((v % n) + n) % n, sync = () => { if (!raf && ultraOn()) raf = requestAnimationFrame(frame); };
    new MutationObserver(sync).observe(host, { attributes: true, attributeFilter: ['class', 'style'] }); addEventListener('resize', sync); document.addEventListener('visibilitychange', sync);
    return { sync };
})();
Ground.init(); Ultra.ready = true; setGfxMode(gfxMode);
})();
