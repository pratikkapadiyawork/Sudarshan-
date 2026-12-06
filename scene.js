// Real-time dawn scene: one WebGL fragment shader draws the sky, stars, a
// breathing sun, layered misty hills and a perspective sea with the sun's
// glitter path. The sun's position and size come from the (invisible) CSS sun,
// so the phase word, the mandala and the shader always line up.
// Falls back silently to the CSS sky when WebGL isn't available.

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uDpr, uTime, uGlow, uStars, uRise;
uniform vec3 uTop, uMid, uLow, uSea;
uniform vec2 uSun; uniform float uSunR, uHorizon;

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }

vec3 skyAt(vec2 p, float withSun){
  float t = clamp((p.y - uHorizon) / max(1.0, uRes.y - uHorizon), 0.0, 1.0);
  vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.5, t));
  c = mix(c, uTop, smoothstep(0.38, 1.0, t));
  float d = length(p - uSun);
  // warm atmospheric glow around the sun, wider near the horizon
  c += vec3(1.0, 0.70, 0.40) * (exp(-d/(uSunR*2.0))*0.55*uGlow + exp(-d/(uSunR*6.5))*0.28);
  c += vec3(1.0, 0.55, 0.35) * exp(-abs(p.y-uHorizon)/(uRes.y*0.05)) * 0.18 * exp(-abs(p.x-uSun.x)/(uRes.x*0.5));
  if (withSun > 0.5) {
    float disc = smoothstep(uSunR + 1.2*uDpr, uSunR - 1.2*uDpr, d);
    vec3 sc = mix(vec3(1.0, 0.98, 0.90), vec3(1.0, 0.60, 0.28), pow(clamp(d/uSunR,0.0,1.0), 1.6));
    c = mix(c, sc, disc);
  }
  return c;
}

