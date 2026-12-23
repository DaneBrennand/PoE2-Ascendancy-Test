// Atmosphere, sky, moon, stars and volumetric clouds, with a full time-of-day (user 23 Dec 12:51: "a proper atmosphere
// ... Rayleigh scattering, a real moon with a detailed texture and light, clouds with silver linings that slowly move,
// cloud shadows ... controls to change the day phase").
//
// Sky: Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique" (EGSR 2020):
//   - transmittance LUT (256x64) and multiple-scattering LUT (32x32), built once at load
//   - sky-view LUT (192x108, non-linear in elevation for horizon detail), rebuilt every frame for BOTH light sources
//     (sun and moon), Rayleigh + Mie (Cornette-Shanks) + ozone absorption, earth-curved, ground-bounce in the MS term
// Moon: the near side from NASA SVS's CGI Moon Kit (LROC colour + LOLA relief, tools/build_moon.py), lit by the real sun
//   direction (so the phase follows the sun / moon elongation), Lommel-Seeliger lunar photometry (the full moon is flat,
//   not a shaded ball), earthshine on the dark limb, through the atmosphere's transmittance; drawn ~3x its true size.
// Stars: a procedural field with a magnitude distribution and colour temperatures, the Milky Way band with dust lanes,
//   both turning about the celestial pole with the time of day, scintillating near the horizon, hidden by daylight.
// Clouds: a raymarched cumulus / stratocumulus layer (1.6-3.8 km) after Schneider (Nubis, Horizon Zero Dawn) and Bauer
//   (RDR2, SIGGRAPH 2019): Perlin-Worley shapes eroded by Worley detail (tools/build_cloud_noise.py), a coverage field
//   drifting on the wind, Beer-Lambert + powder, dual-lobe Henyey-Greenstein (the silver lining toward the moon / sun),
//   Wrenninge multiple-scattering octaves, sky-lit ambient; quarter resolution, jittered, temporally accumulated, and
//   faded into the atmosphere with distance. Their shadow falls on the world through the moon / sun light term (the
//   contact-shadow mask, sscs.js: CLOUD_SHADOW_GLSL).
// Time of day drives everything: sun and moon positions (latitude 38 N; the moon lags the sun by its elongation = the
// phase), the key light (sun by day, moon by night) and its colour through the atmosphere, the image-based lighting
// (the sky rendered to an environment map), the exposure and the fog colour. Controls: photo mode (Esc) "ATMOSPHERE".
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const SKY_DEFAULTS_C = 0.5;
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const RG = 6360, RT = 6460, CAM_H = 0.25;   // km: ground, top of the atmosphere, the eye's altitude
export const ATMO_GLSL = /* glsl */`
  const float Rg = 6360.0, Rt = 6460.0, PI = 3.14159265;
  const vec3 RAY_S = vec3(5.802, 13.558, 33.1) * 1e-3;
  const float MIE_S = 3.996e-3, MIE_E = 4.40e-3;
  const vec3 OZO_A = vec3(0.650, 1.881, 0.085) * 1e-3;
  float rayD(float h){ return exp(-h / 8.0); }
  float mieD(float h){ return exp(-h / 1.2); }
  float ozoD(float h){ return max(0.0, 1.0 - abs(h - 25.0) / 15.0); }
  vec3 extinction(float h){ return RAY_S * rayD(h) + MIE_E * mieD(h) + OZO_A * ozoD(h); }
  // distance along rd to the sphere of radius R (ro inside or outside); -1 = miss
  float sphereFar(vec3 ro, vec3 rd, float R){ float b = dot(ro, rd), c = dot(ro, ro) - R * R, d = b * b - c; if (d < 0.0) return -1.0; return -b + sqrt(d); }
  float sphereNear(vec3 ro, vec3 rd, float R){ float b = dot(ro, rd), c = dot(ro, ro) - R * R, d = b * b - c; if (d < 0.0) return -1.0; float t = -b - sqrt(d); return t; }
  vec2 transUV(float r, float mu){
    float H = sqrt(Rt * Rt - Rg * Rg), rho = sqrt(max(0.0, r * r - Rg * Rg));
    float disc = r * r * (mu * mu - 1.0) + Rt * Rt, d = max(0.0, -r * mu + sqrt(max(disc, 0.0)));
    float dmin = Rt - r, dmax = rho + H;
    return vec2((d - dmin) / max(dmax - dmin, 1e-4), rho / H); }
  float rayleighPhase(float c){ return 3.0 / (16.0 * PI) * (1.0 + c * c); }
  float miePhase(float c){ const float g = 0.8; float g2 = g * g; return 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(max(1e-4, 1.0 + g2 - 2.0 * g * c), 1.5)); }
  // sky-view LUT parameterisation: u = azimuth, v = elevation, squashed toward the horizon
  vec3 svDir(vec2 uv){ float az = uv.x * 2.0 * PI; float s = uv.y * 2.0 - 1.0; float el = sign(s) * s * s * 0.5 * PI; return vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el)); }
  vec2 svUV(vec3 d){ float el = asin(clamp(d.y, -1.0, 1.0)); float az = atan(d.x, d.z); if (az < 0.0) az += 2.0 * PI;
    return vec2(az / (2.0 * PI), 0.5 + 0.5 * sign(el) * sqrt(abs(el) / (0.5 * PI))); }`;

const TRANS_FS = ATMO_GLSL + /* glsl */`
  varying vec2 vUv;
  void main(){
    float H = sqrt(Rt * Rt - Rg * Rg), rho = H * vUv.y, r = sqrt(rho * rho + Rg * Rg);
    float dmin = Rt - r, dmax = rho + H, d = dmin + vUv.x * (dmax - dmin);
    float mu = d == 0.0 ? 1.0 : clamp((H * H - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
    vec3 ro = vec3(0.0, r, 0.0), rd = vec3(sqrt(1.0 - mu * mu), mu, 0.0);
    float tMax = sphereFar(ro, rd, Rt); vec3 od = vec3(0.0); const int N = 40;
    for (int i = 0; i < N; i++) { float t = (float(i) + 0.5) / float(N) * tMax; od += extinction(length(ro + rd * t) - Rg) * (tMax / float(N)); }
    gl_FragColor = vec4(exp(-od), 1.0); }`;

