{
const $ = s => document.querySelector(s), app = $('#app'), sheet = $('#sheet');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const ico = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
const I = { check: 'M5 12.5l5 5L19.5 7', x: 'M6 6l12 12M18 6L6 18', today: 'M2 12h3M19 12h3M8 12h8M6 7v10M18 7v10M8.5 5v14M15.5 5v14', cal: 'M4 6h16v14H4zM4 10.5h16M8 3v4M16 3v4', group: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-4 3-6 6.5-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 010 6.500M18 14.500c2.200.8 3.500 2.700 3.500 5.500', me: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4.500 3.500-7 8-7s8 2.500 8 7' };
const TAG = { ok: 'Op tijd', late: 'Te laat', miss: 'Niet gehaald', open: 'Nog open' };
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
const dateOf = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(S.group.bounds[d - 1] + 432e5).toLocaleDateString('nl-NL', o);
const nameOf = u => S.members.find(m => m.uid === u)?.name || 'Oud-deelnemer';

let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; try { e.hidePopover(); e.showPopover(); } catch {} e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); }
const ERR = { 'auth/email-already-in-use': 'Er is al een account met dit e-mailadres. Kies inloggen.', 'auth/invalid-credential': 'E-mailadres of wachtwoord klopt niet.', 'auth/invalid-email': 'Dit e-mailadres klopt niet.', 'auth/weak-password': 'Kies een wachtwoord van minimaal 6 tekens.', 'auth/network-request-failed': 'Geen verbinding. Probeer het zo nog eens.', 'auth/too-many-requests': 'Te vaak geprobeerd. Wacht even en probeer het opnieuw.', 'no-group': 'Deze code kennen we niet. Check hem even bij de groep.', 'group-closed': 'Deze groep is gesloten voor nieuwe deelnemers.', 'permission-denied': 'Dit kan niet meer worden aangepast.', unavailable: 'Geen verbinding. Probeer het zo nog eens.' };
const errText = e => ERR[e?.code || e] || 'Dat ging mis bij ons. Probeer het nog eens.';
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
const shareBox = (day, has) => has || entry(day, 'photo')?.done ? `<div id="share" data-d="${day}"><p class="mute sm">Even kijken of deze foto gedeeld is</p></div>` : '';
async function fillShare(day) {
  let got, off; try { got = await store.getPhoto(S.me.uid, day); } catch { off = true; }
  const el = $('#share'); if (!el || +el.dataset.d !== day) return;
  if (off) { el.innerHTML = '<p class="mute sm">Delen kan zodra je weer verbinding hebt.</p>'; return; }
  const can = got || blobs[day];
  el.innerHTML = `${got && !photos[day] ? `<img class="photo" src="${URL.createObjectURL(got)}" alt="Foto van dag ${day}">` : ''}${can ? `<div class="field" role="group" aria-label="Wie mag deze foto zien?"><span class="lab">Wie mag deze foto zien?</span><div class="seg"><button type="button" data-a="share1" data-d="${day}" data-v="" aria-pressed="${!got}">Alleen ik</button><button type="button" data-a="share1" data-d="${day}" data-v="1" aria-pressed="${!!got}">De groep</button></div><p class="mute sm">${got ? 'Iedereen in de groep kan deze foto nu bekijken.' : 'Deze foto staat alleen op dit toestel.'}</p></div>` : '<p class="mute sm">Deze foto staat op een ander toestel en is niet gedeeld.</p>'}`;
}
async function fillPersonPhoto(uid, day) {
  let b, off; try { b = await store.getPhoto(uid, day); } catch { off = true; }
  const el = $('#pp'); if (!el || el.dataset.v !== uid + day) return;
  if (!b) { el.innerHTML = `<p class="mute sm">${off ? 'De foto laden lukt nu niet.' : 'Deze foto is niet gedeeld.'}</p>`; return; }
  el.innerHTML = `<img class="photo" alt="Gedeelde foto van dag ${day}">`; el.firstChild.src = URL.createObjectURL(b);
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
  return `<section><h2>Meldingen</h2><p>Rond 19:30 en 21:30 krijg je een seintje als er nog iets openstaat. Alles gelogd? Dan hoor je niets.</p>${{
    later: '<button data-a="pushon">Zet meldingen aan</button>', off: '<button class="main" data-a="pushon">Zet meldingen aan</button>',
    on: '<p>Meldingen staan aan op dit toestel.</p><button data-a="pushoff">Zet uit</button>',
    denied: '<p class="mute">Je hebt meldingen geblokkeerd. Zet ze weer aan bij de instellingen van je telefoon of browser.</p>',
    none: `<p class="mute">${ios ? 'Op een iPhone werkt dit pas als de app op je beginscherm staat. Open hem daarna vanaf je beginscherm en kom hier terug.' : 'Deze browser ondersteunt geen meldingen. Gebruik de agendaherinnering hieronder.'}</p>` }[s]}</section>`;
}

