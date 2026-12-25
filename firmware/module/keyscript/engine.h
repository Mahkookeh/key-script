// Key Script engine: runs a small script of randomised key presses.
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
#define KS_MIN_KEY_GAP 4         // ms between any two key events
#define KS_MAX_PAUSE 1000        // ms without a tick before giving up
#define KS_MAX_LIMIT_S 14400UL   // 4 hours, whatever the app asks for

// Script = [time count n] [n x (min16 max16 flags)] [ops...]   (big-endian)
enum { KS_END = 0, KS_DOWN, KS_UP, KS_WAIT, KS_LOOP, KS_LOOP_END, KS_CHANCE, KS_CHANCE_END };
// flags: bit 0 prime, bit 1 favour the middle, bit 2 lean short (else long),
//        bits 3-7 lean strength in quarter picks (0 = no lean)
enum { KS_F_PRIME = 1, KS_F_NATURAL = 2, KS_F_SHORT = 4 };
enum { KS_EMPTY = 0, KS_READY, KS_COUNTDOWN, KS_RUNNING };
enum { KS_R_NONE = 0, KS_R_FINISHED, KS_R_LIMIT, KS_R_STOP_KEY, KS_R_APP, KS_R_USB, KS_R_FAULT };
enum { KS_OK = 0, KS_E_BUSY, KS_E_RANGE, KS_E_CRC, KS_E_SCRIPT, KS_E_EMPTY, KS_E_NO_STOP_KEY };

typedef struct {
    uint8_t  state, reason;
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
uint8_t  ks_commit(uint16_t len, uint16_t crc, uint32_t limit_s);
uint8_t  ks_start(uint32_t now, uint16_t delay_ms, uint32_t seed);
void     ks_stop(uint8_t reason);
void     ks_tick(uint32_t now);
static inline bool ks_active(void) { return ks.state >= KS_COUNTDOWN; }
