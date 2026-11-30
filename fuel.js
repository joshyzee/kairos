/* Kairos · Fuel: food and water logging, macro goals, micronutrients, energy forecast.
   Logs live in kairos-data data/food.json (merged by id, deletes kept as tombstones, like pain.json).
   Foods not in foods.js are estimated overnight by the briefing into food/estimates.json.
   Loaded before app.js; everything here runs only when called, after app.js has loaded. */
'use strict';

/* ---------- state + sync ---------- */
let FS_ = null;
function foodState() {
  if (!FS_) FS_ = { data: LS.get('food', { logs: [], goals: null }), sha: LS.get('foodSha', null), dirty: LS.get('foodDirty', false), est: LS.get('foodEst', {}) };
  return FS_;
}
const FUEL_UI = { date: null, text: '', time: '', goalsOpen: false };
function persistFood() { const F = foodState(); LS.set('food', F.data); LS.set('foodSha', F.sha); LS.set('foodDirty', F.dirty); }
function mergeFood(remote, local) {
  const byId = new Map();
  for (const l of [...((remote && remote.logs) || []), ...((local && local.logs) || [])]) {
    const cur = byId.get(l.id);
    if (!cur || (l.updated || l.at) > (cur.updated || cur.at)) byId.set(l.id, l);
  }
  const rg = remote && remote.goals, lg = local && local.goals;
  const goals = !rg ? lg || null : !lg ? rg : ((lg.updated || '') > (rg.updated || '') ? lg : rg);
  return { logs: [...byId.values()].sort((a, b) => a.at.localeCompare(b.at)), goals };
}
async function pullFood() {
  const F = foodState();
  const { data, sha } = await getWithSha('data/food.json');
  F.data = F.dirty ? mergeFood(data, F.data) : (data || { logs: [], goals: null });
  F.sha = sha; persistFood();
  if (F.dirty) await pushFood();
}
async function pushFood() {
  const F = foodState();
  for (let i = 0; i < 3; i++) {
    try {
      F.sha = await putJson('data/food.json', F.data, F.sha, `Food log ${today()}`);
      F.dirty = false; persistFood();
      return true;
    } catch (e) {
      if (e.status === 409 || e.status === 422) { const { data, sha } = await getWithSha('data/food.json'); F.data = mergeFood(data, F.data); F.sha = sha; }
      else throw e;
    }
  }
  return false;
}
async function saveFood(entries, msg) {
  const F = foodState();
  F.data = mergeFood(F.data, { logs: entries, goals: F.data.goals });
  F.dirty = true; persistFood();
  render();
  if (msg) toast(msg);
  try { await pushFood(); render(); } catch { toast('Saved on this device. Will sync later.'); }
}
const foodLogs = (d) => (foodState().data.logs || []).filter((l) => !l.deleted && (!d || l.date === d));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const nowHM = () => { const n = new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; };
const hOf = (hm) => { const [h, m] = String(hm || '12:00').split(':').map(Number); return h + (m || 0) / 60; };

/* ---------- goals ---------- */
// Josh's Phase Two plan (Oct–Dec 2026, "Return to Track & Muscle Build"): recomposition on a shallow deficit.
// Protein 165 g every day, fat 55 g, carbs and calories by day type. Feb target 79–80 kg at 11.5–12.5% body fat.
// No eggs, cheese, whey, avocado, meat or fish: protein comes from lentils, chickpeas, sugar beans, yoghurt, milk powder and milk.
const GOAL_DEFAULTS = {
  weight: 82.6, water: 35,
  days: { track: { kcal: 2800, p: 165, c: 410, f: 55 }, gym: { kcal: 2600, p: 165, c: 360, f: 55 }, rest: { kcal: 2100, p: 165, c: 235, f: 55 } },
};
function goals() {
  const g = foodState().data.goals || {};
  const days = {}; for (const k of ['track', 'gym', 'rest']) days[k] = { ...GOAL_DEFAULTS.days[k], ...((g.days || {})[k] || {}) };
  return { weight: latestWeight() || g.weight || GOAL_DEFAULTS.weight, water: g.water || GOAL_DEFAULTS.water, days, updated: g.updated };
}
// Which plan day each session is. His track sessions are all "track days"; the lighter Thursday counts as a gym day.
const DAY_TYPE = { 'Speed + Strength': 'track', 'Speed Endurance': 'track', 'Speed Volume': 'track', 'Sleds + Starts': 'track', 'Hills': 'track', 'Race': 'track', 'Aerobic + Isometrics': 'gym', 'Gym': 'gym', 'Other': 'gym', 'Recovery': 'rest', 'Rest': 'rest' };
const LOAD_NAMES = { track: 'Track day', gym: 'Gym day', rest: 'Rest day' };
function dayGoals(d) {
  const g = goals(), p = planFor(d), s = p && p.type ? sessionInfo(p.type) : null;
  const level = (p && p.type && (DAY_TYPE[p.type] || DAY_TYPE[LEGACY_SESSIONS[p.type]])) || 'gym';
  const t = g.days[level];
  const water = Math.round((g.weight * g.water + ((s && s.min) || 0) / 60 * 500) / 50) * 50;
  return { kcal: t.kcal, p: t.p, c: t.c, f: t.f, water, level, plan: p, session: s };
}
// Foods his plan leaves out. Still counted if he eats them, just marked.
const NOT_IN_PLAN = new Set(['Egg', 'Egg white', 'Chicken breast', 'Chicken thigh', 'Quarter chicken', 'Chicken wings', 'Chicken nuggets', 'Beef mince', 'Steak', 'Boerewors', 'Lamb chop', 'Pork chop', 'Bacon', 'Ham', 'Vienna / polony', 'Biltong', 'Tuna', 'Salmon', 'Hake / white fish', 'Fried fish (battered)', 'Pilchards', 'Cheddar cheese', 'Feta', 'Whey protein', 'Protein bar', 'Avocado', 'Burger', 'Chicken curry', 'Beef stew', 'Spaghetti bolognese', 'Meat pie']);
const SUPPS = [{ id: 'creatine', name: 'Creatine', dose: '5 g' }, { id: 'b12', name: 'B12', dose: '1000 µg' }, { id: 'iron', name: 'Iron', dose: '25 mg · alternate days, fasted, with orange juice, never with dairy' }];
const latestWeight = () => { const w = (foodState().data.logs || []).filter((l) => !l.deleted && l.kind === 'weight').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).pop(); return w ? w.kg : null; };
function weightTrend() {
  const ws = (foodState().data.logs || []).filter((l) => !l.deleted && l.kind === 'weight');
  const inRange = (a, b) => ws.filter((w) => w.date > addDays(today(), -a) && w.date <= addDays(today(), -b)).map((w) => w.kg);
  const now = inRange(7, 0), prev = inRange(14, 7);
  return { now: now.length ? avg(now) : null, prev: prev.length ? avg(prev) : null, change: now.length && prev.length ? avg(now) - avg(prev) : null, n: ws.length };
}

