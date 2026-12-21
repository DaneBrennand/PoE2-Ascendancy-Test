# Audio credits and licences

All game audio is in the `sfx_*.ogg` atlases in this folder (Opus, sliced at load by `src/audio.js` from `manifest.json`).
v2/v3 (current): every combat / VFX / foley / ambience sound is built from REAL RECORDINGS (trimmed, peak-aligned to the
game's timing, pitched, EQ'd and layered 2-4 deep) by `tools/audio/gen_rec.py`; packed by `tools/audio/encode.sh`.
A quiet synthesised sub-bass sweetener sits under the biggest impacts only.

## Recorded sources - all CC0 1.0 (public domain, https://creativecommons.org/publicdomain/zero/1.0/)
OpenGameArt.org packs, fetched from the CC0 mirrors at github.com/zuujis-cc0 (each mirror keeps the original source URL
per file). Licence verified on the original OpenGameArt pages for the core combat packs ("Medieval Sound Effects - weapon
impacts / textures": FreeFirearmsSFX / Still North Media, CC0; "Fantasy weapons and apparel SFX library": CC0;
"20 sword sound effects": StarNinjas, CC0; "Fireball": Julien Matthey, CC0).

| Pack (OpenGameArt slug) | Original page | Mirror | Files used |
| --- | --- | --- | --- |
| `10-impactshield-blocks` | https://opengameart.org/content/10-impactshield-blocks | github.com/zuujis-cc0/opengameart-sound-effect-9 | impact.10, impact.3, impact.4, impact.5, impact.7 |
| `3-dark-magic-spells` | https://opengameart.org/content/3-dark-magic-spells | github.com/zuujis-cc0/opengameart-sound-effect-12 | fout-01, fout-02, fout-03 |
| `37-hitspunches` | https://opengameart.org/content/37-hitspunches | github.com/zuujis-cc0/opengameart-sound-effect-12 | hit01.mp3, hit05.mp3, hit07.mp3, hit08.mp3, hit09.mp3, hit12.mp3, hit13.mp3, hit14.mp3, hit16.mp3, hit17.mp3, hit18.mp3, hit21.mp3, hit24.mp3, hit27.mp3, hit28.mp3, hit32.mp3, hit33.mp3, hit35.mp3, hit36.mp3 |
| `4-metal-dingsrings` | https://opengameart.org/content/4-metal-dingsrings | github.com/zuujis-cc0/opengameart-sound-effect-9 | ding.1, ding.2, ding.3 |
| `40-wet-towel-clubpoundhitattack-sounds` | https://opengameart.org/content/40-wet-towel-clubpoundhitattack-sounds | github.com/zuujis-cc0/opengameart-sound-effect-12 | wet_towel_on_body-02, wet_towel_on_body-04, wet_towel_on_body-05, wet_towel_on_body-06, wet_towel_on_body-07, wet_towel_on_body-08, wet_towel_on_body-09, wet_towel_on_body-10, wet_towel_on_body-11, wet_towel_on_body-12, wet_towel_on_body-13, wet_towel_on_body-14, wet_towel_on_body-15, wet_towel_on_body-16, wet_towel_on_body-18, wet_towel_on_body-19, wet_towel_on_body-20, wet_towel_on_body-22, wet_towel_on_body-24, wet_towel_on_body-25, wet_towel_on_body-26, wet_towel_on_body-27, wet_towel_on_body-29, wet_towel_on_body-30, wet_towel_on_body-31, wet_towel_on_body-33, wet_towel_on_body-35, wet_towel_on_body-37, wet_towel_on_body-39, wet_towel_on_body-40 |
| `5-break-crunch-impacts` | https://opengameart.org/content/5-break-crunch-impacts | github.com/zuujis-cc0/opengameart-sound-effect-12 | impactcrunch01.mp3, impactcrunch02.mp3, impactcrunch03.mp3, impactcrunch04.mp3, impactcrunch05.mp3 |
| `8-wet-squish-slurp-impacts` | https://opengameart.org/content/8-wet-squish-slurp-impacts | github.com/zuujis-cc0/opengameart-sound-effect-12 | impactsplat01.mp3, impactsplat02.mp3, impactsplat03.mp3, impactsplat04.mp3, impactsplat05.mp3, impactsplat06.mp3, impactsplat07.mp3, impactsplat08.mp3 |
| `air-woosh-move` | https://opengameart.org/content/air-woosh-move | github.com/zuujis-cc0/opengameart-sound-effect-9 | air_move |
| `battle-sound-effects` | https://opengameart.org/content/battle-sound-effects | github.com/zuujis-cc0/opengameart-sound-effect-12 | swish_2, swish_3, swish_4 |
| `bell-dingschimes` | https://opengameart.org/content/bell-dingschimes | github.com/zuujis-cc0/opengameart-sound-effect-11 | bell_ding1, bell_ding2, bell_ding3, bell_ding4 |
| `breaking-rock` | https://opengameart.org/content/breaking-rock | github.com/zuujis-cc0/opengameart-sound-effect-9 | rock_break_0 |
| `cannon-hit` | https://opengameart.org/content/cannon-hit | github.com/zuujis-cc0/opengameart-sound-effect-9 | cannon_hit_0 |
| `catching-fire` | https://opengameart.org/content/catching-fire | github.com/zuujis-cc0/opengameart-sound-effect-10 | flame_0 |
| `cave-in` | https://opengameart.org/content/cave-in | github.com/zuujis-cc0/opengameart-sound-effect-9 | cave_in_-_starninjas_0 |
| `chunky-explosion` | https://opengameart.org/content/chunky-explosion | github.com/zuujis-cc0/opengameart-sound-effect-11 | Chunky_Explosion |
| `cure-magic` | https://opengameart.org/content/cure-magic | github.com/zuujis-cc0/opengameart-sound-effect-8 | Cure1, Cure2, Cure3, Cure4, Cure5 |
| `dark-ambiences` | https://opengameart.org/content/dark-ambiences | github.com/zuujis-cc0/opengameart-sound-effect-11 | ambience-1 |
| `different-steps-on-wood-stone-leaves-gravel-and-mud` | https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud | github.com/zuujis-cc0/opengameart-sound-effect-11 | gravel |
| `dragon-flap-0` | https://opengameart.org/content/dragon-flap-0 | github.com/zuujis-cc0/opengameart-sound-effect-9 | dragonflap |
| `dripping-water-loop` | https://opengameart.org/content/dripping-water-loop | github.com/zuujis-cc0/opengameart-sound-effect-12 | atmosbasement.mp3_ |
| `earth-element-magic-spell` | https://opengameart.org/content/earth-element-magic-spell | github.com/zuujis-cc0/opengameart-sound-effect-11 | Earth_Element_Magic_Spell_0, Earth_Element_Magic_Spell_3 |
| `electricity-game-sound-pack` | https://opengameart.org/content/electricity-game-sound-pack | github.com/zuujis-cc0/opengameart-sound-effect-8 | charge, chargestart, deathboom, hit, powerdown, powerup, recharge, shieldhit, snaploop, teleport_1, turbo |
| `electricity-sound-effects-0` | https://opengameart.org/content/electricity-sound-effects-0 | github.com/zuujis-cc0/opengameart-sound-effect-9 | spark |
| `explosion-0` | https://opengameart.org/content/explosion-0 | github.com/zuujis-cc0/opengameart-sound-effect-11 | explosion |
| `explosion-8` | https://opengameart.org/content/explosion-8 | github.com/zuujis-cc0/opengameart-sound-effect-9 | explosion_1 |
| `explosion-somewhere-far` | https://opengameart.org/content/explosion-somewhere-far | github.com/zuujis-cc0/opengameart-sound-effect-11 | explosion_somewhere_far |
| `explosions-4` | https://opengameart.org/content/explosions-4 | github.com/zuujis-cc0/opengameart-sound-effect-9 | explosion1_0, explosion2, explosion3, explosions4 |
| `fantasy-magic-spell` | https://opengameart.org/content/fantasy-magic-spell | github.com/zuujis-cc0/opengameart-sound-effect-9 | fantasy_magic_button_1 |
| `fantasy-weapons-and-apparel-sfx-library` | https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library | github.com/zuujis-cc0/opengameart-sound-effect-11 | belt-buckle-01, belt-buckle-02, belt-buckle-03, belt-buckle-04, belt-buckle-05, boots-leather-jump-01, boots-leather-jump-02, boots-leather-jump-03, boots-leather-step-01, boots-leather-step-02, boots-leather-step-03, boots-leather-step-04, sheath-squeeze-03, sheath-squeeze-04, sheath-squeeze-05 |
| `fantozzis-footsteps-grasssand-stone` | https://opengameart.org/content/fantozzis-footsteps-grasssand-stone | github.com/zuujis-cc0/opengameart-sound-effect-11 | Fantozzi-StoneL1, Fantozzi-StoneL2, Fantozzi-StoneL3, Fantozzi-StoneR1, Fantozzi-StoneR2, Fantozzi-StoneR3 |
| `fire-crackling` | https://opengameart.org/content/fire-crackling | github.com/zuujis-cc0/opengameart-sound-effect-11 | fire-1, fire-1_0 |
| `fire-staff-sound-effects` | https://opengameart.org/content/fire-staff-sound-effects | github.com/zuujis-cc0/opengameart-sound-effect-9 | LEGIT_FIR_Fire_Staff_1-Audio, LEGIT_FIR_Fire_Staff_3-Audio, LEGIT_FIR_Fire_Staff_7-Audio, LEGIT_FIR_Fire_Staff_9-Audio |
| `fireball-1` | https://opengameart.org/content/fireball-1 | github.com/zuujis-cc0/opengameart-sound-effect-11 | 105016__julien-matthey__jm-fx-fireball-01 |
| `fleshy-bone-breaksnap-sfx` | https://opengameart.org/content/fleshy-bone-breaksnap-sfx | github.com/zuujis-cc0/opengameart-sound-effect-8 | Wet_Break_1, Wet_Break_10, Wet_Break_2, Wet_Break_3, Wet_Break_4, Wet_Break_5, Wet_Break_6, Wet_Break_8, Wet_Break_9 |
| `footsteps-leather-cloth-armor` | https://opengameart.org/content/footsteps-leather-cloth-armor | github.com/zuujis-cc0/opengameart-sound-effect-11 | step_metal, step_metal_2, step_metal_3, step_metal_4 |
| `freeze-spell-0` | https://opengameart.org/content/freeze-spell-0 | github.com/zuujis-cc0/opengameart-sound-effect-11 | freeze |
| `ghost-breath` | https://opengameart.org/content/ghost-breath | github.com/zuujis-cc0/opengameart-sound-effect-12 | ghostbreath |
| `heartbeat-sounds` | https://opengameart.org/content/heartbeat-sounds | github.com/zuujis-cc0/opengameart-sound-effect-11 | heartbeat_fast_0, heartbeat_slow_0 |
| `hit-sounds` | https://opengameart.org/content/hit-sounds | github.com/zuujis-cc0/opengameart-sound-effect-11 | Hard_Hits, Hard_Metal_Hits, Metal_Hit, Metal_Hit_1, Metal_Hit_2, Metal_Hit_4, Metal_Hit_5, Metal_Hit_6, Wood_Hits, Wood_Hits_1, Wood_Hits_2 |
| `ice-breakingshattering` | https://opengameart.org/content/ice-breakingshattering | github.com/zuujis-cc0/opengameart-sound-effect-11 | LedasLuzta, LedasLuzta2, LedasLuzta33, LedasLuzta4, LedasLuzta5 |
| `ice-spells` | https://opengameart.org/content/ice-spells | github.com/zuujis-cc0/opengameart-sound-effect-12 | coldsnap, ice |
| `large-wings-flap` | https://opengameart.org/content/large-wings-flap | github.com/zuujis-cc0/opengameart-sound-effect-9 | wings_flap_large |
| `loopable-dungeon-ambience` | https://opengameart.org/content/loopable-dungeon-ambience | github.com/zuujis-cc0/opengameart-sound-effect-11 | dungeon_ambient_1_0 |
| `magic-spell-sfx` | https://opengameart.org/content/magic-spell-sfx | github.com/zuujis-cc0/opengameart-sound-effect-11 | magical_2, magical_3 |
| `mech-stomp-step-sound` | https://opengameart.org/content/mech-stomp-step-sound | github.com/zuujis-cc0/opengameart-sound-effect-11 | stomp |
| `medieval-sound-effects-weapon-impacts` | https://opengameart.org/content/medieval-sound-effects-weapon-impacts | github.com/zuujis-cc0/opengameart-sound-effect-8 | Axe_Norse_Sword_Blade_on_Blade, Axe_Sabre_Blade_on_Blade, Dagger_Katana_Blade_on_Blade, Mace_Katana_Blade, Mace_Norse_Sword_Blade, Spear_Katana_Blade_on_Blade |
| `medieval-sound-effects-weapon-textures` | https://opengameart.org/content/medieval-sound-effects-weapon-textures | github.com/zuujis-cc0/opengameart-sound-effect-8 | Axe_Swing, Dagger_Draw_Fast, Dagger_Swing, Katana_Draw_Fast, Katana_Swing, Sabre_Draw_Fast, Seax_Swing |
| `rain-long-thunder` | https://opengameart.org/content/rain-long-thunder | github.com/zuujis-cc0/opengameart-sound-effect-9 | rain-thunder |
| `spell-sounds` | https://opengameart.org/content/spell-sounds | github.com/zuujis-cc0/opengameart-sound-effect-12 | electricspell, electricspell2 |
| `swishes-sound-pack` | https://opengameart.org/content/swishes-sound-pack | github.com/zuujis-cc0/opengameart-sound-effect-12 | swish-1, swish-10, swish-12, swish-13, swish-2, swish-3, swish-4, swish-5, swish-6, swish-7 |
| `teleport-spell` | https://opengameart.org/content/teleport-spell | github.com/zuujis-cc0/opengameart-sound-effect-12 | teleport |
| `wind` | https://opengameart.org/content/wind | github.com/zuujis-cc0/opengameart-sound-effect-11 | Wind, Wind2 |
| `wind-whoosh-loop` | https://opengameart.org/content/wind-whoosh-loop | github.com/zuujis-cc0/opengameart-sound-effect-10 | wind_woosh_loop |

## Kenney (www.kenney.nl) - CC0 1.0
- Interface Sounds: `tick_001`, `tick_002`, `click_002` (lock-on / lock-off / UI click, layered with tones) - official zip mirrored at github.com/mge372585-png/kenney-audio-packs.

## Synthesised (original, this project)
- Phase-two corrupted drone bed and the sanctum's faint holy hum (under recorded fire / room tone); sub-bass sweeteners.

No CC-BY, CC-BY-SA or GPL material is included.