const MS_FS = ATMO_GLSL + /* glsl */`
  uniform sampler2D tTrans; varying vec2 vUv;
  vec3 trans(vec3 p, vec3 d){ float r = length(p); return texture2D(tTrans, transUV(r, dot(p, d) / r)).rgb; }
  void main(){
    float muS = vUv.x * 2.0 - 1.0, r = Rg + 0.01 + vUv.y * (Rt - Rg - 0.02);
    vec3 ro = vec3(0.0, r, 0.0), sd = vec3(sqrt(max(0.0, 1.0 - muS * muS)), muS, 0.0);
    vec3 L2 = vec3(0.0), F = vec3(0.0); const int ND = 8; const int NS = 20;
    for (int i = 0; i < ND; i++) for (int j = 0; j < ND; j++) {
      float ct = 1.0 - 2.0 * (float(i) + 0.5) / float(ND), st = sqrt(1.0 - ct * ct), ph = 2.0 * PI * (float(j) + 0.5) / float(ND);
      vec3 rd = vec3(st * cos(ph), ct, st * sin(ph));
      float tG = sphereNear(ro, rd, Rg), tA = sphereFar(ro, rd, Rt); bool ground = tG > 0.0; float tMax = ground ? tG : tA;
      vec3 T = vec3(1.0), L = vec3(0.0), f = vec3(0.0); float dt = tMax / float(NS);
      for (int k = 0; k < NS; k++) {
        vec3 p = ro + rd * ((float(k) + 0.5) * dt); float h = length(p) - Rg;
        vec3 ss = RAY_S * rayD(h) + MIE_S * mieD(h), se = extinction(h), Ts = exp(-se * dt);
        float sh = sphereNear(p, sd, Rg) > 0.0 ? 0.0 : 1.0;
        vec3 S = ss * trans(p, sd) * sh / (4.0 * PI);
        vec3 Si = (S - S * Ts) / max(se, vec3(1e-6)); L += T * Si;
        vec3 Fi = (ss - ss * Ts) / max(se, vec3(1e-6)); f += T * Fi;
        T *= Ts;
      }
      if (ground) { vec3 p = ro + rd * tG, n = normalize(p); L += T * trans(p, sd) * max(dot(n, sd), 0.0) * 0.3 / PI; }
      L2 += L; F += f;
    }
    L2 /= float(ND * ND); F /= float(ND * ND);
    gl_FragColor = vec4(L2 / max(1.0 - F, vec3(1e-3)), 1.0); }`;

// sky-view: in-scattered radiance from both lights (E = their illuminance at the top of the atmosphere, in scene units)
const SKYVIEW_FS = ATMO_GLSL + /* glsl */`
  uniform sampler2D tTrans, tMS; uniform vec3 uSunDir, uMoonDir, uSunE, uMoonE; varying vec2 vUv;
  vec3 trans(vec3 p, vec3 d){ float r = length(p); return texture2D(tTrans, transUV(r, dot(p, d) / r)).rgb; }
  vec3 ms(vec3 p, vec3 d){ float r = length(p); return texture2D(tMS, vec2(dot(p, d) / r * 0.5 + 0.5, (r - Rg) / (Rt - Rg))).rgb; }
  void main(){
    vec3 rd = svDir(vUv), ro = vec3(0.0, Rg + ${CAM_H.toFixed(3)}, 0.0);
    float tG = sphereNear(ro, rd, Rg), tA = sphereFar(ro, rd, Rt); float tMax = tG > 0.0 ? tG : tA; tMax = min(tMax, 400.0);
    const int N = 32; vec3 T = vec3(1.0), L = vec3(0.0);
    float cs = dot(rd, uSunDir), cm = dot(rd, uMoonDir);
    float pRs = rayleighPhase(cs), pMs = miePhase(cs), pRm = rayleighPhase(cm), pMm = miePhase(cm);
    float tPrev = 0.0;
    for (int i = 0; i < N; i++) {
      float t = tMax * pow((float(i) + 0.3) / float(N), 2.0); float dt = t - tPrev; tPrev = t;
      vec3 p = ro + rd * t; float h = length(p) - Rg;
      vec3 rs = RAY_S * rayD(h); float msc = MIE_S * mieD(h); vec3 se = extinction(h), Ts = exp(-se * dt);
      float shS = sphereNear(p, uSunDir, Rg) > 0.0 ? 0.0 : 1.0, shM = sphereNear(p, uMoonDir, Rg) > 0.0 ? 0.0 : 1.0;
      vec3 S = uSunE * (trans(p, uSunDir) * shS * (rs * pRs + msc * pMs) + ms(p, uSunDir) * (rs + msc))
             + uMoonE * (trans(p, uMoonDir) * shM * (rs * pRm + msc * pMm) + ms(p, uMoonDir) * (rs + msc));
      L += T * (S - S * Ts) / max(se, vec3(1e-6)); T *= Ts;
    }
    gl_FragColor = vec4(L, 1.0); }`;

// ---- clouds ---------------------------------------------------------------------------------------------------------
// shared by the cloud march, the sky's cloud shadow and the contact-shadow pass (sscs.js): positions in km, y = altitude
export const CLOUD_GLSL = /* glsl */`
  uniform highp sampler3D tCloudShape, tCloudDetail; uniform vec3 uCloudWind; uniform float uCloudCov, uCloudDens;
  const float CB = 1.9, CT = 3.0;   // cloud layer: base / top altitude (km)
  float cRemap(float v, float a, float b, float c, float d){ return c + (v - a) / (b - a) * (d - c); }
  // (perf) explicit LOD 0 (the noise volumes have no mips, so the same texels): implicit-derivative fetches inside the
  // march's loops make the D3D compiler flatten its branches - every texel ran the whole march, sky or not
  float cloudCoverage(vec2 xz){ vec2 q = xz + uCloudWind.xz;
    float c = textureLod(tCloudShape, vec3(q * 0.032, 0.37), 0.0).g * 0.6 + textureLod(tCloudShape, vec3(q * 0.09 + 0.3, 0.71), 0.0).b * 0.4;
    return smoothstep(0.62 - 0.5 * uCloudCov, 0.78 - 0.4 * uCloudCov, c); }
  float cloudDensity(vec3 p, bool detail){   // p: km, xz around the eye, y = altitude
    float hf = (p.y - CB) / (CT - CB); if (hf <= 0.0 || hf >= 1.0) return 0.0;
    float cov = cloudCoverage(p.xz); if (cov <= 0.001) return 0.0;
    float prof = smoothstep(0.0, 0.18, hf) * smoothstep(1.0, 0.35, hf);   // (13:15) soft, thin, smeared layers
    vec3 q = p + uCloudWind + vec3(0.0, 0.0, hf * 0.6);   // tops sheared downwind
    // (13:54) larger forms, stretched hard along the wind: long smeared veils, not heaps
    vec3 qs = vec3(q.x * 0.045 + q.z * 0.02, q.y * 0.22, q.z * 0.16 - q.x * 0.018);
    vec4 s = textureLod(tCloudShape, qs, 0.0);
    float fb = s.g * 0.625 + s.b * 0.25 + s.a * 0.125;
    float base = cRemap(s.r, fb - 1.0, 1.0, 0.0, 1.0);
    base = clamp(cRemap(base * prof, 1.0 - cov * 0.8, 1.0, 0.0, 1.0), 0.0, 1.0) * cov;
    if (detail && base > 0.0) {
      // (13:54) inverted Worley erosion at every height, sampled in streaks along the wind: torn, fibrous wisps
      // instead of billowed cotton-ball tops
      vec3 d = textureLod(tCloudDetail, vec3(q.x * 0.5, q.y * 2.5, q.z * 2.6) + vec3(0.0, uCloudWind.y * 4.0, 0.0), 0.0).rgb;
      float df = 1.0 - (d.r * 0.625 + d.g * 0.25 + d.b * 0.125);
      base = clamp(cRemap(base, df * 0.85, 1.0, 0.0, 1.0), 0.0, 1.0); }
    return pow(base, 1.6) * uCloudDens; }
  // the cloud layer's shadow on the ground at world position w (metres), light direction L (toward the light)
  // (user 13:49) art-directed so the shadows read on a 200 m map: the cloud field sampled at ~6x its sky scale,
  // projected along the moonlight, so soft-edged patches of shade drift across the ground at a walking pace
  float cloudShadow(vec3 w, vec3 L){
    if (L.y < 0.02) return 1.0;
    vec2 g = (w.xz + L.xz / L.y * 60.0) * 0.0065;
    float c = cloudCoverage(g);
    float s = textureLod(tCloudShape, vec3(g * 0.9 + uCloudWind.xz * 0.5, 0.5), 0.0).r;
    float occ = smoothstep(0.15, 0.85, c * (0.55 + 0.6 * s));
    return 1.0 - 0.85 * occ; }`;

