// Demo-opslag: voorbeeldgroep in de browser, zelfde functies als de Firebase-opslag.
window.makeDemoStore = () => {
  const KEY = 'dertig-demo-4';
  let s, cb = () => {}; const pics = {};
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const push = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} cb({ ...s }); };
  function seed() {
    const t = new Date(), b = L.bounds(t.getFullYear(), t.getMonth(), t.getDate() - 11), now = Date.now();
    const people = [['me', 'Jij'], ['a', 'Sam'], ['b', 'Noor'], ['c', 'Daan']], days = {};
    const lifts = [['Squat', 80, 'Kracht'], ['Bankdrukken', 60, 'Kracht'], ['', 0, 'Hardlopen'], ['Deadlift', 100, 'Kracht']];
    people.forEach(([u], p) => {
      days[u] = {};
      for (let d = 1; d <= 12; d++) {
        const o = days[u][d] = {}, x = lifts[(d + p) % 4];
        const data = {
          workout: { type: x[2], minutes: 60 + (d * 7 + p * 5) % 4 * 5, place: d % 3 ? 'Binnen' : 'Buiten', effort: 3 + d % 3, km: x[0] ? null : 8 + p,
            ex: x[0] ? [{ name: x[0], sets: [8, 8, 6].map(r => ({ reps: r, kg: x[1] + d })) }] : [], note: '' },
          food: { cheat: true, upf: true },
          alcohol: { none: true }, water: { ml: 3800 + d % 3 * 200 }, read: { book: ['Atomic Habits', 'De Meeste Mensen Deugen', 'Born to Run', 'Grip'][p], pages: 10 + d % 6, note: '' }, photo: { has: true },
        };
        L.TASKS.forEach(({ k }, i) => {
          if (d === 12 && (u === 'me' ? [0, 3, 4].includes(i) : (i + p) % 6 > [2, 5, 3, 1][p])) { if (k === 'water') o[k] = { done: false, failed: false, at: now, data: { ml: 1500 } }; return; }
          let at = d === 12 ? Math.max(b[11], now - (6 - i) * 6e5) : b[d - 1] + (8 + i * 2.2) * 36e5;
          if (u === 'b' && d === 6 && i > 3) at = b[d] + 9 * 36e5;
          if (u === 'c' && d === 9 && k === 'food') { o[k] = { done: false, failed: true, at, data: { no: true } }; return; }
          if (u === 'c' && d === 10 && k === 'read') return;
          o[k] = { done: true, failed: false, at, data: data[k] };
        });
      }
    });
    const blank = n => ({ name: n, sets: [8, 8, 8].map(reps => ({ reps, kg: null })) });
    return {
      routines: [{ id: 'r1', name: 'Benen', type: 'Kracht', minutes: 60, place: 'Binnen', ex: ['Squat', 'Deadlift', 'Leg press'].map(blank) }, { id: 'r2', name: 'Push', type: 'Kracht', minutes: 60, place: 'Binnen', ex: ['Bankdrukken', 'Overhead press', 'Dip'].map(blank) }],
      demo: true, me: { uid: 'me', name: 'Jij' }, groups: ['DEMO2345'],
      group: { id: 'DEMO2345', name: 'De Vroege Vogels', owner: 'me', open: true, bounds: b, goals: { ...L.GOALS } },
      members: people.map(([uid, name]) => ({ uid, name })), days,
      feed: [{ id: '1', uid: 'b', text: 'Vergeten te loggen gisteren. Winnen zit er niet meer in, slagen wel!', at: b[6] + 32e6 }, { id: '2', uid: 'a', to: 'me', text: 'Lekker bezig!', at: now - 9e5 }],
    };
  }
  return {
    watch(f) { cb = f; s = read(); if (!s || L.dayOf(s.group, Date.now()) > 30) s = seed(); push(); },
    async saveTask(day, k, e) { const m = s.days[s.me.uid] ??= {}; (m[day] ??= {})[k] = { ...e, at: Date.now() }; push(); },
    async getPhoto(uid, day) { return pics[uid + day] || null; },
    async sharePhoto(day, b) { pics['me' + day] = b; }, async unsharePhoto(day) { delete pics['me' + day]; },
    async saveRoutine(id, r) { s.routines = s.routines.filter(x => x.id !== id).concat({ ...r, id }).sort((a, b) => a.name.localeCompare(b.name)); push(); },
    async dropRoutine(id) { s.routines = s.routines.filter(x => x.id !== id); push(); },
    async say(text, to) { s.feed.push({ id: 'x' + Date.now(), uid: s.me.uid, text, to: to || null, at: Date.now() }); push(); },
    async unsay(id) { s.feed = s.feed.filter(f => f.id !== id); push(); },
    async rename(name) { s.me.name = name; s.members.find(m => m.uid === 'me').name = name; push(); },
    async setOpen(v) { s.group.open = v; push(); },
    async removeMember(u) { s.members = s.members.filter(m => m.uid !== u); push(); },
    async createGroup(name, b, goals) { s.group = { id: 'DEMO2345', name, owner: 'me', open: true, bounds: b, goals }; s.members = [{ uid: 'me', name: s.me.name }]; s.days = {}; s.feed = []; push(); },
    async leave() { s = seed(); push(); }, async reset() { s = seed(); push(); },
  };
};
