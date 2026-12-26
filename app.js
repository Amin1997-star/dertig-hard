{
const $ = s => document.querySelector(s), app = $('#app'), sheet = $('#sheet');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const ico = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
const I = { check: 'M5 12.5l5 5L19.5 7', x: 'M6 6l12 12M18 6L6 18', today: 'M2 12h3M19 12h3M8 12h8M6 7v10M18 7v10M8.5 5v14M15.5 5v14', cal: 'M4 6h16v14H4zM4 10.5h16M8 3v4M16 3v4', group: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-4 3-6 6.5-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 010 6.500M18 14.500c2.200.8 3.500 2.700 3.500 5.500', me: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4.500 3.500-7 8-7s8 2.500 8 7' };
const TAG = { ok: 'On time', late: 'Late', miss: 'Missed', open: 'Still open' };
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);

let S = { loading: true }, tab = 'today', view = null, today = 0, say = '', authMode = 'up';
let F = null; // open invulscherm {k, day, d}
let photos = {}; // dag -> object-url, alleen van dit toestel
let blobs = {}; // zelfde foto's, om te kunnen delen
let photosFor = '';
const invite = () => (location.hash.match(/^#join-([A-Z0-9]{8})$/i) || [])[1]?.toUpperCase();
if (invite()) ls.set('dh-invite', invite());

const now = () => Date.now();
const mine = () => S.days?.[S.me.uid] || {};
const entry = (day, k) => mine()[day]?.[k];
const dateOf = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(S.group.bounds[d - 1] + 432e5).toLocaleDateString('en-GB', o);
const nameOf = u => S.members.find(m => m.uid === u)?.name || 'Former member';

let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; try { e.hidePopover(); e.showPopover(); } catch {} e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); }
const ERR = { 'auth/email-already-in-use': 'There is already an account with this email address. Log in instead.', 'auth/invalid-credential': 'Wrong email address or password.', 'auth/invalid-email': 'This email address is not valid.', 'auth/weak-password': 'Choose a password of at least 6 characters.', 'auth/network-request-failed': 'No connection. Try again in a moment.', 'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.', 'no-group': 'We don’t know this code. Check it with your group.', 'group-closed': 'This group is closed to new members.', 'permission-denied': 'This can no longer be changed.', unavailable: 'No connection. Try again in a moment.' };
const errText = e => ERR[e?.code || e] || 'Something went wrong on our side. Please try again.';
async function run(p, ok) { try { await p; if (ok) toast(ok); return true; } catch (e) { console.error(e); toast(errText(e)); return false; } }

