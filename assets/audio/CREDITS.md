# Audio credits and licences

All game audio lives in the `sfx_*.ogg` atlases in this folder (Opus, sliced at load by `src/audio.js` using
`manifest.json`). They are rendered by `tools/audio/gen.py` (sound design) and packed by `tools/audio/encode.sh`.

Only two kinds of material are used:

## 1. Procedural sound design (original, made for this project)
Synthesised offline with numpy/scipy in `tools/audio/gen.py` + `tools/audio/dsp.py`: filtered noise sweeps (blade
whooshes with a doppler-like pitch arc and a whistling edge), modal synthesis (blade / armour rings, bells), sub booms,
thunder cracks and rumbles, fire beds and crackles, formant "choir" voices, electric zaps, wind, drips, heartbeat,
synthetic room reverbs. No third-party material. Same licence as the project.

## 2. CC0 recordings by Kenney (www.kenney.nl) - public domain (CC0 1.0)
https://creativecommons.org/publicdomain/zero/1.0/ - no attribution required; credited here anyway.
These were layered, pitched, filtered and re-mixed inside the designed sounds (never used as-is):

| Pack | Files used | Used in |
| --- | --- | --- |
| Kenney "Impact Sounds" 1.0 (CC0; obtained from the unmodified official zip mirrored at github.com/mge372585-png/kenney-audio-packs, licence file inside the zip) | `footstep_concrete_000-004`, `impactPunch_medium/heavy_*`, `impactPlate_light/medium/heavy_*`, `impactMetal_light/medium/heavy_*`, `impactSoft_heavy_*`, `impactMining_*`, `impactGlass_light/medium/heavy_*` | footsteps, landings, rolls, flesh / armour hits, hurt, death, swap clank, World Splitter debris, ice shatter, boss steps / knockdown / landing debris |
| Kenney "RPG Audio" (CC0; via github.com/Boyquotes/kenney-rpg-audio-for-godot, CC0 1.0 LICENSE in the repo) | `footstep_0-9`, `draw_knife_1-3`, `metal_latch` | footsteps, weapon swap (tear / snap), Ready Stance draw |
| Kenney "Interface Sounds" (CC0; same mirror as Impact Sounds) | `tick_001`, `tick_002`, `click_002` | lock-on / lock-off, UI click (layered with bell tones) |

No CC-BY or other-licensed material is included.
