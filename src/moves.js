// Move definitions. All times are SOURCE clip seconds (clips are 30fps and were authored at linear speed).
// warp:     [[t0, rate], ...] piecewise playback-rate curve (applies from t0 until the next key):
//           fast wind-ups, snappy swings, quick recoveries. Multiplied by `rate`.
// travel:   [[t0, t1, metres, ease]] root travel along the move direction (forward bursts, leaps, rolls).
// cancel:   earliest clip-time to chain into { attack, dodge, move, swap }.
// track:    [t0, t1, deg/s] steering toward the stick / lock target.
// hits:     [[t0, t1]] active blade windows (trails + hit detection).
// segments: press-per-swing chains. The move stops at each segment end unless the attack is pressed again.
// ik:       'plant' (lock planted feet) | 'ground' (feet follow clip, adapt to ground) | 'air' (no ground IK while airborne)
export const MOVES = {
  // ---------------------------------------------------------------- shared
  dodge_f: { clip: 'dodge_f', rate: 1, warp: [[0, 2.8], [0.5, 1.7], [1.25, 2.2], [1.6, 1.6]], blendIn: 0.05, end: 1.95,
    travel: [[0.1, 1.4, 4.0, 'outSoft']], plantAt: 0.95, carry: true, blendOut: 0.4, cancel: { attack: 1.15, dodge: 1.25, move: 1.25, swap: 1.25 }, iframes: [0.0, 1.0], ik: 'ground', roll: true },
  dodge_b: { clip: 'dodge_b', rate: 1, warp: [[0, 2.2], [0.35, 1.8], [1.3, 2.2]], blendIn: 0.05, end: 1.95,
    travel: [[0.05, 1.4, 3.0, 'outSoft']], plantAt: 1.04, carry: true, blendOut: 0.4, cancel: { attack: 1.2, dodge: 1.3, move: 1.3, swap: 1.3 }, iframes: [0.0, 0.9], ik: 'ground', backstep: true },
  // Berserk: the roll/backstep become a demonic dash (forward, back, and - locked on - a strafe dash, which is the
  // forward dash with the hips yawed into the travel direction and the torso twisted back toward the target).
  // Wind-up is skipped (entered at t0), the lunge is played fast with a long ground-hugging travel burst, afterimages
  // and the dash streak, then it lands planted and carries straight into locomotion.
  stop: { clip: 'sprint_end', rate: 1.1, blendIn: 0.3, blendOut: 0.3, end: 1.35, cancel: { attack: 0.2, dodge: 0.1, move: 0.35, swap: 0.2 }, ik: 'plant', stop: true },
  stop_run: { clip: 'sprint_end', rate: 1.35, blendIn: 0.28, blendOut: 0.35, end: 0.62, cancel: { attack: 0.15, dodge: 0.1, move: 0.25, swap: 0.15 }, ik: 'plant', stop: true },
  pivot: { clip: 'sprint_end', rate: 1.25, blendIn: 0.2, blendOut: 0.22, end: 0.55, cancel: { attack: 0.15, dodge: 0.05, move: 0.5, swap: 0.3 }, ik: 'plant', pivot: true },

  // ---------------------------------------------------------------- twin blades
  'dual/light_a': { legs: true, clip: 'light_a', warp: [[0, 1.9], [0.48, 1.35], [0.75, 1.6]], blendIn: 0.12, blendOut: 0.22, end: 1.45,
    travel: [[0.45, 0.7, 0.9, 'out']], cancel: { attack: 0.8, dodge: 0.74, move: 1.0, swap: 0.8 }, track: [0, 0.5, 720], hits: [[0.55, 0.72]], next: 'dual/light_b', dmg: 1 },
  'dual/light_b': { legs: true, clip: 'light_b', warp: [[0, 1.9], [0.48, 1.35], [0.75, 1.6]], blendIn: 0.12, blendOut: 0.22, end: 1.45,
    travel: [[0.45, 0.7, 0.9, 'out']], cancel: { attack: 0.8, dodge: 0.74, move: 1.0, swap: 0.8 }, track: [0, 0.5, 720], hits: [[0.56, 0.72]], next: 'dual/light_a', dmg: 1 },
  'dual/roll_attack': { clip: 'dash', warp: [[0, 2.0], [0.42, 1.35], [0.7, 2.2], [1.5, 1.35], [1.8, 1.7]], blendIn: 0.06, blendOut: 0.3, end: 2.05,
    travel: [[0.4, 0.62, 2.8, 'out'], [1.55, 1.72, 1.3, 'out']], segments: [0.95, 2.05],
    cancel: { attack: 0.8, dodge: 0.75, move: 0.95, swap: 0.8 }, track: [0, 0.35, 720], hits: [[0.48, 0.62], [1.6, 1.75]], dmg: 1.5 },
  'dual/sprint_attack': { clip: 'engage_run', warp: [[0, 1.6], [0.5, 1.2], [0.8, 1.6]], blendIn: 0.07, blendOut: 0.3, end: 1.17,
    travel: [[0.2, 0.75, 4.0, 'out']], cancel: { attack: 0.95, dodge: 0.85, move: 1.05, swap: 0.95 }, track: [0, 0.25, 360], hits: [[0.55, 0.8]], dmg: 1.6, shake: 0.3 },
  'dual/sprint_heavy': { clip: 'engage', warp: [[0, 1.8], [0.35, 1.3], [0.9, 1.7]], blendIn: 0.08, blendOut: 0.3, end: 1.5,
    travel: [[0.3, 0.85, 5.0, 'out']], cancel: { attack: 1.25, dodge: 1.15, move: 1.35, swap: 1.25 }, track: [0, 0.3, 360], hits: [[0.7, 0.9]], dmg: 2.2, shake: 0.5 },
  'dual/upward': { legs: true, clip: 'upward', warp: [[0, 1.9], [0.45, 1.35], [0.8, 1.7], [0.95, 1.35], [1.4, 1.7], [1.85, 1.3], [2.2, 1.7]], blendIn: 0.08, blendOut: 0.3, end: 2.45,
    segments: [0.8, 1.17, 1.6, 2.45],
    travel: [[0.45, 0.62, 0.7, 'out'], [0.95, 1.08, 0.5, 'out'], [1.22, 1.35, 0.5, 'out'], [1.85, 2.02, 0.8, 'out']],
    cancel: { attack: 2.2, dodge: 0.7, move: 2.3, swap: 2.2 }, track: [0, 0.45, 600], hits: [[0.5, 0.65], [0.97, 1.1], [1.24, 1.36], [1.9, 2.05]], dmg: 1.2, skill: true , waves: [[1.92, 1.2, 1.2]] },
  'dual/lacerate': { legs: true, clip: 'lacerate', warp: [[0, 1.8], [0.25, 1.3], [0.65, 1.9], [1.3, 1.3], [1.55, 1.9], [2.6, 1.3], [3.0, 1.7]], blendIn: 0.08, blendOut: 0.3, end: 3.4,
    retrack: [[0.95, 1.3], [2.05, 2.6]],   // full combo on one press; each follow-up re-aims at the target during its wind-up
    travel: [[0.22, 0.4, 0.8, 'out'], [1.3, 1.45, 0.6, 'out'], [2.6, 2.85, 1.2, 'out']],
    cancel: { attack: 3.1, dodge: 0.7, move: 3.2, swap: 3.0 }, track: [0, 0.3, 600], hits: [[0.27, 0.42], [1.35, 1.48], [2.65, 2.98]], dmg: 2.2, shake: 0.4, skill: true , waves: [[2.67, 1.15, 1.1]] },
  'dual/execute': { clip: 'execute', warp: [[0, 1.7], [0.55, 1.25], [1.4, 1.05], [2.15, 1.5]], blendIn: 0.08, blendOut: 0.35, end: 2.85,
    travel: [[0.6, 2.1, 4.2, 'inout']], cancel: { attack: 2.45, dodge: 2.35, move: 2.4, swap: 2.45 }, track: [0, 0.6, 360],
    hits: [[0.7, 1.05], [1.15, 1.32]], wave: 1.18, dmg: 3, shake: 0.5, plantAt: 2.1, carry: true, ik: 'air', skill: true },
  'dual/leap': { clip: 'engage', warp: [[0, 1.8], [0.35, 1.3], [0.9, 1.7]], blendIn: 0.08, blendOut: 0.3, end: 1.5,
    travel: [[0.3, 0.85, 5.5, 'out']], cancel: { attack: 1.25, dodge: 1.15, move: 1.35, swap: 1.25 }, track: [0, 0.35, 480], hits: [[0.7, 0.9]], dmg: 2.2, shake: 0.5, skill: true },
  // (user 14:17) the standing heavy's first slash sends its wave in bone form too (it was Berserk-only), like the follow-up
  'dual/dash_skill': { runSkip: 0.26, clip: 'dash', warp: [[0, 2.0], [0.42, 1.35], [0.66, 1.6], [1.38, 1.4], [1.8, 1.6]], blendIn: 0.06, blendOut: 0.28, end: 1.98,
    travel: [[0.35, 0.62, 3.6, 'out'], [1.5, 1.72, 2.4, 'out']], segments: [0.8, 1.98], segJump: [1.38],
    cancel: { attack: 0.72, dodge: 0.68, move: 0.8, swap: 0.75 }, track: [0, 0.35, 720], hits: [[0.48, 0.62], [1.6, 1.75]], dmg: 1.8, skill: true , waves: [[0.5, 0.9, 1.0], [1.62, 0.9, 1.0]] },
  // weapon swap: a fast, punchy procedural upper-body move between the two stances' grips (player.js morphSwap).
  // gs -> dual: the greatsword is RIPPED apart: hands tear outward with an overshoot and the twin blades come out of it
  'dual/swap': { clip: 'idle', rate: 1, blendIn: 0.04, blendOut: 0.16, end: 0.44, lower: true, upperOnly: true, turn: true, morphSwap: { from: 'gs', to: 'dual', kind: 'rip' },
    cancel: { attack: 0.26, dodge: 0.08, move: 0.44, swap: 0.4 } },

  // ---------------------------------------------------------------- Ready Stance (hold L1 / Q) — both stances
  // Stance: move + turn while held. From the stance: R1 readied dash, R2 unleash.
  // Readied attacks start and end in the stance pose and drop back into the stance (with a follow-up window).
  'dual/stance': { clip: 'stance_loop', blendIn: 0.14, blendOut: 0.25, loop: true, lower: true, turn: true, slowWalk: 1.7, stanceHold: true },
  'dual/r_dash': { clip: 'dash_ready', warp: [[0, 1.6], [0.35, 1.2], [0.65, 1.5]], blendIn: 0.06, blendOut: 0.2, end: 1.15,
    travel: [[0.33, 0.5, 9.5, 'outSoft']], humanTravel: 0.5, streak: true, cancel: { attack: 0.85, dodge: 0.7, move: 0.95, swap: 0.85 }, track: [0, 0.35, 540], hits: [[0.44, 0.62]], dmg: 2, shake: 0.7, hitstop: 0.06, toStance: true },
  'dual/r_lacerate': { clip: 'r_lacerate', warp: [[0, 1.9], [0.55, 1.25], [1.1, 1.7]], blendIn: 0.06, blendOut: 0.22, end: 1.5,
    travel: [[0.55, 0.9, 1.4, 'out']], cancel: { attack: 1.15, dodge: 1.0, move: 1.3, swap: 1.15 }, track: [0, 0.55, 600],
    hits: [[0.62, 1.05]], dmg: 2.4, shake: 0.4, toStance: true , waves: [[0.68, 1.05, 1.1, 0], [0.93, 1.05, 1.1, 1]] },
  'dual/unleash': { clip: 'stance_unleash', warp: [[0, 1.6], [0.2, 1.15], [0.55, 1.5]], blendIn: 0.05, blendOut: 0.3, end: 1.15,
    ik: 'plant', cancel: { attack: 0.85, dodge: 0.75, move: 1.0, swap: 0.85 }, hits: [[0.25, 0.6]], dmg: 2.8, shake: 0.5 , waves: [[0.27, 1.0, 1.0]] },
  'gs/stance': { clip: 'stance_loop', blendIn: 0.14, blendOut: 0.25, loop: true, lower: true, turn: true, slowWalk: 1.7, stanceHold: true },
  'gs/r_dash': { clip: 'dash_ready', warp: [[0, 1.7], [0.35, 1.2], [0.65, 1.5]], blendIn: 0.06, blendOut: 0.2, end: 1.15,
    travel: [[0.33, 0.5, 9.5, 'outSoft']], humanTravel: 0.5, streak: true, cancel: { attack: 0.85, dodge: 0.7, move: 0.95, swap: 0.85 }, track: [0, 0.35, 540], hits: [[0.44, 0.62]], dmg: 2, shake: 0.7, hitstop: 0.06, toStance: true },
  'gs/r_lacerate': { clip: 'r_lacerate', warp: [[0, 1.9], [0.55, 1.25], [1.1, 1.7]], blendIn: 0.06, blendOut: 0.22, end: 1.5,
    travel: [[0.55, 0.9, 1.4, 'out']], cancel: { attack: 1.15, dodge: 1.0, move: 1.3, swap: 1.15 }, track: [0, 0.55, 600],
    hits: [[0.62, 1.05]], dmg: 2.4, shake: 0.4, toStance: true , waves: [[0.64, 1.1, 1.1]] },
  'gs/unleash': { clip: 'stance_unleash', warp: [[0, 1.6], [0.2, 1.15], [0.55, 1.5]], blendIn: 0.05, blendOut: 0.3, end: 1.15,
    ik: 'plant', cancel: { attack: 0.85, dodge: 0.75, move: 1.0, swap: 0.85 }, hits: [[0.25, 0.6]], dmg: 2.8, shake: 0.5 , waves: [[0.27, 1.0, 1.0]] },

  // ---------------------------------------------------------------- greatsword
  'gs/light_a': { legs: true, clip: 'light_a', warp: [[0, 1.9], [0.55, 1.4], [0.9, 1.6]], blendIn: 0.08, blendOut: 0.28, end: 1.5,
    travel: [[0.55, 0.82, 1.0, 'out']], cancel: { attack: 0.95, dodge: 0.88, move: 1.15, swap: 0.95 }, track: [0, 0.6, 600], hits: [[0.62, 0.86]], next: 'gs/light_b', dmg: 1.6, shake: 0.3 },
  'gs/light_b': { legs: true, clip: 'light_b', warp: [[0, 1.9], [0.5, 1.4], [0.9, 1.6]], blendIn: 0.08, blendOut: 0.28, end: 1.5,
    travel: [[0.5, 0.8, 1.0, 'out']], cancel: { attack: 0.95, dodge: 0.88, move: 1.15, swap: 0.95 }, track: [0, 0.55, 600], hits: [[0.56, 0.86]], next: 'gs/light_a', dmg: 1.6, shake: 0.3 },
  // World Splitter: GS overhead-to-ground chop. Wind-up -> hold at the overhead raise while charging (walk + turn,
  // blade grows in tiers on the glow maps) -> release finishes the downward chop; large blades vanish on impact.
  'gs/splitter': { clip: 'chop', warp: [[0, 1.5], [0.9, 1.7], [5.333, 1.0], [6.833, 1.15], [7.45, 1.0]], blendIn: 0.12, blendOut: 0.35, end: 8.55,
    chop: { loop: [5.333, 6.833], endAt: 6.833, tierT: [2.55, 3.9], max: 7.0 }, charge: { max: 7.0 }, lower: true, turn: true, slowWalk: 1.2,
    travel: [[7.0, 7.3, 0.6, 'out']], cancel: { attack: 8.0, dodge: 7.65, move: 8.1, swap: 8.0 }, hits: [[7.2, 7.4]], dmg: 4, shake: 1.1, splitter: true, impactAt: 7.333, gsOnly: true, skill: true },
  'gs/roll_attack': { clip: 'dash', warp: [[0, 2.0], [0.45, 1.35], [0.7, 2.0], [1.15, 1.35], [1.8, 1.7]], blendIn: 0.06, blendOut: 0.3, end: 2.05,
    travel: [[0.45, 0.65, 2.6, 'out'], [1.6, 1.78, 1.2, 'out']], segments: [0.95, 2.05],
    cancel: { attack: 0.85, dodge: 0.8, move: 1.0, swap: 0.85 }, track: [0, 0.35, 720], hits: [[0.5, 0.65], [1.62, 1.78]], dmg: 2 },
  'gs/sprint_attack': { clip: 'engage_run', warp: [[0, 1.6], [0.5, 1.2], [0.8, 1.6]], blendIn: 0.07, blendOut: 0.3, end: 1.17,
    travel: [[0.2, 0.75, 3.8, 'out']], cancel: { attack: 0.95, dodge: 0.9, move: 1.05, swap: 0.95 }, track: [0, 0.25, 360], hits: [[0.55, 0.8]], dmg: 2.2, shake: 0.4 },
  'gs/sprint_heavy': { clip: 'engage', warp: [[0, 1.8], [0.35, 1.3], [0.9, 1.7]], blendIn: 0.08, blendOut: 0.3, end: 1.5,
    travel: [[0.3, 0.85, 4.8, 'out']], cancel: { attack: 1.25, dodge: 1.15, move: 1.35, swap: 1.25 }, track: [0, 0.3, 360], hits: [[0.7, 0.9]], dmg: 3, shake: 0.6 },
  'gs/upward': { legs: true, clip: 'upward', warp: [[0, 1.9], [0.25, 1.35], [0.55, 1.9], [1.1, 1.35], [1.4, 1.9], [1.95, 1.35], [2.25, 1.7]], blendIn: 0.08, blendOut: 0.3, end: 2.45,
    segments: [0.85, 1.7, 2.45],
    travel: [[0.25, 0.45, 0.7, 'out'], [1.1, 1.3, 0.7, 'out'], [1.95, 2.15, 0.8, 'out']],
    cancel: { attack: 2.25, dodge: 0.7, move: 2.35, swap: 2.2 }, track: [0, 0.35, 600], hits: [[0.3, 0.45], [1.15, 1.3], [2.0, 2.18]], dmg: 1.8, shake: 0.3, skill: true , waves: [[2.02, 1.2, 1.2]] },
  'gs/lacerate': { legs: true, clip: 'lacerate', warp: [[0, 1.8], [0.45, 1.3], [0.75, 1.9], [1.4, 1.3], [1.7, 1.9], [2.55, 1.3], [3.0, 1.7]], blendIn: 0.08, blendOut: 0.3, end: 3.4,
    retrack: [[1.1, 1.42], [2.15, 2.6]],
    travel: [[0.42, 0.62, 0.9, 'out'], [1.4, 1.58, 0.7, 'out'], [2.55, 2.85, 1.2, 'out']],
    cancel: { attack: 3.1, dodge: 0.75, move: 3.2, swap: 3.0 }, track: [0, 0.45, 600], hits: [[0.5, 0.66], [1.45, 1.6], [2.65, 2.9]], dmg: 2.8, shake: 0.5, skill: true , waves: [[2.67, 1.15, 1.1]] },
  'gs/execute': { clip: 'execute', warp: [[0, 1.7], [0.55, 1.25], [1.4, 1.05], [2.15, 1.5]], blendIn: 0.08, blendOut: 0.35, end: 2.85,
    travel: [[0.6, 2.1, 4.2, 'inout']], cancel: { attack: 2.45, dodge: 2.35, move: 2.4, swap: 2.45 }, track: [0, 0.6, 360],
    hits: [[1.05, 1.32]], wave: 1.22, dmg: 3, shake: 0.5, plantAt: 2.1, carry: true, ik: 'air', skill: true },
  'gs/dash_skill': { runSkip: 0.26, clip: 'dash', warp: [[0, 2.0], [0.42, 1.35], [0.66, 1.6], [1.38, 1.4], [1.8, 1.6]], blendIn: 0.06, blendOut: 0.28, end: 1.98,
    travel: [[0.35, 0.62, 3.6, 'out'], [1.5, 1.72, 2.4, 'out']], segments: [0.8, 1.98], segJump: [1.38],
    cancel: { attack: 0.72, dodge: 0.68, move: 0.8, swap: 0.75 }, track: [0, 0.35, 720], hits: [[0.48, 0.62], [1.6, 1.75]], dmg: 1.8, skill: true , waves: [[0.5, 0.9, 1.0], [1.62, 0.9, 1.0]] },
  'gs/leap': { clip: 'engage', warp: [[0, 1.8], [0.35, 1.3], [0.9, 1.7]], blendIn: 0.08, blendOut: 0.3, end: 1.5,
    travel: [[0.3, 0.85, 5.2, 'out']], cancel: { attack: 1.25, dodge: 1.15, move: 1.35, swap: 1.25 }, track: [0, 0.35, 480], hits: [[0.7, 0.9]], dmg: 3, shake: 0.6, skill: true },
  // weapon swap: a fast, punchy procedural upper-body move between the two stances' grips (player.js morphSwap).
  // dual -> gs: the twin blades are SNAPPED together into the greatsword grip; it forms at the joining point
  // human (standard) weapon swap: the real PoE clips. Phase 1 plays the OUTGOING set's draw clip backwards (the hands
  // carry the weapons back to the hip scabbards / onto the back and let go on its first frame), a short pose blend
  // moves the hands to the incoming set's grip, phase 2 plays the INCOMING draw clip (the hands close on the hilts on
  // its first frame). player.js humanSwapPose; weapons.js humanStow. Legs stay with locomotion (upperOnly).
  'dual/hswap': { clip: 'swap', blendIn: 0.12, blendOut: 0.25, end: 1.156, lower: true, upperOnly: true, turn: true, humanSwap: { from: 'gs', to: 'dual', r1: 1.6, x: 0.16, r2: 1.15 },
    cancel: { attack: 1.0, dodge: 0.1, move: 1.156, swap: 1.1 } },
  'gs/hswap': { clip: 'swap', blendIn: 0.12, blendOut: 0.25, end: 1.156, lower: true, upperOnly: true, turn: true, humanSwap: { from: 'dual', to: 'gs', r1: 1.6, x: 0.16, r2: 1.15 },
    cancel: { attack: 1.0, dodge: 0.1, move: 1.156, swap: 1.1 } },
  'gs/swap': { clip: 'idle', rate: 1, blendIn: 0.04, blendOut: 0.16, end: 0.44, lower: true, upperOnly: true, turn: true, morphSwap: { from: 'dual', to: 'gs', kind: 'snap' },
    cancel: { attack: 0.26, dodge: 0.08, move: 0.44, swap: 0.4 } },
  // stagger on taking a hit: the idle stance with a procedural recoil (combat.js) - short, cancelable into a dodge late
  'dual/hurt': { clip: 'idle', rate: 1, blendIn: 0.04, blendOut: 0.2, end: 0.5, hurt: 1, cancel: { dodge: 0.18, attack: 0.3, move: 0.3, swap: 0.4 } },
  'gs/hurt': { clip: 'idle', rate: 1, blendIn: 0.04, blendOut: 0.2, end: 0.5, hurt: 1, cancel: { dodge: 0.18, attack: 0.3, move: 0.3, swap: 0.4 } },
  'dual/hurt_big': { clip: 'idle', rate: 1, blendIn: 0.04, blendOut: 0.35, end: 1.05, hurt: 2, cancel: { dodge: 0.38, attack: 0.55, move: 0.55, swap: 0.7 } },
  'gs/hurt_big': { clip: 'idle', rate: 1, blendIn: 0.04, blendOut: 0.35, end: 1.05, hurt: 2, cancel: { dodge: 0.38, attack: 0.55, move: 0.55, swap: 0.7 } },
};

