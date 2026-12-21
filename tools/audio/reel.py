# Listening reel: the main sounds in sequence (with the zone reverb the engine applies), plus a timestamp list.
# usage: python3 reel.py <wav_dir> <out.mp3>
import sys, os, subprocess, numpy as np
from scipy.io import wavfile
sys.path.insert(0, os.path.dirname(__file__))
from dsp import make_ir, SR
from scipy import signal

W, OUT = sys.argv[1], sys.argv[2]
COMBAT = len(sys.argv) > 3 and sys.argv[3] == 'combat'   # combat + VFX only (no beds / UI)
IR_T = make_ir(4.2, 0.03, stereo=True, seed_=11); IR_S = make_ir(2.8, 0.018, stereo=True, seed_=23)
# (label, [(file, offset_s, gain)], reverb: 't' temple / 's' sanctum / None, send)
SEQ = [
    ('Temple ambience (wind, drone) + distant drips', [('amb_temple_0', 0, 1.0), ('drip_0', 1.2, 0.5), ('drip_3', 3.1, 0.4), ('drip_1', 4.4, 0.5)], 't', 0.0, 6.0),
    ('Footsteps on stone: walk', [('foot_walk_%d' % (i % 8), i * 0.5, 0.8) for i in range(6)], 't', 0.12, None),
    ('Footsteps: run (armour jingle)', [('foot_run_%d' % (i % 8), i * 0.31, 0.9) for i in range(8)], 't', 0.12, None),
    ('Dodge roll / backstep / side dash', [('roll_0', 0, 1), ('backstep_0', 1.2, 1), ('sidestep_1', 2.2, 1)], 't', 0.2, None),
    ('Twin blades: light swings x4', [('sw_dual_%d' % i, i * 0.42, 1) for i in range(4)], 't', 0.22, None),
    ('Twin blades: heavy swings', [('sw_dual_heavy_%d' % i, i * 0.55, 1) for i in range(3)], 't', 0.22, None),
    ('Greatsword: swings', [('sw_gs_%d' % i, i * 0.65, 1) for i in range(3)], 't', 0.22, None),
    ('Greatsword: heavy swings', [('sw_gs_heavy_%d' % i, i * 0.8, 1) for i in range(3)], 't', 0.3, None),
    ('Combo with hits: twin blades on flesh', [('sw_dual_0', 0, 1), ('hit_flesh_0', 0.16, 0.9), ('sw_dual_1', 0.45, 1), ('hit_flesh_1', 0.61, 0.9), ('sw_dual_heavy_0', 0.95, 1), ('hit_heavy_0', 1.17, 1)], 't', 0.25, None),
    ('Greatsword on holy armour', [('sw_gs_0', 0, 1), ('hit_armor_0', 0.27, 0.9), ('sw_gs_heavy_1', 0.9, 1), ('hit_armor_2', 1.26, 0.9), ('hit_heavy_1', 1.26, 0.55)], 's', 0.3, None),
    ('Weapon swap: greatsword torn apart / blades snapped together', [('swap_rip_0', 0, 1), ('swap_snap_0', 1.3, 1)], 't', 0.22, None),
    ('Ready stance + Readied Dash', [('stance_0', 0, 1), ('r_dash_0', 0.9, 1), ('hit_flesh_3', 1.08, 0.8)], 't', 0.22, None),
    ('Energy wave slash: launch + hit, scorch / frost trails', [('wave_launch_0', 0, 1), ('wave_hit_0', 0.5, 0.9), ('wave_launch_2', 1.4, 1), ('scorch_0', 1.5, 1), ('frost_0', 3.2, 1)], 't', 0.25, None),
    ('World Splitter: charge, tier 1, tier 2, release, full-charge impact', [('charge_start_0', 0, 1), ('charge_loop_0', 0.9, 0.8), ('tier1_0', 2.0, 1), ('tier2_0', 3.6, 1), ('sw_gs_heavy_2', 5.0, 1), ('splitter_impact2_0', 5.36, 1)], 't', 0.4, None),
    ('World Splitter impacts tier 0 / 1', [('splitter_impact0_0', 0, 1), ('splitter_impact1_0', 2.6, 1)], 't', 0.4, None),
    ('Lunging Strike: frost lance + ice impact', [('ice_lance_0', 0, 1), ('ice_impact_0', 0.25, 0.8)], 't', 0.35, None),
    ('Berserk: unlock, gather -> transform nova, heartbeat + body fire, Berserk swings, dash, exit', [('bz_ready_0', 0, 1), ('bz_gather_0', 2.0, 1), ('bz_enter_0', 2.75, 1),
        ('bz_heart_0', 4.0, 0.7), ('bz_heart_0', 4.86, 0.75), ('bz_heart_0', 5.72, 0.8), ('bz_heart_0', 6.58, 0.85), ('bz_burn_0', 4.0, 0.45),
        ('sw_dual_0', 4.6, 1), ('sw_fire_0', 4.6, 0.7), ('sw_dual_heavy_1', 5.2, 1), ('sw_fire_1', 5.2, 0.7), ('bz_dash_0', 6.0, 1), ('bz_exit_0', 7.6, 1)], 't', 0.35, None),
    ('Bone form ghostfire (quiet bed)', [('ghost_loop_0', 0, 1)], 't', 0.15, 4.0),
    ('Player hurt / heavy hurt / burn ticks / blood', [('hurt_0', 0, 1), ('blood_0', 0.3, 0.6), ('hurt_heavy_0', 1.1, 1), ('blood_2', 1.4, 0.6), ('burn_tick_0', 2.4, 1), ('burn_tick_1', 2.7, 1)], 't', 0.22, None),
    ('Lock-on / lock-off / UI click', [('ui_lock_0', 0, 1), ('ui_unlock_0', 0.6, 1), ('ui_click_0', 1.2, 1)], None, 0, None),
    ('Player death + YOU DIED', [('player_death_0', 0, 1), ('ui_died_0', 0.2, 1)], 't', 0.2, None),
    ('Sanctum ambience: holy hum + braziers', [('amb_sanctum_0', 0, 1), ('brazier_0', 0, 0.7)], 's', 0.0, 6.0),
    ('Arbiter: holy descent (gather, bolts, landing)', [('boss_intro_0', 0, 1), ('holy_strike_1', 0.35, 0.6), ('holy_strike_2', 0.8, 0.6), ('boss_land_0', 2.05, 1)], 's', 0.45, None),
    ('Arbiter: footsteps walk / run, wing beats', [('boss_step_%d' % i, i * 0.55, 1) for i in range(4)] + [('boss_step_run_%d' % i, 2.4 + i * 0.33, 1) for i in range(4)] + [('wing_flap_%d' % i, 4.0 + i * 0.6, 1) for i in range(3)], 's', 0.3, None),
    ('Arbiter: spear swings / thrusts', [('boss_swing_0', 0, 1), ('boss_swing_1', 0.8, 1), ('boss_thrust_0', 1.6, 1), ('boss_thrust_1', 2.2, 1)], 's', 0.3, None),
    ('Arbiter: swooping dive + slam', [('wing_flap_0', 0, 1), ('wing_flap_1', 0.55, 1), ('boss_dive_0', 1.4, 1), ('boss_slam_0', 2.3, 1)], 's', 0.4, None),
    ('Holy Lightning: sigils charging, strikes', [('boss_cast_0', 0, 1)] + [('sigil_%d' % (i % 3), 1.4 + i * 0.38, 1) for i in range(5)] + [('holy_strike_%d' % (i % 5), 2.3 + i * 0.38, 1) for i in range(5)], 's', 0.4, None),
    ('Spear of Heaven: throw + detonation', [('spear_throw_0', 0, 1), ('sigil_1', 0, 0.8), ('holy_detonate_0', 0.45, 1)], 's', 0.45, None),
    ('Divine Ire: gather, ignition, beam loop, end', [('ire_gather_0', 0, 1), ('ire_fire_0', 2.2, 1), ('ire_loop_0', 2.3, 0.9), ('ire_end_0', 6.6, 1)], 's', 0.35, None),
    ('Righteous Fire: ignite + aura loop', [('rf_ignite_0', 0, 1), ('rf_loop_0', 0.6, 0.9)], 's', 0.3, 5.0),
    ('Storm Blink', [('blink_out_0', 0, 1), ('holy_strike_3', 1.25, 1)], 's', 0.4, None),
    ('Arbiter hit reactions: flinch, knockdown', [('boss_flinch_0', 0, 1), ('boss_knockdown_0', 1.2, 1)], 's', 0.35, None),
    ('Soul Release (phase two): rise + ascension', [('phase_rise_0', 0, 1), ('phase_ascend_0', 1.6, 1)], 's', 0.5, None),
    ('Phase-two corrupted drone (bed)', [('amb_wrath_0', 0, 1), ('amb_sanctum_0', 0, 0.6)], 's', 0.0, 5.0),
    ('Arbiter death + dissolve + ENEMY FELLED', [('boss_death_0', 0, 1), ('boss_dissolve_0', 2.9, 1), ('ui_felled_0', 0.6, 1)], 's', 0.45, None),
]


