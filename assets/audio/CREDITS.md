# Audio credits and licences

All game audio is in the `sfx_*.ogg` atlases in this folder (Opus, sliced at load by `src/audio.js` from `manifest.json`).
v7 (current, dark fantasy only): every combat / VFX / foley / ambience sound is built from REAL RECORDINGS (trimmed, peak-aligned to the
game's timing, pitched, EQ'd and layered 2-4 deep) by `tools/audio/gen_rec.py`; packed by `tools/audio/encode.sh`.
A quiet synthesised sub-bass sweetener sits under the biggest impacts only.

## Recorded sources - all CC0 1.0 (public domain, https://creativecommons.org/publicdomain/zero/1.0/)
OpenGameArt.org packs, fetched from the CC0 mirrors at github.com/zuujis-cc0 (each mirror keeps the original source URL
per file). Licence verified on the original OpenGameArt pages for the core combat packs ("Medieval Sound Effects - weapon
impacts / textures": FreeFirearmsSFX / Still North Media, CC0; "Fantasy weapons and apparel SFX library": CC0;
"20 sword sound effects": StarNinjas, CC0; "Fireball": Julien Matthey, CC0).

| Pack (OpenGameArt slug) | Original page | Mirror | Files used |
| --- | --- | --- | --- |
| `10-impactshield-blocks` | https://opengameart.org/content/10-impactshield-blocks | github.com/zuujis-cc0/opengameart-sound-effect-9 | impact.1, impact.2, impact.4, impact.8 |
| `12-wet-towel-hittingfallingpunching-floor-sounds` | https://opengameart.org/content/12-wet-towel-hittingfallingpunching-floor-sounds | github.com/zuujis-cc0/opengameart-sound-effect-12 | wet_towel_on_floor-01, wet_towel_on_floor-02, wet_towel_on_floor-03, wet_towel_on_floor-04, wet_towel_on_floor-05, wet_towel_on_floor-06, wet_towel_on_floor-07, wet_towel_on_floor-08, wet_towel_on_floor-09, wet_towel_on_floor-10, wet_towel_on_floor-11, wet_towel_on_floor-12 |
| `150-combat-sound-effects` | https://opengameart.org/content/150-combat-sound-effects | github.com/zuujis-cc0/opengameart-sound-effect | explosion_crunch_000, explosion_crunch_001 |
| `40-wet-towel-clubpoundhitattack-sounds` | https://opengameart.org/content/40-wet-towel-clubpoundhitattack-sounds | github.com/zuujis-cc0/opengameart-sound-effect-12 | wet_towel_on_body-07, wet_towel_on_body-08, wet_towel_on_body-09, wet_towel_on_body-10, wet_towel_on_body-11, wet_towel_on_body-12, wet_towel_on_body-13, wet_towel_on_body-15, wet_towel_on_body-19, wet_towel_on_body-26, wet_towel_on_body-27, wet_towel_on_body-28, wet_towel_on_body-34, wet_towel_on_body-40 |
| `5-break-crunch-impacts` | https://opengameart.org/content/5-break-crunch-impacts | github.com/zuujis-cc0/opengameart-sound-effect-12 | impactcrunch01.mp3, impactcrunch02.mp3, impactcrunch03.mp3, impactcrunch04.mp3, impactcrunch05.mp3 |
| `8-wet-squish-slurp-impacts` | https://opengameart.org/content/8-wet-squish-slurp-impacts | github.com/zuujis-cc0/opengameart-sound-effect-12 | impactsplat01.mp3, impactsplat02.mp3, impactsplat03.mp3, impactsplat04.mp3, impactsplat05.mp3, impactsplat06.mp3, impactsplat07.mp3, impactsplat08.mp3 |
| `air-woosh-move` | https://opengameart.org/content/air-woosh-move | github.com/zuujis-cc0/opengameart-sound-effect-9 | air_move |
| `battle-sound-effects` | https://opengameart.org/content/battle-sound-effects | github.com/zuujis-cc0/opengameart-sound-effect-12 | swish_3 |
| `breaking-rock` | https://opengameart.org/content/breaking-rock | github.com/zuujis-cc0/opengameart-sound-effect-9 | rock_break_0 |
| `cannon-hit` | https://opengameart.org/content/cannon-hit | github.com/zuujis-cc0/opengameart-sound-effect-9 | cannon_hit_0 |
| `catching-fire` | https://opengameart.org/content/catching-fire | github.com/zuujis-cc0/opengameart-sound-effect-10 | flame_0 |
| `cave-in` | https://opengameart.org/content/cave-in | github.com/zuujis-cc0/opengameart-sound-effect-9 | cave_in_-_starninjas_0 |
| `chunky-explosion` | https://opengameart.org/content/chunky-explosion | github.com/zuujis-cc0/opengameart-sound-effect-11 | Chunky_Explosion |
| `deep-bone-crackbreak-sfx` | https://opengameart.org/content/deep-bone-crackbreak-sfx | github.com/zuujis-cc0/opengameart-sound-effect-8 | Deep_Break_1, Deep_Break_2, Deep_Break_3, Deep_Break_4, Deep_Break_5, Deep_Break_6, Deep_Break_7, Deep_Break_8, Deep_Break_9 |
| `different-steps-on-wood-stone-leaves-gravel-and-mud` | https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud | github.com/zuujis-cc0/opengameart-sound-effect-11 | gravel, leaves01, leaves02, wood03 |
| `dragon-flap-0` | https://opengameart.org/content/dragon-flap-0 | github.com/zuujis-cc0/opengameart-sound-effect-9 | dragonflap |
| `earthquake-and-open-sesame` | https://opengameart.org/content/earthquake-and-open-sesame | github.com/zuujis-cc0/opengameart-sound-effect-11 | shake |
| `explosion-somewhere-far` | https://opengameart.org/content/explosion-somewhere-far | github.com/zuujis-cc0/opengameart-sound-effect-11 | explosion_somewhere_far |
| `fabric-rustling` | https://opengameart.org/content/fabric-rustling | github.com/zuujis-cc0/opengameart-sound-effect-9 | rustling |
| `fantasy-weapons-and-apparel-sfx-library` | https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library | github.com/zuujis-cc0/opengameart-sound-effect-11 | belt-buckle-01, belt-buckle-02, belt-buckle-03, belt-buckle-04, belt-buckle-05, boots-leather-jump-01, boots-leather-jump-02, boots-leather-jump-03, boots-leather-step-01, boots-leather-step-02, boots-leather-step-03, boots-leather-step-04 |
| `fantozzis-footsteps-grasssand-stone` | https://opengameart.org/content/fantozzis-footsteps-grasssand-stone | github.com/zuujis-cc0/opengameart-sound-effect-11 | Fantozzi-StoneL1, Fantozzi-StoneL2, Fantozzi-StoneL3, Fantozzi-StoneR1, Fantozzi-StoneR2, Fantozzi-StoneR3 |
| `fire-crackling` | https://opengameart.org/content/fire-crackling | github.com/zuujis-cc0/opengameart-sound-effect-11 | fire-1, fire-1_0 |
| `fireball-1` | https://opengameart.org/content/fireball-1 | github.com/zuujis-cc0/opengameart-sound-effect-11 | 105016__julien-matthey__jm-fx-fireball-01 |
| `fleshy-bone-breaksnap-sfx` | https://opengameart.org/content/fleshy-bone-breaksnap-sfx | github.com/zuujis-cc0/opengameart-sound-effect-8 | Wet_Break_10, Wet_Break_3, Wet_Break_6, Wet_Break_8, Wet_Break_9 |
| `footsteps-leather-cloth-armor` | https://opengameart.org/content/footsteps-leather-cloth-armor | github.com/zuujis-cc0/opengameart-sound-effect-11 | step_metal, step_metal_2, step_metal_3, step_metal_4 |
| `heartbeat-sounds` | https://opengameart.org/content/heartbeat-sounds | github.com/zuujis-cc0/opengameart-sound-effect-11 | heartbeat_fast_0, heartbeat_slow_0 |
| `hit-sounds` | https://opengameart.org/content/hit-sounds | github.com/zuujis-cc0/opengameart-sound-effect-11 | Hard_Metal_Hits, Metal_Hit, Metal_Hit_1, Metal_Hit_4, Wood_Hits, Wood_Hits_1, Wood_Hits_2 |
| `ice-breakingshattering` | https://opengameart.org/content/ice-breakingshattering | github.com/zuujis-cc0/opengameart-sound-effect-11 | LedasLuzta, LedasLuzta2, LedasLuzta33, LedasLuzta4, LedasLuzta5 |
| `large-wings-flap` | https://opengameart.org/content/large-wings-flap | github.com/zuujis-cc0/opengameart-sound-effect-9 | wings_flap_large |
| `medieval-sound-effects-weapon-impacts` | https://opengameart.org/content/medieval-sound-effects-weapon-impacts | github.com/zuujis-cc0/opengameart-sound-effect-8 | Axe_Norse_Sword_Blade_on_Blade, Mace_Norse_Sword_Blade |
| `medieval-sound-effects-weapon-textures` | https://opengameart.org/content/medieval-sound-effects-weapon-textures | github.com/zuujis-cc0/opengameart-sound-effect-8 | Dagger_Draw_Fast, Katana_Draw_Fast, Sabre_Draw_Fast |
| `mild-wind-background-noise` | https://opengameart.org/content/mild-wind-background-noise | github.com/zuujis-cc0/opengameart-sound-effect-9 | wind_background_noise_2 |
| `muffled-distant-explosion` | https://opengameart.org/content/muffled-distant-explosion | github.com/zuujis-cc0/opengameart-sound-effect-11 | NenadSimic_-_Muffled_Distant_Explosion |
| `rumble-fx` | https://opengameart.org/content/rumble-fx | github.com/zuujis-cc0/opengameart-sound-effect-9 | rumble |
| `swish-bamboo-stick-weapon-swhoshes` | https://opengameart.org/content/swish-bamboo-stick-weapon-swhoshes | github.com/zuujis-cc0/opengameart-sound-effect-12 | swosh-02, swosh-03, swosh-13, swosh-21 |
| `swishes-sound-pack` | https://opengameart.org/content/swishes-sound-pack | github.com/zuujis-cc0/opengameart-sound-effect-12 | swish-12, swish-6, swish-7, swish-8 |
| `thwack-sounds` | https://opengameart.org/content/thwack-sounds | github.com/zuujis-cc0/opengameart-sound-effect-10 | thwack-05, thwack-08 |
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

