let surfaces = [];
let analysisLayerId = null;
let nextSurfId = 1, nextLayerId = 1;

const v3 = {
  canvas: null, ov: null, gl: null, octx: null,
  w: 1, h: 1, dpr: 1,
  cam: { tx: 0, ty: 0, tz: 0, dist: 1500, yaw: 20, pitch: 40, persp: false, fov: 40 },
  mvp: new Float64Array(16), view: new Float64Array(16), proj: new Float64Array(16),
  eye: [0, 0, 0], near: 1, far: 10000, camVersion: 0,
  progs: {}, bg: null,
  pts: null, holesGpu: null,
  settings: { pointSize: 7, pointAlpha: 1, pointStyle: 'ball', sizeMode: 'rel', pointSizeM: 3, meshOpacity: 100, meshColorMode: 'flat', dimUnselected: true, pointsOnTop: false,
    labels: true, zExag: 1, lift: 1.5, clipToZFilter: false },
  sceneBox: null, zRef: 0,
  depth: null,
  ok: false
};

function m4mul(a, b){
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++){
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
function m4perspective(fovy, aspect, near, far){
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  const m = new Float64Array(16);
  m[0] = f / aspect; m[5] = f; m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
  return m;
}
function m4ortho(l, r, b, t, n, f){
  const m = new Float64Array(16);
  m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); m[15] = 1;
  return m;
}
function camBasis(cam){
  const y = deg2rad(cam.yaw), p = deg2rad(cam.pitch);
  const f = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), -Math.sin(p)];
  const r = [Math.cos(y), -Math.sin(y), 0];
  const u = [Math.sin(y) * Math.sin(p), Math.cos(y) * Math.sin(p), Math.cos(p)];
  return { f, r, u };
}
function v3UpdateMatrices(){
  const cam = v3.cam;
  const { f, r, u } = camBasis(cam);
  const eye = [cam.tx - f[0] * cam.dist, cam.ty - f[1] * cam.dist, cam.tz - f[2] * cam.dist];
  v3.eye = eye;
  const V = new Float64Array(16);
  V[0] = r[0]; V[4] = r[1]; V[8] = r[2];
  V[1] = u[0]; V[5] = u[1]; V[9] = u[2];
  V[2] = -f[0]; V[6] = -f[1]; V[10] = -f[2];
  V[12] = -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]);
  V[13] = -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]);
  V[14] = (f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2]);
  V[15] = 1;
  const R = v3SceneRadius();
  const aspect = v3.w / v3.h;
  if (cam.persp){
    v3.near = Math.max(0.05, cam.dist * 0.005);
    v3.far = cam.dist + R * 4 + 100;
    v3.proj = m4perspective(deg2rad(cam.fov), aspect, v3.near, v3.far);
  } else {
    const hh = cam.dist * Math.tan(deg2rad(cam.fov) / 2);
    v3.near = -(R * 4 + 100);
    v3.far = cam.dist + R * 4 + 100;
    v3.proj = m4ortho(-hh * aspect, hh * aspect, -hh, hh, v3.near, v3.far);
  }
  v3.view = V;
  v3.mvp = m4mul(v3.proj, V);
  v3.camVersion++;
}
function v3SceneRadius(){
  const b = v3.sceneBox;
  if (!b) return 2000;
  return Math.max(50, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2);
}
function v3Project(x, y, z){
  const m = v3.mvp;
  const zz = v3.zRef + (z - v3.zRef) * v3.settings.zExag;
  const cx = m[0] * x + m[4] * y + m[8] * zz + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * zz + m[13];
  const cz = m[2] * x + m[6] * y + m[10] * zz + m[14];
  const cw = m[3] * x + m[7] * y + m[11] * zz + m[15];
  if (cw <= 1e-9) return null;
  const nx = cx / cw, ny = cy / cw, nz = cz / cw;
  if (nz < -1 || nz > 1) return null;
  const V = v3.view;
  const depth = -(V[2] * x + V[6] * y + V[10] * zz + V[14]);
  return { x: (nx * 0.5 + 0.5) * v3.w, y: (0.5 - ny * 0.5) * v3.h, depth };
}
function v3Ray(sx, sy){
  const { f, r, u } = camBasis(v3.cam);
  const nx = (sx / v3.w) * 2 - 1, ny = 1 - (sy / v3.h) * 2;
  const hh = Math.tan(deg2rad(v3.cam.fov) / 2), aspect = v3.w / v3.h;
  if (v3.cam.persp){
    const d = [f[0] + (r[0] * nx * aspect + u[0] * ny) * hh, f[1] + (r[1] * nx * aspect + u[1] * ny) * hh, f[2] + (r[2] * nx * aspect + u[2] * ny) * hh];
    const len = Math.hypot(d[0], d[1], d[2]);
    return { o: v3.eye.slice(), d: [d[0] / len, d[1] / len, d[2] / len] };
  }
  const H = v3.cam.dist * hh;
  const o = [v3.eye[0] + (r[0] * nx * aspect + u[0] * ny) * H, v3.eye[1] + (r[1] * nx * aspect + u[1] * ny) * H, v3.eye[2] + (r[2] * nx * aspect + u[2] * ny) * H];
  return { o, d: f };
}

