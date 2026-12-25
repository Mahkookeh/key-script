// Key Script for QMK: connects the engine to the keyboard. Works on any QMK keyboard with USB raw HID.
// SPDX-License-Identifier: GPL-2.0-or-later
#include QMK_KEYBOARD_H
#include <string.h>
#include "raw_hid.h"
#include "usb_device_state.h"
#include "engine.h"

ASSERT_COMMUNITY_MODULES_MIN_API_VERSION(1, 1, 3);

#define KS_CHANNEL 0x4B
#define KS_PROTOCOL 4
#define LEARN_MS 10000
enum { CMD_SET = 0x07, CMD_GET = 0x08, CMD_UNKNOWN = 0xFF }; // the same numbers VIA uses
enum { V_WRITE = 1, V_COMMIT, V_START, V_STOP, V_LEARN, V_STOP_KEY, V_LOAD, V_INFO = 16, V_STATUS, V_READ };

// Keys are remembered by position (row, column), so remapping can't break the stop key.
// Each script brings its own start key. They all share one stop key.
#define POS(r, c) (((uint16_t)(r) << 8) | (c))
#define NONE 0xFFFF
_Static_assert(MATRIX_ROWS <= 32 && MATRIX_COLS <= 32, "matrix too large");

static uint16_t stop_pos = NONE, swallow = NONE, picked = NONE, learn_t;
static bool     learn; // the next key pressed is only reported to the app, as "picked"
static uint32_t seed;

// Permanent memory for the scripts: their length and check (4 bytes), then the library itself.
#ifdef KS_TAIL
#    include "eeprom.h"
#    ifndef DYNAMIC_KEYMAP_EEPROM_MAX_ADDR
#        define DYNAMIC_KEYMAP_EEPROM_MAX_ADDR (TOTAL_EEPROM_BYTE_COUNT - 1)
#    endif
#    define STORE_SIZE (KS_TAIL)
#    define STORE_AT(o) ((void *)(uintptr_t)(DYNAMIC_KEYMAP_EEPROM_MAX_ADDR + 1 - (KS_TAIL) + (o)))
static void store_read(void *p, uint16_t o, uint16_t n) { eeprom_read_block(p, STORE_AT(o), n); }
static void store_write(const void *p, uint16_t o, uint16_t n) { eeprom_update_block(p, STORE_AT(o), n); }
#else
#    define STORE_SIZE (EECONFIG_MODULE_KEYSCRIPT_DATA_SIZE - 4)
static void store_read(void *p, uint16_t o, uint16_t n) { eeconfig_read_keyscript_datablock(p, 4 + o, n); }
static void store_write(const void *p, uint16_t o, uint16_t n) { eeconfig_update_keyscript_datablock(p, 4 + o, n); }
#endif
#define SAVE_MAX (STORE_SIZE > 4 ? STORE_SIZE - 4 : 0)
static bool saved; // the scripts in memory are also the ones kept for the next plug-in

static uint16_t g16(const uint8_t *p) { return ((uint16_t)p[0] << 8) | p[1]; }
static uint32_t g32(const uint8_t *p) { return ((uint32_t)g16(p) << 16) | g16(p + 2); }
static void     p16(uint8_t *p, uint16_t v) { p[0] = v >> 8; p[1] = v; }
static void     p32(uint8_t *p, uint32_t v) { p16(p, v >> 16); p16(p + 2, v); }

static bool pos_ok(uint16_t p) { return (p >> 8) < MATRIX_ROWS && (p & 0xFF) < MATRIX_COLS; }

// Saved as: 0x5D, the position, then a check byte.
static void save_stop(void) {
    uint8_t b[4] = {0x5D, stop_pos >> 8, stop_pos, 0};
    b[3]         = b[0] ^ b[1] ^ (uint8_t)(b[2] * 7) ^ 0xA5;
    eeconfig_update_keyscript_datablock(b, 0, 4);
}
static void load_stop(void) {
    uint8_t b[4] = {0};
    eeconfig_read_keyscript_datablock(b, 0, 4);
    if (b[0] == 0x5D && b[3] == (uint8_t)(b[0] ^ b[1] ^ (uint8_t)(b[2] * 7) ^ 0xA5) && pos_ok(g16(b + 1))) {
        stop_pos = g16(b + 1);
        return;
    }
    // First run: use Pause if this keyboard has it. Otherwise the app asks.
    for (uint8_t r = 0; r < MATRIX_ROWS && stop_pos == NONE; r++)
        for (uint8_t c = 0; c < MATRIX_COLS && stop_pos == NONE; c++)
            if (keymap_key_to_keycode(0, (keypos_t){.row = r, .col = c}) == KC_PAUSE) stop_pos = POS(r, c);
    if (stop_pos != NONE) save_stop(); // so moving Pause in VIA later doesn't lose it
}