const CLOUD_FS = ATMO_GLSL + CLOUD_GLSL + /* glsl */`
  uniform sampler2D tHist, tSkyView, tSceneDepth; uniform float uDepthOn; uniform mat4 uInvPV, uPrevPV; uniform vec3 uLightDir, uLightE, uAmbTop, uAmbBot, uSunDir; uniform float uFrame, uHistOK, uScale;
  varying vec2 vUv;
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float hg(float c, float g){ float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1e-4, 1.0 + g2 - 2.0 * g * c), 1.5)); }
  void main(){
    vec4 c = uInvPV * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(c.xyz / c.w);
    vec4 cur = vec4(0.0, 0.0, 0.0, 1.0);
    // (perf) where the world covers this whole cloud texel (all four corners of its footprint have geometry in this
    // frame's depth prepass), there is no sky to see: skip the march
    bool covered = false;
    if (uDepthOn > 0.5) { vec2 px = 0.5 / vec2(textureSize(tHist, 0));
      covered = texture2D(tSceneDepth, vUv + vec2(-px.x, -px.y)).r < 0.99999 && texture2D(tSceneDepth, vUv + vec2(px.x, -px.y)).r < 0.99999
             && texture2D(tSceneDepth, vUv + vec2(-px.x, px.y)).r < 0.99999 && texture2D(tSceneDepth, vUv + vec2(px.x, px.y)).r < 0.99999; }
    if (rd.y > -0.01 && !covered) {
      // flat-earth slab in km around the eye, with the earth's curvature folded into the altitude (rays toward the
      // horizon rise through the layer the way they do over a sphere)
      vec3 ro = vec3(0.0, ${CAM_H.toFixed(3)}, 0.0);
      vec3 E = vec3(0.0, Rg + ${CAM_H.toFixed(3)}, 0.0);
      float t0 = sphereFar(E, rd, Rg + CB), t1 = sphereFar(E, rd, Rg + CT);
      float far = 90.0; t1 = min(t1, t0 + 22.0);
      if (t0 < far) {
        const int N = 40; float dt = (t1 - t0) / float(N), j = ign(gl_FragCoord.xy + uFrame * 5.588);
        vec3 T = vec3(1.0); vec3 scat = vec3(0.0); float cosT = dot(rd, uLightDir);
        float ph0 = mix(hg(cosT, 0.85), hg(cosT, -0.25), 0.2) + 0.6 * hg(cosT, 0.97), ph1 = mix(hg(cosT, 0.45), hg(cosT, -0.15), 0.3), ph2 = 1.0 / (4.0 * PI);
        float tt = t0 + dt * j;
        for (int i = 0; i < N; i++) {
          vec3 pe = E + rd * tt; float alt = length(pe) - Rg; vec3 p = vec3(pe.x, alt, pe.z);
          float d = cloudDensity(p, true);
          if (d > 0.002) {
            // toward the light: 6 growing steps
            float od = 0.0, ls = 0.08; vec3 lp = p;
            for (int k = 0; k < 5; k++) { lp += uLightDir * ls; od += cloudDensity(lp, false) * ls; ls *= 1.9; }
            // (13:54) thin, translucent veils
            float sig = d * 11.0;   // extinction per km
            float powder = 1.0 - exp(-d * 6.0);
            // (13:54) the silver lining toward the moon stays; the side away from the moon stays dim (less
            // isotropic multiple scattering, no powder boost)
            vec3 Ld = uLightE * (exp(-od * 28.0) * ph0 + 0.22 * exp(-od * 28.0 * 0.35) * ph1 + 0.06 * exp(-od * 28.0 * 0.12) * ph2) * mix(1.0, powder * 1.4, 0.4);
            float hf = clamp((alt - CB) / (CT - CB), 0.0, 1.0);
            vec3 La = mix(uAmbBot, uAmbTop, hf * hf) * (0.35 + 0.65 * hf);   // darker bases
            vec3 S = (Ld + La) * sig;   // single albedo ~1
            float Ts = exp(-sig * dt);
            scat += T * (S - S * Ts) / sig; T *= Ts;
            if (T.r < 0.01) break;
          }
          tt += dt;
        }
        // into the haze with distance: far clouds take the atmosphere's colour and thin out (aerial perspective)
        float fade = exp(-max(t0 - 6.0, 0.0) / 34.0);
        vec3 haze = textureLod(tSkyView, svUV(rd), 0.0).rgb * uScale;
        float a = 1.0 - (T.r + T.g + T.b) / 3.0;
        scat = mix(haze * a, scat, fade); a *= mix(0.6, 1.0, fade);
        cur = vec4(scat, 1.0 - a);
      }
    }
    // temporal accumulation: clouds sit at infinity, so the history is found by direction alone
    // (14:01 ghosting fix) a texel the world covers is marked invalid (alpha 2) instead of keeping a stale history:
    // when a moving character / the boss uncovers it, it starts fresh rather than blending in what was there seconds
    // ago (that was the ghost trail around objects moving against the sky). The dome skips invalid texels.
    if (covered) { gl_FragColor = vec4(0.0, 0.0, 0.0, 2.0); return; }
    if (uHistOK > 0.5) {
      vec4 pc = uPrevPV * vec4(rd, 0.0); vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
      if (pc.w > 0.0 && puv.x > 0.0 && puv.y > 0.0 && puv.x < 1.0 && puv.y < 1.0) {
        // nearest history texel (no bilinear mixing with an invalid neighbour); rejected if it was under the world
        vec4 h = texelFetch(tHist, ivec2(puv * vec2(textureSize(tHist, 0))), 0);
        if (h.a < 1.5) cur = mix(h, cur, 0.12); }
    }
    gl_FragColor = cur; }`;