const V3_SHADERS = {
  bg: [`#version 300 es
layout(location = 0) in vec2 a_pos; out float v_t;
void main(){ v_t = a_pos.y * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.999, 1.0); }`,
  `#version 300 es
precision mediump float; in float v_t; out vec4 o; uniform vec3 u_c0; uniform vec3 u_c1;
void main(){ o = vec4(mix(u_c0, u_c1, v_t), 1.0); }`],
  mesh: [`#version 300 es
layout(location = 0) in vec3 a_pos;
layout(location = 1) in float a_haz;
uniform mat4 u_mvp; uniform float u_zexag; uniform float u_zref;
out vec3 v_w; out float v_z; out float v_haz;
void main(){ vec3 p = a_pos; v_z = p.z; v_haz = a_haz; p.z = u_zref + (p.z - u_zref) * u_zexag; v_w = p; gl_Position = u_mvp * vec4(p, 1.0); }`,
  `#version 300 es
precision highp float;
in vec3 v_w; in float v_z; in float v_haz;
uniform vec3 u_color; uniform float u_opacity; uniform vec3 u_light; uniform vec3 u_eye;
uniform int u_mode; uniform vec2 u_zrange; uniform vec2 u_clip;
uniform int u_haz; uniform vec2 u_hazRange;
uniform int u_tex; uniform sampler2D u_img; uniform mat2 u_tm; uniform vec2 u_toff;
out vec4 o;
vec3 terrain(float t){
  vec3 c0 = vec3(0.29,0.45,0.62), c1 = vec3(0.45,0.66,0.52), c2 = vec3(0.86,0.80,0.52), c3 = vec3(0.72,0.50,0.36), c4 = vec3(0.95,0.94,0.91);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.5) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.5) / 0.25);
  return mix(c3, c4, (t - 0.75) / 0.25);
}
void main(){
  if (u_clip.x <= u_clip.y && (v_z < u_clip.x || v_z > u_clip.y)) discard;
  vec3 n = normalize(cross(dFdx(v_w), dFdy(v_w)));
  vec3 vd = normalize(u_eye - v_w);
  if (dot(n, vd) < 0.0) n = -n;
  float diff = max(dot(n, u_light), 0.0);
  float head = max(dot(n, vd), 0.0);
  vec3 base = u_mode == 1 ? terrain(clamp((v_z - u_zrange.x) / max(1e-6, u_zrange.y - u_zrange.x), 0.0, 1.0)) : u_color;
  float shade = 0.34 + 0.52 * diff + 0.22 * head;
  if (u_tex == 1){
    vec2 uv = u_tm * v_w.xy + u_toff;
    if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0){
      vec4 t = texture(u_img, uv);
      if (t.a > 0.5){ base = t.rgb; shade = 0.72 + 0.22 * diff + 0.10 * head; }
    }
  }
  if (u_haz == 1 && v_haz >= 0.0){
    float a = clamp((v_haz - u_hazRange.x) / max(1e-4, u_hazRange.y - u_hazRange.x), 0.0, 1.0);
    base = mix(base, vec3(0.86, 0.09, 0.07), a * 0.94);
  }
  vec3 c = base * shade;
  o = vec4(min(c, vec3(1.0)), u_opacity);
}`],
  line: [`#version 300 es
layout(location = 0) in vec3 a_pos;
uniform mat4 u_mvp; uniform float u_zexag; uniform float u_zref; uniform float u_size;
out float v_z;
void main(){ vec3 p = a_pos; v_z = p.z; p.z = u_zref + (p.z - u_zref) * u_zexag; gl_Position = u_mvp * vec4(p, 1.0); gl_Position.z -= 0.0004 * gl_Position.w; gl_PointSize = u_size; }`,
  `#version 300 es
precision mediump float;
in float v_z; uniform vec3 u_color; uniform float u_alpha; uniform vec2 u_clip; uniform int u_round;
out vec4 o;
void main(){
  if (u_clip.x <= u_clip.y && (v_z < u_clip.x || v_z > u_clip.y)) discard;
  if (u_round == 1 && length(gl_PointCoord - vec2(0.5)) > 0.5) discard;
  o = vec4(u_color, u_alpha);
}`],
  pts: [`#version 300 es
layout(location = 0) in vec3 a_pos; layout(location = 1) in vec3 a_col; layout(location = 2) in uint a_flags;
uniform mat4 u_mvp; uniform mat4 u_view; uniform float u_zexag; uniform float u_zref; uniform float u_core; uniform float u_dpr;
uniform vec3 u_eye; uniform float u_lift; uniform vec2 u_clip;
uniform float u_absD; uniform float u_wppk; uniform float u_maxCore; uniform int u_persp; uniform vec3 u_fwd;
out vec3 v_col; flat out uint v_flags; out float v_sprite; out float v_core; out float v_centerViewZ; out float v_radius;
void main(){
  uint f = a_flags;
  vec3 p = a_pos;
  if ((f & 1u) != 0u || (u_clip.x <= u_clip.y && (p.z < u_clip.x || p.z > u_clip.y))){
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; v_col = vec3(0.0); v_flags = f; v_sprite = 0.0; v_core = 0.0; v_centerViewZ = 0.0; v_radius = 0.0; return;
  }
  p.z = u_zref + (p.z - u_zref) * u_zexag;
  vec3 toEye = u_persp == 1 ? normalize(u_eye - p) : -u_fwd;
  float w0 = (u_mvp * vec4(p, 1.0)).w;
  float core = u_absD > 0.0 ? u_absD / max(u_wppk * w0, 1e-6) : u_core;
  core = clamp(core, 1.5, u_maxCore);
  float radius = u_absD > 0.0 ? u_absD * 0.5 : core * 0.5 * u_wppk * max(w0, 1e-4);
  float auraWidth = max(1.0 * u_dpr, core * 0.20);
  float auraPad = ((f & 24u) != 0u) ? 2.0 * auraWidth : 0.0;
  float s = core + auraPad;
  p += toEye * (u_lift + radius);
  vec4 vp = u_view * vec4(p, 1.0);
  gl_Position = u_mvp * vec4(p, 1.0);
  gl_PointSize = s;
  v_col = a_col; v_flags = f; v_sprite = s; v_core = core; v_centerViewZ = vp.z; v_radius = radius;
}`,
  `#version 300 es
precision highp float; precision highp int;
in vec3 v_col; flat in uint v_flags; in float v_sprite; in float v_core; in float v_centerViewZ; in float v_radius;
uniform float u_dpr; uniform float u_alpha; uniform vec3 u_lv; uniform int u_style; uniform int u_persp; uniform float u_proj22; uniform float u_proj32; uniform int u_auraPass;
uniform int u_depthOnly;
out vec4 o;
void main(){
  vec2 q = (gl_PointCoord - vec2(0.5)) * v_sprite;
  float rpx = length(q);
  float R = max(v_core * 0.5, 0.75);
  float rn = rpx / R;
  float aa = max(fwidth(rn), 0.006);
  bool dim = (v_flags & 4u) != 0u;
  bool sel = (v_flags & 8u) != 0u;
  bool hl = (v_flags & 16u) != 0u;
  if (u_auraPass == 1){
    if (!sel && !hl) discard;
    float haloWidth = max(1.0 * u_dpr, R * 0.40);
    float outsidePx = max(rpx - R, 0.0);
    float halo = 1.0 - smoothstep(0.0, haloWidth, outsidePx);
    float innerWidth = max(0.75 * u_dpr, R * 0.13);
    float inner = 1.0 - smoothstep(R - innerWidth, R, rpx);
    float a = u_alpha * (rpx <= R ? 0.20 * inner : 0.42 * halo);
    if (a <= 0.003) discard;
    float auraClipZ = u_proj22 * v_centerViewZ + u_proj32;
    float auraClipW = u_persp == 1 ? -v_centerViewZ : 1.0;
    gl_FragDepth = clamp(0.5 * auraClipZ / max(auraClipW, 1e-7) + 0.5, 0.0, 1.0);
    vec3 auraColor = hl ? vec3(1.0, 0.035, 0.52) : vec3(0.035, 0.30, 1.0);
    o = vec4(auraColor, a);
    return;
  }
  if (u_style == 1){
    if (rn > 1.0 + aa) discard;
    vec3 flatC = dim ? mix(v_col, vec3(0.86, 0.87, 0.85), 0.6) : v_col;
    if (hl) flatC = mix(flatC, vec3(1.0, 0.035, 0.52), 0.5);
    else if (sel) flatC = mix(flatC, vec3(0.055, 0.36, 1.0), 0.44);
    float cov = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, rn);
    float a = u_alpha * cov * (dim ? 0.5 : 1.0);
    if (a <= 0.003) discard;
    if (u_depthOnly == 1){ o = vec4(0.0); return; }
    o = vec4(flatC, a);
    return;
  }
  if (rn > 1.0 + aa) discard;
  float rSafe = min(rn, 1.0);
  float nz = sqrt(max(0.0, 1.0 - rSafe * rSafe));
  vec3 n = normalize(vec3(q.x / R, -q.y / R, nz));
  float surfaceZ = v_centerViewZ + nz * v_radius;
  float clipZ = u_proj22 * surfaceZ + u_proj32;
  float clipW = u_persp == 1 ? -surfaceZ : 1.0;
  gl_FragDepth = clamp(0.5 * clipZ / max(clipW, 1e-7) + 0.5, 0.0, 1.0);
  float cov = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, rn);
  if (cov <= 0.003) discard;
  if (cov < 0.97) gl_FragDepth = min(1.0, gl_FragDepth + 0.5 * (1.0 - gl_FragDepth));
  float a = u_alpha * cov * (dim ? 0.5 : 1.0);
  if (a <= 0.003) discard;
  if (u_depthOnly == 1){ o = vec4(0.0); return; }
  vec3 L = normalize(u_lv);
  float ndl = dot(n, L);
  float wrap = max((ndl + 0.7) / 1.7, 0.0);
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = ndl > 0.0 ? pow(max(dot(n, H), 0.0), 40.0) : 0.0;
  float shade = 0.48 + 0.56 * wrap + 0.04 * n.z;
  vec3 c = v_col * shade + vec3(0.30 * spec);
  if (hl) c = mix(c, vec3(1.0, 0.035, 0.52), 0.5);
  else if (sel) c = mix(c, vec3(0.055, 0.36, 1.0), 0.44);
  if (dim) c = mix(c, vec3(0.86, 0.87, 0.85), 0.6);
  o = vec4(min(c, vec3(1.0)), a);
}`],
  disc: [`#version 300 es
layout(location = 0) in vec3 a_pos; layout(location = 1) in vec3 a_col; layout(location = 2) in uint a_flags;
layout(location = 3) in vec3 a_nrm; layout(location = 4) in vec3 a_local; layout(location = 5) in vec3 a_localN;
uniform mat4 u_mvp; uniform mat4 u_view; uniform float u_zexag; uniform float u_zref; uniform float u_rpx; uniform float u_wppk; uniform float u_rWorld;
uniform vec3 u_eye; uniform float u_lift; uniform vec2 u_clip; uniform int u_persp; uniform vec3 u_fwd; uniform float u_thickness; uniform int u_selPass;
out vec3 v_col; flat out uint v_flags; out vec3 v_viewP; out vec3 v_viewN; out float v_auraR;
void main(){
  uint f = a_flags; vec3 p = a_pos; v_flags = f; v_col = a_col; v_auraR = length(a_local.xy);
  if ((f & 1u) != 0u || (u_selPass == 1 && (f & 24u) == 0u) || (u_clip.x <= u_clip.y && (p.z < u_clip.x || p.z > u_clip.y))){
    gl_Position = vec4(2.0,2.0,2.0,1.0); v_viewP=vec3(0.0); v_viewN=vec3(0.0,0.0,1.0); return;
  }
  p.z = u_zref + (p.z-u_zref)*u_zexag;
  vec3 toEye = u_persp==1 ? normalize(u_eye-p) : -u_fwd; p += toEye*u_lift;
  vec3 n0 = normalize(vec3(a_nrm.xy, a_nrm.z/max(u_zexag,1e-4)));
  vec3 t1 = normalize(abs(n0.z)<0.92 ? cross(n0,vec3(0.0,0.0,1.0)) : cross(n0,vec3(1.0,0.0,0.0)));
  vec3 t2 = normalize(cross(n0,t1));
  float w = (u_mvp*vec4(p,1.0)).w;
  float radius0 = u_rWorld>0.0 ? u_rWorld : u_rpx*u_wppk*max(w,1e-4);
  float radius = radius0;
  float thick = radius*u_thickness;
  vec3 world = p + t1*a_local.x*radius + t2*a_local.y*radius + n0*a_local.z*thick;
  vec3 nw = normalize(t1*a_localN.x + t2*a_localN.y + n0*a_localN.z);
  gl_Position = u_mvp*vec4(world,1.0);
  v_viewP = (u_view*vec4(world,1.0)).xyz;
  v_viewN = mat3(u_view)*nw;
}`,
  `#version 300 es
precision highp float; precision highp int;
in vec3 v_col; flat in uint v_flags; in vec3 v_viewP; in vec3 v_viewN; in float v_auraR;
uniform vec3 u_light; uniform float u_alpha; uniform int u_selPass; uniform int u_depthOnly;
out vec4 o;
void main(){
  if(u_selPass==1){
    float fadeIn = smoothstep(0.98, 1.08, v_auraR);
    float fadeOut = 1.0 - smoothstep(1.22, 1.48, v_auraR);
    float a = u_alpha * fadeIn * fadeOut * (gl_FrontFacing ? 0.30 : 0.20);
    vec3 glowColor = (v_flags & 16u) != 0u ? vec3(1.0,0.035,0.52) : vec3(0.035,0.30,1.0);
    o=vec4(glowColor,a); return;
  }
  bool dimD=(v_flags&4u)!=0u;
  if(u_alpha*(dimD?0.5:1.0)<=0.003) discard;
  if(u_depthOnly==1){ o=vec4(0.0); return; }
  vec3 N=normalize(v_viewN); if(!gl_FrontFacing) N=-N;
  vec3 L=normalize(u_light); vec3 V=normalize(-v_viewP); vec3 H=normalize(L+V);
  float ndl=max(dot(N,L),0.0); float wrap=clamp((dot(N,L)+0.34)/1.34,0.0,1.0);
  float spec=ndl>0.0 ? pow(max(dot(N,H),0.0),34.0) : 0.0;
  float rim=pow(1.0-max(dot(N,V),0.0),2.0);
  vec3 c=v_col*(0.30+0.62*wrap+0.10*ndl)+vec3(0.28*spec+0.045*rim);
  bool sel=(v_flags&8u)!=0u, hl=(v_flags&16u)!=0u;
  if(hl) c=mix(c,vec3(1.0,0.035,0.52),0.48);
  else if(sel) c=mix(c,vec3(0.055,0.36,1.0),0.38);
  bool dim=(v_flags&4u)!=0u; if(dim)c=mix(c,vec3(0.86,0.87,0.85),0.6);
  float a=u_alpha*(dim?0.5:1.0); if(a<=0.003)discard;
  o=vec4(min(c,vec3(1.0)),a);
}`],
  depth: [`#version 300 es
layout(location = 0) in vec3 a_pos;
uniform mat4 u_mvp; uniform mat4 u_view; uniform float u_zexag; uniform float u_zref;
out float v_d; out float v_z;
void main(){ vec3 p = a_pos; v_z = p.z; p.z = u_zref + (p.z - u_zref) * u_zexag; v_d = -(u_view * vec4(p, 1.0)).z; gl_Position = u_mvp * vec4(p, 1.0); }`,
  `#version 300 es
precision highp float;
in float v_d; in float v_z; uniform float u_near; uniform float u_far; uniform vec2 u_clip;
out vec4 o;
void main(){
  if (u_clip.x <= u_clip.y && (v_z < u_clip.x || v_z > u_clip.y)) discard;
  float t = clamp((v_d - u_near) / (u_far - u_near), 0.0, 0.9999);
  vec4 enc = fract(t * vec4(1.0, 255.0, 65025.0, 16581375.0));
  enc -= enc.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
  o = enc;
}`],
  pickid: [`#version 300 es
layout(location = 0) in vec3 a_pos;
uniform mat4 u_mvp; uniform float u_zexag; uniform float u_zref;
out float v_z;
void main(){ vec3 p = a_pos; v_z = p.z; p.z = u_zref + (p.z - u_zref) * u_zexag; gl_Position = u_mvp * vec4(p, 1.0); }`,
  `#version 300 es
precision highp float;
in float v_z; uniform vec2 u_clip; uniform vec3 u_idc;
out vec4 o;
void main(){
  if (u_clip.x <= u_clip.y && (v_z < u_clip.x || v_z > u_clip.y)) discard;
  o = vec4(u_idc, 1.0);
}`]
};

