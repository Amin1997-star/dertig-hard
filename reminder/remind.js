// Stuurt een pushmelding aan wie vandaag nog taken open heeft. Draait via GitHub Actions.
// De logs van een openbare repo zijn openbaar: print hier nooit namen, codes of taken.
const L = require('../logic.js');
const cap = s => s[0].toUpperCase() + s.slice(1);
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

function message(group, tasks, now) {
  const day = L.dayOf(group, now); if (day < 1 || day > L.DAYS) return null;
  const open = L.TASKS.filter(t => L.status(group, tasks[t.k], day, now) === 'open');
  if (!open.length) return null;
  const left = Math.floor((group.bounds[day] - now) / 36e5);
  return { title: open.length === 6 ? `Day ${day}: lock in.` : `Day ${day}: ${open.length} to go.`,
    body: `${cap(list(open.map(t => t.name.toLowerCase())))}. ${left >= 1 ? `${left} ${left === 1 ? 'hour' : 'hours'} left to log on time.` : 'Log before midnight.'}` };
}
async function run({ db, send, now = Date.now() }) {
  const n = { sent: 0, gone: 0, failed: 0 };
  for (const g of (await db.collection('groups').get()).docs) {
    const x = g.data(), group = { ...x, bounds: x.bounds.map(b => b.toMillis()) }, day = L.dayOf(group, now);
    if (day < 1 || day > L.DAYS) continue;
    for (const m of (await g.ref.collection('members').get()).docs) {
      const tasks = (await g.ref.collection('days').doc(`${m.id}_${day}`).get()).data()?.tasks || {};
      for (const k in tasks) tasks[k].at = tasks[k].at.toMillis();
      const msg = message(group, tasks, now); if (!msg) continue;
      for (const s of (await db.collection(`users/${m.id}/push`).get()).docs) {
        try { await send(JSON.parse(s.data().sub), JSON.stringify(msg), Math.max(60, Math.floor((group.bounds[day] - now) / 1e3))); n.sent++; }
        catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { await s.ref.delete(); n.gone++; } else n.failed++; }
      }
    }
  }
  return n;
}
module.exports = { run, message };
if (require.main === module) (async () => {
  const { initializeApp, cert } = require('firebase-admin/app'), { getFirestore } = require('firebase-admin/firestore'), push = require('web-push');
  const { FIREBASE_SERVICE_ACCOUNT: a, VAPID_PUBLIC: pub, VAPID_PRIVATE: key, SITE_URL: site } = process.env;
  if (!a || !pub || !key) { console.log('Nog niet ingesteld: vul eerst de secrets in (zie README).'); return; }
  initializeApp({ credential: cert(JSON.parse(a)) }); push.setVapidDetails(site, pub, key);
  // Na middernacht bezorgen heeft geen zin meer, dus de melding verloopt dan.
  const n = await run({ db: getFirestore(), send: (sub, body, TTL) => push.sendNotification(sub, body, { TTL, urgency: 'high' }) });
  console.log(`Verstuurd ${n.sent}, verlopen ${n.gone}, mislukt ${n.failed}`); if (n.failed) process.exitCode = 1;
})().catch(e => { console.error('Fout:', e.code || e.name); process.exit(1); });