def load(n):
    sr, x = wavfile.read(os.path.join(W, n + '.wav')); x = x.astype(np.float64)
    return x if x.ndim == 2 else np.stack([x, x], 1)


out = []; t = 0.0; lines = []
if COMBAT: SEQ = [q for q in SEQ if not (q[4] or q[2] is None or 'Footsteps' in q[0] or 'death + YOU' in q[0])]
for label, items, rv, send, cut in SEQ:
    parts = [(load(f), o, gn) for f, o, gn in items]
    L = max(int(o * SR) + len(x) for x, o, gn in parts)
    if cut: L = min(L, int(cut * SR))
    seg = np.zeros((L, 2))
    for x, o, gn in parts:
        i = int(o * SR); m = min(len(x), L - i); seg[i:i + m] += x[:m] * gn
    if cut:   # beds: fade in / out
        f = np.minimum(1, np.minimum(np.arange(L) / (0.6 * SR), (L - np.arange(L)) / (1.0 * SR)))[:, None]; seg *= f
    if rv and send > 0:
        ir = IR_T if rv == 't' else IR_S
        wet = np.stack([signal.fftconvolve(seg[:, c], ir[:, c]) for c in range(2)], 1) * send * 0.55
        seg = np.concatenate([seg, np.zeros((len(wet) - L, 2))]) + wet
        tail = np.nonzero(np.max(np.abs(seg), 1) > 0.003)[0]; seg = seg[:tail[-1] + 1] if len(tail) else seg
    lines.append('%5.1fs  %s' % (t, label))
    out.append(seg); gap = int(0.7 * SR); out.append(np.zeros((gap, 2))); t += (len(seg) + gap) / SR
mix = np.concatenate(out) * 0.8
pk = np.max(np.abs(mix)); mix = np.tanh(mix / max(1.0, pk) * 1.2) / np.tanh(1.2) * 0.95 if pk > 0.95 else mix
wavfile.write('/tmp/reel.wav', SR, mix.astype(np.float32))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/reel.wav', '-c:a', 'libmp3lame', '-b:a', '192k', OUT], check=True)
open(os.path.splitext(OUT)[0] + '.txt', 'w').write(('Combat + VFX reel' if COMBAT else 'Listening reel') + ' (%.0fs): rendered offline from the game\'s sound files, with the zone reverb the engine applies (temple / sanctum). Gaps are 0.7 s.\n\n' % t + '\n'.join(lines) + '\n')
print('\n'.join(lines)); print('total %.1fs' % t)