// ---------- Foto's: alleen op dit toestel ----------
const pdb = () => new Promise((r, j) => { const q = indexedDB.open('dertig-fotos', 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
const pkey = d => `${S.me.uid}/${S.group.id}/${d}`;
async function putPhoto(day, blob) {
  const buf = await blob.arrayBuffer(), db = await pdb();
  await new Promise((r, j) => { const t = db.transaction('p', 'readwrite'); t.objectStore('p').put(buf, pkey(day)); t.oncomplete = r; t.onerror = () => j(t.error); });
  navigator.storage?.persist?.().catch(() => {});
  blobs[day] = blob; photos[day] = URL.createObjectURL(blob);
}
async function loadPhotos() {
  const id = pkey(''); if (photosFor === id) return; photosFor = id; photos = {}; blobs = {};
  try {
    const db = await pdb(), st = db.transaction('p').objectStore('p'), all = q => new Promise(r => { q.onsuccess = () => r(q.result); });
    const rg = IDBKeyRange.bound(id, id + '\uffff'), ks = all(st.getAllKeys(rg)), vs = all(st.getAll(rg));
    const k = await ks, v = await vs; k.forEach((x, i) => { const d = x.split('/').pop(); blobs[d] = new Blob([v[i]], { type: 'image/jpeg' }); photos[d] = URL.createObjectURL(blobs[d]); });
    if (k.length) render();
  } catch (e) { console.warn(e); }
}
async function shrink(file, max = 1280, q = .82) {
  const u = URL.createObjectURL(file), im = new Image(); im.src = u; await im.decode();
  const f = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
  c.width = im.naturalWidth * f; c.height = im.naturalHeight * f; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
  return new Promise((r, j) => c.toBlob(b => b ? r(b) : j(Error('foto')), 'image/jpeg', q));
}
// Delen met de groep: elke foto begint prive, je kiest per foto en kunt altijd intrekken.
const shareBox = (day, has) => has || entry(day, 'photo')?.done ? `<div id="share" data-d="${day}"><p class="mute sm">Checking whether this photo is shared</p></div>` : '';
async function fillShare(day) {
  let got, off; try { got = await store.getPhoto(S.me.uid, day); } catch { off = true; }
  const el = $('#share'); if (!el || +el.dataset.d !== day) return;
  if (off) { el.innerHTML = '<p class="mute sm">You can share once you’re back online.</p>'; return; }
  const can = got || blobs[day];
  el.innerHTML = `${got && !photos[day] ? `<img class="photo" src="${URL.createObjectURL(got)}" alt="Photo from day ${day}">` : ''}${can ? `<div class="field" role="group" aria-label="Who can see this photo?"><span class="lab">Who can see this photo?</span><div class="seg"><button type="button" data-a="share1" data-d="${day}" data-v="" aria-pressed="${!got}">Only me</button><button type="button" data-a="share1" data-d="${day}" data-v="1" aria-pressed="${!!got}">The group</button></div><p class="mute sm">${got ? 'Everyone in the group can see this photo now.' : 'This photo is only on this device.'}</p></div>` : '<p class="mute sm">This photo is on another device and isn’t shared.</p>'}`;
}
async function fillPersonPhoto(uid, day) {
  let b, off; try { b = await store.getPhoto(uid, day); } catch { off = true; }
  const el = $('#pp'); if (!el || el.dataset.v !== uid + day) return;
  if (!b) { el.innerHTML = `<p class="mute sm">${off ? 'The photo can’t be loaded right now.' : 'This photo isn’t shared.'}</p>`; return; }
  el.innerHTML = `<img class="photo" alt="Shared photo from day ${day}">`; el.firstChild.src = URL.createObjectURL(b);
}

// ---------- Pushmeldingen ----------
let pushOn = false;
const pushState = () => S.demo || !window.PUSH_KEY ? 'later' : !('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) ? 'none' : Notification.permission === 'denied' ? 'denied' : pushOn ? 'on' : 'off';
const pushId = async sub => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub.endpoint))), b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
const getSub = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
async function checkPush() {
  if (['later', 'none', 'denied'].includes(pushState())) return;
  // Opnieuw bewaren bij elke start: adressen kunnen wijzigen en je kunt van account wisselen.
  try { const sub = await getSub(); pushOn = !!sub && ls.get('dh-push') === S.me.uid; if (pushOn) store.savePush(await pushId(sub), JSON.stringify(sub)).catch(console.warn); render(); } catch (e) { console.warn(e); }
}
async function pushOff() {
  const sub = await getSub(); pushOn = false; ls.set('dh-push', null);
  if (sub) { await Promise.race([store.dropPush(await pushId(sub)), new Promise(r => setTimeout(r, 3000))]); await sub.unsubscribe(); }
}
function pushBlock() {
  const s = pushState(), ios = /iPhone|iPad/.test(navigator.userAgent);
  return `<section><h2>Notifications</h2><p>Around 19:30 and 21:30 you get a nudge if something is still open. All logged? Then you won’t hear from us.</p>${{
    later: '<button data-a="pushon">Turn on notifications</button>', off: '<button class="main" data-a="pushon">Turn on notifications</button>',
    on: '<p>Notifications are on for this device.</p><button data-a="pushoff">Turn off</button>',
    denied: '<p class="mute">You’ve blocked notifications. Turn them back on in your phone or browser settings.</p>',
    none: `<p class="mute">${ios ? 'On an iPhone this only works once the app is on your Home Screen. Then open it from there and come back here.' : 'This browser doesn’t support notifications. Use the calendar reminder below.'}</p>` }[s]}</section>`;
}

// ---------- Onderdelen ----------
function barbell(st) {
  const H = [108, 108, 92, 76, 60, 46];
  const side = m => L.TASKS.map((t, i) => {
    const x = 60 + i * 19, on = st[t.k] === 'ok' || st[t.k] === 'late', h = H[i];
    return `<g class="plate" transform="translate(${m * x + (m < 0 ? -16 : 0)} ${-h / 2})"><rect width="16" height="${h}" rx="5" fill="${on ? 'var(--plate,#e7e6e2)' : '#0d0d0d'}" stroke="${on ? 'none' : '#e7e6e266'}" stroke-width="1.5"/>${st[t.k] === 'late' ? `<path d="M2 ${h * .5}h12M2 ${h * .5 - 8}h12M2 ${h * .5 + 8}h12" stroke="#fa3139" stroke-width="2.500"/>` : ''}</g>`;
  }).join('');
  const n = L.TASKS.filter(t => ['ok', 'late'].includes(st[t.k])).length;
  return `<svg viewBox="-190 -58 380 116" role="img" aria-label="${n} of 6 tasks done"><rect x="-188" y="-5" width="376" height="10" rx="4" fill="var(--rod,#8d8c88)"/><rect x="-54" y="-3.500" width="108" height="7" fill="var(--rod,#5d5c59)"/><rect x="-58" y="-12" width="7" height="24" rx="2" fill="var(--rod,#8d8c88)"/><rect x="51" y="-12" width="7" height="24" rx="2" fill="var(--rod,#8d8c88)"/>${side(-1)}${side(1)}</svg>`;
}
const states = (days, d) => Object.fromEntries(L.TASKS.map(t => [t.k, L.status(S.group, days[d]?.[t.k], d, now())]));
const pips = st => `<span class="pips">${L.TASKS.map(t => `<i class="p-${st[t.k]}"></i>`).join('')}</span>`;
const words = st => { const n = {}; Object.values(st).forEach(x => n[x] = (n[x] || 0) + 1); return Object.entries(n).map(([k, v]) => `${v} ${(TAG[k] || '').toLowerCase()}`).join(', '); };
const calendar = (days, act) => `<div class="cal">${Array.from({ length: 30 }, (_, i) => { const d = i + 1, st = states(days, d), f = d > today; return `<button ${f ? 'disabled' : `data-a="${act}" data-v="${d}"`} class="${d === today ? 'now' : ''}" aria-label="Day ${d}${f ? '' : ': ' + words(st)}"><span class="num">${d}</span>${f ? '' : pips(st)}</button>`; }).join('')}</div>`;
const legend = `<div class="key">${[['ok', 'On time'], ['late', 'Logged late'], ['miss', 'Missed'], ['open', 'Still open']].map(([k, t]) => `<span><span class="pips"><i class="p-${k}"></i></span>${t}</span>`).join('')}</div>`;

function describe(k, e) {
  const d = e?.data; if (!d) return '';
  if (k === 'workout') return [d.routine || d.type, d.minutes && d.minutes + ' min', d.place, d.km && d.km + ' km'].filter(Boolean).join(', ');
  if (k === 'food') return d.no ? 'Didn’t make it today' : d.cheat && d.upf ? 'No cheat meal, nothing ultra-processed' : d.cheat || d.upf ? '1 of 2 checks' : '';
  if (k === 'alcohol') return d.none ? 'Didn’t drink' : d.none === false ? 'Had a drink' : '';
  if (k === 'water') return `${L.litre(d.ml || 0)} of ${L.litre(S.group.goals.water)}`;
  if (k === 'read') return [d.pages && d.pages + ' pages', d.book].filter(Boolean).join(', ');
  return 'Photo added';
}
const goalText = k => { const g = S.group.goals; return { workout: `At least ${g.minutes} minutes, indoors or outdoors`, food: 'No cheat meal, nothing ultra-processed', alcohol: 'None all day', water: `${L.litre(g.water)} in a day`, read: `At least ${g.pages} pages`, photo: 'Private, unless you share it' }[k]; };

// ---------- Schermen ----------
const V = {
  today() {
    const day = view || Math.min(Math.max(today, 1), 30), st = states(mine(), day), sum = L.summary(S.group, mine(), now());
    const n = L.TASKS.filter(t => ['ok', 'late'].includes(st[t.k])).length, past = day < today;
    const pts = Object.values(st).reduce((a, x) => a + (L.PTS[x] || 0), 0);
    const gapDays = []; for (let d = 1; d < Math.min(today, 31); d++) if (L.TASKS.some(t => L.status(S.group, entry(d, t.k), d, now()) === 'miss' && !entry(d, t.k)?.failed)) gapDays.push(d);
    const shut = L.closed(S.group, now());
    return `<header class="${n === 6 ? 'full' : ''}"><div class="top"><p>Day ${day} of 30</p><div class="r"><span class="num">${sum.points}</span>points</div></div>
      <h1>${headline(day, st, n)}</h1>${barbell(st)}<div class="foot"><span>${dateOf(day)}</span><span id="clock">${clock(day)}</span></div></header>
    <main>${today === 0 ? `<div class="banner"><b>The challenge starts ${dateOf(1)}</b><p>Meanwhile, invite your friends from the Group tab.</p></div>` : ''}
      ${today > 30 ? `<div class="banner"><h2>${esc(sum.label)}</h2><p>${endText(sum)}</p></div>` : ''}
      ${past ? `<div class="banner"><b>You’re viewing day ${day}</b><p>${shut ? 'The challenge is closed, nothing can be changed any more.' : n === 6 ? 'This day is complete.' : `Anything you log now counts as late: ${L.PTS.late} points instead of ${L.PTS.ok}.`}</p><button class="link" data-a="day" data-v="">${today > 30 ? 'Go to day 30' : 'Back to today'}</button></div>` : ''}
      ${!past && gapDays.length && !shut ? `<div class="banner"><b>Still to catch up: day ${gapDays.join(', ')}</b><p>Did it but forgot to log? Fill it in now and you can still pass.</p><button class="link" data-a="day" data-v="${gapDays[0]}">Open day ${gapDays[0]}</button></div>` : ''}
      ${['off', 'none'].includes(pushState()) && today <= 30 && !ls.get('dh-nopush') ? '<div class="banner"><b>Don’t want to forget to log?</b><p>Turn on notifications and get a nudge if something is still open.</p><div class="chips"><button data-a="tab" data-v="me">Set up</button><button data-a="nopush">Not now</button></div></div>' : ''}
      ${S.pending ? '<div class="banner"><b>Not sent yet</b><p>Your log is saved on your phone. It only counts as on time once you’re back online, so make sure that’s before midnight.</p></div>' : ''}
      <section aria-label="Tasks"><div class="tasks">${L.TASKS.map(t => taskRow(t, day, st[t.k])).join('')}</div>
      <p class="mute sm">${past ? `This day: ${sgn(pts)} points` : `Today: ${sgn(pts)} of ${L.PTS.ok * 6} points`}</p></section></main>`;
  },
  days() {
    const s = L.summary(S.group, mine(), now()), ps = Object.keys(photos).map(Number).sort((a, b) => a - b);
    return `<main style="padding-top:calc(24px + env(safe-area-inset-top))"><div><h1>Your 30 days</h1><p class="mute">${esc(s.label)}. Tap a day to open it.</p></div>
      <section>${calendar(mine(), 'day')}${legend}</section>
      <section><div class="stats">${[[s.points, 'points'], [s.streak, s.streak === 1 ? 'perfect day in a row' : 'perfect days in a row'], [s.late, 'logged late'], [Math.round(s.tot.minutes / 6) / 10 + '', 'hours trained'], [L.litre(s.tot.ml).replace(/\..*(?= L)/, ''), 'water'], [s.tot.pages, 'pages read']].map(([n, t]) => `<div><span class="num">${n}</span><span class="sm mute">${t}</span></div>`).join('')}</div></section>
      ${ps.length > 1 ? `<section><h2>Your progress</h2><div class="cmp">${[ps[0], ps.at(-1)].map(d => `<div><img src="${photos[d]}" alt="Photo from day ${d}"><p class="sm">Day ${d}</p></div>`).join('')}</div></section>` : ''}
      ${(h => h.length ? `<section><h2>Your records</h2><div class="prs">${h.map(x => `<div><b>${esc(x.name)}</b><span class="num">${L.load(x.best)}</span><small class="mute">day ${x.best.day}</small></div>`).join('')}</div></section>` : '')(Object.values(L.history(mine(), 31)).sort((a, b) => a.name.localeCompare(b.name)))}
      <section><h2>How scoring works</h2><ul><li>Done and logged before midnight: ${L.PTS.ok} points per task.</li><li>Done but logged later: ${L.PTS.late} points. You can still pass, but no longer win.</li><li>Not done or never logged: ${sgn(L.PTS.miss)} points. You can’t pass while something is missing.</li><li>Anything logged on time is locked after midnight. You can catch up until 24 hours after day 30.</li><li>Everyone who logs everything on time for all 30 days wins.</li></ul></section></main>`;
  },
  group() {
    const g = S.group, own = g.owner === S.me.uid;
    const rows = S.members.map(m => ({ ...m, s: L.summary(g, S.days[m.uid], now()) })).sort((a, b) => b.s.points - a.s.points || a.name.localeCompare(b.name));
    const d = Math.min(Math.max(today, 1), 30);
    return `<main style="padding-top:calc(24px + env(safe-area-inset-top))"><div><h1>${esc(g.name)}</h1><p class="mute">${today === 0 ? 'Starts ' + dateOf(1) : today > 30 ? 'The challenge is over' : `Day ${today} of 30`}</p></div>
      ${today > 30 ? `<div class="banner"><h2>${winners(rows)}</h2>${L.closed(g, now()) ? '' : '<p>You can still catch up until 24 hours after day 30.</p>'}</div>` : ''}
      <section aria-label="Standings"><div>${rows.map((m, i) => { const pos = rows.findIndex(r => r.s.points === m.s.points) + 1, st = states(S.days[m.uid] || {}, d); return `<button class="person" data-a="person" data-v="${esc(m.uid)}"><span class="num">${pos}</span><b>${esc(m.name)}${m.uid === S.me.uid && m.name !== 'You' ? ' (you)' : ''}</b><span class="num">${m.s.points}</span><span class="row">${pips(st)}<span class="sm ${{ win: 'ok', pass: 'late', gap: 'late', fail: 'miss' }[m.s.level]}">${esc(m.s.label)}</span></span></button>`; }).join('')}</div><p class="mute sm">The blocks are the six tasks for ${today > 30 ? 'day 30' : 'today'}. Tap someone to take a look or cheer them on.</p></section>
      <section><h2>Messages</h2><div class="feed">${S.feed.length ? S.feed.slice(-30).map(f => `<div><p><b>${esc(nameOf(f.uid))}${f.to ? ' to ' + esc(nameOf(f.to)) : ''}</b></p><p>${esc(f.text)} <span class="sm mute">${when(f.at)}</span></p>${f.uid === S.me.uid ? `<button data-a="unsay" data-v="${esc(f.id)}" aria-label="Delete message" class="x">${ico(I.x)}</button>` : ''}</div>`).join('') : '<p class="mute">No messages yet. Set the tone!</p>'}</div>
      <form class="say" data-f="say"><input id="say" maxlength="500" placeholder="Message to the group" aria-label="Message to the group" value="${esc(say)}" autocomplete="off" enterkeyhint="send"><button>Send</button></form></section>
      <section><h2>Invite friends</h2>${g.open ? `<p>Share the link or pass on the code <b>${esc(g.id)}</b>.</p><button class="main" data-a="share">Share invite</button>` : '<p class="mute">The group is closed to new members.</p>'}${own ? `<button class="link" data-a="open">${g.open ? 'Close the group to new members' : 'Reopen the group'}</button>` : ''}</section></main>`;
  },
  me() {
    return `<main style="padding-top:calc(24px + env(safe-area-inset-top))"><div><h1>${esc(S.me.name)}</h1><p class="mute">${esc(S.demo ? 'Demo with sample data' : S.me.email)}</p></div>
      ${pushBlock()}
      <section><h2>Your workouts</h2>${S.routines?.length ? `<div>${S.routines.map(r => `<div class="tr"><div><b>${esc(r.name)}</b><p class="sm mute">${esc(r.ex.map(x => x.name).join(', '))}</p></div><button class="x" data-a="rdrop" data-v="${esc(r.id)}" aria-label="Delete ${esc(r.name)}">${ico(I.x)}</button></div>`).join('')}</div>` : '<p class="mute">None yet. Log a workout with exercises and tap "Save as my workout".</p>'}</section>
      <section><h2>Calendar reminder</h2><p>Prefer your calendar? You’ll get a reminder every evening at 21:30, even if you’re already done.</p><button data-a="ics">Add to my calendar</button></section>
      <section><h2>App on your Home Screen</h2><p>iPhone: open this page in Safari, tap Share and choose "Add to Home Screen". Android: choose "Install app" in the Chrome menu.</p></section>
      <section><h2>Your photos</h2><p>Your group can see that you took a photo, but only sees the photo itself if you share it. You choose per photo and can always undo it. Photos you don’t share are only on this device and are gone if you delete the app or browser data, so keep them in your photo library too.</p></section>
      <form data-f="rename"><label for="nm">Name in the group<input id="nm" maxlength="40" required value="${esc(S.me.name)}"></label><button>Save name</button></form>
      ${S.groups?.length > 1 ? `<section><h2>Your groups</h2><div class="chips">${S.groups.map(x => `<button data-a="switch" data-v="${esc(x)}" aria-pressed="${x === S.group.id}">${esc(x === S.group.id ? S.group.name : x)}</button>`).join('')}</div></section>` : ''}
      <section>${S.demo ? '<button data-a="reset">Reset the demo</button>' : '<button data-a="start">Start or join another group</button><button data-a="out">Log out</button><button class="bad" data-a="leave">Leave this group</button>'}</section></main>`;
  },
};
function headline(day, st, n) {
  const open = Object.values(st).filter(x => x === 'open').length, miss = Object.values(st).filter(x => x === 'miss').length;
  if (today === 0) return 'Almost time.';
  if (day < today) return n === 6 ? `Day ${day} done.` : `Day ${day} is missing ${miss}.`;
  return n === 6 ? 'Locked in.' : open === 6 ? 'Lock in.' : open ? `${open} to go.` : 'Back at it tomorrow.';
}
const winners = rows => { const w = rows.filter(r => r.s.level === 'win').map(r => esc(r.name)); return !w.length ? 'Nobody had everything on time, so no winner' : w.length === 1 ? w[0] + ' wins!' : w.slice(0, -1).join(', ') + ' and ' + w.at(-1) + ' win!'; };
const endText = s => ({ win: '30 days, everything done and everything logged on time. Hats off.', pass: 'You did everything. Just not all logged on time, so no win this time.', gap: 'Something is still open. Log it within 24 hours after day 30 and you still pass.', fail: 'Not everything worked out, but you did show up for 30 days.' }[s.level]);
const when = t => { const d = new Date(t), same = d.toDateString() === new Date().toDateString(); return d.toLocaleString('en-GB', same ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
function clock(day) {
  if (day !== today || today > 30) return day < today ? 'This day is over' : '';
  if (Object.values(states(mine(), day)).every(x => x === 'ok')) return 'Everything logged on time';
  const m = Math.max(0, Math.floor((S.group.bounds[day] - now()) / 6e4)); return `${m >= 60 ? Math.floor(m / 60) + ' hr ' : ''}${m % 60} min left to log`;
}
function taskRow(t, day, s) {
  const e = entry(day, t.k), on = s === 'ok' || s === 'late', lock = L.locked(S.group, e, day, now());
  const tag = s === 'open' || s === 'ok' ? '' : `<span class="tag ${s}">${TAG[s] || ''}</span>`;
  const ml = e?.data?.ml || 0, drop = ['food', 'read'].includes(t.k) && !lock && day <= today, shown = drop && openRow === t.k, G = S.group.goals.pages, fd = e?.data || {}, alc = t.k === 'alcohol' && !lock && day <= today;
  return `<div class="task${alc && s === 'open' || alc && s === 'miss' && fd.none !== false ? ' split' : ''}"><button id="t-${t.k}" data-a="task" data-v="${t.k}" ${drop ? `aria-expanded="${shown}" aria-controls="${t.k}"` : alc ? `aria-pressed="${on}"` : ''} ${day > today ? 'disabled' : ''}><span class="disc ${on ? 'on' : s}">${on ? ico(I.check) : s === 'miss' ? ico(I.x) : ''}</span><span><b>${t.name}</b><small>${esc(describe(t.k, e) || goalText(t.k))}</small></span>${tag || (drop ? `<span class="chev">${ico('M6 9l6 6 6-6')}</span>` : '')}</button>
    ${alc && !on && fd.none !== false ? '<button class="link sm" data-a="drank">Had a drink</button>' : ''}
    ${shown && t.k === 'read' ? `<div class="checks" id="read"><div class="pp" role="group" aria-label="Number of pages">${[G, G + 5, G + 10, G + 20].map((v, i) => `<button id="p-${i}" data-a="pages" data-v="${v}" aria-pressed="${fd.pages === v}">${v}</button>`).join('')}</div><button class="link sm" id="p-more" data-a="readmore">Other amount, book or note</button></div>` : ''}
    ${shown && t.k === 'food' ? `<div class="checks" id="food">${[['cheat', 'No cheat meal', ''], ['upf', 'Nothing ultra-processed', 'No frozen pizza, chocolate, crisps, biscuits, sweets, soft drinks or fast food']].map(([k, a, b]) => `<button id="c-${k}" role="checkbox" aria-checked="${!!fd[k]}" data-a="check" data-v="${k}"><i>${fd[k] ? ico(I.check) : ''}</i><span>${a}${b ? `<small>${b}</small>` : ''}</span></button>`).join('')}<button class="link sm" id="c-no" data-a="check" data-v="no">${fd.no ? 'Made it after all? Tick the boxes above' : 'Didn’t make it today'}</button></div>` : ''}
    ${t.k === 'water' && day <= today && !on && !lock ? `<div class="quick"><div class="bar"><i style="width:${Math.min(100, ml / S.group.goals.water * 100)}%"></i></div>${[250, 500, 750].map(v => `<button data-a="sip" data-v="${v}">+${v} ml</button>`).join('')}</div>` : ''}</div>`;
}

function welcome() {
  const up = authMode === 'up', inv = ls.get('dh-invite');
  return `<header><p>Dertig Hard</p><h1>30 days.<br>No excuses.</h1>${barbell({ workout: 'ok', food: 'ok', alcohol: 'ok', water: 'ok', read: 'ok', photo: 'ok' })}<p>Six tasks a day, together with your friends.</p></header><main>
    ${inv ? `<div class="banner"><b>You’ve been invited to a group</b><p>Create an account or log in to join right away.</p></div>` : ''}
    <form data-f="auth"><h2>${up ? 'Create your account' : 'Log in'}</h2>
    ${up ? '<label for="an">Your name<input id="an" required maxlength="40" autocomplete="given-name"></label>' : ''}
    <label for="ae">Email address<input id="ae" type="email" required autocomplete="email"></label>
    <label for="ap">Password<input id="ap" type="password" required minlength="6" autocomplete="${up ? 'new' : 'current'}-password"></label>
    <button class="main">${up ? 'Create account' : 'Log in'}</button></form>
    <div><button class="link" data-a="mode">${up ? 'I already have an account' : 'I don’t have an account yet'}</button>${up ? '' : '<br><button class="link" data-a="forgot">Forgot password</button>'}</div></main>`;
}
let choosing = false, openRow = '';
function start() {
  const t = new Date(now() + 864e5), v = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, G = L.GOALS;
  return `<main style="padding-top:calc(24px + env(safe-area-inset-top))"><div><h1>Hi ${esc(S.me.name)}</h1><p class="mute">Join a group or start your own.</p></div>
    <form data-f="join"><h2>Join</h2><label for="jc">Group code<input id="jc" required minlength="8" maxlength="8" autocapitalize="characters" autocomplete="off" value="${esc(ls.get('dh-invite') || '')}"></label><button class="main">Join</button></form>
    <form data-f="create"><h2>Start a group</h2><label for="gn">Group name<input id="gn" required maxlength="40"></label><label for="gd">First day<input id="gd" type="date" required value="${v}"></label>
    <div class="two"><label for="gm">Workout (min)<input id="gm" type="number" inputmode="numeric" min="1" max="300" required value="${G.minutes}"></label><label for="gp">Pages<input id="gp" type="number" inputmode="numeric" min="1" max="500" required value="${G.pages}"></label></div>
    <label for="gw">Water (ml)<input id="gw" type="number" inputmode="numeric" min="500" max="5000" step="50" required value="${G.water}"></label><p class="sm mute">The start date and goals are fixed after this, to keep it fair for everyone.</p><button class="main">Start the group</button></form>
    ${S.group ? '<button data-a="nostart">Back</button>' : '<button data-a="out">Log out</button>'}</main>`;
}

function render() {
  const nav = $('#nav'), foc = document.activeElement?.id, a = document.activeElement, sel = foc === 'say' ? a.selectionStart : null;
  const typing = {}; app.querySelectorAll('input').forEach(i => { if (i.id !== 'say' && i.value !== i.defaultValue) typing[i.id] = i.value; });
  const ready = S.group && S.me && !S.loading;
  if (S.group) today = L.dayOf(S.group, now());
  nav.hidden = !ready || choosing;
  app.innerHTML = S.loading ? '<p class="wait">Loading</p>' : !S.me ? welcome() : !S.group || choosing ? start() : V[tab]();
  for (const id in typing) { const i = document.getElementById(id); if (i) i.value = typing[id]; }
  if (ready) { nav.innerHTML = [['today', 'Today', I.today], ['days', 'Overview', I.cal], ['group', 'Group', I.group], ['me', 'Me', I.me]].map(([k, t, p]) => `<button data-a="tab" data-v="${k}" ${k === tab ? 'aria-current="page"' : ''}>${ico(p)}${t}</button>`).join(''); loadPhotos(); }
  const el = foc && document.getElementById(foc);
  if (el && app.contains(el)) { el.focus({ preventScroll: true }); if (sel != null) el.setSelectionRange(sel, sel); }
}

// ---------- Invulscherm ----------
const dkey = () => `dh-draft/${S.me.uid}/${S.group.id}/${F.day}/${F.k}`;
const lastOf = (k, day) => { for (let d = day - 1; d > 0; d--) if (entry(d, k)?.data) return entry(d, k).data; };
const copy = o => JSON.parse(JSON.stringify(o));
function openTask(k, day) {
  const e = entry(day, k);
  if (L.locked(S.group, e, day, now()) || (L.closed(S.group, now()))) return showLog(k, day, e);
  F = { k, day }; F.d = ls.get(dkey()) || copy(e?.data || {});
  if (k === 'read' && !F.d.book) F.d.book = lastOf('read', day)?.book || '';
  drawForm(); showSheet();
}
function showSheet() { if (!sheet.open) sheet.showModal(); sheet.querySelector('.sb').scrollTop = 0; }
const frame = (title, body, foot) => `<div class="sh"><h2 id="sheet-title" tabindex="-1" autofocus>${title}</h2><button class="x" data-a="close" aria-label="Close">${ico(I.x)}</button></div><div class="sb">${body}</div>${foot ? `<div class="sf">${foot}</div>` : ''}`;
function showLog(k, day, e) {
  const t = L.TASKS.find(x => x.k === k), s = L.status(S.group, e, day, now());
  sheet.innerHTML = frame(t.name, `<p class="mute">Day ${day}, ${dateOf(day)}</p>${k === 'photo' && photos[day] ? `<img class="photo" src="${photos[day]}" alt="Photo from day ${day}">` : ''}${logRow(t, e, s)}${k === 'photo' ? shareBox(day) : ''}<p class="mute sm">This is locked and can no longer be changed.${k === 'photo' && e?.done ? ' You can still share or unshare it.' : ''}</p>`); showSheet(); if (k === 'photo') fillShare(day);
}
function logRow(t, e, s) {
  const d = e?.data || {}, lines = [];
  if (e) {
    lines.push(describe(t.k, e));
    (d.ex || []).forEach(x => x.name && lines.push(`${x.name}: ${x.sets.filter(q => q.reps).map(q => `${q.reps}${q.kg ? ' × ' + q.kg + ' kg' : ''}`).join(', ')}`));
    if (d.effort) lines.push(`Effort ${d.effort} of 5`);
    if (d.note) lines.push(d.note);
  }
  return `<div class="log"><div class="hd"><b>${t.name}</b><span class="tag ${s}">${TAG[s] || ''}</span></div><p>${esc(lines.join('\n') || 'Nothing logged yet')}</p>${e ? `<p class="sm mute">Logged ${when(e.at)}</p>` : ''}</div>`;
}
const inp = (id, f, lab, val, x = '') => `<label for="${id}">${lab}<input id="${id}" data-k="${f}" value="${esc(val)}" ${x}></label>`;
const num = 'type="number" inputmode="numeric" min="0"', dec = 'type="number" inputmode="decimal" min="0" step="any"';
const seg = (f, lab, opts, v, hint = '') => `<div class="field" role="group" aria-label="${lab}"><span class="lab">${lab}</span>${hint ? `<span class="sm mute" style="font-weight:500">${hint}</span>` : ''}<div class="${opts.length > 5 ? 'chips' : 'seg'}">${opts.map(([x, t]) => `<button type="button" data-a="set" data-k="${f}" data-v='${JSON.stringify(x)}' aria-pressed="${x === v}">${t}</button>`).join('')}</div></div>`;
const area = (id, f, lab, v, ph = '') => `<label for="${id}">${lab}<textarea id="${id}" data-k="${f}" maxlength="1000" placeholder="${ph}">${esc(v)}</textarea></label>`;
const same = x => [x, x];
// Regel onder de oefening: vorige keer, of een nieuw record zodra je erboven zit.
function lastText(x, hist) {
  const h = hist[L.norm(x.name)]; if (!h) return '';
  const r = L.records([x], hist)[0];
  return r ? `<b class="rec">New record: ${L.load(r)}</b> (was ${L.load(r.was)})` : `Last time: ${esc(L.setsText(h.sets))}`;
}
const lastSets = (name, hist, or) => copy(hist[L.norm(name)]?.sets || or || [{ reps: null, kg: null }]);
const FORM = {
  workout(d, g, day) {
    const prev = lastOf('workout', day), hist = L.history(mine(), day), ex = d.ex || [], rs = S.routines || [];
    const often = Object.values(hist).filter(h => !ex.some(x => L.norm(x.name) === L.norm(h.name))).sort((a, b) => b.count - a.count || b.day - a.day).slice(0, 5);
    return `${(!ex.length || d.fresh) && (rs.length || prev) ? `<div class="field" role="group" aria-label="Quick start"><span class="lab">Quick start</span><div class="chips">${rs.map(r => `<button type="button" data-a="routine" data-v="${esc(r.id)}" aria-pressed="${d.fresh === r.id}">${esc(r.name)}</button>`).join('')}${prev ? `<button type="button" data-a="prev" aria-pressed="${d.fresh === 'prev'}">Last: ${esc(prev.routine || prev.type)}</button>` : ''}</div></div>` : ''}
    ${seg('type', 'What did you do?', ['Strength', 'Running', 'Cycling', 'Swimming', 'HIIT', 'CrossFit', 'Yoga', 'Pilates', 'Walking', 'Team sport', 'Other'].map(same), d.type)}
    ${inp('f-min', 'minutes', 'How long? (minutes)', d.minutes, num)}<div class="chips">${[60, 75, 90].map(m => `<button type="button" data-a="set" data-k="minutes" data-v="${m}" aria-pressed="${d.minutes === m}">${m} min</button>`).join('')}</div>
    ${seg('place', 'Where?', ['Indoors', 'Outdoors'].map(same), d.place)}
    ${['Running', 'Cycling', 'Swimming', 'Walking'].includes(d.type) ? inp('f-km', 'km', 'Distance (km)', d.km, dec) : ''}
    <div class="field"><span class="lab">Exercises</span>${(d.ex || []).map((x, i) => `<div class="ex"><div class="hd"><input id="ex${i}" data-k="ex.${i}.name" value="${esc(x.name)}" placeholder="Exercise name" aria-label="Exercise ${i + 1}" list="exl"><button type="button" class="x" data-a="exdel" data-v="${i}" aria-label="Delete exercise">${ico(I.x)}</button></div><p class="sm mute" id="last${i}">${lastText(x, hist)}</p>${x.sets.length ? '<div class="set cap" aria-hidden="true"><span></span><span>Reps</span><span>Weight</span></div>' : ''}${x.sets.map((q, j) => `<div class="set"><span class="sm mute">Set ${j + 1}</span><span class="unit" data-u="reps"><input id="r${i}-${j}" data-k="ex.${i}.sets.${j}.reps" ${num} value="${esc(q.reps)}" placeholder="0" aria-label="Reps set ${j + 1}"></span><span class="unit" data-u="kg"><input id="w${i}-${j}" data-k="ex.${i}.sets.${j}.kg" ${dec} value="${esc(q.kg)}" placeholder="0" aria-label="Weight in kilos set ${j + 1}"></span><button type="button" class="x" data-a="setdel" data-v="${i}.${j}" aria-label="Delete set">${ico(I.x)}</button></div>`).join('')}<button type="button" class="add" data-a="setadd" data-v="${i}">Add set</button></div>`).join('')}${often.length ? `<div class="chips">${often.map(h => `<button type="button" data-a="exquick" data-v="${esc(h.name)}">${esc(h.name)}</button>`).join('')}</div>` : ''}<button type="button" data-a="exadd">Add exercise</button>${ex.length ? (F.naming ? `<form class="say" data-f="routine"><input id="rn" required maxlength="30" autocomplete="off" aria-label="Name of your workout" placeholder="For example Push" value="${esc(d.routine)}"><button>Save</button></form>` : '<button type="button" class="link" data-a="rname">Save as my workout</button>') : ''}<datalist id="exl">${[...new Set([...Object.values(hist).map(h => h.name), 'Squat', 'Deadlift', 'Bench press', 'Overhead press', 'Barbell row', 'Pull-up', 'Push-up', 'Lat pulldown', 'Leg press', 'Lunge', 'Hip thrust', 'Dip', 'Biceps curl', 'Plank'])].map(x => `<option value="${esc(x)}">`).join('')}</datalist></div>
    ${seg('effort', 'How hard was it?', [1, 2, 3, 4, 5].map(same), d.effort, '1 is easy, 5 is all out')}
    ${area('f-note', 'note', 'Note', d.note, 'How did it go?')}`;
  },
  water: (d, g) => `<div class="num big">${L.litre(d.ml || 0)}</div><div class="bar"><i style="width:${Math.min(100, (d.ml || 0) / g.water * 100)}%"></i></div><div class="chips">${[200, 250, 330, 500, 750, 1000].map(v => `<button type="button" data-a="pour" data-v="${v}">+${v} ml</button>`).join('')}</div><button type="button" data-a="pour" data-v="-250">Remove 250 ml</button>${inp('f-ml', 'ml', 'Or enter your total (ml)', d.ml, num)}<p class="mute sm">Spread it over the day, not all at once.</p>`,
  read: d => `${inp('f-bk', 'book', 'What are you reading? (optional)', d.book, 'maxlength="120"')}${inp('f-pg', 'pages', 'How many pages today?', d.pages, num)}${area('f-rn', 'note', 'What stuck with you?', d.note)}`,
  photo: (d, g, day) => `${photos[day] ? `<img class="photo" src="${photos[day]}" alt="Photo from day ${day}">` : ''}<label class="pick">${photos[day] ? 'Choose another photo' : 'Take or choose a photo'}<input type="file" id="f-photo" accept="image/*"></label>${shareBox(day, d.has) || '<p class="mute sm">Your photo is just for you at first. After that you can choose to share it with the group.</p>'}`,
};
function drawForm() {
  const t = L.TASKS.find(x => x.k === F.k), top = sheet.querySelector('.sb')?.scrollTop || 0;
  sheet.innerHTML = frame(t.name, `<p class="mute">Day ${F.day}, ${dateOf(F.day)}. ${goalText(F.k)}.</p>` + FORM[F.k](F.d, S.group.goals, F.day), F.k === 'photo' ? '' : '<p id="hint" class="sm"></p><button class="main" data-a="save">Save</button>');
  sheet.querySelector('.sb').scrollTop = top; hint();
  if (F.k === 'photo') fillShare(F.day);
}
function hint() {
  const h = $('#hint'); if (!h) return;
  const m = L.missing(F.k, F.d, S.group.goals), late = F.day < L.dayOf(S.group, now());
  const p = L.failed(F.k, F.d) ? L.PTS.miss : late ? L.PTS.late : L.PTS.ok;
  h.textContent = m ? (L.failed(F.k, F.d) ? `Honestly logged: ${sgn(p)} points` : m + '. You can also save your progress so far.') : `Done: ${sgn(p)} points${late ? ', because it’s logged late' : ''}`;
}
function setPath(o, p, v) { const a = p.split('.'), l = a.pop(); a.reduce((x, k) => x[k], o)[l] = v; }
function touchEx() { delete F.d.fresh; touch(true); }
function touch(redraw) { ls.set(dkey(), F.d); redraw ? drawForm() : hint(); }
async function saveTask(k, day, d) {
  const was = states(mine(), day), wasAll = Object.values(was).every(x => x === 'ok' || x === 'late');
  d = copy(d); delete d.fresh; if (d.ex) d.ex = d.ex.filter(x => x.name || x.sets.some(q => q.reps));
  const done = !L.missing(k, d, S.group.goals), e = { done, failed: L.failed(k, d), data: d };
  const p = store.saveTask(day, k, e); p.catch(x => { console.error(x); toast(errText(x)); });
  const n = L.TASKS.filter(t => t.k === k ? done : ['ok', 'late'].includes(was[t.k])).length;
  if (n === 6 && !wasAll && tab === 'today' && k !== 'photo') scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  toast(n === 6 && !wasAll ? 'Day complete. Locked in.' : done ? 'Logged' : e.failed ? 'Honestly logged' : 'Saved, not complete yet');
}
function closeSheet() { F = null; if (sheet.open) sheet.close(); }
sheet.addEventListener('close', () => { F = null; });
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });

function person(uid, day) {
  const m = S.members.find(x => x.uid === uid); if (!m) return;
  const days = S.days[uid] || {}, d = day || Math.min(Math.max(today, 1), 30), st = states(days, d), s = L.summary(S.group, days, now()), self = uid === S.me.uid;
  sheet.innerHTML = frame(esc(m.name), `<p>${s.points} points. ${esc(s.label)}.</p>
    ${self ? '' : `<div class="field"><span class="lab">Cheer on</span><div class="chips">${['Nice work!', 'Come on, you can do this!', 'Don’t forget to log', 'Respect!'].map(t => `<button data-a="cheer" data-v="${esc(uid)}" data-t="${esc(t)}">${t}</button>`).join('')}</div></div>`}
    ${today ? `<div><h3>Day ${d}, ${dateOf(d, { day: 'numeric', month: 'long' })}</h3>${L.TASKS.map(t => logRow(t, days[d]?.[t.k], st[t.k])).join('')}${days[d]?.photo?.done ? `<div id="pp" data-v="${esc(uid + d)}"></div>` : ''}</div><div class="field"><h3>All days</h3>${calendar(days, 'pday').replaceAll('data-a="pday"', `data-a="pday" data-u="${esc(uid)}"`)}</div>` : ''}
    ${!self && S.group.owner === S.me.uid ? `<button class="bad" data-a="kick" data-v="${esc(uid)}">Remove from the group</button>` : ''}`); showSheet(); if ($('#pp')) fillPersonPhoto(uid, d);
}
function ask(title, text, yes, fn, no = 'Cancel') { sheet.innerHTML = frame(title, `<p>${text}</p>`, `<button class="main" data-a="yes">${yes}</button><button data-a="close">${no}</button>`); ask.fn = fn; showSheet(); }

// ---------- Acties ----------
const A = {
  tab(v) { openRow = ''; tab = v; view = null; render(); scrollTo(0, 0); },
  day(v) { openRow = ''; view = v ? +v : null; if (view === today) view = null; tab = 'today'; render(); scrollTo(0, 0); },
  task(v) {
    const day = view || Math.min(today, 30);
    if ((v === 'food' || v === 'read') && !L.locked(S.group, entry(day, v), day, now())) { openRow = openRow === v ? '' : v; return render(); }
    // Een tik is afvinken, nog een tik is ongedaan maken.
    if (v === 'alcohol' && !L.locked(S.group, entry(day, v), day, now())) return void saveTask(v, day, entry(day, v)?.done ? {} : { none: true });
    openTask(v, day);
  },
  // Kies het aantal pagina's = klaar. Het boek van de vorige keer gaat vanzelf mee.
  pages(v) {
    const day = view || Math.min(today, 30), o = entry(day, 'read')?.data || {}, off = o.pages === +v;
    openRow = ''; ls.set(`dh-draft/${S.me.uid}/${S.group.id}/${day}/read`, null);
    saveTask('read', day, { ...o, book: o.book ?? (lastOf('read', day)?.book || ''), pages: off ? null : +v });
  },
  readmore() { openRow = ''; render(); openTask('read', view || Math.min(today, 30)); },
  drank() { saveTask('alcohol', view || Math.min(today, 30), { none: false }); },
  // Elke tik slaat meteen op. Beide checks aan = klaar, dan klapt het menu dicht.
  check(v) {
    const day = view || Math.min(today, 30), o = entry(day, 'food')?.data || {};
    if (v === 'no' && o.no) return;
    const d = v === 'no' ? { no: true } : { cheat: !!o.cheat, upf: !!o.upf, [v]: !o[v] };
    if (d.no || (d.cheat && d.upf)) openRow = '';
    saveTask('food', day, d);
  },
  sip(v) { const day = view || Math.min(today, 30), ml = entry(day, 'water')?.data?.ml || 0; ls.set(`dh-draft/${S.me.uid}/${S.group.id}/${day}/water`, null); saveTask('water', day, { ml: ml + +v }); },
  pour(v) { F.d.ml = Math.max(0, (+F.d.ml || 0) + +v); touch(true); },
  set(v, el) { const x = JSON.parse(v), k = el.dataset.k; F.d[k] = F.d[k] === x ? null : x; touch(true); },
  prev() { const p = copy(lastOf('workout', F.day)); F.d = { ...p, effort: null, note: F.d.note || '', fresh: 'prev' }; touch(true); },
  // Eigen training: jouw oefeningen, met de gewichten van de laatste keer dat je ze deed.
  routine(v) {
    const r = S.routines.find(x => x.id === v), hist = L.history(mine(), F.day); if (!r) return;
    F.d = { ...F.d, type: r.type, minutes: F.d.minutes || r.minutes, place: F.d.place || r.place, routine: r.name, fresh: v, ex: r.ex.map(x => ({ name: x.name, sets: lastSets(x.name, hist, x.sets) })) }; touch(true);
  },
  exquick(v) { (F.d.ex ??= []).push({ name: v, sets: lastSets(v, L.history(mine(), F.day)) }); touchEx(); },
  rname() { if (!F.d.ex.some(x => x.name.trim())) return toast('Add an exercise first'); F.naming = true; drawForm(); $('#rn').focus(); },
  rdrop: v => ask('Delete workout?', `${esc(S.routines.find(r => r.id === v)?.name)} will be removed from your workouts. Your logs stay.`, 'Delete', () => run(store.dropRoutine(v), 'Deleted')),
  exadd() { (F.d.ex ??= []).push({ name: '', sets: [{ reps: null, kg: null }] }); touchEx(); $(`#ex${F.d.ex.length - 1}`).focus(); },
  exdel(v) { F.d.ex.splice(+v, 1); touchEx(); },
  setadd(v) { const s = F.d.ex[+v].sets; s.push({ ...(s.at(-1) || { reps: null, kg: null }) }); touchEx(); },
  setdel(v) { const [i, j] = v.split('.'); F.d.ex[i].sets.splice(+j, 1); touchEx(); },
  save() {
    const { k, day, d } = F, hist = k === 'workout' && L.history(mine(), day), key = r => L.norm(r.name) + r.kg + '/' + r.reps;
    const had = hist ? L.records(entry(day, k)?.data?.ex, hist).map(key) : [], rec = hist ? L.records(d.ex, hist).filter(r => !had.includes(key(r))) : [];
    ls.set(dkey(), null); closeSheet(); saveTask(k, day, d);
    if (rec.length) ask(rec.length > 1 ? 'New records.' : 'New record.', `<span class="recs">${rec.map(r => `<span><b>${esc(r.name)}</b><span class="num">${L.load(r)}</span><small>was ${L.load(r.was)}</small></span>`).join('')}</span>`, 'Share with the group', () => run(store.say(`New record! ${rec.map(r => `${r.name} ${L.load(r)}, was ${L.load(r.was)}`).join('. ')}`.slice(0, 500)), 'Shared with the group'), 'Keep it to myself');
  },
  close: closeSheet,
  async share1(v, el) {
    const day = +el.dataset.d; const same = el.getAttribute('aria-pressed') === 'true';
    if (same) { closeSheet(); return toast(v ? 'Photo is shared with the group' : 'Photo saved, just for you'); }
    let ok;
    document.querySelectorAll('#share button').forEach(b => b.disabled = true);
    if (v) ok = await run((async () => { let b = await shrink(blobs[day], 1000, .72); if (b.size > 6e5) b = await shrink(b, 800, .6); await store.sharePhoto(day, b); })(), 'Photo shared with the group');
    else ok = await run(store.unsharePhoto(day), 'Your group can no longer see this photo');
    // Gelukt: terug naar de lijst. Mislukt: blijf hier, zodat je het opnieuw kunt proberen.
    if ($('#share')?.dataset.d !== String(day)) return;
    if (ok) closeSheet(); else fillShare(day);
  },
  yes() { const f = ask.fn; closeSheet(); f(); },
  person: v => person(v), pday: (v, el) => person(el.dataset.u, +v),
  cheer(v, el) { closeSheet(); run(store.say(el.dataset.t, v), 'Sent'); },
  unsay: v => run(store.unsay(v)),
  kick: v => ask('Remove from the group?', `${esc(nameOf(v))} will no longer see the group. Close the group too, otherwise they can come back with the code.`, 'Remove', () => run(store.removeMember(v))),
  open: () => run(store.setOpen(!S.group.open)),
  async share() {
    const url = S.demo ? '' : location.href.split('#')[0] + '#join-' + S.group.id, text = `Join ${S.group.name}: 30 days hard. Code: ${S.group.id}`;
    if (S.demo) return toast('You can’t invite anyone in the demo');
    try { if (navigator.share) return await navigator.share({ title: 'Dertig Hard', text, url }); await navigator.clipboard.writeText(text + '\n' + url); toast('Invite copied'); } catch (e) { if (e.name !== 'AbortError') toast('Copying didn’t work, pass on the code instead'); }
  },
  ics() {
    if (S.demo) return toast('This works once the app is live');
    const p = n => String(n).padStart(2, '0'), f = t => { const d = new Date(t); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`; }, a = f(S.group.bounds[0]);
    const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dertig Hard//EN', 'BEGIN:VEVENT', `UID:${S.group.id}@dertig-hard`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${a}T213000`, `DTEND:${a}T214500`, 'RRULE:FREQ=DAILY;COUNT=30', 'SUMMARY:Dertig Hard: log your day', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Log your day before midnight', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
    const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([txt], { type: 'text/calendar' })); l.download = 'dertig-hard.ics'; l.click();
  },
  mode() { authMode = authMode === 'up' ? 'in' : 'up'; render(); },
  forgot() { const e = $('#ae'); if (!e.value || !e.checkValidity()) return toast('Enter your email address first'); run(store.resetPassword(e.value), 'Check your email for a password reset link'); },
  nopush() { ls.set('dh-nopush', 1); render(); },
  async pushon() {
    if (pushState() === 'later') return toast(S.demo ? 'This works once the app is live' : 'Notifications aren’t set up yet');
    // De vraag om toestemming moet direct uit de tik komen, anders weigert iOS.
    if (await Notification.requestPermission() !== 'granted') { render(); return toast('We can’t send you anything without permission'); }
    const ok = await run((async () => {
      const reg = await navigator.serviceWorker.ready, k = atob(window.PUSH_KEY.replace(/-/g, '+').replace(/_/g, '/'));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(k, c => c.charCodeAt(0)) });
      await store.savePush(await pushId(sub), JSON.stringify(sub)); ls.set('dh-push', S.me.uid); pushOn = true;
      await reg.showNotification('Notifications are on', { body: 'You’ll hear from us if something is still open.', icon: 'icons/192.png', tag: 'dertig' });
    })()); if (ok) render();
  },
  async pushoff() { await run(pushOff(), 'Notifications are off'); render(); },
  out: () => run((async () => { if (pushOn) await pushOff().catch(console.warn); await store.signOut(); })()), start() { choosing = true; render(); scrollTo(0, 0); }, nostart() { choosing = false; render(); },
  switch(v) { view = null; run(store.switchGroup(v)); },
  leave: () => ask('Leave group?', 'Your logs and messages in this group will be deleted. You can’t undo this.', 'Leave group', () => run(store.leave(), 'You’ve left the group')),
  reset() { for (const d in photos) delete photos[d]; run(store.reset(), 'Demo reset'); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v, b); });
