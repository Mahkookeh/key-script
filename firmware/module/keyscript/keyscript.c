// Key Script for QMK: connects the engine to the keyboard. Works on any QMK keyboard with USB raw HID.
// SPDX-License-Identifier: GPL-2.0-or-later
#include QMK_KEYBOARD_H
#include <string.h>
#include "raw_hid.h"
#include "usb_device_state.h"
#include "engine.h"

ASSERT_COMMUNITY_MODULES_MIN_API_VERSION(1, 1, 3);

#define KS_CHANNEL 0x4B
#define KS_PROTOCOL 3
#define LEARN_MS 10000
enum { CMD_SET = 0x07, CMD_GET = 0x08, CMD_UNKNOWN = 0xFF }; // the same numbers VIA uses
enum { V_WRITE = 1, V_COMMIT, V_START, V_STOP, V_LEARN, V_KEYS, V_LOAD, V_INFO = 16, V_STATUS, V_READ };

// Keys are remembered by position (row, column), so remapping can't break the stop key.
#define POS(r, c) (((uint16_t)(r) << 8) | (c))
#define NONE 0xFFFF
_Static_assert(MATRIX_ROWS <= 32 && MATRIX_COLS <= 32, "matrix too large");

static uint16_t stop_pos = NONE, start_pos = NONE, swallow = NONE, learn_t;
static uint8_t  learn; // 1 = next key becomes the stop key, 2 = the start key
static uint32_t seed;

// Room for a script in permanent memory, after the keys (4 bytes) and its length, check and time limit (6 bytes).
#define SAVE_MAX (EECONFIG_MODULE_KEYSCRIPT_DATA_SIZE > 10 ? EECONFIG_MODULE_KEYSCRIPT_DATA_SIZE - 10 : 0)
static bool saved; // the script in memory is also the one kept for the next plug-in

static uint16_t g16(const uint8_t *p) { return ((uint16_t)p[0] << 8) | p[1]; }
static uint32_t g32(const uint8_t *p) { return ((uint32_t)g16(p) << 16) | g16(p + 2); }
static void     p16(uint8_t *p, uint16_t v) { p[0] = v >> 8; p[1] = v; }
static void     p32(uint8_t *p, uint32_t v) { p16(p, v >> 16); p16(p + 2, v); }

static bool pos_ok(uint16_t p) { return (p >> 8) < MATRIX_ROWS && (p & 0xFF) < MATRIX_COLS; }

// Saved as: 0x5C, then 10 bits per key (0x3FF = none), then a 4-bit check.
static uint16_t pack(uint16_t p) { return p == NONE ? 0x3FF : ((p >> 8) << 5) | (p & 31); }
static uint16_t unpack(uint16_t v) { return v == 0x3FF ? NONE : POS(v >> 5, v & 31); }
static uint8_t  check(uint32_t v) {
    uint8_t c = 0xA;
    for (uint8_t i = 0; i < 28; i += 4) c ^= (v >> i) & 15;
    return c;
}
static void save_keys(void) {
    uint32_t v = 0x5CUL | ((uint32_t)pack(stop_pos) << 8) | ((uint32_t)pack(start_pos) << 18);
    v |= (uint32_t)check(v) << 28;
    eeconfig_update_keyscript_datablock(&v, 0, 4);
}
static void load_keys(void) {
    uint32_t v = 0;
    eeconfig_read_keyscript_datablock(&v, 0, 4);
    if ((v & 0xFF) == 0x5C && (v >> 28) == check(v & 0x0FFFFFFF)) {
        uint16_t a = unpack((v >> 8) & 0x3FF), b = unpack((v >> 18) & 0x3FF);
        if ((a == NONE || pos_ok(a)) && (b == NONE || pos_ok(b)) && (a != b || a == NONE)) {
            stop_pos  = a;
            start_pos = b;
            return;
        }
    }
    // First run: use Pause and Scroll Lock if this keyboard has them. Otherwise the app asks.
    for (uint8_t r = 0; r < MATRIX_ROWS; r++) {
        for (uint8_t c = 0; c < MATRIX_COLS; c++) {
            uint16_t k = keymap_key_to_keycode(0, (keypos_t){.row = r, .col = c});
            if (k == KC_PAUSE && stop_pos == NONE) stop_pos = POS(r, c);
            if (k == KC_SCROLL_LOCK && start_pos == NONE) start_pos = POS(r, c);
        }
    }
    if (stop_pos != NONE) save_keys(); // so moving Pause or Scroll Lock in VIA later doesn't lose them
}