// ---------- Onderdelen ----------
function barbell(st) {
  const H = [108, 108, 92, 76, 60, 46];
  const side = m => L.TASKS.map((t, i) => {
    const x = 60 + i * 19, on = st[t.k] === 'ok' || st[t.k] === 'late', h = H[i];
    return `<g class="plate" transform="translate(${m * x + (m < 0 ? -16 : 0)} ${-h / 2})"><rect width="16" height="${h}" rx="5" fill="${on ? 'var(--plate,#e7e6e2)' : '#0d0d0d'}" stroke="${on ? 'none' : '#e7e6e266'}" stroke-width="1.5"/>${st[t.k] === 'late' ? `<path d="M2 ${h * .5}h12M2 ${h * .5 - 8}h12M2 ${h * .5 + 8}h12" stroke="#fa3139" stroke-width="2.500"/>` : ''}</g>`;
  }).join('');
  const n = L.TASKS.filter(t => ['ok', 'late'].includes(st[t.k])).length;
  return `<svg viewBox="-190 -58 380 116" role="img" aria-label="${n} van 6 taken gedaan"><rect x="-188" y="-5" width="376" height="10" rx="4" fill="var(--rod,#8d8c88)"/><rect x="-54" y="-3.500" width="108" height="7" fill="var(--rod,#5d5c59)"/><rect x="-58" y="-12" width="7" height="24" rx="2" fill="var(--rod,#8d8c88)"/><rect x="51" y="-12" width="7" height="24" rx="2" fill="var(--rod,#8d8c88)"/>${side(-1)}${side(1)}</svg>`;
}
const states = (days, d) => Object.fromEntries(L.TASKS.map(t => [t.k, L.status(S.group, days[d]?.[t.k], d, now())]));
const pips = st => `<span class="pips">${L.TASKS.map(t => `<i class="p-${st[t.k]}"></i>`).join('')}</span>`;
const words = st => { const n = {}; Object.values(st).forEach(x => n[x] = (n[x] || 0) + 1); return Object.entries(n).map(([k, v]) => `${v} ${(TAG[k] || '').toLowerCase()}`).join(', '); };
const calendar = (days, act) => `<div class="cal">${Array.from({ length: 30 }, (_, i) => { const d = i + 1, st = states(days, d), f = d > today; return `<button ${f ? 'disabled' : `data-a="${act}" data-v="${d}"`} class="${d === today ? 'now' : ''}" aria-label="Dag ${d}${f ? '' : ': ' + words(st)}"><span class="num">${d}</span>${f ? '' : pips(st)}</button>`; }).join('')}</div>`;
const legend = `<div class="key">${[['ok', 'Op tijd'], ['late', 'Te laat gelogd'], ['miss', 'Niet gehaald'], ['open', 'Nog open']].map(([k, t]) => `<span><span class="pips"><i class="p-${k}"></i></span>${t}</span>`).join('')}</div>`;

function describe(k, e) {
  const d = e?.data; if (!d) return '';
  if (k === 'workout') return [d.routine || d.type, d.minutes && d.minutes + ' min', d.place, d.km && String(d.km).replace('.', ',') + ' km'].filter(Boolean).join(', ');
  if (k === 'food') return d.no ? 'Vandaag niet gelukt' : d.cheat && d.upf ? 'Geen cheatmeal, niets ultrabewerkt' : d.cheat || d.upf ? '1 van 2 checks' : '';
  if (k === 'alcohol') return d.none ? 'Niets gedronken' : d.none === false ? 'Wel gedronken' : '';
  if (k === 'water') return `${L.litre(d.ml || 0)} van ${L.litre(S.group.goals.water)}`;
  if (k === 'read') return [d.pages && d.pages + " pagina's", d.book].filter(Boolean).join(', ');
  return 'Foto toegevoegd';
}
const goalText = k => { const g = S.group.goals; return { workout: `Minimaal ${g.minutes} minuten, binnen of buiten`, food: 'Geen cheatmeal, niets ultrabewerkt', alcohol: 'De hele dag niets', water: `${L.litre(g.water)} op een dag`, read: `Minimaal ${g.pages} pagina's`, photo: 'Privé, tenzij je hem deelt' }[k]; };

