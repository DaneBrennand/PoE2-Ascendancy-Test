// FX: blade swipe trails (spline ribbons sampled along each blade), sparks/embers, ground impact
// (shockwave ring, crack decal, debris, dust), stance-swap flashes, camera shake + hitstop.
import * as THREE from 'three';
import { Corruption } from './corruption.js';
import { GF_GLSL, GF, GhostRibbons, GF_DEPTH } from './ghostflame.js';
import { THEME, GHOST_GLSL, themeColor, ghostK } from './theme.js';
import { Vanilla, VANILLA } from './vanilla.js';
import { WindBlast } from './windblast.js';

// ---------------------------------------------------------------- swipe trail
const TRAIL_VS = /* glsl */`
  attribute float aAge; attribute float aSpan; attribute float aTail; attribute float aW; attribute float aArc; varying float vAge; varying float vSpan; varying float vTail; varying float vW; varying float vArc; varying vec3 vWorld;
  void main(){ vAge=aAge; vSpan=aSpan; vTail=aTail; vW=aW; vArc=aArc; vec4 w=modelMatrix*vec4(position,1.0); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
// Slash trail, modelled on modern action-RPG sword trails (FFXV-style): a crisp, anti-aliased bright crescent
// along the path of the blade tip, a smooth crimson gradient that fills in behind the blade and fades toward the
// hilt, and a tail that thins and dissolves gently. Only low-frequency flow distorts it, so it never reads as
// stripes. Every boundary is feathered: the ribbon has feather rows inside the hilt and just past the tip.
const TRAIL_SHAPE = /* glsl */`
  uniform vec3 uCore; uniform vec3 uEdge; uniform float uTime; uniform float uIntensity; uniform float uArcNow; varying float vAge; varying float vSpan; varying float vTail; varying float vW; varying float vArc; varying vec3 vWorld;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ return n2(p)*0.6 + n2(p*2.03+7.1)*0.3 + n2(p*4.1+3.7)*0.1; }
  // returns: x = body coverage, y = crescent edge, z = flow noise
  vec3 slash(){
    float age = clamp(vAge, 0.0, 1.0); float u = vSpan;      // u: -0.08 hilt feather .. 1 tip .. 1.1 outer feather
    float n = fbm(vec2(u * 2.2, age * 2.0 - uTime * 0.9));   // low-frequency flow only
    // the crescent: the tip's path, sharp but anti-aliased (width in screen pixels via fwidth)
    float w = max(fwidth(u) * 1.2, 0.006);
    float tipD = u - (0.985 - age * 0.05);                    // edge creeps inward slightly as it ages: the arc thins
    float crest = 1.0 - smoothstep(0.0, w * 2.0 + age * 0.02, tipD);   // outer boundary: crisp
    // body: fills behind the blade, gradient toward the hilt, gentle flow
    // Every termination ALONG the trail is per-stroke, never per-column: a column of the ribbon is a straight line
    // (the blade at one instant), so any fade that is uniform across it reads as a hard slice. Instead each painted
    // stroke (a band of u, constant along the arc) gets its own length and its own start, the inner strokes die before
    // the cutting edge, and multi-scale flow noise frays the boundaries - like brush strokes of different lengths.
    float sid = fbm(vec2(u * 17.0, 1.7));                     // stroke id (fine bands)
    float sid2 = fbm(vec2(u * 6.0 + 11.0, 5.3));              // stroke group (broad bands)
    float fray = fbm(vec2(u * 31.0, age * 5.0 - uTime * 1.3)) - 0.5;
    float lead = smoothstep(0.0, 0.2 + sid * 0.18, age + (n - 0.5) * 0.16 + fray * 0.08) * smoothstep(0.0, 0.03, age);
    float lifeEnd = 0.62 + (sid2 - 0.5) * 0.5 + (sid - 0.5) * 0.3 + smoothstep(0.6, 1.0, u) * 0.22;   // edge outlives the body
    float life = 1.0 - smoothstep(lifeEnd - 0.4, lifeEnd, age + (n - 0.5) * 0.18 + fray * 0.12);
    float tailT = vTail - (1.0 - smoothstep(0.35, 1.0, u)) * 0.3 - (sid2 - 0.5) * 0.45 - (sid - 0.5) * 0.25 + fray * 0.12;
    float ends = smoothstep(0.0, 0.32, tailT) * smoothstep(0.0, 0.1, vTail);
    float headK = max(0.03, sid * 0.5 + (sid2 - 0.5) * 0.3);             // strokes ignite at different swing strengths
    float sw = smoothstep(headK, headK + 0.45, vW + fray * 0.18);
    float taper = (1.0 - smoothstep(0.0, 0.45, vTail)) * 0.85;   // old end narrows to a point (only the edge survives)
    float inner = smoothstep(0.05 + age * 0.25 + taper, 0.55 + taper * 0.5, u + (n - 0.5) * 0.12);
    float body = inner * crest * lead * life * ends * sw;
    // the white-hot edge tapers to a needle at both ends rather than stopping: thinner AND dimmer as the envelope drops
    float swE = smoothstep(0.05, 0.9, vW); float endE = smoothstep(0.0, 0.5, vTail);
    // never thinner than ~1.5 px on screen: a sub-pixel gleam crawls and sparkles from frame to frame (and bloom turns
    // that into flickering slashes); widened, it keeps the same energy instead of brightening
    float ew = (0.016 + age * 0.012) * (0.25 + 0.75 * swE * endE); float ewp = max(ew, fwidth(u) * 1.5);
    float e = exp(-pow(tipD / ewp, 2.0)) * (ew / ewp)
            * (1.0 - smoothstep(0.0, 0.85, age)) * smoothstep(0.0, 0.06, age) * swE * swE * endE;
    return vec3(body, e, n);
  }`;
// GHOSTFLAME sheet of the bone-form slash (18:52 paint-over, cell 1): long sinuous cold-fire filaments streaming back along
// the arc (x across the blade = which filament, y back along the arc = the flow), lengths varying per filament so the tail
// frays, curling licks peeling off past the cutting edge; plus a soft low-frequency halo (the bloom-like falloff round the
// fire). Shared by the colour pass and the heat-shimmer (distortion) pass so the refraction follows the actual flames.
const TRAIL_GF = GF_GLSL + /* glsl */`
  vec3 trailGhost(float u, float age){   // x: flame bodies, y: core filaments, z: soft halo
    float tipD = u - 0.985;
    float hilt = smoothstep(0.1, 0.45, u);
    float env = smoothstep(0.02, 0.45, vW) * smoothstep(0.0, 0.22, vTail) * smoothstep(0.0, 0.04, age);
    float fade = 1.0 - smoothstep(0.5, 1.0, age);
    // the broad soft translucent body under the strands: smoky, eroded by 2D domain-warped noise of varying scale (no
    // filaments, no bands), plus soft licks peeling off past the cutting edge
    float back = max(uArcNow - vArc, 0.0);
    vec2 p = vec2(vArc * 1.3, u * 2.2 - uTime * 0.6 + back * 0.8);
    vec2 w = vec2(gfF(p * 0.5 + uTime * 0.1, 0.0), gfF(p * 0.5 + vec2(5.7, 2.3), 0.0)) - 0.5;
    float n = gfF(p * (0.8 + 0.5 * age) + w * 2.6, 0.0);
    float span = smoothstep(0.25, 0.8, u) * (1.0 - smoothstep(0.95, 1.2, u + (n - 0.5) * 0.3));
    float bodyS = span * smoothstep(0.3, 0.8, n + 0.15 - age * 0.3);
    vec2 b2 = gfFireS(vArc * 3.0 + 2.0, max(tipD + 0.03, 0.0) / 0.3, uTime * 1.4 + 4.0, 0.0, 3.0);
    float m2 = smoothstep(-0.05, 0.0, tipD) * (1.0 - smoothstep(0.15, 0.5, age));
    vec2 bc = max(vec2(bodyS * 0.55, 0.0), b2 * m2 * 0.55) * env * fade;
    float halo = smoothstep(0.3, 0.85, u) * (1.0 - smoothstep(0.0, 0.32, tipD)) * env * (1.0 - smoothstep(0.25, 0.85, age)) * smoothstep(0.25, 0.75, gfF(vec2(vArc * 1.6 + u * 1.2, uTime * 0.9), 0.0));
    return vec3(bc, halo);
  }`;
const TRAIL_FS = TRAIL_SHAPE + 'uniform float uThemeRed, uReady, uHuman;' + GHOST_GLSL + TRAIL_GF + /* glsl */`
  // liquid-smeared slash (painted VFX style): streak noise stretched along the arc, white-hot inner band, hot red and
  // crimson body, black streaks cutting through, eroding into broken frayed streaks toward the tail and hilt
  void main(){
    vec3 s = slash(); float age = clamp(vAge, 0.0, 1.0); float u = vSpan;
    // streak field: high frequency ACROSS the ribbon, very low ALONG it (the arc) -> long smeared strokes; liquid warp
    vec2 sq = vec2(u * 9.0, age * 1.4 - uTime * 0.35);
    float warp = fbm(vec2(u * 3.0, age * 2.0 + uTime * 0.6)) - 0.5;
    float st = fbm(vec2(sq.x + warp * 2.2, sq.y));
    float st2 = fbm(vec2(u * 22.0 + warp * 4.0, age * 2.6 + 4.0));
    float stri = smoothstep(0.35, 0.65, fbm(vec2(u * 38.0 + warp * 6.0, age * 1.1 + uTime * 0.2)));   // fine painted striations
    // erosion: threshold rises with age and toward the hilt -> broken, frayed strokes at the tail and inner edge
    float thr = smoothstep(0.15, 1.0, age) * 0.75 + (1.0 - smoothstep(0.25, 0.7, u)) * 0.45;
    float body = s.x * smoothstep(thr, thr + 0.18, st * 0.7 + st2 * 0.45);
    if (uHuman > 0.5) {
      // HUMAN (vanilla) form: a plain physical steel slash - no element, no glow, nothing above the bloom threshold.
      // Read like the bone slashes but in steel: a thin hot-white cutting edge with a beige halo, and only a narrow,
      // broken streaky wake hugging the edge (never a filled pale band across the whole ribbon), fading softly.
      float I = min(uIntensity, 1.0);
      float near = smoothstep(0.6, 0.97, u);                                                           // the wake hugs the edge
      float streak = smoothstep(0.35, 0.8, st2 * 0.55 + stri * 0.45 + (st - 0.5) * 0.3);               // broken streaks along the arc
      float aB = body * near * near * streak * 0.42 * (1.0 - smoothstep(0.05, 0.6, age)) * I;
      vec3 cB = mix(vec3(0.28, 0.25, 0.2), vec3(0.6, 0.58, 0.54), near) * (0.8 + 0.35 * stri);       // beige dust inward, steel at the edge
      float g = s.y; float gc = g * g * g;
      vec3 cE = vec3(0.86, 0.85, 0.81) * gc + vec3(0.5, 0.44, 0.34) * (g - gc) * 0.9;                // white-hot core -> beige halo
      float aE = clamp(g * 0.85, 0.0, 1.0) * I;
      // (00:36) the swoosh BODY along the blade's length: a translucent air-smear sheet from ~1/5 up the blade to the edge,
      // textured with long wind-streaks fixed in the world along the arc (vArc) and fine striations across, densest just
      // behind the blade and tearing apart into separate streaks as it ages - gives the slice mass, not just an edge line
      float back = max(uArcNow - vArc, 0.0);
      float ws = fbm(vec2(u * 14.0 + warp * 3.0, vArc * 0.7 + back * 0.6 - age * 1.2));
      float ws2 = fbm(vec2(u * 5.0 - warp * 2.0 + 3.1, vArc * 0.35 + back * 0.3 + 7.0));
      float spanW = smoothstep(0.16, 0.55, u + (ws2 - 0.5) * 0.25) * (1.0 - smoothstep(0.98, 1.1, u));
      float tear = smoothstep(0.22 + age * 0.55, 0.5 + age * 0.45, ws * 0.65 + ws2 * 0.5);
      float aW = s.x * spanW * tear * smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(0.08, 0.8, age)) * (0.35 + 0.65 * u) * 0.5 * I;
      vec3 cW = mix(vec3(0.2, 0.19, 0.17), vec3(0.66, 0.64, 0.6), smoothstep(0.3, 1.0, u)) * (0.75 + 0.45 * stri) * (0.85 + 0.3 * ws);
      aB = max(aB, aW * 0.85); cB = mix(cB, cW, aW / max(aB, 1e-3));
      // (user 17:12) Berserk ready in human form: empowered VAMPIRIC slashes - the clean white physical slice stays, with
      // a thin blood-red rim under it; behind it a black, dark smear torn into streaks, shot through with blood-red slashes
      if (uReady > 0.01) {
        float span = smoothstep(0.08, 0.5, u + (ws2 - 0.5) * 0.3) * (1.0 - smoothstep(0.98, 1.1, u));
        float aD = s.x * span * smoothstep(0.15 + age * 0.5, 0.45 + age * 0.4, ws * 0.6 + ws2 * 0.55) * smoothstep(0.0, 0.03, age)
                 * (1.0 - smoothstep(0.1, 0.85, age)) * 1.1 * I * uReady;
        float bl = smoothstep(0.55, 0.8, stri * 0.55 + st2 * 0.5) * smoothstep(0.35, 0.9, u) * (1.0 - smoothstep(0.05, 0.7, age));
        vec3 cD = mix(vec3(0.006, 0.003, 0.004), vec3(0.36, 0.006, 0.012) * (0.8 + 0.5 * stri), bl);
        aB *= 1.0 - 0.85 * uReady;   // the pale steel smear steps back: the dark wake carries the slash
        cB = mix(cB, cD, clamp(aD / max(aB + aD, 1e-3), 0.0, 1.0)); aB = max(aB, aD);
        cE += vec3(0.55, 0.004, 0.012) * (g - gc) * 0.7 * uReady;
      }
      gl_FragColor = vec4(cB * aB * (1.0 - aE) + cE * I, clamp(aB + aE * 0.7, 0.0, 0.85));            // premultiplied
      return;
    }
    if (uThemeRed < 0.5) {
      // BONE FORM = GHOSTFLAME (18:52 paint-over): the arc is a sheaf of cold-fire tongues streaming back off the blade's
      // path - each tongue rooted at the blade (age 0) and licking back along the arc, tongue lengths varying across the
      // blade, a ragged licking fringe peeling off past the cutting edge, the bright gleam on the edge as its hot core.
      // (theme.js: authored in the Berserk ramp, ghostify re-lights it onto the locked GHOST palette)
      float I = uIntensity * (0.88 + 0.12 * sin(uTime * 23.0) * sin(uTime * 7.7 + 1.3));   // flicker
      vec3 tg = trailGhost(u, age);
      vec3 gcol = gfRampRed(tg.x * 0.55 + tg.y * 0.7) * (tg.x * 0.55 + tg.y * 0.75) * I * 1.05 + vec3(0.26, 0.004, 0.012) * tg.z * I;   // fire + its soft halo
      float g = s.y; float gc = g * g * g;
      gcol += (vec3(1.5, 0.3, 0.2) * gc * 0.12 + vec3(1.4, 0.05, 0.03) * g * 0.1) * I;   // a faint hot edge (the strands carry the fire, not a sharp blade line)
      vec3 fn = normalize(cross(dFdx(vWorld), dFdy(vWorld))); float face = smoothstep(0.12, 0.55, abs(dot(fn, normalize(cameraPosition - vWorld))));   // grazing: the flat sheet fades out (the camera-facing strands carry the fire)
      gcol *= 0.45 * face;
      float gcov = clamp(smoothstep(0.0, 0.6, tg.x) * 0.1 + tg.z * 0.03 + g * 0.06, 0.0, 0.5) * face;
      gl_FragColor = vec4(ghostify(gcol, 1.0), gcov);
      return;
    }
    // palette: black demonic smoke and deep arterial red, with a flash of hotter red that burns out quickly.
    // No white/orange anywhere: even the gleam on the cutting edge is red-hot.
    float flash = (1.0 - smoothstep(0.0, 0.3, age));                                  // brief red flash right behind the blade
    vec3 col = mix(vec3(0.16, 0.0, 0.008), vec3(0.78, 0.012, 0.02), smoothstep(0.3, 0.85, st + (u - 0.55) * 0.7));
    col += vec3(1.1, 0.04, 0.03) * flash * smoothstep(0.55, 0.95, u) * smoothstep(0.4, 0.7, st);
    // black streaks and a smoky black underbelly toward the hilt / older part: they DARKEN what is behind
    float dark = clamp(smoothstep(0.45, 0.66, st2) * (0.55 + 0.45 * smoothstep(0.05, 0.45, age))
               + (1.0 - smoothstep(0.2, 0.65, u)) * 0.6 * smoothstep(0.05, 0.4, age), 0.0, 1.0);
    float gk = 1.0 - uThemeRed;   // bone form: mostly black shadow smoke, the ghost light only in thin licks near the edge
    dark = mix(dark, clamp(dark * 1.3 + 0.35 * (1.0 - smoothstep(0.55, 0.92, u)) + 0.25 * smoothstep(0.1, 0.5, age), 0.0, 1.0), gk);
    col *= mix(1.0, 0.8, gk);
    col = mix(col, vec3(0.012, 0.0, 0.003), dark * 0.92);
    col *= 0.6 + 0.6 * stri;
    vec3 outc = col * body * uIntensity;
    // thin sharp gleam on the cutting edge: a red-hot centre line in a blood-red halo (bone form: ghost cyan via
    // ghostify). It used to be white-hot (2.6, 2.1, 2.0): bloomed, those thin white arcs swept past the head on every
    // swing as flickering white slashes.
    float g = s.y; float gc = g * g * g;
    outc += vec3(1.5, 0.3, 0.2) * gc * 0.75 + vec3(1.6, 0.05, 0.03) * g * 0.5;
    float cov = clamp(body * (0.55 + dark * 0.4) + g * 0.25, 0.0, 0.96);
    outc = ghostify(outc, gk);
    gl_FragColor = vec4(outc, cov);   // premultiplied
  }`;
// the Arbiter's spear: the same slash (shape, strokes, erosion, gleam) in holy scorching fire - a white-hot cutting
// edge, gold body, amber and deep orange toward the hilt and tail, a few dark soot streaks; never themed by the player
const TRAIL_HOLY_FS = TRAIL_SHAPE + /* glsl */`
  void main(){
    vec3 s = slash(); float age = clamp(vAge, 0.0, 1.0); float u = vSpan;
    float warp = fbm(vec2(u * 3.0, age * 2.0 + uTime * 0.6)) - 0.5;
    float st = fbm(vec2(u * 9.0 + warp * 2.2, age * 1.4 - uTime * 0.35));
    float st2 = fbm(vec2(u * 22.0 + warp * 4.0, age * 2.6 + 4.0));
    float stri = smoothstep(0.35, 0.65, fbm(vec2(u * 38.0 + warp * 6.0, age * 1.1 + uTime * 0.2)));
    float thr = smoothstep(0.15, 1.0, age) * 0.75 + (1.0 - smoothstep(0.25, 0.7, u)) * 0.45;
    float body = s.x * smoothstep(thr, thr + 0.18, st * 0.7 + st2 * 0.45);
    float flash = 1.0 - smoothstep(0.0, 0.3, age);
    vec3 col = mix(vec3(0.55, 0.16, 0.02), vec3(1.9, 1.05, 0.25), smoothstep(0.3, 0.85, st + (u - 0.55) * 0.7));
    col += vec3(1.6, 1.2, 0.6) * flash * smoothstep(0.55, 0.95, u) * smoothstep(0.4, 0.7, st);
    col = mix(col, vec3(0.6, 0.1, 0.02), smoothstep(0.35, 0.9, age));                       // cools to amber/red as it ages
    float soot = smoothstep(0.55, 0.72, st2) * smoothstep(0.15, 0.5, age) * 0.7;              // a few dark soot streaks
    col = mix(col, vec3(0.02, 0.012, 0.008), soot);
    col *= 0.6 + 0.6 * stri;
    vec3 outc = col * body * uIntensity;
    float g = s.y; float gc = g * g * g;
    outc += vec3(3.0, 2.7, 2.2) * gc * 0.8 + vec3(2.2, 1.3, 0.35) * g * 0.6;
    float cov = clamp(body * (0.4 + soot * 0.5) + g * 0.2, 0.0, 0.9);
    gl_FragColor = vec4(outc, cov);
  }`;
// GHOSTFLAME STRANDS (bone swing, pass 3 - user 20:01: no visible mesh edges from any angle, broad and voluminous, large-scale
// perlin distortion billowing / breaking the strands up, saturated teal with mint only at thin spines).
// Each strand is its own CAMERA-FACING swept ribbon around a spine that follows the swing at a fixed span along the blade
// (some beyond the tip, so the fire extends well past the sweep): the vertex shader displaces the spine with large,
// low-frequency 3D value-noise (+ a finer octave) that evolves in time and grows with age, lifts it, and then spreads the
// ribbon across the direction perpendicular to both the spine and the view - so it never turns edge-on. The fragment
// shader fades it to zero at all four borders with noise-driven falloffs and erodes it into separate wisps with large-scale
// domain-warped noise as it ages. One program, six materials (uStrand), built with the trail at load.
const STRAND_VS = /* glsl */`
  attribute vec3 aTan; attribute float aSide; attribute float aAge; attribute float aArc; attribute float aTail; attribute float aW;
  uniform float uStrand, uTime, uRise, uWidth;
  varying float vAge, vSide, vTail, vW, vArc, vFace;
  float h1(float n){ return fract(sin(n) * 43758.5453); }
  float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix(mix(mix(h1(n), h1(n + 1.0), f.x), mix(h1(n + 57.0), h1(n + 58.0), f.x), f.y),
               mix(mix(h1(n + 113.0), h1(n + 114.0), f.x), mix(h1(n + 170.0), h1(n + 171.0), f.x), f.y), f.z); }
  vec3 nz3(vec3 p){ return vec3(vn3(p), vn3(p + vec3(17.1, 3.3, 9.7)), vn3(p + vec3(5.9, 23.1, 11.3))) - 0.5; }
  void main(){
    vAge = aAge; vSide = aSide; vTail = aTail; vW = aW; vArc = aArc;
    float a = clamp(aAge, 0.0, 1.0), k = uStrand;
    vec3 p = position;   // the spine, world space
    vec3 q = p * 0.5 + vec3(0.0, -uTime * 0.45, uTime * 0.25) + k * 3.7;
    vec3 dsp = nz3(q) * (0.06 + 0.42 * a * a) + nz3(q * 2.4 + 7.0) * (0.02 + 0.1 * a);   // (00:17: billow ~40% of before)   // large billow + finer warp, growing with age
    p += dsp + vec3(0.0, uRise * (0.55 + 0.1 * k) * pow(a, 1.25), 0.0);                // drifts up and away
    vec3 V = normalize(p - cameraPosition);
    vec3 T = normalize(aTan + 1e-5);
    vec3 B = cross(T, V); float bl = length(B); B = bl > 1e-4 ? B / bl : vec3(0.0, 1.0, 0.0);
    vFace = smoothstep(0.08, 0.35, bl);   // spine pointing straight at the camera: fade (never a flat card)
    float w = uWidth * (0.5 + 0.95 * a) * (0.8 + 0.45 * fract(k * 0.618 + 0.3));
    p += B * aSide * w;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const STRAND_FS = GHOST_GLSL + GF_GLSL + /* glsl */`
  uniform float uStrand, uTime, uIntensity; varying float vAge, vSide, vTail, vW, vArc, vFace;
  void main(){
    float k = uStrand, age = clamp(vAge, 0.0, 1.0), x = vSide;
    // large-scale domain-warped erosion (scale varies with age): the strand breaks into separate wisps
    vec2 p2 = vec2(vArc * 0.9 + k * 7.3, x * 0.9 + age * 1.7 - uTime * 0.45);
    vec2 w2 = vec2(gfF(p2 * 0.4 + vec2(0.0, uTime * 0.1), 0.0), gfF(p2 * 0.4 + vec2(9.2, 4.1 - uTime * 0.08), 0.0)) - 0.5;
    float n = gfF(p2 * (0.6 + 0.6 * age) + w2 * 2.8, 0.0);
    // all four borders fade to zero with wide noise-driven falloffs
    float ax = abs(x) + (n - 0.5) * 0.35;
    float prof = exp(-ax * ax * 3.0) * (1.0 - smoothstep(0.6, 1.0, abs(x)));
    float lifeK = 0.62 + 0.33 * fract(sin(k * 12.9898 + 4.1) * 437.585);
    float ends = smoothstep(0.0, 0.06 + 0.14 * n, age) * (1.0 - smoothstep(lifeK - 0.45, lifeK, age + (n - 0.5) * 0.45)) * smoothstep(0.0, 0.3, vTail + (n - 0.5) * 0.15);
    float erode = smoothstep(0.3 + 0.35 * age, 0.68 + 0.2 * age, n + prof * 0.15);
    float fine = gfF(vec2(vArc * 4.2 + k * 3.1, x * 1.8 - uTime * 1.1 + age * 2.0) + w2 * 1.6, 0.0);   // finer wisps inside each strand
    erode *= 0.35 + 0.9 * smoothstep(0.3, 0.8, fine);
    float env = smoothstep(0.02, 0.45, vW) * vFace;
    float body = prof * erode * ends * env;
    float spine = exp(-x * x * 30.0) * smoothstep(0.45, 0.8, n) * ends * env * (1.0 - smoothstep(0.05, 0.5, age));
    float I = uIntensity * (0.9 + 0.1 * sin(uTime * 17.0 + k * 2.3));
    vec3 col = (gfRampRed(body * 0.42) * body * 0.5 + gfRampRed(0.9 + spine * 0.3) * spine * 0.45) * I;   // saturated teal bodies, mint only on the thin spines
    gl_FragColor = vec4(ghostify(col, 1.0), body * 0.06);
  }`;
const STRAND_SPANS = [0.5, 0.62, 0.74, 0.85, 0.95, 1.05];   // (00:17: hugs the blade's path - was 0.55..1.3, reaching ~75 cm past it)
// distortion: the same shape written as a height field; a post pass refracts the frame through its gradient
const TRAIL_DIST_FS = '#include <packing>\n' + TRAIL_SHAPE + TRAIL_GF + /* glsl */`
  uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar; uniform float uThemeRed;
  void main(){
    // occluded by anything in front of the sweep (the character from behind, walls): no shimmer there
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float sceneZ = perspectiveDepthToViewZ(sd, uNear, uFar), myZ = perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar);
    float vis = clamp((myZ - sceneZ) / 0.08 + 1.0, 0.0, 1.0);
    vec3 s = slash();
    // heat shimmer only inside the sweep: fine animated ripples, faded away from the edge and the hilt
    float interior = smoothstep(0.25, 0.6, vSpan) * (1.0 - smoothstep(0.82, 0.96, vSpan));
    float m = s.x * interior * vis;
    if (uThemeRed < 0.5) {   // bone ghostflame: the air shimmers in and around the fire itself (incl. the licks past the edge), stronger
      vec3 tg = trailGhost(vSpan, clamp(vAge, 0.0, 1.0)); m = clamp(tg.x * 0.9 + tg.y * 0.5 + tg.z * 0.35, 0.0, 1.0) * vis * 1.4; }
    vec2 rip = vec2(n2(vWorld.xz * 11.0 + vWorld.y * 7.0 + uTime * 7.0), n2(vWorld.zy * 13.0 - vWorld.x * 5.0 - uTime * 8.0)) - 0.5;
    gl_FragColor = vec4(rip * 2.0 * m, m, 1.0); }`;   // rg: signed shimmer offset, b: mask
export const DISTORT_SCENE = new THREE.Scene();
export const TRAIL_DEPTH = GF_DEPTH;   // (the ghostflame ribbons' soft depth fade reads it)
export const DIST_DEPTH = { tDepth: { value: null }, uScreen: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 600 } };

