// Connects the Key Script engine to QMK: HID commands, start/stop keys, safety stops.
// Uses VIA's "custom value" commands on a private channel, so VIA keeps working.
// SPDX-License-Identifier: GPL-2.0-or-later
#include QMK_KEYBOARD_H
#include "via.h"
#include "usb_device_state.h"
#include "engine.h"

#define KS_CHANNEL 0x4B
#define KS_PROTOCOL 2
#define LEARN_MS 10000
enum { V_WRITE = 1, V_COMMIT, V_START, V_STOP, V_LEARN, V_KEYS, V_INFO = 16, V_STATUS, V_READ };

// Keys are stored by position (row<<5 | column), so remapping can't break the stop key.
#define POS(r, c) ((uint8_t)(((r) << 5) | (c)))
static uint8_t  stop_pos = POS(0, 16), start_pos = POS(0, 15); // Pause, Scroll Lock
static uint8_t  learn; // 1 = next key becomes the stop key, 2 = the start key
static uint16_t learn_t;
static uint8_t  swallow = 0xFF;
static volatile bool usb_lost; // set from an interrupt, acted on in the main loop

static void load_keys(void) {
    uint32_t v = eeconfig_read_user();
    uint8_t  a = v >> 8, b = v >> 16;
    if ((uint8_t)v == 0x5C && (uint8_t)(v >> 24) == (uint8_t)(a ^ b ^ 0x5C) && a != b) {
        stop_pos  = a;
        start_pos = b;
    }
}
static void save_keys(void) {
    eeconfig_update_user(0x5CUL | ((uint32_t)stop_pos << 8) | ((uint32_t)start_pos << 16) | ((uint32_t)(uint8_t)(stop_pos ^ start_pos ^ 0x5C) << 24));
}

void keyboard_post_init_user(void) { load_keys(); }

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

void housekeeping_task_user(void) {
    if (learn && timer_elapsed(learn_t) > LEARN_MS) learn = 0;
    if (usb_lost) {
        usb_lost = false;
        ks_stop(KS_R_USB);
    }
    ks_tick(timer_read32());
}

// Runs before layers, VIA macros and everything else.
bool pre_process_record_user(uint16_t keycode, keyrecord_t *record) {
    if (!IS_KEYEVENT(record->event)) return true;
    uint8_t pos  = POS(record->event.key.row, record->event.key.col);
    bool    down = record->event.pressed;
    if (!down && pos == swallow) {
        swallow = 0xFF;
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
        ks_start(timer_read32(), 0, timer_read32() * 2654435761UL ^ ((uint32_t)TCNT0 << 24) ^ ks.crc);
        return false;
    }
    // A VIA macro would freeze the keyboard, and the stop key with it.
    if (down && ks_active() && keycode >= QK_MACRO && keycode <= QK_MACRO_MAX) return false;
    return true;
}

// The PC slept, restarted or disconnected.
void suspend_power_down_user(void) { ks_stop(KS_R_USB); }
void notify_usb_device_state_change_user(struct usb_device_state s) {
    if (s.configure_state != USB_DEVICE_STATE_CONFIGURED) usb_lost = true;
}

static uint16_t g16(const uint8_t *p) { return ((uint16_t)p[0] << 8) | p[1]; }
static uint32_t g32(const uint8_t *p) { return ((uint32_t)g16(p) << 16) | g16(p + 2); }
static void     p16(uint8_t *p, uint16_t v) { p[0] = v >> 8; p[1] = v; }
static void     p32(uint8_t *p, uint32_t v) { p16(p, v >> 16); p16(p + 2, v); }

void via_custom_value_command_kb(uint8_t *data, uint8_t length) {
    uint8_t *d = data + 3; // [command, channel, value, payload...]
    if (length < 32 || data[1] != KS_CHANNEL) {
        data[0] = id_unhandled;
        return;
    }
    if (data[0] == id_custom_set_value) {
        switch (data[2]) {
            case V_WRITE:
                d[0] = d[2] <= 26 ? ks_write(g16(d), d + 3, d[2]) : KS_E_RANGE;
                return;
            case V_COMMIT:
                d[0] = ks_commit(g16(d), g16(d + 2), g32(d + 4));
                return;
            case V_START:
                learn = 0;
                d[0]  = ks_start(timer_read32(), g16(d), g32(d + 2));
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
            case V_KEYS: // stop and start key chosen in the app
                if (ks_active()) {
                    d[0] = KS_E_BUSY;
                } else if (d[0] == d[1] || (d[0] >> 5) >= MATRIX_ROWS || (d[1] >> 5) >= MATRIX_ROWS || (d[0] & 31) >= MATRIX_COLS || (d[1] & 31) >= MATRIX_COLS) {
                    d[0] = KS_E_RANGE;
                } else {
                    stop_pos  = d[0];
                    start_pos = d[1];
                    learn     = 0;
                    save_keys();
                    d[0] = KS_OK;
                }
                return;
        }
    } else if (data[0] == id_custom_get_value) {
        switch (data[2]) {
            case V_INFO:
                d[0] = KS_PROTOCOL;
                p16(d + 1, KS_BUF_SIZE);
                return;
            case V_STATUS:
                d[0] = ks.state;
                d[1] = ks.reason;
                p32(d + 2, ks.elapsed_ms);
                p32(d + 6, ks.presses);
                p32(d + 10, ks.limit_ms);
                p16(d + 14, ks.len);
                p16(d + 16, ks.crc);
                d[18] = stop_pos;
                d[19] = start_pos;
                d[20] = learn;
                return;
            case V_READ:
                if (d[2] > 26) d[2] = 26;
                ks_read(g16(d), d + 3, d[2]);
                return;
        }
    }
    data[0] = id_unhandled;
}
