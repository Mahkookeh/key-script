// Tests keyscript.c (stop key, start key, sleep and USB safety) with a stand-in for QMK.
#undef NDEBUG
#include <assert.h>
#include <stdio.h>
#define QMK_KEYBOARD_H "qmk.h"
#include "keyscript.c"
_Alignas(4) uint8_t EEP[62]; uint32_t T = 1000; int USB = 2, HAS_PAUSE = 1; static int down[256];
void register_code(uint8_t k) { down[k] = 1; } void unregister_code(uint8_t k) { down[k] = 0; } void clear_keyboard(void) { memset(down, 0, sizeof down); }
static int held_n(void) { int n = 0; for (int i = 0; i < 256; i++) n += down[i]; return n; }
static bool key(int r, int c, bool p, uint16_t kc) { keyrecord_t k = {{{c, r}, p}}; return pre_process_record_keyscript(kc, &k); }
static uint8_t m[32]; static uint8_t *cmd(uint8_t c, uint8_t v, const uint8_t *p, int n) { memset(m, 0, 32); m[0] = c; m[1] = KS_CHANNEL; m[2] = v; if (n) memcpy(m + 3, p, n); via_custom_value_command_kb(m, 32); return m + 3; }
static void run(int ms) { while (ms--) { T++; housekeeping_task_keyscript(); } }
static void reboot(void) { stop_pos = start_pos = swallow = NONE; ks_stop(KS_R_APP); ks.state = KS_EMPTY; saved = false; keyboard_post_init_keyscript(); }
int main(void) {
    reboot();
    assert(!key(0, 16, 1, 0x48) && !key(0, 16, 0, 0x48)); // stop key never types, even when idle
    assert(key(0, 15, 1, 0x47) && key(0, 15, 0, 0x47));   // start key is normal with no script
    uint8_t s[] = {2, 0, 50, 0, 90, 0, 0, 20, 0, 40, 0, 4, 0, 0, 0, 0, 1, 0xE1, 1, 4, 3, 0, 2, 4, 3, 1, 2, 0xE1, 5, 0}, w[29] = {0, 0, 26};
    memcpy(w + 3, s, 26); assert(cmd(7, V_WRITE, w, 29)[0] == 0); w[1] = 26; w[2] = sizeof s - 26; memcpy(w + 3, s + 26, sizeof s - 26); assert(cmd(7, V_WRITE, w, 29)[0] == 0);
    uint16_t c = ks_crc16(s, sizeof s); uint8_t co[] = {0, sizeof s, c >> 8, c, 0, 0, 7, 8, 1, 2, 3, 4}, st[6] = {0, 0, 1, 2, 3, 4}; assert(cmd(7, V_COMMIT, co, 12)[0] == 0);
    for (int i = 1; i < 300; i++) { // stop key at many different moments
        assert(cmd(7, V_START, st, 6)[0] == 0); run(i); assert(ks_active());
        assert(!key(0, 16, 1, 0x7700)); assert(!ks_active() && !held_n() && ks.reason == KS_R_STOP_KEY); // even if it's mapped to a macro
        assert(!key(0, 16, 0, 0)); run(200); assert(!held_n());
    }
    assert(!key(0, 15, 1, 0x47) && !key(0, 15, 0, 0x47) && ks_active()); // start key runs the stored script
    run(20); assert(!key(1, 1, 1, QK_MACRO) && key(1, 2, 1, 4) && ks_active()); // macros blocked, normal typing allowed
    USB = 1; run(1); assert(!ks_active() && ks.reason == KS_R_USB && !held_n()); USB = 2;
    key(0, 15, 1, 0); key(0, 15, 0, 0); run(20); suspend_power_down_keyscript(); assert(!ks_active() && !held_n());
    key(0, 15, 1, 0); key(0, 15, 0, 0); run(20); T += 60000; run(1); assert(!ks_active() && !held_n()); // slept without telling us
    uint8_t one = 1; cmd(7, V_LEARN, &one, 1); assert(!key(0, 15, 1, 0) && !key(0, 15, 0, 0) && stop_pos == POS(0, 16)); // can't share the start key
    cmd(7, V_LEARN, &one, 1); assert(!key(2, 3, 1, 9) && !key(2, 3, 0, 9)); assert(stop_pos == POS(2, 3));
    reboot(); assert(stop_pos == POS(2, 3) && start_pos == POS(0, 15)); // remembered after unplugging
    cmd(7, V_START, st, 6); run(30); key(2, 3, 1, 9); assert(!ks_active()); assert(key(0, 16, 1, 0x48)); // Pause is ordinary again
    uint8_t k1[] = {3, 4, 0, 13}, bad1[] = {0, 5, 0, 5}, bad2[] = {6, 0, 0, 5}, bad3[] = {0, 17, 0, 5}, bad4[] = {0xFF, 0xFF, 0, 5}, no[] = {5, 16, 0xFF, 0xFF}; // keys sent from the app
    assert(cmd(7, V_KEYS, bad1, 4)[0] && cmd(7, V_KEYS, bad2, 4)[0] && cmd(7, V_KEYS, bad3, 4)[0] && cmd(7, V_KEYS, bad4, 4)[0] && stop_pos == POS(2, 3)); assert(cmd(7, V_KEYS, k1, 4)[0] == 0);
    reboot(); assert(stop_pos == POS(3, 4) && start_pos == POS(0, 13)); key(0, 13, 1, 0); key(0, 13, 0, 0); run(30); assert(ks_active() && cmd(7, V_KEYS, bad1, 4)[0] == KS_E_BUSY); key(3, 4, 1, 0); assert(!ks_active() && !held_n());
    assert(cmd(7, V_KEYS, no, 4)[0] == 0); reboot(); assert(stop_pos == POS(5, 16) && start_pos == NONE);
    for (uint32_t i = 0; i < 28; i++) { uint32_t good = EE; EE ^= 1u << i; reboot(); assert(stop_pos == POS(0, 16)); EE = good; } // damaged memory falls back safely
    HAS_PAUSE = 0; EE = 0xFFFFFFFF; reboot(); assert(stop_pos == NONE); assert(cmd(7, V_START, st, 6)[0] == KS_E_NO_STOP_KEY && !ks_active()); // no stop key, no start
    // The script survives unplugging, is ready but never runs by itself, and a test script or a long one is handled.
    HAS_PAUSE = 1; memset(EEP, 0, 62); reboot(); assert(ks.state == KS_EMPTY && stop_pos == POS(0, 16)); HAS_PAUSE = 0; reboot(); assert(stop_pos == POS(0, 16) && start_pos == POS(0, 15)); HAS_PAUSE = 1; // VIA moved the keys
    w[1] = 0; w[2] = 26; memcpy(w + 3, s, 26); cmd(7, V_WRITE, w, 29); w[1] = 26; w[2] = sizeof s - 26; memcpy(w + 3, s + 26, sizeof s - 26); cmd(7, V_WRITE, w, 29); assert(cmd(7, V_COMMIT, co, 12)[0] == 0 && cmd(8, V_STATUS, 0, 0)[23] == 1);
    reboot(); assert(ks.state == KS_READY && ks.limit_ms == 1800000 && ks.crc == c && cmd(8, V_STATUS, 0, 0)[23] == 1); run(3000); assert(ks.state == KS_READY && !held_n());
    assert(!key(0, 15, 1, 0x47) && !key(0, 15, 0, 0x47)); run(20); assert(ks_active() && held_n()); assert(cmd(7, V_LOAD, 0, 0)[0] == KS_E_BUSY); key(0, 16, 1, 0x48); key(0, 16, 0, 0x48); assert(!ks_active() && !held_n());
    uint8_t t[] = {0, 1, 4, 0}, tw[7] = {0, 0, 4, 0, 1, 4, 0}; uint16_t tc = ks_crc16(t, 4); uint8_t tco[13] = {0, 4, tc >> 8, tc, 0, 0, 0, 60, 0, 0, 0, 0, 1};
    cmd(7, V_WRITE, tw, 7); assert(cmd(7, V_COMMIT, tco, 13)[0] == 0 && ks.crc == tc && !cmd(8, V_STATUS, 0, 0)[23]); assert(cmd(7, V_LOAD, 0, 0)[0] == 0 && ks.crc == c); cmd(7, V_WRITE, tw, 7); cmd(7, V_COMMIT, tco, 13); reboot(); assert(ks.crc == c && ks.state == KS_READY);
    for (int i = 4; i < 10 + (int)sizeof s; i++) for (int b = 0; b < 8; b++) if (i != 8 && i != 9) { EEP[i] ^= 1 << b; reboot(); assert(ks.state == KS_EMPTY); assert(key(0, 15, 1, 0x47)); EEP[i] ^= 1 << b; } // damaged: not run
    uint8_t big[54] = {0}, bw[29]; for (int i = 1; i < 53; i += 2) { big[i] = i % 4 == 1 ? KS_DOWN : KS_UP; big[i + 1] = 4; } // one byte or more too long to save
    for (int o = 0; o < 54; o += 26) { int n = 54 - o < 26 ? 54 - o : 26; bw[0] = 0; bw[1] = o; bw[2] = n; memcpy(bw + 3, big + o, n); cmd(7, V_WRITE, bw, 3 + n); }
    uint16_t bc = ks_crc16(big, 54); uint8_t bco[13] = {0, 54, bc >> 8, bc, 0, 0, 0, 60}; assert(cmd(7, V_COMMIT, bco, 13)[0] == 0 && !cmd(8, V_STATUS, 0, 0)[23] && ks.state == KS_READY); reboot(); assert(ks.state == KS_EMPTY); // runs now, but the old script is not brought back
    uint8_t *d = cmd(8, V_INFO, 0, 0); assert(d[0] == 3 && g16(d + 1) == KS_BUF_SIZE && g16(d + 3) == ks_crc16((const uint8_t *)"test/board", 10) && d[5] == 6 && d[6] == 17 && g16(d + 7) == 52);
    m[1] = 2; m[0] = 7; via_custom_value_command_kb(m, 32); assert(m[0] == CMD_UNKNOWN); // leaves VIA's own channels alone
    puts("ok  stop key, start key, sleep and USB safety stops");
}
