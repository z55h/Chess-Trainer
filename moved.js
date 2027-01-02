// What the old address shows, for the 90 days after the site got its own. Everything under the old address shares one storage with the
// other sites there, which is why the site left. So the account's key is taken away from here as soon as the person goes.
import { HOME } from './config.js'; import * as store from './store.js'; import * as A from './account.js'; import { T, lang } from './text.js';
const $ = id => document.getElementById(id), to = way => HOME + '/' + (way && lang === 'ar' ? '#in-ar' : way ? '#in' : lang === 'ar' ? '#ar' : '');
// the offline copy and the engine. Only this site's own: the other sites here have theirs
async function clean() { try { await (await navigator.serviceWorker?.getRegistration())?.unregister(); for (const k of await caches.keys()) if (/^(trainer|engine)-\d+$/.test(k)) await caches.delete(k); } catch { /* nothing to take away */ } }
// true: the page is taken over. false: there are results here that live nowhere else, so the site goes on, with a line on top
export async function start({ say, doing }) {
  if (!A.signedIn()) {
    if (!store.players().length && !Object.keys(store.progress.cards).length) { await clean(); location.replace(to()); return true; }
    $('movedLink').href = to(); $('movedBar').hidden = false; return false;
  }
  for (const id of ['start', 'home']) $(id).hidden = true; $('moved').hidden = false; const where = `<bdi>${new URL(HOME).host}</bdi>`, clock = new Intl.DateTimeFormat(T.date, { hour: 'numeric', minute: '2-digit' });
  const show = () => { const old = A.expired(); $('movedText').innerHTML = (old ? T.movedOld : T.movedText)(where); $('movedCode').hidden = old; };
  const save = async () => { $('movedSaved').textContent = T.moment; try { await store.sync(true); $('movedSaved').textContent = T.savedAt(clock.format(new Date(store.savedAt))); return true; } catch { $('movedSaved').textContent = T.movedBad; show(); return false; } };
  show(); const p = store.active(); if (p) { await store.openDb(p); await store.openProgress(p); }
  $('movedCode').onclick = () => doing('movedMsg', async () => { await say(await A.freshCode()); });
  let sure = 0; $('movedLeave').onclick = async () => {
    if (A.expired()) return location.assign(to(true)); if (!sure) { sure = setTimeout(() => { sure = 0; $('movedLeave').textContent = T.movedLeave; }, 8000); $('movedLeave').textContent = T.movedSure; return; }
    clearTimeout(sure); sure = 0; $('movedLeave').textContent = T.movedLeave; $('movedLeave').disabled = true; try { if (!await save()) return; await A.logout(); await store.wipeAll(); await clean(); location.replace(to(true)); } finally { $('movedLeave').disabled = false; }
  };
  await save(); return true;
}
