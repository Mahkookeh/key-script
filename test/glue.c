// Tests keyscript.c (stop key, start keys, saving, sleep and USB safety) with a stand-in for QMK.
#undef NDEBUG
#include <assert.h>
#include <stdio.h>
#define QMK_KEYBOARD_H "qmk.h"
#include "keyscript.c"
uint8_t EEP[EE_SIZE]; uint32_t T = 1000; int USB = 2, HAS_PAUSE = 1; static int down[256];
void register_code(uint8_t k) { down[k] = 1; } void unregister_code(uint8_t k) { down[k] = 0; } void clear_keyboard(void) { memset(down, 0, sizeof down); }
static int held_n(void) { int n = 0; for (int i = 0; i < 256; i++) n += down[i]; return n; }
static bool key(int r, int c, bool p, uint16_t kc) { keyrecord_t k = {{{c, r}, p}}; return pre_process_record_keyscript(kc, &k); }
static bool tap(int r, int c) { bool a = key(r, c, 1, 4), b = key(r, c, 0, 4); assert(a == b); return a; } // true = typed as a normal key
static uint8_t m[32]; static uint8_t *cmd(uint8_t c, uint8_t v, const uint8_t *p, int n) { memset(m, 0, 32); m[0] = c; m[1] = KS_CHANNEL; m[2] = v; if (n) memcpy(m + 3, p, n); via_custom_value_command_kb(m, 32); return m + 3; }
static uint8_t *status(void) { return cmd(8, V_STATUS, 0, 0); }
static void run(int ms) { while (ms--) { T++; housekeeping_task_keyscript(); } }
static void unplug(void) { ks_stop(KS_R_APP); memset(&ks, 0, sizeof ks); stop_pos = swallow = picked = NONE; saved = learn = false; keyboard_post_init_keyscript(); }
static uint8_t send(const uint8_t *b, int n) {
    for (int o = 0; o < n; o += 26) { uint8_t w[29] = {o >> 8, o, n - o < 26 ? n - o : 26}; memcpy(w + 3, b + o, w[2]); uint8_t e = cmd(7, V_WRITE, w, 3 + w[2])[0]; if (e) return e; }
    uint16_t c = ks_crc16(b, n); uint8_t p[8] = {n >> 8, n, c >> 8, c, 1, 2, 3, 4}; return cmd(7, V_COMMIT, p, 8)[0];
}
// Script 1 holds Shift and taps A for up to 30 min, on key 0,15. Script 2 taps B then finishes, on key 0,14.
#define S1 2, 0, 50, 0, 90, 0, 0, 20, 0, 40, 0, KS_FOREVER, 1, 0xE1, 1, 4, 3, 0, 2, 4, 3, 1, 2, 0xE1, 5, 0
#define S2 1, 0, 30, 0, 30, 0, 0x80, 5, 0
static const uint8_t two[] = {2, 0, 15, 7, 8, 0, 26, 0, 14, 0, 60, 0, 9, S1, S2};
int main(void) {
    unplug(); assert(stop_pos == POS(0, 16) && ks.state == KS_EMPTY);
    assert(!tap(0, 16));                              // the stop key never types, even when idle
    assert(tap(0, 15) && tap(0, 14));                 // start keys are normal keys with no scripts
    assert(send(two, sizeof two) == 0 && ks.count == 2 && status()[23] == 1 && status()[25] == 2);
    uint8_t st[7] = {0, 0, 0, 1, 2, 3, 4};
    for (int i = 1; i < 300; i++) { // stop key at many different moments
        assert(cmd(7, V_START, st, 7)[0] == 0); run(i); assert(ks_active());
        assert(!key(0, 16, 1, 0x7700)); assert(!ks_active() && !held_n() && ks.reason == KS_R_STOP_KEY); // even if it's mapped to a macro
        assert(!key(0, 16, 0, 0)); run(200); assert(!held_n());
    }
    // Each start key runs its own script, and changes over from the other one.
    assert(!tap(0, 15)); run(20); assert(ks_active() && ks.slot == 0 && ks.limit_ms == 1800000 && down[0xE1]);
    uint32_t n = ks.elapsed_ms; assert(!tap(0, 15) && ks.slot == 0); run(5); assert(ks.elapsed_ms > n); // pressing it again changes nothing
    assert(!tap(0, 14)); assert(!down[0xE1]); run(10); assert(ks.slot == 1 && ks.limit_ms == 60000 && down[5] && held_n() == 1); run(200); assert(!ks_active() && ks.reason == KS_R_FINISHED && !held_n());
    assert(!tap(0, 15)); run(20); assert(!key(1, 1, 1, QK_MACRO) && key(1, 2, 1, 4) && ks_active()); // macros blocked, normal typing allowed
    assert(send(two, sizeof two) == KS_E_BUSY);
    USB = 1; run(1); assert(!ks_active() && ks.reason == KS_R_USB && !held_n()); USB = 2;
    tap(0, 15); run(20); suspend_power_down_keyscript(); assert(!ks_active() && !held_n());
    tap(0, 15); run(20); T += 60000; run(1); assert(!ks_active() && !held_n()); // slept without telling us
    // Unplugging: scripts are ready again, but never run by themselves.
    unplug(); assert(ks.state == KS_READY && ks.count == 2 && status()[23] == 1); run(3000); assert(ks.state == KS_READY && !held_n());
    assert(!tap(0, 14)); run(10); assert(ks.slot == 1 && down[5]); assert(!tap(0, 16) && !held_n()); assert(!tap(0, 15)); run(10); assert(ks.slot == 0 && down[0xE1] && cmd(7, V_LOAD, 0, 0)[0] == KS_E_BUSY); tap(0, 16);
    HAS_PAUSE = 0; unplug(); assert(stop_pos == POS(0, 16)); HAS_PAUSE = 1; // VIA moved Pause: the stop key stays put
    // Damaged memory: nothing runs, and the keys are ordinary keys.
    for (int i = 4; i < 8 + (int)sizeof two; i++) for (int b = 0; b < 8; b++) { EEP[i] ^= 1 << b; unplug(); assert(ks.state == KS_EMPTY && tap(0, 15) && tap(0, 14)); EEP[i] ^= 1 << b; }
    for (int i = 0; i < 32; i++) { EEP[i / 8] ^= 1 << i % 8; unplug(); assert(stop_pos == POS(0, 16)); memcpy(EEP, "", 0); EEP[0] = 0; unplug(); }
    // Choosing keys: the next key is only reported.
    uint8_t one = 1, sk[] = {2, 3}, far[] = {6, 0}, far2[] = {0, 17}; cmd(7, V_LEARN, &one, 1); assert(status()[22] == 1 && !tap(3, 7) && status()[22] == 0 && g16(status() + 20) == POS(3, 7)); assert(tap(3, 7) && stop_pos == POS(0, 16));
    cmd(7, V_LEARN, &one, 1); run(10001); assert(!status()[22] && tap(3, 7)); // gives up after 10 seconds
    assert(cmd(7, V_STOP_KEY, far, 2)[0] && cmd(7, V_STOP_KEY, far2, 2)[0] && cmd(7, V_STOP_KEY, sk, 2)[0] == 0); unplug(); assert(stop_pos == POS(2, 3) && tap(0, 16)); tap(0, 15); run(20); assert(cmd(7, V_STOP_KEY, sk, 2)[0] == KS_E_BUSY); assert(!tap(2, 3) && !ks_active() && !held_n());
    // A stop key always wins over a start key on the same key.
    sk[0] = 0; sk[1] = 15; cmd(7, V_STOP_KEY, sk, 2); tap(0, 15); run(5); assert(!ks_active()); sk[1] = 16; cmd(7, V_STOP_KEY, sk, 2);
    // Bad libraries are refused.
    uint8_t x[sizeof two]; memcpy(x, two, sizeof x); x[8] = 15; assert(send(x, sizeof x) == KS_E_SCRIPT); // both on one key
    memcpy(x, two, sizeof x); x[0] = 9; assert(send(x, sizeof x) == KS_E_SCRIPT); memcpy(x, two, sizeof x); x[3] = x[4] = 0; assert(send(x, sizeof x) == KS_E_SCRIPT); memcpy(x, two, sizeof x); x[5] = 0xFF; assert(send(x, sizeof x) == KS_E_SCRIPT);
    for (int i = 0; i < (int)sizeof x; i++) for (int v = 0; v < 256; v += 5) { memcpy(x, two, sizeof x); x[i] = v; if (send(x, sizeof x) == 0) for (int s = 0; s < ks.count; s++) { st[0] = s; cmd(7, V_START, st, 7); run(300); ks_stop(KS_R_APP); assert(!held_n()); } } // never crashes on odd ones
    // Too long to keep: works now, but doesn't bring back older ones after unplugging. Removing everything stays removed.
    st[0] = 0; assert(send(two, sizeof two) == 0); uint8_t big[EE_SIZE] = {1, 0, 15, 0, 60, 0, EE_SIZE - 7, 0}; for (int i = 8; i < EE_SIZE - 1; i += 2) { big[i] = i % 4 ? KS_UP : KS_DOWN; big[i + 1] = 4; } big[EE_SIZE - 1] = 0; big[6] = EE_SIZE - 7;
    if (send(big, EE_SIZE)) { big[EE_SIZE - 2] = 0; big[6] = EE_SIZE - 8; assert(send(big, EE_SIZE - 1) == 0); } assert(ks.state == KS_READY && !status()[23]); unplug(); assert(ks.state == KS_EMPTY && tap(0, 15));
    uint8_t none = 0; assert(send(two, sizeof two) == 0 && send(&none, 1) == 0 && ks.state == KS_EMPTY && status()[23]); assert(tap(0, 15)); unplug(); assert(ks.state == KS_EMPTY && tap(0, 15)); assert(cmd(7, V_START, st, 7)[0] == KS_E_EMPTY);
    memset(EEP, 0xFF, sizeof EEP); HAS_PAUSE = 0; unplug(); assert(stop_pos == NONE && send(two, sizeof two) == 0 && cmd(7, V_START, st, 7)[0] == KS_E_NO_STOP_KEY && !ks_active()); // no stop key, no start
    uint8_t *d = cmd(8, V_INFO, 0, 0); assert(d[0] == 4 && g16(d + 1) == KS_BUF_SIZE && g16(d + 3) == ks_crc16((const uint8_t *)"test/board", 10) && d[5] == 6 && d[6] == 17 && g16(d + 7) == EE_SIZE - 8);
    m[1] = 2; m[0] = 7; via_custom_value_command_kb(m, 32); assert(m[0] == CMD_UNKNOWN); // leaves VIA's own channels alone
    puts("ok  stop key, start keys, saving, sleep and USB safety stops");
}