// ---- the sky dome --------------------------------------------------------------------------------------------------
const DOME_VS = 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 0.0)).xyz; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }';
const DOME_FS = ATMO_GLSL + /* glsl */`
  uniform sampler2D tSkyView, tTrans, tClouds, tMoonA, tMoonN; uniform vec3 uSunDir, uMoonDir, uSunE, uMoonE, uMoonLit; uniform vec2 uRes;
  uniform vec3 uTintH, uTintM, uTintZ, uTintV, uKeyDir, uKeyE; uniform vec2 uWind2; uniform float uCirrus; uniform float uStyle, uSkySat, uScale, uTime, uSidereal, uStars, uEnv, uMoonR, uSunR, uCloudOn; uniform mat3 uCelest;
  varying vec3 vP;
  float h31(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 bb(float t){ // star colour temperature (approx. blackbody, normalised)
    t = clamp(t, 2500.0, 25000.0) / 100.0; vec3 c;
    c.r = t <= 66.0 ? 1.0 : clamp(1.29293618 * pow(t - 60.0, -0.1332047592), 0.0, 1.0);
    c.g = t <= 66.0 ? clamp(0.39008157 * log(t) - 0.63184144, 0.0, 1.0) : clamp(1.12989086 * pow(t - 60.0, -0.0755148492), 0.0, 1.0);
    c.b = t >= 66.0 ? 1.0 : t <= 19.0 ? 0.0 : clamp(0.54320678 * log(t - 10.0) - 1.19625408, 0.0, 1.0); return c; }
  vec3 starLayer(vec3 d, float scale, float dens, float bright){
    vec3 p = d * scale, i = floor(p), f = p - i; vec3 acc = vec3(0.0);
    vec3 h = h33(i); if (h.x > dens) return acc;
    vec3 sp = 0.25 + 0.5 * h33(i + 7.1);
    float r = length(f - sp); float px = max(fwidth(p.x) + fwidth(p.y), 1e-4) * 0.6;
    float m = exp(-r * r / (px * px)) ;
    float mag = pow(h.y, 9.0) * 3.0 + pow(h.y, 2.5) * 0.25;   // few bright, many faint
    return bb(mix(3200.0, 12000.0, h.z * h.z)) * m * mag * bright; }
  void main(){
    vec3 d = normalize(vP);
    vec3 col = texture2D(tSkyView, svUV(d)).rgb * uScale;
    { float l0 = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(vec3(l0), col, uSkySat); }   // (user 13:05) a desaturated, bleak sky
    // (user 13:15) a FromSoftware-style fantasy sky: the physical brightness kept, re-coloured along a muted ramp -
    // dusty amber / olive at the horizon, ashen teal-grey through the middle, slate violet overhead - with slow, broad
    // shifts of tone drifting across the dome
    vec3 ramp = mix(uTintH, uTintM, smoothstep(-0.02, 0.3, d.y)); ramp = mix(ramp, uTintZ, smoothstep(0.3, 0.95, d.y));
    { float nv = vn(d * 1.7 + vec3(uTime * 0.0015, 0.0, -uTime * 0.001)) * 0.6 + vn(d * 4.1 + 7.0) * 0.4; ramp *= mix(vec3(1.0), uTintV, smoothstep(0.3, 0.75, nv)); }
    ramp /= max(dot(ramp, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
    { float l1 = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(col, l1 * ramp, uStyle); }
    float view = d.y;
    vec3 Tv = texture2D(tTrans, transUV(Rg + ${CAM_H.toFixed(3)}, max(d.y, 0.0))).rgb;   // along the view to space
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    if (d.y > -0.02) {
      // stars + Milky Way (celestial frame: turns with the time of night), drowned by a bright sky
      vec3 cd = uCelest * d;
      float vis = clamp(1.0 - lum * 24.0, 0.0, 1.0) * uStars * smoothstep(-0.02, 0.08, d.y);
      if (vis > 0.0) {
        float mw = exp(-pow(cd.y / 0.16, 2.0));
        float neb = vn(cd * 6.0) * 0.5 + vn(cd * 13.0) * 0.3 + vn(cd * 29.0) * 0.2;
        float dust = smoothstep(0.45, 0.75, vn(cd * 9.0 + 3.0) * 0.6 + vn(cd * 21.0) * 0.4);
        vec3 band = mix(vec3(0.75, 0.8, 1.0), vec3(1.0, 0.88, 0.75), smoothstep(0.2, 0.8, vn(cd * 3.0))) * mw * pow(neb, 2.0) * (1.0 - 0.75 * dust * mw) * 0.012;
        vec3 st = starLayer(cd, 220.0, 0.32 + 0.25 * mw, 0.06) + starLayer(cd, 520.0, 0.18 + 0.4 * mw, 0.018);
        float tw = 1.0 - (1.0 - smoothstep(0.0, 0.5, d.y)) * 0.6 * (0.5 + 0.5 * sin(uTime * 13.0 + dot(floor(cd * 220.0), vec3(12.9, 78.2, 37.7))));
        col += (st * tw + band) * Tv * vis;
      }
      // the sun: limb-darkened disc
      float cs = dot(d, uSunDir);
      if (cs > cos(uSunR) && uEnv < 0.5) { float r = acos(min(cs, 1.0)) / uSunR; float mu = sqrt(max(0.0, 1.0 - r * r));
        col += uSunE * Tv * (1.0 - 0.6 * (1.0 - mu)) * 2.4e3 * smoothstep(1.0, 0.92, r); }
      // the moon: near-side albedo + relief, lit by the sun (phase), earthshine on the night side
      vec3 mr = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0))), mu = cross(mr, uMoonDir);
      float cm = dot(d, uMoonDir);
      if (cm > cos(uMoonR * 1.08)) {
        vec2 q = vec2(dot(d, mr), dot(d, mu)) / tan(uMoonR);
        float rr = length(q);
        if (rr < 1.0) {
          vec2 tuv = q * 0.5 + 0.5; tuv.y = 1.0 - tuv.y;
          vec4 A = texture2D(tMoonA, tuv); vec3 N = texture2D(tMoonN, tuv).rgb * 2.0 - 1.0;
          vec3 Lm = vec3(dot(uSunDir, mr), dot(uSunDir, mu), dot(uSunDir, -uMoonDir));
          float m0 = max(dot(N, Lm), 0.0), m1 = max(N.z, 0.05);
          float ls = m0 / (m0 + m1);                                      // Lommel-Seeliger
          float earth = 0.012 * smoothstep(0.2, -0.3, dot(Lm, vec3(0.0, 0.0, 1.0)));   // earthshine (strongest at a crescent)
          vec3 alb = pow(A.rgb, vec3(2.2)); alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, 0.15) * vec3(0.95, 0.98, 1.04);   // silver   // a cool, pale moon (the LROC colour reads yellow)
          vec3 mc = alb * (uMoonLit * ls * 2.0 + uMoonLit * earth) * Tv;
          float edge = smoothstep(1.0, 0.985, rr);
          col = mix(col, col * 0.15 + mc, edge * A.a * (uEnv > 0.5 ? 0.0 : 1.0));
        }
      }
      // (13:15) the moon's ethereal glow: a tight white corona and a wide pale aureole (scattering in thin haze / ice)
      { float a = acos(clamp(cm, -1.0, 1.0)); float lit = dot(uMoonLit, vec3(0.333));
        col += vec3(0.82, 0.88, 1.0) * lit * (exp(-max(a - uMoonR, 0.0) / (uMoonR * 0.6)) * 0.7 + exp(-a / 0.1) * 0.09 + exp(-a / 0.4) * 0.02) * Tv * (1.0 - uEnv); }
    } else {
      col *= 1.0;   // below the horizon: the atmosphere over the ground (the map hides most of it)
    }
    // (13:15) high, thin wisps (cirrus / altostratus veils) above the volumetric layer: a domain-warped streak field on
    // a plane ~8 km up, smeared along the wind, lit by the moon / sun with a strong forward glow (their silver edges)
    if (d.y > 0.0 && uEnv < 0.5 && uCirrus > 0.0) {
      vec2 cp = d.xz / (d.y + 0.06) * 0.7 + uWind2;
      vec2 wv = vec2(vn(vec3(cp * 0.45, 1.3)), vn(vec3(cp * 0.45 + 5.2, 2.7))) - 0.5;
      vec2 q = cp + wv * 2.4;
      vec2 r = vec2(q.x * 0.82 + q.y * 0.57, -q.x * 0.57 + q.y * 0.82);   // streak axis
      float n = vn(vec3(r.x * 0.35, r.y * 2.6, 3.1)) * 0.55 + vn(vec3(r.x * 0.9, r.y * 6.5, 5.7)) * 0.3 + vn(vec3(r.x * 2.4, r.y * 15.0, 9.3)) * 0.15;
      float a = smoothstep(0.5 - 0.15 * uCirrus, 0.88, n) * smoothstep(0.0, 0.12, d.y) * uCirrus;
      float ck = max(dot(d, uKeyDir), 0.0);
      vec3 lc = uKeyE * (0.06 + 0.45 * pow(ck, 6.0) + 1.6 * pow(ck, 60.0)) * Tv;
      lc = mix(lc, dot(lc, vec3(0.2126, 0.7152, 0.0722)) * ramp, uStyle * 0.6);
      col = mix(col, col * 0.55 + lc, a * 0.8);
    }
    // clouds (screen-space, quarter-res march, sky.js CloudPass)
    // (14:01) manual bilinear over the valid cloud texels only (a texel under the world carries alpha 2)
    if (uCloudOn > 0.5 && uEnv < 0.5) { vec2 cs = vec2(textureSize(tClouds, 0)); vec2 cp = gl_FragCoord.xy / uRes * cs - 0.5;
      ivec2 c0 = ivec2(floor(cp)); vec2 cf = cp - floor(cp); ivec2 cm = ivec2(cs) - 1; vec4 cl = vec4(0.0); float cw = 0.0;
      for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); vec4 t = texelFetch(tClouds, clamp(c0 + o, ivec2(0), cm), 0);
        float w = (o.x == 1 ? cf.x : 1.0 - cf.x) * (o.y == 1 ? cf.y : 1.0 - cf.y) * step(t.a, 1.5); cl += t * w; cw += w; }
      cl = cw > 1e-4 ? cl / cw : vec4(0.0, 0.0, 0.0, 1.0); vec3 cr = mix(cl.rgb, dot(cl.rgb, vec3(0.2126, 0.7152, 0.0722)) * ramp, uStyle * 0.7); col = col * cl.a + cr; }
    // (user 18:06 / 18:10, an in-between) the visible sky a little darker and more contrasted: a contrast curve about a pivot (dim sky and cloud bodies
    // drop, lit cloud edges / the moon hold), then darkened overall. (Not the environment map: lighting stays as set.)
    if (uEnv < 0.5) { float Ls = dot(col, vec3(0.2126, 0.7152, 0.0722)); col *= 0.85 * clamp(pow(max(Ls, 1e-6) / 0.03, 0.18), 0.0, 1.25); }
    gl_FragColor = vec4(col, 1.0); }`;

