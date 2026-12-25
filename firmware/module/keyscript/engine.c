// SPDX-License-Identifier: GPL-2.0-or-later
#include "engine.h"
#include <string.h>

ks_status_t ks;

static uint8_t  buf[KS_BUF_SIZE];
static uint8_t  held[KS_MAX_HELD], n_held;
static uint16_t pc;
static uint32_t rng, t_start, t_next, t_key, t_ref, t_last; // t_ref: when the last key event or wait ended
static bool     waiting;
static uint8_t  depth;
static struct {
    uint16_t body, left; // left = 0 means forever
} stack[KS_MAX_DEPTH];

static uint16_t rd16(uint16_t p) { return ((uint16_t)buf[p] << 8) | buf[p + 1]; }

static uint32_t rnd(void) {
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
}

static bool is_prime(uint16_t n) {
    if (n < 4) return n > 1;
    if (!(n & 1)) return false;
    for (uint16_t d = 3; d < 256 && d * d <= n; d += 2)
        if (n % d == 0) return false;
    return true;
}

static uint16_t pick(uint16_t lo, uint16_t hi, uint8_t flags) {
    uint32_t span = (uint32_t)hi - lo + 1, v;
    uint8_t  lean = flags >> 3;
    if (lean) { // take several picks and keep the longest (or shortest)
        v         = rnd() % span;
        uint8_t n = lean >> 2;
        if ((lean & 3) && (rnd() & 3) < (lean & 3)) n++;
        while (n--) {
            uint32_t x = rnd() % span;
            if ((flags & KS_F_SHORT) ? x < v : x > v) v = x;
        }
    } else if (flags & KS_F_NATURAL) { // values bunch around the middle
        v = rnd() % span;
        v += rnd() % span;
        v += rnd() % span;
        v = (v + 1) / 3;
    } else {
        v = rnd() % span;
    }
    v += lo;
    if (flags & KS_F_PRIME) {
        for (uint32_t d = 0; d < span; d++) {
            if (v >= lo + d && is_prime(v - d)) return v - d;
            if (v + d <= hi && is_prime(v + d)) return v + d;
        }
    }
    return v;
}

uint16_t ks_crc16(const uint8_t *p, uint16_t n) {
    uint16_t c = 0xFFFF;
    while (n--) {
        c ^= (uint16_t)*p++ << 8;
        for (uint8_t i = 0; i < 8; i++) c = (c & 0x8000) ? (c << 1) ^ 0x1021 : c << 1;
    }
    return c;
}

// Only ordinary keys and modifiers: no media, mouse, layer or bootloader codes.
static bool key_ok(uint8_t k) { return (k >= 0x04 && k <= 0xA4) || (k >= 0xE0 && k <= 0xE7); }

// Check every byte before the script is allowed to run.
static bool valid(uint16_t len) {
    if (len < 2) return false;
    uint8_t  nt = buf[0];
    uint16_t p  = 1 + (uint16_t)nt * 5;
    if (nt > KS_MAX_TIMES || p >= len) return false;
    for (uint8_t i = 0; i < nt; i++)
        if (rd16(1 + i * 5) > rd16(3 + i * 5)) return false;
    uint16_t skip[KS_MAX_DEPTH]; // 0 = loop, otherwise where a chance block must end
    uint8_t  d = 0;
    while (p < len) {
        uint8_t  op   = buf[p];
        uint8_t  size = op == KS_LOOP ? 5 : op == KS_CHANCE ? 4 : (op == KS_DOWN || op == KS_UP || op == KS_WAIT) ? 2 : 1;
        if (p + size > len) return false;
        switch (op) {
            case KS_END:
                return d == 0 && p + 1 == len;
            case KS_DOWN:
            case KS_UP:
                if (!key_ok(buf[p + 1])) return false;
                break;
            case KS_WAIT:
                if (buf[p + 1] >= nt) return false;
                break;
            case KS_LOOP: {
                uint16_t lo = rd16(p + 1), hi = rd16(p + 3);
                if (d == KS_MAX_DEPTH || lo > hi || (lo == 0 && hi != 0)) return false;
                skip[d++] = 0;
                break;
            }
            case KS_CHANCE:
                if (d == KS_MAX_DEPTH || buf[p + 1] > 100 || rd16(p + 2) <= p) return false;
                skip[d++] = rd16(p + 2);
                break;
            case KS_LOOP_END:
                if (d == 0 || skip[--d] != 0) return false;
                break;
            case KS_CHANCE_END:
                if (d == 0 || skip[--d] != p + 1) return false;
                break;
            default:
                return false;
        }
        p += size;
    }
    return false;
}

uint8_t ks_write(uint16_t off, const uint8_t *data, uint8_t len) {
    if (ks_active()) return KS_E_BUSY;
    if (off > KS_BUF_SIZE || len > KS_BUF_SIZE - off) return KS_E_RANGE;
    ks.state = KS_EMPTY;
    memcpy(buf + off, data, len);
    return KS_OK;
}

