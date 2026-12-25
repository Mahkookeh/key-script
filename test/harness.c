// Runs the real firmware engine on a PC. stdin: limit_s seed stop_at hexbytes. Prints key events.
#include <stdio.h>
#include <stdlib.h>
#include "engine.h"
static uint32_t now;
void ks_key(uint8_t k, bool d) { printf("%u %u %d\n", now, k, d); }
void ks_all_released(uint8_t r) { (void)r; }
static uint16_t crc(const uint8_t *p, int n) { uint16_t c = 0xFFFF; while (n--) { c ^= *p++ << 8; for (int i = 0; i < 8; i++) c = c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1; } return c; }
int main(void) {
    unsigned lim, seed, stop, x, n = 0; static uint8_t b[4096] = {1, 0xFF, 0xFF};
    if (scanf("%u %u %u", &lim, &seed, &stop) != 3) return 9;
    n = 7; // a library with one script
    while (n < 4096 && scanf("%2x", &x) == 1) b[n++] = x;
    b[3] = lim >> 8, b[4] = lim, b[5] = (n - 7) >> 8, b[6] = n - 7;
    for (unsigned i = 0; i < n; i += 26) { uint8_t e = ks_write(i, b + i, n - i < 26 ? n - i : 26); if (e) { printf("ERR %d\n", e); return 0; } }
    uint8_t e = ks_commit(n, crc(b, n)); if (e) { printf("ERR %d\n", e); return 0; }
    ks_start(0, 0, 0, seed);
    for (now = 0; ks_active(); now++) { if (stop && now == stop) ks_stop(KS_R_STOP_KEY); ks_tick(now); }
    printf("END %u %u %u\n", ks.reason, (unsigned)ks.elapsed_ms, (unsigned)ks.presses);
}