function v3Compile(gl, vs, fs){
  const mk = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++){ const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
  const a = {};
  const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
  for (let i = 0; i < na; i++){ const info = gl.getActiveAttrib(p, i); a[info.name] = gl.getAttribLocation(p, info.name); }
  return { p, u, a };
}

function v3Init(){
  v3.canvas = document.getElementById('gl3d');
  v3.ov = document.getElementById('ov3d');
  v3.octx = v3.ov.getContext('2d');
  let gl = null;
  try { gl = v3.canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true }); } catch (e) { gl = null; }
  if (!gl){ document.getElementById('v3NoGl').hidden = false; return false; }
  v3.gl = gl;
  try { const r = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE); v3.maxPt = r && r[1] ? r[1] : 64; } catch (e) { v3.maxPt = 64; }
  try {
    for (const [name, [vs, fs]] of Object.entries(V3_SHADERS)) v3.progs[name] = v3Compile(gl, vs, fs);
  } catch (e) {
    console.error(e);
    document.getElementById('v3NoGl').hidden = false;
    document.getElementById('v3NoGl').textContent = 'Не удалось запустить 3D-вид: ' + e.message;
    return false;
  }
  const bg = gl.createVertexArray();
  gl.bindVertexArray(bg);
  const bb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(v3.progs.bg.a.a_pos);
  gl.vertexAttribPointer(v3.progs.bg.a.a_pos, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  v3.bg = bg;
  v3.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); v3.ok = false; showToast('3D-вид сброшен видеокартой. Обновите страницу.', 'warn'); });
  v3.ok = true;
  v3Resize();
  new ResizeObserver(() => { v3Resize(); if (v3.ok) v3Draw(); }).observe(document.getElementById('v3Card'));
  return true;
}
function v3Resize(){
  const card = document.getElementById('v3Card');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rc = card.getBoundingClientRect();
  const bx = card.clientLeft, by = card.clientTop;
  const x0 = rc.left + bx, y0 = rc.top + by;
  const L = Math.round(x0 * dpr), T = Math.round(y0 * dpr);
  const W = Math.max(1, Math.round((rc.right - bx) * dpr) - L), H = Math.max(1, Math.round((rc.bottom - by) * dpr) - T);
  const w = W / dpr, h = H / dpr;
  v3.w = w; v3.h = h; v3.dpr = dpr;
  card.classList.toggle('narrow', w < 440);
  if (typeof layoutV3Top === 'function') layoutV3Top();
  const css = { left: (L / dpr - x0).toFixed(6) + 'px', top: (T / dpr - y0).toFixed(6) + 'px', width: w.toFixed(6) + 'px', height: h.toFixed(6) + 'px' };
  for (const c of [v3.canvas, v3.ov]){
    if (c.width !== W || c.height !== H){ c.width = W; c.height = H; }
    for (const k in css) if (c.style[k] !== css[k]) c.style[k] = css[k];
  }
  v3.depth = null;
  if (v3.ok) v3UpdateMatrices();
}

