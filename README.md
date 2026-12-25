# Key Script

Make a keyboard press keys by itself, with natural random timing, repeats, a time limit and an emergency stop key.
The scripts live inside the keyboard. Plug it into any computer and press a start key: nothing else needs to be installed or open.

**[Start here: mahkookeh.github.io/key-script](https://mahkookeh.github.io/key-script/)** (Chrome or Edge on a computer)

You don't need to know anything about keyboards. The page has three parts:

1. **Set up:** find your keyboard and install Key Script on it. You do this once.
2. **Scripts:** make a script, try it on a pretend keyboard, choose its start key and click **Save to keyboard**.
3. **My keyboard:** see which scripts are on the keyboard and which key starts each one, and check what it really types.

## Will it work with my keyboard?

It works with keyboards that run [QMK](https://qmk.fm), a free keyboard program. About 3,500 models can be installed.

- Ordinary keyboards from Logitech, Razer, Corsair and similar brands don't run QMK, so it can't be installed on them.
- Some keyboards run a private version of QMK made by the manufacturer. Those may not be in the list, or may lose features
  such as wireless when you install this.
- About 220 of the 3,766 models in QMK's list can't be built, mostly because they don't have enough memory. The guide tells
  you before you download anything.

The files are built automatically and most haven't been tried on a real keyboard. Choose your exact model, and check that
the stop key works under **My keyboard** before any long run.

## Stopping

Any of these stops the script and lets go of every key:

- the stop key, which does nothing else (Pause if your keyboard has one, otherwise the key you choose)
- the STOP button on the page
- the time limit (4 hours at most)
- another script's start key, which then starts that one
- the computer sleeping, or the keyboard being unplugged

The keyboard refuses to start a script until it has a stop key.

## Going back to how your keyboard was

Installing replaces the program in the keyboard, and Key Script can't copy the old one. **Save it before you install:**

- **Never changed it:** download the maker's original firmware file for your exact model.
- **Changed with VIA or Vial:** save your layout to a file in that app, and get the maker's original file.
- **Your own QMK build:** keep that file, or your keymap from QMK Configurator.

To go back, install the saved file the same way, then load your layout. Without a saved file,
[QMK Configurator](https://config.qmk.fm) can make a standard one, but custom programs you have no copy of can't be recovered.

## Several scripts on one keyboard

Each script has its own start key, and one stop key stops them all. Only one script runs at a time: pressing another start key
changes over to that one. Two scripts can't share a start key, and the page shows which keys are taken.

Scripts stay on the keyboard when it's unplugged, and never start by themselves. How many fit depends on the keyboard's memory:
115 bytes on a Promise 87 (a key press takes 2 bytes, each different time range 5), about 500 on larger chips, up to 8 scripts.
A few keyboards have no room to keep scripts while unplugged, and the page says so.

Your own list of scripts is kept in your browser. Use **Export** for a backup and **Import** to load one. `examples/` has two.

## How random times are picked

Normally it averages three random picks, so times bunch around the middle of your range. **Tune** on a step leans a
range longer or shorter by making several picks and keeping the longest or shortest. Times never go outside your range.

## For developers

| Folder | What's in it |
|---|---|
| `app/src/` | The page. `node app/build.js` turns it into `index.html`. |
| `firmware/module/keyscript/` | The add-on, a QMK community module. `engine.c` has no QMK dependency. |
| `examples/` | Ready-made scripts, also offered on the page under New. |
| `keyboards/` | The keyboard list and drawings, made by `tools/catalog.py`. |
| `tools/build.py` | Builds firmware for one keyboard or all of them. |
| `test/` | `node test/test.js` (needs gcc) and `node test/ui.js` (needs Playwright). |

To add Key Script to your own keymap, copy `firmware/module/keyscript` into QMK's `modules` folder and add
`{"modules": ["keyscript"]}` to `keymap.json` in your keymap.

GitHub builds every keyboard when the add-on changes and puts the files on the `firmware` branch. `firmware/QMK_COMMIT` sets
the QMK version. The firmware is GPL-2.0-or-later, like QMK.
