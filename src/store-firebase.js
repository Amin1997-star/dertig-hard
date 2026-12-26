import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, query, where, orderBy, limit, serverTimestamp, Timestamp, arrayUnion, arrayRemove, Bytes } from 'firebase/firestore';

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(8)), n => ABC[n % ABC.length]).join('');
const ms = t => (t ? t.toMillis() : Date.now());

window.makeFirebaseStore = cfg => {
  const app = initializeApp(cfg);
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (cfg.emulator) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  const est = { serverTimestamps: 'estimate' };
  let s = { loading: true }, cb = () => {}, userOff, trainOff, offs = [], gid = null, pendingName = '';
  const emit = () => cb({ ...s });
  const fail = e => { s.error = e.code || String(e); emit(); s.error = null; };
  const stop = () => { offs.forEach(f => f()); offs = []; };
  const g = (...p) => doc(db, 'groups', gid, ...p);

  function openGroup(id) {
    if (id === gid) { if (!id) s.loading = false; return; }
    stop(); gid = id; s.group = null; s.members = []; s.days = {}; s.feed = [];
    if (!id) { s.loading = false; return emit(); }
    s.loading = true;
    const got = {}, part = k => { got[k] = 1; if (got.g && got.m && got.d) s.loading = false; emit(); };
    const lost = e => { if (id !== gid) return; if (e.code === 'permission-denied') { stop(); gid = null; s.group = null; s.loading = false; s.removed = id; updateDoc(doc(db, 'users', s.me.uid), { groups: arrayRemove(id), active: null }).catch(() => {}); } fail(e); };
    offs = [
      onSnapshot(g(), d => { if (!d.exists()) return; const x = d.data(); s.group = { ...x, id, bounds: x.bounds.map(ms) }; part('g'); }, lost),
      onSnapshot(collection(db, 'groups', id, 'members'), q => { s.members = q.docs.map(d => ({ uid: d.id, name: d.data().name })); part('m'); }, lost),
      onSnapshot(collection(db, 'groups', id, 'days'), { includeMetadataChanges: true }, q => {
        const days = {};
        q.docs.forEach(d => {
          const x = d.data(est), o = (days[x.uid] ??= {})[x.day] = {};
          for (const k in x.tasks) o[k] = { ...x.tasks[k], at: ms(x.tasks[k].at) };
        });
        s.days = days; s.pending = q.metadata.hasPendingWrites; part('d');
      }, lost),
      onSnapshot(query(collection(db, 'groups', id, 'feed'), orderBy('at', 'desc'), limit(60)), q => {
        s.feed = q.docs.map(d => { const x = d.data(est); return { id: d.id, ...x, at: ms(x.at) }; }).reverse(); part('f');
      }, lost),
    ];
  }
  const enter = async id => { await setDoc(doc(db, 'users', s.me.uid), { name: s.me.name, groups: arrayUnion(id), active: id }, { merge: true }); };

  return {
    watch(f) {
      cb = f;
      onAuthStateChanged(auth, u => {
        userOff?.(); trainOff?.(); stop(); gid = null;
        if (!u) { s = { loading: false, me: null }; return emit(); }
        s = { loading: true, me: { uid: u.uid, name: u.displayName || pendingName || 'Me', email: u.email }, groups: [], members: [], days: {}, feed: [], routines: [] };
        trainOff = onSnapshot(collection(db, 'users', u.uid, 'routines'), q => { s.routines = q.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => a.name.localeCompare(b.name)); emit(); }, fail);
        userOff = onSnapshot(doc(db, 'users', u.uid), d => {
          const x = d.data() || {};
          if (x.name) s.me.name = x.name;
          s.groups = x.groups || [];
          openGroup(x.active || s.groups[0] || null); emit();
        }, fail);
      });
    },
    async signUp(name, email, pw) { pendingName = name; const r = await createUserWithEmailAndPassword(auth, email, pw); await updateProfile(r.user, { displayName: name }); await setDoc(doc(db, 'users', r.user.uid), { name }, { merge: true }); },
    signIn: (email, pw) => signInWithEmailAndPassword(auth, email, pw),
    resetPassword: email => sendPasswordResetEmail(auth, email),
    signOut: () => signOut(auth),
    async createGroup(name, bounds, goals) {
      const id = newCode();
      await setDoc(doc(db, 'groups', id), { name, owner: s.me.uid, open: true, goals, bounds: bounds.map(b => Timestamp.fromMillis(b)) });
      await setDoc(doc(db, 'groups', id, 'members', s.me.uid), { name: s.me.name });
      await enter(id);
    },
    async join(code) {
      const d = await getDoc(doc(db, 'groups', code));
      if (!d.exists()) throw { code: 'no-group' };
      const m = doc(db, 'groups', code, 'members', s.me.uid);
      if (!(await getDoc(m)).exists()) { if (!d.data().open) throw { code: 'group-closed' }; await setDoc(m, { name: s.me.name }); }
      await enter(code);
    },
    saveRoutine: (id, r) => setDoc(doc(db, 'users', s.me.uid, 'routines', id), r),
    dropRoutine: id => deleteDoc(doc(db, 'users', s.me.uid, 'routines', id)),
    savePush: (id, sub) => setDoc(doc(db, 'users', s.me.uid, 'push', id), { sub, at: serverTimestamp() }),
    dropPush: id => deleteDoc(doc(db, 'users', s.me.uid, 'push', id)),
    switchGroup: id => updateDoc(doc(db, 'users', s.me.uid), { active: id }),
    saveTask: (day, k, e) => setDoc(g('days', s.me.uid + '_' + day), { uid: s.me.uid, day, tasks: { [k]: { ...e, at: serverTimestamp() } } }, { mergeFields: ['uid', 'day', 'tasks.' + k] }),
    // Gedeelde foto's staan als klein bestand in Firestore, dus zonder betaald Storage-abonnement.
    async getPhoto(uid, day) { const d = await getDoc(g('photos', uid + '_' + day)); return d.exists() ? new Blob([d.data().img.toUint8Array()], { type: 'image/jpeg' }) : null; },
    async sharePhoto(day, blob) { await setDoc(g('photos', s.me.uid + '_' + day), { uid: s.me.uid, day, img: Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer())), at: serverTimestamp() }); },
    unsharePhoto: day => deleteDoc(g('photos', s.me.uid + '_' + day)),
    say: (text, to) => addDoc(collection(db, 'groups', gid, 'feed'), { uid: s.me.uid, text, to: to || null, at: serverTimestamp() }),
    unsay: id => deleteDoc(g('feed', id)),
    async rename(name) { await setDoc(doc(db, 'users', s.me.uid), { name }, { merge: true }); if (gid) await updateDoc(g('members', s.me.uid), { name }); },
    setOpen: open => updateDoc(g(), { open }),
    removeMember: u => deleteDoc(g('members', u)),
    async leave() {
      const id = gid, me = s.me.uid;
      for (const c of ['photos', 'days', 'feed']) for (const d of (await getDocs(query(collection(db, 'groups', id, c), where('uid', '==', me)))).docs) await deleteDoc(d.ref);
      openGroup(null);
      await deleteDoc(doc(db, 'groups', id, 'members', me));
      await updateDoc(doc(db, 'users', me), { groups: arrayRemove(id), active: null });
    },
  };
};