// Keeps the script for the next time the keyboard is plugged in. One that doesn't fit clears the old one,
// so the start key never runs something you replaced.
static void save_script(void) {
    if (SAVE_MAX == 0) return;
    uint8_t  b[16] = {0};
    uint16_t len   = ks.len;
    saved          = len <= SAVE_MAX;
    if (saved) {
        for (uint16_t i = 0; i < len; i += sizeof b) {
            uint8_t n = len - i < sizeof b ? len - i : sizeof b;
            ks_read(i, b, n);
            eeconfig_update_keyscript_datablock(b, 10 + i, n);
        }
        p16(b, len);
        p16(b + 2, ks.crc);
        p16(b + 4, ks.limit_ms / 1000);
    }
    eeconfig_update_keyscript_datablock(b, 4, 6);
}
// Only makes the script ready. It never runs until the start key is pressed.
static uint8_t load_script(void) {
    if (SAVE_MAX == 0) return KS_E_EMPTY;
    if (ks_active()) return KS_E_BUSY;
    uint8_t h[6], b[16];
    eeconfig_read_keyscript_datablock(h, 4, 6);
    uint16_t len = g16(h);
    if (len == 0 || len > SAVE_MAX) return KS_E_EMPTY;
    for (uint16_t i = 0; i < len; i += sizeof b) {
        uint8_t n = len - i < sizeof b ? len - i : sizeof b;
        eeconfig_read_keyscript_datablock(b, 10 + i, n);
        if (ks_write(i, b, n)) return KS_E_RANGE;
    }
    uint8_t r = ks_commit(len, g16(h + 2), g16(h + 4));
    saved     = r == KS_OK;
    return r;
}

void keyboard_post_init_keyscript(void) {
    keyboard_post_init_keyscript_kb();
    load_keys();
    load_script();
}

void ks_key(uint8_t kc, bool down) {
    if (down) {
        register_code(kc);
    } else {
        unregister_code(kc);
    }
}
void ks_all_released(uint8_t reason) {
    if (reason != KS_R_FINISHED) clear_keyboard();
}

static uint8_t start(uint16_t delay_ms, uint32_t s) {
    // Never run without a stop key that is known to exist.
    return stop_pos == NONE ? KS_E_NO_STOP_KEY : ks_start(timer_read32(), delay_ms, s);
}

void housekeeping_task_keyscript(void) {
    housekeeping_task_keyscript_kb();
    if (learn && timer_elapsed(learn_t) > LEARN_MS) learn = 0;
    if (ks_active() && usb_device_state_get_configure_state() != USB_DEVICE_STATE_CONFIGURED) ks_stop(KS_R_USB);
    ks_tick(timer_read32());
}

void suspend_power_down_keyscript(void) {
    suspend_power_down_keyscript_kb();
    ks_stop(KS_R_USB);
}

// Runs before layers, VIA macros and everything else.
bool pre_process_record_keyscript(uint16_t keycode, keyrecord_t *record) {
    if (!pre_process_record_keyscript_kb(keycode, record)) return false;
    if (!IS_KEYEVENT(record->event)) return true;
    uint16_t pos  = POS(record->event.key.row, record->event.key.col);
    bool     down = record->event.pressed;
    if (!down && pos == swallow) {
        swallow = NONE;
        return false;
    }
    if (learn && down) {
        if (learn == 1 && pos != start_pos) stop_pos = pos;
        if (learn == 2 && pos != stop_pos) start_pos = pos;
        learn   = 0;
        swallow = pos;
        save_keys();
        return false;
    }
    if (pos == stop_pos) { // does nothing else, ever
        if (down) ks_stop(KS_R_STOP_KEY);
        return false;
    }
    if (pos == start_pos && down && ks.state != KS_EMPTY) {
        swallow = pos;
        seed    = (seed ^ timer_read32()) * 2654435761UL + 1;
        start(0, seed);
        return false;
    }
    // Keyboard macros freeze the keyboard while they play, and the stop key with it.
    if (down && ks_active() && keycode >= QK_MACRO && keycode <= QK_MACRO_MAX) return false;
    return true;
}