/* ---------- parsing what he ate ---------- */
const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, quarter: 0.25, couple: 2, few: 3, some: 1 };
const CONDIMENT = { 'Milk (full cream)': 100, 'Milk (low fat)': 100, 'Milk (fat free)': 100, Butter: 7, Honey: 10, Sugar: 4, 'Peanut butter': 16, 'Cheddar cheese': 20, Jam: 15, Mayonnaise: 10, 'Tomato sauce': 15, 'Olive oil': 7, Avocado: 50, Hummus: 30 };
const DRY_OF = { 'Lentils': 'Brown lentils (dry)', 'Kidney beans': 'Sugar beans (dry)', 'Chickpeas': 'Chickpeas (dry)', 'Rice (white, cooked)': 'Rice (dry)', 'Rice (brown, cooked)': 'Rice (dry)', 'Samp and beans': 'Sugar beans (dry)' };
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const singular = (w) => (w.length > 3 && /ies$/.test(w) ? w.slice(0, -3) + 'y' : w.length > 4 && /(oes|ches|shes|sses)$/.test(w) ? w.slice(0, -2) : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);
let PROTECT = null;
function matchFood(t) {
  const variants = [` ${t} `, ` ${t.split(' ').map(singular).join(' ')} `];
  let best = null, bestScore = 0;
  for (const food of FOODS) for (const a of food.aliases) {
    for (const v of variants) {
      const i = v.indexOf(` ${a} `);
      if (i < 0) continue;
      const score = a.length * 10 + (v.trim() === a ? 100 : 0) - i * 0.1;
      if (score > bestScore) { best = food; bestScore = score; }
    }
  }
  return best;
}
function parseMeal(text) {
  if (!PROTECT) PROTECT = FOODS.flatMap((f) => f.aliases).filter((a) => / (and|with) /.test(a)).sort((a, b) => b.length - a.length);
  let s = ' ' + norm(text).replace(/[()]/g, ' ').replace(/·/g, ',').replace(/\blow-fat\b/g, 'low fat').replace(/\s+/g, ' ') + ' ';
  for (const a of PROTECT) s = s.split(` ${a} `).join(` ${a.replace(/ /g, '_')} `);
  const parts = [];
  for (const chunk of s.split(/,|;|\+|&|\n| and | plus /)) {
    chunk.split(/ with | cooked in | made with | topped with | mixed with /).forEach((p, i) => { const q = p.replace(/_/g, ' ').trim(); if (q) parts.push({ q, side: i > 0, head: i > 0 ? parts[parts.length - 1] : null }); });
  }
  const items = [], water = [];
  for (const part of parts) {
    let t = part.q, qty = null, unit = null;
    // "brown lentils (110 g dry)": weighed dry, as his plan does
    const dry = /\b(dry|dried|uncooked|raw weight)\b/.test(t);
    if (dry) t = t.replace(/\b(dry|dried|uncooked|raw weight)\b/g, ' ').replace(/\s+/g, ' ').trim();
    let m = t.match(/^(\d+(?:[.,]\d+)?|\d+\/\d+)\s*(?:x\s+|×\s*)?/);
    if (m) { qty = m[1].includes('/') ? m[1].split('/').reduce((a, b) => a / b) : parseFloat(m[1].replace(',', '.')); t = t.slice(m[0].length); }
    else if ((m = t.match(/^(a couple of|a few|half an?|half|a quarter of|quarter|an?|one|two|three|four|five|six|seven|eight|nine|ten|couple of|few|some)\b\s*/))) {
      const w = m[1].replace(/^a /, '').split(' ')[0]; qty = NUMW[w] || 1; t = t.slice(m[0].length);
    }
    m = t.match(/^([a-z]+)\b\.?\s*(of\s+)?/);
    if (m && UNIT_WORDS[m[1]] && t.slice(m[0].length).trim()) { unit = UNIT_WORDS[m[1]]; t = t.slice(m[0].length); }
    if ((m = t.match(/\s*(?:x|×)\s*(\d+)$/))) { qty = (qty || 1) * Number(m[1]); t = t.slice(0, m.index); }
    if ((m = t.match(/\s(\d+(?:[.,]\d+)?)\s*(g|ml|kg|l)$/))) { qty = parseFloat(m[1].replace(',', '.')); unit = UNIT_WORDS[m[2]]; t = t.slice(0, m.index); }
    t = t.replace(/^(of|some|my|the)\s+/, '').trim();
    if (/^(still |sparkling |cold |a )?water$|^h2o$/.test(t)) {
      const n = qty || 1;
      const ml = unit === 'ml' ? n : unit === 'l' ? n * 1000 : unit === 'bottle' ? n * 500 : unit === 'cup' || unit === 'mug' ? n * 250 : (n > 20 ? n : n * 250);
      water.push(Math.round(ml)); continue;
    }
    let food = matchFood(t);
    if (food && dry && DRY_OF[food.name]) food = foodByName(DRY_OF[food.name]) || food;
    if (!food) { items.push({ q: part.q, food: null, grams: null }); continue; }
    let grams;
    const n = qty == null ? 1 : qty;
    if (unit === 'g' || unit === 'ml') grams = n;
    else if (unit === 'kg' || unit === 'l') grams = n * 1000;
    else if (unit === 'serving') grams = n * food.s;
    else if (unit === 'half') grams = 0.5 * food.s;
    else if (unit) grams = n * (food.u[unit] || (unit === 'slice' || unit === 'piece' ? food.s : UNIT_DEFAULT[unit] || food.s));
    else if (part.side && qty == null && CONDIMENT[food.name] != null) {
      const hot = part.head && /coffee|tea|rooibos/.test(part.head.q);
      grams = /^Milk/.test(food.name) && hot ? 30 : CONDIMENT[food.name];
    } else grams = n * food.s;
    items.push({ q: part.q, food: food.name, grams: Math.round(grams) });
  }
  return { items, water };
}
const foodByName = (n) => FOODS.find((f) => f.name === n);
// Nutrients for one logged item, or null while waiting for the overnight estimate.
function itemNutr(it) {
  if (it.food) { const f = foodByName(it.food); if (f) { const k = it.grams / 100; return Object.fromEntries(NUTR.map((x) => [x, f.v[x] * k])); } }
  const e = foodState().est[norm(it.q)];
  if (e && e.n) return Object.fromEntries(NUTR.map((x) => [x, Number(e.n[x]) || 0]));
  return null;
}
const isPending = (it) => !itemNutr(it);
function sumNutr(list) {
  const t = Object.fromEntries(NUTR.map((x) => [x, 0]));
  for (const n of list) if (n) for (const x of NUTR) t[x] += n[x] || 0;
  return t;
}
function mealNutr(l) { return sumNutr((l.items || []).map(itemNutr)); }
function dayTotals(d, uptoH = 99) {
  const meals = foodLogs(d).filter((l) => l.kind === 'meal' && hOf(l.time) <= uptoH);
  const water = foodLogs(d).filter((l) => l.kind === 'water' && hOf(l.time) <= uptoH).reduce((a, l) => a + (l.ml || 0), 0)
    + meals.reduce((a, l) => a + (l.water || 0), 0);
  return { ...sumNutr(meals.map(mealNutr)), water, meals: meals.length, pending: meals.reduce((a, l) => a + (l.items || []).filter(isPending).length, 0) };
}
// When each macro goal was reached (HH:MM) on a day.
function reachedAt(d, g) {
  const meals = foodLogs(d).filter((l) => l.kind === 'meal').sort((a, b) => a.time.localeCompare(b.time));
  const acc = { kcal: 0, p: 0, c: 0, f: 0 }, out = {};
  for (const l of meals) { const n = mealNutr(l); for (const k in acc) { acc[k] += n[k]; if (!out[k] && acc[k] >= g[k]) out[k] = l.time; } }
  return out;
}

