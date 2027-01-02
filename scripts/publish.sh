#!/usr/bin/env bash
# Puts the built site into the repository it is served from: publish.sh <folder> <repository>. What was there is replaced, and its history is kept.
set -euo pipefail
site=$(cd "$1" && pwd); to=$2; work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
stop() { echo "::error::$1"; exit 1; }
for f in index.html app.js sw.js version.txt engine/stockfish-19.js; do [ -s "$site/$f" ] || stop "$f is missing"; done
[ "$(ls "$site"/engine/stockfish-19.part?? | wc -l)" = 12 ] || stop "the engine does not have 12 parts"
big=$(find "$site" -type f -size +25M); [ -z "$big" ] || stop "too big to publish: $big"

if [ -n "$(git ls-remote --heads "$to" main)" ]; then git clone -q --depth 1 --branch main "$to" "$work"; else git init -q -b main "$work"; git -C "$work" remote add origin "$to"; fi
find "$work" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R "$site/." "$work/"; touch "$work/.nojekyll"                 # served as it is, without Jekyll
cat > "$work/README.md" <<'TEXT'
# One Blunder

This is the built site, served at https://oneblunder.github.io. It is written by a workflow, so changes made here are lost. The source is at https://github.com/z55h/Chess-Trainer.

**Never publish another site from this organization.** It would share this address, and any page on it could read the account keys of people who use One Blunder.
TEXT
cd "$work"; git add -A; if git diff --cached --quiet; then echo 'nothing new'; exit 0; fi
git -c user.name='One Blunder' -c user.email='noreply@github.com' commit -q -m "Publish $(cut -c1-12 version.txt)"; git push -q origin HEAD:main; echo "published $(cut -c1-12 version.txt)"
