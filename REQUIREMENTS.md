# BeastShell demo: requirements ledger

Every requirement the user has given, kept here so nothing is dropped. Check this before calling any work done.
Status: ✅ done and verified in the live build · 🟡 done, not yet verified / needs more work · ❌ not done

## Standing rules (apply to everything)
- ✅ Current-generation, high-end implementations only: no decals, billboards, sprite cheats or approximations.
- ✅ Never add things the user didn't ask for. Never remove things the user said they liked.
- ✅ Address ALL feedback. Keep improving animations continuously, not just graphics.
- ✅ No hard animation cuts anywhere (every transition crossfades or is phase-matched).
- ✅ Feet are paramount: never slide or float unless the move truly calls for it. No knee pop or full extension.
- ✅ Particles are soft accumulated fields of dense particles that stream, float and dissipate.
  - NEVER: sticks, hairs, confetti, streamers, fireworks, sparks flying everywhere, puffballs, cotton balls, mushroom clouds, circles or rings.
- ✅ Multi-scale (Perlin-like, layered) noise for fluid randomness in all motion and effects.
- 🟡 Particles must GROUP, CLUSTER and form THREADS with natural smoky nuance. Never uniform clouds or sprays in all directions.
  - Implemented with GPU particle-particle interaction (density/momentum grid: cohesion + alignment). (22:20, unverified)
- 🟡 The blade gather is threads of particles streaming in and binding to the blade edges, not a uniform cloud. (22:20, unverified)

## Locomotion & animation
- ✅ Legs are the master of movement; attacks drive the legs logically (no snapping from the idle stance).
- ✅ Contact-based foot locking; planted feet pivot with turns; no stretch when circling.
- ✅ Phase-matched transitions: the front/back foot never darts across (actions, starts, stops, pivots).
- ✅ Turning keeps your speed (no slow-motion circles).
- ✅ Shorter stride; tighter, narrower steps in sharp turns.
- ✅ The pelvis never squats or bobs too low.
- ✅ Dodges and attacks blend straight into movement. Only return to idle if no move input is given.
- 🟡 Attacking while moving is seamless: the attack is upper-body layered; legs, speed and steering stay with locomotion, with no slowdown and no lunge. From a standstill, attacks keep their full-body lunge and footwork. (22:19, unverified)
- ✅ Walk → stop has no hard cut.
- ✅ Ready Stance walking is side-on, matching the original Ready Stance walk.
- ✅ Holding sprint while using combat arts must not drop the sprint.
- 🟡 Weapon swap is upper-body only and additive: it must NOT change speed, sprint, legs or turning in any way (fixed again 22:10, verify).
- ✅ Lock-on works like Souls games, with a simple targeting dot; the character never leaves the screen.
- ✅ Changing L-stick direction re-aims attacks (e.g. Lacerate).
- ✅ Still holding Ready Stance after an attack returns you to Ready Stance smoothly.
- ✅ Dashing Thrust follow-up works while moving the stick (both stances).
- ✅ Readied Dash: travels much further, as a near-teleport with a body streak and a powerful slash.
- ✅ Unleash: no huge dash, feet planted.
- 🟡 In Berserk, overall character and attack speed is a little higher (+15%).

## Controls
- ✅ Full controller and keyboard/mouse schemes. The dark-fantasy UI shows prompts only.
- ✅ L2 + R1 = Execute. L2 + R2 = World Splitter (greatsword) / Lunging Strike (dual, bone form).
- ✅ Lacerate and Upward Strikes are contextual attacks off backstep / roll.
- ✅ Isometric camera on View/Share and C, not too zoomed in.
- ✅ Camera elasticity with a tight curve.

## Combat effects
- ✅ The deep blood-red "corruption" theme, with dark/black edging.
- 🟡 Swing trails match the references (painted, liquid-smeared streaks; white-hot core; red and black).
  - No hard ribbon look and no hard start/end.
  - Textured, not blurred.
  - NEVER a trail on a blade that isn't swinging. Decided per hit window from the authored clip (each blade tip's path length), and cached. (22:17, unverified)
- ✅ Distortion: only a subtle shimmer inside the sweep, depth-tested so it never draws over the character.
- ✅ Waves: all dual attacks send 2 waves (one per blade); Readied Lacerate sends 2.
- ✅ Waves: they have thickness and dynamism, and keep the spark wake the user liked.
- 🟡 Waves: the whole wave explodes only when its CORE hits; edges and tips that clip something are consumed locally and the wave continues.
- 🟡 Execute's wave travels until it collides, then explodes at the contact point.
- 🟡 Impacts: an explosion of flame and force with crackle, a lens flash and a light blast. Not a wet blanket, no rings, no black hole disc.
  - NO solid-red volumetric 'poof' fireball. The flame is particle-based (buoyant, turbulent tongues) with abyssal shadow, and bigger in scale. (22:12)
  - NO big flame or fireworks explosions on wave/laser impacts. They are CRACKLING ENERGY explosions of deep abyssal red energy, with the lens flash, light blast and soft field particles. (22:22, unverified)
- ✅ Screen shake on explosions is moderate (not extreme).
- 🟡 World Splitter full charge:
  - The world darkens a bit, with rising contrast, as power builds (only during the charge).
  - No constant shake.
  - Grinds through everything to the horizon.
  - Leaves dynamic world-space scorch: core seam line, embers, crackling, charred look.
  - ✅ (Berserk) Ground scar rebuilt (user: "just a straight red line"). Causes found: the scar was registered where the blade was on its first update (metres ahead of the impact at low frame rates), the char was a thin 0.4 m band, and the glow was one straight 2 cm seam. Now: a wide, irregular burnt furrow starting at the blade impact, with width that swells and pinches along its length and a wandering centre. It has charred black plates with grey ash grit (char texture, picked per facet), ragged edges feathered into the floor and soot thrown out sideways. Down the middle runs a broken, forking molten rift with a branching crack network (domain-warped ridged noise plus texture fractures). Ember glints sit in the deepest cracks. The heat cools from yellow-orange to red-orange (~5 s), deep red (~12 s) and dark (~20 s); the char stays ~50 s. Sparse rising embers (kind 11) and smoke wisps (kind 20) come off the hot centre near the camera (~70 + 26 per second, fading as it cools). Shader: loop bound is a uniform, no texture/gradient ops in the loop, 7 noise call sites. Verified by eye in renders of the real move (hub) and a direct wave (arena) at 0.5/2/6/15 s (/tmp/out/splitter/compare.png). compile_test: 105 programs at load, 0 new during play, no shader errors. Not rendered: over steps/ramps. (splitter branch)
- 🟡 World Splitter charge: particles are drawn in like liquid and bind to the blade shapes. Blade glow is deeper blood red with more contrast.
- ✅ Wave impacts only crackle / detonate; there's no black hole on impacts.

