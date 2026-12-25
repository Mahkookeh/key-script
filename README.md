# Key Script

Make a keyboard press keys by itself, with natural random timing, loops, a time limit and an emergency stop key.
The script runs inside the keyboard, so nothing needs to stay open on your computer.

**[Start here: mahkookeh.github.io/key-script](https://mahkookeh.github.io/key-script/)** (Chrome or Edge on a computer)

The guide on that page takes you through everything. You don't need to know anything about keyboards:

1. **Your keyboard:** it checks what's plugged in, or you search for yours. Any size works, from number pads to full size.
2. **Your script:** answer a few questions, or type the keys once and let it copy you.
3. **Test it:** watch a whole session on a pretend keyboard, up to 300 times faster.
4. **Install it:** download the file made for your keyboard and follow the steps for it.
5. **Save it:** save the script on the keyboard, then use its start and stop keys. From then on it works on any computer, without
   the page. **Test keyboard** reads the script back from the keyboard and checks what it really types.

## Will it work with my keyboard?

It works with keyboards that run [QMK](https://qmk.fm), a free keyboard program. About 3,500 models can be installed.

- Ordinary keyboards from Logitech, Razer, Corsair and similar brands don't run QMK, so it can't be installed on them.
- Some keyboards run a private version of QMK made by the manufacturer. Those may not be in the list, or may lose features
  such as wireless when you install this.
- About 220 of the 3,766 models in QMK's list can't be built, mostly because they don't have enough memory. The guide tells
  you before you download anything.

The files are built automatically and most haven't been tried on a real keyboard. Choose your exact model, and do the
stop test in step 5 before any long run.

## Stopping

Any of these stops the script and lets go of every key:

- the stop key, which does nothing else (Pause if your keyboard has one, otherwise the key you choose)
- the STOP button on the page
- the time limit (4 hours at most)
- the computer sleeping, or the keyboard being unplugged

The keyboard refuses to start a script until it has a stop key.

## Going back to how your keyboard was

Installing replaces the program in the keyboard, and Key Script can't copy the old one. **Save it before you install:**

- **Never changed it:** download the maker's original firmware file for your exact model.
- **Changed with VIA or Vial:** save your layout to a file in that app, and get the maker's original file.
- **Your own QMK build:** keep that file, or your keymap from QMK Configurator.

To go back, install the saved file the same way, then load your layout. Without a saved file,
[QMK Configurator](https://config.qmk.fm) can make a standard one, but custom programs you have no copy of can't be recovered.

## Saving

Scripts save by themselves in your browser. Use **Export** on the Edit page for a backup, and **Import** to load one.
`altgr-hold.json` is an example. The keyboard keeps the last script you sent, even unplugged and on other computers, if it fits in permanent memory (52 bytes on a Promise 87, two to four different key presses; up to 498 on larger chips). A longer one lasts until the keyboard loses power. It never starts by itself: only the start key runs it.

## How random times are picked

Normally it averages three random picks, so times bunch around the middle of your range. **Tune** on the Edit page leans a
range longer or shorter by making several picks and keeping the longest or shortest. Times never go outside your range.

## For developers

| Folder | What's in it |
|---|---|
| `app/src/` | The page. `node app/build.js` turns it into `index.html` and `playground.html`. |
| `firmware/module/keyscript/` | The add-on, a QMK community module. `engine.c` has no QMK dependency. |
| `keyboards/` | The keyboard list and drawings, made by `tools/catalog.py`. |
| `tools/build.py` | Builds firmware for one keyboard or all of them. |
| `test/` | `node test/test.js` (needs gcc) and `node test/ui.js` (needs Playwright). |

To add Key Script to your own keymap, copy `firmware/module/keyscript` into QMK's `modules` folder and add
`{"modules": ["keyscript"]}` to `keymap.json` in your keymap.

GitHub builds every keyboard when the add-on changes and puts the files on the `firmware` branch. `firmware/QMK_COMMIT` sets
the QMK version. The firmware is GPL-2.0-or-later, like QMK.