// ---------- Schermen ----------
const V = {
  today() {
    const day = view || Math.min(Math.max(today, 1), 30), st = states(mine(), day), sum = L.summary(S.group, mine(), now());
    const n = L.TASKS.filter(t => ['ok', 'late'].includes(st[t.k])).length, past = day < today;
    const pts = Object.values(st).reduce((a, x) => a + (L.PTS[x] || 0), 0);
    const gapDays = []; for (let d = 1; d < Math.min(today, 31); d++) if (L.TASKS.some(t => L.status(S.group, entry(d, t.k), d, now()) === 'miss' && !entry(d, t.k)?.failed)) gapDays.push(d);
    const shut = L.closed(S.group, now());
    return `<header class="${n === 6 ? 'full' : ''}"><div class="top"><p>Dag ${day} van 30</p><div class="r"><span class="num">${sum.points}</span>punten</div></div>
      <h1>${headline(day, st, n)}</h1>${barbell(st)}<div class="foot"><span>${dateOf(day)}</span><span id="clock">${clock(day)}</span></div></header>
    <main>${today === 0 ? `<div class="banner"><b>De challenge begint ${dateOf(1)}</b><p>Nodig ondertussen je vrienden uit via het tabblad Groep.</p></div>` : ''}
      ${today > 30 ? `<div class="banner"><h2>${esc(sum.label)}</h2><p>${endText(sum)}</p></div>` : ''}
      ${past ? `<div class="banner"><b>Je bekijkt dag ${day}</b><p>${shut ? 'De challenge is afgesloten, aanpassen kan niet meer.' : n === 6 ? 'Deze dag is compleet.' : `Wat je nu nog logt telt als te laat: ${L.PTS.late} punten in plaats van ${L.PTS.ok}.`}</p><button class="link" data-a="day" data-v="">${today > 30 ? 'Naar dag 30' : 'Terug naar vandaag'}</button></div>` : ''}
      ${!past && gapDays.length && !shut ? `<div class="banner"><b>Nog in te halen: dag ${gapDays.join(', ')}</b><p>Wel gedaan maar vergeten te loggen? Vul het alsnog in, dan kun je nog slagen.</p><button class="link" data-a="day" data-v="${gapDays[0]}">Open dag ${gapDays[0]}</button></div>` : ''}
      ${['off', 'none'].includes(pushState()) && today <= 30 && !ls.get('dh-nopush') ? '<div class="banner"><b>Niet vergeten te loggen?</b><p>Zet meldingen aan, dan krijg je een seintje als er nog iets openstaat.</p><div class="chips"><button data-a="tab" data-v="me">Instellen</button><button data-a="nopush">Niet nu</button></div></div>' : ''}
      ${S.pending ? '<div class="banner"><b>Nog niet verstuurd</b><p>Je log staat op je telefoon. Hij telt pas als op tijd zodra je weer verbinding hebt, dus zorg dat dat voor middernacht is.</p></div>' : ''}
      <section aria-label="Taken"><div class="tasks">${L.TASKS.map(t => taskRow(t, day, st[t.k])).join('')}</div>
      <p class="mute sm">${past ? `Deze dag: ${sgn(pts)} punten` : `Vandaag: ${sgn(pts)} van ${L.PTS.ok * 6} punten`}</p></section></main>`;
  },
  days() {
    const s = L.summary(S.group, mine(), now()), ps = Object.keys(photos).map(Number).sort((a, b) => a - b);
    return `<main style="padding-top:calc(24px + env(safe-area-inset-top))"><div><h1>Jouw 30 dagen</h1><p class="mute">${esc(s.label)}. Tik op een dag om hem te openen.</p></div>
      <section>${calendar(mine(), 'day')}${legend}</section>
      <section><div class="stats">${[[s.points, 'punten'], [s.streak, s.streak === 1 ? 'perfecte dag op rij' : 'perfecte dagen op rij'], [s.late, 'te laat gelogd'], [Math.round(s.tot.minutes / 6) / 10 + '', 'uur getraind'], [L.litre(s.tot.ml).replace(/,.*(?= l)/, ''), 'water'], [s.tot.pages, "pagina's gelezen"]].map(([n, t]) => `<div><span class="num">${String(n).replace(/\.(\d)$/, ',$1')}</span><span class="sm mute">${t}</span></div>`).join('')}</div></section>
      ${ps.length > 1 ? `<section><h2>Je voortgang</h2><div class="cmp">${[ps[0], ps.at(-1)].map(d => `<div><img src="${photos[d]}" alt="Foto van dag ${d}"><p class="sm">Dag ${d}</p></div>`).join('')}</div></section>` : ''}
      ${(h => h.length ? `<section><h2>Je records</h2><div class="prs">${h.map(x => `<div><b>${esc(x.name)}</b><span class="num">${L.load(x.best)}</span><small class="mute">dag ${x.best.day}</small></div>`).join('')}</div></section>` : '')(Object.values(L.history(mine(), 31)).sort((a, b) => a.name.localeCompare(b.name)))}
      <section><h2>Zo werkt de telling</h2><ul><li>Gedaan en voor middernacht gelogd: ${L.PTS.ok} punten per taak.</li><li>Gedaan maar later gelogd: ${L.PTS.late} punten. Je kunt nog slagen, maar niet meer winnen.</li><li>Niet gedaan of nooit gelogd: ${sgn(L.PTS.miss)} punten. Je kunt niet slagen zolang er iets mist.</li><li>Op tijd gelogd staat na middernacht vast. Inhalen kan tot 24 uur na dag 30.</li><li>Iedereen die alle 30 dagen alles op tijd logt, wint.</li></ul></section></main>`;
  },
  group() {
    const g = S.group, own = g.owner === S.me.uid;
    const rows = S.members.map(m => ({ ...m, s: L.summary(g, S.days[m.uid], now()) })).sort((a, b) => b.s.points - a.s.points || a.name.localeCompare(b.name));
    const d = Math.min(Math.max(today, 1), 30);
    return `<main style="padding-top:calc(24px + env(safe-area-inset-top))"><div><h1>${esc(g.name)}</h1><p class="mute">${today === 0 ? 'Start ' + dateOf(1) : today > 30 ? 'De challenge is klaar' : `Dag ${today} van 30`}</p></div>
      ${today > 30 ? `<div class="banner"><h2>${winners(rows)}</h2>${L.closed(g, now()) ? '' : '<p>Achterstand loggen kan nog tot 24 uur na dag 30.</p>'}</div>` : ''}
      <section aria-label="Stand"><div>${rows.map((m, i) => { const pos = rows.findIndex(r => r.s.points === m.s.points) + 1, st = states(S.days[m.uid] || {}, d); return `<button class="person" data-a="person" data-v="${esc(m.uid)}"><span class="num">${pos}</span><b>${esc(m.name)}${m.uid === S.me.uid && m.name !== 'Jij' ? ' (jij)' : ''}</b><span class="num">${m.s.points}</span><span class="row">${pips(st)}<span class="sm ${{ win: 'ok', pass: 'late', gap: 'late', fail: 'miss' }[m.s.level]}">${esc(m.s.label)}</span></span></button>`; }).join('')}</div><p class="mute sm">De blokjes zijn de zes taken van ${today > 30 ? 'dag 30' : 'vandaag'}. Tik op iemand om te kijken of aan te moedigen.</p></section>
      <section><h2>Berichten</h2><div class="feed">${S.feed.length ? S.feed.slice(-30).map(f => `<div><p><b>${esc(nameOf(f.uid))}${f.to ? ' aan ' + esc(nameOf(f.to)) : ''}</b></p><p>${esc(f.text)} <span class="sm mute">${when(f.at)}</span></p>${f.uid === S.me.uid ? `<button data-a="unsay" data-v="${esc(f.id)}" aria-label="Bericht verwijderen" class="x">${ico(I.x)}</button>` : ''}</div>`).join('') : '<p class="mute">Nog geen berichten. Zet de toon!</p>'}</div>
      <form class="say" data-f="say"><input id="say" maxlength="500" placeholder="Bericht aan de groep" aria-label="Bericht aan de groep" value="${esc(say)}" autocomplete="off" enterkeyhint="send"><button>Stuur</button></form></section>
      <section><h2>Vrienden uitnodigen</h2>${g.open ? `<p>Deel de link of geef de code <b>${esc(g.id)}</b> door.</p><button class="main" data-a="share">Deel uitnodiging</button>` : '<p class="mute">De groep is gesloten voor nieuwe deelnemers.</p>'}${own ? `<button class="link" data-a="open">${g.open ? 'Sluit de groep voor nieuwe deelnemers' : 'Open de groep weer'}</button>` : ''}</section></main>`;
  },
  me() {
    return `<main style="padding-top:calc(24px + env(safe-area-inset-top))"><div><h1>${esc(S.me.name)}</h1><p class="mute">${esc(S.demo ? 'Demo met voorbeelddata' : S.me.email)}</p></div>
      ${pushBlock()}
      <section><h2>Eigen trainingen</h2>${S.routines?.length ? `<div>${S.routines.map(r => `<div class="tr"><div><b>${esc(r.name)}</b><p class="sm mute">${esc(r.ex.map(x => x.name).join(', '))}</p></div><button class="x" data-a="rdrop" data-v="${esc(r.id)}" aria-label="${esc(r.name)} verwijderen">${ico(I.x)}</button></div>`).join('')}</div>` : '<p class="mute">Nog geen. Log een workout met oefeningen en tik op "Bewaar als eigen training".</p>'}</section>
      <section><h2>Herinnering in je agenda</h2><p>Liever via je agenda? Dan krijg je elke avond om 21:30 een melding, ook als je al klaar bent.</p><button data-a="ics">Zet in mijn agenda</button></section>
      <section><h2>App op je beginscherm</h2><p>iPhone: open deze pagina in Safari, tik op Deel en kies "Zet op beginscherm". Android: kies in het menu van Chrome "App installeren".</p></section>
      <section><h2>Je foto's</h2><p>Je groep ziet dat je een foto hebt gemaakt, maar de foto zelf pas als je hem deelt. Dat kies je per foto en je kunt het altijd intrekken. Niet gedeelde foto's staan enkel op dit toestel en zijn weg als je de app of browserdata wist, dus bewaar ze ook in je fotobibliotheek.</p></section>
      <form data-f="rename"><label for="nm">Naam in de groep<input id="nm" maxlength="40" required value="${esc(S.me.name)}"></label><button>Naam opslaan</button></form>
      ${S.groups?.length > 1 ? `<section><h2>Je groepen</h2><div class="chips">${S.groups.map(x => `<button data-a="switch" data-v="${esc(x)}" aria-pressed="${x === S.group.id}">${esc(x === S.group.id ? S.group.name : x)}</button>`).join('')}</div></section>` : ''}
      <section>${S.demo ? '<button data-a="reset">Zet de demo terug</button>' : '<button data-a="start">Andere groep starten of joinen</button><button data-a="out">Uitloggen</button><button class="bad" data-a="leave">Verlaat deze groep</button>'}</section></main>`;
  },
};
function headline(day, st, n) {
  const open = Object.values(st).filter(x => x === 'open').length, miss = Object.values(st).filter(x => x === 'miss').length;
  if (today === 0) return 'Bijna zover.';
  if (day < today) return n === 6 ? `Dag ${day} staat.` : `Dag ${day} mist er ${miss}.`;
  return n === 6 ? 'Locked in.' : open === 6 ? 'Lock in.' : open ? `Nog ${open} te gaan.` : 'Morgen weer door.';
}
const winners = rows => { const w = rows.filter(r => r.s.level === 'win').map(r => esc(r.name)); return !w.length ? 'Niemand had alles op tijd, dus geen winnaar' : w.length === 1 ? w[0] + ' wint!' : w.slice(0, -1).join(', ') + ' en ' + w.at(-1) + ' winnen!'; };
const endText = s => ({ win: '30 dagen alles gedaan en alles op tijd gelogd. Petje af.', pass: 'Je hebt alles gedaan. Alleen niet alles op tijd gelogd, dus winnen zat er niet in.', gap: 'Er staat nog iets open. Log het binnen 24 uur na dag 30 en je slaagt alsnog.', fail: 'Niet alles is gelukt, maar je hebt wel 30 dagen meegedaan.' }[s.level]);
const when = t => { const d = new Date(t), same = d.toDateString() === new Date().toDateString(); return d.toLocaleString('nl-NL', same ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
function clock(day) {
  if (day !== today || today > 30) return day < today ? 'Deze dag is voorbij' : '';
  if (Object.values(states(mine(), day)).every(x => x === 'ok')) return 'Alles op tijd gelogd';
  const m = Math.max(0, Math.floor((S.group.bounds[day] - now()) / 6e4)); return `Nog ${m >= 60 ? Math.floor(m / 60) + ' uur ' : ''}${m % 60} min om te loggen`;
}
function taskRow(t, day, s) {
  const e = entry(day, t.k), on = s === 'ok' || s === 'late', lock = L.locked(S.group, e, day, now());
  const tag = s === 'open' || s === 'ok' ? '' : `<span class="tag ${s}">${TAG[s] || ''}</span>`;
  const ml = e?.data?.ml || 0, drop = ['food', 'read'].includes(t.k) && !lock && day <= today, shown = drop && openRow === t.k, G = S.group.goals.pages, fd = e?.data || {}, alc = t.k === 'alcohol' && !lock && day <= today;
  return `<div class="task${alc && s === 'open' || alc && s === 'miss' && fd.none !== false ? ' split' : ''}"><button id="t-${t.k}" data-a="task" data-v="${t.k}" ${drop ? `aria-expanded="${shown}" aria-controls="${t.k}"` : alc ? `aria-pressed="${on}"` : ''} ${day > today ? 'disabled' : ''}><span class="disc ${on ? 'on' : s}">${on ? ico(I.check) : s === 'miss' ? ico(I.x) : ''}</span><span><b>${t.name}</b><small>${esc(describe(t.k, e) || goalText(t.k))}</small></span>${tag || (drop ? `<span class="chev">${ico('M6 9l6 6 6-6')}</span>` : '')}</button>
    ${alc && !on && fd.none !== false ? '<button class="link sm" data-a="drank">Wel gedronken</button>' : ''}
    ${shown && t.k === 'read' ? `<div class="checks" id="read"><div class="pp" role="group" aria-label="Aantal pagina's">${[G, G + 5, G + 10, G + 20].map((v, i) => `<button id="p-${i}" data-a="pages" data-v="${v}" aria-pressed="${fd.pages === v}">${v}</button>`).join('')}</div><button class="link sm" id="p-more" data-a="readmore">Ander aantal, boek of notitie</button></div>` : ''}
    ${shown && t.k === 'food' ? `<div class="checks" id="food">${[['cheat', 'Geen cheatmeal', ''], ['upf', 'Niets ultrabewerkt', 'Geen diepvriespizza, chocola, chips, koek, snoep, frisdrank of fastfood']].map(([k, a, b]) => `<button id="c-${k}" role="checkbox" aria-checked="${!!fd[k]}" data-a="check" data-v="${k}"><i>${fd[k] ? ico(I.check) : ''}</i><span>${a}${b ? `<small>${b}</small>` : ''}</span></button>`).join('')}<button class="link sm" id="c-no" data-a="check" data-v="no">${fd.no ? 'Toch wel gelukt? Vink hierboven af' : 'Vandaag niet gelukt'}</button></div>` : ''}
    ${t.k === 'water' && day <= today && !on && !lock ? `<div class="quick"><div class="bar"><i style="width:${Math.min(100, ml / S.group.goals.water * 100)}%"></i></div>${[250, 500, 750].map(v => `<button data-a="sip" data-v="${v}">+${v} ml</button>`).join('')}</div>` : ''}</div>`;
}

function welcome() {
  const up = authMode === 'up', inv = ls.get('dh-invite');
  return `<header><p>Dertig Hard</p><h1>30 dagen.<br>Geen excuses.</h1>${barbell({ workout: 'ok', food: 'ok', alcohol: 'ok', water: 'ok', read: 'ok', photo: 'ok' })}<p>Zes taken per dag, samen met je vrienden.</p></header><main>
    ${inv ? `<div class="banner"><b>Je bent uitgenodigd voor een groep</b><p>Maak een account of log in, dan doe je meteen mee.</p></div>` : ''}
    <form data-f="auth"><h2>${up ? 'Maak je account' : 'Inloggen'}</h2>
    ${up ? '<label for="an">Je naam<input id="an" required maxlength="40" autocomplete="given-name"></label>' : ''}
    <label for="ae">E-mailadres<input id="ae" type="email" required autocomplete="email"></label>
    <label for="ap">Wachtwoord<input id="ap" type="password" required minlength="6" autocomplete="${up ? 'new' : 'current'}-password"></label>
    <button class="main">${up ? 'Account maken' : 'Inloggen'}</button></form>
    <div><button class="link" data-a="mode">${up ? 'Ik heb al een account' : 'Ik heb nog geen account'}</button>${up ? '' : '<br><button class="link" data-a="forgot">Wachtwoord vergeten</button>'}</div></main>`;
}
let choosing = false, openRow = '';
function start() {
  const t = new Date(now() + 864e5), v = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, G = L.GOALS;
  return `<main style="padding-top:calc(24px + env(safe-area-inset-top))"><div><h1>Hoi ${esc(S.me.name)}</h1><p class="mute">Doe mee met een groep of start er zelf een.</p></div>
    <form data-f="join"><h2>Meedoen</h2><label for="jc">Code van de groep<input id="jc" required minlength="8" maxlength="8" autocapitalize="characters" autocomplete="off" value="${esc(ls.get('dh-invite') || '')}"></label><button class="main">Doe mee</button></form>
    <form data-f="create"><h2>Groep starten</h2><label for="gn">Naam van de groep<input id="gn" required maxlength="40"></label><label for="gd">Eerste dag<input id="gd" type="date" required value="${v}"></label>
    <div class="two"><label for="gm">Workout (min)<input id="gm" type="number" inputmode="numeric" min="1" max="300" required value="${G.minutes}"></label><label for="gp">Pagina's<input id="gp" type="number" inputmode="numeric" min="1" max="500" required value="${G.pages}"></label></div>
    <label for="gw">Water (ml)<input id="gw" type="number" inputmode="numeric" min="500" max="5000" step="50" required value="${G.water}"></label><p class="sm mute">Start en doelen liggen daarna vast, zodat het voor iedereen eerlijk blijft.</p><button class="main">Start de groep</button></form>
    ${S.group ? '<button data-a="nostart">Terug</button>' : '<button data-a="out">Uitloggen</button>'}</main>`;
}

function render() {
  const nav = $('#nav'), foc = document.activeElement?.id, a = document.activeElement, sel = foc === 'say' ? a.selectionStart : null;
  const typing = {}; app.querySelectorAll('input').forEach(i => { if (i.id !== 'say' && i.value !== i.defaultValue) typing[i.id] = i.value; });
  const ready = S.group && S.me && !S.loading;
  if (S.group) today = L.dayOf(S.group, now());
  nav.hidden = !ready || choosing;
  app.innerHTML = S.loading ? '<p class="wait">Even laden</p>' : !S.me ? welcome() : !S.group || choosing ? start() : V[tab]();
  for (const id in typing) { const i = document.getElementById(id); if (i) i.value = typing[id]; }
  if (ready) { nav.innerHTML = [['today', 'Vandaag', I.today], ['days', 'Overzicht', I.cal], ['group', 'Groep', I.group], ['me', 'Ik', I.me]].map(([k, t, p]) => `<button data-a="tab" data-v="${k}" ${k === tab ? 'aria-current="page"' : ''}>${ico(p)}${t}</button>`).join(''); loadPhotos(); }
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
const frame = (title, body, foot) => `<div class="sh"><h2 id="sheet-title" tabindex="-1" autofocus>${title}</h2><button class="x" data-a="close" aria-label="Sluiten">${ico(I.x)}</button></div><div class="sb">${body}</div>${foot ? `<div class="sf">${foot}</div>` : ''}`;
function showLog(k, day, e) {
  const t = L.TASKS.find(x => x.k === k), s = L.status(S.group, e, day, now());
  sheet.innerHTML = frame(t.name, `<p class="mute">Dag ${day}, ${dateOf(day)}</p>${k === 'photo' && photos[day] ? `<img class="photo" src="${photos[day]}" alt="Foto van dag ${day}">` : ''}${logRow(t, e, s)}${k === 'photo' ? shareBox(day) : ''}<p class="mute sm">Dit staat vast en kan niet meer worden aangepast.${k === 'photo' && e?.done ? ' Delen of intrekken kan wel.' : ''}</p>`); showSheet(); if (k === 'photo') fillShare(day);
}
function logRow(t, e, s) {
  const d = e?.data || {}, lines = [];
  if (e) {
    lines.push(describe(t.k, e));
    (d.ex || []).forEach(x => x.name && lines.push(`${x.name}: ${x.sets.filter(q => q.reps).map(q => `${q.reps}${q.kg ? ' × ' + String(q.kg).replace('.', ',') + ' kg' : ''}`).join(', ')}`));
    if (d.effort) lines.push(`Zwaarte ${d.effort} van 5`);
    if (d.note) lines.push(d.note);
  }
  return `<div class="log"><div class="hd"><b>${t.name}</b><span class="tag ${s}">${TAG[s] || ''}</span></div><p>${esc(lines.join('\n') || 'Nog niets gelogd')}</p>${e ? `<p class="sm mute">Gelogd ${when(e.at)}</p>` : ''}</div>`;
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
  return r ? `<b class="rec">Nieuw record: ${L.load(r)}</b> (was ${L.load(r.was)})` : `Vorige keer: ${esc(L.setsText(h.sets))}`;
}
const lastSets = (name, hist, or) => copy(hist[L.norm(name)]?.sets || or || [{ reps: null, kg: null }]);
const FORM = {
  workout(d, g, day) {
    const prev = lastOf('workout', day), hist = L.history(mine(), day), ex = d.ex || [], rs = S.routines || [];
    const often = Object.values(hist).filter(h => !ex.some(x => L.norm(x.name) === L.norm(h.name))).sort((a, b) => b.count - a.count || b.day - a.day).slice(0, 5);
    return `${(!ex.length || d.fresh) && (rs.length || prev) ? `<div class="field" role="group" aria-label="Snel starten"><span class="lab">Snel starten</span><div class="chips">${rs.map(r => `<button type="button" data-a="routine" data-v="${esc(r.id)}" aria-pressed="${d.fresh === r.id}">${esc(r.name)}</button>`).join('')}${prev ? `<button type="button" data-a="prev" aria-pressed="${d.fresh === 'prev'}">Vorige: ${esc(prev.routine || prev.type)}</button>` : ''}</div></div>` : ''}
    ${seg('type', 'Wat heb je gedaan?', ['Kracht', 'Hardlopen', 'Fietsen', 'Zwemmen', 'HIIT', 'CrossFit', 'Yoga', 'Pilates', 'Wandelen', 'Teamsport', 'Anders'].map(same), d.type)}
    ${inp('f-min', 'minutes', 'Hoe lang? (minuten)', d.minutes, num)}<div class="chips">${[60, 75, 90].map(m => `<button type="button" data-a="set" data-k="minutes" data-v="${m}" aria-pressed="${d.minutes === m}">${m} min</button>`).join('')}</div>
    ${seg('place', 'Waar?', ['Binnen', 'Buiten'].map(same), d.place)}
    ${['Hardlopen', 'Fietsen', 'Zwemmen', 'Wandelen'].includes(d.type) ? inp('f-km', 'km', 'Afstand (km)', d.km, dec) : ''}
    <div class="field"><span class="lab">Oefeningen</span>${(d.ex || []).map((x, i) => `<div class="ex"><div class="hd"><input id="ex${i}" data-k="ex.${i}.name" value="${esc(x.name)}" placeholder="Naam van de oefening" aria-label="Oefening ${i + 1}" list="exl"><button type="button" class="x" data-a="exdel" data-v="${i}" aria-label="Oefening verwijderen">${ico(I.x)}</button></div><p class="sm mute" id="last${i}">${lastText(x, hist)}</p>${x.sets.length ? '<div class="set cap" aria-hidden="true"><span></span><span>Herhalingen</span><span>Gewicht</span></div>' : ''}${x.sets.map((q, j) => `<div class="set"><span class="sm mute">Set ${j + 1}</span><span class="unit" data-u="reps"><input id="r${i}-${j}" data-k="ex.${i}.sets.${j}.reps" ${num} value="${esc(q.reps)}" placeholder="0" aria-label="Herhalingen set ${j + 1}"></span><span class="unit" data-u="kg"><input id="w${i}-${j}" data-k="ex.${i}.sets.${j}.kg" ${dec} value="${esc(q.kg)}" placeholder="0" aria-label="Gewicht in kilo set ${j + 1}"></span><button type="button" class="x" data-a="setdel" data-v="${i}.${j}" aria-label="Set verwijderen">${ico(I.x)}</button></div>`).join('')}<button type="button" class="add" data-a="setadd" data-v="${i}">Set toevoegen</button></div>`).join('')}${often.length ? `<div class="chips">${often.map(h => `<button type="button" data-a="exquick" data-v="${esc(h.name)}">${esc(h.name)}</button>`).join('')}</div>` : ''}<button type="button" data-a="exadd">Oefening toevoegen</button>${ex.length ? (F.naming ? `<form class="say" data-f="routine"><input id="rn" required maxlength="30" autocomplete="off" aria-label="Naam van je training" placeholder="Bijvoorbeeld Push" value="${esc(d.routine)}"><button>Bewaar</button></form>` : '<button type="button" class="link" data-a="rname">Bewaar als eigen training</button>') : ''}<datalist id="exl">${[...new Set([...Object.values(hist).map(h => h.name), 'Squat', 'Deadlift', 'Bankdrukken', 'Overhead press', 'Barbell row', 'Pull-up', 'Push-up', 'Lat pulldown', 'Leg press', 'Lunge', 'Hip thrust', 'Dip', 'Biceps curl', 'Plank'])].map(x => `<option value="${esc(x)}">`).join('')}</datalist></div>
    ${seg('effort', 'Hoe zwaar was het?', [1, 2, 3, 4, 5].map(same), d.effort, '1 is rustig, 5 is alles gegeven')}
    ${area('f-note', 'note', 'Notitie', d.note, 'Hoe ging het?')}`;
  },
  water: (d, g) => `<div class="num big">${L.litre(d.ml || 0)}</div><div class="bar"><i style="width:${Math.min(100, (d.ml || 0) / g.water * 100)}%"></i></div><div class="chips">${[200, 250, 330, 500, 750, 1000].map(v => `<button type="button" data-a="pour" data-v="${v}">+${v} ml</button>`).join('')}</div><button type="button" data-a="pour" data-v="-250">250 ml eraf</button>${inp('f-ml', 'ml', 'Of vul je totaal in (ml)', d.ml, num)}<p class="mute sm">Verdeel het over de dag, niet alles in een keer.</p>`,
  read: d => `${inp('f-bk', 'book', 'Wat lees je? (mag leeg blijven)', d.book, 'maxlength="120"')}${inp('f-pg', 'pages', "Hoeveel pagina's vandaag?", d.pages, num)}${area('f-rn', 'note', 'Wat is je bijgebleven?', d.note)}`,
  photo: (d, g, day) => `${photos[day] ? `<img class="photo" src="${photos[day]}" alt="Foto van dag ${day}">` : ''}<label class="pick">${photos[day] ? 'Andere foto kiezen' : 'Maak of kies een foto'}<input type="file" id="f-photo" accept="image/*"></label>${shareBox(day, d.has) || '<p class="mute sm">Je foto is eerst alleen voor jou. Daarna kun je kiezen of je hem met de groep deelt.</p>'}`,
};
function drawForm() {
  const t = L.TASKS.find(x => x.k === F.k), top = sheet.querySelector('.sb')?.scrollTop || 0;
  sheet.innerHTML = frame(t.name, `<p class="mute">Dag ${F.day}, ${dateOf(F.day)}. ${goalText(F.k)}.</p>` + FORM[F.k](F.d, S.group.goals, F.day), F.k === 'photo' ? '' : '<p id="hint" class="sm"></p><button class="main" data-a="save">Opslaan</button>');
  sheet.querySelector('.sb').scrollTop = top; hint();
  if (F.k === 'photo') fillShare(F.day);
}
function hint() {
  const h = $('#hint'); if (!h) return;
  const m = L.missing(F.k, F.d, S.group.goals), late = F.day < L.dayOf(S.group, now());
  const p = L.failed(F.k, F.d) ? L.PTS.miss : late ? L.PTS.late : L.PTS.ok;
  h.textContent = m ? (L.failed(F.k, F.d) ? `Eerlijk gelogd: ${sgn(p)} punten` : m + '. Tussentijds opslaan kan ook.') : `Gehaald: ${sgn(p)} punten${late ? ', want te laat gelogd' : ''}`;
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
  toast(n === 6 && !wasAll ? 'Dag compleet. Locked in.' : done ? 'Gelogd' : e.failed ? 'Eerlijk gelogd' : 'Opgeslagen, nog niet compleet');
}
function closeSheet() { F = null; if (sheet.open) sheet.close(); }
sheet.addEventListener('close', () => { F = null; });
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });

function person(uid, day) {
  const m = S.members.find(x => x.uid === uid); if (!m) return;
  const days = S.days[uid] || {}, d = day || Math.min(Math.max(today, 1), 30), st = states(days, d), s = L.summary(S.group, days, now()), self = uid === S.me.uid;
  sheet.innerHTML = frame(esc(m.name), `<p>${s.points} punten. ${esc(s.label)}.</p>
    ${self ? '' : `<div class="field"><span class="lab">Moedig aan</span><div class="chips">${['Lekker bezig!', 'Kom op, je kan dit!', 'Vergeet niet te loggen', 'Respect!'].map(t => `<button data-a="cheer" data-v="${esc(uid)}" data-t="${esc(t)}">${t}</button>`).join('')}</div></div>`}
    ${today ? `<div><h3>Dag ${d}, ${dateOf(d, { day: 'numeric', month: 'long' })}</h3>${L.TASKS.map(t => logRow(t, days[d]?.[t.k], st[t.k])).join('')}${days[d]?.photo?.done ? `<div id="pp" data-v="${esc(uid + d)}"></div>` : ''}</div><div class="field"><h3>Alle dagen</h3>${calendar(days, 'pday').replaceAll('data-a="pday"', `data-a="pday" data-u="${esc(uid)}"`)}</div>` : ''}
    ${!self && S.group.owner === S.me.uid ? `<button class="bad" data-a="kick" data-v="${esc(uid)}">Verwijder uit de groep</button>` : ''}`); showSheet(); if ($('#pp')) fillPersonPhoto(uid, d);
}
function ask(title, text, yes, fn, no = 'Annuleren') { sheet.innerHTML = frame(title, `<p>${text}</p>`, `<button class="main" data-a="yes">${yes}</button><button data-a="close">${no}</button>`); ask.fn = fn; showSheet(); }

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
  rname() { if (!F.d.ex.some(x => x.name.trim())) return toast('Vul eerst een oefening in'); F.naming = true; drawForm(); $('#rn').focus(); },
  rdrop: v => ask('Training verwijderen?', `${esc(S.routines.find(r => r.id === v)?.name)} verdwijnt uit je eigen trainingen. Je logs blijven staan.`, 'Verwijderen', () => run(store.dropRoutine(v), 'Verwijderd')),
  exadd() { (F.d.ex ??= []).push({ name: '', sets: [{ reps: null, kg: null }] }); touchEx(); $(`#ex${F.d.ex.length - 1}`).focus(); },
  exdel(v) { F.d.ex.splice(+v, 1); touchEx(); },
  setadd(v) { const s = F.d.ex[+v].sets; s.push({ ...(s.at(-1) || { reps: null, kg: null }) }); touchEx(); },
  setdel(v) { const [i, j] = v.split('.'); F.d.ex[i].sets.splice(+j, 1); touchEx(); },
  save() {
    const { k, day, d } = F, hist = k === 'workout' && L.history(mine(), day), key = r => L.norm(r.name) + r.kg + '/' + r.reps;
    const had = hist ? L.records(entry(day, k)?.data?.ex, hist).map(key) : [], rec = hist ? L.records(d.ex, hist).filter(r => !had.includes(key(r))) : [];
    ls.set(dkey(), null); closeSheet(); saveTask(k, day, d);
    if (rec.length) ask(rec.length > 1 ? 'Nieuwe records.' : 'Nieuw record.', `<span class="recs">${rec.map(r => `<span><b>${esc(r.name)}</b><span class="num">${L.load(r)}</span><small>was ${L.load(r.was)}</small></span>`).join('')}</span>`, 'Deel met de groep', () => run(store.say(`Nieuw record! ${rec.map(r => `${r.name} ${L.load(r)}, was ${L.load(r.was)}`).join('. ')}`.slice(0, 500)), 'Gedeeld met de groep'), 'Voor mezelf houden');
  },
  close: closeSheet,
  async share1(v, el) {
    const day = +el.dataset.d; const same = el.getAttribute('aria-pressed') === 'true';
    if (same) { closeSheet(); return toast(v ? 'Foto staat gedeeld met de groep' : 'Foto opgeslagen, alleen voor jou'); }
    let ok;
    document.querySelectorAll('#share button').forEach(b => b.disabled = true);
    if (v) ok = await run((async () => { let b = await shrink(blobs[day], 1000, .72); if (b.size > 6e5) b = await shrink(b, 800, .6); await store.sharePhoto(day, b); })(), 'Foto gedeeld met de groep');
    else ok = await run(store.unsharePhoto(day), 'Je groep ziet deze foto niet meer');
    // Gelukt: terug naar de lijst. Mislukt: blijf hier, zodat je het opnieuw kunt proberen.
    if ($('#share')?.dataset.d !== String(day)) return;
    if (ok) closeSheet(); else fillShare(day);
  },
  yes() { const f = ask.fn; closeSheet(); f(); },
  person: v => person(v), pday: (v, el) => person(el.dataset.u, +v),
  cheer(v, el) { closeSheet(); run(store.say(el.dataset.t, v), 'Verstuurd'); },
  unsay: v => run(store.unsay(v)),
  kick: v => ask('Uit de groep halen?', `${esc(nameOf(v))} ziet de groep dan niet meer. Sluit de groep ook, anders kan iemand met de code terugkomen.`, 'Verwijderen', () => run(store.removeMember(v))),
  open: () => run(store.setOpen(!S.group.open)),
  async share() {
    const url = S.demo ? '' : location.href.split('#')[0] + '#join-' + S.group.id, text = `Doe mee met ${S.group.name}: 30 dagen hard. Code: ${S.group.id}`;
    if (S.demo) return toast('In de demo kun je nog niemand uitnodigen');
    try { if (navigator.share) return await navigator.share({ title: 'Dertig Hard', text, url }); await navigator.clipboard.writeText(text + '\n' + url); toast('Uitnodiging gekopieerd'); } catch (e) { if (e.name !== 'AbortError') toast('Kopiëren lukt niet, geef de code door'); }
  },
  ics() {
    if (S.demo) return toast('Dit werkt zodra de app live staat');
    const p = n => String(n).padStart(2, '0'), f = t => { const d = new Date(t); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`; }, a = f(S.group.bounds[0]);
    const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dertig Hard//NL', 'BEGIN:VEVENT', `UID:${S.group.id}@dertig-hard`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${a}T213000`, `DTEND:${a}T214500`, 'RRULE:FREQ=DAILY;COUNT=30', 'SUMMARY:Dertig Hard: log je dag', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Log je dag voor middernacht', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
    const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([txt], { type: 'text/calendar' })); l.download = 'dertig-hard.ics'; l.click();
  },
  mode() { authMode = authMode === 'up' ? 'in' : 'up'; render(); },
  forgot() { const e = $('#ae'); if (!e.value || !e.checkValidity()) return toast('Vul eerst je e-mailadres in'); run(store.resetPassword(e.value), 'Check je mail voor een nieuwe wachtwoordlink'); },
  nopush() { ls.set('dh-nopush', 1); render(); },
  async pushon() {
    if (pushState() === 'later') return toast(S.demo ? 'Dit werkt zodra de app live staat' : 'Meldingen zijn nog niet ingesteld');
    // De vraag om toestemming moet direct uit de tik komen, anders weigert iOS.
    if (await Notification.requestPermission() !== 'granted') { render(); return toast('Zonder toestemming kunnen we je niets sturen'); }
    const ok = await run((async () => {
      const reg = await navigator.serviceWorker.ready, k = atob(window.PUSH_KEY.replace(/-/g, '+').replace(/_/g, '/'));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(k, c => c.charCodeAt(0)) });
      await store.savePush(await pushId(sub), JSON.stringify(sub)); ls.set('dh-push', S.me.uid); pushOn = true;
      await reg.showNotification('Meldingen staan aan', { body: 'Je hoort van ons als er nog iets openstaat.', icon: 'icons/192.png', tag: 'dertig' });
    })()); if (ok) render();
  },
  async pushoff() { await run(pushOff(), 'Meldingen staan uit'); render(); },
  out: () => run((async () => { if (pushOn) await pushOff().catch(console.warn); await store.signOut(); })()), start() { choosing = true; render(); scrollTo(0, 0); }, nostart() { choosing = false; render(); },
  switch(v) { view = null; run(store.switchGroup(v)); },
  leave: () => ask('Groep verlaten?', 'Je logs en berichten in deze groep worden gewist. Dat kun je niet terugdraaien.', 'Verlaat groep', () => run(store.leave(), 'Je hebt de groep verlaten')),
  reset() { for (const d in photos) delete photos[d]; run(store.reset(), 'Demo teruggezet'); },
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
  catch (x) { console.error(x); toast('Deze foto lukt niet. Probeer een andere.'); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.dataset.f, v = id => document.getElementById(id).value.trim(), b = e.target.querySelector('button.main');
  if (b) b.disabled = true;
  if (f === 'routine' && v('rn') && F) {
    const name = v('rn'), old = S.routines.find(r => L.norm(r.name) === L.norm(name)), d = copy(F.d);
    F.d.routine = name; F.naming = false; touch(true);
    store.saveRoutine(old?.id || 'r' + Date.now().toString(36), { name, type: d.type || 'Kracht', minutes: d.minutes || null, place: d.place || null, ex: d.ex.filter(x => x.name.trim()).map(x => ({ name: x.name.trim(), sets: x.sets })) }).catch(x => toast(errText(x)));
    toast(old ? `${name} is bijgewerkt` : `${name} staat bij je eigen trainingen`);
  }
  if (f === 'say' && v('say')) { const t = v('say'); say = ''; $('#say').value = ''; run(store.say(t)); }
  if (f === 'rename' && v('nm')) { const ok = await run(store.rename(v('nm')), 'Naam opgeslagen'); if (ok) $('#nm')?.blur(); }
  if (f === 'auth') await run(authMode === 'up' ? store.signUp(v('an'), v('ae'), $('#ap').value) : store.signIn(v('ae'), $('#ap').value));
  if (f === 'join' && await run(store.join(v('jc').toUpperCase()), 'Je doet mee!')) joined();
  if (f === 'create') { const [y, m, d] = v('gd').split('-').map(Number); if (await run(store.createGroup(v('gn'), L.bounds(y, m - 1, d), { minutes: +v('gm'), pages: +v('gp'), water: +v('gw') }), 'Groep gestart')) joined(); }
  if (b) b.disabled = false;
});
function joined() { ls.set('dh-invite', null); if (location.hash) history.replaceState(null, '', location.pathname + location.search); choosing = false; tab = 'group'; view = null; render(); }
addEventListener('hashchange', () => { if (invite()) { ls.set('dh-invite', invite()); if (S.me && S.group?.id !== invite()) choosing = true; render(); } });

// ---------- Start ----------
let store, asked = false, pushFor = null;
function onState(s) {
  S = s; if (s.error) toast(s.removed ? 'Je zit niet meer in deze groep' : errText(s.error));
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
  s.onerror = () => { app.innerHTML = '<p class="wait">Laden lukt niet. Check je verbinding en open de app opnieuw.</p>'; };
  document.body.append(s);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
} else { store = window.makeDemoStore(); store.watch(onState); }
}
