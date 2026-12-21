# Audio credits and licences

All game audio is in the `sfx_*.ogg` atlases in this folder (Opus, sliced at load by `src/audio.js` from `manifest.json`).
v5 (current, dark fantasy only): every combat / VFX / foley / ambience sound is built from REAL RECORDINGS (trimmed, peak-aligned to the
game's timing, pitched, EQ'd and layered 2-4 deep) by `tools/audio/gen_rec.py`; packed by `tools/audio/encode.sh`.
A quiet synthesised sub-bass sweetener sits under the biggest impacts only.

## Recorded sources - all CC0 1.0 (public domain, https://creativecommons.org/publicdomain/zero/1.0/)
OpenGameArt.org packs, fetched from the CC0 mirrors at github.com/zuujis-cc0 (each mirror keeps the original source URL
per file). Licence verified on the original OpenGameArt pages for the core combat packs ("Medieval Sound Effects - weapon
impacts / textures": FreeFirearmsSFX / Still North Media, CC0; "Fantasy weapons and apparel SFX library": CC0;
"20 sword sound effects": StarNinjas, CC0; "Fireball": Julien Matthey, CC0).

| Pack (OpenGameArt slug) | Original page | Mirror | Files used |
| --- | --- | --- | --- |
| `10-impactshield-blocks` | https://opengameart.org/content/10-impactshield-blocks | github.com/zuujis-cc0/opengameart-sound-effect-9 | impact.10, impact.3, impact.6, impact.7 |
| `12-wet-towel-hittingfallingpunching-floor-sounds` | https://opengameart.org/content/12-wet-towel-hittingfallingpunching-floor-sounds | github.com/zuujis-cc0/opengameart-sound-effect-12 | wet_towel_on_floor-01, wet_towel_on_floor-02, wet_towel_on_floor-03, wet_towel_on_floor-04, wet_towel_on_floor-05, wet_towel_on_floor-07, wet_towel_on_floor-08, wet_towel_on_floor-09, wet_towel_on_floor-10, wet_towel_on_floor-11, wet_towel_on_floor-12 |
| `37-hitspunches` | https://opengameart.org/content/37-hitspunches | github.com/zuujis-cc0/opengameart-sound-effect-12 | hit06.mp3, hit07.mp3, hit08.mp3, hit09.mp3, hit13.mp3, hit14.mp3, hit16.mp3, hit18.mp3, hit20.mp3, hit23.mp3, hit26.mp3, hit29.mp3, hit33.mp3, hit35.mp3, hit36.mp3 |
| `40-wet-towel-clubpoundhitattack-sounds` | https://opengameart.org/content/40-wet-towel-clubpoundhitattack-sounds | github.com/zuujis-cc0/opengameart-sound-effect-12 | wet_towel_on_body-01, wet_towel_on_body-02, wet_towel_on_body-04, wet_towel_on_body-06, wet_towel_on_body-07, wet_towel_on_body-08, wet_towel_on_body-09, wet_towel_on_body-10, wet_towel_on_body-12, wet_towel_on_body-13, wet_towel_on_body-15, wet_towel_on_body-16, wet_towel_on_body-17, wet_towel_on_body-19, wet_towel_on_body-20, wet_towel_on_body-25, wet_towel_on_body-26, wet_towel_on_body-27, wet_towel_on_body-28, wet_towel_on_body-29, wet_towel_on_body-31, wet_towel_on_body-33, wet_towel_on_body-34, wet_towel_on_body-38, wet_towel_on_body-39 |
| `5-break-crunch-impacts` | https://opengameart.org/content/5-break-crunch-impacts | github.com/zuujis-cc0/opengameart-sound-effect-12 | impactcrunch01.mp3, impactcrunch02.mp3, impactcrunch03.mp3, impactcrunch04.mp3, impactcrunch05.mp3 |
| `8-wet-squish-slurp-impacts` | https://opengameart.org/content/8-wet-squish-slurp-impacts | github.com/zuujis-cc0/opengameart-sound-effect-12 | impactsplat01.mp3, impactsplat02.mp3, impactsplat03.mp3, impactsplat04.mp3, impactsplat05.mp3, impactsplat06.mp3, impactsplat07.mp3, impactsplat08.mp3 |
| `air-woosh-move` | https://opengameart.org/content/air-woosh-move | github.com/zuujis-cc0/opengameart-sound-effect-9 | air_move |
| `battle-sound-effects` | https://opengameart.org/content/battle-sound-effects | github.com/zuujis-cc0/opengameart-sound-effect-12 | swish_3 |
| `breaking-rock` | https://opengameart.org/content/breaking-rock | github.com/zuujis-cc0/opengameart-sound-effect-9 | rock_break_0 |
| `cannon-hit` | https://opengameart.org/content/cannon-hit | github.com/zuujis-cc0/opengameart-sound-effect-9 | cannon_hit_0 |
| `catching-fire` | https://opengameart.org/content/catching-fire | github.com/zuujis-cc0/opengameart-sound-effect-10 | flame_0 |
| `cave-in` | https://opengameart.org/content/cave-in | github.com/zuujis-cc0/opengameart-sound-effect-9 | cave_in_-_starninjas_0 |
| `chunky-explosion` | https://opengameart.org/content/chunky-explosion | github.com/zuujis-cc0/opengameart-sound-effect-11 | Chunky_Explosion |
| `deep-bone-crackbreak-sfx` | https://opengameart.org/content/deep-bone-crackbreak-sfx | github.com/zuujis-cc0/opengameart-sound-effect-8 | Deep_Break_1, Deep_Break_10, Deep_Break_2, Deep_Break_3, Deep_Break_4, Deep_Break_5, Deep_Break_6, Deep_Break_7, Deep_Break_8, Deep_Break_9 |
| `different-steps-on-wood-stone-leaves-gravel-and-mud` | https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud | github.com/zuujis-cc0/opengameart-sound-effect-11 | gravel |
| `dragon-flap-0` | https://opengameart.org/content/dragon-flap-0 | github.com/zuujis-cc0/opengameart-sound-effect-9 | dragonflap |
| `earthquake-and-open-sesame` | https://opengameart.org/content/earthquake-and-open-sesame | github.com/zuujis-cc0/opengameart-sound-effect-11 | shake |
| `explosion-somewhere-far` | https://opengameart.org/content/explosion-somewhere-far | github.com/zuujis-cc0/opengameart-sound-effect-11 | explosion_somewhere_far |
| `fantasy-weapons-and-apparel-sfx-library` | https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library | github.com/zuujis-cc0/opengameart-sound-effect-11 | belt-buckle-01, belt-buckle-02, belt-buckle-03, belt-buckle-04, belt-buckle-05, boots-leather-jump-01, boots-leather-jump-02, boots-leather-jump-03, boots-leather-step-01, boots-leather-step-02, boots-leather-step-03, boots-leather-step-04, sheath-squeeze-01, sheath-squeeze-02, sheath-squeeze-03, sheath-squeeze-04, sheath-squeeze-05 |
| `fantozzis-footsteps-grasssand-stone` | https://opengameart.org/content/fantozzis-footsteps-grasssand-stone | github.com/zuujis-cc0/opengameart-sound-effect-11 | Fantozzi-StoneL1, Fantozzi-StoneL2, Fantozzi-StoneL3, Fantozzi-StoneR1, Fantozzi-StoneR2, Fantozzi-StoneR3 |
| `fire-crackling` | https://opengameart.org/content/fire-crackling | github.com/zuujis-cc0/opengameart-sound-effect-11 | fire-1, fire-1_0 |
| `fireball-1` | https://opengameart.org/content/fireball-1 | github.com/zuujis-cc0/opengameart-sound-effect-11 | 105016__julien-matthey__jm-fx-fireball-01 |
| `fleshy-bone-breaksnap-sfx` | https://opengameart.org/content/fleshy-bone-breaksnap-sfx | github.com/zuujis-cc0/opengameart-sound-effect-8 | Wet_Break_1, Wet_Break_10, Wet_Break_2, Wet_Break_3, Wet_Break_4, Wet_Break_5, Wet_Break_6, Wet_Break_7, Wet_Break_8, Wet_Break_9 |
| `footsteps-leather-cloth-armor` | https://opengameart.org/content/footsteps-leather-cloth-armor | github.com/zuujis-cc0/opengameart-sound-effect-11 | step_metal, step_metal_2, step_metal_3, step_metal_4 |
| `heartbeat-sounds` | https://opengameart.org/content/heartbeat-sounds | github.com/zuujis-cc0/opengameart-sound-effect-11 | heartbeat_fast_0, heartbeat_slow_0 |
| `hit-sounds` | https://opengameart.org/content/hit-sounds | github.com/zuujis-cc0/opengameart-sound-effect-11 | Hard_Hits, Hard_Metal_Hits, Metal_Hit, Metal_Hit_1, Metal_Hit_2, Metal_Hit_4, Metal_Hit_6, Wood_Hits, Wood_Hits_1 |
| `ice-breakingshattering` | https://opengameart.org/content/ice-breakingshattering | github.com/zuujis-cc0/opengameart-sound-effect-11 | LedasLuzta, LedasLuzta2, LedasLuzta33, LedasLuzta4, LedasLuzta5 |
| `large-wings-flap` | https://opengameart.org/content/large-wings-flap | github.com/zuujis-cc0/opengameart-sound-effect-9 | wings_flap_large |
| `medieval-sound-effects-weapon-impacts` | https://opengameart.org/content/medieval-sound-effects-weapon-impacts | github.com/zuujis-cc0/opengameart-sound-effect-8 | Axe_Norse_Sword_Blade_on_Blade, Dagger_Katana_Blade_on_Blade, Mace_Norse_Sword_Blade, Spear_Katana_Blade_on_Blade |
| `medieval-sound-effects-weapon-textures` | https://opengameart.org/content/medieval-sound-effects-weapon-textures | github.com/zuujis-cc0/opengameart-sound-effect-8 | Dagger_Draw_Fast, Katana_Draw_Fast, Katana_Swing, Sabre_Draw_Fast |
| `mild-wind-background-noise` | https://opengameart.org/content/mild-wind-background-noise | github.com/zuujis-cc0/opengameart-sound-effect-9 | wind_background_noise_2 |
| `muffled-distant-explosion` | https://opengameart.org/content/muffled-distant-explosion | github.com/zuujis-cc0/opengameart-sound-effect-11 | NenadSimic_-_Muffled_Distant_Explosion |
| `rain-long-thunder` | https://opengameart.org/content/rain-long-thunder | github.com/zuujis-cc0/opengameart-sound-effect-9 | rain-thunder |
| `rumble-fx` | https://opengameart.org/content/rumble-fx | github.com/zuujis-cc0/opengameart-sound-effect-9 | rumble |
| `swish-bamboo-stick-weapon-swhoshes` | https://opengameart.org/content/swish-bamboo-stick-weapon-swhoshes | github.com/zuujis-cc0/opengameart-sound-effect-12 | swosh-01, swosh-02, swosh-03, swosh-04, swosh-05, swosh-06, swosh-07, swosh-08, swosh-09, swosh-10, swosh-11, swosh-12, swosh-13, swosh-14, swosh-16, swosh-18, swosh-21, swosh-40, swosh-43 |
| `swishes-sound-pack` | https://opengameart.org/content/swishes-sound-pack | github.com/zuujis-cc0/opengameart-sound-effect-12 | swish-12, swish-6, swish-7, swish-8 |
| `wind-hit-time-morph` | https://opengameart.org/content/wind-hit-time-morph | github.com/zuujis-cc0/opengameart-sound-effect-12 | qubodup-megaswosh1, qubodup-megaswosh2, qubodup-slomo1 |

