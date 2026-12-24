# Twin Elements

A co-op game for two, with two ways to play:

- **Challenges**: the original 2D puzzle game, 32 temple levels. On a computer you share one keyboard. On phones, one player starts a game and sends the link, and the other opens it to join.
- **3D World**: a 3D co-op adventure in three levels (Enchanted Forest, Crystal Temple, Volcanic Sanctuary) with monsters, element reactions, puzzles, bosses, gems, coins and upgrades (gems last 24 hours, upgrades one level), plus Seven Shrines, a three minute match of one against one on an island. Play alone (one hero, the other follows and helps), on one keyboard, or on two devices joined by a link or a code.

Play: https://nexus-young.github.io/twin-elements/

## Pages

| File | What it is |
| --- | --- |
| `index.html`, `home/` | Homepage. Invite links (`#join-...`) go straight on to `phones.html`. |
| `desktop.html` | Challenges on one keyboard |
| `phones.html` | Challenges on two phones (this was `index.html` before the homepage) |
| `3d-world/` | 3D World, built from `3d-world-src/`. Don't edit by hand. |

The branch `backup/original-2d` holds the site as it was before 3D World.

Saves never mix: Challenges uses the browser storage key `twin-elements-v1`, 3D World uses `twin-elements-3d:save-v1`.

## Working on 3D World

Needs Node 22 or newer.

```
cd 3d-world-src
npm install
npm run dev      # play while editing
npm test         # rules, controls, movement, and test players that finish every level
npm run build    # type check, then write ../3d-world
npm run e2e      # plays the built site in Chrome; add a word to run one group, e.g. npm run e2e touch
npm run sculpt   # rebuild the heroes after changing tools/forms.ts
```

Where things live in `src/`:

- `core`: `sim.ts` is the whole game without a picture (the tests play it), `game.ts` and `levelScene.ts` draw it.
- `levels`: each level is one data file: clearings, paths, rivers, puzzle parts, encounters, gems and goals. Add a file and list it in `levels/index.ts`.
- `combat`: elements, attacks, dangers, and `reactions.ts` with the seven reactions. Their pairs and numbers are those of the 2D game, and `tests/reactions.test.ts` reads `desktop.html` and fails if they differ.
- `monsters/kinds.ts`: every monster and boss as data (health, patterns, phases, shields).
- `puzzles/parts.ts`: plates, crystals, torches, coils, doors, bridges, lifts and blocks.
- `adventure`: one visit to a level: its goals, the five shared hearts and Water Girl's healing. `shrineRun.ts` is the 1 v 1 pillar match on the island (one point for each pillar to the hero who woke it, no shared hearts, and `characters/rival.ts` plays the other side for a single player), and `upgrades.ts` has progress and the shop.
- `net`: two devices. Player 1's device runs the monsters and puzzles, and each device decides what hits its own hero.
- `characters`, `cameras`, `controls`, `gems`, `world`, `saves`, `audio`, `ui`.

`node e2e/pictures.mjs` takes the pictures on the level cards again after a level has changed its look. Build before and after.

## Usernames and saved progress

`home/account.js` runs on every page. Both games keep saving in the browser as before (`twin-elements-v1` and `twin-elements-3d:save-v1`), and this file copies those saves to a Firebase Realtime Database under the player's username, through its REST interface. Usernames are case sensitive and have no password. Nothing is sent until a player uses a username.

- The rules of the database are in `home/database-rules.json`: single usernames can be read and written, but nobody can list or delete them.
- Two devices that both made progress are merged: stars, levels, records and powers add up, and spendable things come from the device that changed them last. A restart counts for every device.
- `node e2e/run.mjs account:` checks it with a stand-in. `SAVES=http://127.0.0.1:9100 node e2e/run.mjs account:` uses the Firebase emulator, with the rules loaded for the namespace `t`.

## Licences

`peerjs.min.js` is [PeerJS](https://peerjs.com) (MIT, see `peerjs.LICENSE.txt`), which connects the two phones. The 3D game uses three.js (MIT) and Rapier (Apache 2.0). The typeface is Baloo 2 (SIL Open Font License, see `home/baloo-2.LICENSE.txt`).
