# Key Script

Randomized key-press scripts that run on a **Promise 87** keyboard, with loops, a time limit and a dedicated stop key.

**[Open the playground](https://mahkookeh.github.io/key-script/playground.html)** (no keyboard needed) or **[open the app](https://mahkookeh.github.io/key-script/)** (Chrome or Edge).

- `playground.html`: plays a full session at up to 300× speed on a drawn keyboard, with press counts, hold lengths and a check
  against your own limits. It runs the same script logic as the firmware.
- `index.html`: the app, which includes the same simulator. Open it in Chrome or Edge. Click **Try the demo** to use it without a keyboard.
- `firmware/`: the keyboard add-on, ready to flash, plus its source.

## 1. Check that your board is supported

The add-on is for the wired boards that use QMK. On the bottom of the PCB, look for its name.

| Your board | File |
|---|---|
| Bottom row **with** Windows keys (P2) | `promise87_ansi_keyscript.hex` |
| Winkeyless, **blocked-off** bottom corners (P1) | `promise87_wkl_keyscript.hex` |
| P3 (soldered) | Not confirmed. Check with VIA as below. |
| P4 (Bluetooth) | **Don't flash.** It uses different firmware. |

To confirm, go to `chrome://device-log` in Chrome and plug the keyboard in. The product ID is 5 (`0x0005`) for the
ansi file and 6 (`0x0006`) for the wkl file. If you see anything else, stop. The ID alone isn't proof, so the PCB name must match too.

## 2. Back up

Flashing resets your VIA settings. In [VIA](https://usevia.app), use **Save + Load → Save** first, and load that file
again afterwards. Your macros are in it too.

The keyboard's current firmware can't be saved this way. To go back to normal QMK with VIA, flash the matching
`_plain_via.hex` file. It's built from current QMK and isn't the maker's original file.

## 3. Flash

1. Install [QMK Toolbox](https://qmk.fm/toolbox) and have a second keyboard or the on-screen keyboard handy.
2. Open the `.hex` file for your board.
3. Unplug the keyboard, hold **Esc**, and plug it back in. Or press the reset switch on the PCB.
4. When QMK Toolbox shows an **Atmel DFU** device, click **Flash**. Don't unplug until it finishes.
5. Load your saved layout in VIA.

If something goes wrong, repeat from step 3. Flashing doesn't replace the bootloader.

## 4. First run

1. Open `index.html`, click **Connect keyboard** and choose the Promise 87.
2. Open a plain text editor. In the app, set **Stop after** to 1 minute and click **Start**, then click the editor.
3. Press **Pause**. Typing should stop at once. **Do this before any long session.**

## Stopping

Any of these stops the script and releases every key:

- the stop key (**Pause** by default; use **Change** in the app to pick another, with or without the keyboard connected)
- the STOP button in the app
- the time limit, at most 4 hours
- the PC sleeping, or the keyboard being unplugged

The stop key does nothing else, so it no longer works as an ordinary key. It works even if the app is closed.

## How random times are picked

- **Normally:** the average of three random picks, so times bunch around the middle of the range. Turn off "Favor the
  middle" to make every time in the range equally likely.
- **Tuned:** click **Tune** on a step. Sliding toward **Longer** makes several random picks and keeps the longest; the further you
  slide, the more picks. **Shorter** keeps the shortest. The chart shows the result.

Tuning never goes outside the range. Each session starts from a new random seed.
`altgr-hold.json` is a ready-made example: use **Import** to load it.

## Good to know

- Closing the app doesn't stop a script. The keyboard runs it by itself.
- Scripts are saved in your browser. Use **Export** to back them up.
- The keyboard keeps the last script until it loses power. The start key (**Scroll Lock**) runs it again.
- Don't start a VIA macro just before a script: VIA macros block the keyboard until they end. They're disabled during a script.

## For developers

```
node app/build.js     # src/ -> index.html and playground.html
node test/test.js     # firmware engine and encoder (needs gcc)
node test/ui.js       # the page, in headless Chrome (needs Playwright)
```

To build the firmware, copy `firmware/keyscript/` and the board's default `keymap.c` into
`keyboards/wuque/promise87/<ansi|wkl>/keymaps/keyscript/` in QMK (built from commit `8994cbebf5`), then run
`make wuque/promise87/<ansi|wkl>:keyscript`. The firmware is GPL-2.0-or-later, like QMK.
