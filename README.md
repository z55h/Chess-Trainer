# One Blunder

**https://oneblunder.github.io**

A chess trainer that works on one mistake at a time. Enter your Chess.com or Lichess username and it analyses your games with Stockfish, shows the mistake that costs you the most, trains you on positions from your own games until it happens less in your real games, then moves to the next one.

- **Private:** each player's results are shown only to them. There is no ranking and no public page.
- **Deep analysis:** open any of your games, or paste a PGN or a FEN. full-size Stockfish 19 keeps going deeper for as long as you stay on a position, on several cores. It is one 94 MB download per device, in 12 parts that are each kept as they arrive, and is used everywhere on the site. Nothing waits for it: a light build works from the first second, and the full one takes over when it is there. Devices that cannot run it keep the light one. Common positions also show the much deeper analysis Lichess shares.
- **Why a move is wrong:** every mistake is explained from the position itself, both in training and in analysis.
- **Openings:** learn one by playing it through on the board. 14 popular openings are explained move by move, with both sides' plans and the usual traps, and each goes on into its middlegame: the ideas on the board, then a plan to play. Every named line on Lichess can be played too. First each move is shown, then you play it from memory, and lines come back for another try. No username needed. With one, you also see your results and early mistakes in each opening you play.
- **Endgames:** 15 endgames in the order to learn them. Pick one and play it through against the site, which tells you when a move gives away the win or the draw. Your own games show which ones you already handle, and the next one on the list is ready for you. With too few endgames in your games, it says so.
- **You and your opponents:** the same mistakes are counted for the people you played, so you can see what sets you apart at your own level.
- **Every time control:** all types together by default, or only bullet, blitz, rapid, classical or daily. Switch in Account.
- **As many games as you like:** the first screen and the main page let you analyse the last 50, 100, any number, or every game in the account. It is a one-time choice that changes no setting, and each result is kept under "Saved results".
- **Languages:** English by default, Arabic as an option in Account. All text is in `text.js`.
- **Accounts without a password:** a passkey (face, fingerprint or device PIN) opens your account, and your results follow you to every device. You can also use the site without an account. Then your games and results stay on that device.
- **Locked before it is saved:** results are encrypted on your device (AES-256-GCM). The key comes with your passkey, and a recovery code is the spare. The server keeps boxes it cannot open.
- **Update every 12 hours** (01:00 and 13:00 UTC, which is 4:00 and 16:00 in Riyadh): on for accounts, and you can turn it off. "Update now" in Account starts one right away. GitHub analyses your new games and seals the result for you (ECDH P-256, then AES-256-GCM). For this the server does know your chess username.
- **Failures are counted:** when a site with accounts fails at something, or takes long, it tells the server what and how long, as a plain count. No name, game or result is part of it, and your internet address is only used, scrambled, to limit how often a device may report. Counts are kept for 90 days. The 12-hour update shows them for the last 7 days on its page under Actions, and turns red when it fails itself.
- **How mistakes are sorted:** all the rules are in `core.js`, and the same file runs on the server and on devices. A name rests on what is sure within two moves of the mistake, not on the end of the engine's line, so a phone and the deep update nearly always give the same one.

## Run your own copy

1. Fork this repository. In `config.js`, set `SERVER` to `''` and `REPO` to `<your-name>/<repository>`. The site then works without accounts, with everything kept on each device.
2. In Settings, open Pages and set the source to GitHub Actions.
3. In the Actions tab, enable workflows and run "Publish the site" once. Your site opens at `https://<your-name>.github.io/<repository>/`.

### Accounts

Accounts need a small server, and the free plan of Cloudflare Workers is enough.

1. In `server/wrangler.jsonc`, remove `database_id`, and set `ORIGIN` to your site's address without a path, `RPID` to the same without `https://`, and `REPO` to `<your-name>/<repository>`.
2. In the `server` folder, run `npx wrangler deploy`. It creates the database, and the tables are made on first use.
3. In `config.js`, put the address it prints in `SERVER` and your site's address in `HOME`. Both sides must name the same address: passkeys and the 12-hour update depend on it. Remove `OLD_ORIGIN` from `server/wrangler.jsonc`, which is only for this site's own move.
4. For updates on time and the "Update now" button, the server needs a key that lets it start the workflow. On GitHub, make a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for this repository only, with the permission "Actions: Read and write". Then run `npx wrangler secret put GITHUB_TOKEN` in the `server` folder and paste it. Without it, GitHub's own timer runs the update, often hours late.