// Keeps the scripts for the next time the keyboard is plugged in. If they don't fit, the old ones are cleared,
// so a start key never runs something you replaced.
static void save_scripts(void) {
    if (SAVE_MAX == 0) return;
    uint8_t b[16] = {0};
    saved         = ks.len <= SAVE_MAX;
    if (saved) {
        for (uint16_t i = 0; i < ks.len; i += sizeof b) {
            uint8_t n = ks.len - i < sizeof b ? ks.len - i : sizeof b;
            ks_read(i, b, n);
            store_write(b, 4 + i, n);
        }
        p16(b, ks.len);
        p16(b + 2, ks.crc);
    }
    store_write(b, 0, 4);
}
// Only makes the scripts ready. They never run until a start key is pressed.
static uint8_t load_scripts(void) {
    if (SAVE_MAX == 0) return KS_E_EMPTY;
    if (ks_active()) return KS_E_BUSY;
    uint8_t h[4], b[16];
    store_read(h, 0, 4);
    uint16_t len = g16(h);
    if (len == 0 || len > SAVE_MAX) return KS_E_EMPTY;
    for (uint16_t i = 0; i < len; i += sizeof b) {
        uint8_t n = len - i < sizeof b ? len - i : sizeof b;
        store_read(b, 4 + i, n);
        if (ks_write(i, b, n)) return KS_E_RANGE;
    }
    uint8_t r = ks_commit(len, g16(h + 2));
    saved     = r == KS_OK;
    return r;
}

void keyboard_post_init_keyscript(void) {
    keyboard_post_init_keyscript_kb();
    load_stop();
    load_scripts();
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

static uint8_t start(uint8_t slot, uint16_t delay_ms, uint32_t s) {
    // Never run without a stop key that is known to exist.
    return stop_pos == NONE ? KS_E_NO_STOP_KEY : ks_start(slot, timer_read32(), delay_ms, s);
}

void housekeeping_task_keyscript(void) {
    housekeeping_task_keyscript_kb();
    if (learn && timer_elapsed(learn_t) > LEARN_MS) learn = false;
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
        learn   = false;
        picked  = pos;
        swallow = pos;
        return false;
    }
    if (pos == stop_pos) { // does nothing else, ever
        if (down) ks_stop(KS_R_STOP_KEY);
        return false;
    }
    for (uint8_t i = 0; down && ks.state != KS_EMPTY && i < ks.count; i++) {
        if (pos != ks_start_key(i)) continue;
        swallow = pos;
        if (ks_active()) {
            if (ks.slot == i) return false; // already running
            ks_stop(KS_R_SWITCH);           // one script at a time: change over to this one
        }
        seed = (seed ^ timer_read32()) * 2654435761UL + 1;
        start(i, 0, seed);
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
            case V_COMMIT: // length, check, some randomness
                seed ^= g32(d + 4);
                d[0]  = ks_commit(g16(d), g16(d + 2));
                saved = false;
                if (d[0] == KS_OK) save_scripts();
                return;
            case V_START: // which script, delay, random seed
                learn = false;
                d[0]  = start(d[0], g16(d + 1), g32(d + 3));
                return;
            case V_STOP:
                ks_stop(KS_R_APP);
                d[0] = KS_OK;
                return;
            case V_LEARN: // 1 = report the next key pressed, 0 = never mind
                learn   = d[0] == 1 && !ks_active();
                picked  = NONE;
                learn_t = timer_read();
                d[0]    = KS_OK;
                return;
            case V_LOAD: // go back to the saved scripts
                d[0] = load_scripts();
                return;
            case V_STOP_KEY: {
                uint16_t p = g16(d);
                if (ks_active()) {
                    d[0] = KS_E_BUSY;
                } else if (!pos_ok(p)) {
                    d[0] = KS_E_RANGE;
                } else {
                    stop_pos = p;
                    save_stop();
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
                p16(d + 20, picked);
                d[22] = learn;
                d[23] = saved;
                d[24] = ks.slot;
                d[25] = ks.count;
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