// (perf) upload only the first n vertices of a dynamic attribute (nothing when n is 0: its draw range is empty then)
function upRange(a, n) { a.clearUpdateRanges(); if (n <= 0) return; a.addUpdateRange(0, Math.min(a.count, n) * a.itemSize); a.needsUpdate = true; }
class SwipeTrail {
  constructor(scene, rows = 7, maxCols = 96, { holy = false } = {}) {
    this.rows = rows; this.max = maxCols; this.hist = []; // [{pts:[Vector3], t}]
    this.sub = 4; // spline subdivisions between captured frames
    this.IN = 1; this.OUT = 2; this.RO = rows + this.IN + this.OUT;   // feather rows inside the hilt and beyond the tip
    const nv = this.RO * maxCols * this.sub;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(nv * 3); this.age = new Float32Array(nv); this.span = new Float32Array(nv); this.tail = new Float32Array(nv); this.wgt = new Float32Array(nv); this.arc = new Float32Array(nv); this.arcAcc = 0;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSpan', new THREE.BufferAttribute(this.span, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aTail', new THREE.BufferAttribute(this.tail, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aW', new THREE.BufferAttribute(this.wgt, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aArc', new THREE.BufferAttribute(this.arc, 1).setUsage(THREE.DynamicDrawUsage));   // world arc length of the tip's path (m): the ghostflame sheet's along-arc coordinate, fixed in the world
    const idx = [];
    const cols = maxCols * this.sub;
    const RO = this.RO;
    for (let c = 0; c < cols - 1; c++) for (let r = 0; r < RO - 1; r++) {
      const a = c * RO + r, b = a + 1, d = a + RO, e = d + 1; idx.push(a, d, b, b, d, e);
    }
    g.setIndex(idx); this.geo = g;
    this.mat = new THREE.ShaderMaterial({ vertexShader: TRAIL_VS, fragmentShader: holy ? TRAIL_HOLY_FS : TRAIL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uThemeRed: THEME.uThemeRed, uReady: THEME.uReady, uHuman: VANILLA.uHuman, uCore: { value: new THREE.Color(0.72, 0.004, 0.02) }, uEdge: { value: new THREE.Color(0.14, 0.0, 0.006) }, uTime: { value: 0 }, uIntensity: { value: 1 }, uArcNow: { value: 0 } } });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.strands = [];   // bone ghostflame strands (shown only while the trail is in its ghostflame form: fx.update)
    if (!holy) {
      const C = maxCols * this.sub, RW = 5; this.gsC = C; this.gsRW = RW; this.gsSpine = STRAND_SPANS.map(() => new Float32Array(C * 3)); this.gsMeta = new Float32Array(C * 3);
      const idx = []; for (let c = 0; c < C - 1; c++) for (let r = 0; r < RW - 1; r++) { const a0 = c * RW + r, b0 = a0 + 1, d0 = a0 + RW, e0 = d0 + 1; idx.push(a0, d0, b0, b0, d0, e0); }
      STRAND_SPANS.forEach((sp, k) => {
        const gg = new THREE.BufferGeometry(), n = C * RW, side = new Float32Array(n); for (let c = 0; c < C; c++) for (let r = 0; r < RW; r++) side[c * RW + r] = -1 + 2 * r / (RW - 1);
        for (const [nm, sz] of [['position', 3], ['aTan', 3], ['aAge', 1], ['aArc', 1], ['aTail', 1], ['aW', 1]]) gg.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(n * sz), sz).setUsage(THREE.DynamicDrawUsage));
        gg.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); gg.setIndex(idx); gg.setDrawRange(0, 0);
        const m = new THREE.ShaderMaterial({ vertexShader: STRAND_VS, fragmentShader: STRAND_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
          uniforms: { uStrand: { value: k }, uTime: this.mat.uniforms.uTime, uIntensity: this.mat.uniforms.uIntensity, uRise: { value: 0.28 }, uWidth: { value: 0.12 } } });
        const sm = new THREE.Mesh(gg, m); sm.frustumCulled = false; sm.userData.noVelocity = true; sm.userData.span = sp; scene.add(sm); this.strands.push(sm);
      });
    }
    this.distMat = new THREE.ShaderMaterial({ vertexShader: TRAIL_VS, fragmentShader: TRAIL_DIST_FS, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, uniforms: Object.assign({}, this.mat.uniforms, DIST_DEPTH) });
    this.distMesh = new THREE.Mesh(g, this.distMat); this.distMesh.frustumCulled = false; DISTORT_SCENE.add(this.distMesh);
    this.life = 0.46; this.active = false; this.time = 0;
  }
  // records continuously while the blade has swing strength; the strength (0..1) is stored per sample, so the trail
  // grows in and fades out smoothly along its length instead of starting/stopping with a hard cut
  push(pts, strength, dt) {
    this.time += dt; this.mat.uniforms.uTime.value = this.time;
    if (typeof strength === 'boolean') strength = strength ? 1 : 0;
    if (!this.hist.length) this.arcAcc = Math.random() * 40;   // a new stroke: fresh pattern, and the coordinate never grows large
    if (strength > 0.005 && pts.length) { const h0 = this.hist[0]; if (h0) this.arcAcc += Math.min(2, h0.pts[h0.pts.length - 1].distanceTo(pts[pts.length - 1])); this.hist.unshift({ pts: pts.map((p) => p.clone()), t: this.time, w: strength, arc: this.arcAcc }); }
    this.hist = this.hist.filter((h) => this.time - h.t < this.life).slice(0, this.max);
    if (this.mat.uniforms.uArcNow) this.mat.uniforms.uArcNow.value = this.arcAcc;
    this.build();
  }
  build() {
    const H = this.hist, R = this.rows, RO = this.RO, IN = this.IN, OUT = this.OUT; let col = 0;
    const cr = (p0, p1, p2, p3, t, out) => { // catmull-rom
      const t2 = t * t, t3 = t2 * t;
      out.x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      out.y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.z = 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
    };
    const row = []; for (let r = 0; r < R; r++) row.push(new THREE.Vector3());
    const d = new THREE.Vector3();
    const writeCol = (age) => {   // row[] holds the blade samples for this column; add feather rows around them
      d.subVectors(row[R - 1], row[0]);   // hilt -> tip
      const a = Math.min(1, Math.max(0, age));
      for (let j = 0; j < IN; j++) { const k = col * RO + j, f = -0.1 * (IN - j) / IN; this._w(k, d.clone().multiplyScalar(f).add(row[0]), age, f); }
      for (let r = 0; r < R; r++) this._w(col * RO + IN + r, row[r], age, r / (R - 1));
      if (this.gsOn && col < this.gsC) { const S = this.strands, M = this.gsMeta; M[col * 3] = age; M[col * 3 + 1] = this._ca ?? 0; M[col * 3 + 2] = this._cw ?? 1;
        const arcC = this._ca ?? 0; for (let k = 0; k < S.length; k++) { const sp = S[k].userData.span + 0.08 * Math.sin(arcC * 1.9 + k * 2.1) + 0.04 * Math.sin(arcC * 4.3 + k * 5.0), A = this.gsSpine[k];   // spans wander along the arc: strands cross / merge, never parallel rings
          A[col * 3] = row[0].x + d.x * sp; A[col * 3 + 1] = row[0].y + d.y * sp; A[col * 3 + 2] = row[0].z + d.z * sp; } }
      const ext = this.gsOn ? 0.15 : 0.3;   // outer feather (bone ghostflame: room for the licks peeling off the edge; the crimson slash's crest ends at the tip)
      for (let j = 1; j <= OUT; j++) { const f = ext * j / OUT; this._w(col * RO + IN + R - 1 + j, d.clone().multiplyScalar(f).add(row[R - 1]), age, 1 + f); }
      col++;
    };
    if (H.length >= 2) {
      for (let i = 0; i < H.length - 1; i++) {
        const h0 = H[Math.max(0, i - 1)], h1 = H[i], h2 = H[i + 1], h3 = H[Math.min(H.length - 1, i + 2)];
        for (let s = 0; s < this.sub; s++) {
          const t = s / this.sub; const age = ((this.time - h1.t) + (h1.t - h2.t) * t) / this.life; this._cw = h1.w + (h2.w - h1.w) * t; this._ca = h1.arc + (h2.arc - h1.arc) * t;   // h2 is OLDER: age must grow monotonically along the ribbon (the old sign made a sawtooth = radial slices)
          for (let r = 0; r < R; r++) cr(h0.pts[r], h1.pts[r], h2.pts[r], h3.pts[r], t, row[r]);
          writeCol(age);
        }
      }
      const last = H[H.length - 1];
      for (let r = 0; r < R; r++) row[r].copy(last.pts[r]);
      this._cw = 0; this._ca = last.arc; writeCol(1);
    }
    for (let c = 0; c < col; c++) { const f = col > 1 ? 1 - c / (col - 1) : 1; for (let r = 0; r < RO; r++) this.tail[c * RO + r] = f; }
    this.geo.setDrawRange(0, Math.max(0, (col - 1)) * (RO - 1) * 6);
    if (this.strands.length) this.buildStrands(this.gsOn ? Math.min(col, this.gsC) : 0);
    // (perf) only the columns written this frame go to the GPU (the drawn range never reaches past them); an idle trail
    // uploads nothing (was every trail's whole buffers, every frame: ~1-2 MB a frame across the trails)
    const ga = this.geo.attributes; for (const a of [ga.position, ga.aAge, ga.aSpan, ga.aW, ga.aArc, ga.aTail]) upRange(a, col * RO);
  }
  buildStrands(col) {   // camera-facing strand ribbons: spine + tangent per column (5 vertices across, spread in the vertex shader)
    const RW = this.gsRW, M = this.gsMeta;
    for (let k = 0; k < this.strands.length; k++) {
      const g = this.strands[k].geometry, A = this.gsSpine[k], P = g.attributes.position.array, T = g.attributes.aTan.array, AG = g.attributes.aAge.array, AR = g.attributes.aArc.array, TL = g.attributes.aTail.array, W = g.attributes.aW.array;
      for (let c = 0; c < col; c++) {
        const c0 = Math.max(0, c - 1), c1 = Math.min(col - 1, c + 1);
        const tx = A[c1 * 3] - A[c0 * 3], ty = A[c1 * 3 + 1] - A[c0 * 3 + 1], tz = A[c1 * 3 + 2] - A[c0 * 3 + 2];
        const tail = col > 1 ? 1 - c / (col - 1) : 1;
        for (let r = 0; r < RW; r++) { const v = c * RW + r;
          P[v * 3] = A[c * 3]; P[v * 3 + 1] = A[c * 3 + 1]; P[v * 3 + 2] = A[c * 3 + 2]; T[v * 3] = tx; T[v * 3 + 1] = ty; T[v * 3 + 2] = tz;
          AG[v] = M[c * 3]; AR[v] = M[c * 3 + 1]; W[v] = M[c * 3 + 2]; TL[v] = tail; }
      }
      for (const nm of ['position', 'aTan', 'aAge', 'aArc', 'aTail', 'aW']) upRange(g.attributes[nm], col * RW);
      g.setDrawRange(0, Math.max(0, col - 1) * (RW - 1) * 6);
    }
  }
  _w(k, p, age, span) { this.pos[k * 3] = p.x; this.pos[k * 3 + 1] = p.y; this.pos[k * 3 + 2] = p.z; this.age[k] = age; this.span[k] = span; this.wgt[k] = this._cw ?? 1; this.arc[k] = this._ca ?? 0; }
}