document.addEventListener('input', e => {
  const t = e.target; if (t.id === 'say') say = t.value;
  if (!F || !t.dataset.k) return;
  setPath(F.d, t.dataset.k, t.type === 'number' ? (t.value === '' ? null : +t.value) : t.value);
  if (t.dataset.k.startsWith('ex.')) { delete F.d.fresh; const i = +t.dataset.k.split('.')[1], el = $('#last' + i); if (el) el.innerHTML = lastText(F.d.ex[i], L.history(mine(), F.day)); }
  touch();
});
// Bekende oefening ingetypt en nog geen sets ingevuld: neem de vorige keer over.
// Even wachten, zodat een tik op een ander veld of een knop eerst aankomt.
document.addEventListener('change', e => {
  const m = F && /^ex\.(\d+)\.name$/.exec(e.target.dataset?.k || ''), at = F; if (!m) return;
  setTimeout(() => {
    const x = F === at && F.d.ex?.[+m[1]]; if (!x || x.sets.some(q => q.reps || q.kg)) return;
    const h = L.history(mine(), F.day)[L.norm(x.name)]; if (!h) return;
    x.sets = copy(h.sets); const id = document.activeElement?.id; touch(true); if (id && sheet.contains(document.getElementById(id))) document.getElementById(id).focus();
  }, 300);
});
document.addEventListener('change', async e => {
  if (e.target.id !== 'f-photo' || !e.target.files[0]) return;
  const day = F.day;
  try { await putPhoto(day, await shrink(e.target.files[0])); // Een nieuwe foto is altijd weer prive, ook als de vorige gedeeld was.
    if (entry(day, 'photo')?.done) store.unsharePhoto(day).catch(x => toast(errText(x)));
    await saveTask('photo', day, { has: true }); if (F?.k === 'photo' && F.day === day) { F.d = { has: true }; drawForm(); } }
  catch (x) { console.error(x); toast('This photo doesn’t work. Try another one.'); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.dataset.f, v = id => document.getElementById(id).value.trim(), b = e.target.querySelector('button.main');
  if (b) b.disabled = true;
  if (f === 'routine' && v('rn') && F) {
    const name = v('rn'), old = S.routines.find(r => L.norm(r.name) === L.norm(name)), d = copy(F.d);
    F.d.routine = name; F.naming = false; touch(true);
    store.saveRoutine(old?.id || 'r' + Date.now().toString(36), { name, type: d.type || 'Strength', minutes: d.minutes || null, place: d.place || null, ex: d.ex.filter(x => x.name.trim()).map(x => ({ name: x.name.trim(), sets: x.sets })) }).catch(x => toast(errText(x)));
    toast(old ? `${name} is updated` : `${name} is saved to your workouts`);
  }
  if (f === 'say' && v('say')) { const t = v('say'); say = ''; $('#say').value = ''; run(store.say(t)); }
  if (f === 'rename' && v('nm')) { const ok = await run(store.rename(v('nm')), 'Name saved'); if (ok) $('#nm')?.blur(); }
  if (f === 'auth') await run(authMode === 'up' ? store.signUp(v('an'), v('ae'), $('#ap').value) : store.signIn(v('ae'), $('#ap').value));
  if (f === 'join' && await run(store.join(v('jc').toUpperCase()), 'You’re in!')) joined();
  if (f === 'create') { const [y, m, d] = v('gd').split('-').map(Number); if (await run(store.createGroup(v('gn'), L.bounds(y, m - 1, d), { minutes: +v('gm'), pages: +v('gp'), water: +v('gw') }), 'Group started')) joined(); }
  if (b) b.disabled = false;
});
function joined() { ls.set('dh-invite', null); if (location.hash) history.replaceState(null, '', location.pathname + location.search); choosing = false; tab = 'group'; view = null; render(); }
addEventListener('hashchange', () => { if (invite()) { ls.set('dh-invite', invite()); if (S.me && S.group?.id !== invite()) choosing = true; render(); } });

// ---------- Start ----------
let store, asked = false, pushFor = null;
function onState(s) {
  S = s; if (s.error) toast(s.removed ? 'You’re no longer in this group' : errText(s.error));
  if (!asked && S.me && S.group && !S.loading) { asked = true; const i = invite(); if (i && i !== S.group.id) choosing = true; }
  render();
  if (S.me && S.me.uid !== pushFor) { pushFor = S.me.uid; pushOn = false; checkPush(); } else if (!S.me) pushFor = null;
}
function tick() {
  if (!S.group || S.loading) return;
  const d = L.dayOf(S.group, now());
  if (d !== today) { render(); if (F) hint(); } else if (tab === 'today' && $('#clock')) $('#clock').textContent = clock(view || Math.min(Math.max(today, 1), 30));
}
setInterval(tick, 15000); document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
if (window.FIREBASE_CONFIG) {
  const s = document.createElement('script'); s.src = 'firebase-store.js';
  s.onload = () => { store = window.makeFirebaseStore(window.FIREBASE_CONFIG); store.watch(onState); };
  s.onerror = () => { app.innerHTML = '<p class="wait">Loading failed. Check your connection and reopen the app.</p>'; };
  document.body.append(s);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
} else { store = window.makeDemoStore(); store.watch(onState); }
}