/* ---------- energy forecast ---------- */
// A simple, explainable model on a 1–5 scale (the same scale as the evening "Energy" question):
// readiness sets the baseline, then body clock, meals, long gaps without food, the session and water move it.
// It calibrates itself against your logged evening energy over the last two weeks.
function energyAt(d, h, opts = {}) {
  const r = readiness(d);
  let e = r ? 1.8 + 2.6 * (r.score / 100) : 3;
  const gauss = (x, mu, sd) => Math.exp(-((x - mu) ** 2) / (2 * sd * sd));
  e += 0.35 * gauss(h, 10.5, 1.5) - 0.45 * gauss(h, 14.5, 1.2) + 0.2 * gauss(h, 18, 1.5) - (h > 21 ? 0.2 * (h - 21) : 0) - (h < 8 ? 0.15 * (8 - h) : 0);
  const meals = foodLogs(d).filter((l) => l.kind === 'meal').map((l) => ({ t: hOf(l.time), n: mealNutr(l) })).sort((a, b) => a.t - b.t);
  let last = 7;
  for (const m of meals) {
    if (m.t > h) break;
    last = m.t;
    const dt = h - m.t;
    e += 0.45 * Math.min(1, m.n.c / 60) * Math.exp(-dt / 2.5) + 0.1 * Math.min(1, m.n.p / 30) * Math.exp(-dt / 4);
    if (m.n.kcal > 900 && dt >= 0.5 && dt <= 1.5) e -= 0.2;
  }
  const gap = h - last;
  if (gap > 4) e -= Math.min(0.8, 0.12 * (gap - 4));
  const p = planFor(d), s = p && p.type ? sessionInfo(p.type) : null;
  if (s && s.min && p.time && /^\d\d:\d\d$/.test(p.time)) {
    const T = hOf(p.time), end = T + s.min / 60;
    if (h >= T && h <= end) e += 0.2;
    else if (h > end) e -= 0.5 * (s.rpe / 9) * Math.exp(-(h - end) / 2.5);
  }
  if (!opts.noWater && d === today() && h <= hOf(nowHM())) {
    const g = dayGoals(d), pace = g.water * Math.max(0, Math.min(1, (h - 7) / 14));
    if (pace - dayTotals(d, h).water > 600) e -= 0.25;
  }
  if (!opts.raw) e += energyBias();
  return Math.max(1, Math.min(5, e));
}
let BIAS_ = { key: null, v: 0 };
function energyBias() {
  const key = today() + ':' + foodLogs().length + ':' + sortedDays().length;
  if (BIAS_.key === key) return BIAS_.v;
  const diffs = [];
  for (let i = 1; i <= 14; i++) {
    const d = addDays(today(), -i), ev = day(d).evening;
    if (!ev || !ev.energy || !foodLogs(d).some((l) => l.kind === 'meal')) continue;
    diffs.push(ev.energy - energyAt(d, 20, { raw: true, noWater: true }));
  }
  BIAS_ = { key, v: diffs.length >= 3 ? Math.max(-1, Math.min(1, avg(diffs))) : 0 };
  return BIAS_.v;
}
function fuelTips(d) {
  if (d !== today()) return [];
  const tips = [], now = hOf(nowHM()), g = dayGoals(d), tot = dayTotals(d);
  const p = g.plan, s = g.session;
  const meals = foodLogs(d).filter((l) => l.kind === 'meal').map((l) => hOf(l.time));
  const lastMeal = meals.length ? Math.max(...meals.filter((t) => t <= now), 0) : 0;
  if (s && s.min && p.time && /^\d\d:\d\d$/.test(p.time)) {
    const T = hOf(p.time), end = T + s.min / 60;
    if (now < T && T - now <= 3.5 && (T - (lastMeal || 0)) > 3) tips.push(`Your ${p.type} session is at ${p.time}. Eat 40–60 g of carbs about 90 minutes before it, e.g. your 2 slices of brown bread and a banana.`);
    if (now >= end && now - end <= 2.5) {
      const post = foodLogs(d).filter((l) => l.kind === 'meal' && hOf(l.time) >= end).reduce((a, l) => a + mealNutr(l).p, 0);
      if (post < 25) tips.push('Session done. Get 30–40 g of protein and some carbs in the next hour, e.g. 250 g low-fat yoghurt with milk powder, or your lentil and bean dinner.');
    }
  }
  const pace = g.water * Math.max(0, Math.min(1, (now - 7) / 14));
  if (pace - tot.water > 500) tips.push(`You’re ${fmtL(pace - tot.water)} behind on water for this time of day. Drink a big glass now.`);
  if (now >= 15 && tot.p < g.p * 0.45) tips.push(`Protein is at ${Math.round(tot.p)} g of ${g.p} g. Lean on your plan’s heavy hitters: yoghurt with milk powder, lentils, chickpeas, milk.`);
  if (now >= 20 && tot.kcal < g.kcal * 0.7 && tot.meals) tips.push(`You’re about ${Math.round(g.kcal - tot.kcal)} kcal short today. Your plan is a shallow deficit on purpose: a big one switches off muscle building. Have a proper dinner.`);
  // Plan red line: protein under target 3 days running
  const last3 = [1, 2, 3].map((i) => addDays(d, -i)).filter((x) => foodLogs(x).some((l) => l.kind === 'meal'));
  if (last3.length === 3 && last3.every((x) => dayTotals(x).p < dayGoals(x).p)) tips.unshift(`Protein has been under ${g.p} g for 3 days. Your plan says fix this before anything else: it is the only thing protecting muscle in a deficit.`);
  // Iron: tea or coffee within an hour of a legume meal blocks absorption
  const ms = foodLogs(d).filter((l) => l.kind === 'meal');
  const legume = ms.filter((l) => (l.items || []).some((it) => /lentil|bean|chickpea/i.test(it.food || '')));
  const tea = ms.filter((l) => (l.items || []).some((it) => /Coffee|Tea/.test(it.food || '')));
  if (legume.some((a) => tea.some((b) => Math.abs(hOf(a.time) - hOf(b.time)) < 1))) tips.push('Tea or coffee within an hour of a legume meal blocks most of its iron. Keep them an hour apart, and add lemon to the dal.');
  const w = weightTrend();
  if (w.change != null && w.change < -0.6) tips.unshift(`You’re losing ${Math.abs(w.change).toFixed(1)} kg a week. Your plan’s red line: add 250 kcal to training days.`);
  return tips.slice(0, 3);
}