## Freesound recordings via the Cataclysm: DDA "CC-Sounds" soundpack (github.com/Fris0uman/CDDA-Soundpacks) - per-file licences
Attribution (required for the CC BY 3.0 files, https://creativecommons.org/licenses/by/3.0/): the recordings below, by their authors, edited (trimmed, pitched, EQ'd, layered) into the game's hit sounds.

| File | Author | Licence | Original |
| --- | --- | --- | --- |
| big_bash_flesh_1 | SilverIllusionist | CC BY 3.0 | https://freesound.org/people/SilverIllusionist/sounds/470587/ |
| big_bash_flesh_2 | original_sound | CC BY 3.0 | https://freesound.org/people/original_sound/sounds/376818/ |
| big_cutting_flesh_1 | Aris621 | CC BY 3.0 | https://freesound.org/people/Aris621/sounds/478145/ |
| big_cutting_flesh_2 | Aris621 | CC BY 3.0 | https://freesound.org/people/Aris621/sounds/435238/ |
| big_stabbing_flesh_1 | magnuswaker | CC0 | https://freesound.org/people/magnuswaker/sounds/522091/ |
| big_stabbing_flesh_3 | magnuswaker | CC0 | https://freesound.org/people/magnuswaker/sounds/530117/ |
| small_cutting_flesh_2 | Mixedupmoviestuff | CC0 | https://freesound.org/people/Mixedupmoviestuff/sounds/179222/ |
| small_cutting_flesh_3 | LittleRobotSoundFactory | CC BY 3.0 | https://freesound.org/people/LittleRobotSoundFactory/sounds/270478/ |
| small_stabbing_flesh_3 | Podcapocalipsis | CC0 | https://freesound.org/people/Podcapocalipsis/sounds/521030/ |
| small_stabbing_flesh_4 | Podcapocalipsis | CC0 | https://freesound.org/people/Podcapocalipsis/sounds/521030/ |

## Not used (dropped)
- Musical / tonal: bell-dingschimes, 4-metal-dingsrings, magic-spell-sfx, cure-magic, fantasy-magic-spell, spell-sounds, teleport-spell, earth-element-magic-spell, 3-dark-magic-spells, dark-ambiences, loopable-dungeon-ambience, ghost-breath, whistling 'wind' takes, Kenney interface ticks, all v1 synthesised drones / hums / stingers.
- Sci-fi / designed: electricity-game-sound-pack, electricity-sound-effects-0, mech-stomp-step-sound, freeze-spell-0, ice-spells, fire-staff-sound-effects, explosions-4, explosion-0, explosion-8; thin knife swings (20-sword-sound-effects).

## Synthesised
- None (v4: every layer is a real recording; the low-end weight is low-passed real impacts).

CC BY 3.0 files are listed with their authors above. No CC-BY-SA or GPL material is included.
