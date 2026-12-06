// GLSL for particles mode. Index 6 of every per-zone uniform array is the background field.
// State textures: state0 = position xyz (x, y in image UV, origin top left; z depth) and
// mode (0 bound, 1 free, 2 returning, 3 gathered or in a gather flight); state1 = velocity
// xyz and age in seconds, except in mode 3: colour UV xy, detail weight, airborne 0..1.
// Behaviour indices follow PARTICLE_BEHAVIORS: 0 hold, 1 curl, 2 explode, 3 vortex,
// 4 gravity, 5 depth, 6 attract, 7 gather.

export const quadVertex = /* glsl */ `
out vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const simFragment = /* glsl */ `
uniform sampler2D uState0;
uniform sampler2D uState1;
uniform sampler2D uHome;
uniform sampler2D uZone;
uniform float uReset;
uniform float uTime;
uniform float uAspect;
uniform float uDrive[7];
uniform float uFront[7];
uniform float uBehavior[7];
uniform float uStrength[7];
uniform float uRelease[7];
uniform float uLife[7];
uniform float uDamping[7];
uniform float uDepth[7];
uniform vec2 uPivot[7];
uniform vec2 uFlow[7];
uniform vec4 uPointer;
uniform float uPressed;
uniform vec3 uMacros;
uniform float uMean;
uniform vec4 uImpulse[12];
uniform sampler2D uGather;
uniform vec4 uFlight[12];
layout(location = 0) out vec4 outState0;
layout(location = 1) out vec4 outState1;
const float DT = 1.0 / 120.0;

// Smooth analytic vector potential; its curl is divergence free, so the flow swirls
// like smoke instead of collapsing into sinks. Time comes only from the tick count.
vec3 potential(vec3 p) {
  return vec3(
    sin(p.y * 2.7 + uTime * 0.31) + 0.5 * sin(p.z * 5.1 + p.x * 3.3 - uTime * 0.47),
    sin(p.z * 2.3 + uTime * 0.27) + 0.5 * sin(p.x * 4.7 + p.y * 3.9 + uTime * 0.41),
    sin(p.x * 2.9 - uTime * 0.36) + 0.5 * sin(p.y * 5.3 - p.z * 4.1 + uTime * 0.33));
}
vec3 curlNoise(vec3 p) {
  const float e = 0.02;
  vec3 dx = vec3(e, 0.0, 0.0), dy = vec3(0.0, e, 0.0), dz = vec3(0.0, 0.0, e);
  vec3 x0 = potential(p - dx), x1 = potential(p + dx);
  vec3 y0 = potential(p - dy), y1 = potential(p + dy);
  vec3 z0 = potential(p - dz), z1 = potential(p + dz);
  return vec3(
    (y1.z - y0.z) - (z1.y - z0.y),
    (z1.x - z0.x) - (x1.z - x0.z),
    (x1.y - x0.y) - (y1.x - y0.x)) / (2.0 * e);
}
vec2 safeDir(vec2 d) { float l = length(d); return l > 1e-5 ? d / l : vec2(1.0, 0.0); }