// Skill palette (hold L2 / E): face buttons + shoulder buttons. Sword skills only.
// Berserk transformation: the rising cast; the beast form erupts at the apex of the cast
for (const S of ['dual', 'gs']) MOVES[S + '/calm'] = { clip: 'calm', warp: [[0, 1.2]], blendIn: 0.2, blendOut: 0.35, transformAt: 0.18, ik: 'plant', cancel: { attack: 0.6, dodge: 0.4, move: 0.6, swap: 0.6 } };
for (const S of ['dual', 'gs']) MOVES[S + '/berserk'] = { clip: 'cast', warp: [[0, 1.35], [0.55, 1.3], [0.84, 0.85], [1.15, 1.4]], blendIn: 0.15, blendOut: 0.35, end: 1.85,   // snaps up into the thrust, holds the apex a beat
  transformAt: 0.82, skill: true, ik: 'plant', cancel: { attack: 1.35, dodge: 1.0, move: 1.4, swap: 1.4 } };   // transformAt = the blade apex (measured): swap, nova, flare, red all land here
// Jump (A / X key): the Squire Leap clips (weapons in hand), driven by a real ballistic arc (player.js jump*). The authored
// leap is an in-place 3 m super-leap: its crouch + take-off play as authored, the flight is time-remapped onto the physics
// arc (rising half -> apex -> falling half by vertical speed), the authored body lift is replaced by the physics height
// (anims.json 'sole': the clip's own foot lift), and touchdown starts a landing move on the frame the feet reach the ground.
// jump: { to: take-off (source s), td: authored touchdown, v0: launch speed m/s, g: gravity m/s^2 }
for (const S of ['dual', 'gs']) {
  // Front flip (user pick: Uniques/Shankgonne dodge_sword_sword_01 for the twin swords, dodge_2hsword_01 for the greatsword;
  // assets/anims_jump.*): the WHOLE body plays the clip (fullBody: no upper-body mask / torso hold / spring layer). The clip
  // leaves the ground at once (f1), the body lifts 2.21 m (lowest body point, f16 - upside down), lands f29.5, deep squat
  // f35-38, stands f60. In flight the clip frames follow the physics arc by vertical phase and the clip's own lift ('sole' =
  // lowest body point) is swapped for the physics height; the arc matches the clip: h 2.21 m, airtime 28.5 f = 0.95 s
  // (v0 = 4h/T, g = 8h/T^2). The root (and the camera) never rotates with the flip.
  const JT = 28.5 / 30, JH = 2.21, JV = 4 * JH / JT, JG = 8 * JH / (JT * JT);
  MOVES[S + '/jump'] = { clip: 'jump', t0: 0, warp: [[0, 1]], blendIn: 0.12, ik: 'jump', fullBody: true, jump: { to: 0.5 / 30, td: 29.5 / 30, v0: JV, g: JG, clipLegs: true } };
  MOVES[S + '/jump_run'] = { clip: 'jump', t0: 0, warp: [[0, 1]], blendIn: 0.1, ik: 'jump', fullBody: true, jump: { to: 0.5 / 30, td: 29.5 / 30, v0: JV, g: JG, run: true, clipLegs: true } };
  // landing in place: the clip's own touchdown, squat and stand-up (feet planted), sped up a little; cancellable once standing
  MOVES[S + '/jump_land'] = { clip: 'jump', t0: 29 / 30, warp: [[0, 1.35]], blendIn: 0.06, blendOut: 0.3, end: 58 / 30, ik: 'plant', landing: true, fullBody: true, holdTo: 42 / 30,
    travel: [[29 / 30, 1.53, 0.66, 'landFlip']],   // (20:29) the clip's own forward carry over the planted foot (player.js LAND_FLIP): the planted feet stay put, no back-then-forward re-steps
    cancel: { attack: 40 / 30, dodge: 38 / 30, move: 44 / 30, swap: 48 / 30 } };
  // landing with momentum: legs hand straight back to the gait (phase-matched), the upper body rides the landing squat out
  MOVES[S + '/jump_land_run'] = { clip: 'jump', t0: 29 / 30, warp: [[0, 1.4]], blendIn: 0.06, blendOut: 0.3, end: 42 / 30, legs: true, turn: true, dip: 0.1, landing: true, fullBody: true,
    cancel: { attack: 32 / 30, dodge: 31 / 30, move: 31 / 30, swap: 34 / 30 } };
}
// Blade Buff (pad X / key R): WarCry warcry_{sword_sword,2hsword}_01 - the blades drawn in, then flung out; the coat forms
// as they open (buffAt, bladebuff.js). Played through once, then crossfades back into whatever you were doing; the legs keep
// walking (lower) so it can be cast on the move.
for (const S of ['dual', 'gs']) MOVES[S + '/buff'] = { clip: 'buff', warp: [[0, 1.2]], blendIn: 0.15, blendOut: 0.4, end: 1.42, lower: true, turn: true, slowWalk: 1.6, buffAt: 0.68, ik: 'plant',
  cancel: { attack: 0.95, dodge: 0.5, move: 1.1, swap: 1.0 } };
