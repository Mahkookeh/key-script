// Just enough of QMK to run keyscript.c on a PC, as a pretend 6x17 keyboard.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <string.h>
typedef struct { uint8_t col, row; } keypos_t;
typedef struct { struct { keypos_t key; bool pressed; } event; } keyrecord_t;
#define IS_KEYEVENT(e) true
#define MATRIX_ROWS 6
#define MATRIX_COLS 17
#define KC_PAUSE 0x48
#define KC_SCROLL_LOCK 0x47
#define QK_MACRO 0x7700
#define QK_MACRO_MAX 0x777F
#define KS_TARGET "test/board"
#define VIA_ENABLE
#define ASSERT_COMMUNITY_MODULES_MIN_API_VERSION(a, b, c) _Static_assert(1, "")
#define EECONFIG_MODULE_KEYSCRIPT_DATA_SIZE EE_SIZE
#define EE_SIZE 90
extern uint8_t EEP[EE_SIZE];
extern uint32_t T; extern int USB, HAS_PAUSE;
static inline uint32_t timer_read32(void) { return T; }
static inline uint16_t timer_read(void) { return T; }
static inline uint16_t timer_elapsed(uint16_t t) { return (uint16_t)T - t; }
static inline void eeconfig_read_keyscript_datablock(void *p, uint32_t o, uint32_t n) { if (o + n > EE_SIZE) __builtin_trap(); memcpy(p, EEP + o, n); }
static inline void eeconfig_update_keyscript_datablock(const void *p, uint32_t o, uint32_t n) { if (o + n > EE_SIZE) __builtin_trap(); memcpy(EEP + o, p, n); }
static inline uint16_t keymap_key_to_keycode(uint8_t l, keypos_t k) { (void)l; return HAS_PAUSE && k.row == 0 ? (k.col == 16 ? KC_PAUSE : k.col == 15 ? KC_SCROLL_LOCK : 4) : 4; }
void register_code(uint8_t), unregister_code(uint8_t), clear_keyboard(void);
static inline void keyboard_post_init_keyscript_kb(void) {}
static inline void housekeeping_task_keyscript_kb(void) {}
static inline void suspend_power_down_keyscript_kb(void) {}
static inline bool pre_process_record_keyscript_kb(uint16_t k, keyrecord_t *r) { (void)k; (void)r; return true; }
enum { USB_DEVICE_STATE_INIT = 1, USB_DEVICE_STATE_CONFIGURED = 2 };
static inline int usb_device_state_get_configure_state(void) { return USB; }
void raw_hid_send(uint8_t *, uint8_t);