function v3MakeVao(posF32, indices){
  const gl = v3.gl;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, posF32, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  let ibuf = null;
  if (indices){
    ibuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  }
  gl.bindVertexArray(null);
  return { vao, buf, ibuf, count: indices ? indices.length : posF32.length / 3, indexed: !!indices };
}
function v3FreeGpu(g){
  if (!g || !v3.gl) return;
  const gl = v3.gl;
  gl.deleteVertexArray(g.vao);
  gl.deleteBuffer(g.buf);
  if (g.ibuf) gl.deleteBuffer(g.ibuf);
  if (g.hazBuf) gl.deleteBuffer(g.hazBuf);
}
function toLocalF32(arr){
  const o = worldOrigin;
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i += 3){
    out[i] = arr[i] - o.x; out[i + 1] = arr[i + 1] - o.y; out[i + 2] = arr[i + 2] - o.z;
  }
  return out;
}
function layerBBox(pos){
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3){
    for (let k = 0; k < 3; k++){ const v = pos[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  }
  return { min, max };
}
function v3UploadLayer(L){
  if (!v3.ok) return;
  v3FreeGpu(L.gpu);
  if (L.hazGpu){ v3FreeGpu(L.hazGpu); L.hazGpu = null; }
  L.gpu = v3MakeVao(L.pos, L.idx || null);
  L.hazardKey = '';
  L._hzIndex = null;
  if (typeof hazardKey !== 'undefined'){ hazardKey = ''; if (typeof hazardInvalidate === 'function') hazardInvalidate(); }
}
function v3RecomputeScene(){
  let box = null;
  const add = (b) => {
    if (!b || !Number.isFinite(b.min[0])) return;
    if (!box) box = { min: b.min.slice(), max: b.max.slice() };
    else for (let k = 0; k < 3; k++){ box.min[k] = Math.min(box.min[k], b.min[k]); box.max[k] = Math.max(box.max[k], b.max[k]); }
  };
  surfaces.forEach(s => s.layers.forEach(L => add(L.bbox)));
  if (v3.ptsBox) add(v3.ptsBox);
  v3.sceneBox = box;
  v3.zRef = box ? (box.min[2] + box.max[2]) / 2 : 0;
}

function v3BuildDiscAuraMesh(segments=48){
  const positions = [], normals = [], indices = [];
  const inner = 0.985, outer = 1.48;
  for (let i = 0; i < segments; i++){
    const a = i / segments * Math.PI * 2;
    positions.push(inner * Math.cos(a), inner * Math.sin(a), 0, outer * Math.cos(a), outer * Math.sin(a), 0);
    normals.push(0, 0, 1, 0, 0, 1);
    const j = (i + 1) % segments;
    indices.push(2 * i, 2 * i + 1, 2 * j + 1, 2 * i, 2 * j + 1, 2 * j);
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint16Array(indices), count: indices.length, vertices: positions.length / 3 };
}
function v3BuildDiscMesh(segments=32, rings=3){
  const positions = [], normals = [], indices = [];
  const sag = 0.19, halfEdge = 0.035;
  const vert = (p, n) => { positions.push(...p); normals.push(...n); return positions.length / 3 - 1; };
  const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  for (const side of [1, -1]){
    const c = vert([0, 0, side * (halfEdge + sag)], [0, 0, side]);
    const ring = [];
    for (let j = 1; j <= rings; j++){
      const r = j / rings, row = [];
      for (let i = 0; i < segments; i++){
        const a = i / segments * Math.PI * 2, x = r * Math.cos(a), y = r * Math.sin(a);
        row.push(vert([x, y, side * (halfEdge + sag * (1 - r * r))], norm(2 * sag * x * side, 2 * sag * y * side, side)));
      }
      ring.push(row);
    }
    const tri = (a, b, c2) => { if (side === 1) indices.push(a, b, c2); else indices.push(a, c2, b); };
    for (let i = 0; i < segments; i++){ const k = (i + 1) % segments; tri(c, ring[0][i], ring[0][k]); }
    for (let j = 0; j + 1 < rings; j++) for (let i = 0; i < segments; i++){
      const k = (i + 1) % segments;
      tri(ring[j][i], ring[j + 1][i], ring[j + 1][k]); tri(ring[j][i], ring[j + 1][k], ring[j][k]);
    }
  }
  const top = [], bot = [];
  for (let i = 0; i < segments; i++){
    const a = i / segments * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
    top.push(vert([x, y, halfEdge], [x, y, 0])); bot.push(vert([x, y, -halfEdge], [x, y, 0]));
  }
  for (let i = 0; i < segments; i++){ const k = (i + 1) % segments; indices.push(top[i], bot[k], top[k], top[i], bot[i], bot[k]); }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint16Array(indices), count: indices.length, vertices: positions.length / 3 };
}