export const SKILLS = {
  // hold L2 / E, then R1 / R2 (LMB / RMB): the big arts
  dual: { light: 'dual/execute', heavy: 'dual/leap' },
  gs: { light: 'gs/execute', heavy: 'gs/splitter' },
};
// contextual follow-ups out of evasion: R1 / R2 during or just after a backstep or roll
// Berserk: the roll/backstep become dash ATTACKS (forward, back, and - locked on - a strafe dash: the forward dash
// with the hips yawed into the travel direction and the torso twisted back toward the target). The PoE2 channelled-dash
// clips slash during the dash, so the slashes are real hits (trails, damage, and Berserk's wave slice on every swing).
// Wind-up skipped (entered at t0), fast lunge with a long travel burst, afterimages + body streak (no camera shake),
// i-frames through the dash, lands planted and carries into locomotion.
const BZ_DASH = {
  f: { clip: 'bz_dash_f', t0: 0.42, warp: [[0, 2.6], [0.7, 1.75], [1.45, 1.9]], blendIn: 0.06, end: 2.0,
    travel: [[0.6, 1.4, 6.5, 'outSoft']], streak: true, noShake: true, plantAt: 1.45, carry: true, blendOut: 0.35,
    cancel: { attack: 1.3, dodge: 1.35, move: 1.45, swap: 1.4 }, iframes: [0.0, 1.3], ik: 'ground', roll: true, bzDash: true, dmg: 1.3 },
  b: { clip: 'bz_dash_b', t0: 0.12, warp: [[0, 2.4], [0.25, 1.7], [1.0, 2.0]], blendIn: 0.06, end: 1.95,
    travel: [[0.2, 1.0, 5.0, 'outSoft']], streak: true, noShake: true, plantAt: 1.0, carry: true, blendOut: 0.35,
    cancel: { attack: 1.05, dodge: 1.1, move: 1.2, swap: 1.15 }, iframes: [0.0, 0.95], ik: 'ground', backstep: true, bzDash: true, dmg: 1.2 },
};
const BZ_HITS = {   // the clips' own slash windows (anims.json auto hit windows)
  'dual/bz_dash_f': [[1.067, 1.2], [1.5, 1.567], [1.633, 1.733]], 'dual/bz_dash_b': [[0.333, 0.533], [0.567, 0.633]],
  'gs/bz_dash_f': [[0.54, 0.66]], 'gs/bz_dash_b': [[0.3, 0.533]],
};
for (const S of ['dual', 'gs']) for (const d of ['f', 'b']) MOVES[S + '/bz_dash_' + d] = { ...BZ_DASH[d], hits: BZ_HITS[S + '/bz_dash_' + d] };
// Locked-on SIDE dodge / dash. The library has no lateral dodge or roll, so it is a quick crouched side-dash built from
// the strafe jog cycle (upright, legs stepping sideways, chest and head stay square to the target): played fast with a
// lateral travel burst, a dip of the hips and the natural bank into the move. Berserk's version is a longer, faster
// dash with afterimages and the body streak.
const SIDE = { warp: [[0, 2.6]], blendIn: 0.06, end: 1.3, travel: [[0.05, 1.2, 2.8, 'outSoft']], dip: 0.09, carry: true, blendOut: 0.25,
  cancel: { attack: 0.9, dodge: 1.0, move: 1.05, swap: 1.0 }, iframes: [0.0, 1.0], ik: 'ground', backstep: true, sideStep: true };
