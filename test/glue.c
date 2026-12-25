// Tests keyscript.c (stop key, start key, USB safety) with a stand-in for QMK.
#include <assert.h>
#include <stdio.h>
#include <string.h>
#define QMK_KEYBOARD_H "qmk.h"
#include "keyscript.c"
uint32_t T = 1000, EE = 0; uint8_t TCNT0; static int down[256], clears;
void register_code(uint8_t k) { down[k] = 1; } void unregister_code(uint8_t k) { down[k] = 0; } void clear_keyboard(void) { memset(down, 0, sizeof down); clears++; }
static int held_n(void) { int n = 0; for (int i = 0; i < 256; i++) n += down[i]; return n; }
static bool key(int r, int c, bool p, uint16_t kc) { keyrecord_t k = {{{r, c}, p}}; return pre_process_record_user(kc, &k); }
static uint8_t m[32]; static uint8_t *cmd(uint8_t c, uint8_t v, const uint8_t *p, int n) { memset(m, 0, 32); m[0] = c; m[1] = KS_CHANNEL; m[2] = v; if (n) memcpy(m + 3, p, n); via_custom_value_command_kb(m, 32); return m + 3; }
static void run(int ms) { while (ms--) { T++; housekeeping_task_user(); } }
static uint16_t crc(const uint8_t *p, int n) { uint16_t c = 0xFFFF; while (n--) { c ^= *p++ << 8; for (int i = 0; i < 8; i++) c = c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1; } return c; }
int main(void) {
    keyboard_post_init_user();
    assert(!key(0, 16, 1, 0x48) && !key(0, 16, 0, 0x48)); // stop key never types, even when idle
    assert(key(0, 15, 1, 0x47) && key(0, 15, 0, 0x47));   // start key is normal with no script
    uint8_t s[] = {2, 0, 50, 0, 90, 0, 0, 20, 0, 40, 0, 4, 0, 0, 0, 0, 1, 0xE1, 1, 4, 3, 0, 2, 4, 3, 1, 2, 0xE1, 5, 0}, w[29] = {0, 0, 26};
    memcpy(w + 3, s, 26); assert(cmd(7, V_WRITE, w, 29)[0] == 0); w[1] = 26; w[2] = sizeof s - 26; memcpy(w + 3, s + 26, sizeof s - 26); assert(cmd(7, V_WRITE, w, 29)[0] == 0);
    uint16_t c = crc(s, sizeof s); uint8_t co[] = {0, sizeof s, c >> 8, c, 0, 0, 7, 8}, st[6] = {0, 0, 1, 2, 3, 4}; assert(cmd(7, V_COMMIT, co, 8)[0] == 0);
    for (int i = 1; i < 300; i++) { // stop key at many different moments
        assert(cmd(7, V_START, st, 6)[0] == 0); run(i); assert(ks_active());
        assert(!key(0, 16, 1, 0x7700)); assert(!ks_active() && !held_n() && ks.reason == KS_R_STOP_KEY); // even if it's mapped to a macro
        assert(!key(0, 16, 0, 0)); run(200); assert(!held_n());
    }
    assert(!key(0, 15, 1, 0x47) && !key(0, 15, 0, 0x47) && ks_active()); // start key runs the stored script
    run(20); assert(!key(1, 1, 1, QK_MACRO) && key(1, 2, 1, 4) && ks_active()); // VIA macro blocked, normal typing allowed
    struct usb_device_state u = {USB_DEVICE_STATE_INIT}; notify_usb_device_state_change_user(u); run(1); assert(!ks_active() && ks.reason == KS_R_USB && !held_n());
    key(0, 15, 1, 0); key(0, 15, 0, 0); run(20); suspend_power_down_user(); assert(!ks_active() && !held_n());
    uint8_t one = 1; cmd(7, V_LEARN, &one, 1); assert(!key(0, 15, 1, 0) && !key(0, 15, 0, 0) && stop_pos == POS(0, 16)); // can't share the start key
    cmd(7, V_LEARN, &one, 1); assert(!key(2, 3, 1, 9) && !key(2, 3, 0, 9)); assert(stop_pos == POS(2, 3));
    stop_pos = 0; load_keys(); assert(stop_pos == POS(2, 3)); // remembered after unplugging
    cmd(7, V_START, st, 6); run(30); key(2, 3, 1, 9); assert(!ks_active()); assert(key(0, 16, 1, 0x48)); // Pause is ordinary again
    uint8_t k1[] = {POS(3, 4), POS(0, 13)}, bad1[] = {5, 5}, bad2[] = {POS(6, 0), 5}, bad3[] = {POS(0, 17), 5}; // keys sent from the app
    assert(cmd(7, V_KEYS, bad1, 2)[0] && cmd(7, V_KEYS, bad2, 2)[0] && cmd(7, V_KEYS, bad3, 2)[0] && stop_pos == POS(2, 3)); assert(cmd(7, V_KEYS, k1, 2)[0] == 0);
    stop_pos = 0; load_keys(); assert(stop_pos == POS(3, 4) && start_pos == POS(0, 13)); key(0, 13, 1, 0); key(0, 13, 0, 0); run(30); assert(ks_active() && cmd(7, V_KEYS, bad1, 2)[0] == KS_E_BUSY); key(3, 4, 1, 0); assert(!ks_active() && !held_n());
    m[1] = 2; m[0] = 7; via_custom_value_command_kb(m, 32); assert(m[0] == id_unhandled); // leaves VIA's own channels alone
    puts("ok  stop key, start key and USB safety stops");
}
