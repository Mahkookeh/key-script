// Just enough of QMK to run keyscript.c on a PC.
#pragma once
#include <stdbool.h>
#include <stdint.h>
typedef struct { struct { struct { uint8_t row, col; } key; bool pressed; } event; } keyrecord_t;
#define MATRIX_ROWS 6
#define MATRIX_COLS 17
#define IS_KEYEVENT(e) true
#define QK_MACRO 0x7700
#define QK_MACRO_MAX 0x777F
extern uint32_t T, EE; extern uint8_t TCNT0;
static inline uint32_t timer_read32(void) { return T; }
static inline uint16_t timer_read(void) { return T; }
static inline uint16_t timer_elapsed(uint16_t t) { return (uint16_t)T - t; }
static inline uint32_t eeconfig_read_user(void) { return EE; }
static inline void eeconfig_update_user(uint32_t v) { EE = v; }
void register_code(uint8_t), unregister_code(uint8_t), clear_keyboard(void);
enum { id_custom_set_value = 7, id_custom_get_value = 8, id_unhandled = 0xFF };
enum { USB_DEVICE_STATE_INIT = 1, USB_DEVICE_STATE_CONFIGURED = 2 };
struct usb_device_state { int configure_state; };
