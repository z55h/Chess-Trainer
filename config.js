// Where accounts live. Empty: no accounts, everything stays on the device. See "Accounts" in the README.
export const SERVER = 'https://one-mistake.kalhjwlh.workers.dev';
// Where the site lives, and its source. Nothing else may be published at this address: every page on it could read the account key.
export const HOME = 'https://oneblunder.github.io', REPO = 'z55h/Chess-Trainer';
// The address it had before. There it only helps people move (moved.js).
export const OLD = 'https://z55h.github.io', moved = globalThis.location?.origin === OLD;