function v3UploadPoints(){
  if (!v3.ok) return;
  const gl = v3.gl;
  const n = allData.length;
  const pos = new Float32Array(n * 3);
  const o = worldOrigin || { x: 0, y: 0, z: 0 };
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  allData.forEach((r, i) => {
    pos[i * 3] = r.x - o.x; pos[i * 3 + 1] = r.y - o.y; pos[i * 3 + 2] = r.z - o.z;
    for (let k = 0; k < 3; k++){ const v = pos[i * 3 + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  });
  v3.ptsBox = n ? { min, max } : null;
  if (v3.pts){
    gl.deleteVertexArray(v3.pts.vao); gl.deleteVertexArray(v3.pts.discVao); gl.deleteVertexArray(v3.pts.discAuraVao);
    gl.deleteBuffer(v3.pts.posBuf); gl.deleteBuffer(v3.pts.colBuf); gl.deleteBuffer(v3.pts.flagBuf);
    gl.deleteBuffer(v3.pts.nrmBuf); gl.deleteBuffer(v3.pts.localBuf); gl.deleteBuffer(v3.pts.localNBuf);
    gl.deleteBuffer(v3.pts.auraLocalBuf); gl.deleteBuffer(v3.pts.auraLocalNBuf);
    gl.deleteBuffer(v3.pts.discIdxBuf); gl.deleteBuffer(v3.pts.auraIdxBuf); gl.deleteBuffer(v3.pts.selIdxBuf);
    ['selPosBuf', 'selColBuf', 'selFlagBuf', 'selNrmBuf'].forEach(k => gl.deleteBuffer(v3.pts[k]));
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const P = v3.progs.pts.a;
  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(P.a_pos);
  gl.vertexAttribPointer(P.a_pos, 3, gl.FLOAT, false, 0, 0);
  const col = new Uint8Array(Math.max(1, n) * 3);
  const colBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
  gl.bufferData(gl.ARRAY_BUFFER, col, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(P.a_col);
  gl.vertexAttribPointer(P.a_col, 3, gl.UNSIGNED_BYTE, true, 0, 0);
  const flags = new Uint8Array(Math.max(1, n));
  const flagBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, flagBuf);
  gl.bufferData(gl.ARRAY_BUFFER, flags, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(P.a_flags);
  gl.vertexAttribIPointer(P.a_flags, 1, gl.UNSIGNED_BYTE, 0, 0);
  gl.bindVertexArray(null);
  const nrm = new Float32Array(Math.max(1, n) * 3);
  allData.forEach((r, i) => { const v = r.pole; nrm[i * 3] = v.e; nrm[i * 3 + 1] = v.n; nrm[i * 3 + 2] = -v.d; });
  const discVao = gl.createVertexArray();
  gl.bindVertexArray(discVao);
  const inst = (loc, buf, size, type, norm, isInt) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    if (isInt) gl.vertexAttribIPointer(loc, size, type, 0, 0); else gl.vertexAttribPointer(loc, size, type, norm, 0, 0);
    gl.vertexAttribDivisor(loc, 1);
  };
  inst(0, posBuf, 3, gl.FLOAT, false, false);
  inst(1, colBuf, 3, gl.UNSIGNED_BYTE, true, false);
  inst(2, flagBuf, 1, gl.UNSIGNED_BYTE, false, true);
  const nrmBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
  gl.bufferData(gl.ARRAY_BUFFER, nrm, gl.STATIC_DRAW);
  inst(3, nrmBuf, 3, gl.FLOAT, false, false);
  const mesh = v3BuildDiscMesh(32, 3);
  const localBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, localBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 0, 0);
  const localNBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, localNBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 0, 0);
  const discIdxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, discIdxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const selIdxBuf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, selIdxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(1), gl.DYNAMIC_DRAW);
  gl.bindVertexArray(null);
  const selPosBuf = gl.createBuffer(), selColBuf = gl.createBuffer(), selFlagBuf = gl.createBuffer(), selNrmBuf = gl.createBuffer();
  const auraMesh = v3BuildDiscAuraMesh(48);
  const discAuraVao = gl.createVertexArray();
  gl.bindVertexArray(discAuraVao);
  inst(0, selPosBuf, 3, gl.FLOAT, false, false);
  inst(1, selColBuf, 3, gl.UNSIGNED_BYTE, true, false);
  inst(2, selFlagBuf, 1, gl.UNSIGNED_BYTE, false, true);
  inst(3, selNrmBuf, 3, gl.FLOAT, false, false);
  const auraLocalBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, auraLocalBuf);
  gl.bufferData(gl.ARRAY_BUFFER, auraMesh.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 0, 0);
  const auraLocalNBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, auraLocalNBuf);
  gl.bufferData(gl.ARRAY_BUFFER, auraMesh.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 0, 0);
  const auraIdxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, auraIdxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, auraMesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  v3.pts = { vao, discVao, discAuraVao, posBuf, colBuf, flagBuf, nrmBuf, localBuf, localNBuf,
    auraLocalBuf, auraLocalNBuf, discIdxBuf, auraIdxBuf, selIdxBuf, selPosBuf, selColBuf, selFlagBuf, selNrmBuf,
    discIndexCount: mesh.count, discVertexCount: mesh.vertices, discAuraIndexCount: auraMesh.count, discAuraVertexCount: auraMesh.vertices,
    selCount: 0, hasDim: false, n, pos, col, flags, nrm };
  v3.projCache = null;
  const first = !v3.fittedPts && n > 0;
  v3RecomputeScene();
  if (first){ v3.fittedOnce = true; v3.fittedPts = true; v3FitTo(v3.ptsBox, true); }
  v3UpdatePointAttributes(new Set(['colors', 'filter', 'selection']));
}
function v3UpdatePointAttributes(d){
  if (!v3.ok || !v3.pts || !v3.pts.n) return;
  const gl = v3.gl;
  const P = v3.pts;
  ensureVisibility();
  const vis3 = v3VisibleMask();
  if (!d || d.has('colors') || d.has('data') || d.has('sets') || d.has('kin') || d.has('groups') || d.has('filter') || d.has('tab')){
    const useLegend = !!effLegendKey();
    const single = singlePointRgb();
    for (let i = 0; i < P.n; i++){
      const c = useLegend ? rowColorRgb(allData[i]) : single;
      P.col[i * 3] = c[0]; P.col[i * 3 + 1] = c[1]; P.col[i * 3 + 2] = c[2];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, P.colBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, P.col);
  }
  const preview = lassoPreviewMask;
  const hov = hoverRow ? hoverRow.idx : -1;
  const win = windowRange();
  const dimOut = v3.settings.dimUnselected;
  const mem = liveMemberMask();
  const other = splitOtherContentMask();
  const hl = highlightKeysShown();
  if (mem){
    const sel = preview || mainSel().mask;
    for (let i = 0; i < P.n; i++){
      const r = allData[i];
      let f = 0;
      if (!vis3[i]) f |= 1;
      const out = !mem[i] || (win && !rowInWindow(r, win));
      if (sel[i]) f |= 8;
      else if (out && dimOut && !(other && other[i])) f |= 4;
      if (hl && hl.has(r.key)) f |= 16;
      if (i === hov) f |= 32;
      P.flags[i] = f;
    }
  } else {
    const hasSel = preview ? true : selCount > 0;
    let nSelVis = 0;
    if (!preview && !win) for (let i = 0; i < P.n; i++) if (selMask[i] && vis3[i]) nSelVis++;
    const allSel = !preview && !win && nSelVis > 0 && nSelVis >= v3VisCache.count;
    const dimAll = hasSel || !!other;
    for (let i = 0; i < P.n; i++){
      const r = allData[i];
      let f = 0;
      if (!vis3[i]) f |= 1;
      const inSel = preview ? preview[i] === 1 : (selMask[i] === 1 && (!win || rowInWindow(r, win)));
      if (dimAll){
        if (inSel){ if (!allSel) f |= 8; }
        else if (dimOut && !(other && other[i])) f |= 4;
      }
      if (hl && hl.has(r.key)) f |= 16;
      if (i === hov) f |= 32;
      P.flags[i] = f;
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, P.flagBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, P.flags);
  v3UploadSelected(P);
}
function v3UploadSelected(P){
  const gl = v3.gl;
  let k = 0, dim = false;
  for (let i = 0; i < P.n; i++){ const f = P.flags[i]; if (f & 1) continue; if (f & 24) k++; else if (f & 4) dim = true; }
  P.hasDim = dim;
  P.selCount = k;
  if (!k) return;
  const idx = new Uint32Array(k), pos = new Float32Array(k * 3), col = new Uint8Array(k * 3), fl = new Uint8Array(k), nrm = new Float32Array(k * 3);
  for (let i = 0, j = 0; i < P.n; i++){
    const f = P.flags[i];
    if ((f & 1) || !(f & 24)) continue;
    idx[j] = i; fl[j] = f;
    for (let c = 0; c < 3; c++){ pos[j * 3 + c] = P.pos[i * 3 + c]; col[j * 3 + c] = P.col[i * 3 + c]; nrm[j * 3 + c] = P.nrm[i * 3 + c]; }
    j++;
  }
  gl.bindVertexArray(P.vao);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, P.selIdxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.DYNAMIC_DRAW);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, P.selPosBuf); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, P.selColBuf); gl.bufferData(gl.ARRAY_BUFFER, col, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, P.selFlagBuf); gl.bufferData(gl.ARRAY_BUFFER, fl, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, P.selNrmBuf); gl.bufferData(gl.ARRAY_BUFFER, nrm, gl.DYNAMIC_DRAW);
}
const V3_DISC_K = 1.15;
function v3DiscRadiusPx(){
  const S = v3.settings;
  if (S.sizeMode === 'abs') return (Number(S.pointSizeM) || 3) / 2 / Math.max(1e-6, v3MetersPerPixel());
  return S.pointSize * V3_DISC_K;
}
function v3BallSizePx(){
  const S = v3.settings;
  if (S.sizeMode === 'abs') return clamp((Number(S.pointSizeM) || 3) / Math.max(1e-6, v3MetersPerPixel()), 1.5, 200);
  return S.pointSize;
}
function v3PickRadius(base){
  return Math.max(base, v3DrawnRadiusPx() + 3);
}
function v3DrawnRadiusPx(){
  const S = v3.settings;
  return S.pointStyle === 'disc' ? v3DiscRadiusPx() : v3BallSizePx() / 2;
}
function v3HitRadius(){ return Math.max(5, v3DrawnRadiusPx() + 2.5); }
function highlightKeys(){
  if (!mainCtx) return pickedKeys;
  return liveCtx === mainCtx ? pickedKeys : mainCtx.pickedKeys;
}
function setHighlightKeys(keys){
  if (!mainCtx || liveCtx === mainCtx) pickedKeys = keys; else mainCtx.pickedKeys = keys;
  hlVersion++;
  invalidate('pick');
}
function highlightKeysShown(){
  const keys = highlightKeys();
  if (!keys || !keys.size) return null;
  if (!panes.length) return keys;
  const fp = focusedPane();
  if (fp && fp.tabId === MAIN_TAB) return keys;
  return linkActive() && visiblePanes().some(p => p.tabId === MAIN_TAB) ? keys : null;
}
function splitOtherContentMask(){
  if (splitMode === 'none' || !panes[1] || panes[1].root.hidden) return null;
  const fp = focusedPane();
  const op = visiblePanes().find(p => p !== fp);
  if (!op || !fp || op.tabId === fp.tabId) return null;
  const win = windowRange();
  return withCtx(tabCtx(op.tabId), () => {
    const base = liveMemberMask() || selMask;
    if (!win) return base;
    const m = new Uint8Array(allData.length);
    for (let i = 0; i < allData.length; i++) if (base[i] && rowInWindow(allData[i], win)) m[i] = 1;
    return m;
  });
}

