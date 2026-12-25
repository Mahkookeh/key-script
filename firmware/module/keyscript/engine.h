// Key Script engine: holds a few small scripts of randomised key presses and runs one at a time.
// Plain C with no QMK dependency, so it can be tested on a PC.
// SPDX-License-Identifier: GPL-2.0-or-later
#pragma once
#include <stdbool.h>
#include <stdint.h>

#ifndef KS_BUF_SIZE
#    define KS_BUF_SIZE 1024
#endif
#define KS_MAX_DEPTH 6
#define KS_MAX_HELD 10
#define KS_MAX_TIMES 64
#define KS_MAX_SCRIPTS 8
#define KS_NO_KEY 0xFFFF         // a script without a start key
#define KS_MIN_KEY_GAP 4         // ms between any two key events
#define KS_MAX_PAUSE 1000        // ms without a tick before giving up
#define KS_MAX_LIMIT_S 14400UL   // 4 hours, whatever the app asks for

// Everything is big-endian.
// Library = [script count n] [n x (start key16, time limit in seconds16, length16)] [the scripts] [their names, for the app]
// Script  = [time count n] [n x (min16 max16 flags)] [ops...]
//   DOWN key, UP key, WAIT time, LOOP min16 max16, LOOP_END, CHANCE percent end16, CHANCE_END,
//   FOREVER (ends with LOOP_END), FOR tenths-of-a-second16 (ends with LOOP_END),
//   KS_PRESS | hold time << 4 | wait time, key: a whole key press in two bytes
enum { KS_END = 0, KS_DOWN, KS_UP, KS_WAIT, KS_LOOP, KS_LOOP_END, KS_CHANCE, KS_CHANCE_END, KS_FOREVER, KS_FOR, KS_PRESS = 0x80 };
// flags: bit 0 prime, bit 1 favour the middle, bit 2 lean short (else long),
//        bits 3-7 lean strength in quarter picks (0 = no lean)
enum { KS_F_PRIME = 1, KS_F_NATURAL = 2, KS_F_SHORT = 4 };
enum { KS_EMPTY = 0, KS_READY, KS_COUNTDOWN, KS_RUNNING };
enum { KS_R_NONE = 0, KS_R_FINISHED, KS_R_LIMIT, KS_R_STOP_KEY, KS_R_APP, KS_R_USB, KS_R_FAULT, KS_R_SWITCH };
enum { KS_OK = 0, KS_E_BUSY, KS_E_RANGE, KS_E_CRC, KS_E_SCRIPT, KS_E_EMPTY, KS_E_NO_STOP_KEY };

typedef struct {
    uint8_t  state, reason, count, slot; // count = scripts held, slot = the one started last
    uint16_t len, crc;
    uint32_t limit_ms, elapsed_ms, presses;
} ks_status_t;

extern ks_status_t ks;

// Provided by the host (QMK, or the test harness)
void     ks_key(uint8_t keycode, bool down);
void     ks_all_released(uint8_t reason);

uint16_t ks_crc16(const uint8_t *p, uint16_t n);
uint8_t  ks_write(uint16_t off, const uint8_t *data, uint8_t len);
void     ks_read(uint16_t off, uint8_t *data, uint8_t len);
uint8_t  ks_commit(uint16_t len, uint16_t crc);
uint16_t ks_start_key(uint8_t slot);
uint8_t  ks_start(uint8_t slot, uint32_t now, uint16_t delay_ms, uint32_t seed);
void     ks_stop(uint8_t reason);
void     ks_tick(uint32_t now);
static inline bool ks_active(void) { return ks.state >= KS_COUNTDOWN; }