// ---------------------------------------------------------------------------------------------------------------------
// CPU twin of the transmittance (for the key light's colour) - same atmosphere, 40 steps
const RAY_S = [5.802e-3, 13.558e-3, 33.1e-3], MIE_E = 4.40e-3, OZO = [0.650e-3, 1.881e-3, 0.085e-3];
function transmittanceCPU(h, mu) {
  const r = RG + h, b = r * mu, c = r * r - RT * RT, tMax = -b + Math.sqrt(Math.max(0, b * b - c));
  // ground hit
  const cg = r * r - RG * RG; if (mu < 0 && b * b - cg >= 0) return [0, 0, 0];
  const od = [0, 0, 0]; const N = 40;
  for (let i = 0; i < N; i++) { const t = (i + 0.5) / N * tMax, x = Math.sqrt(1 - mu * mu) * t, y = r + mu * t, hh = Math.hypot(x, y) - RG;
    const rd = Math.exp(-hh / 8), md = Math.exp(-hh / 1.2), oz = Math.max(0, 1 - Math.abs(hh - 25) / 15);
    for (let k = 0; k < 3; k++) od[k] += (RAY_S[k] * rd + MIE_E * md + OZO[k] * oz) * tMax / N; }
  return od.map((o) => Math.exp(-o));
}

