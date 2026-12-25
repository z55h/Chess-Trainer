# One Mistake

A chess trainer that works on one mistake at a time. Enter your Chess.com or Lichess username and it analyses your games with Stockfish, shows the mistake that costs you the most, trains you on positions from your own games until it happens less in your real games, then moves to the next one.

- **Private:** each player's results are shown only to them. There is no ranking and no public page.
- **Deep analysis:** open any of your games, or paste a PGN or a FEN. Stockfish 19 keeps going deeper for as long as you stay on a position, on several cores where the browser allows it. The light engine is built in, the full-size one is an optional 94 MB download, and common positions also show the much deeper analysis Lichess shares.
- **Why a move is wrong:** every mistake is explained from the position itself, both in training and in analysis.
- **Openings:** your results and early mistakes in each opening you play, with a drill for each.
- **You and your opponents:** the same mistakes are counted for the people you played, so you can see what sets you apart at your own level.
- **Every time control:** all types together by default, or only bullet, blitz, rapid, classical or daily. Switch in Account.
- **As many games as you like:** the first screen and the main page let you analyse the last 50, 100, any number, or every game in the account. It is a one-time choice and changes no setting.
- **Languages:** English by default, Arabic as an option in Account. All text is in `text.js`.
- **On your device:** anyone's games are analysed in their own browser when they open the site, and the results stay there.
- **Update every 12 hours** (01:23 and 13:23 UTC): optional for each person. GitHub analyses their games and stores the result encrypted (ECDH P-256, then AES-256-GCM). The key is on their device, so the server can write but not read. Only the account name is visible, in `data/members.json`.
- **Turning it on for a friend:** they press "Ask for it" in Account and send you the link. You open it and press "Turn it on".
- **How mistakes are sorted:** all the rules are in `core.js`, and the same file runs on the server and on devices.

## Run your own copy

1. Fork this repository.
2. If `data/members.json` is not `[]`, set it to `[]`, and delete the folders `data/u` and `data/progress`. They belong to the people using the original.
3. In Settings, open Pages and set the source to GitHub Actions.
4. In the Actions tab, enable workflows and run "Analyse new games" once. Your site opens at `https://<your-name>.github.io/<repository>/`.

There is no build step and nothing to install. To try it on your computer, run `python3 -m http.server` in the folder and open `localhost:8000`.

## Where things are

| File | What it does |
| --- | --- |
| `core.js` | Gets games, finds mistakes, names them, picks which one to work on, and explains wrong moves |
| `app.js`, `index.html` | The pages and the training |
| `study.js`, `live.js` | The analysis page and the engine that keeps going deeper |
| `text.js` | Every word on the site, in English and Arabic |
| `store.js`, `crypto.js` | What is kept on the device, encryption, and private links |
| `scripts/update.mjs` | The 12-hour update that runs on GitHub, much deeper than a phone |
| `scripts/openings.mjs` | Builds `data/openings.json` |

## Licence

The code is free software under the [GNU GPL v3 or later](LICENSE). You may use it, change it and share it. If you share a changed version, share its source under the same licence.

It includes work by others, each under its own licence:

| Part | By | Licence |
| --- | --- | --- |
| `engine/` | [Stockfish.js](https://github.com/nmrugg/stockfish.js), based on [Stockfish](https://github.com/official-stockfish/Stockfish) | GPL v3 |
| `vendor/chess.js` | [chess.js](https://github.com/jhlywa/chess.js) | BSD 2-Clause |
| `vendor/pieces.js` | Piece drawings by Colin M.L. Burnett | GPL v2+ |
| `data/puzzles.json` | The [Lichess puzzle database](https://database.lichess.org/) | CC0 |
| `data/openings.json` | [Opening names](https://github.com/lichess-org/chess-openings) collected by Lichess | CC0 |
| `fonts/` | Alexandria and IBM Plex Sans Arabic | SIL OFL 1.1 |

This project is not affiliated with Chess.com or Lichess.
