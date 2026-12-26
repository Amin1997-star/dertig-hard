// Draait tegen de Firestore-emulator.
const test = require('node:test'), a = require('node:assert'), R = '../reminder/node_modules/';
const { initializeApp } = require(R + 'firebase-admin/lib/app'), { getFirestore, Timestamp } = require(R + 'firebase-admin/lib/firestore');
const { run, message } = require('../reminder/remind.js'), L = require('../logic.js');
test('wie open taken heeft krijgt bericht, wie klaar is niet, dood adres verdwijnt', async () => {
  const db = getFirestore(initializeApp({ projectId: 'demo-herinner' })), b = L.bounds(2027, 0, 1), now = b[2] + 21.6 * 36e5, T = x => Timestamp.fromMillis(x);
  await db.doc('groups/G').set({ bounds: b.map(T) }); await db.doc('groups/OUD').set({ bounds: L.bounds(2026, 0, 1).map(T) });
  for (const u of ['klaar', 'open', 'dood']) { await db.doc('groups/G/members/' + u).set({ name: u }); await db.doc('groups/OUD/members/' + u).set({ name: u }); await db.doc(`users/${u}/push/p`).set({ sub: JSON.stringify({ endpoint: u }) }); }
  const e = { done: true, failed: false, at: T(b[2] + 1) };
  await db.doc('groups/G/days/klaar_3').set({ tasks: Object.fromEntries(L.TASKS.map(t => [t.k, e])) });
  await db.doc('groups/G/days/open_3').set({ tasks: { workout: e, food: { done: false, failed: true, at: e.at }, alcohol: e, photo: e } });
  const got = []; const n = await run({ db, now, send: async (s, m, ttl) => { if (s.endpoint === 'dood') throw { statusCode: 410 }; got.push([s.endpoint, JSON.parse(m), ttl]); } });
  a.deepEqual(n, { sent: 1, gone: 1, failed: 0 }); a.equal(got[0][0], 'open'); a.equal(got[0][1].title, 'Dag 3: nog 2 te gaan.'); a.equal(got[0][1].body, 'Water en lezen. Nog 2 uur om op tijd te loggen.'); a.ok(got[0][2] <= 8640);
  a.equal((await db.doc('users/dood/push/p').get()).exists, false);
  a.equal(message({ bounds: b }, {}, b[0] - 1), null); a.equal(message({ bounds: b }, {}, b[0] + 1).title, 'Dag 1: lock in.');
});