## Premium combat recordings (v6)

### CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) - attribution required
- `enemy_swing_1`: "Swooshes (Bass)" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/582083/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `enemy_swing_2`: "Swooshes (Bass)" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/582083/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `hit_heavy_1`: "Impact Hit & Drop" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/646937/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `hit_heavy_2`: "Impact Hit & Drop" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/646937/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `hit_heavy_3`: "Impact Hit & Drop" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/646937/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `swing_1`: "Combat Whoosh 2021" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/572682/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `swing_2`: "Combat Whoosh 2021" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/572682/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `swing_3`: "Combat Whoosh 2021" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/572682/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `swing_4`: "Combat Whoosh 2021" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/572682/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `swing_5`: "Combat Whoosh 2021" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/572682/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `swing_heavy_1`: "Combat Whoosh 2021" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/572682/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `swing_heavy_2`: "Combat Whoosh 2021" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/572682/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- `swing_heavy_3`: "Combat Whoosh 2021" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/572682/), CC BY 4.0 - cut as in the Unsung Vale project, then edited (pitched down, EQ, layered).
- "Oculus Audio Pack 01" by Oculus VR, LLC (https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/), licensed CC BY 4.0, edited (pitched, EQ, layered). Files used: CLOTHMvmt_ClothingMovement_OS_01, CLOTHMvmt_ClothingMovement_OS_02, CLOTHMvmt_ClothingMovement_OS_03, CLOTHMvmt_ClothingMovement_OS_04, CLOTHMvmt_MovementWithGear_OS_01, CLOTHMvmt_MovementWithGear_OS_03, CLOTHMvmt_MovementWithGear_OS_04, CREAHmn_GiantDeath_OS_03, CREAHmn_GiantHurt_OS_01, CREAHmn_GiantHurt_OS_03, FEETHmn_ShoeMetalLand_OS_01, FEETHmn_ShoeMetalLand_OS_02, FGHTImpt_Kick_OS_01, FGHTImpt_Kick_OS_02, FGHTImpt_Kick_OS_03, FGHTImpt_Kick_OS_04, FGHTImpt_Kick_OS_05, FGHTImpt_PunchHarder_OS_01, FGHTImpt_PunchHarder_OS_04, FGHTImpt_PunchHardest_OS_01, GOREBone_BonesBreaking_OS_01, GOREBone_BonesBreaking_OS_02, GOREBone_BonesBreaking_OS_03, GOREBone_SkullCracking_OS_01, GOREBone_SkullCracking_OS_02, GORESqsh_BloodSquishSlimy_OS_01, GORESqsh_BloodSquishSlimy_OS_02, GORESqsh_BloodSquishSlimy_OS_03, GORESqsh_BloodSquishSlimy_OS_04, METLImpt_MetalHitSurface_OS_01, METLImpt_MetalHitSurface_OS_02, METLImpt_MetalHitSurface_OS_03, METLImpt_MetalHitSurface_OS_04, METLImpt_MetalHitSurface_OS_05, SWSH_Swoosh_OS_01, SWSH_Swoosh_OS_02, SWSH_Swoosh_OS_03, SWSH_Swoosh_OS_06, VOXEfrt_Male01Effort_OS_01, VOXEfrt_Male02Effort_OS_01, VOXMale_Male01Death_OS_01, VOXMale_Male01Hurt_OS_01, VOXMale_Male01Hurt_OS_03, VOXMale_Male02DeathScream_OS_01, VOXMale_Male02Hurt_OS_01, VOXMale_Male02Hurt_OS_02, VOXMale_Male02Hurt_OS_03, WEAPKnif_KnifeScrape_OS_01, WEAPSwrd_SwordScrape_OS_01, WEAPSwrd_SwordScrape_OS_02.

