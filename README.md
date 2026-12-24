# Twin Elements

A co-op game for two, with two ways to play:

- **Challenges**: the original 2D puzzle game, 20 temple levels. On a computer you share one keyboard. On phones, one player starts a game and sends the link, and the other opens it to join.
- **Battle Royale**: a 3D island to explore together. This is an early version: movement, cameras, elements, bursts and one island. Play alone (one hero, the other follows), on one keyboard, or on two devices joined by a link or a code. Monsters, bosses and quests are not in it yet.

Play: https://nexus-young.github.io/twin-elements/

## Pages

| File | What it is |
| --- | --- |
| `index.html`, `home/` | Homepage. Invite links (`#join-...`) go straight on to `phones.html`. |
| `desktop.html` | Challenges on one keyboard |
| `phones.html` | Challenges on two phones (this was `index.html` before the homepage) |
| `battle-royale/` | Battle Royale, built from `battle-royale-src/`. Don't edit by hand. |

The branch `backup/original-2d` holds the site as it was before Battle Royale.

Saves never mix: Challenges uses the browser storage key `twin-elements-v1`, Battle Royale uses `twin-elements-3d:save-v1`.

## Working on Battle Royale

Needs Node 22 or newer.

```
cd battle-royale-src
npm install
npm run dev      # play while editing
npm test         # rules, controls, movement
npm run build    # type check, then write ../battle-royale
npm run e2e      # plays the built site in Chrome; add a word to run one group, e.g. npm run e2e touch
npm run sculpt   # rebuild the heroes after changing tools/forms.ts
```

Where things live in `src/`: `controls`, `cameras`, `characters`, `combat` (elements and bursts), `monsters`, `gems`, `world` (terrain, scenery, shrines), `saves`, `audio`, `ui`. A new island is a new data file beside `world/islands/sevenShrines.ts`. `monsters` and `gems` are tested groundwork that the first island does not use yet.

## Licences

`peerjs.min.js` is [PeerJS](https://peerjs.com) (MIT, see `peerjs.LICENSE.txt`), which connects the two phones. The 3D game uses three.js (MIT) and Rapier (Apache 2.0). The typeface is Baloo 2 (SIL Open Font License, see `home/baloo-2.LICENSE.txt`).