## Berserk mode (V / D-pad up)
- ✅ Cast animation in; a different exit animation; effects fade out FAST on exit.
- ✅ No load hitch when entering (pre-warmed).
- ✅ Helmet swap; skirt materialises only in Berserk; body glow only in Berserk (sword glow always).
- ✅ Deep blood-red multiply tint with no banding.
- ✅ Volumetric fire only (no smoke).
- ✅ Eye lens flares per eye, screen-space, occluded by the head.
- ✅ Blood drips as real glossy droplets with physics, landing in floor blood that has reflections.
- 🟡 Every swing generates a particle wave slice.
- 🟡 More blood, red abyssal demonic energy and dark shadows on all energy and blade effects.
- 🟡 Berserk greatsword (22:26, unverified):
  - Morphs to its 2nd phase and rests there, with longer reach and bigger waves.
  - World Splitter skips straight to the 2nd phase so the final blast comes sooner.
  - Leaving Berserk reduces it back to base size.
  - The morph lands exactly on the transformation flash as the arm rises (starts slightly early, forms fast). (22:30)
  - Switching to the greatsword while in Berserk gives the 2nd-phase blade. (22:29)
- 🟡 Berserk dual form: the 1H swords become a base greatsword in each hand. They materialise on transform, dissolve back on exit, and have longer reach. (22:31, unverified)
- 🟡 NieR-style afterimages: lingering copies that shift, distort, blur and smear along your path after fast movement.
  - Translucent, not solid: the newest is ~40% opacity, fading as they fall further behind, one clean layer each with no self-overlap. (22:28, unverified)
- 🟡 Berserk performance must be good (reported slow 22:09). The particle sim now evaluates curl once per particle; still needs profiling in the user's browser.

## Process
- 🟡 Browser crash on load (22:14): the scorch and particle shaders were reduced to a fraction of their compiled size. Unverified.
- ✅ Never run or profile the game inside the Claude app's browser pane (it crashed the app, 22:13). The user tests in their own browser.

## Rendering
- ✅ PBR, AgX grading, slight chromatic aberration, high-quality far shadows.
- ✅ Midnight cool-neutral lighting, overhead focus light with no visible edge.
- ✅ Engine-style motion blur.
- 🟡 Berserk: dodge roll/backstep replaced by a dash. Forward = channelled_dash (PoE2 anim, wind-up skipped, 6.5 m burst); back = channelled_dash_backward (5 m); locked-on strafe = forward dash with hips yawed into the travel direction and the torso counter-twisted to the target. Afterimages + dash streak, i-frames, planted landing, carries into locomotion; evade follow-ups (Upward/Lacerate/roll attack) still work. (22:55)
- 🟡 Berserk World Splitter (full-charge rend) leaves a burning flame wall along its whole path for 5–7 s. It uses soft, dense field flame particles (hot root → blood red → black smoke) clumped into licking tongues by moving multi-scale noise, ignites as the rend passes and gutters out unevenly, sheds black demonic smoke, and has 3 flickering lights on the nearest stretch. The particle budget favours the area near the camera. (23:05)
- 🟡 Trails: NO hard slice cut-offs anywhere. Fixed root cause (trail age ran backwards inside every captured segment -> radial slices); every along-trail fade is per-stroke (painted strokes of different lengths, inner strokes die first), edge gleam tapers to a needle. (22:50)
- 🟡 Trail palette: black demonic smoke + deep red with a brief red flash; only a THIN sharp red/white gleam on the cutting edge; no broad white/orange. (22:50)
- 🟡 Skirt alpha cutout must never knock out shadows/AO behind it (no halo in the gaps): GTAO depth/normal prepass and shadow maps use the same cutout + Berserk dissolve as the shaded pass; translucent effects excluded from the depth prepass. (22:45)
- 🟡 SSS (rebuilt 23:15): proper screen-space separable subsurface scattering like Unreal's Subsurface Profile - diffuse/specular split, WORLD-SPACE per-channel scatter distance (R 30 mm, G 12 mm, B 7.5 mm, Burley-like near+tail profile), surface-following (no leaking across depth edges), energy-redistributing composite. The SSS texture is ONLY the colour/amount driver. The old shadow-map transmission hack (the artifacts that lined up with the SSS texture) is removed. Tunable live: GAME.sssPass.distance / .strength / .tail.
- ✅ Soft particles (no clipping through geometry).

