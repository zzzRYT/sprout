<div align="center">

<img src="mac/Sources/SproutMac/JournalArt/house.svg" alt="" width="64">

# Sprout

**A little pixel town that grows on your desktop while you work.**

**English** · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

[Website](https://sprout.jinjinstar.com) · [Privacy](https://sprout.jinjinstar.com/privacy)

</div>

![A month-old Sprout town as a desktop wallpaper: timber houses, a lake, a clock tower and a striped big top around the square](docs/readme/wallpaper.png)

Sprout is a live wallpaper for the Mac. Type, click, scroll, copy, take a break: an ordinary day at the computer puts up houses, markets and lakes, one after another. There is nothing to fill in, no goal to reach, no streak to keep and no notification. Leave it for a week and the town waits just as it was.

## How it works

![An empty square turns into a busy town, house by house](docs/readme/growing.gif)

<sub>From an empty square to about three weeks of ordinary days. Drawn by the same engine as the app.</sub>

1. **Use your computer as usual.** Sprout looks at nine everyday things, such as typing, scrolling, copying and resting.
2. **Three buildings go up at a time.** Everything you do adds to them, and a mixed day builds faster than doing one thing over and over.
3. **What you do most decides what comes next.** A lot of typing brings workshops, a lot of scrolling brings bookshops. One of the three is always a house with a chimney.
4. **The town makes room.** When the land is full it grows outward, and the buildings already there stay where they are.

| What you do | How it is counted | What it brings |
| --- | --- | --- |
| Time at the computer | Time with the keyboard or mouse used in the last 5 minutes | Landmarks, chimney houses |
| Typing | Time spent, not the number of keys | Factories, workshops |
| Clicking | Time spent | Shopping arcades, photo studios |
| Scrolling | Time spent | Lakes, bookshops |
| Switching apps | Number of times | Shopping arcades, design offices |
| Copying | Number of times | Markets, storehouses |
| Pasting | Number of times (a guess: the first key after a copy) | Grand markets, storehouses |
| Taking a capture | Number of times, with the built-in tool | Landmarks, photo studios |
| Taking a break | A rest of 5 minutes or more after 25 minutes of work | Great trees, chimney houses |

## A look inside

### Every building has a reason

A gauge above each site says what is still needed, like "24 more minutes at the computer". The journal keeps count of the day, and every finished building remembers what it was built from.

<p>
<img src="docs/readme/gauges.png" alt="Three buildings going up, each with a gauge and the amount left above it" width="61%">
<img src="docs/readme/journal.png" alt="The parchment journal listing nine habits, how much is done, how much is needed and what each one builds" width="33%">
</p>

### Seasons, weather and nightfall

Spring blossoms, summer rain with umbrellas, autumn leaves, snow on the roofs. At dusk the windows light up. When you step away people go home and the lights go out, and when you come back they return.

![The same town in spring, in summer rain, in autumn and in the snow](mac/docs/screenshots/seasons.png)

### Coins, and 59 places to collect

Finished buildings leave coins. Spend them on fifty World Heritage sites and nine special places, most of them from medieval tales, then set each one down wherever you like, even on top of a house.

<p>
<img src="docs/readme/shop.png" alt="The shop with the Leaning Tower of Pisa, Stonehenge, the Parthenon and other sites" width="44%">
<img src="docs/readme/bought.png" alt="A gingerbread house, a walled unicorn garden and a tree that grows lambs standing in the town" width="53%">
</p>

### A capture becomes a house

Sprout has its own capture tool: area, window, full screen, text recognition, arrows and mosaics. The colors of what you capture go into the walls and roof of a house. The picture itself is looked at on your Mac and is not kept in the town.

<p>
<img src="mac/docs/screenshots/capture-suck.png" alt="A captured window shrinking into a house under construction" width="49%">
<img src="mac/docs/screenshots/capture-editor.png" alt="The capture editor with an arrow, a box and a highlighted line" width="46%">
</p>

## What it counts, and what it never reads

- Counting is **off until you turn it on**, after showing you exactly what is counted.
- Counting means **how long and how many times**, never which keys you press, what you copy, or which apps and files you use.
- Your town and your captures are stored **on your own computer**. There is no account.

The full text is in the [privacy policy](https://sprout.jinjinstar.com/privacy) (in Korean).

## Try it

The first public release is on its way, and the download will open on [sprout.jinjinstar.com](https://sprout.jinjinstar.com). Until then you can build it yourself. The app speaks English, Korean, Japanese and Simplified Chinese. It follows your system, and you can pick another language in the settings.

|  | How it looks | What makes it grow |
| --- | --- | --- |
| **macOS 13 or later** (Apple silicon, Intel) | Live wallpaper, town window, capture tool | All nine |
| **Windows, Linux** | One HTML file that opens in the browser | Time spent together, and breaks |

```sh
git clone https://github.com/zzzRYT/sprout.git
cd sprout

# Mac (needs Xcode)
mac/scripts/bundle.sh
open mac/.build/Sprout.app

# Windows, Linux (needs Node.js 22): open web/dist/sprout.html
node web/build.mjs
```

## In this repository

The rules and the picture engine are one set of JavaScript shared by the Mac app, the browser version and the website. The documents below are in Korean.

|  |  |
| --- | --- |
| [mac/](mac/README.md) | The Mac app (Swift) and the shared engine |
| [web/](web/README.md) | The one-file version for the browser |
| [site/](site/README.md) | The website |
| [docs/game.md](docs/game.md) | How the town grows, with every number |
| [docs/decisions/](docs/decisions/README.md) | What was decided and why |
| [docs/mobile.md](docs/mobile.md) | The iOS app, on hold |

Questions and ideas are welcome in [Issues](https://github.com/zzzRYT/sprout/issues).