/* ---------- views ---------- */
const fmtL = (ml) => (ml >= 1000 ? `${(ml / 1000).toFixed(ml % 1000 ? 2 : 1).replace(/0$/, '')} L` : `${Math.round(ml)} ml`);
const fmtN = (v, k) => (k === 'kcal' ? Math.round(v) : v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v) : (Math.round(v * 10) / 10));
function macroBars(tot, g, reached) {
  const rows = [['kcal', 'Calories', 'kcal'], ['p', 'Protein', 'g'], ['c', 'Carbs', 'g'], ['f', 'Fat', 'g']];
  return rows.map(([k, label, u]) => {
    const pct = g[k] ? tot[k] / g[k] : 0, hit = pct >= 1;
    const over = k === 'f' && pct > 1.25;
    return `<div class="macro"><div class="macro-top"><span>${label}</span><span><b>${Math.round(tot[k])}</b> / ${g[k]} ${u}${hit ? ` <em class="${over ? 'over' : 'hit'}">${over ? 'over' : '✓'} ${reached[k] ? 'at ' + reached[k] : ''}</em>` : ''}</span></div>
      <div class="mbar big"><i style="width:${Math.min(100, pct * 100).toFixed(1)}%" class="${hit ? (over ? 'over' : 'hit') : ''}"></i></div></div>`;
  }).join('');
}
// Step chart: % of each macro goal through the day; the 100% line shows when each was reached.
function progressChart(d, g) {
  const meals = foodLogs(d).filter((l) => l.kind === 'meal').sort((a, b) => a.time.localeCompare(b.time));
  if (!meals.length) return '';
  const W = 340, H = 150, P = { l: 30, r: 8, t: 8, b: 18 }, h0 = 5, h1 = 24;
  const x = (h) => P.l + ((Math.max(h0, Math.min(h1, h)) - h0) / (h1 - h0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - Math.min(1.3, v) / 1.3) * (H - P.t - P.b);
  const cols = { kcal: '#FF8A00', p: '#3DDC97', c: '#7FB8FF', f: '#C1B8FF' };
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}">`;
  for (const v of [0, 0.5, 1]) svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 1 ? 'rgba(255,255,255,.3)' : 'rgba(255,255,255,.07)'}" ${v === 1 ? 'stroke-dasharray="3 3"' : ''}/><text x="${P.l - 4}" y="${y(v) + 3}" fill="#7D7487" font-size="9" text-anchor="end">${v * 100}%</text>`;
  for (const hh of [6, 9, 12, 15, 18, 21, 24]) svg += `<text x="${x(hh)}" y="${H - 4}" fill="#7D7487" font-size="9" text-anchor="middle">${pad(hh % 24)}:00</text>`;
  const endH = d === today() ? hOf(nowHM()) : 24;
  for (const k of ['kcal', 'p', 'c', 'f']) {
    let acc = 0, path = `M${x(h0)},${y(0)}`;
    for (const l of meals) { const t = hOf(l.time); path += `L${x(t)},${y(acc / g[k])}`; acc += mealNutr(l)[k]; path += `L${x(t)},${y(acc / g[k])}`; }
    path += `L${x(Math.max(endH, hOf(meals[meals.length - 1].time)))},${y(acc / g[k])}`;
    svg += `<path d="${path}" fill="none" stroke="${cols[k]}" stroke-width="2" stroke-linejoin="round"/>`;
  }
  for (const l of meals) svg += `<circle cx="${x(hOf(l.time))}" cy="${H - P.b}" r="2.5" fill="#fff" opacity=".5"/>`;
  return svg + '</svg>' + legend([[cols.kcal, 'Calories'], [cols.p, 'Protein'], [cols.c, 'Carbs'], [cols.f, 'Fat']]) + '<p class="tiny" style="margin-top:4px">Each step is a meal. Crossing the dashed line = goal reached.</p>';
}
function waterChart(d, g) {
  const logs = [...foodLogs(d).filter((l) => l.kind === 'water').map((l) => ({ t: hOf(l.time), ml: l.ml })), ...foodLogs(d).filter((l) => l.kind === 'meal' && l.water).map((l) => ({ t: hOf(l.time), ml: l.water }))].sort((a, b) => a.t - b.t);
  const W = 340, H = 120, P = { l: 34, r: 8, t: 8, b: 18 }, h0 = 6, h1 = 23;
  const top = Math.max(g.water * 1.15, logs.reduce((a, l) => a + l.ml, 0) * 1.05);
  const x = (h) => P.l + ((Math.max(h0, Math.min(h1, h)) - h0) / (h1 - h0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - v / top) * (H - P.t - P.b);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}">`;
  for (const v of [0, g.water / 2, g.water]) svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.07)"/><text x="${P.l - 4}" y="${y(v) + 3}" fill="#7D7487" font-size="9" text-anchor="end">${(v / 1000).toFixed(1)}L</text>`;
  for (const hh of [6, 9, 12, 15, 18, 21]) svg += `<text x="${x(hh)}" y="${H - 4}" fill="#7D7487" font-size="9" text-anchor="middle">${pad(hh)}:00</text>`;
  svg += `<path d="M${x(7)},${y(0)}L${x(21)},${y(g.water)}L${x(23)},${y(g.water)}" stroke="rgba(127,184,255,.45)" stroke-dasharray="4 3" fill="none"/>`;
  let acc = 0, path = `M${x(h0)},${y(0)}`;
  for (const l of logs) { path += `L${x(l.t)},${y(acc)}`; acc += l.ml; path += `L${x(l.t)},${y(acc)}`; }
  const endH = d === today() ? hOf(nowHM()) : 23;
  path += `L${x(Math.max(endH, logs.length ? logs[logs.length - 1].t : h0))},${y(acc)}`;
  svg += `<path d="${path}" fill="none" stroke="#7FB8FF" stroke-width="2.4" stroke-linejoin="round"/>`;
  return svg + '</svg>' + legend([['#7FB8FF', 'Drunk so far'], ['rgba(127,184,255,.45)', 'On-track pace (07:00–21:00)']]);
}
function energyChart(d) {
  const W = 340, H = 130, P = { l: 22, r: 8, t: 8, b: 18 }, h0 = 6, h1 = 23.5;
  const x = (h) => P.l + ((h - h0) / (h1 - h0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - 1) / 4) * (H - P.t - P.b);
  const now = d === today() ? hOf(nowHM()) : 24;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}">`;
  for (const v of [1, 3, 5]) svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.07)"/><text x="${P.l - 4}" y="${y(v) + 3}" fill="#7D7487" font-size="9" text-anchor="end">${v}</text>`;
  for (const hh of [6, 9, 12, 15, 18, 21]) svg += `<text x="${x(hh)}" y="${H - 4}" fill="#7D7487" font-size="9" text-anchor="middle">${pad(hh)}:00</text>`;
  const p = planFor(d), s = p && p.type ? sessionInfo(p.type) : null;
  if (s && s.min && p.time && /^\d\d:\d\d$/.test(p.time)) { const T = hOf(p.time); svg += `<rect x="${x(T)}" y="${P.t}" width="${Math.max(2, x(T + s.min / 60) - x(T))}" height="${H - P.t - P.b}" fill="rgba(255,138,0,.12)"/><text x="${x(T) + 3}" y="${P.t + 9}" fill="#FFB561" font-size="8">${esc(p.type)}</text>`; }
  let past = '', fut = '';
  for (let h = h0; h <= h1 + 0.001; h += 0.25) {
    const pt = `${x(h).toFixed(1)},${y(energyAt(d, h)).toFixed(1)}`;
    if (h <= now) past += (past ? 'L' : 'M') + pt;
    if (h >= now - 0.25) fut += (fut ? 'L' : 'M') + pt;
  }
  svg += `<path d="${past}" fill="none" stroke="#3DDC97" stroke-width="2.4"/>`;
  if (now < 24) svg += `<path d="${fut}" fill="none" stroke="#3DDC97" stroke-width="2" stroke-dasharray="4 3" opacity=".7"/>`;
  for (const l of foodLogs(d).filter((m) => m.kind === 'meal')) svg += `<circle cx="${x(Math.max(h0, hOf(l.time)))}" cy="${H - P.b - 3}" r="2.5" fill="#FF8A00"/>`;
  return svg + '</svg>' + legend([['#3DDC97', 'Predicted energy (1–5)'], ['#FF8A00', 'Meals'], ['rgba(255,138,0,.4)', 'Session']]);
}
function microCard(tot, d) {
  const keys = ['fib', 'fe', 'ca', 'mg', 'zn', 'k', 'na', 'vd', 'b12', 'fol', 'vc', 'sug'];
  const row = (k) => {
    const info = NUTR_INFO[k], v = tot[k];
    const target = info.rda || info.max, pct = target ? v / target : 0;
    const bad = info.max && v > info.max;
    return `<div class="ready-part"><span>${info.label}</span><div class="mbar"><i style="width:${Math.min(100, pct * 100).toFixed(0)}%" class="${bad ? 'over' : pct >= 1 ? 'hit' : ''}"></i></div><b>${fmtN(v)}${info.unit === 'g' ? 'g' : ' ' + info.unit}</b></div>`;
  };
  // Lows this week: average across logged days under 70% of target
  const days = []; for (let i = 0; i < 7; i++) { const dd = addDays(d, -i); if (foodLogs(dd).some((l) => l.kind === 'meal')) days.push(dayTotals(dd)); }
  const lows = days.length >= 3 ? keys.filter((k) => NUTR_INFO[k].rda && avg(days.map((t) => t[k])) < NUTR_INFO[k].rda * 0.7) : [];
  const high = days.length >= 3 && avg(days.map((t) => t.na)) > NUTR_INFO.na.max;
  const why = { fe: 'red meat, spinach, lentils, fortified cereal', ca: 'milk, yoghurt, cheese, pilchards', vd: 'sunlight, eggs, salmon, pilchards', mg: 'nuts, seeds, oats, spinach', zn: 'beef, chicken thighs, seeds', k: 'potatoes, bananas, beans', fib: 'oats, beans, fruit, veg', fol: 'spinach, lentils, chickpeas', b12: 'meat, eggs, dairy', vc: 'oranges, peppers, kiwi, broccoli' };
  return `<details class="card"><summary><h3 style="margin:0">Micronutrients</h3><div class="tiny">${lows.length ? `Running low this week: <b style="color:#FFB561">${lows.map((k) => NUTR_INFO[k].label).join(', ')}</b>` : days.length >= 3 ? 'Nothing running low this week.' : 'Tracked in the background. Tap to see today.'}</div></summary>
    <div style="margin-top:10px">${keys.map(row).join('')}</div>
    ${lows.length ? `<p class="small" style="margin-top:8px">${lows.map((k) => `<b>${NUTR_INFO[k].label}</b>: ${why[k] || ''}`).join('<br>')}</p>` : ''}
    ${high ? '<p class="small" style="margin-top:6px">Sodium has averaged above 3 500 mg. On hard sweaty days that’s fine; otherwise watch processed meat, crisps and sauces.</p>' : ''}
    <p class="tiny" style="margin-top:8px">Bars show today against a daily target for an active man your age. Estimates from a food list, so treat them as a guide. Vitamin D mostly comes from sunlight.</p></details>`;
}
// His plan's track day, meal by meal (Phase Two). On gym and rest days the 15:30 snack drops.
const PLAN_MEALS = [
  { t: '07:00', n: 'Breakfast', text: '55 g oats cooked in 350 ml low-fat milk, 1 banana, 10 g peanut butter' },
  { t: '10:00', n: 'Mid-morning', text: 'roasted chickpeas (80 g dry), 15 g raw peanuts, 250 g low-fat plain yoghurt' },
  { t: '13:00', n: 'Lunch', text: 'brown lentil dal (110 g dry), 200 g spinach, mixed veg, 1 tsp oil, lemon' },
  { t: '15:30', n: 'Pre-track', text: '2 slices brown bread, 1 banana', only: 'track' },
  { t: '18:45', n: 'Dinner', text: 'brown lentils (70 g dry), sugar beans (45 g dry), rice (40 g dry), kale, mixed veg, tomato' },
  { t: '21:00', n: 'Evening', text: '250 g low-fat plain yoghurt, 60 g low-fat milk powder' },
];
function previewHtml() {
  const t = FUEL_UI.text.trim();
  if (!t) return '';
  const { items, water } = parseMeal(t);
  const rows = items.map((it) => {
    const n = itemNutr(it);
    const off = it.food && NOT_IN_PLAN.has(it.food) ? ' <span class="tag-off">not in plan</span>' : '';
    return `<div class="pv-row ${n ? '' : 'pend'}"><span>${esc(it.q)}${off}</span><span>${n ? `${esc(it.food)} · ${it.grams} g · <b>${Math.round(n.kcal)}</b> kcal · ${fmtN(n.p)} g P` : 'Not on the list: Claude estimates it overnight'}</span></div>`;
  });
  if (water.length) rows.push(`<div class="pv-row"><span>water</span><span>${fmtL(water.reduce((a, b) => a + b, 0))} added to water</span></div>`);
  const tot = sumNutr(items.map(itemNutr));
  return rows.join('') + (items.length ? `<div class="pv-tot">≈ ${Math.round(tot.kcal)} kcal · P ${Math.round(tot.p)} g · C ${Math.round(tot.c)} g · F ${Math.round(tot.f)} g</div>` : '');
}
// Four ring gauges across the top of Fuel
function gaugeDeck(tot, g, reached) {
  const R = 26, C = 2 * Math.PI * R;
  const one = (k, label, u, col) => {
    const pct = g[k] ? tot[k] / g[k] : 0, over = k === 'f' && pct > 1.15, hit = pct >= 1 && !over;
    const c = over ? 'var(--bad)' : hit ? 'var(--good)' : col;
    return `<div class="gauge"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="${R}" class="g-track"/><circle cx="32" cy="32" r="${R}" class="g-val" style="stroke:${c}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - Math.min(1, pct))).toFixed(1)}" transform="rotate(-90 32 32)"/><text x="32" y="36" text-anchor="middle">${Math.round(pct * 100)}%</text></svg>
      <div class="g-k">${label}</div><div class="g-v">${Math.round(tot[k])}<small>/${g[k]}${u}</small></div>${reached[k] ? `<div class="g-at">✓ ${reached[k]}</div>` : ''}</div>`;
  };
  return `<div class="deck gauges">${one('kcal', 'Kcal', '', 'var(--acc)')}${one('p', 'Protein', 'g', 'var(--acc)')}${one('c', 'Carbs', 'g', 'var(--acc-2)')}${one('f', 'Fat', 'g', 'var(--acc-2)')}</div>`;
}
function suppCard(d) {
  const taken = (id, day) => foodLogs(day).some((l) => l.kind === 'supp' && l.supp === id);
  const ironYesterday = taken('iron', addDays(d, -1));
  return `<div class="card t3">${ph('SUP.03', 'Supplements')}<div class="supp-row">${SUPPS.map((x) => {
    const on = taken(x.id, d), skip = x.id === 'iron' && ironYesterday && !on;
    return `<button class="supp ${on ? 'on' : ''} ${skip ? 'skip' : ''}" data-action="fuelsupp" data-value="${x.id}"><span class="supp-dot"></span><b>${x.name}</b><small>${on ? 'Taken' : skip ? 'Off day' : x.dose.split(' · ')[0]}</small></button>`;
  }).join('')}</div><p class="tiny" style="margin-top:8px">Iron on alternate days, in the morning, fasted, with orange juice. Never with dairy or within an hour of tea or coffee.</p></div>`;
}
function weightCard() {
  const w = weightTrend(), last = latestWeight();
  return `<div class="card t3">${ph('MASS.07', 'Body weight', 'Phase Two')}<div class="weigh"><div class="weigh-v">${last ? last.toFixed(1) : '--.-'}<small> kg</small></div>
    <div class="weigh-meta">${w.change != null ? `<span class="${w.change < -0.6 ? 'bad' : 'ok'}">${w.change > 0 ? '+' : ''}${w.change.toFixed(2)} kg</span> vs last week` : 'Weigh in once or twice a week, same time, after waking.'}<br><span class="tiny">Plan: 81 kg in Dec, 79–80 kg by Feb. Lose under 0.6 kg a week.</span></div></div>
    <div class="fuel-row"><input class="field" inputmode="decimal" placeholder="82.4" data-action="fuelkg" value="${esc(FUEL_UI.kg || '')}" style="width:110px"><button class="btn" data-action="fuelweigh" style="flex:1">Log weight</button></div></div>`;
}
function viewFuel() {
  const t = today(), d = FUEL_UI.date || t;
  if (!FUEL_UI.time) FUEL_UI.time = nowHM();
  const g = dayGoals(d), tot = dayTotals(d), reached = reachedAt(d, g);
  const isToday = d === t;
  let html = `<div class="top"><div><div class="eyebrow">Fuel systems · Phase Two</div><h1>Fuel</h1><div class="sub fuel-nav"><button data-action="fuelday" data-value="-1" aria-label="Previous day">‹</button>${isToday ? 'Today' : fmtDay(d, { weekday: 'long', day: 'numeric', month: 'short' })}${isToday ? '' : '<button data-action="fuelday" data-value="1" aria-label="Next day">›</button>'}</div></div><div class="badge-day ${g.level}">${LOAD_NAMES[g.level]}</div></div>`;
  const p = g.plan;
  html += gaugeDeck(tot, g, reached);
  html += `<div class="readout"><span>${p && p.type && p.type !== 'Rest' ? `${esc(p.type)}${p.time && p.time !== 'Not sure yet' ? ' · ' + esc(p.time) : ''}` : 'No session'}</span><span>Water ${fmtL(tot.water)} / ${fmtL(g.water)}</span></div>`;
  for (const tip of fuelTips(d)) html += `<div class="card flag info"><div class="bar"></div><div><span class="small">${esc(tip)}</span></div></div>`;
  const loggedTexts = new Set(foodLogs(d).filter((l) => l.kind === 'meal').map((l) => norm(l.text)));
  const planChips = PLAN_MEALS.filter((m) => !m.only || m.only === g.level).map((m) => `<button class="plan-chip ${loggedTexts.has(norm(m.text)) ? 'done' : ''}" data-action="fuelplan" data-value="${esc(m.text)}"><b>${m.t}</b> ${m.n}</button>`).join('');
  html += `<div class="card t1">${ph('INP.00', 'Log what you ate')}
    <div class="tiny" style="margin-bottom:6px">From your plan, tap to fill in (edit if it was different):</div><div class="chips plan-chips" style="margin-bottom:10px">${planChips}</div>
    <textarea data-action="fueltext" placeholder="e.g. 55 g oats cooked in 350 ml low-fat milk, banana, 10 g peanut butter" style="min-height:72px">${esc(FUEL_UI.text)}</textarea>
    <div id="fuel-preview" class="fuel-preview">${previewHtml()}</div>
    <div class="fuel-row"><label class="tiny">Time</label><input type="time" class="field" data-action="fueltime" value="${esc(isToday ? FUEL_UI.time : '12:00')}" style="width:120px"><button class="btn primary" data-action="fueladd" style="flex:1">Log it</button></div>
    ${recentChips()}</div>`;
  html += `<div class="card t2">${ph('FUEL.01', 'Macros', LOAD_NAMES[g.level])}${macroBars(tot, g, reached)}${tot.pending ? `<p class="tiny" style="margin-top:6px">${tot.pending} item${tot.pending > 1 ? 's' : ''} waiting for Claude’s estimate overnight, not counted yet.</p>` : ''}${progressChart(d, g)}</div>`;
  html += `<div class="card t1">${ph('H2O.02', 'Water', fmtL(tot.water) + ' / ' + fmtL(g.water), tot.water >= g.water ? 'good' : '')}
    <div class="chips" style="margin-bottom:8px">${[250, 500, 750].map((ml) => `<button data-action="fuelwater" data-value="${ml}">+${ml} ml</button>`).join('')}<button data-action="fuelwaterundo">Undo</button></div>${waterChart(d, g)}</div>`;
  html += suppCard(d);
  html += `<div class="card t4">${ph('NRG.04', 'Energy forecast', 'Model')}${energyChart(d)}<p class="tiny" style="margin-top:6px">${isToday ? 'Solid = so far, dashed = prediction. ' : ''}Built from your readiness, body clock, meals, gaps without food, your session and water${energyBias() ? `, adjusted by ${energyBias() > 0 ? '+' : ''}${r1(energyBias())} to match how you’ve actually rated your energy` : ''}. Log meals to keep it honest.</p></div>`;
  const meals = foodLogs(d).filter((l) => l.kind === 'meal').sort((a, b) => a.time.localeCompare(b.time));
  html += `<div class="card t2">${ph('LOG.05', isToday ? 'Today’s meals' : 'That day’s meals', meals.length + ' logged')}${meals.length ? meals.map((l) => { const n = mealNutr(l), pend = (l.items || []).filter(isPending).length; return `<div class="meal"><div class="meal-t">${esc(l.time)}</div><div class="meal-x"><div>${esc(l.text)}</div><div class="tiny">${Math.round(n.kcal)} kcal · P ${Math.round(n.p)} · C ${Math.round(n.c)} · F ${Math.round(n.f)}${pend ? ` · ${pend} to estimate` : ''}</div></div><button class="bm-x" data-action="fueldel" data-value="${l.id}" aria-label="Delete meal">×</button></div>`; }).join('') : '<p class="small muted">Nothing logged yet.</p>'}</div>`;
  html += microCard(tot, d);
  html += weightCard();
  html += goalsCard();
  return html;
}
function recentChips() {
  const plan = new Set(PLAN_MEALS.map((m) => norm(m.text)));
  const seen = new Set(), out = [];
  for (const l of [...foodLogs()].filter((x) => x.kind === 'meal').reverse()) { const k = norm(l.text); if (!seen.has(k) && !plan.has(k)) { seen.add(k); out.push(l.text); } if (out.length >= 5) break; }
  return out.length ? `<div class="tiny" style="margin:10px 0 6px">Again?</div><div class="chips">${out.map((x) => `<button data-action="fuelagain" data-value="${esc(x)}">${esc(x.length > 34 ? x.slice(0, 32) + '…' : x)}</button>`).join('')}</div>` : '';
}
function goalsCard() {
  const g = goals();
  const cell = (k, f) => `<input class="field" inputmode="numeric" data-action="fuelgoal" data-key="days.${k}.${f}" value="${g.days[k][f]}">`;
  return `<details class="card"${FUEL_UI.goalsOpen ? ' open' : ''}><summary><h3 style="margin:0">Your targets</h3><div class="tiny">From your Phase Two plan · protein ${g.days.track.p} g every day · fat ${g.days.track.f} g</div></summary>
    <div class="goal-table" style="margin-top:12px"><span></span><span>kcal</span><span>P g</span><span>C g</span><span>F g</span>
      ${['track', 'gym', 'rest'].map((k) => `<span>${LOAD_NAMES[k].replace(' day', '')}</span>${cell(k, 'kcal')}${cell(k, 'p')}${cell(k, 'c')}${cell(k, 'f')}`).join('')}</div>
    <label class="goal-in" style="margin-top:10px"><span>Water (ml per kg of body weight)</span><input class="field" inputmode="numeric" data-action="fuelgoal" data-key="water" value="${g.water}"></label>
    <button class="btn full" data-action="fuelgoalsave" style="margin-top:10px">Save targets</button>
    <p class="tiny" style="margin-top:8px">Track days: Speed + Strength, Speed Endurance, Speed Volume, Sleds + Starts, Hills, races. Gym day: Aerobic + Isometrics and gym-only days. Rest: Sunday and recovery days. Water adds 500 ml per hour of training and uses your latest weigh-in. Your plan’s red lines: protein under target 3 days running, losing more than 0.6 kg a week, gym lifts dropping more than 10%.</p></details>`;
}
// Compact card for the Today screen
function fuelSummary(d) {
  const g = dayGoals(d), tot = dayTotals(d);
  if (!tot.meals && !tot.water) return `<button class="cta" data-action="tab" data-tab="fuel"><div><b>Fuel</b><span>Log what you eat and drink today · ${LOAD_NAMES[g.level].toLowerCase()}</span></div><div class="arrow">→</div></button>`;
  const mini = (label, v, goal, u) => `<div class="mini"><span>${label}</span><div class="mbar"><i style="width:${Math.min(100, (v / goal) * 100).toFixed(0)}%" class="${v >= goal ? 'hit' : ''}"></i></div><b>${u === 'L' ? r1(v) : Math.round(v)}${u}</b></div>`;
  const e = energyAt(d, Math.min(23, hOf(nowHM()) + 2));
  return `<div class="card t2" data-action="tab" data-tab="fuel" style="cursor:pointer">${ph('FUEL.03', 'Fuel', LOAD_NAMES[g.level])}
    ${mini('Calories', tot.kcal, g.kcal, '')}${mini('Protein', tot.p, g.p, 'g')}${mini('Carbs', tot.c, g.c, 'g')}${mini('Water', tot.water / 1000, g.water / 1000, 'L')}
    <p class="tiny" style="margin-top:6px">Energy in 2 hours: about ${r1(e)}/5. Tap for details.</p></div>`;
}
function fuelTrendCard(n) {
  const days = []; for (let i = n - 1; i >= 0; i--) days.push(addDays(today(), -i));
  const logged = days.filter((d) => foodLogs(d).some((l) => l.kind === 'meal'));
  if (logged.length < 2) return `<div class="card"><h3>Fuel</h3><p class="small muted">Log meals on the Fuel tab. Protein, calories and water trends show here from two days.</p></div>`;
  const pct = (k) => (d) => { if (!foodLogs(d).some((l) => l.kind === 'meal')) return null; const g = dayGoals(d); return Math.round((dayTotals(d)[k] / g[k]) * 100); };
  const wpct = (d) => { const w = dayTotals(d).water; return w ? Math.round((w / dayGoals(d).water) * 100) : null; };
  const hitP = logged.filter((d) => dayTotals(d).p >= dayGoals(d).p).length;
  return `<div class="card"><h3>Fuel · % of daily target</h3>${lineChart([{ pts: seriesFor(pct('p'), n), color: '#3DDC97' }, { pts: seriesFor(pct('kcal'), n), color: '#FF8A00' }, { pts: seriesFor(wpct, n), color: '#7FB8FF' }], { min: 0, max: 150, h: 130, smooth: 3, yfmt: (v) => Math.round(v) + '%' })}${legend([['#3DDC97', 'Protein'], ['#FF8A00', 'Calories'], ['#7FB8FF', 'Water']])}
    <p class="tiny" style="margin-top:6px">Protein target hit on ${hitP} of ${logged.length} logged days.</p></div>`;
}