## Two forms (23:10)
- 🟡 BONE FORM (default) = frost & chill, spirit, ghostfire, shadow. BERSERK = fire & red flesh (Berserk visuals unchanged - user is happy with them).
- 🟡 Bone form weapon effects (trails, waves, explosions, crackle, gather, splitter, flame wall, lights, impact lens flash, blade glow): black shadow with cyan ghostflame light. One theme uniform re-lights the authored red as cyan; it snaps to red at the transform burst and eases back on exit.
- 🟡 Bone form trails: mostly black shadow smoke, cyan ghost light in thin licks near the edge, blue-white gleam.
- 🟡 World Splitter in bone form glows cyan and leaves a ghostfire wall (the same flame wall, re-lit cyan).
- 🟡 Bone form skull: ghostly cyan glowing eyes in the sockets (soft volumetric glow spheres, occluded by the skull), slight cyan light on the face, NO lens flares; spirit wisps stream from the eyes.
- 🟡 Bone form spirit: ghostfire licking off the blades + cold blade light, ectoplasm wisps, shadow mist sinking off the body, swings tear shadow smoke + ectoplasm off the arc. Enemy-hit blood stays blood.
- 🟡 Berserk unlock: 10 swings in bone form (attacking air counts for the demo) unlock Berserk: red flare in the skull's eyes (pulsing, wide flare on unlock), red embers in the eye wisps and off the blades, a thin red tracer threaded through the cyan trails, "BERSERK READY" toast. Berserk can only be entered when ready (else shows progress n/10).
- 🟡 Berserk runs on a 10 s timer, then powers down by itself (plays the power-down as soon as you're free to act).
- 🟡 Readied Dash (and any lunge with >2.5 m travel or a dash streak) keeps its full travel when used while moving - it is never layered on the upper body.
- 🟡 Berserk eye lens flares are locked to the visor's glowing eye points (found from the visor glow-map texels, carried in head-bone space), and their visibility follows the face's own direction, not the body's. (23:15)
- 🟡 Berserk body/skull emissive is real HDR emission (9x, no longer halved), so it blooms and reads as light. Berserk only. (23:15)
- 🟡 Bone form eyes: bright soft cyan lights INSIDE the skull sockets (like the Berserk-manga Skull Knight ref, but cyan): HDR core spheres that bloom, a soft depth-occluded glow spilling over the socket rims, a cyan light on the face. Socket centres verified on rendered front + 3/4 views; the red Berserk-ready flare uses the same points. (23:10)
- 🟡 World Splitter rend in BONE form leaves a cyan ghostly FREEZE line, not a scorch: a thin glowing cold cyan seam, pale blue-white glazed rime spreading from it with frost-fern veins, a raised ice ridge, twinkling ice-crystal glints; the cold glow lingers then fades (~30 s). Berserk keeps the burn/char. Each mark remembers the form it was made in. (23:20)
- 🟡 The skill is now called WORLD SPLITTER everywhere (HUD charge label, toasts, help, move names). (23:05)
- 🟡 Berserk transform build-up is RED, not blue: the theme turns red from the first moment of the cast. The screen darkens into red-black with a blood-red edge pulse, and dark abyssal plus blood-red streams spiral in from across the arena (logarithmic spirals that tighten and speed up, sprung onto the torso, like the World Splitter blade inflow), culminating in the transform flash. (23:12)
- 🟡 Leaving Berserk (the power-down pose) triggers a blood-red NOVA. ONE continuous expanding RING of energy (not separate blades) at chest height: a crescent-profile band (sharp hot edge, painted streaks, black smoke), slight deceleration, fading out with distance (~22 m). Per-sector collision: the part that hits a wall detonates there and is consumed; dummies it reaches explode like a projectile slash impact. (ring rework 23:25) Energy pours OUT of the body (reverse of the blade inflow): curving outflow threads, an expanding ring of crackle, shed abyssal shadow, plus the release flash, light, lens flash and short slow-mo. The theme stays red until the nova has flown (1.6 s), then returns to ghost cyan. (23:15)
- 🟡 Berserk dashes are DASH ATTACKS. The slashes in the channelled-dash clips are real hits: trails on the swinging blade, damage, and Berserk's wave slice on each swing. No camera shake from the dash streak (it was adding shake every frame). Forward/back/strafe routing and i-frames are unchanged. (23:20)
- 🟡 Berserk ready (bone form): the spirit wisps pouring from the eye sockets turn blood red. Red wisps (same motion and lag as the cyan ones, never re-themed) replace about half of the cyan stream, plus the red embers. (23:28)
- 🟡 Fixed (23:35): white screen on load. Two bugs: (1) the alpha-cutout depth/normal variant injected its code at <common>, which MeshNormalMaterial's fragment shader doesn't have, so GTAO's prepass failed to compile and the screen blew out white; (2) the nova ring's state field had the same name as the nova() method, which threw every frame. Verified: the full game loads headless, and unlock → transform → dash → timed exit + nova runs with zero errors.

## UI (23:45)
- 🟡 Loading screen: dark smoky blood-red background with slow drift, "Beast Shell" in Cormorant SC with a rose gradient, a fine divider with a small red-glowing centrepiece, and "Duelist **Ascendancy** Proof of Concept" with Ascendancy in red (matches the user's reference).
- 🟡 In-game UI: vendored Cormorant Garamond / Cormorant SC (no network), upright only - NO italics anywhere. A bottom bar with a single hairline and one clean line of button prompts. NO flourishes, ornaments, diamonds or patterns in the in-game UI.
- 🟡 No centre-screen banners. "Berserk ready", Berserk start/end and World Splitter tier messages are removed - the game's own effects say it. Remaining notices (camera / motion blur / slow-mo toggles) are small and quiet just above the bar.
- 🟡 Berserk gauge: a subtle label + hairline just above the bar. It fills cyan with bone-form swings, glows red when ready, and drains while Berserk is active.
- 🟡 Nova rework: no geometry ring. The nova is a soft expanding ring of dense field particles launched outward that lag and trail it like the wave-slash wakes, with crackle in the front, shadow left behind and outflow threads from the body. Wall/dummy collision per sector is unchanged.
- 🟡 Berserk body/skull emission reduced to 4x (9x swamped the silhouette into a white blob).
- 🟡 Locked-on side dodge (bone form) / side dash (Berserk): no lateral dodge or roll clip exists in the library (searched all of Animations). It is a quick crouched side-dash built from the strafe-jog cycle: upright, legs stepping sideways, chest and head square to the target, fast lateral travel burst (2.8 m; Berserk 5 m with afterimages + streak), hip dip, natural bank. Follow-ups: Upward Strikes / Lacerate. Forward/back unchanged. (A rotated backstep roll was tried and rejected: the roll tumbles.)
- 🟡 Running feet: the planted-foot pin is bounded (7 cm walking → 2.5 cm sprinting) instead of holding until it gives way, so the leg never over-extends behind and never snaps forward. Lift-off releases gradually. At run speed the feet land closer to the centre line (near crossover) instead of tracking apart. The authored cycle is otherwise kept.
- 🟡 Nova punch (23:55): a THICK, tall, dense ring band (radial depth ~1 m at launch), plus 96 radial burst spokes: fast motion-stretched streaks fired from the body that make the outward force read instantly. Also a refractive shockwave, a stronger lens flash and light, hitstop and shake.
- 🟡 UI: the swap prompt reads "Weapon Swap" (no Merge/Sunder) in the bar and in the controls screen.

## 00:20 batch
- 🟡 Bone and Berserk effects are SEPARATE effects that coexist; nothing re-colours when you change form. Every particle, wave blade, nova, explosion shell/flare, flame-wall stretch, scorch/freeze mark and the light it casts is stamped with its element when it is born (ELEMENT / per-particle form bit / per-instance uniforms), and keeps it for life. A Berserk slash still in flight stays red after you return to bone; a burning wall stays fire, a ghost wall stays ghost; no stray blue or red lights.
- 🟡 World Splitter flame wall. Berserk: a real WALL OF FIRE along the cut - dense hot roots, tall licking tongues 1.5–3 m, embers, black smoke at the crests. Bone: a wall of MISTY GHOST FLAME - lower cold flames wreathed in ground-creeping ectoplasm mist and wisps. Flame/wisp particles are full-bodied (bigger, brighter). The per-form lights stay their own colour.
- 🟡 World Splitter mark lines up with the blade: the front follows the point where the crescent actually meets the ground (it trailed behind the centre).
- 🟡 Freeze line (and burn): no square shape. Large-scale noise swells and narrows the width along the line, both ends taper over metres with ragged edges, and big frost patches break up the edges.
- 🟡 Nova: ONE continuous red energy blade (the same look as the wave slashes: churning body, hot leading edge, torn trailing edge, consumed per section on walls) closed into a ring at chest height and expanding outward. Crisp radial streaks ride and trail just behind it, plus the initial burst spokes. No mist, no white-out flash. Streak particles (kind 8) now render in a crisp full-res pass so they stay sharp lines.
- 🟡 Running legs: through the whole cycle (stance AND swing) each foot tracks a narrow line beside the centre line, so the kick-back tucks in behind. Knees are aimed along the run direction with slight outward splay (never knock-kneed), the swing leg is IK-solved, and the authored foot orientation is kept so the boot doesn't swing out sideways.
- 🟡 "Click to capture mouse…" hint removed.
- 🟡 Weapon swap rebuilt as a fast, punchy procedural upper-body move between the two grips (no more "pocketing" clip). Greatsword → twin blades: the hands RIP apart outward with an overshoot, the greatsword vanishes at the tear and the blades come out of it. Twin blades → greatsword: the hands SNAP together (accelerating, tiny overshoot) into the greatsword grip and it forms at the joining point. At the tear / join: lens flash, light, crackle burst and streaks along the blade line, brief hitstop and shake. Weapons change at that instant; a cancelled swap still completes. (00:30)
- 🟡 Loading screen divider: just the glowing red line, no flourish. (00:25)
- 🟡 Running legs revised: the knees keep their authored aim (the forward pole and outward splay are removed, which had pushed the knees apart). Feet still track a narrow line through the whole cycle, including the swing leg. (00:30)
- 🟡 Running legs (00:40): the raw run/sprint clips are narrow (ankles within ±0.15 m and crossing the centre), so the runtime keeps to that. Each foot tracks within ~3 cm of the centre line through the whole cycle (stance and swing, near-crossover), with knees at their authored aim. The back-kick is reined in so the foot never trails more than ~0.55 m behind the hips (the excess folds up under the body), so there's no over-extended leg whipping forward from far back.
- 🟡 Weapon swap polish: the outgoing weapon disappears on the exact frame of the join/tear (never seen held wrong); the snap joins the moment the hands reach the grip. The flare/flash/streaks happen along the blades' middles (the greatsword, or each twin blade), not floating in front of the character. No hitstop on swap (it read as a stutter).
- 🟡 Performance: the SSS diffuse pass and its blurs run at half resolution (the scatter is a blur anyway).
- 🟡 Leg tempo (00:50): the root cause of the snapping, over-extended feet was that the gait speeds were far above the clips' authored speeds (sprint 6.6 m/s on a 2.96 m/s clip = legs cycling ~2x too fast). The gaits now match the animation: walk 1.35, jog 2.3, run 3.6, sprint 4.7 m/s, lock-on strafe 2.4. The stride allowance is up to 1.22, so cadence stays ~1.0–1.3x the authored tempo. The narrow-track and back-kick limits now kick in from 1.8 m/s. Berserk afterimage speed threshold adjusted to 4.0.
- ℹ️ Idle stance width: measured identical to the authored combat idle (idle_{stance}_01: a staggered 0.77 m stance, left foot forward-left, right foot back-right) - the runtime does not widen it. The library's relaxed idle (idle_relaxed_*, 0.18–0.27 m) is available if a narrower out-of-combat idle is wanted.
- 🟡 (01:05) Run/sprint speeds RESTORED (walk 1.6, jog 3.1, run 4.5, sprint 6.6, lock 3.1). Speeds are never changed to fix animation. Foot fix: the authored run/sprint swings themselves hold the back foot high then drop it in 1-2 frames (run: 0.72 m -> 0.43 m in 2 frames). Each clip's swing height curve is now pre-smoothed over the whole cycle (no lag) with the high hang lowered (sprint apex 0.87 -> ~0.68 m), so the foot comes down along an even arc (max ~0.05 m/frame instead of 0.17). Feet trail back properly again (limit ~0.52 m behind the hips, softened beyond that; stride lengthening mostly forward). The 'carry lifted foot forward' change was removed. Narrow track kept.
- 🟡 Berserk afterimages only on dashes: dodges, dashes, side dashes and attacks with a real dash (≥2.5 m travel or a streak) - never from plain running.
- 🟡 (01:15) Narrower idle stance (both stances): at rest the feet are drawn in toward the hips by IK (lateral offset -45%, stagger -12%: 0.77 m -> ~0.63 m between the feet). The pelvis rises to keep the same knee bend (~2 cm taller), so the authored pose shape is kept. When you come to rest the feet take a short settle step into the narrow stance (no sliding). Blends out as soon as you move or start an action.
- 🟡 (01:25) Running/sprinting feet planted properly: (a) during stance the stride scale is uniform, so a planted foot moves exactly with the ground (the back-kick shaping and the 0.52 m back limit now only act on the SWING foot). Measured planted-foot slip at sprint: 0.22 -> 0.06 m/s. (b) In turns a planted foot stays put sideways (up to 14 cm, leg IK takes the twist) instead of being swept round with the body; the foot pivots gently on the ball. (c) Turns are led by the upper body: the hips and legs lag slightly behind the turn and the spine/chest twist the other way, so the chest and head look into the turn first instead of the whole body pivoting as one block.
- 🟡 Lacerate plays its full series of swings from one press (both stances). It used to stop after the first swing and blend back from mid-combo unless you pressed again. Each follow-up swing re-aims at the target during its wind-up. Roll/dodge can still cancel it.
- 🟡 (01:32) Ready Stance no longer has a Lacerate (user decision). The stance has Readied Dash + Unleash only. Lacerate (full 3-swing series) is the roll / backstep + Heavy follow-up. The prompt and help text are updated.
- 🟡 (02:05) PHOTO MODE (Esc): pauses the whole game (time, particles, cloth, blades frozen) and hides the HUD. Free camera: LMB orbit, RMB pan, wheel zoom. Esc resumes and re-captures the mouse. Bottom bar in the game UI style.
  - Export FBX (ASCII 7.4, Y-up, cm) or GLB: the character exactly as posed (skinned body baked with the current skirt-cloth bone sim, current helmet/visor/skirt set for the form, currently equipped weapons, with mostly-dissolved blades left out), in character space (origin at the feet, facing +Z), with UVs, normals and one named material slot per game material (BeastShellBody_Opaque, BeastShellHelmet, BeastShellBottom, BeastShellGloves, BeastEdge...), so the original texture sets drop straight on in Toolbag. The file name carries form + stance + a number (_00, _01, ...), no date.
  - Verified: the FBX re-imports with three.js FBXLoader (8 meshes, materials, UVs, normals, 189 cm tall). The baked mesh overlaid in the frozen frame matches the live pose exactly.
- 🟡 SSS rebuilt to work like engine subsurface profiles (it was barely doing anything before: the sRGB SSS map multiplied the scattered light down to ~27% red / 10% green / ~0% blue):
  - Diffusion: ALL non-metal diffuse light goes through the screen-space profile blur. The SSS map sets the per-texel scatter amount. A full-res diffuse capture means normal-map detail really softens (waxy), with a half-res blur.
  - Per-form profile: bone = white jade (near-equal wide scatter 2.8/2.6/2.2 cm, cool white-jade tint); Berserk = blood/flesh (red 3.6 cm, green/blue absorbed fast, red tint).
  - Transmission (Jimenez-style): backlight through thin geometry from the sun's and key spotlight's shadow-map thickness (normal-bias corrected, 12-tap Poisson-filtered so no texel blocks). Horn tips, crest spikes, plate rims and blade edges glow when backlit; thick parts don't.
  - Verified with off/on/difference renders, including a dev-only strong backlight test (window.__lightTest).

## Boss: the Arbiter of Divinity (overnight build, from 02:05)
- 🟡 B / D-pad right: DEBUG warp between the temple spawn and the sanctum entrance (fade through black); the real route is on foot (unified map). The bottom bar shows "Warp to Sanctum / Warp to Temple · debug".
- 🟡 Assets: the real Arbiter of Divinity (D:\4.0\art\Models\MONSTERS\ArbiterofDivinity), exported by the Maya worker: the main rig (34 armour meshes, 41+ bind joints incl. fingers), the spear (Weapon attachment), the wings (Wings attachment, 222-joint rig with feather physics joints), and the hair + chain/cloth skirt (Hair/Skirt attachments, physics joints carried into body space through a shared reference bone). Every mesh has its own skin (per-file bind matrices). 39 animation clips are baked with all three rigs (the stale D:/SVN paths are remapped). Clips missing the wings/spear rigs carry them on their sockets (aux_wings_attach / R_Weapon). Textures are converted with the same conventions as BeastShell (NormalGlossAO -> normal + ORM, separate metal, SSS, glow; anisotropic hair from the flow map).
- 🟡 Boss attachment physics: the cloth skirt (7 strips of 4 joints), hair (5 strands), the spear's banner (3 joints) and the six primary-feather chains on the wings run as Verlet chains: pinned at their root bone, pulled back toward the animated pose, with inertia from his movement, gravity, fixed segment lengths, leg-capsule and floor collision. Blinks and resets snap them back. Checked in a stability test: no stretch, no NaNs, the skirt trails about 15-25 cm while walking and turning.
- 🟡 Spear uses its own textures (albedo, normal, ORM, glow, SSS) from the asset folder.
- 🟡 Strike timing comes from the animation: per clip, the spear tip path is measured and automatic strike windows are taken at the tip-speed peaks. The boss AI uses these (hand-tuned for the main attacks, automatic for the ascended moveset).
- 🟡 Arena: a raised marble sanctum (polished, veined; a gold sigil inlay with rings, rays and runes, pulsing faintly), stepped terraces into the void, a broken balustrade (collision), 14 fluted pillars (some shattered, drums lying beside them), ruined arches, a colossal broken halo turning overhead, 8 braziers of white-gold righteous fire, drifting motes of light, a soft column of light from the halo. Its own lighting/fog/sky profile (warm holy key, dark ember sky). Corruption: red veins creep through the floor in phase two.
- 🟡 Fight - phase one: spear thrust (two-hit), low sweep, Swooping Dash (takes wing, dives through where you stood, ground slam), Spear of Heaven (soars, hurls the spear: telegraph + holy-lightning detonation), Holy Lightning (a storm of telegraphed strikes leading your movement), Divine Ire (gather, then a channelled beam that sweeps after you at a limited turn rate, carving the floor), Righteous Fire (white-gold flame aura + burning ground, damages you up close), the long Grand Combo (rare).
- 🟡 Phase two at 55%: Soul Release (invulnerable, a burst of holy lightning, the sanctum corrupts, he ascends: wrath glow), then the ascended moveset (faster, longer combos, Storm Blink - becomes lightning and strikes down behind you), a permanent Righteous Fire aura, bigger storms, longer Divine Ire.
- 🟡 Poise: damage builds stagger. He flinches out of neutral; a full posture break knocks him down (damage x1.6 while down). Damage while airborne is reduced.
- 🟡 Effects (white / gold / red; holy-corrupted): holy ground marks computed in the floor shader (charging sigil telegraphs, blast scars cooling to char with ember cracks, burning ground), fractal branching holy lightning (white-blue core, gold glow, restrikes), a smooth spear trail, the Divine Ire beam, new particle kinds (righteous fire, holy motes, lightning sparks, divine filaments, corrupted ash - never re-themed by bone/berserk), gold "holy blood" bursts when struck. Intensities kept moderate (no white-outs).
- 🟡 Intro: he kneels like a statue at the end of the sanctum; approach and he rises (his emerge cinematic) amid a strike of lightning. The boss bar (name + long thin bar + poise line) fades in.
- 🟡 Death: his death animation, then he dissolves into light; ENEMY FELLED (gold).

## Combat (player)
- 🟡 Health (1000) and stamina (100), thin bars top-left (health chip lingers then drains; low-health pulse). Every attack and dodge costs stamina (light 13, heavy 22, skills 30, dodge 18; sprint drains). Regen after a short pause. At zero you can't attack or dodge.
- 🟡 Taking hits: the authored dodge i-frames apply. Stagger reactions with a procedural recoil (heavy hits throw you further and longer), knockback, blood, a red vignette, shake/hitstop/rumble.
- 🟡 Berserk reworked: only hits that LAND build it (whiffs do nothing). Taking damage knocks the meter back down (and cancels "ready"). While Berserk burns, each landed hit puts time back on the clock. If you take more than 30% of your max health while in it, you're broken out (calm + nova).
- 🟡 Death: a Verlet ragdoll (seeded from the pose and the killing blow) drives the real bones, so armour, weapons and the skirt cloth follow it to the floor. YOU DIED, fade to black, everything resets (in the sanctum: back at its entrance, the Arbiter kneeling again).
- 🟡 Fixed: the first frame's time step could be negative (the rAF timestamp predates the startup clock).

## Rendering - screen-space contact (micro) shadows
- 🟡 Screen-space micro shadows after Bend Studio's approach: a depth prepass, then each pixel marches 20 jittered steps through the depth buffer toward the sun and toward the key spotlight, with a depth-scaled thickness test, edge fade and an edge-aware blur. The result multiplies only the direct sun/spot light inside every lit material (never ambient), so it adds the fine shadowing the shadow map can't resolve: armour plate overlaps, hands on the hilt, feet and toes on the floor, boss armour and feathers. False self-shadowing on flat faces at grazing angles was found in testing and fixed. `?nosscs` turns it off.

## Boss pass from the user's mock-up video (21 Dec) - holy scorching fire
Breakdown: /tmp/out/boss/breakdown.md. The video is one clip, `extended_spear_combo_01` (= the `grand` attack), so it maps beat for beat (clip time = video time - 2.05 s).
- 🟡 Grand combo choreography (bossai.js grandFx): gold crackle on the floor/spear during the wind-up; the blade burns through the whole combo; take-off (ct 4.22) blasts dark smoke along the floor and throws rock chips; while airborne he drifts toward the sanctum centre so the two low laps (r ~8 m) stay inside; the dive slam (ct 5.03) is now an area slam (radius 3.6, heavy, same damage value) that leaves the crater; the planted spear blazes (light shafts, crackle, flickering light) until he tears it out (9.3); fire flares along the crater rim where he skims past it during the laps; the hurled spear (11.97) strikes with a flash and a small burning crater.
- 🟡 Slam: white-gold flash (ground emission + pooled flash light + lens flare, no screen white-out), radial filament burst, gold ground lightning (HolyLightning now has a gold tint), embers, the rim catches fire (righteous-fire particles), dark smoke, 74 debris rocks.
- 🟡 Scorched crater (HolyGround type 4, in the floor shader - no decal): charred rock (char texture + normal), ember specks, molten cracks, gold fissures, hot core, burning streaky rim; cools within ~1.5 s to grey slate plates split by dark gaps (plate boundaries from the char texture, world-space width); ~2.2 s later the plates break away (centre last) leaving fragments, a scorched rim and gold slash lines; 60 more fragments lift and scatter at the break. Swoop slams and Spear-of-Heaven / storm detonations use the same crater (smaller).
- 🟡 Debris: instanced, lit, shadow-casting faceted rocks (220 pool) with per-rock heat glow that cools; ballistic, bounce, settle, sink away.
- 🟡 Slash trails (SpearTrail): heavy cuts reach ~0.7x spear length past the tip and linger longer; noise-warped motion streaks, white-hot leading edge -> gold -> amber, outer rim gleam, dark soot flecks in the tail (premultiplied blending). Heavy cuts also throw embers + gold crackle; low cuts chip the floor (debris + smoke).
- 🟡 Burning blade (BladeFire): flame sheath on the spear head (flares on strikes, steady through the grand combo, the whole spear when planted).
- 🟡 Ground slash marks (HolyGround type 5): where the tip skims the floor during a strike, a seared line (white-gold cooling to amber/red, broken into runs, bowed, soot either side), 6 s.
- 🟡 Verified headless (sanctum, test lighting boosted): grand combo frames at the video's beats, compare sheet /tmp/out/boss/compare.png. Not matched yet: see the boss report (laps rim fire density, smoke reads weakly on the dark sanctum floor, trail streaks still a little regular).

## Boss polish pass (overnight)
- 🟡 Light shaft over the sanctum is now a true volume (ray-marched through the cone per pixel, drawn from its back faces) instead of a glowing shell - correct from outside, at its edge, or standing in it.
- 🟡 Sanctum floor is honed marble (roughness ~0.32-0.5): the low key light no longer pins a hard glare hotspot to the screen edge.
- 🟡 No white-outs: a NaN/Inf kill runs before bloom (a single bad pixel can no longer bloom into a white square), the boss hair gets clean authored tangents (its anisotropic shading was the likely NaN source when he crumples), knockdown/death flashes reduced (0.25->0.08, 0.5->0.15).
- 🟡 Particles fade out near the lens (no screen-filling blobs), and the Spear of Heaven's detonation fire is a low sheet over the scar rather than a column rising into the camera.
- 🟡 Spear trail: soft leading edge, lower gleam, fades near the camera, and keeps fading after his death instead of freezing on screen.
- 🟡 Big-boss camera framing: when the Arbiter is within ~7 m the camera boom eases out (up to 1.4 m) so he never fills the lens.
- 🟡 Verified headless: phase-two transition, ascended thrust/sweep/combo/storm/heaven/blink, phase-two knockdown, boss death + dissolve - all without errors.
- 🟡 Balance: boss HP 5600 -> 3400. At ~60 damage per connecting hit (plus skills, Berserk x1.25 and x1.6 on a downed boss) that is roughly 55 hits, a 3-4 minute fight; his hits stay at ~175-260 (4-5 hits kill you), phase two still at 55%.

## Feedback batch (20-21 Dec) - every item logged
Loading & performance
- 🟡 Loading must be fast with zero stutters in play: shader loops bounded by uniforms (no D3D unrolling), a fixed 6-light pool (light count never changes, so no recompiles), every program compiled against the real render target behind the loading screen (12 s cap), shadow map 4096, foot tables baked to disk, trails/Berserk/arts pre-warmed. Headless: 105 programs at load, none new through warp, intro, attacks, Berserk, swap, arts, dodge. Loading text reads "Loading".
- 🟡 Missing SMAA add-on on the device (404 froze loading) - copied into vendor.
- 🟡 Launches in its own window: PLAY.bat opens Chrome (or Edge) in app mode, maximized, own profile folder (keeps the shader cache between launches), starts the local server if needed.
- 🟡 Performance at large window sizes: internal resolution capped at ~3.7 MP (about 1440p), dynamic resolution (60-100%) holds the frame time, contact shadows at half resolution, no wasted MSAA on the canvas.
Boss
- 🟡 Cloth and hair physics stay ON; the hair/skirt attachment roots are bound to neck/hip (no geometry stretched to the floor); chains collide with legs and floor, never stick.
- 🟡 Skirt (21 Dec): the pelvis section under the hip plates keeps its sculpted skinned shape (first two chain points pinned to the authored pose, upper joint at half swing); the cloth only moves from below the plates down. Headless: physics-on pelvis matches the authored pose.
- 🟡 Holy descent intro (column of light, he falls in with the dissolve reversing, landing blast) replaces the lying-down emerge.
- 🟡 Turns to face you properly (tracking, slow turn in recovery, walks when turning in place).
- 🟡 Damage halved on his attacks; player damage up, World Splitter strongest at full charge. (World Splitter "name needs fixing" - waiting to hear what is wrong.)
- 🟡 Divine Ire beam rebuilt: white-hot core, gold body, writhing filaments, anamorphic source flare fading over a long distance (no hard cut), impact hotspot with sparks, particles streaming, volumetric in-scatter.
- 🟡 Ground effects: crisp self-drawing gold sigils with light shafts and rising motes; Righteous Fire is a soft edgeless pool with a faint rune ring and flame-tongue particles.
- 🟡 Black squares on the boss's chest (21 Dec, found and reproduced headless at ascended_attack_02 0.7 s): stretched shoulder triangles on the torso give a degenerate skinned normal -> NaN in the subsurface capture; the 25-tap H then V subsurface blur spread one bad texel into a NaN RECTANGLE that composited black over the chest. Fix: the SSS blur rejects non-finite taps and the composite never applies an invalid sample. Headless: the black block is gone at that pose. Also: half-float overflow guards (light falloff floor, finite output clamp, overflow stays bright).
Arena & lighting
- 🟡 Arena dark and mostly shadowed, top-down soft key light like the hub's (gaussian falloff, no visible circle), minimal env light, no orange sheen, gold is shiny metal (no emissive), no lava/red cracks on the floor.
- 🟡 Volumetric lighting everywhere: key spot (with its shadow map), effect lights and beams scatter in the haze.
- 🟡 Hub sky darker, less environment light; distant shadow crawl fixed (texel-snapped sun shadow).
- 🟡 Areas are joined physically (unified map); the lighting profile blends at the great doors instead of cutting.
- 🟡 Anti-aliasing (SMAA) + specular AA; chromatic aberration halved; screen-space contact (micro) shadows.
Player
- 🟡 Directional additive hit flinches; no stun-lock (tick damage never staggers, stagger lock window); dodge has i-frames from frame 0.
- 🟡 Test area: Berserk builds per swing and holds while you keep attacking; hit-based build only in the boss room; stamina rules only in the boss room.
- 🟡 Berserk entry heals fully, then drains health slowly; entry synced to the sword-thrust apex: body swap, red nova, wide horizontal filmic eye flare, hitstop, camera kick, rumble.
- 🟡 Bone-form eye wisps leave from the sockets; forehead light toned down in the test area.
- 🟡 Burn/scorch marks: charred fractured ground texture set (Voronoi always broken up by warped Perlin/simplex noise), glowing cracks that cool.
- 🟡 Lock-on reticle: smooth soft-glow UI element, no jitter.
- 🟡 Lunging Strike (renamed from Leaping Strike, L2 + R2 on twin blades, bone form only): the forward stab fires an icy lance - the cinematic beam renderer in a glacial palette, frost glitter shed along it, anamorphic flare, volumetric glow; stops on the first foe in its path with an impact flare and deals a separate hit. Headless-rendered.
- 🟡 Foot IK: per-foot ground height eases in (faster up than down), a swinging foot looks ahead and starts rising before a higher step; never below the real surface. Headless stair climb: per-frame ankle snaps of 12-17 cm per step are gone (now <= ~7-9 cm, normal stride motion). The old test stairs (with the 1 m gap before the landing) are replaced by the unified map's single staircase.
- ❌ Player ragdoll with joint limits and a proper solver.
- 🟡 Unified map (one continuous place, no teleport on the real route): the Temple of Trials (enclosed 30 x 40 m hall, 14 m walls, two colonnades, tall east windows letting moonlight bars in, dark hub light + the soft top-down key light following you) sunk 6.4 m below the sanctum; ONE large straight staircase (14 x 17 cm risers, 38 cm treads, 7 m wide, top step flush with the dais - no gap) for foot IK, plus one slope and three kerbs; an arch west into a rotunda where a great spiral stair (39 x 16 cm steps + landing, ~250 deg around a central column, built from rotated step blocks so collision = what you see) climbs to a railed gallery landing; a roofed gate hall to a pair of huge doors standing open; a causeway over the void to gate posts in the sanctum balustrade (south gate; the pillar ring turned half a bay so no pillar blocks it). The sanctum keeps its look (static architecture merged per material for draw calls; breaches now block the feet). Rules switch at the door threshold (hysteresis 0.3 m): test rules behind, real gameplay (hit-based Berserk, stamina, boss intro when close) beyond; walking back out resets the fight. The light/fog/sky/haze profile blends smoothly from inside the gate hall to the causeway end (eased in time too). B / D-right is now a debug warp only ("Warp to Sanctum/Temple · debug"). Headless walk spawn -> spiral -> doors -> boss: grounded throughout, 16 cm per-step rises only, visual height change <= 5 cm/frame, zone switch at z = doorZ - 0.3, boss intro fires and he fights; no Arbiter/map shader programs compiled during the walk + fight (1 small post program, same as baseline). Open floor of the map is the temple level (World.floorY); blood reflection plane / particle floor clamp / volumetric haze floor follow the level.
UI
- 🟡 Loading screen: transparent PoE2 logo (larger) over the existing background, no red divider, "Beast Shell - Duelist Ascendancy Prototype".
- 🟡 Controller prompt for the sanctum warp (D-pad) visible.

## 21 Dec (afternoon)
- 🟡 Third-person camera centred on the character (shoulder offset removed), raised ~0.22 m so he sits lower in frame, pulled back slightly (4.4 -> 4.75 m).
- 🟡 Lunging Strike lance: thicker (both blades drive one lance, radius 0.2 -> 0.42), holds only through the stab (gone by 0.9 s instead of 1.2 s), faster fade.
- 🟡 Mesh exports are numbered, not dated: BeastShell_<Form>_<Stance>_00, _01, ... (counter per form + stance + format, kept between sessions).
- 🟡 Player skirt layering (legs < skirt < hip plates): rebuilt on a plate rig measured from the mesh (tools/build_plates.py -> assets/plates.json). Side lower tassets get their own hinge joints; the centre-front stack is a rigid chain (skirt_11); no plate is skinned to a thigh any more. The hip junction (upper scales, wings, belt, front top plate, the cloth's waist band) takes the skin weights of the Pants surface under it (sandwich skinning) and the strip roots / plate hinges ride on that same blend (anchors), so the waist no longer shunts out past the plates. Leg colliders are radius profiles built from the real Pants+Boots vertices (knee spikes included) instead of capsules; cloth collides at joints + strip/ring midpoints and is kept behind the plates while under them. A vertex-level pass (src/layering.js) then corrects cloth/plate vertices in bind space after the sim (legs out of cloth and plates, cloth kept under its plate). Rest pose = authored (bind overlaps allowed). Verified with the material-ID pass (5 views x 14 poses, /tmp/out/skirt/id_breakdown.png) and a triangle-intersection metric vs the A-pose: plates x legs 98-353 -> 9-65 tris, skirt x legs ~40-50% lower; NOT zero: residual clipping at the hip crease at full knee-up/back-kick, in the roll and side dash (see report).
- 🟡 Boss hair rig root rebound to chest_jntBnd (where it sits in the source rig, 0.0 cm) instead of the neck.
- 🟡 Boss glow light moved out of his chest to 1.2 m in front and 1.5 m up, falling down across his front (it sat inside the torso: crunchy lighting).
- 🟡 Berserk damage: melee x1.8 (was x1.25), corruption arts (waves, nova, release, explosions, slashes) x1.5.
- 🟡 Bug fixes: effect flash lights were never positioned or lit (a comment swallowed the code) - restored, capped at 40 so they never white out; the full-charge World Splitter wave's hit flash / corruption / knockback was also commented out - restored; isometric camera pivot drop restored.
- 🟡 Fire (21 Dec, flipbook rebuild; renders checked headless, not yet seen by the user): every EXISTING fire is now built the way current engines author it. An offline 2D fluid sim (tools/flame_flipbook.py: buoyancy, vorticity confinement, curl turbulence, MacCormack advection, pressure projection) renders an 8x8 looping flame flipbook (assets/tex/flame_flipbook.webp, R = temperature, G = smoke). Flame particles (kind 12 hellfire / ghostfire, kind 16 holy fire) are upright camera-facing flipbook sprites: random start frame, mirror and tilt, growth over life, temperature erosion as they burn out, blackbody colour ramps per element (holy white-gold / Berserk red / bone cyan via ghostify), a little smoke coverage. They are drawn crisp at full resolution in their own pass (never through the blurred particle haze, which made them blobs), with soft depth fade. Embers (14 / new 22) are thin velocity-stretched streaks.
  - Only the existing fires: arena braziers (+ a few embers), boss Righteous Fire aura (+ a few embers), Berserk World Splitter flame wall (fewer, whole-tongue sprites), bone-form blade ghostfire (licks of a few cm, not bigger than before). No fire added anywhere else. Same placements/footprints.
- 🟡 Particle quality pass (21 Dec): fixed a bug where the per-kind fragment varyings were swallowed by a comment (every kind drew the same strand shape); abyssal shadow (10) and corrupted ash (20) are now noise-eroded billowing smoke puffs instead of dots; holy motes / frost glints softer; holy lightning sparks (18) are crisp short velocity-stretched streaks that fall and bounce off the floor (counts unchanged).
- 🟡 Bone-form colours unified on one cyan (green ~ blue, never deep blue): ghostfire, eyes + eye flare, eye/blade lights, theme re-tint of effects, ghost scorch, corruption light, Lunging Strike ice lance, frost motes.
- 🟡 Debug views (F4 or the debug panel's view menu): Material ID clown pass (Body_Opaque red, Body_Double blue, Bottom green, others hashed, with an on-screen legend), Mesh ID, world normals, lighting only, wireframe. Direct render, no post, effects hidden, alpha cutouts kept.
- 🟡 Berserk red stain can be switched off for previews (BERSERK.uBzTint = 0).
- 🟡 Hip plates with physics: lower side tassets + centre stack are hinged pendulums (inertia, damping, spring to the authored hang, never swing inward) that lift/roll out of the way of the legs via their inner-surface samples and the cloth riding under them; the cloth under a plate rides on it. Still ❌ for 'no clipping anywhere': residual 1-4 cm overlaps in extreme frames (roll, sprint, knee-up crease).
- ❌ Hip plates with physics: plates must ride over the skirt and never be pierced by the thighs (centre-back plate at full back-kick) - no clipping anywhere.

## Environment pass (open grounds + Grand Temple, limestone, z-fighting) - branch env
- 🟡 Map: the enclosed Temple of Trials, rotunda/spiral stair, gate hall and causeway are removed. Now an OPEN moonlit terrace (136 x 118 m, parapets with a 6 m drop to natural ground beyond) with a processional avenue of fluted columns (two broken, drums lying), a west test area (14 x 17 cm flight onto a dais, ~11 deg and ~20 deg slopes onto blocks, 18/28/38 cm kerbs), open ground + 4 dummies east, ruined walls for scale. North: the Grand Temple - 85 x 91 m walled roofless enclosure (16 m walls, pilasters), columned portico (8 columns, entablature, pediment) and ONE monumental staircase (24 m wide, 39 x 16 cm steps + stylobate riser = 6.4 m, cheek walls) up to great doors (8 x 12 m, leaves open inward). Inside: landing + bridge (one extruded slab whose end follows the sanctum disc's own 128-gon) with parapets onto the sanctum; the sanctum's terraces now have risers down to a sunken court. Rules switch on entering the enclosure (MAP.inTemple, hysteresis 0.3 m). Lighting blend is a box: z along the door axis x doorway corridor x sanctum level (y), = 0 anywhere on the terrace / staircase. Headless synchronous walk spawn -> staircase -> doors -> sanctum (walk and sprint): grounded throughout (|y - groundAt| = 0), only 16 cm per-step rises, zone flips at the threshold, k ramps 0 -> 1; real-time headless climb of the whole staircase + through the doors with the camera swinging: no falls, no snaps.
- 🟡 Materials: every environment surface is natural limestone (src/limestone.js; textures from tools/gen_limestone.py -> assets/tex/limestone_{albedo,normal,orm}.webp, 2048/2048/1024, tileable: pores, pits, shell fragments, sediment beds, weathering channels, tooling; roughness ~0.7-0.9). World-space triplanar (sharp blend), per-block random texture offsets + per-block tone, two-octave macro noise; ashlar (walls 1.7 x 0.8 m running bond, jittered/warped/chipped joints), paving 1.8 x 1.25 m, one stone per step with joints across the width, column drums. Joints fade by pixel footprint. One shared program for all world limestone variants (uniform-only differences); textureGrad with derivatives taken outside branches, no loops. Marble removed from the sanctum (floor keeps its gold sigil as real metal; joints now noise-warped).
- 🟡 Z-fighting: rotunda landing blocks (the reported flicker) and the causeway (coplanar with the sanctum disc) are gone. Rule applied throughout world.js/arena.js: no coplanar same-facing overlapping faces - pieces abut edge to edge (one owns each corner) or interpenetrate so hidden faces lie inside volumes; insets are real steps. Not yet verified by the frame-difference test (headless OOM kills interrupted it).
- 🟡 Moon shadow: camera 220 m up-light, 128 m square, far 370 (bias rescaled to ~2.5 cm) so the temple walls' long shadows never pop as you walk; follow key light still shadows only characters.
- 🟡 Every blade projectile and beam leaves a ground damage mark, in both forms (scorchfield.js: a pool of 8 marks; the most-spent mark is reused first, so a fresh World Splitter scar outlives a run of slash marks). Mark types: (1) line furrows: World Splitter rend, lower-tier ground-running splitter waves, a short glowing slice where a flying wave cuts into the floor, and the Lunging Strike lance's frozen furrow under the beam; (2) radial cracked craters: explosions where waves detonate (on the ground or on the wall they hit), the splitter's blade impact, a large radial burst under the Berserk nova (enter and leave), and the lance's strike point. Marks are sized to the attack, and small marks cool and fade faster (life scale). Berserk marks are the charred burn with a molten slice. Bone-form marks are the same crack language in the bone palette: dark frozen ground with pale rime grit and glossy glaze, with cracks glowing cyan and cooling to dark; this replaces the old thin freeze line. Rising embers and smoke (burn) or frost glitter (frost) come off fresh marks near the camera. Shader: a uniform-bounded loop with a cheap per-mark reject first, no texture/gradient ops in the loop, and the frost and burn paths share one body (the old separate frost branch is gone). Checked by eye in headless renders: bone rend, lance and tier furrows on the terrace; a Berserk crater, a bone crater and a burn slice; /tmp/out/splitter/marks.png. NOT verified: the full Berserk set (slash, low wave, nova, tier wave) as fired in play, and anything in the sanctum. Those runs lost the WebGL context or crashed the browser on the overloaded test machine. The compile test could not be compared reliably: the base master already fails to precompile in this environment (59 programs, Arbiter shader errors).