// ---------------------------------------------------------------- particles (sparks / embers / dust / debris)
class Particles {
  constructor(scene, max = 1500) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max); this.kind = new Float32Array(max); this.col = new Float32Array(max * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.aSize = new Float32Array(max); this.aAlpha = new Float32Array(max);
    g.setAttribute('aSize', new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.aAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aCol; attribute float aSize; attribute float aAlpha; varying vec3 vC; varying float vA;
        void main(){ vC=aCol; vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*(300.0/-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); float a=smoothstep(0.5,0.0,r); gl_FragColor=vec4(vC*a*vA, a*vA); }` });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; scene.add(this.points);
    // dust uses normal blending
    this.dustMat = this.mat.clone(); this.dustMat.blending = THREE.NormalBlending;
    this.dustMat.fragmentShader = `varying vec3 vC; varying float vA; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); float a=smoothstep(0.5,0.1,r)*0.55; gl_FragColor=vec4(vC, a*vA); }`;
    this.dust = new Particles.Sub(scene, this.dustMat, 600);
  }
  emit(pos, vel, life, size, col, opts = {}) {
    const S = opts.dust ? this.dust : this; if (S.n >= S.max) return;
    const i = S.n++; S.p.set([pos.x, pos.y, pos.z], i * 3); S.v.set([vel.x, vel.y, vel.z], i * 3);
    S.life[i] = life; S.maxLife[i] = life; S.size[i] = size; S.col.set([col.r, col.g, col.b], i * 3); S.kind[i] = opts.gravity ?? 1;
  }
  update(dt) { Particles.step(this, dt); Particles.step(this.dust, dt); }
  static step(S, dt) {
    let j = 0;
    for (let i = 0; i < S.n; i++) {
      S.life[i] -= dt; if (S.life[i] <= 0) continue;
      if (j !== i) { S.p.copyWithin(j * 3, i * 3, i * 3 + 3); S.v.copyWithin(j * 3, i * 3, i * 3 + 3); S.col.copyWithin(j * 3, i * 3, i * 3 + 3); S.life[j] = S.life[i]; S.maxLife[j] = S.maxLife[i]; S.size[j] = S.size[i]; S.kind[j] = S.kind[i]; }
      const g = S.kind[j];
      S.v[j * 3 + 1] -= 9.8 * g * dt; const drag = Math.exp(-dt * (g < 0.5 ? 2.5 : 0.8));
      S.v[j * 3] *= drag; S.v[j * 3 + 1] *= drag; S.v[j * 3 + 2] *= drag;
      S.p[j * 3] += S.v[j * 3] * dt; S.p[j * 3 + 1] += S.v[j * 3 + 1] * dt; S.p[j * 3 + 2] += S.v[j * 3 + 2] * dt;
      if (S.p[j * 3 + 1] < 0.02 && g > 0.5) { S.p[j * 3 + 1] = 0.02; S.v[j * 3 + 1] *= -0.3; S.v[j * 3] *= 0.6; S.v[j * 3 + 2] *= 0.6; }
      const t = S.life[j] / S.maxLife[j]; S.aAlpha[j] = g < 0.5 ? Math.sin(t * Math.PI) : t; S.aSize[j] = S.size[j] * (g < 0.5 ? (1.6 - t * 0.6) : 1);
      j++;
    }
    S.n = j; S.geo.setDrawRange(0, j);
    // (perf) the live particles only
    for (const k of ['position', 'aCol', 'aSize', 'aAlpha']) upRange(S.geo.attributes[k], j);
  }
}
Particles.Sub = class {
  constructor(scene, mat, max) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max); this.kind = new Float32Array(max); this.col = new Float32Array(max * 3); this.aSize = new Float32Array(max); this.aAlpha = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.aSize, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(this.aAlpha, 1));
    this.geo = g; const pts = new THREE.Points(g, mat); pts.frustumCulled = false; scene.add(pts);
  }
};

export class FX {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.trails = {}; this.parts = new Particles(scene);
    this.shake = 0; this.shakeT = 0; this.hitstop = 0; this.time = 0;
    // fixed light pool: adding/removing lights at runtime recompiles every shader (big hitches)
    this.lights = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 1, 2); scene.add(l); this.lights.push({ light: l, t: 1, dur: 1, i0: 0 }); }
    this.rings = []; this.decals = []; this.waves = [];
    this.post = { pulse: 0, ca: 0, slow: 0 };   // post-fx energy cues (decay in main)
    this.cx = new Corruption(scene, camera, this);
    this.gfBody = new GhostRibbons(scene, { n: 10, cols: 30, life: 0.6, width: 0.08, rise: 0.4, billow: 0.55, intensity: 0.7 });   // GHOSTFLAME ribbons off the body: the dodge trail, the Ascension burn (transform.js sets gfBodyBurn)
    this.gfBodyBurn = 0;
    this.gp = null;   // GPU particles (set by main once the renderer exists)
    this.van = new Vanilla(scene, this);   // human (vanilla) form: plain physical attack effects
    this.wind = new WindBlast(scene, this);   // human World Splitter: the white wind-blast shockwave
    this.tipLight = new THREE.PointLight(0xff1a0a, 0, 4, 2); scene.add(this.tipLight);   // flashes on the extreme tracers
    // crescent for wave slashes: local +X = travel direction (convex edge), local Y = along the blade
    { const seg = 40, A = 1.15; const pos = [], uv = [], idx = [];
      for (let i = 0; i <= seg; i++) { const u = i / seg, a = -A + 2 * A * u; const th = Math.sin(Math.PI * u) * 0.32 + 0.02;
        pos.push(Math.cos(a), Math.sin(a), 0, Math.cos(a) * (1 - th) - 0.08, Math.sin(a) * (1 - th), 0); uv.push(u, 1, u, 0);
        if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
      this.waveMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uFade: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uFade; varying vec2 vUv;
          void main(){ float along = max(sin(3.14159 * vUv.x), 0.0); float edge = smoothstep(0.0, 1.0, vUv.y);
            vec3 c = mix(vec3(1.6, 0.35, 0.08), vec3(3.2, 2.2, 1.4), edge * edge);
            gl_FragColor = vec4(c * along * (0.25 + edge * 0.75) * uFade, 1.0); }` });
      this.waveGeo = new THREE.BufferGeometry(); this.waveGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.waveGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); this.waveGeo.setIndex(idx);
      const warm = new THREE.Mesh(this.waveGeo, this.waveMat); warm.frustumCulled = false; warm.scale.setScalar(0.001); warm.userData.noVelocity = true; this.scene.add(warm); }   // pre-compiles the shader (no hitch on first use)
    this.ringGeo = new THREE.RingGeometry(0.6, 1.0, 64, 1); this.ringGeo.rotateX(-Math.PI / 2);
    this.crackTex = this.makeCrackTexture();
    this.tmp = new THREE.Vector3();
  }
  makeCrackTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    g.translate(256, 256);
    const rays = 14;
    for (let i = 0; i < rays; i++) {
      let a = i / rays * Math.PI * 2 + Math.random() * 0.3; let x = 0, y = 0; let w = 9;
      g.strokeStyle = 'rgba(255,255,255,1)'; g.lineCap = 'round';
      for (let s = 0; s < 9; s++) {
        const l = 18 + Math.random() * 18; const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
        g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (Math.random() - 0.5) * 0.7; w *= 0.8;
        if (Math.random() < 0.3) { g.lineWidth = w * 0.6; g.beginPath(); g.moveTo(x, y); const b = a + (Math.random() - 0.5) * 1.6; g.lineTo(x + Math.cos(b) * 40, y + Math.sin(b) * 40); g.stroke(); }
      }
    }
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 70); grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.beginPath(); g.arc(0, 0, 70, 0, 7); g.fill();
    const t = new THREE.CanvasTexture(c); return t;
  }
  trail(key) { return this.trails[key] ||= new SwipeTrail(this.scene); }
  // teleport dash: the body's surface sheds a dense streak of fine filaments laid along the path travelled this
  // frame (so the streak is continuous however far you moved), left hanging in the air behind you
  dashStreak(player, dir, dt, shake = true) {
    if (player.human) { this.van.dashDust(player, dir, dt); if (shake) this.addShake(0.05); return; }   // vanilla: dust kicked up off the floor, no body streak
    if (!this.gp || !this.surf || !this.surf.length) return;
    const moved = player._streakPrev ? player.pos.distanceTo(player._streakPrev) : 0; player._streakPrev = player.pos.clone();
    const v = new THREE.Vector3(), back = dir.clone().setY(0).normalize();
    const n = 420;
    for (let i = 0; i < n; i++) {
      const sm = this.surf[(Math.random() * this.surf.length) | 0]; if (!sm.mesh.visible) continue;
      sm.mesh.getVertexPosition(sm.i, v); sm.mesh.localToWorld(v);
      v.addScaledVector(back, -Math.random() * Math.min(moved, 2.5));
      const vel = back.clone().multiplyScalar(-(0.3 + Math.random() * 1.2)); vel.y += (Math.random() - 0.3) * 0.4;
      this.gp.emit(v, vel, 0.35 + Math.random() * 0.45, 6, 0.0022 + Math.random() * 0.0016);
    }
    if (shake) this.addShake(0.08);
  }
  update(dt, player, weapons) {
    this.time += dt;
    const human = !!player.human; VANILLA.uHuman.value = human ? 1 : 0;   // human (vanilla) form: physical slash palette
    // blade trails
    const blades = weapons.bladeSamples(7);
    const active = player.action && player.action.trail;
    const keys = new Set();
    // per-blade gate: only a blade that is actually swinging draws a trail (the idle blade in a one-handed swing doesn't)
    // swing speed measured in the character's own frame (body translation and turning removed), so a blade that the
    // body merely carries along never counts as swinging - only the blade the arm actually swings
    player.group.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(player.group.matrixWorld).invert();
    const tipSp = blades.map((b) => { const tr = this.trail(b.key), tip = b.pts[b.pts.length - 1].clone().applyMatrix4(inv); const s = tr.lastTipL && dt > 0 ? tip.distanceTo(tr.lastTipL) / dt : 0; tr.lastTipL = tip; return s; });
    const maxSp = Math.max(0, ...tipSp);
    for (let bi = 0; bi < blades.length; bi++) {
      const b = blades[bi];
      const tr = this.trail(b.key); keys.add(b.key);
      const swinging = tipSp[bi] > Math.max(3.0, maxSp * 0.75) || (tr.on && tipSp[bi] > Math.max(2.0, maxSp * 0.5));   // hysteresis: a started stroke finishes
      const allowed = !player.action || !player.action.swing || !!player.action.swing[b.key];   // authored-clip decision: never a resting blade
      tr.on = !!(active && swinging && allowed);
      const spK = Math.min(1, Math.max(0, (tipSp[bi] - 2.0) / 6.0));   // strength also follows blade speed
      tr.env = tr.env ?? 0; tr.env += ((tr.on ? spK : 0) - tr.env) * Math.min(1, dt * (tr.on ? 14 : 4.5)); if (!tr.on && tr.env < 0.03) tr.env = 0;
      tr.mat.uniforms.uIntensity.value = b.key === 'gs' ? 0.8 + weapons.tier * 0.35 : 0.65;
      const ghostT = !human && THEME.uThemeRed.value < 0.5; tr.life = ghostT ? 0.38 : 0.46;   // (00:17) bone ghostflame strikes: half the old 0.75 s trail - tight, not vision-blocking
      for (const sm of tr.strands) sm.visible = ghostT; tr.gsOn = ghostT;
      tr.push(b.pts, tr.env, dt); tr.distMesh.visible = !human;   // (no heat shimmer on a plain physical slash)
      if (tr.on && human) { tr.prevTip = b.pts[b.pts.length - 1].clone(); tr.prevPts = null; }   // vanilla: the trail alone - no element shed off the blade, no blade light
      else if (tr.on) {   // blood droplets flung off the blade, glowing red, falling
        const tip = b.pts[b.pts.length - 1], prev = tr.prevTip || tip.clone();
        const v = tip.clone().sub(prev).divideScalar(Math.max(dt, 1e-3)); tr.prevTip = tip.clone();
        const sp = v.length();
        // the swing's mass: the swept surface sheds thousands of fine filament particles (distributed between last
        // frame's blade and this one so the band is continuous); they carry some of the blade's momentum, then ride
        // the shared flow field and braid into drifting threads behind the arc
        if (false && this.gp && dt > 0 && sp > 2.5 && tr.prevPts) {   // (arc motes retired: the slash is a painted liquid ribbon)
          // a handful of fixed "nozzles" along the blade each lay a continuous line of motes between last frame and
          // this one: successive frames from the same nozzle chain into a coherent thread that then curls on the flow
          const N = b.pts.length - 1, P0 = tr.prevPts, P1 = b.pts, q = this.tmp, a0 = new THREE.Vector3(), a1 = new THREE.Vector3(), vv = new THREE.Vector3();
          const n = Math.min(240, Math.round(sp * (b.key === 'gs' ? 10 : 7)));
          for (let j = 0; j < n; j++) {
            const u = 0.35 + Math.pow(Math.random(), 0.6) * 0.65;              // continuous along the blade, denser at the tip
            const k = Math.min(N - 1e-3, u * N), i0 = Math.floor(k), f = k - i0;
            a0.copy(P0[i0]).lerp(P0[i0 + 1], f); a1.copy(P1[i0]).lerp(P1[i0 + 1], f);
            q.copy(a0).lerp(a1, Math.random());
            // laid ON the arc: only a gentle drift along the blade's direction of travel (no spray), streaks aligned to the arc
            vv.copy(v).normalize().multiplyScalar(0.5 + Math.random() * 0.6);
            vv.x += (Math.random() - 0.5) * 0.06; vv.y += (Math.random() - 0.5) * 0.06; vv.z += (Math.random() - 0.5) * 0.06;
            this.gp.emit(q, vv, 0.35 + Math.random() * 0.3, 8, 0.0016 + Math.random() * 0.001);
          }
        }
        tr.lastPts = tr.prevPts; tr.prevPts = b.pts.map((p) => p.clone());
        if (player.berserk && sp > 4) {   // Berserk: blood flung off the swinging blade, abyssal shadow streaming behind it
          if (this.bz && Math.random() < dt * 22) this.bz.drops.fling(tip.clone(), v.clone().multiplyScalar(0.22).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 1.2, (Math.random() - 0.5) * 1.5)), 0.004 + Math.random() * 0.005);
          if (this.gp) for (let i = 0; i < 40; i++) { const k = Math.random(), j = Math.min(b.pts.length - 2, Math.floor(k * (b.pts.length - 1))); const p = b.pts[j].clone().lerp(b.pts[j + 1], Math.random());
            this.gp.emit(p, v.clone().multiplyScalar(0.03).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, Math.random() * 0.3, (Math.random() - 0.5) * 0.4)), 0.6 + Math.random() * 0.6, 10, 0.012 + Math.random() * 0.01); }
        }
        if (!player.berserk && sp > 4 && this.gp) {   // bone form: the swing tears spirit out of the air - shadow smoke and ectoplasm wisps left on the arc
          {   // GHOSTFLAME (18:52): licking tongues torn off the swept arc - coherent strands born on the band between last frame's
            // blade and this one (denser toward the tip), carried a little with the swing, rising and curling (kind 20.6), + embers
            const P0 = tr.lastPts && tr.lastPts.length === b.pts.length ? tr.lastPts : null, N1 = b.pts.length - 1, sk = Math.min(1, (sp - 4) / 8);
            const q = this._gq || (this._gq = new THREE.Vector3()), q2 = this._gq2 || (this._gq2 = new THREE.Vector3()), vv = this._gv || (this._gv = new THREE.Vector3());
            if (tr.seed === undefined) tr.seed = Math.random() * 10;
            const nm = GF.nmod(tr.time || 0, tr.seed);   // noise-modulated rate: never a constant stream
            for (let i = 0, n = Math.floor(dt * 340 * (0.4 + 0.6 * sk) * nm * (b.key === 'gs' ? 1.3 : 1) + Math.random()); i < n; i++) {
              const u = 0.35 + Math.pow(Math.random(), 0.55) * 0.65, k = Math.min(N1 - 1e-3, u * N1), i0 = Math.floor(k), f = k - i0;
              q.copy(b.pts[i0]).lerp(b.pts[i0 + 1], f); if (P0) { q2.copy(P0[i0]).lerp(P0[i0 + 1], f); q.lerp(q2, Math.random()); }
              vv.copy(v).multiplyScalar(0.015 + Math.random() * 0.025); vv.x += (Math.random() - 0.5) * 0.4; vv.y += 0.35 + Math.random() * 0.7; vv.z += (Math.random() - 0.5) * 0.5;
              GF.tongue(this.gp, q, vv, { n: 12, len: 0.08, life: 0.2 + Math.random() * 0.14, size: 0.0012 + 0.0007 * u, jitter: 0.1 });
            }
            for (let i = 0, n = Math.floor(dt * 70 * sk * nm + Math.random()); i < n; i++) {   // flipbook flame licks (the baked fluid-sim fire atlas) rising off the outer arc, random t along the swept band
              const u = 0.55 + Math.random() * 0.45, k = Math.min(N1 - 1e-3, u * N1), i0 = Math.floor(k), f = k - i0;
              q.copy(b.pts[i0]).lerp(b.pts[i0 + 1], f); if (P0) { q2.copy(P0[i0]).lerp(P0[i0 + 1], f); q.lerp(q2, Math.random()); }
              GF.flame(this.gp, q, vv.copy(v).multiplyScalar(0.03).add(q2.set((Math.random() - 0.5) * 0.3, 0.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3)), 0.0045 + Math.random() * 0.0035, 0.26);
            }
            {   // DENSE STREAM LAYER (user 20:04): tens of thousands of fine soft points laid on the swept band (and past the tip),
              // advected by the broad nested curl flow (kind 20.85) so they bunch into moving caustic filaments over the strands
              // and spill off the tail as wisps. Distance LOD: full within 6 m, none beyond ~22 m (the strands / flipbooks stay)
              const camD = this.camera ? this.camera.position.distanceTo(b.pts[N1]) : 0, lod = 1 - THREE.MathUtils.smoothstep(camD, 6, 22);
              if (P0 && lod > 0.01) for (let i = 0, n = Math.min(3200, Math.floor(dt * 160000 * lod * sk * nm + Math.random())); i < n; i++) {
                const u = 0.4 + Math.pow(Math.random(), 0.8) * 0.7, k = Math.min(N1 - 1e-3, Math.min(u, 1) * N1), i0 = Math.floor(k), f = k - i0;
                q.copy(b.pts[i0]).lerp(b.pts[i0 + 1], f); q2.copy(P0[i0]).lerp(P0[i0 + 1], f); q.lerp(q2, Math.random());
                if (u > 1) q.addScaledVector(vv.subVectors(b.pts[N1], b.pts[0]), u - 1);   // past the tip
                q.x += (Math.random() - 0.5) * 0.018; q.y += (Math.random() - 0.5) * 0.018; q.z += (Math.random() - 0.5) * 0.018;   // a thin volume: the flow, not jitter, shapes it
                vv.copy(v).multiplyScalar(0.03); vv.y += 0.19;
                this.gp.emit(q, vv, 0.32 + Math.random() * 0.32, 20.85, 0.0011 + Math.random() * 0.0008);   // (00:17: half the linger)
              }
            }
            for (let i = 0, n = Math.floor(dt * 12 * sk + Math.random()); i < n; i++) {   // a few sparse embers
              const j = Math.min(N1 - 1, Math.floor((0.5 + Math.random() * 0.5) * N1)); q.copy(b.pts[j]).lerp(b.pts[j + 1], Math.random());
              GF.ember(this.gp, q, vv.copy(v).multiplyScalar(0.12).add(q2.set((Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.2)), 0.7, 0.0014);
            }
          }
          const fireK = 0;   // ectoplasm wisps / ember streaks off the arc removed: they read as velocity-stretched sticks; the buffed blade's fire (bladefire.js) carries the swing
          for (let i = 0; i < 18; i++) { const k = Math.random(), j = Math.min(b.pts.length - 2, Math.floor(k * (b.pts.length - 1))); const p = b.pts[j].clone().lerp(b.pts[j + 1], Math.random());
            this.gp.emit(p, v.clone().multiplyScalar(0.025).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, Math.random() * 0.25, (Math.random() - 0.5) * 0.3)), 0.7 + Math.random() * 0.6, 10, 0.01 + Math.random() * 0.008); }
          for (let i = 0; i < Math.round(14 * fireK); i++) { const k = 0.3 + Math.random() * 0.7, j = Math.min(b.pts.length - 2, Math.floor(k * (b.pts.length - 1))); const p = b.pts[j].clone().lerp(b.pts[j + 1], Math.random());
            this.gp.emit(p, v.clone().multiplyScalar(0.05).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.1 + Math.random() * 0.3, (Math.random() - 0.5) * 0.25)), 0.6 + Math.random() * 0.6, 13, 0.0015 + Math.random() * 0.0015); }
        }
        if ((!player.human || THEME.uReady.value > 0.01) && sp > 4 && this.gp) {   // (11:31) and the human form while Berserk is ready   // Berserk ready (bone, following the frost) / Berserk (18:12: the same streams at half density): deep-crimson blood STREAMS - very fine points (23.4, ~1-2 px) laid in a sheet
              // just behind the arc between last frame and this one; the nested curl flow then rolls the sheet into ribbons
            const R = player.berserk ? 0.5 : THEME.uReady.value, N1 = b.pts.length - 1, P0 = tr.lastPts, vd = this._vd || (this._vd = new THREE.Vector3()), a0 = this._a0 || (this._a0 = new THREE.Vector3()), a1 = this._a1 || (this._a1 = new THREE.Vector3());
            // random points anywhere in the band swept between last frame's blade and this one's (a thin volume): the smooth curl
            // flow then rolls the band into ribbons (density from the number of points)
            if (R > 0.01 && P0 && P0.length === b.pts.length) for (let i = 0, n = Math.min(2600, Math.floor(R * dt * 150000 + Math.random())); i < n; i++) {
              // continuous random positions (no per-vertex / nozzle lines), density varying smoothly along the blade and in time
              // (rejection against a drifting two-octave profile): the sheet comes out in uneven bands the flow folds into ribbons
              if (tr.seed === undefined) tr.seed = Math.random() * 10;
              let u = 0.28 + Math.random() * 0.72; for (let r = 0; r < 4; r++) { const tt = tr.time || 0, dd = 0.5 + 0.3 * Math.sin(u * 9.0 + tt * 3.1 + tr.seed) + 0.2 * Math.sin(u * 23.0 - tt * 5.3 + tr.seed * 2.0); if (Math.random() < dd * dd) break; u = 0.28 + Math.random() * 0.72; }
              const k = Math.min(N1 - 1e-3, u * N1), i0 = Math.floor(k), f = k - i0;
              a0.copy(P0[i0]).lerp(P0[i0 + 1], f); a1.copy(b.pts[i0]).lerp(b.pts[i0 + 1], f);
              const p = a0.clone().lerp(a1, Math.random()).addScaledVector(v, -dt * u * Math.random() * 0.8);   // anywhere on the swept band, just behind the blade
              p.x += (Math.random() - 0.5) * 0.025; p.y += (Math.random() - 0.5) * 0.025; p.z += (Math.random() - 0.5) * 0.025;   // a thin volume, not a plane
              vd.copy(v).multiplyScalar(0.04); vd.x += (Math.random() - 0.5) * 0.04; vd.y += (Math.random() - 0.5) * 0.04; vd.z += (Math.random() - 0.5) * 0.04;   // coherent: the flow, not jitter, shapes it
              // (user 17:12) human form has no ghostflame: its blood streams are born red (stamped red-element)
              { const fr = this.gp.forceRed; if (player.human) this.gp.forceRed = true; this.gp.emit(p, vd, 0.6 + Math.random() * 0.4, 23.4, 0.0011 + Math.random() * 0.0008); this.gp.forceRed = fr; }
            }
          }
        if (sp > 5) { themeColor(0xff1a0a, this.tipLight.color); this.tipLight.position.copy(tip); this.tipLight.intensity = Math.max(this.tipLight.intensity, Math.min(5, (sp - 5) * 0.45) * (player.human ? THEME.uReady.value * 0.6 : 1)); }
        if (false) for (let i = 0; i < Math.min(4, sp * dt * 6); i++) {   // droplet sprites removed (read as confetti)
          const p = b.pts[3 + Math.floor(Math.random() * (b.pts.length - 3))];
          const vv = v.clone().multiplyScalar(0.35 + Math.random() * 0.3).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 1.2, (Math.random() - 0.5) * 1.5));
          this.parts.emit(p, vv, 0.45 + Math.random() * 0.35, 0.02 + Math.random() * 0.025, new THREE.Color(1.8, 0.02, 0.15), { gravity: 1.6 });
        }
      } else { tr.prevTip = null; tr.prevPts = null; }
    }
    for (const [k, tr] of Object.entries(this.trails)) if (!keys.has(k)) tr.push([], false, dt);
    // GHOSTFLAME body ribbons (bone form): the dodge leaves streaming flame ribbons off the body (+ licks, dense caustic streams
    // with distance LOD); the Ascension burn (gfBodyBurn, transform.js) makes them rise off the burning body in place
    if (this.surf && this.surf.length && dt > 0) {
            const pv = this._dpv || (this._dpv = new THREE.Vector3()); if (this._dpp) pv.subVectors(player.pos, this._dpp).divideScalar(dt); else pv.set(0, 0, 0); this._dpp = (this._dpp || new THREE.Vector3()).copy(player.pos);
      const dk = 0, bk = this.gfBodyBurn || 0, w = bk;   // (21:24) no body trail on the dodge / roll (user) - only the Ascension burn uses this
      if (w > 0.01) {
        const q = this._dq || (this._dq = new THREE.Vector3()), dr = this._dd || (this._dd = new THREE.Vector3());
        for (let k = 0; k < 10; k++) { const sm = this.surf[(k * 53 + 7) % this.surf.length]; if (!sm.mesh.visible) continue; sm.mesh.getVertexPosition(sm.i, q); sm.mesh.localToWorld(q);
          dr.set(-pv.x * 0.15, 0.35 + 0.5 * bk, -pv.z * 0.15); this.gfBody.push(k, q, w, dr); }
        const lod = 1 - THREE.MathUtils.smoothstep(this.camera.position.distanceTo(player.pos), 6, 22), vv = this._dv || (this._dv = new THREE.Vector3());
        if (this.gp) for (let i = 0, n = Math.floor(dt * 260 * w + Math.random()); i < n; i++) {   // licks torn off the surface
          const sm = this.surf[(Math.random() * this.surf.length) | 0]; if (!sm.mesh.visible) continue; sm.mesh.getVertexPosition(sm.i, q); sm.mesh.localToWorld(q);
          vv.set(-pv.x * (0.1 + Math.random() * 0.12) + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.9, -pv.z * (0.1 + Math.random() * 0.12) + (Math.random() - 0.5) * 0.4);
          GF.tongue(this.gp, q, vv, { n: 10, len: 0.07, life: 0.3 + Math.random() * 0.3, size: 0.0014 + Math.random() * 0.0008, jitter: 0.1 });
        }
        const pc = this._bpc || (this._bpc = Array.from({ length: 48 }, () => new THREE.Vector3())); let npc = 0;   // 48 skinned surface points per frame (CPU skinning is the cost), the stream points scatter around them
        for (let i = 0; i < 48; i++) { const sm = this.surf[(Math.random() * this.surf.length) | 0]; if (!sm.mesh.visible) continue; sm.mesh.getVertexPosition(sm.i, pc[npc]); sm.mesh.localToWorld(pc[npc]); npc++; }
        if (this.gp && lod > 0.01 && npc) for (let i = 0, n = Math.min(2400, Math.floor(dt * 60000 * w * lod + Math.random())); i < n; i++) {   // dense caustic stream points off the body
          q.copy(pc[(Math.random() * npc) | 0]); q.x += (Math.random() - 0.5) * 0.04; q.y += (Math.random() - 0.5) * 0.04; q.z += (Math.random() - 0.5) * 0.04;
          q.x += (Math.random() - 0.5) * 0.03; q.y += (Math.random() - 0.5) * 0.03; q.z += (Math.random() - 0.5) * 0.03;
          this.gp.emit(q, vv.set(-pv.x * 0.06, 0.25 + 0.3 * bk, -pv.z * 0.06), 0.5 + Math.random() * 0.5, 20.85, 0.0011 + Math.random() * 0.0008);
        }
      }
    }
    this.gfBody.update(dt);
    this.tipLight.intensity *= Math.exp(-dt * 18);
    // corruption crackle on the blades: skills crackle, charging builds a storm around the blade
    if (player.action) {
      const a = player.action; let I = 0;
      if (a.mv.skill) I = 0.5;
      if (a.charge && !a.charge.released) I = 0.9 + weapons.tier * 0.8;
      else if (a.mv.splitter) I = 1.2;
      if (a.trail) I += 0.4;
      if (I > 0) this.cx.bladeCrackle(weapons, I, dt);
    }
    for (const d of player.world.dummies) if (!d.training && d.corrupt > 0.15 && Math.random() < d.corrupt * dt * 30) {
      const p = d.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.5));
      this.cx.bolts.add(p, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.5, (Math.random() - 0.5) * 0.6)), { jitter: 0.7, life: 0.06, width: 0.02, branch: 0.3 });
    }
    this.cx.update(dt, player.world);
    this.van.update(dt, player.world);
    this.wind.update(dt);
    this.parts.update(dt);
    // rings
    for (const w of this.waves) {
      w.t += dt; const k = w.t / w.dur;
      w.mesh.position.addScaledVector(w.vel, dt); w.vel.multiplyScalar(Math.exp(-dt * 1.5));
      w.mesh.scale.setScalar(w.s * (1 + k * 0.8)); w.mesh.material.uniforms.uFade.value = Math.min(1, w.t / 0.04) * (1 - k) * (1 - k);
      if (false) { const e = new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.6, 0).applyQuaternion(w.mesh.quaternion).multiplyScalar(w.mesh.scale.x).add(w.mesh.position);
        this.parts.emit(e, w.vel.clone().multiplyScalar(0.3), 0.5, 0.05, new THREE.Color(3, 0.9, 0.3), {}); }
      for (const d of this.world ? this.world.dummies : []) if (!w.hitSet.has(d) && d.pos.distanceTo(w.mesh.position) < 1.0 * w.mesh.scale.x + (d.extra || 0)) { w.hitSet.add(d); this.world.hitTarget(d, 30, d.pos, 'wave'); d.flash = 1; d.wobV.x += w.vel.x * 0.3; d.wobV.y += w.vel.z * 0.3; this.hitSpark(d.pos.clone().setY(w.mesh.position.y), 2, null, w.vel.clone(), d); }
    }
    this.waves = this.waves.filter((w) => { if (w.t >= w.dur) { this.scene.remove(w.mesh); w.mesh.material.dispose(); return false; } return true; });
    for (const r of this.rings) { r.t += dt; const k = r.t / r.dur; r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * (1 - (1 - k) ** 3)); r.mesh.material.opacity = (1 - k) * r.op; }
    this.rings = this.rings.filter((r) => { if (r.t >= r.dur) { this.scene.remove(r.mesh); r.mesh.material.dispose(); return false; } return true; });
    for (const d of this.decals) { d.t += dt; d.mesh.material.opacity = Math.min(1, d.t * 8) * Math.max(0, 1 - Math.max(0, d.t - d.hold) / 2.5); d.mesh.material.emissiveIntensity = Math.max(0, 3 - d.t * 2.2); }
    this.decals = this.decals.filter((d) => { if (d.t > d.hold + 2.5) { this.scene.remove(d.mesh); d.mesh.material.dispose(); return false; } return true; });
    for (const l of this.lights) { l.t += dt; l.light.intensity = l.i0 * Math.max(0, 1 - l.t / l.dur) ** 2; }
    this.shake = Math.max(0, this.shake - dt * 2.2);
    // ember drift from the glowing skirt
    if (false && Math.random() < dt * 14) {   // skirt ember drift removed (stray floating dots)
      const p = player.group.position; const a = Math.random() * 6.28, r = 0.2 + Math.random() * 0.3;
      this.parts.emit(this.tmp.set(p.x + Math.cos(a) * r, p.y + 0.1 + Math.random() * 0.7, p.z + Math.sin(a) * r), new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.25 + Math.random() * 0.4, (Math.random() - 0.5) * 0.2), 1.2 + Math.random(), 0.035, new THREE.Color(2.2, 0.5, 0.1), { gravity: -0.02 });
    }
  }
  // (user 17:08) in Berserk the shake is 75 % of its usual strength (spamming attacks stacked it up too much)
  addShake(a) { this.shake = Math.min(1.6 * (this.shakeMul ?? 1), this.shake + a * (this.shakeMul ?? 1)); }
  flashLight(pos, color, intensity, dist, dur) {
    let L = this.lights[0]; for (const l of this.lights) if (l.light.intensity < L.light.intensity) L = l;   // reuse the dimmest
    themeColor(color, L.light.color, this.gp ? this.gp.forceRed : null); L.light.distance = dist;   // lights follow the element of whatever made them
    intensity = Math.min(intensity, 40);   // capped: a flash lights the scene, it never whites it out
    L.light.position.copy(pos); L.t = 0; L.dur = dur; L.i0 = intensity; L.light.intensity = intensity;
  }
  burst(pos, n, speed, col, life = 0.6, size = 0.05, gravity = 1, spread = 1, up = 0.5) {
    return;   // CPU spark bursts retired (read as sparks/confetti)
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * up + (1 - up) * (Math.random() - 0.5), Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8) * spread);
      this.parts.emit(pos, v, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), col, { gravity });
    }
  }
  hitSpark(pos, dmg, player, dir = null, target = null) {
    if (target && target.training && target.impacts) {   // training dummies: straw / splinters / chaff and the sway only - no energy, flash or blood
      target.impacts.hit(target, pos, dir || new THREE.Vector3(0, -1, 0), Math.min(2, 0.6 + dmg * 0.3));
      this.hitstop = Math.max(this.hitstop, 0.045 + dmg * 0.012); this.addShake(0.15 + dmg * 0.08); return;
    }
    // (22:48) the Arbiter: blade on holy plate and the flesh beneath - hot metal sparks, a spurt of golden holy blood
    // and a burst of light out of the wound (never the stone dust / grit of the vanilla hit)
    if (target && target.isBoss) { this.holyWound(pos, dir || new THREE.Vector3(0, -1, 0), Math.min(2, 0.6 + dmg * 0.3)); this.hitstop = Math.max(this.hitstop, 0.05 + dmg * 0.012); this.addShake(0.16 + dmg * 0.08); return; }
    if (player && player.human) { if (target) this.van.hit(pos, dir || new THREE.Vector3(0, -1, 0), Math.min(2, 0.6 + dmg * 0.3), target); }   // vanilla: dust + grit, no energy
    else this.cx.hit(pos, dir || new THREE.Vector3(0, -1, 0), Math.min(2, 0.6 + dmg * 0.3), target);
    this.hitstop = Math.max(this.hitstop, 0.045 + dmg * 0.012);
    this.addShake(0.15 + dmg * 0.08);
  }
  holyWound(pos, dir, power) {
    const gp = this.gp; if (!gp) return;
    const d = dir.clone().normalize(), out = d.clone().negate(), R = () => Math.random() - 0.5, v = new THREE.Vector3();
    // the steel's sparks off the plate: ballistic hot metal, sprayed back along the swing and out of the cut
    for (let i = 0, n = Math.round(46 * power); i < n; i++) {
      v.copy(Math.random() < 0.6 ? d : out).multiplyScalar(3 + Math.random() * 6).add(new THREE.Vector3(R() * 5, 1 + Math.random() * 4, R() * 5));
      gp.emit(pos, v, 0.25 + Math.random() * 0.45, 3.25, 0.0016 + Math.random() * 0.0016);
    }
    // golden holy blood: thrown spurts (falling sparks of light) + light bleeding out of the wound
    for (let i = 0, n = Math.round(60 * power); i < n; i++) {
      v.copy(out).multiplyScalar(1.5 + Math.random() * 4).add(new THREE.Vector3(R() * 3, 0.5 + Math.random() * 3, R() * 3));
      gp.emit(pos.clone().add(new THREE.Vector3(R() * 0.12, R() * 0.12, R() * 0.12)), v, 0.4 + Math.random() * 0.6, 18, 0.003 + Math.random() * 0.004);
    }
    for (let i = 0, n = Math.round(30 * power); i < n; i++) gp.emit(pos, new THREE.Vector3(R() * 2.5, Math.random() * 2.2, R() * 2.5), 0.5 + Math.random() * 0.7, 17, 0.004 + Math.random() * 0.005);
    gp.flowBurst(pos, Math.round(220 * power), 2.6, 0.45, { radius: 0.06, size: 0.0016, kind: 19, per: 12 });
    this.flashLight(pos.clone(), 0xffd890, 6 + power * 6, 4, 0.12);
  }
  ring(pos, r0, r1, dur, color, op = 0.9) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(pos); m.position.y += 0.04; this.scene.add(m); this.rings.push({ mesh: m, t: 0, dur, r0, r1, op });
  }
  crack(pos, size, hold = 3) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: 0x050302, map: this.crackTex, alphaMap: this.crackTex, transparent: true, depthWrite: false, roughness: 1,
      emissive: new THREE.Color(1, 0.25, 0.05), emissiveMap: this.crackTex, emissiveIntensity: 3, polygonOffset: true, polygonOffsetFactor: -4 }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * 6.28; m.position.copy(pos); m.position.y += 0.015; m.receiveShadow = true;
    this.scene.add(m); this.decals.push({ mesh: m, t: 0, hold });
  }
  dust(pos, n, radius, col = new THREE.Color(0.35, 0.32, 0.3)) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28; const v = new THREE.Vector3(Math.cos(a), 0.15 + Math.random() * 0.4, Math.sin(a)).multiplyScalar(1 + Math.random() * radius * 2);
      this.parts.emit(new THREE.Vector3(pos.x + Math.cos(a) * 0.2, pos.y + 0.1, pos.z + Math.sin(a) * 0.2), v, 0.9 + Math.random() * 0.8, 0.35 + Math.random() * 0.4, col, { dust: true, gravity: 0.05 });
    }
  }
  // ground effects disabled for now (per art direction): no footstep dust, cracks, rings or debris
  footstep() {}
  landDust() {}
  // ground impact exactly where the blade meets the ground; size scales with the splitter tier
  bladeImpact(player, pos, tier, big) {   // impact feel only (shake / hitstop / dummy reaction) - no ground visuals
    const S = big ? (0.8 + tier * 0.55) : 0.7;
    this.addShake(0.45 + tier * 0.35); this.hitstop = Math.max(this.hitstop, 0.05 + tier * 0.025);
    for (const d of player.world.dummies) {
      const dist = Math.hypot(d.pos.x - pos.x, d.pos.z - pos.z);
      if (dist < 1.8 * S + (d.extra || 0)) { player.world.hitTarget(d, (40 + tier * 45) * Math.max(0.3, 1 - dist / (1.8 * S + (d.extra || 0))), pos, 'impact'); const k = (1 - Math.min(1, dist / (1.8 * S))) * (3 + tier * 2); d.wobV.x += (d.pos.x - pos.x) / (dist + 0.1) * k; d.wobV.y += (d.pos.z - pos.z) / (dist + 0.1) * k; d.flash = 1; }
    }
  }
  // airborne wave slash: a crescent of energy released along the blade's swing, flying forward
  waveSlash(player, scale = 1, opts = {}) { return this.cx.wave(player, { scale, ...opts }); }
  tierUp(player, tier) {
    if (player.human) { this.addShake(0.12 + tier * 0.1); return; }   // vanilla: the charge is felt, not lit
    const w = player.weapons.bladeSamples(5)[0]; const p = w.pts[4];
    this.burst(p, 40 + tier * 30, 3, new THREE.Color(3, 0.8, 0.25), 0.7, 0.06, -0.1, 1, 0.5);
    this.flashLight(p, 0xff6a2a, 10 + tier * 8, 6, 0.35); this.addShake(0.2 + tier * 0.15);
    for (const pt of w.pts) this.burst(pt, 6, 1.2, new THREE.Color(2.5, 0.5, 0.15), 0.6, 0.05, -0.2, 1, 0.5);
  }
  // the tear / join instant of a weapon swap: a lens flash and a burst of energy at the point between the hands
  // (the greatsword's grip) - sparks of crackle flying outward along the blade line, a bright light, a little punch
  swapJoin(player, to) {
    if (player.human) { this.addShake(to === 'gs' ? 0.12 : 0.09); return; }   // vanilla: a plain weapon change, no flare
    // flare where the blades ARE: the middle of the greatsword it forms into, or the middle of each blade torn out
    player.group.updateMatrixWorld(true);
    const blades = player.weapons.bladeSamples(7);
    blades.forEach((b, i) => {
      const p = b.pts[3].clone(); const dir = b.pts[6].clone().sub(b.pts[0]).normalize();
      this.flashLight(p, 0xff5a2a, to === 'gs' ? 26 : 16, 5, 0.22);
      if (i === 0) this.post.burst = { p: p.clone(), I: Math.max(this.post.burst ? this.post.burst.I : 0, to === 'gs' ? 0.75 : 0.6) };
      if (this.gp) {
        this.gp.flowBurst(p, to === 'gs' ? 700 : 420, to === 'gs' ? 2.2 : 3.0, 0.45, { radius: 0.05, size: 0.0016, kind: 7, per: 12 });
        for (let k = 0; k < 50; k++) { const s = Math.random() < 0.5 ? 1 : -1; const q = b.pts[1 + ((Math.random() * 5) | 0)].clone();
          this.gp.emit(q, dir.clone().multiplyScalar(s * (3 + Math.random() * 5)).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2)), 0.1 + Math.random() * 0.14, 8, 0.0014 + Math.random() * 0.001); }
      }
    });
    this.addShake(to === 'gs' ? 0.18 : 0.13);   // (no hitstop: a swap must never hitch)
  }
  swapFlash(player, to) {
    if (player.human) { this.addShake(to === 'gs' ? 0.12 : 0.09); return; }
    player.group.updateMatrixWorld(true);
    const p = new THREE.Vector3().setFromMatrixPosition(player.weapons.handR.matrixWorld);
    this.flashLight(p, 0xff7a3a, 14, 5, 0.3);
    this.burst(p, 40, to === 'gs' ? 3.5 : 5, new THREE.Color(3, 1.0, 0.35), 0.45, 0.05, 0.4, 1, 0.5);
    this.addShake(to === 'gs' ? 0.25 : 0.18);
  }
}
export { SwipeTrail };