function v3UploadHoles(){
  if (!v3.ok) return;
  if (v3.holesGpu){ v3FreeGpu(v3.holesGpu); v3.holesGpu = null; }
  const segs = [];
  const o = worldOrigin;
  if (!o) return;
  holes.forEach(h => {
    const ds = datasets.find(d => d.holeId === h.id);
    if (ds && !ds.visible) return;
    const tr = h.trace || [];
    for (let i = 1; i < tr.length; i++){
      segs.push(tr[i - 1].x - o.x, tr[i - 1].y - o.y, tr[i - 1].z - o.z, tr[i].x - o.x, tr[i].y - o.y, tr[i].z - o.z);
    }
  });
  if (segs.length) v3.holesGpu = v3MakeVao(new Float32Array(segs), null);
}

let v3RenderPending = false;
function v3Render(){
  if (!v3.ok || v3RenderPending) return;
  v3RenderPending = true;
  requestAnimationFrame(() => { v3RenderPending = false; v3Draw(); });
}
function v3ClipRange(){
  if (!v3.settings.clipToZFilter || !zRangeActive()) return [1, 0];
  const oz = worldOrigin ? worldOrigin.z : 0;
  return [zRange.min != null ? zRange.min - oz : -1e9, zRange.max != null ? zRange.max - oz : 1e9];
}
function v3Draw(){
  const gl = v3.gl;
  if (!gl) return;
  v3UpdateMatrices();
  gl.viewport(0, 0, v3.canvas.width, v3.canvas.height);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.useProgram(v3.progs.bg.p);
  const dk = themeDark();
  gl.uniform3fv(v3.progs.bg.u.u_c0, dk ? [0.090, 0.098, 0.110] : [0.858, 0.871, 0.851]);
  gl.uniform3fv(v3.progs.bg.u.u_c1, dk ? [0.165, 0.176, 0.192] : [0.965, 0.965, 0.953]);
  gl.bindVertexArray(v3.bg);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  const mvp = new Float32Array(v3.mvp);
  const S = v3.settings;
  const clip = v3ClipRange();
  const light = (() => { const az = deg2rad(315), alt = deg2rad(48); return [Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt), Math.sin(alt)]; })();
  const meshLayers = [], lineLayers = [], pointLayers = [];
  surfaces.forEach(s => s.layers.forEach(L => {
    if (!L.visible || !L.gpu) return;
    if (L.type === 'mesh') meshLayers.push(L);
    else if (L.type === 'lines') lineLayers.push(L);
    else pointLayers.push(L);
  }));
  const zr = v3.sceneBox ? [v3.sceneBox.min[2], v3.sceneBox.max[2]] : [0, 1];
  const drawMeshes = (transparentPass) => {
    const pm = v3.progs.mesh;
    gl.useProgram(pm.p);
    gl.uniformMatrix4fv(pm.u.u_mvp, false, mvp);
    gl.uniform1f(pm.u.u_zexag, S.zExag);
    gl.uniform1f(pm.u.u_zref, v3.zRef);
    gl.uniform3fv(pm.u.u_light, light);
    gl.uniform3fv(pm.u.u_eye, v3.eye);
    gl.uniform2fv(pm.u.u_clip, clip);
    const ortho = S.meshColorMode === 'ortho' && v3Ortho && v3Ortho.tex ? orthoUvTransform(v3Ortho) : null;
    if (pm.u.u_tex) gl.uniform1i(pm.u.u_tex, ortho ? 1 : 0);
    if (ortho){
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, v3Ortho.tex);
      gl.uniform1i(pm.u.u_img, 0);
      gl.uniformMatrix2fv(pm.u.u_tm, false, ortho.m);
      gl.uniform2fv(pm.u.u_toff, ortho.off);
    }
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.0, 2.0);
    meshLayers.forEach(L => {
      const op = (L.opacity != null ? L.opacity : S.meshOpacity) / 100;
      const transparent = op < 0.999;
      if (transparent !== transparentPass) return;
      gl.uniform3fv(pm.u.u_color, hexToRgb(L.color).map(v => v / 255));
      gl.uniform1f(pm.u.u_opacity, op);
      const rel = isReliefLayer(L);
      gl.uniform1i(pm.u.u_mode, rel && S.meshColorMode === 'elev' ? 1 : 0);
      if (pm.u.u_tex) gl.uniform1i(pm.u.u_tex, rel && ortho ? 1 : 0);
      gl.uniform2fv(pm.u.u_zrange, L.bbox ? [L.bbox.min[2], L.bbox.max[2]] : zr);
      const hz = typeof hazardOnLayer === 'function' && hazardOnLayer(L);
      if (pm.u.u_haz) gl.uniform1i(pm.u.u_haz, hz ? 1 : 0);
      if (pm.u.u_hazRange) gl.uniform2fv(pm.u.u_hazRange, hz ? hazardRange() : [0, 1]);
      if (hz && L.idx){
        gl.bindVertexArray(L.hazGpu.vao);
        gl.drawArrays(gl.TRIANGLES, 0, L.hazGpu.count);
        return;
      }
      gl.bindVertexArray(L.gpu.vao);
      if (!L.gpu.hazBuf) gl.vertexAttrib1f(1, -1);
      if (L.gpu.indexed) gl.drawElements(gl.TRIANGLES, L.gpu.count, gl.UNSIGNED_INT, 0);
      else gl.drawArrays(gl.TRIANGLES, 0, L.gpu.count);
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
  };
  drawMeshes(false);
  const pl = v3.progs.line;
  gl.useProgram(pl.p);
  gl.uniformMatrix4fv(pl.u.u_mvp, false, mvp);
  gl.uniform1f(pl.u.u_zexag, S.zExag);
  gl.uniform1f(pl.u.u_zref, v3.zRef);
  gl.uniform2fv(pl.u.u_clip, clip);
  gl.uniform1f(pl.u.u_alpha, 1);
  gl.uniform1i(pl.u.u_round, 0);
  lineLayers.forEach(L => {
    gl.uniform3fv(pl.u.u_color, hexToRgb(lineDisplayColor(L.color)).map(v => v / 255));
    gl.bindVertexArray(L.gpu.vao);
    gl.drawArrays(gl.LINES, 0, L.gpu.count);
  });
  if (pointLayers.length){
    gl.uniform1f(pl.u.u_size, Math.max(1.5, 2.2 * v3.dpr));
    gl.uniform1i(pl.u.u_round, 1);
    pointLayers.forEach(L => {
      gl.uniform3fv(pl.u.u_color, hexToRgb(lineDisplayColor(L.color)).map(v => v / 255));
      gl.bindVertexArray(L.gpu.vao);
      gl.drawArrays(gl.POINTS, 0, L.gpu.count);
    });
    gl.uniform1i(pl.u.u_round, 0);
  }
  if (v3.holesGpu){
    gl.uniform3fv(pl.u.u_color, [0.12, 0.25, 0.55]);
    gl.uniform2fv(pl.u.u_clip, [1, 0]);
    gl.bindVertexArray(v3.holesGpu.vao);
    gl.drawArrays(gl.LINES, 0, v3.holesGpu.count);
  }
  const drawPts = () => {
    if (!v3.pts || !v3.pts.n) return;
    const P = v3.pts;
    const alpha = clamp(S.pointAlpha != null ? S.pointAlpha : 1, 0.05, 1);
    const layered = (draw, depthOnlyLoc) => {
      if (alpha >= 0.999 && !P.hasDim){ gl.depthMask(true); draw(); return; }
      gl.colorMask(false, false, false, false); gl.depthMask(true);
      if (depthOnlyLoc) gl.uniform1i(depthOnlyLoc, 1);
      draw();
      if (depthOnlyLoc) gl.uniform1i(depthOnlyLoc, 0);
      gl.colorMask(true, true, true, true); gl.depthMask(false);
      draw();
      gl.depthMask(true);
    };
    const lift = v3.cam.persp ? Math.min(S.lift, v3.cam.dist * 0.02) : 0;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (S.pointsOnTop) gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthMask(true);
    const pp = v3.progs.pts;
    const maxCore = Math.max(4, (v3.maxPt || 256) - 8 * v3.dpr);
    const absM = S.sizeMode === 'abs' ? clamp(Number(S.pointSizeM) || 3, 0.1, 200) : 0;
    const wppk = 2 / (v3.proj[5] * v3.canvas.height);
    const setPts = (core, absD) => {
      core = Math.min(core, maxCore);
      gl.useProgram(pp.p);
      gl.uniformMatrix4fv(pp.u.u_mvp, false, mvp);
      gl.uniformMatrix4fv(pp.u.u_view, false, new Float32Array(v3.view));
      gl.uniform1f(pp.u.u_proj22, v3.proj[10]);
      gl.uniform1f(pp.u.u_proj32, v3.proj[14]);
      gl.uniform1f(pp.u.u_zexag, S.zExag);
      gl.uniform1f(pp.u.u_zref, v3.zRef);
      gl.uniform1f(pp.u.u_core, core);
      gl.uniform1f(pp.u.u_dpr, v3.dpr);
      gl.uniform3fv(pp.u.u_eye, v3.eye);
      gl.uniform1f(pp.u.u_lift, lift);
      gl.uniform2fv(pp.u.u_clip, clip);
      gl.uniform1f(pp.u.u_alpha, alpha);
      gl.uniform1i(pp.u.u_style, S.pointStyle === 'point' ? 1 : 0);
      gl.uniform1i(pp.u.u_persp, v3.cam.persp ? 1 : 0);
      gl.uniform1f(pp.u.u_absD, absD || 0);
      gl.uniform1f(pp.u.u_wppk, wppk);
      gl.uniform1f(pp.u.u_maxCore, maxCore);
      gl.uniform1i(pp.u.u_auraPass, 0);
      const B = camBasis(v3.cam);
      gl.uniform3fv(pp.u.u_fwd, B.f);
      gl.uniform3fv(pp.u.u_lv, [light[0] * B.r[0] + light[1] * B.r[1] + light[2] * B.r[2],
        light[0] * B.u[0] + light[1] * B.u[1] + light[2] * B.u[2],
        -(light[0] * B.f[0] + light[1] * B.f[1] + light[2] * B.f[2])]);
    };
    if (S.pointStyle === 'disc' && v3.progs.disc){
      const pd = v3.progs.disc;
      const B = camBasis(v3.cam);
      const { f } = B;
      const rpx = v3DiscRadiusPx() * v3.dpr;
      gl.useProgram(pd.p);
      gl.uniformMatrix4fv(pd.u.u_mvp, false, mvp);
      gl.uniformMatrix4fv(pd.u.u_view, false, new Float32Array(v3.view));
      gl.uniform1f(pd.u.u_proj22, v3.proj[10]);
      gl.uniform1f(pd.u.u_proj32, v3.proj[14]);
      gl.uniform1f(pd.u.u_thickness, 0.075);
      gl.uniform1f(pd.u.u_zexag, S.zExag);
      gl.uniform1f(pd.u.u_zref, v3.zRef);
      gl.uniform1f(pd.u.u_rpx, rpx);
      gl.uniform1f(pd.u.u_wppk, wppk);
      gl.uniform1f(pd.u.u_rWorld, absM / 2);
      gl.uniform3fv(pd.u.u_eye, v3.eye);
      gl.uniform1f(pd.u.u_lift, lift);
      gl.uniform2fv(pd.u.u_clip, clip);
      gl.uniform1i(pd.u.u_persp, v3.cam.persp ? 1 : 0);
      gl.uniform3fv(pd.u.u_fwd, f);
      gl.uniform3fv(pd.u.u_light, [
        light[0] * B.r[0] + light[1] * B.r[1] + light[2] * B.r[2],
        light[0] * B.u[0] + light[1] * B.u[1] + light[2] * B.u[2],
        -(light[0] * B.f[0] + light[1] * B.f[1] + light[2] * B.f[2])
      ]);
      gl.uniform1f(pd.u.u_alpha, alpha);
      gl.uniform1i(pd.u.u_selPass, 0);
      if (P.selCount){
        gl.depthMask(false);
        gl.uniform1i(pd.u.u_selPass, 1);
        gl.bindVertexArray(P.discAuraVao);
        gl.drawElementsInstanced(gl.TRIANGLES, P.discAuraIndexCount, gl.UNSIGNED_SHORT, 0, P.selCount);
        gl.uniform1i(pd.u.u_selPass, 0);
        gl.depthMask(true);
      }
      gl.bindVertexArray(P.discVao);
      gl.uniform1i(pd.u.u_depthOnly, 0);
      layered(() => gl.drawElementsInstanced(gl.TRIANGLES, P.discIndexCount, gl.UNSIGNED_SHORT, 0, P.n), pd.u.u_depthOnly);
    } else {
      setPts(S.pointSize * v3.dpr, absM);
      gl.bindVertexArray(P.vao);
      if (P.selCount){
        gl.depthMask(false);
        gl.uniform1i(pp.u.u_auraPass, 1);
        gl.drawElements(gl.POINTS, P.selCount, gl.UNSIGNED_INT, 0);
        gl.uniform1i(pp.u.u_auraPass, 0);
        gl.depthMask(true);
      }
      gl.uniform1i(pp.u.u_depthOnly, 0);
      layered(() => gl.drawArrays(gl.POINTS, 0, P.n), pp.u.u_depthOnly);
    }
    gl.depthMask(true);
  };
  if (!S.pointsOnTop) drawPts();
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  drawMeshes(true);
  gl.depthMask(true);
  if (S.pointsOnTop) drawPts();
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
  v3DrawOverlay();
  v3PlaceInfo();
}
function lineDisplayColor(hex){
  const [r, g, b] = hexToRgb(hex);
  const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return l > 0.82 ? '#3a3a37' : hex;
}