const DEG = Math.PI / 180, LAT = 38 * DEG;
// the cloud field's uniforms, shared with the contact-shadow pass (cloud shadows on the world)
export const CLOUD_U = { tCloudShape: { value: null }, tCloudDetail: { value: null }, uCloudWind: { value: new THREE.Vector3() }, uCloudCov: { value: SKY_DEFAULTS_C }, uCloudDens: { value: 1 }, uCloudShadow: { value: 0.6 } };   // the cloud shadow never takes all the light (the moonlit look stays)
// local sky direction (x = east, y = up, z = north) for a body at declination dec and hour angle H
function bodyDir(dec, H) {
  const sinEl = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H);
  const el = Math.asin(THREE.MathUtils.clamp(sinEl, -1, 1));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(LAT) - Math.tan(dec) * Math.cos(LAT));   // from south, positive west
  // south = -z, west = -x
  const ce = Math.cos(el); return new THREE.Vector3(-Math.sin(az) * ce, Math.sin(el), -Math.cos(az) * ce);
}

export const SKY_DEFAULTS = { time: 0.5, phase: 130, clouds: SKY_DEFAULTS_C, wind: 1, moonPhase: 168 };   // 00:30, waxing gibbous, half cover
const SKY_CONTROLS = [
  ['phase', 'Moon phase', 20, 180, 5, (v) => (v < 70 ? 'Crescent' : v < 110 ? 'Quarter' : v < 170 ? 'Gibbous' : 'Full')],
  ['clouds', 'Cloud cover', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'],
  ['wind', 'Wind', 0, 4, 0.1, (v) => v.toFixed(1) + 'x'],
];

export class Sky {
  constructor(renderer, scene, camera, opts) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.o = opts;   // opts: { sun, hemi, focus, rim, defaultMoonDir, fogBase }
    this.s = { ...SKY_DEFAULTS };   // (user 13:24) one authored night - no settings
    const HF = THREE.HalfFloatType;
    const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
    this.transRT = rt(256, 64); this.msRT = rt(32, 32); this.svRT = rt(192, 108, { wrapS: THREE.RepeatWrapping });
    this.svRT.texture.wrapS = THREE.RepeatWrapping;
    this.qTrans = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: TRANS_FS }));
    this.qMS = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: MS_FS, uniforms: { tTrans: { value: this.transRT.texture } } }));
    this.U = { tTrans: { value: this.transRT.texture }, tMS: { value: this.msRT.texture }, tSkyView: { value: this.svRT.texture },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uSunE: { value: new THREE.Vector3() }, uMoonE: { value: new THREE.Vector3() },
      uMoonLit: { value: new THREE.Vector3() }, uScale: { value: 1 }, uSkySat: { value: 0.45 }, uStyle: { value: 0.85 }, uTintH: { value: new THREE.Vector3() }, uTintM: { value: new THREE.Vector3() }, uTintZ: { value: new THREE.Vector3() }, uTintV: { value: new THREE.Vector3(1, 1, 1) }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyE: { value: new THREE.Vector3() }, uWind2: { value: new THREE.Vector2() }, uCirrus: { value: 0.5 }, uTime: { value: 0 }, uStars: { value: 1 }, uEnv: { value: 0 }, uMoonR: { value: 0.0135 }, uSunR: { value: 0.0047 },
      uCelest: { value: new THREE.Matrix3() }, uRes: { value: new THREE.Vector2(1, 1) }, uCloudOn: { value: 1 }, uSidereal: { value: 0 },
      tClouds: { value: null }, tMoonA: { value: null }, tMoonN: { value: null } };
    this.qSV = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: SKYVIEW_FS, uniforms: this.U }));
    // clouds
    this.CU = CLOUD_U; CLOUD_U.uCloudCov.value = this.s.clouds;
    this.cloudsReady = false; this.loadAssets();
    this.cA = rt(4, 4); this.cB = rt(4, 4); this.histOK = 0; this.frame = 0;
    this.cU = { ...this.CU, tHist: { value: null }, tSkyView: this.U.tSkyView, uInvPV: { value: new THREE.Matrix4() }, uPrevPV: { value: new THREE.Matrix4() },
      uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uLightE: { value: new THREE.Vector3() }, uAmbTop: { value: new THREE.Vector3() }, uAmbBot: { value: new THREE.Vector3() },
      uSunDir: this.U.uSunDir, tSceneDepth: { value: null }, uDepthOn: { value: 0 }, uFrame: { value: 0 }, uHistOK: { value: 0 }, uScale: this.U.uScale };
    this.qCloud = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: CLOUD_FS, uniforms: this.cU }));
    // the dome
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      vertexShader: DOME_VS, fragmentShader: DOME_FS, uniforms: this.U }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 1e6;   // (perf) after all opaque geometry: only uncovered pixels run the sky shader
    scene.add(this.dome);
    this.U.tClouds.value = this.cB.texture;
    // env map: the dome alone (no clouds / discs), re-rendered when the time changes
    this.envScene = new THREE.Scene(); this.envDome = new THREE.Mesh(this.dome.geometry, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: DOME_VS, fragmentShader: DOME_FS,
      uniforms: { ...this.U, uEnv: { value: 1 } } })); this.envScene.add(this.envDome);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envRT = null; this.envKey = ''; this.envT = 0;
    // the world's north: rotate the local sky so the default moon lies along the old moonlight direction
    const d0 = this.localDirs(SKY_DEFAULTS.time, SKY_DEFAULTS.phase).moon, d1 = opts.defaultMoonDir.clone().normalize();
    this.yaw = Math.atan2(d1.x, d1.z) - Math.atan2(d0.x, d0.z);
    this.wind = new THREE.Vector3(); this.t = 0; this.dirty = true;
    this.sunDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3(); this.keyDir = new THREE.Vector3();
    this.tM0 = Math.max(0.05, transmittanceCPU(CAM_H, Math.max(0.02, d1.y))[1]);   // the old moonlight was set at this altitude
    this.build();
  }
  loadAssets() {
    const vol = (url, n) => fetch(url).then((r) => r.arrayBuffer()).then((b) => { const t = new THREE.Data3DTexture(new Uint8Array(b), n, n, n);
      t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; });
    Promise.all([vol('assets/sky/cloud_shape.bin', 64), vol('assets/sky/cloud_detail.bin', 32)]).then(([a, b]) => {
      this.CU.tCloudShape.value = a; this.CU.tCloudDetail.value = b; this.renderer.initTexture(a); this.renderer.initTexture(b); this.cloudsReady = true; }).catch((e) => console.warn('cloud noise', e));
    const L = new THREE.TextureLoader();
    L.load('assets/sky/moon_albedo.webp', (t) => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; this.U.tMoonA.value = t; this.renderer.initTexture(t); });
    L.load('assets/sky/moon_normal.webp', (t) => { t.colorSpace = THREE.NoColorSpace; this.U.tMoonN.value = t; this.renderer.initTexture(t); });
    // placeholders so every sampler is bound from the first frame (no recompiles when the real ones arrive)
    const blank3 = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); blank3.needsUpdate = true;
    this.CU.tCloudShape.value = blank3; this.CU.tCloudDetail.value = blank3;
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
    this.U.tMoonA.value = blank; this.U.tMoonN.value = blank;
  }
  // the LUTs that never change
  build() {
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.transRT); this.qTrans.render(r);
    r.setRenderTarget(this.msRT); this.qMS.render(r);
    r.setRenderTarget(prev);
  }
  localDirs(time, phase) {
    const H = (time - 12) / 24 * 2 * Math.PI;
    const sun = bodyDir(15 * DEG, H);
    const moon = bodyDir(-5 * DEG, H - phase * DEG);   // the moon lags the sun by its elongation
    return { sun, moon };
  }
  set(o) { Object.assign(this.s, o); this.dirty = true; }   // (tests only)
  reset() { this.set({ ...SKY_DEFAULTS }); }
  // per frame: dirs, light rig, LUT, clouds. dt in real seconds (the sky moves even in photo mode)
  update(dt) {
    const S = this.s, U = this.U, o = this.o;
    this.t += dt; U.uTime.value = this.t;
    // (perf) everything but the drifting wind is fixed: compute it once (and when a test changes a setting)
    if (this._done && !this.dirty) { this.wind.x += dt * 0.006 * S.wind; this.wind.z += dt * 0.0035 * S.wind; this.wind.y += dt * 0.002 * S.wind;
      this.CU.uCloudWind.value.copy(this.wind); U.uWind2.value.set(this.wind.x * 0.25, this.wind.z * 0.25); if (o.sun) { o.sun.color.copy(this._sunC); o.sun.intensity = this._sunI; } return; }
    this._done = true;
    // (user 13:22) a purpose-built MIDNIGHT sky: the hour is fixed (the moon stands where the old moonlight came from);
    // the scene's own night lighting (main.js LIGHTING) is left exactly as it was - the sky only adds to it
    // the moon holds its place (the light and shadows never move); the phase sets where the (hidden) sun lights it from
    const { moon } = this.localDirs(SKY_DEFAULTS.time, SKY_DEFAULTS.phase);
    const rot = (v) => v.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    this.moonDir.copy(rot(moon));
    { const ax = new THREE.Vector3().crossVectors(this.moonDir, new THREE.Vector3(0, 1, 0)).normalize(); this.sunDir.copy(this.moonDir).applyAxisAngle(ax, -S.moonPhase * DEG); }   // a near-full, silvery moon
    U.uSunDir.value.copy(this.sunDir); U.uMoonDir.value.copy(this.moonDir);
    // celestial frame: stars turn about the pole (north, elevated by the latitude) with the hour
    { const ang = (SKY_DEFAULTS.time / 24) * 2 * Math.PI + this.t * 0.00002, pole = rot(new THREE.Vector3(0, Math.sin(LAT), Math.cos(LAT)));
      const q = new THREE.Quaternion().setFromAxisAngle(pole, -ang); U.uCelest.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q)); }
    // light levels (scene units): the sun is ~6x the old moonlight; the moon follows its phase (illuminated fraction^1.5)
    const k = (1 - Math.cos(S.phase * DEG)) / 2, k0 = (1 - Math.cos(SKY_DEFAULTS.phase * DEG)) / 2;
    const moonI = 0.55 * Math.pow(k / k0, 1.5);
    const SUN_I = 3.2;
    U.uSunE.value.set(1, 1, 1).multiplyScalar(SUN_I);
    // moonlight is sunlight (slightly reddened by the regolith); the night tint is a perception thing: a gentle blue
    U.uMoonE.value.set(0.82, 0.9, 1.08).multiplyScalar(moonI);
    U.uMoonLit.value.set(1, 1, 1).multiplyScalar(0.9 * moonI / 0.55);

    const sunEl = Math.asin(this.sunDir.y), moonEl = Math.asin(this.moonDir.y);
    const tS = transmittanceCPU(CAM_H, Math.max(this.sunDir.y, -0.2)), tM = transmittanceCPU(CAM_H, Math.max(this.moonDir.y, -0.2));
    const sunK = THREE.MathUtils.smoothstep(sunEl / DEG, -4, 3), moonK = THREE.MathUtils.smoothstep(moonEl / DEG, -2, 5);
    const sunL = SUN_I * sunK * (tS[0] * 0.21 + tS[1] * 0.72 + tS[2] * 0.07), moonL = moonI * moonK * tM[1] / this.tM0;
    // the key light: whichever body gives more light (the swap happens in deep twilight, when both are dim)
    const useSun = false;
    const L = useSun ? this.sunDir : this.moonDir, tt = useSun ? tS : tM;
    this.keyDir.copy(L); U.uKeyDir.value.copy(L);
    if (o.sun) {
      const mx = Math.max(tt[0], tt[1], tt[2], 1e-4);
      if (useSun) { o.sun.color.setRGB(tt[0] / mx, tt[1] / mx * 0.97, tt[2] / mx * 0.92); o.sun.intensity = sunL; }
      else { o.sun.color.set(0xa8bcdc); o.sun.intensity = moonL; }   // the original moonlight (brighter / dimmer with the phase only)
    }
    // day factor: 0 night, 1 full day
    const day = 0; this.day = 0;
    U.uScale.value = 0.5;   // (13:22) a dark sky
    { const L3 = (a, b) => new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), day);   // night -> day palettes
      U.uTintH.value.copy(L3([0.5, 0.5, 0.48], [0.86, 0.8, 0.66])); U.uTintM.value.copy(L3([0.42, 0.45, 0.48], [0.66, 0.7, 0.7])); U.uTintZ.value.copy(L3([0.36, 0.37, 0.45], [0.55, 0.6, 0.68]));
      U.uTintV.value.copy(L3([1.06, 0.98, 1.08], [1.06, 1.0, 0.9])); } U.uSkySat.value = THREE.MathUtils.lerp(0.35, 0.55, day);   // sky radiance vs. the lit ground (art-matched)
    U.uStars.value = 1 - day;
    // clouds: wind drift (km), coverage
    this.wind.x += dt * 0.006 * S.wind; this.wind.z += dt * 0.0035 * S.wind; this.wind.y += dt * 0.002 * S.wind;
    this.CU.uCloudWind.value.copy(this.wind); this.CU.uCloudCov.value = S.clouds;
    U.uWind2.value.set(this.wind.x * 0.25, this.wind.z * 0.25); U.uCirrus.value = 0.85;   // (13:49) the sky is never clear: thin wisps everywhere
    const cl = this.cU; cl.uLightDir.value.copy(L);
    const Ecl = useSun ? SUN_I * sunK : moonI * moonK; const tc = transmittanceCPU(2.5, Math.max(L.y, -0.1));
    cl.uLightE.value.set(tc[0], tc[1], tc[2]).multiplyScalar(Ecl * (useSun ? 1 : 1)).multiply(useSun ? new THREE.Vector3(1, 1, 1) : new THREE.Vector3(0.82, 0.9, 1.08));
    U.uKeyE.value.copy(cl.uLightE.value).multiplyScalar(0.9);
    // sky ambient on the clouds (zenith / horizon radiance estimates, art-matched to the LUT)
    const amb = useSun ? SUN_I * sunK : moonI * moonK;
    cl.uAmbTop.value.set(0.07, 0.085, 0.11).multiplyScalar(amb * 0.75 + 0.0003); cl.uAmbBot.value.set(0.05, 0.055, 0.06).multiplyScalar(amb * 0.35 + 0.00015);
    this.renderer.getDrawingBufferSize(this._rs || (this._rs = new THREE.Vector2())); U.uRes.value.copy(this._rs);
    if (o.sun) { this._sunC = o.sun.color.clone(); this._sunI = o.sun.intensity; }
    // env map: re-render the sky to the IBL when the light has changed (throttled)

  }
  renderEnv() {
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.svRT); this.qSV.render(r);   // make sure the LUT is current
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 1000);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.05 + 0.5 * (this.day || 0);   // night: a dark, moonlit ambient
    r.setRenderTarget(prev);
  }
  // before the frame: the sky-view LUT and the clouds (their own targets; nothing drawn to the frame)
  renderPre(renderer) {
    const prev = renderer.getRenderTarget();
    if (this.dirty || !this._svDone) { renderer.setRenderTarget(this.svRT); this.qSV.render(renderer); this._svDone = true; this.dirty = false; }
    // clouds: quarter resolution, ping-pong history
    renderer.getDrawingBufferSize(this._rs || (this._rs = new THREE.Vector2())); this.U.uRes.value.copy(this._rs);
    const w = Math.max(16, Math.round(this.U.uRes.value.x / 4)), h = Math.max(16, Math.round(this.U.uRes.value.y / 4));
    if (this.cA.width !== w || this.cA.height !== h) { this.cA.setSize(w, h); this.cB.setSize(w, h); this.histOK = 0; }
    const cam = this.camera, c = this.cU;
    const rotOnly = (this._ro || (this._ro = new THREE.Matrix4())).extractRotation(cam.matrixWorldInverse);   // directions only (clouds at infinity)
    const pv = (this._pv || (this._pv = new THREE.Matrix4())).multiplyMatrices(cam.projectionMatrix, rotOnly);
    c.uInvPV.value.copy(pv).invert();
    c.uPrevPV.value.copy(this._prevPV || pv); this._prevPV = (this._prevPV || new THREE.Matrix4()).copy(pv);
    c.uFrame.value = (this.frame++) % 64; c.uHistOK.value = this.histOK && this.cloudsReady ? 1 : 0;
    c.tHist.value = this.cB.texture;
    this.U.uCloudOn.value = this.cloudsReady && this.s.clouds > 0.001 ? 1 : 0;
    if (this.U.uCloudOn.value) { renderer.setRenderTarget(this.cA); this.qCloud.render(renderer); const t = this.cA; this.cA = this.cB; this.cB = t; this.histOK = 1; this.U.tClouds.value = this.cB.texture; }
    renderer.setRenderTarget(prev);
  }
  dispose() { /* lives for the session */ }

  // ---- photo mode panel (the same look as the film grade panel) ------------------------------------------------------
  mountUI(photoEl) {
    const st = document.createElement('style');
    st.textContent = '#skyui{position:absolute;left:3%;bottom:112px;width:340px;padding:14px 18px 12px;font-family:var(--caps);color:var(--silver);background:linear-gradient(180deg,rgba(14,12,17,.78),rgba(8,7,10,.9));border:1px solid var(--line2);border-radius:2px;box-shadow:0 6px 24px rgba(0,0,0,.5)}'
      + '#skyui .hd{display:flex;justify-content:space-between;align-items:baseline;font-weight:600;font-size:15px;letter-spacing:.3em;color:var(--silver2);padding-bottom:8px;margin-bottom:6px;border-bottom:1px solid var(--line2)}'
      + '#skyui .r{display:grid;grid-template-columns:110px 1fr 70px;align-items:center;gap:8px;padding:3px 0;font-size:14px;letter-spacing:.06em}'
      + '#skyui .v{text-align:right;font-size:13px;color:var(--silver2);font-variant-numeric:tabular-nums}#skyui input[type=range]{width:100%;accent-color:#b8434d;height:14px;margin:0}'
      + '#skyui .ft{display:flex;justify-content:flex-end;margin-top:9px;padding-top:8px;border-top:1px solid var(--line2)}#skyui .ft button{padding:1px 9px;font-size:13px}';
    document.head.appendChild(st);
    const el = this.el = document.createElement('div'); el.id = 'skyui';
    el.innerHTML = '<div class="hd">ATMOSPHERE</div>' + SKY_CONTROLS.map(([k, label, lo, hi, step]) => `<div class="r"><span>${label}</span><input type="range" data-k="${k}" min="${lo}" max="${hi}" step="${step}"><span class="v" data-v="${k}"></span></div>`).join('')
      + '<div class="ft"><button data-reset>Reset</button></div>';
    photoEl.appendChild(el);
    el.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.k; if (k) this.set({ [k]: parseFloat(e.target.value) }); });
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && 'reset' in b.dataset) { e.stopPropagation(); this.reset(); } });
    for (const t of ['keydown', 'keyup']) el.addEventListener(t, (e) => { if (e.code !== 'Escape') e.stopPropagation(); });
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    this.syncUI();
  }
  syncUI() {
    for (const [k, , , , , fmt] of SKY_CONTROLS) { const r = this.el.querySelector(`[data-k="${k}"]`); if (document.activeElement !== r) r.value = this.s[k]; this.el.querySelector(`[data-v="${k}"]`).textContent = fmt(this.s[k]); }
  }
}

// a pass at the head of the composer: rebuilds the sky-view LUT and marches the clouds for this frame
export class SkyPrePass extends Pass {
  constructor(sky, depthFn) { super(); this.sky = sky; this.depthFn = depthFn; this.needsSwap = false; this.clear = false; }
  render(renderer) { if (!this.enabled) return; const d = this.depthFn ? this.depthFn() : null; this.sky.cU.tSceneDepth.value = d; this.sky.cU.uDepthOn.value = d ? 1 : 0; this.sky.renderPre(renderer); }
}