### CC0 (Freesound, via the ISSEN project credits)
- `debris__freesound_389303`: "rockfall2a.wav" by AlanCat (https://freesound.org/people/AlanCat/sounds/389303/), CC0
- `debris__freesound_567249`: "Bricks/Stones/Rocks/Gravel Falling" by iwanPlays (https://freesound.org/people/iwanPlays/sounds/567249/), CC0
- `debris__freesound_829103`: "Smashed/demolished brick wall crumbling" by Squirrel_404 (https://freesound.org/people/Squirrel_404/sounds/829103/), CC0
- `impact_big__freesound_222517`: "Dramatic Hit" by qubodup (https://freesound.org/people/qubodup/sounds/222517/), CC0
- `rumble__freesound_222521`: "Cracking Earthquake" by uagadugu (https://freesound.org/people/uagadugu/sounds/222521/), CC0
- `rumble__freesound_514381`: "earthquake3.wav" by zatar (https://freesound.org/people/zatar/sounds/514381/), CC0
- `sword_slash__freesound_370204`: "samurai slash" by nekoninja (https://freesound.org/people/nekoninja/sounds/370204/), CC0
- `thunder_crack__freesound_616992`: "Thunder, crack, pretty close" by TRP (https://freesound.org/people/TRP/sounds/616992/), CC0
- `whoosh_fast__freesound_523230`: "Hard Swing 1" by magnuswaker (https://freesound.org/people/magnuswaker/sounds/523230/), CC0

### CC0 (Freesound picks collected by the Kneel souls-like project, the moogy73 woosh pack, Kenney, Freesound ice)
- `fs447922_Thud_Falling_on_wooden_floor_Snapping_br`: "Thud / Falling on wooden floor / Snapping, breaking neck" by Breviceps (https://freesound.org/people/Breviceps/sounds/447922/), CC0
- `fs504626_BODY_FALL_V_HVY_DIRT`: "BODY FALL - V HVY - DIRT" by leonelmail (https://freesound.org/people/leonelmail/sounds/504626/), CC0
- `fs390360_Swing_de_hacha`: "Swing de hacha.wav" by Josethehedgehog (https://freesound.org/people/Josethehedgehog/sounds/390360/), CC0
- `fs178886_red_whoosh_gladiator_04`: "red whoosh gladiator 04.wav" by martian (https://freesound.org/people/martian/sounds/178886/), CC0
- `fs323525_Bloody_Blade_wav`: "Bloody Blade.wav" by Kreastricon62 (https://freesound.org/people/Kreastricon62/sounds/323525/), CC0
- `fs779805_Meaty_Damage_Impact`: "Meaty Damage Impact" by modusmogulus (https://freesound.org/people/modusmogulus/sounds/779805/), CC0
- `fs172960_Jump_Landing_remix_MentalSanityOff_s_jum`: "Jump Landing [remix MentalSanityOff's jumping 148796]" by qubodup (https://freesound.org/people/qubodup/sounds/172960/), CC0
- `fs364690_Human_Impact_on_Ground`: "Human Impact on Ground" by alegemaate (https://freesound.org/people/alegemaate/sounds/364690/), CC0
- `fs855898_Fire_Explosion`: "Fire Explosion" by qubodup (https://freesound.org/people/qubodup/sounds/855898/), CC0
- `fs186932_fire_explosion`: "fire_explosion.wav" by ReadeOnly (https://freesound.org/people/ReadeOnly/sounds/186932/), CC0
- `fs750251_Explosion_6`: "Explosion 6" by Leszek_Szary (https://freesound.org/people/Leszek_Szary/sounds/750251/), CC0
- `fs426318_Rocks_Falling`: "Rocks Falling.wav" by MTJohnson (https://freesound.org/people/MTJohnson/sounds/426318/), CC0
- `fs513694_impact_stone_heavy`: "impact-stone-heavy.wav" by kasparsj (https://freesound.org/people/kasparsj/sounds/513694/), CC0
- `fs812593_Collision`: "Collision" by qubodup (https://freesound.org/people/qubodup/sounds/812593/), CC0
- `fs877977_Whoosh_Deep_Heavy`: "Whoosh Deep Heavy" by Qvantor (https://freesound.org/people/Qvantor/sounds/877977/), CC0
- `fs412558_Combust`: "Combust.wav" by GrimGrum (https://freesound.org/people/GrimGrum/sounds/412558/), CC0
- `fs840628_Closeup_Thunder_Strike_01`: "Closeup Thunder Strike 01" by loganzsound (https://freesound.org/people/loganzsound/sounds/840628/), CC0
- `fs494797_Jacket_Cloth_Rustle_9`: "Jacket/Cloth Rustle 9" by brandondelehoy (https://freesound.org/people/brandondelehoy/sounds/494797/), CC0
- `fs496188_Whoosh_Clothing_Drag`: "Whoosh (Clothing Drag)" by JonasTisell (https://freesound.org/people/JonasTisell/sounds/496188/), CC0
- moogy73 "woosh" pack (Freesound, CC0): 425693__moogy73__woosh_low_01, 425703__moogy73__woosh_medium_01, 425704__moogy73__woosh_low_short_01, 425706__moogy73__woosh_medium_short_01
- Kenney "Impact Sounds" (www.kenney.nl, CC0): impactPlate_heavy_001, impactPlate_heavy_002, impactPlate_heavy_004
- `fs342546_timbreknight_ice_cracking`: "ice cracking" by timbreknight (https://freesound.org/s/342546/), CC0
- `fs422633_Aurelon_break_ice_glass`: "break ice glass" by Aurelon (https://freesound.org/s/422633/), CC0
- `fs422669_Lynx_5969_ice_break_with_hand`: "ice break with hand" by Lynx_5969 (https://freesound.org/s/422669/), CC0
- `fs554046_jaku5_ICEImpt_small_ice_piece_on_ice`: "ICEImpt small ice piece on ice" by jaku5 (https://freesound.org/s/554046/), CC0

## Character voices (`sfx_vo.ogg`, built by `tools/audio/gen_voices.py`)
All edited (cut, re-pitched, filtered, distorted, re-phased into breath, layered).

CC BY 4.0: "Oculus Audio Pack 01" by Oculus VR, LLC (https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/): VOXEfrt_Male02Effort_OS_01; VOXMale_Male02Hurt_OS_01-03; VOXMale_Male02Death_OS_01-03; VOXMale_Male02DeathScream_OS_01; CREAHmn_OgreEffort_OS_01, OgreHurt_OS_02, 03, TrollEffort_OS_01, TrollHurt_OS_02, GiantDeath_OS_02; FGHTImpt_Kick_OS_01-05; CLOTHMvmt_ClothingMovement_OS_01-04; GOREBone_BonesBreaking_OS_01-03; FEETHmn_ShoeMetalLand_OS_01.

CC0 1.0: "Monster Snort, Breath.wav" by ecfike (https://freesound.org/people/ecfike/sounds/135752/); Kenney "RPG Audio" metalClick; "Fantasy weapons and apparel SFX library" (OpenGameArt) belt-buckle-03, 05.

## Basic weapon swings and human-form weapon swap (`sfx_sw.ogg`, built by `tools/audio/gen_swings.py`)
All edited (cut, filtered, re-pitched, enveloped, layered).

CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/):
- "Oculus Audio Pack 01" by Oculus VR, LLC (https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/): SWSH_Swoosh_OS_01, 05, 06; FGHTImpt_Kick_OS_01, 03, 05; CLOTHMvmt_ClothingMovement_OS_01-04.

CC0 1.0:
- moogy73 "woosh" pack (Freesound): woosh_high_short_01, woosh_medium_short_01.
- Kenney "RPG Audio" (www.kenney.nl): drawKnife1-3, clothBelt, clothBelt2, handleSmallLeather, handleSmallLeather2, metalClick.
- "unsheath sword" (https://freesound.org/s/107589/; Kneel project credits).
- "Leather Stress 1 (Short)" by Crinkem (https://freesound.org/people/Crinkem/sounds/501015/).
- "Fantasy weapons and apparel SFX library" (OpenGameArt, `fantasy-weapons-and-apparel-sfx-library`): belt-buckle-03, 05; knife-unsheathe-02, 03, 04; seax-sheathe-01, 03, 05; sheath-squeeze-01, 02, 03, 04, 05.

## Human-form World Splitter "mega slice" (`sfx_hs.flac`, built by `tools/audio/gen_hsplit.py`)
All edited (cut, enveloped, filtered, pitched down by fixed amounts, layered).

CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/):
- "Oculus Audio Pack 01" by Oculus VR, LLC (https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/): SWSH_Swoosh_OS_02.
- "Swooshes (Bass)" by EminYILDIRIM (https://freesound.org/people/EminYILDIRIM/sounds/582083/), cut by the unsung-vale project: enemy_swing_1.

CC0 1.0:
- "samurai slash" by nekoninja (https://freesound.org/people/nekoninja/sounds/370204/).
- "sword slash.wav" by ethanchase7744 (https://freesound.org/people/ethanchase7744/sounds/441666/).
- "Big Swoosh" by Electroviolence (https://freesound.org/people/Electroviolence/sounds/234547/).
- "impact-stone-heavy.wav" by kasparsj (Freesound 513694); "Collision" by qubodup (Freesound 812593); "Dramatic Hit" by qubodup (https://freesound.org/s/222517/).
- Concrete smash by magnuswaker (https://freesound.org/people/magnuswaker/sounds/522099/), edited by CDDA CC-Sounds.
- "Fall debris (crash)" by xkeril (Freesound 703248); "Smashed/demolished brick wall crumbling/caving in" by Squirrel_404 (https://freesound.org/s/829103/); "rockfall2a.wav" by AlanCat (https://freesound.org/s/389303/).
- moogy73 "woosh" pack: woosh_low_long01 (https://freesound.org/s/425702/); "red whoosh gladiator 04.wav" by martian (https://freesound.org/people/martian/sounds/178886/).

## Not used (dropped)
- Musical / tonal: bell-dingschimes, 4-metal-dingsrings, magic-spell-sfx, cure-magic, fantasy-magic-spell, spell-sounds, teleport-spell, earth-element-magic-spell, 3-dark-magic-spells, dark-ambiences, loopable-dungeon-ambience, ghost-breath, whistling 'wind' takes, Kenney interface ticks, all v1 synthesised drones / hums / stingers.
- Sci-fi / designed: electricity-game-sound-pack, electricity-sound-effects-0, mech-stomp-step-sound, freeze-spell-0, ice-spells, fire-staff-sound-effects, explosions-4, explosion-0, explosion-8; thin knife swings (20-sword-sound-effects).

## Synthesised
- None (v4: every layer is a real recording; the low-end weight is low-passed real impacts).

CC BY 3.0 files are listed with their authors above. No CC-BY-SA or GPL material is included.

## Berserk ignition (`sfx_bz.flac`, `tools/audio/gen_bz.py`)
CC BY 4.0: "Oculus Audio Pack 01" by Oculus VR, LLC (https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/), edited (pitched, layered, distorted): VOXMale_Male01DeathScream, VOXMale_Male02DeathScream, CREAHmn_Troll / Ogre DeathScream, CREAHmn_GiantDeath_OS_01.
CC0: "80 CC0 RPG SFX" by rubberduck (https://opengameart.org/content/80-cc0-rpg-sfx): creature_roar_03; freesound 750251 "Explosion 6" (Leszek_Szary), 855898 "Fire Explosion" (qubodup), 856174 "Subterranean Deep Sub-Bass Rumble Drop" (brktkrgll), 260555 "Basic Fire Whoosh 2" (LookIMadeAThing), 212768 "Bass Drop" (qubodup, an edit of pepe2's freesound 149837), 567249 "Bricks/Stones/Rocks/Gravel Falling" (iwanPlays); OpenGameArt chunky-explosion, heartbeat-sounds.
Hell-opening layer and choir of the damned (`bz_hell`, `bz_choir`): the Oculus pack above (CC BY 4.0): VOXMale death screams and hurt cries, creature death screams, stretched, detuned and reverberated. CC0 (OpenGameArt): "Horror Hit Soundpack 1" (Very_Bassy_2, Mid_10), "150 combat sound effects" (low_frequency_explosion_000), ghost breath (https://opengameart.org/sites/default/files/ghostbreath.flac); CC0 (Freesound): 567249 (iwanPlays), 135752 monster snort, 244926 fire whoosh. No synthesised noise.
bz_hell rebuilt 14:15 (bzsound4, own atlas `sfx_bzh.flac`): no synthesised noise, no time-stretch, no drive - CC0 OpenGameArt "Horror Hit Soundpack 1" (Very_Bassy_2, Mid_13, Mid_15), "150 combat sound effects" (low_frequency_explosion_000); CC0 freesound 260555 "Basic Fire Whoosh 2" (LookIMadeAThing), 178886 "red whoosh gladiator 04" (martian); CC BY 4.0 Oculus Audio Pack 01 CREAHmn_GiantDeath_OS_01 (pitched down). A pure sine sub drop sits under it.
Darkened ignition (no synthetic hiss; since reverted) and the Berserk burning loop (`bz_burn`): CC0 freesound 186932 "fire_explosion.wav" (ReadeOnly), 244926 fire whoosh.

## Boss music (`music_arbiter_*.ogg` + `music_arbiter.json`, `tools/audio/gen_music.py`)
"The Arbiter of Divinity" - supplied by the project owner (their own track) for this demo; not under an open licence,
all rights with its owner. Re-encoded to 192 kbps Opus in 16 s streaming chunks with a baked seamless loop (bar 262 s back
to bar 22 s); otherwise unaltered.

## Fog wall (`sfx_fog.ogg`, `tools/audio/gen_fog.py`) - all CC0 1.0, real recordings (filtered, pitched, layered)
- "Whoosh Deep Heavy" by Qvantor (https://freesound.org/people/Qvantor/sounds/877977/)
- "Subterranean Deep Sub-Bass Rumble Drop" by brktkrgll (Freesound 856174)
- "earthquake3.wav" by zatar (https://freesound.org/people/zatar/sounds/514381/)
- "woosh_low_long01" by moogy73 (https://freesound.org/s/425702/)
- "Mild wind background noise" (https://opengameart.org/content/mild-wind-background-noise, mirror github.com/zuujis-cc0/opengameart-sound-effect-9)

## Lunging Strike beam (`sfx_lance.ogg`, `tools/audio/gen_lance.py`) - CC0 1.0 real recordings, edited (cut, filtered, pitched, layered)
`lance_fire` (bone form, frost energy beam): "Whoosh Deep Heavy" by Qvantor (Freesound 877977) and "Basic Fire Whoosh 2" by LookIMadeAThing (Freesound 260555) for the charge-in; "Thunder, crack, pretty close" by TRP (Freesound 616992, high-passed) and "ice cracking" by timbreknight (Freesound 342546) for the crisp ignition; "Explosion 6" by Leszek_Szary (Freesound 750251) for the body; "Bass Drop" by qubodup (Freesound 212768) for the sub; OpenGameArt "Flare ignition" (https://opengameart.org/content/flare-ignition) and freesound 244926 fire whoosh for the roaring sustain.
`lance_fire_bz` (Berserk red energy beam): Freesound 877977 (Qvantor) and 186932 "fire_explosion.wav" (ReadeOnly) for the charge-in; 855898 "Fire Explosion" (qubodup), 750251 (Leszek_Szary) and 212768 (qubodup) for the blast and sub boom; "80 CC0 RPG SFX" by rubberduck (https://opengameart.org/content/80-cc0-rpg-sfx) creature_roar_03 pitched down for the demonic growl; OpenGameArt "Fire crackling" (fire-1, high-passed) for the crackling energy; 244926 fire whoosh. A pure sine sub drop is the only synthetic layer under each.

### Human swings, version A (tools/audio/gen_swings_deep.py)
- Deep air body under the kept human takes: moogy73 "woosh" pack (Freesound, CC0) 425693 woosh_low_01, 425700 woosh_low_02, 425699 woosh_low_03, 425704 woosh_low_short_01; Freesound 475135 "FX Swoosh Low Pitch" (CC0, via the Kneel collection); Oculus Audio Pack WHSH_WhooshMedium_OS_01 (CC BY 4.0, Meta/Oculus).