function v3DepthBuffer(){
  if (!v3.ok) return null;
  const cached = v3.depth;
  if (cached && cached.cam === v3.camVersion && cached.scene === v3SceneVersion) return cached;
  const gl = v3.gl;
  const W = v3.canvas.width, H = v3.canvas.height;
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const rb = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  gl.viewport(0, 0, W, H);
  gl.clearColor(1, 1, 1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  const pd = v3.progs.depth;
  gl.useProgram(pd.p);
  gl.uniformMatrix4fv(pd.u.u_mvp, false, new Float32Array(v3.mvp));
  gl.uniformMatrix4fv(pd.u.u_view, false, new Float32Array(v3.view));
  gl.uniform1f(pd.u.u_zexag, v3.settings.zExag);
  gl.uniform1f(pd.u.u_zref, v3.zRef);
  const nearD = v3.cam.persp ? v3.near : 0, farD = v3.far;
  gl.uniform1f(pd.u.u_near, nearD);
  gl.uniform1f(pd.u.u_far, farD);
  gl.uniform2fv(pd.u.u_clip, v3ClipRange());
  surfaces.forEach(s => s.layers.forEach(L => {
    if (!L.visible || !L.gpu || L.type !== 'mesh') return;
    gl.bindVertexArray(L.gpu.vao);
    if (L.gpu.indexed) gl.drawElements(gl.TRIANGLES, L.gpu.count, gl.UNSIGNED_INT, 0);
    else gl.drawArrays(gl.TRIANGLES, 0, L.gpu.count);
  }));
  const px = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); gl.deleteTexture(tex);
  gl.clearColor(0, 0, 0, 1);
  gl.bindVertexArray(null);
  v3.depth = { cam: v3.camVersion, scene: v3SceneVersion, W, H, px, nearD, farD };
  return v3.depth;
}
function v3MeshAt(p){
  if (!v3.ok) return null;
  const list = [];
  surfaces.forEach(s => s.layers.forEach(L => { if (L.visible && L.gpu && L.type === 'mesh') list.push({ s, L }); }));
  if (!list.length) return null;
  const gl = v3.gl, pp = v3.progs.pickid;
  if (!pp) return null;
  const W = v3.canvas.width, H = v3.canvas.height;
  const px = Math.floor(p.x * v3.dpr), py = H - 1 - Math.floor(p.y * v3.dpr);
  if (px < 0 || py < 0 || px >= W || py >= H) return null;
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const rb = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  gl.viewport(0, 0, W, H);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(px, py, 1, 1);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.useProgram(pp.p);
  gl.uniformMatrix4fv(pp.u.u_mvp, false, new Float32Array(v3.mvp));
  gl.uniform1f(pp.u.u_zexag, v3.settings.zExag);
  gl.uniform1f(pp.u.u_zref, v3.zRef);
  gl.uniform2fv(pp.u.u_clip, v3ClipRange());
  list.forEach((it, i) => {
    const id = i + 1;
    gl.uniform3f(pp.u.u_idc, (id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255);
    gl.bindVertexArray(it.L.gpu.vao);
    if (it.L.gpu.indexed) gl.drawElements(gl.TRIANGLES, it.L.gpu.count, gl.UNSIGNED_INT, 0);
    else gl.drawArrays(gl.TRIANGLES, 0, it.L.gpu.count);
  });
  const out = new Uint8Array(4);
  gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); gl.deleteTexture(tex);
  gl.clearColor(0, 0, 0, 1);
  gl.bindVertexArray(null);
  gl.viewport(0, 0, W, H);
  if (!out[3]) return null;
  const id = out[0] | (out[1] << 8) | (out[2] << 16);
  return list[id - 1] || null;
}
function v3SelectMeshRow(hit, mods){
  const key = 'L:' + hit.L.id;
  if (hit.s.collapsed !== false && hit.s.layers.length > 1 && (hit.s.collapsed != null ? hit.s.collapsed : hit.s.layers.length > 6)) hit.s.collapsed = false;
  if (mods && mods.ctrl){
    if (dlSel.keys.has(key)) dlSel.keys.delete(key); else dlSel.keys.add(key);
  } else dlSel.keys = new Set([key]);
  dlSel.anchor = key;
  const keep = [];
  for (let el = document.getElementById('dataList'); el; el = el.parentElement) if (el.scrollTop) keep.push([el, el.scrollTop]);
  renderDataList();
  keep.forEach(([el, t]) => { el.scrollTop = t; });
}
let v3SceneVersion = 0;
function v3DepthAt(depth, sx, sy){
  const X = Math.round(sx * v3.dpr), Y = depth.H - 1 - Math.round(sy * v3.dpr);
  if (X < 0 || Y < 0 || X >= depth.W || Y >= depth.H) return null;
  const i = (Y * depth.W + X) * 4;
  const p = depth.px;
  if (p[i] === 255 && p[i + 1] === 255 && p[i + 2] === 255 && p[i + 3] === 255) return null;
  const tt = p[i] / 255 + p[i + 1] / 65025 + p[i + 2] / 16581375 + p[i + 3] / 4228250625;
  return depth.nearD + tt * (depth.farD - depth.nearD);
}

function v3FitTo(box, keepAngles){
  if (!box) box = v3.sceneBox;
  if (!box) return;
  const c = v3.cam;
  c.tx = (box.min[0] + box.max[0]) / 2;
  c.ty = (box.min[1] + box.max[1]) / 2;
  c.tz = (box.min[2] + box.max[2]) / 2;
  const r = Math.max(20, Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], (box.max[2] - box.min[2]) * v3.settings.zExag) / 2);
  const fov = deg2rad(c.fov);
  const aspect = v3.w / v3.h;
  const fit = r / Math.sin(Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * aspect)) / 2);
  c.dist = fit * 1.05;
  if (!keepAngles){ c.yaw = 20; c.pitch = 42; }
  v3Render();
}
function v3SetView(kind){
  const presets = { plan: [0, 90], N: [180, 18], S: [0, 18], E: [270, 18], W: [90, 18], iso: [20, 42] };
  const look = { N: [0, 18], S: [180, 18], E: [90, 18], W: [270, 18] };
  const p = look[kind] || presets[kind];
  if (!p) return;
  v3AnimateCam({ yaw: p[0], pitch: p[1] }, 260);
}