void main(){
  vec2 p = gl_FragCoord.xy;
  float H = uHorizon;
  vec3 col;
  float x = p.x / uRes.x;
  if (p.y >= H) {
    col = skyAt(p, 1.0);
    // stars, fading out as the sun rises
    vec2 cell = floor(p / (16.0*uDpr)); float h = hash(cell);
    if (h > 0.972) {
      vec2 sp = (cell + vec2(hash(cell+3.1), hash(cell+7.7))) * 16.0*uDpr;
      float tw = 0.6 + 0.4*sin(uTime*(0.6+h*2.0) + h*60.0);
      float s = smoothstep(1.4*uDpr, 0.0, length(p - sp)) * tw * uStars;
      s *= smoothstep(0.08, 0.5, (p.y-H)/(uRes.y-H));
      col += vec3(1.0, 0.96, 0.9) * s;
    }
    // three ranges of hills, lower near the middle so the sun stays clear
    float valley = smoothstep(0.05, 0.42, abs(x - 0.5));
    float y = (p.y - H) / uRes.y;
    float far  = (0.045 + 0.085*fbm(vec2(x*2.4+1.7, 3.0))) * (0.35 + 0.65*valley);
    float mid  = (0.020 + 0.070*fbm(vec2(x*3.6+9.2, 7.0))) * (0.15 + 0.85*valley);
    float near = (0.008 + 0.045*fbm(vec2(x*6.0+4.4, 1.0))) * valley;
    vec3 haze = mix(uLow, uMid, 0.35);
    if (y < far)  col = mix(col, mix(haze, uSea*1.6, 0.35), 0.55 + 0.15*smoothstep(far, 0.0, y));
    if (y < mid)  col = mix(col, mix(haze, uSea*1.2, 0.62), 0.82);
    if (y < near) col = mix(col, uSea*0.85, 0.95);
    // soft mist along the horizon
    col = mix(col, mix(uLow, vec3(1.0,0.85,0.7), 0.25), exp(-(p.y-H)/(uRes.y*0.018))*0.35);
  } else {
    float dy = (H - p.y) / uRes.y;             // 0 at horizon, grows toward the viewer
    float z = 1.0 / (dy + 0.015);              // perspective depth
    vec2 wp = vec2((p.x - uRes.x*0.5)/uRes.y * z*0.6, z);
    float waves = fbm(wp*vec2(1.2, 0.35) + vec2(uTime*0.05, -uTime*0.18));
    float ripple = (waves - 0.5) * 0.08 * uRes.y * (dy + 0.05);
    // mirrored sky, slightly rippled and darkened
    vec2 rp = vec2(p.x + ripple*1.6, H + (H - p.y)*0.85 + ripple);
    vec3 refl = skyAt(rp, 0.0);
    col = mix(uSea, refl, 0.55 - 0.35*smoothstep(0.0, 0.5, dy));
    // the sun's glitter path
    float width = uSunR * (0.55 + dy*6.0);
    float hx = (p.x - uSun.x + ripple*2.0) / width;
    float path = exp(-hx*hx*1.6) * smoothstep(-0.02, 0.06, dy);
    // fine, shimmering glints (two octaves so they don't look blocky)
    float g1 = noise(vec2(p.x/(1.3*uDpr) + ripple*0.4, z*34.0 - uTime*2.4));
    float g2 = noise(vec2(p.x/(0.8*uDpr) - uTime*3.0, z*60.0 + uTime*1.3));
    float spark = pow(g1*0.65 + g2*0.35, 7.0) * 9.0;
    float lift = clamp(1.0 - uRise*0.4, 0.4, 1.0);
    col += vec3(1.0, 0.80, 0.52) * path * (0.16 + spark) * uGlow * lift;
    // fine horizontal wave lines
    col *= 0.94 + 0.06*sin(z*22.0 + waves*8.0 - uTime*0.9);
    col = mix(col, uSea*0.55, smoothstep(0.15, 0.62, dy));
  }
  // gentle vignette and grain
  vec2 q = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - dot(q, q) * 0.35;
  col += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.018;
  gl_FragColor = vec4(col, 1.0);
}`;

const VERT = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export const PALETTES = {
  home:      { top: "#11112e", mid: "#28225a", low: "#5f4176", sea: "#0c0b22" },
  settle:    { top: "#11112e", mid: "#28225a", low: "#5f4176", sea: "#0c0b22" },
  ujjayi:    { top: "#151a40", mid: "#35306e", low: "#8a5a7e", sea: "#100f29" },
  bhastrika: { top: "#1b1a46", mid: "#583a72", low: "#c46d6c", sea: "#14112c" },
  om:        { top: "#211c4c", mid: "#6a4888", low: "#d58a7d", sea: "#17132f" },
  kriya:     { top: "#29244f", mid: "#985a70", low: "#f29c58", sea: "#1c1632" },
  rest:      { top: "#34416f", mid: "#c4877b", low: "#ffcf8f", sea: "#22203a" },
  done:      { top: "#33456f", mid: "#b9807a", low: "#f6c98e", sea: "#241f3c" },
};

export function startScene(canvas, getState) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.warn("scene disabled:", e); return null; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ["uRes", "uDpr", "uTime", "uGlow", "uStars", "uRise", "uTop", "uMid", "uLow", "uSea", "uSun", "uSunR", "uHorizon"]
    .forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));

  const cur = {}; for (const k of ["top", "mid", "low", "sea"]) cur[k] = hex(PALETTES.home[k]);
  let dpr = 1, last = performance.now(), slowFrames = 0;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, slowFrames > 30 ? 1 : 1.5);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  };
  addEventListener("resize", resize); resize();

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (dt > 0.034) { if (++slowFrames === 31) resize(); }      // drop resolution on slow devices
    const s = getState();
    const target = PALETTES[s.stage] || PALETTES.home;
    const k = 1 - Math.exp(-dt / 2.2);                            // ~7 s colour transitions
    for (const key in cur) { const t = hex(target[key]); cur[key] = cur[key].map((v, i) => v + (t[i] - v) * k); }
    const H = innerHeight * dpr;
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uDpr, dpr); gl.uniform1f(U.uTime, now / 1000);
    gl.uniform1f(U.uGlow, s.glow); gl.uniform1f(U.uStars, Math.max(0, 0.95 - s.rise * 1.2)); gl.uniform1f(U.uRise, s.rise);
    gl.uniform3fv(U.uTop, cur.top); gl.uniform3fv(U.uMid, cur.mid); gl.uniform3fv(U.uLow, cur.low); gl.uniform3fv(U.uSea, cur.sea);
    gl.uniform2f(U.uSun, s.sunX * dpr, H - s.sunY * dpr);
    gl.uniform1f(U.uSunR, s.sunR * dpr);
    gl.uniform1f(U.uHorizon, H - s.horizon * dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return true;
}