// Gather flights are closed form in the flight's age, so any tick can be computed directly.
uint hashu(uint x) { x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
float h01(uint x) { return float(hashu(x) >> 8) * 5.9604645e-8; }
float ease5(float s) { return s * s * s * (s * (s * 6.0 - 15.0) + 10.0); }
// f = (age, target, splash, seed * 2 + swarm). Melt: bright grains leave first; swarm: any
// grain at any moment. The hit throws grains outward; they slow, drift on the curl field
// and are drawn in to their new place. Returns the position; e is progress, air the arc.
vec3 fly(vec4 f, vec3 a, vec3 b, float lum, uint id, out float e, out float air) {
  float splash = f.z, dur = 1.7 - 0.8 * splash;
  float m = clamp(f.x / dur, 0.0, 1.0);
  uint seed = uint(f.w + 0.5);
  float swarm = float(seed & 1u);
  float rd = h01(id * 2654435761u + seed);
  float delay = mix(0.65 * (1.0 - lum) + 0.35 * rd, rd, swarm);
  float spread = mix(0.8, 0.55, swarm);
  e = ease5(clamp(m * (1.0 + spread) - delay * spread, 0.0, 1.0));
  air = sin(3.14159265 * e);
  vec3 rv = vec3(h01(id ^ (seed * 3u + 11u)), h01(id * 7u + seed + 5u), h01(id * 13u + seed * 5u + 3u)) * 2.0 - 1.0;
  vec3 p = mix(a, b, e) + rv * air * mix(0.015, 0.06, swarm) * (0.4 + splash);
  float far = h01(id * 29u + seed * 7u + 1u);
  far = 0.1 + 0.9 * far * far;
  float thrown = (1.0 - exp(-m * 9.0)) * (1.0 - e) * splash;
  vec3 dir = normalize(vec3(rv.xy, 0.4 + abs(rv.z)));
  return p + dir * thrown * 0.12 * far + curlNoise(a * 3.0 + rv) * thrown * 0.004;
}

void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 home = texelFetch(uHome, ij, 0);
  vec4 zt = texelFetch(uZone, ij, 0);
  int z = int(zt.r + 0.5) - 1;
  int k = z < 0 ? 6 : z;
  float lum = home.z, hash = home.w;
  vec2 aspect = vec2(uAspect, 1.0);
  vec3 homePos = vec3(home.xy, (lum - 0.5) * (0.02 + 0.14 * uMacros.z) * (0.5 + uDepth[k]));
  if (uReset > 0.5) {
    outState0 = vec4(homePos, 0.0);
    outState1 = vec4(0.0);
    return;
  }
  vec4 s0 = texelFetch(uState0, ij, 0), s1 = texelFetch(uState1, ij, 0);
  vec3 pos = s0.xyz, vel = s1.xyz;
  float mode = s0.w, age = s1.w;
  int behavior = int(uBehavior[k] + 0.5);
  // Gather: grains in flight or in the gathered layout are placed here in closed form;
  // grains at home fall through to the ordinary bound code, so they breathe like the rest.
  vec4 cur = behavior == 7 && z >= 0 && z < 6 ? uFlight[z * 2 + 1] : vec4(-1.0);
  if (mode > 2.5 && cur.x < 0.0) mode = 0.0; // behaviour changed, or panic: back home
  if (cur.x >= 0.0) {
    vec4 prev = uFlight[z * 2];
    vec4 g = texelFetch(uGather, ij, 0);
    uint id = uint(ij.y * textureSize(uHome, 0).x + ij.x);
    vec3 from = cur.y > 0.5 ? homePos : g.xyz, to = cur.y > 0.5 ? g.xyz : homePos;
    vec2 fromUv = from.xy;
    float e, air, ep = 1.0, airp = 0.0;
    if (prev.x >= 0.0) {
      // A new note catches the previous flight where it is, so the cloud never jumps.
      vec3 pa = prev.y > 0.5 ? homePos : g.xyz, pb = prev.y > 0.5 ? g.xyz : homePos;
      from = fly(prev, pa, pb, lum, id, ep, airp);
      fromUv = mix(pa.xy, pb.xy, ep);
    }
    vec3 p = fly(cur, from, to, lum, id, e, air);
    if (cur.y < 0.5 && e >= 1.0) {
      mode = 0.0;
      age = 0.0;
    } else {
      // Gathered grains barely stir, so the drawing stays legible but alive.
      p += curlNoise(p * 4.0 + float(id % 97u)) * 0.0005 * (0.3 + uMacros.y);
      float weight = cur.y > 0.5 ? mix(1.0, g.w, e) : mix(g.w, 1.0, e);
      outState0 = vec4(p, 3.0);
      outState1 = vec4(mix(fromUv, to.xy, e), weight, max(air, airp));
      return;
    }
  }
  float drive = z < 0 ? uMean * 0.35 : uDrive[k];
  float front = z < 0 ? 0.0 : uFront[k];
  // Dissolve front: particles near the front origin release first, mixed with noise.
  float sweep = abs(zt.g - front) / max(front, 1.0 - front);
  float threshold = 0.03 + 0.94 * mix(hash, sweep, 0.55);
  bool holds = behavior == 0 || behavior == 7; // gather answers notes only through flights
  float level = holds ? 0.0 : drive * uRelease[k];
  float energy = 0.35 + uMacros.x * 1.3;
  float strength = uStrength[k];
  float life = uLife[k] * (0.7 + 0.6 * hash);

  if (mode < 0.5) {
    bool released = level > threshold;
    vec3 kick = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      vec4 impulse = uImpulse[i];
      // Only the tick on which the impulse starts releases particles.
      if (holds || impulse.w < 0.0 || impulse.w > 0.5 * DT) continue;
      vec2 d = (home.xy - impulse.xy) * aspect;
      float radius = (0.05 + 0.12 * uMacros.x) * (0.5 + impulse.z);
      if (dot(d, d) < radius * radius * (0.35 + 0.65 * hash)) {
        released = true;
        kick += vec3(safeDir(d) / aspect * (0.25 + 0.5 * hash), (hash - 0.4) * 0.3) * impulse.z * energy;
      }
    }
    if (behavior == 6 && uPressed > 0.5) {
      vec2 d = (uPointer.xy - home.xy) * aspect;
      if (dot(d, d) < 0.01 * (0.4 + hash)) released = true;
    }
    if (released) {
      mode = 1.0;
      age = 0.0;
      pos = homePos;
      vel = curlNoise(homePos * 3.0) * 0.004 + kick;
      if (behavior == 2) {
        vec2 d = safeDir((home.xy - uPivot[k]) * aspect) / aspect;
        vel += vec3(d * (0.2 + 0.6 * hash), (hash - 0.3) * 0.5) * strength * energy;
      }
    } else {
      float breathe = sin(uTime * (1.1 + hash) + hash * 6.2831) * 0.004 * uMacros.y * (0.3 + lum);
      pos = homePos + vec3(0.0, 0.0, breathe + drive * 0.012 * lum);
      vel = vec3(0.0);
      age = min(0.0, age + DT);
    }
  } else if (mode < 1.5) {
    vec3 c = curlNoise(pos * 3.0 + vec3(uFlow[k] * uTime * 0.15, 0.0)) * 0.012;
    vec3 force = vec3(0.0);
    vec2 flow = uFlow[k];
    if (behavior == 1) force = c * 5.0 * strength + vec3(flow, 0.0) * 0.12 * strength;
    else if (behavior == 2) force = c * 1.2;
    else if (behavior == 3) {
      vec2 d = (pos.xy - uPivot[k]) * aspect;
      force = vec3((vec2(-d.y, d.x) * 2.6 - d * 0.9) / aspect, 0.25) * strength + c;
    } else if (behavior == 4) force = vec3(flow, 0.0) * 0.9 * strength + c;
    else if (behavior == 5) force = vec3(0.0, 0.0, (0.4 + lum) * 0.9 * strength) + c * 2.5;
    else if (behavior == 6) {
      vec2 target = uPressed > 0.5 ? uPointer.xy : uPivot[k];
      vec2 d = (target - pos.xy) * aspect;
      force = vec3((d * 4.0 * strength + vec2(-d.y, d.x) * 1.2) / aspect, -pos.z * 2.0);
    }
    force *= energy;
    force += c * 2.0 * uMacros.y;
    vec2 pd = (uPointer.xy - pos.xy) * aspect;
    float influence = exp(-dot(pd, pd) / 0.02);
    force.xy += influence * (uPointer.zw * 0.8 + (uPressed > 0.5 ? pd / aspect * 6.0 : vec2(0.0)));
    for (int i = 0; i < 12; i++) {
      vec4 impulse = uImpulse[i];
      if (impulse.w < 0.0 || impulse.w > 0.6) continue;
      vec2 d = (pos.xy - impulse.xy) * aspect;
      float f = exp(-dot(d, d) / 0.02) * impulse.z * (1.0 - impulse.w / 0.6) * 1.5;
      force.xy += safeDir(d) / aspect * f;
    }
    float drag = 0.5 + uDamping[k] * 2.2;
    vel += force * DT;
    vel *= exp(-drag * DT);
    float speed = length(vel);
    if (speed > 0.9) vel *= 0.9 / speed;
    pos += vel * DT;
    age += DT;
    bool outside = pos.x < -0.6 || pos.y < -0.6 || pos.x > 1.6 || pos.y > 1.6 || abs(pos.z) > 1.5;
    if (age > life || (age > 0.35 && level < threshold - 0.06) || outside) {
      if (behavior == 4) {
        // Fall and respawn: the particle fades back in at home.
        pos = homePos;
        vel = vec3(0.0);
        mode = 0.0;
        age = -0.6;
      } else {
        mode = 2.0;
        age = 0.0;
      }
    }
  } else {
    if (level > threshold + 0.08 && age > 0.2) {
      mode = 1.0;
      age = 0.0;
    } else {
      // Critically damped magnet home, then an exact snap so float drift never accumulates.
      const float stiffness = 42.0;
      vec3 d = homePos - pos;
      vel += (d * stiffness - vel * 2.0 * sqrt(stiffness)) * DT;
      pos += vel * DT;
      age += DT;
      if ((dot(d, d) < 1e-6 && dot(vel, vel) < 1e-4) || age > 2.5) {
        pos = homePos;
        vel = vec3(0.0);
        mode = 0.0;
        age = 0.0;
      }
    }
  }
  outState0 = vec4(pos, mode);
  outState1 = vec4(vel, age);
}`;

const pointCommon = /* glsl */ `
attribute vec2 ref;
uniform sampler2D uState0;
uniform sampler2D uState1;
uniform sampler2D uHome;
uniform sampler2D uZone;
uniform sampler2D uImage;
uniform vec3 uZoneColor[7];
uniform float uZoneDrive[7];
uniform float uLife[7];
varying vec4 vColor;
varying float vSoft;
bool particle(out vec4 s0, out vec4 s1, out vec4 home, out int k) {
  ivec2 ij = ivec2(ref);
  s0 = texelFetch(uState0, ij, 0);
  s1 = texelFetch(uState1, ij, 0);
  home = texelFetch(uHome, ij, 0);
  k = int(texelFetch(uZone, ij, 0).r + 0.5) - 1;
  if (k < 0) k = 6;
  return s0.w > 0.5 && s0.w < 1.5;
}
// A grain in the gathered layout: the photo colour where it now sits, pushed toward full
// brightness so density, not dimness, carries the shading.
vec3 gatheredColor(vec4 s1) {
  vec3 c = texture2D(uImage, vec2(s1.x, 1.0 - s1.y)).rgb;
  float peak = max(c.r, max(c.g, c.b));
  return mix(c, c / max(peak, 0.08), 0.55) * (0.55 + 0.6 * s1.z);
}
vec3 freeColor(vec4 home, vec4 s1, int k, out float alpha) {
  float t = clamp(s1.w / (uLife[k] * 1.3), 0.0, 1.0);
  float speed = length(s1.xyz);
  alpha = 0.6 * (1.0 - t * t);
  vec3 c = texture2D(uImage, vec2(home.x, 1.0 - home.y)).rgb;
  return mix(c, uZoneColor[k], 0.4 * uZoneDrive[k]) * (1.0 + speed * 1.5);
}`;

/** Draws either the bound/returning particles (normal blend) or the free ones (additive). */
export const pointVertex = /* glsl */ `${pointCommon}
uniform float uAspect;
uniform float uSize;
uniform float uFreePass;
void main() {
  vec4 s0, s1, home; int k;
  bool free = particle(s0, s1, home, k);
  bool gathered = s0.w > 2.5;
  if (texelFetch(uZone, ivec2(ref), 0).b < 0.5 || (free || gathered) != (uFreePass > 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float alpha;
  if (gathered) {
    // Airborne grains thin out, so a splash of overlapping grains does not burn to white.
    vColor = vec4(gatheredColor(s1), 0.6 * (1.0 - 0.6 * s1.w));
  } else if (free) {
    vColor = vec4(freeColor(home, s1, k, alpha), 0.0);
    vColor.a = alpha;
  } else {
    alpha = s0.w > 1.5 ? clamp(0.35 + s1.w * 2.0, 0.0, 1.0) : clamp(1.0 + s1.w / 0.6, 0.0, 1.0);
    vColor = vec4(texture2D(uImage, vec2(home.x, 1.0 - home.y)).rgb, alpha);
  }
  vSoft = free || gathered ? 1.0 : 0.0;
  vec3 world = vec3((s0.x - 0.5) * 2.0 * uAspect, (0.5 - s0.y) * 2.0, s0.z * 2.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
  gl_PointSize = gathered
    ? uSize * (0.9 + 1.1 * s1.z) * (1.0 + 0.3 * s1.w)
    : free ? uSize * (0.6 + 0.9 * home.z) * (1.0 + length(s1.xyz)) : uSize * 1.45;
}`;

export const pointFragment = /* glsl */ `
varying vec4 vColor;
varying float vSoft;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float m = vSoft > 0.5 ? 1.0 - smoothstep(0.1, 0.5, r) : 1.0;
  if (m <= 0.0) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * m);
  #include <colorspace_fragment>
}`;

/** Splats free particles into the fixed-resolution trail buffer (image space, flat). */
export const trailSplatVertex = /* glsl */ `${pointCommon}
uniform float uSize;
void main() {
  vec4 s0, s1, home; int k;
  bool free = particle(s0, s1, home, k);
  // Gather grains leave streaks only while they are in the air.
  bool flying = s0.w > 2.5 && s1.w > 0.05;
  if (!(free || flying) || texelFetch(uZone, ivec2(ref), 0).b < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float alpha;
  if (flying) vColor = vec4(gatheredColor(s1) * 0.3 * s1.w, 1.0);
  else {
    vColor = vec4(freeColor(home, s1, k, alpha) * 0.3, 1.0);
    vColor.rgb *= alpha;
  }
  vSoft = 1.0;
  gl_Position = vec4(s0.x * 2.0 - 1.0, 1.0 - s0.y * 2.0, 0.0, 1.0);
  gl_PointSize = uSize;
}`;

export const trailSplatFragment = /* glsl */ `
varying vec4 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;
  gl_FragColor = vec4(vColor.rgb * (1.0 - smoothstep(0.15, 0.5, r)), 1.0);
}`;

export const trailDecayFragment = /* glsl */ `
uniform sampler2D uPrevious;
uniform float uPersistence;
uniform vec2 uDrift;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(uPrevious, vUv - uDrift) * uPersistence; }`;

export const trailCompositeVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const trailCompositeFragment = /* glsl */ `
uniform sampler2D uTrail;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(uTrail, vUv).rgb, 1.0);
  #include <colorspace_fragment>
}`;
