const test = require('node:test'), fs = require('fs');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, collection, serverTimestamp, Timestamp, Bytes } = require('firebase/firestore');
let env, A, B, X; const D = 864e5, n = new Date(), mid = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
const bounds = Array.from({ length: 31 }, (_, i) => Timestamp.fromMillis(mid - 4 * D + i * D)); // vandaag = dag 5
const save = (db, u, day, k, e, extra = {}) => setDoc(doc(db, 'groups/G/days', `${u}_${day}`), { uid: u, day, tasks: { [k]: { done: true, failed: false, data: {}, at: serverTimestamp(), ...e } }, ...extra }, { mergeFields: ['uid', 'day', 'tasks.' + k] });
test.before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-dertig', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } }); await env.clearFirestore();
  [A, B, X] = ['a', 'b', 'x'].map(u => env.authenticatedContext(u).firestore());
  await assertSucceeds(setDoc(doc(A, 'groups/G'), { name: 'T', owner: 'a', open: true, bounds, goals: {} }));
  await assertSucceeds(setDoc(doc(A, 'groups/G/members/a'), { name: 'A' })); await assertSucceeds(setDoc(doc(B, 'groups/G/members/b'), { name: 'B' }));
});
test.after(() => env.cleanup());
test('vandaag loggen en aanpassen mag', async () => { await assertSucceeds(save(A, 'a', 5, 'water', { done: false })); await assertSucceeds(save(A, 'a', 5, 'water', {})); await assertSucceeds(save(A, 'a', 5, 'read', {})); });
test('tijd vervalsen mag niet', () => assertFails(save(A, 'a', 3, 'water', { at: Timestamp.fromMillis(mid - 2 * D) })));
test('gisteren te laat loggen mag, morgen niet', async () => { await assertSucceeds(save(A, 'a', 4, 'water', {})); await assertFails(save(A, 'a', 6, 'water', {})); });
test('op tijd gelogd staat na middernacht vast', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'groups/G/days/a_2'), { uid: 'a', day: 2, tasks: { food: { done: false, failed: true, at: Timestamp.fromMillis(mid - 3 * D + 1000) }, water: { done: false, failed: false, at: Timestamp.fromMillis(mid - 3 * D + 1000) } } }));
  await assertFails(save(A, 'a', 2, 'food', {})); await assertSucceeds(save(A, 'a', 2, 'water', {}));
});
test('loggen voor een ander mag niet', async () => { await assertFails(save(B, 'a', 5, 'food', {})); await assertFails(setDoc(doc(B, 'groups/G/days/b_5'), { uid: 'a', day: 5, tasks: {} })); });
test('buitenstaander ziet niets', async () => { await assertFails(getDocs(collection(X, 'groups/G/days'))); await assertFails(getDocs(collection(X, 'groups/G/members'))); await assertFails(getDocs(collection(X, 'groups'))); await assertSucceeds(getDoc(doc(X, 'groups/G'))); await assertSucceeds(getDocs(collection(B, 'groups/G/days'))); });
test('gedeelde fotos: groep kijkt, alleen eigenaar deelt en trekt in', async () => {
  const put = (db, u, n = 9, id = u + '_5') => setDoc(doc(db, 'groups/G/photos', id), { uid: u, day: 5, img: Bytes.fromUint8Array(new Uint8Array(n)), at: serverTimestamp() });
  await assertSucceeds(put(A, 'a')); await assertSucceeds(getDoc(doc(B, 'groups/G/photos/a_5'))); await assertFails(getDoc(doc(X, 'groups/G/photos/a_5')));
  await assertFails(put(B, 'a')); await assertFails(put(B, 'b', 9, 'a_5')); await assertFails(put(A, 'a', 800000)); await assertFails(deleteDoc(doc(B, 'groups/G/photos/a_5')));
  await assertSucceeds(deleteDoc(doc(A, 'groups/G/photos/a_5'))); await assertSucceeds(deleteDoc(doc(A, 'groups/G/photos/a_5')));
});
test('eigen trainingen zijn prive', async () => { await assertSucceeds(setDoc(doc(A, 'users/a/routines/r'), { name: 'Push' })); await assertFails(getDoc(doc(B, 'users/a/routines/r'))); });
test('pushadres is alleen van jezelf', async () => { await assertSucceeds(setDoc(doc(A, 'users/a/push/p'), { sub: '{}' })); await assertFails(getDoc(doc(B, 'users/a/push/p'))); await assertFails(setDoc(doc(B, 'users/a/push/q'), { sub: '{}' })); });
test('spelregels liggen vast, sluiten werkt', async () => { await assertFails(updateDoc(doc(A, 'groups/G'), { goals: { water: 1 } })); await assertFails(updateDoc(doc(B, 'groups/G'), { open: false })); await assertSucceeds(updateDoc(doc(A, 'groups/G'), { open: false })); await assertFails(setDoc(doc(X, 'groups/G/members/x'), { name: 'X' })); });
test('beheerder verwijdert lid', async () => { await assertFails(deleteDoc(doc(B, 'groups/G/members/a'))); await assertSucceeds(deleteDoc(doc(A, 'groups/G/members/b'))); await assertFails(getDocs(collection(B, 'groups/G/days'))); });
