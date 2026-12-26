// Spelregels en puntentelling. Geen DOM, geen opslag: dit bestand wordt ook door de tests gebruikt.
const L = (() => {
  const DAYS = 30, GRACE = 864e5; // na dag 30 nog 24 uur om achterstand te loggen
  const PTS = { ok: 10, late: 5, miss: -10 };
  const TASKS = [
    { k: 'workout', name: 'Workout' },
    { k: 'food', name: 'Gezond eten' },
    { k: 'alcohol', name: 'Geen alcohol' },
    { k: 'water', name: 'Water' },
    { k: 'read', name: 'Lezen' },
    { k: 'photo', name: 'Voortgangsfoto' },
  ];
  const GOALS = { minutes: 60, water: 3800, pages: 10 };

  // 31 grenzen: begin van dag 1 t/m einde van dag 30. Per kalenderdag, dus zomertijd gaat goed.
  function bounds(y, m, d) { return Array.from({ length: DAYS + 1 }, (_, i) => new Date(y, m, d + i).getTime()); }
  function dayOf(g, now) { // 0 = nog niet begonnen, 31 = voorbij
    if (now < g.bounds[0]) return 0;
    const i = g.bounds.findIndex(b => now < b);
    return i < 0 ? DAYS + 1 : i;
  }
  const closed = (g, now) => now >= g.bounds[DAYS] + GRACE;

  // Wat ontbreekt er nog? Lege tekst = gehaald.
  function missing(k, d, goals) {
    d = d || {};
    if (k === 'workout') return !d.type ? 'Kies wat je hebt gedaan' : !(d.minutes >= goals.minutes) ? `Minimaal ${goals.minutes} minuten nodig` : '';
    if (k === 'food') {
      if (d.no) return 'Vandaag niet gehaald';
      return d.cheat && d.upf ? '' : 'Vink beide checks af';
    }
    if (k === 'alcohol') return d.none === true ? '' : d.none === false ? 'Vandaag niet gehaald' : 'Beantwoord de vraag';
    if (k === 'water') return (d.ml || 0) >= goals.water ? '' : `Nog ${litre(goals.water - (d.ml || 0))} te gaan`;
    if (k === 'read') return !(d.pages >= goals.pages) ? `Minimaal ${goals.pages} pagina's nodig` : '';
    return d.has ? '' : 'Voeg een foto toe';
  }
  const failed = (k, d) => !!d && ((k === 'food' && d.no === true) || (k === 'alcohol' && d.none === false));
  const litre = ml => (ml / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 2 }) + ' l';

  // ok | late | miss | open (vandaag, kan nog) | '' (toekomst)
  function status(g, e, day, now) {
    const today = dayOf(g, now);
    if (day > today) return '';
    if (e && e.done) return e.at < g.bounds[day] ? 'ok' : 'late';
    if (day < today || (e && e.failed)) return 'miss';
    return 'open';
  }
  // Op tijd gelogd en dag voorbij: staat vast.
  function locked(g, e, day, now) {
    if (closed(g, now)) return true;
    return !!(e && now >= g.bounds[day] && (e.done || e.failed) && e.at < g.bounds[day]);
  }
  function summary(g, days, now) {
    days = days || {};
    const today = dayOf(g, now), n = { ok: 0, late: 0, miss: 0 };
    let points = 0, gaps = 0, fails = 0, streak = 0, run = true;
    const tot = { minutes: 0, ml: 0, pages: 0 };
    for (let d = Math.min(today, DAYS); d >= 1; d--) {
      let all = true;
      for (const { k } of TASKS) {
        const e = (days[d] || {})[k], s = status(g, e, d, now);
        if (s in n) { n[s]++; points += PTS[s]; }
        if (s === 'miss') (e && e.failed) || closed(g, now) ? fails++ : gaps++;
        if (s !== 'ok') all = false;
        if (e && e.data) { tot.minutes += +e.data.minutes || 0; tot.ml += +e.data.ml || 0; tot.pages += +e.data.pages || 0; }
      }
      if (run && all) streak++; else if (d !== today) run = false;
    }
    // Einde: na dag 30 is alles op tijd meteen definitief, de rest na de 24 uur extra.
    const over = today > DAYS;
    let level = fails ? 'fail' : gaps ? 'gap' : n.late ? 'pass' : 'win';
    const label = {
      win: over ? 'Winnaar' : 'Kan nog winnen',
      pass: over ? 'Geslaagd' : 'Kan nog slagen',
      gap: `Nog ${gaps} in te halen`,
      fail: over ? 'Niet geslaagd' : 'Kan niet meer slagen',
    }[level];
    return { points, ...n, gaps, fails, streak, level, label, tot };
  }
  // ---------- Oefeningen: vorige keer en records ----------
  const norm = n => (n || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const real = x => (x.sets || []).filter(q => q.reps > 0);
  const nl = n => String(n).replace('.', ',');
  const exOn = (days, d) => (days?.[d]?.workout?.data?.ex || []).filter(x => norm(x.name) && real(x).length);
  // Zwaarste set; zonder gewicht de meeste herhalingen.
  function top(sets) {
    const kg = Math.max(0, ...sets.map(q => +q.kg || 0));
    return { kg, reps: Math.max(0, ...sets.filter(q => (+q.kg || 0) === kg).map(q => q.reps)) };
  }
  const beats = (a, b) => a.kg > b.kg || (!a.kg && !b.kg && a.reps > b.reps);
  // Alles van voor deze dag, nieuwste eerst: { naam: { name, day, sets, best } }
  function history(days, before) {
    const h = {};
    for (let d = Math.min(before, DAYS + 1) - 1; d >= 1; d--) for (const x of exOn(days, d)) {
      const k = norm(x.name), sets = real(x), t = { ...top(sets), day: d };
      if (!h[k]) h[k] = { name: x.name.trim(), day: d, sets, best: t, count: 1 };
      else { h[k].count++; if (!beats(h[k].best, t)) h[k].best = t; }
    }
    return h;
  }
  // Records van een lijst oefeningen. De eerste keer telt niet: er valt nog niets te verbeteren.
  function records(ex, hist) {
    const out = {};
    for (const x of ex || []) {
      const k = norm(x.name), sets = real(x), h = hist[k]; if (!h || !sets.length) continue;
      const t = top(sets); if (beats(t, h.best) && (!out[k] || beats(t, out[k]))) out[k] = { name: x.name.trim(), ...t, was: h.best };
    }
    return Object.values(out);
  }
  const load = t => t.kg ? `${nl(t.kg)} kg` : `${t.reps} reps`;
  function setsText(sets) {
    const kgs = new Set(sets.map(q => +q.kg || 0)), r = sets.map(q => q.reps);
    if (kgs.size > 1) return sets.map(q => q.kg ? `${q.reps} × ${nl(q.kg)} kg` : q.reps).join(', ');
    const kg = [...kgs][0]; return (new Set(r).size === 1 ? `${r.length} × ${r[0]}` : r.join(', ')) + (kg ? ` met ${nl(kg)} kg` : '');
  }
  return { norm, history, records, load, setsText, DAYS, PTS, TASKS, GOALS, bounds, dayOf, closed, missing, failed, litre, status, locked, summary };
})();
if (typeof module !== 'undefined') module.exports = L;