// Handles one request in place. [command, channel, value, payload...]
static void ks_command(uint8_t *data, uint8_t length) {
    uint8_t *d = data + 3;
    if (length < 32 || data[1] != KS_CHANNEL) {
        data[0] = CMD_UNKNOWN;
        return;
    }
    if (data[0] == CMD_SET) {
        switch (data[2]) {
            case V_WRITE:
                d[0] = d[2] <= 26 ? ks_write(g16(d), d + 3, d[2]) : KS_E_RANGE;
                return;
            case V_COMMIT:
                seed ^= g32(d + 8);
                d[0]  = ks_commit(g16(d), g16(d + 2), g32(d + 4));
                saved = false;
                if (d[0] == KS_OK && d[12] != 1) save_script(); // 1 = just a test, keep the saved script
                return;
            case V_START:
                learn = 0;
                d[0]  = start(g16(d), g32(d + 2));
                return;
            case V_STOP:
                ks_stop(KS_R_APP);
                d[0] = KS_OK;
                return;
            case V_LEARN:
                if (!ks_active()) {
                    learn   = d[0] <= 2 ? d[0] : 0;
                    learn_t = timer_read();
                }
                d[0] = KS_OK;
                return;
            case V_LOAD: // go back to the saved script
                d[0] = load_script();
                return;
            case V_KEYS: { // stop and start key chosen in the app
                uint16_t a = g16(d), b = g16(d + 2);
                if (ks_active()) {
                    d[0] = KS_E_BUSY;
                } else if (a == b || !pos_ok(a) || !(b == NONE || pos_ok(b))) {
                    d[0] = KS_E_RANGE;
                } else {
                    stop_pos  = a;
                    start_pos = b;
                    learn     = 0;
                    save_keys();
                    d[0] = KS_OK;
                }
                return;
            }
        }
    } else if (data[0] == CMD_GET) {
        switch (data[2]) {
            case V_INFO:
                d[0] = KS_PROTOCOL;
                p16(d + 1, KS_BUF_SIZE);
                p16(d + 3, ks_crc16((const uint8_t *)KS_TARGET, strlen(KS_TARGET)));
                d[5] = MATRIX_ROWS;
                d[6] = MATRIX_COLS;
                p16(d + 7, SAVE_MAX);
                return;
            case V_STATUS:
                d[0] = ks.state;
                d[1] = ks.reason;
                p32(d + 2, ks.elapsed_ms);
                p32(d + 6, ks.presses);
                p32(d + 10, ks.limit_ms);
                p16(d + 14, ks.len);
                p16(d + 16, ks.crc);
                p16(d + 18, stop_pos);
                p16(d + 20, start_pos);
                d[22] = learn;
                d[23] = saved && ks.state != KS_EMPTY;
                return;
            case V_READ:
                if (d[2] > 26) d[2] = 26;
                ks_read(g16(d), d + 3, d[2]);
                return;
        }
    }
    data[0] = CMD_UNKNOWN;
}

#ifndef KS_HOOK
#    define KS_HOOK 0
#endif
#if !defined(VIA_ENABLE) // no VIA on this keyboard: answer directly
void raw_hid_receive(uint8_t *data, uint8_t length) {
    ks_command(data, length);
    raw_hid_send(data, length);
}
#elif KS_HOOK == 0
void via_custom_value_command_kb(uint8_t *data, uint8_t length) { ks_command(data, length); }
#else // the keyboard already uses the hook above
bool via_command_kb(uint8_t *data, uint8_t length) {
    if ((data[0] != CMD_SET && data[0] != CMD_GET) || data[1] != KS_CHANNEL) return false;
    ks_command(data, length);
    raw_hid_send(data, length);
    return true;
}
#endif
