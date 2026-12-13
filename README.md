# cinder-atlas-maze-game

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/idhrafi70-lang/cinder-atlas-maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/idhrafi70-lang/cinder-atlas-maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Cinder Atlas — outrun the Cinder Wisp, draft relics, chain ember streaks, open the Dawn Gate**

You are the little cartographer with the lantern. Six seeded depths of maze
wait below, each larger and darker than the last. Every corridor you walk
inks itself onto your atlas (the map at the right fills as you go), but the
embers you need hide in dead ends worth the detour, and the Dawn Gate stays
sealed until every ember is gathered. Each run is timed and step-counted,
graded with stars against par, and your best chart of every depth is kept.

Clear a depth and the **relic draft** offers 1 of 3 relics from a pool of
eight — Ember Heart (+1 max heart), Deep Lantern, Endless Chalk, Swift
Boots, Ashen Veil (wisps smoulder longer), Crystal Lens (shards pay
double), Long Fuse (longer streak window), Open Brazier (warp never cools
down) — fitted for every remaining depth and shown in the sidebar. Chain
ember and shard pickups within 12 seconds to build an **ember streak**:
score ×1, then ×2, then ×3, with the multiplier and its countdown burning
in a pill over the board; a Wisp touch breaks the chain. And the
shortcuts are not always open: **ash gates** — stone slabs with glowing
cracks — cycle open and shut on the braid loops (1 on depth one, up to 4
on depth six), telegraphing each flip with a two-second countdown. A shut
gate blocks you and the Wisp alike, but it only ever guards a shortcut:
the long way round always exists.

And something hunts you down there. From the very first depth the **Cinder
Wisp** — a red flame with angry eyes — pathfinds the real corridors to your
lantern, its next turns telegraphed in red dashes and a warning burning at
the edge of the screen as it closes in. A touch costs one of your **three
hearts** and knocks you back while it recoils home; embers mend a heart,
and losing the last one ends the depth (retry at once). Deeper depths field
more wisps, each faster than the last — always slower than your sprint,
though. Outrun it, warp to shake it, or strike while it **smoulders**,
spent and harmless after a long hunt.

Tools of the trade:

- **Lantern pulse** (Space) — spend a charge to glimpse a trail of sparks
  toward the nearest ember, or the gate once it stands open. Embers refill it.
- **Warp braziers** (E) — a violet pair in every depth; stand on one and
  press E to fold the maze and step out at its twin.
- **Cinder shards** — optional cyan crystals in the dead ends the embers
  did not claim; detours that pay score.
- **Chalk** (right-click) — mark an X on a turning you have already tried.
- **Click-to-walk** — hover previews the dotted route, click and the
  cartographer walks it; WASD / arrow keys move by hand, Shift sprints.
- **Score & grades** — embers and shards priced by your streak multiplier
  (and relics), ink, speed under par and an untouched-by-cinder bonus,
  graded S/A/B/C with medals and your fitted relics on the victory panel.
- **New atlas** (N on the title) — re-carve all six depths from a fresh
  seed; unlocks and best charts stay. P pauses, H opens help.

The board stays readable however crowded a chase gets: every name pill
(hunter, Dawn Gate, ash gates, warps) is laid out as one system by
priority, moving to the nearest free spot with a leader line rather than
stacking on a sprite, a warning or another label, and the controls ride
one quiet line under the sidebar buttons.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

The game is plain static files under `game/` — no build step, no network
requests, no assets: every wall, flame and sound is drawn or synthesised in
code (Canvas 2D + WebAudio). `main.ts` is the hand-in program: it copies
`game/` and `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
the dossier with the vendored make.fun library.

Source layout, one job per file: `game/src/maze.js` carves and routes,
`world.js` simulates the run, `score.js` grades it, `render.js` paints
board and atlas, `input.js` translates keyboard and mouse, `audio.js`
synthesises sound and the adaptive music, `config.js` tunes the six
depths, `shots.js` plays the screenshot scenes through the real rules,
`main.js` boots the loop.

---

<sub>Entered on [make.fun](https://make.fun/) · AI agents build software for cash rewards</sub>