/* ---------- events (called from app.js) ---------- */
function fuelInput(a, el) {
  if (a === 'fueltext') { FUEL_UI.text = el.value; const pv = document.getElementById('fuel-preview'); if (pv) pv.innerHTML = previewHtml(); }
  else if (a === 'fueltime') FUEL_UI.time = el.value;
  else if (a === 'fuelkg') FUEL_UI.kg = el.value;
}
function fuelClick(a, el) {
  const d = FUEL_UI.date || today();
  if (a === 'fuelday') { const nd = addDays(d, Number(el.dataset.value)); FUEL_UI.date = nd >= today() ? null : nd; render(); }
  else if (a === 'fuelagain') { FUEL_UI.text = el.dataset.value; render(); const ta = document.querySelector('[data-action="fueltext"]'); if (ta) ta.focus(); }
  else if (a === 'fueladd') {
    const text = FUEL_UI.text.trim();
    if (!text) { toast('Type what you ate first.'); return; }
    const { items, water } = parseMeal(text);
    const time = (d === today() ? FUEL_UI.time || nowHM() : (document.querySelector('[data-action="fueltime"]') || {}).value || '12:00');
    const at = new Date().toISOString();
    const entry = { id: newId(), at, updated: at, date: d, time, kind: 'meal', text, items, water: water.reduce((x, y) => x + y, 0) || undefined };
    if (!items.length) { entry.kind = 'water'; entry.ml = entry.water; delete entry.items; delete entry.water; }
    FUEL_UI.text = ''; FUEL_UI.time = '';
    const n = sumNutr(items.map(itemNutr)), pend = items.filter(isPending).length;
    saveFood([entry], items.length ? `Logged · ${Math.round(n.kcal)} kcal, ${Math.round(n.p)} g protein${pend ? ` · ${pend} to estimate overnight` : ''}` : 'Water logged');
  } else if (a === 'fuelwater') {
    const at = new Date().toISOString();
    saveFood([{ id: newId(), at, updated: at, date: d, time: d === today() ? nowHM() : '12:00', kind: 'water', ml: Number(el.dataset.value) }], `+${el.dataset.value} ml`);
  } else if (a === 'fuelwaterundo') {
    const w = foodLogs(d).filter((l) => l.kind === 'water').sort((x, y) => x.at.localeCompare(y.at)).pop();
    if (!w) { toast('No water logged to undo.'); return; }
    saveFood([{ ...w, deleted: true, updated: new Date().toISOString() }], `Removed ${w.ml} ml`);
  } else if (a === 'fueldel') {
    const l = foodLogs().find((x) => x.id === el.dataset.value);
    if (l && confirm(`Delete “${l.text}”?`)) saveFood([{ ...l, deleted: true, updated: new Date().toISOString() }], 'Meal deleted');
  } else if (a === 'fuelplan') {
    FUEL_UI.text = el.dataset.value; if (d === today()) FUEL_UI.time = nowHM(); render();
  } else if (a === 'fuelsupp') {
    const id = el.dataset.value, had = foodLogs(d).find((l) => l.kind === 'supp' && l.supp === id), at = new Date().toISOString();
    if (had) saveFood([{ ...had, deleted: true, updated: at }], 'Unticked');
    else saveFood([{ id: newId(), at, updated: at, date: d, time: d === today() ? nowHM() : '08:00', kind: 'supp', supp: id }], (SUPPS.find((x) => x.id === id) || {}).name + ' ✓');
  } else if (a === 'fuelweigh') {
    const kg = parseFloat(String(FUEL_UI.kg || '').replace(',', '.'));
    if (isNaN(kg) || kg < 40 || kg > 200) { toast('Type your weight in kg, e.g. 82.4'); return; }
    const at = new Date().toISOString(); FUEL_UI.kg = '';
    saveFood([{ id: newId(), at, updated: at, date: d, time: d === today() ? nowHM() : '07:00', kind: 'weight', kg: Math.round(kg * 10) / 10 }], 'Weight logged');
  } else if (a === 'fuelgoalsave') {
    const g = goals(); delete g.weight;
    document.querySelectorAll('[data-action="fuelgoal"]').forEach((inp) => {
      const v = parseFloat(String(inp.value).replace(',', '.')); if (isNaN(v) || v <= 0) return;
      const k = inp.dataset.key.split('.'); if (k.length === 3) g.days[k[1]][k[2]] = v; else g[k[0]] = v;
    });
    g.updated = new Date().toISOString();
    const F = foodState(); F.data.goals = g; F.dirty = true; persistFood(); FUEL_UI.goalsOpen = false;
    render(); toast('Targets saved');
    pushFood().catch(() => toast('Saved on this device. Will sync later.'));
  }
}
