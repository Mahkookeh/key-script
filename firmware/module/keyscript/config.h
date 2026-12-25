#pragma once
// Bytes of permanent memory: 4 for the stop and start keys, 6 + up to the rest for the script.
// tools/build.py picks the most that fits each keyboard. 4 = the script is forgotten when unplugged.
#ifndef KS_SAVE
#    define KS_SAVE 48
#endif
#define EECONFIG_MODULE_KEYSCRIPT_DATA_SIZE KS_SAVE