void ks_read(uint16_t off, uint8_t *data, uint8_t len) {
    while (len--) {
        *data++ = off < KS_BUF_SIZE ? buf[off] : 0;
        off++;
    }
}

uint8_t ks_commit(uint16_t len, uint16_t crc, uint32_t limit_s) {
    if (ks_active()) return KS_E_BUSY;
    ks.state = KS_EMPTY;
    if (len > KS_BUF_SIZE || limit_s == 0) return KS_E_RANGE;
    if (ks_crc16(buf, len) != crc) return KS_E_CRC;
    if (!valid(len)) return KS_E_SCRIPT;
    if (limit_s > KS_MAX_LIMIT_S) limit_s = KS_MAX_LIMIT_S;
    ks.limit_ms = limit_s * 1000UL;
    ks.len      = len;
    ks.crc      = crc;
    ks.reason   = KS_R_NONE;
    ks.elapsed_ms = ks.presses = 0;
    ks.state    = KS_READY;
    return KS_OK;
}

uint8_t ks_start(uint32_t now, uint16_t delay_ms, uint32_t seed) {
    if (ks_active()) return KS_E_BUSY;
    if (ks.state != KS_READY) return KS_E_EMPTY;
    rng = seed ? seed : 0x1234567;
    pc  = 1 + (uint16_t)buf[0] * 5;
    depth = n_held = 0;
    waiting        = false;
    ks.elapsed_ms = ks.presses = 0;
    ks.reason = KS_R_NONE;
    t_start   = now + delay_ms;
    t_key     = t_start - KS_MIN_KEY_GAP;
    t_ref     = t_start;
    t_last    = now;
    ks.state  = KS_COUNTDOWN;
    return KS_OK;
}

void ks_stop(uint8_t reason) {
    if (!ks_active()) return;
    ks.state  = KS_READY; // set first, so nothing can press another key
    ks.reason = reason;
    while (n_held) ks_key(held[--n_held], false);
    ks_all_released(reason);
}

static bool set_key(uint8_t k, bool down) {
    uint8_t i = 0;
    while (i < n_held && held[i] != k) i++;
    if (down) {
        if (i == n_held) {
            if (n_held == KS_MAX_HELD) return false;
            held[n_held++] = k;
            ks.presses++;
            ks_key(k, true);
        }
    } else if (i < n_held) {
        held[i] = held[--n_held];
        ks_key(k, false);
    }
    return true;
}

void ks_tick(uint32_t now) {
    // The keyboard was asleep or stuck: stop instead of carrying on afterwards.
    uint32_t gap = now - t_last;
    t_last       = now;
    if (ks_active() && gap > KS_MAX_PAUSE) {
        ks_stop(KS_R_USB);
        return;
    }
    if (ks.state == KS_COUNTDOWN) {
        if ((int32_t)(now - t_start) < 0) return;
        ks.state = KS_RUNNING;
    }
    if (ks.state != KS_RUNNING) return;
    ks.elapsed_ms = now - t_start;
    if (ks.elapsed_ms >= ks.limit_ms) {
        ks.elapsed_ms = ks.limit_ms;
        ks_stop(KS_R_LIMIT);
        return;
    }
    if (waiting) {
        if ((int32_t)(now - t_next) < 0) return;
        waiting = false;
        t_ref   = now;
    }
    // At most one key event per call, so the keyboard always stays responsive.
    for (uint8_t budget = 16; budget; budget--) {
        uint8_t op = buf[pc];
        switch (op) {
            case KS_DOWN:
            case KS_UP:
                if (now - t_key < KS_MIN_KEY_GAP) return;
                if (!set_key(buf[pc + 1], op == KS_DOWN)) {
                    ks_stop(KS_R_FAULT);
                    return;
                }
                t_key = t_ref = now;
                pc += 2;
                return;
            case KS_WAIT: {
                uint16_t t = 1 + (uint16_t)buf[pc + 1] * 5;
                t_next  = t_ref + pick(rd16(t), rd16(t + 2), buf[t + 4]);
                waiting = true;
                pc += 2;
                return;
            }
            case KS_LOOP: {
                uint16_t lo = rd16(pc + 1), hi = rd16(pc + 3);
                pc += 5;
                stack[depth].body   = pc;
                stack[depth++].left = lo ? pick(lo, hi, 0) : 0;
                break;
            }
            case KS_LOOP_END:
                if (stack[depth - 1].left == 0 || --stack[depth - 1].left) {
                    pc = stack[depth - 1].body;
                } else {
                    depth--;
                    pc++;
                }
                break;
            case KS_CHANCE:
                pc = (rnd() % 100 < buf[pc + 1]) ? pc + 4 : rd16(pc + 2);
                break;
            case KS_CHANCE_END:
                pc++;
                break;
            default:
                ks_stop(KS_R_FINISHED);
                return;
        }
    }
}