Give a site with accounts an address of its own. Every GitHub Pages site under one name, such as `you.github.io/a` and `you.github.io/b`, shares one browser storage, so a page on one can read the account key of the other.

### How this site is published

After the tests pass, `site.yml` puts the built site into [oneblunder/oneblunder.github.io](https://github.com/oneblunder/oneblunder.github.io) with `scripts/publish.sh`, and waits until it is there. It signs in as a GitHub App that can write files in that one repository and nothing else, with a key that only runs on `main` can use. **No other site may ever be published from the `oneblunder` organization**, and the workflow stops if it finds one.

The address before, `z55h.github.io/Chess-Trainer`, shows people the way for 90 days (`moved.js`).

Some names keep the site's first name, One Mistake, for good: the salt in `crypto.js`, the passkey text in `account.js`, the Worker and the database. Accounts could not be opened without them.

### Tests

`node --test tests/*.test.mjs` checks the rules, the accounts server and the update. `npm install --no-save playwright-core && node tests/site.mjs` opens the site in Chrome and uses it. Both run on every pull request, and a change that fails them is not published.

There is no build step and nothing to install. To try it on your computer, run `python3 -m http.server` in the folder and open `localhost:8000`.

## Where things are

| File | What it does |
| --- | --- |
| `core.js` | Gets games, finds mistakes, names them, picks which one to work on, and explains wrong moves |
| `app.js`, `index.html` | The pages and the training |
| `study.js`, `live.js` | The analysis page and the engine that keeps going deeper |
| `play.js` | Plays someone through a pattern on the board, move by move |
| `openings.js`, `data/guides.json`, `data/middles.json` | What there is to learn about openings. After changing the guides, check them with `scripts/guides.mjs` |
| `endings.js`, `endgame.js` | The endgames, how they are recognised and judged, and playing them through |
| `text.js` | Every word on the site, in English and Arabic |
| `store.js`, `account.js`, `crypto.js` | What is kept on the device and in the account, passkeys, and encryption |
| `config.js` | The site's address, its source and its accounts server |
| `moved.js` | What the old address shows |
| `health.js` | Counts failures and how long things take |
| `server/worker.js` | The accounts server |
| `scripts/update.mjs` | The 12-hour update that runs on GitHub, much deeper than a phone |
| `scripts/publish.sh` | Puts the built site where it is served from |
| `scripts/names.mjs` | Measures how reliable the names of mistakes are: the same games twice, then much deeper. Run it before and after changing the rules |
| `scripts/openings.mjs` | Builds `data/openings.json` and `data/lines.json` |
| `scripts/endgames.mjs` | Builds `data/endgames.json`, and checks the basic endgames with the Lichess tablebase |

## Licence

The code is free software under the [GNU GPL v3 or later](LICENSE). You may use it, change it and share it. If you share a changed version, share its source under the same licence.

It includes work by others, each under its own licence:

| Part | By | Licence |
| --- | --- | --- |
| `engine/` | [Stockfish.js](https://github.com/nmrugg/stockfish.js), based on [Stockfish](https://github.com/official-stockfish/Stockfish) | GPL v3 |
| `vendor/chess.js` | [chess.js](https://github.com/jhlywa/chess.js) | BSD 2-Clause |
| `vendor/pieces.js` | Piece drawings by Colin M.L. Burnett | GPL v2+ |
| `data/puzzles.json`, `data/endgames.json` | The [Lichess puzzle database](https://database.lichess.org/) | CC0 |
| `data/openings.json`, `data/lines.json` | [Opening names and lines](https://github.com/lichess-org/chess-openings) collected by Lichess | CC0 |
| `fonts/` | Alexandria and IBM Plex Sans Arabic | SIL OFL 1.1 |

This project is not affiliated with Chess.com or Lichess.
