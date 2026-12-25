# One Mistake

A chess trainer that works on one mistake at a time. Enter your Chess.com or Lichess username and it analyses your games with Stockfish, shows the mistake that costs you the most, trains you on positions from your own games until it happens less in your real games, then moves to the next one.

- **Private:** each player's results are shown only to them. There is no ranking and no public page.
- **Every time control:** all types together by default, or only bullet, blitz, rapid, classical or daily. Switch in Account.
- **Languages:** English by default, Arabic as an option in Account. All text is in `text.js`.
- **On your device:** anyone's games are analysed in their own browser when they open the site, and the results stay there.
- **Update every 12 hours** (01:23 and 13:23 UTC): optional for each person. GitHub analyses their games and stores the result encrypted (ECDH P-256, then AES-256-GCM). The key is on their device, so the server can write but not read. Only the account name is visible, in `data/members.json`.
- **Turning it on for a friend:** they press "Ask for it" in Account and send you the link. You open it and press "Turn it on".
- **How mistakes are sorted:** all the rules are in `core.js`, and the same file runs on the server and on devices.
- **Running it locally:** `python3 -m http.server`, then open `localhost:8000`.

Engine: Stockfish (GPLv3). Puzzles: the open Lichess database (CC0). Pieces: Colin M.L. Burnett.
