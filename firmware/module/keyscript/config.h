#pragma once
// Where scripts are kept while the keyboard is unplugged. tools/build.py picks the most that fits each keyboard.
// KS_SAVE = bytes of QMK's own storage: 4 for the stop key, the rest for scripts. 4 = scripts are forgotten when unplugged.
// KS_TAIL = instead, keep the scripts at the end of the space VIA sets aside for its macros (chips with little memory).
#ifndef KS_SAVE
#    define KS_SAVE 48
#endif
#define EECONFIG_MODULE_KEYSCRIPT_DATA_SIZE KS_SAVE
#if defined(KS_TAIL) && !defined(DYNAMIC_KEYMAP_MACRO_EEPROM_SIZE) && !defined(__ASSEMBLER__)
#    define KS_MACROS_LEFT (DYNAMIC_KEYMAP_EEPROM_MAX_ADDR - DYNAMIC_KEYMAP_MACRO_EEPROM_ADDR + 1 - (KS_TAIL))
// The second half stops the build if VIA would be left with too little (it needs a byte for each of its 16 macros).
#    define DYNAMIC_KEYMAP_MACRO_EEPROM_SIZE (KS_MACROS_LEFT + 0 * (int)sizeof(char[KS_MACROS_LEFT >= 16 ? 1 : -1]))
#endif