const BZ_SIDE = { ...SIDE, warp: [[0, 3.0]], travel: [[0.05, 1.2, 5.0, 'outSoft']], dip: 0.12, streak: true, noShake: true, bzDash: true };
for (const sd of ['l', 'r']) {
  MOVES['side_' + sd] = { ...SIDE, clip: 'jog_' + sd };
  MOVES['bz_side_' + sd] = { ...BZ_SIDE, clip: 'jog_' + sd };
}

export const EVADE_MOVES = { dodge_b: { light: 'upward', heavy: 'lacerate' }, dodge_f: { light: 'roll_attack', heavy: 'lacerate' },
  'dual/bz_dash_b': { light: 'upward', heavy: 'lacerate' }, 'dual/bz_dash_f': { light: 'roll_attack', heavy: 'lacerate' },
  'gs/bz_dash_b': { light: 'upward', heavy: 'lacerate' }, 'gs/bz_dash_f': { light: 'roll_attack', heavy: 'lacerate' },
  side_l: { light: 'upward', heavy: 'lacerate' }, side_r: { light: 'upward', heavy: 'lacerate' }, bz_side_l: { light: 'upward', heavy: 'lacerate' }, bz_side_r: { light: 'upward', heavy: 'lacerate' } };
// Ready Stance follow-ups (hold L1 / Q)
export const STANCE_MOVES = { light: 'r_dash', heavy: 'unleash' };   // Lacerate is not a stance attack (roll/backstep + heavy only)
export const SKILL_NAMES = {
  upward: 'Upward Strikes', r_dash: 'Readied Dash', r_lacerate: 'Readied Lacerate', unleash: 'Unleash', lacerate: 'Lacerate', stance: 'Ready Stance', execute: 'Execute', leap: 'Lunging Strike', dash_skill: 'Dashing Thrust', splitter: 'World Splitter',
};

// the jump clip lives in its own small pack (tools/build_jump_anim.py); it replaces the main pack's 'jump' entries
export async function loadJumpClips(lib, Clip) {
  try {
    const [meta, buf] = await Promise.all([fetch('assets/anims_jump.json').then((r) => r.json()), fetch('assets/anims_jump.bin').then((r) => r.arrayBuffer())]);
    for (const [k, m] of Object.entries(meta.clips)) lib.clips[k] = new Clip(k, m, buf, lib.nj);
  } catch (e) { console.warn('jump clips missing', e); }
}
