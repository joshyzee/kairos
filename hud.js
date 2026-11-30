/* Kairos · HUD pieces for the Today screen: the core ring instrument, coded panel headers,
   the schedule panel with a live countdown, the briefing log and the status bar.
   Loaded before app.js; functions only run once app.js has loaded. */
'use strict';

// Panel header: CODE · TITLE ............ [■ BADGE]
function ph(code, title, badge = '', tone = '') {
  return `<h3 class="ph"><span class="code">${code}</span><span class="ttl">${title}</span>${badge ? `<span class="badge ${tone}">${badge}</span>` : ''}</h3>`;
}
const PALETTES = [['kairos', 'Kairos'], ['ember', 'Ember'], ['aurora', 'Aurora'], ['ice', 'Ice']];

/* ---------- the core: concentric rings ---------- */
function coreRing(t) {
  const r = readiness(t), g = dayGoals(t), tot = dayTotals(t);
  const sleep = totalSleep(t);
  const pct = (a, b) => (b ? Math.max(0, a / b) : 0);
  const vals = {
    sleep: sleep != null ? pct(sleep, 8) : 0,
    kcal: pct(tot.kcal, g.kcal), p: pct(tot.p, g.p), water: pct(tot.water, g.water),
  };
  const W = 340, c = W / 2;
  const C = (rad) => 2 * Math.PI * rad;
  // a value arc on its own track; seg > 0 cuts it into instrument segments
  const arc = (rad, v, col, w, seg = 0) => {
    const len = C(rad), on = Math.min(1, v) * len;
    let s = `<circle cx="${c}" cy="${c}" r="${rad}" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="${w}"/>`;
    s += `<circle cx="${c}" cy="${c}" r="${rad}" fill="none" stroke="${col}" stroke-width="${w}" stroke-dasharray="${on.toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 ${c} ${c})" class="glow"/>`;
    if (seg) s += `<circle cx="${c}" cy="${c}" r="${rad}" fill="none" stroke="var(--panel-solid)" stroke-width="${w + 1}" stroke-dasharray="1.6 ${(len / seg - 1.6).toFixed(2)}" transform="rotate(-90 ${c} ${c})"/>`;
    return s;
  };
  let svg = `<svg viewBox="0 0 ${W} ${W}" class="core-svg" role="img" aria-label="Readiness ${r ? r.score : 'not yet'} out of 100">`;
  svg += `<defs><path id="core-txt" d="M ${c},${c} m -150,0 a 150,150 0 1,1 300,0 a 150,150 0 1,1 -300,0"/></defs>`;
  // outer ticks, slowly turning
  let ticks = '';
  for (let i = 0; i < 144; i++) {
    const a = (i / 144) * 2 * Math.PI, long = i % 12 === 0, ra = 162, rb = long ? 154 : 158;
    ticks += `<line x1="${(c + ra * Math.sin(a)).toFixed(1)}" y1="${(c - ra * Math.cos(a)).toFixed(1)}" x2="${(c + rb * Math.sin(a)).toFixed(1)}" y2="${(c - rb * Math.cos(a)).toFixed(1)}" stroke="${long ? 'var(--acc)' : 'var(--line-2)'}" stroke-width="${long ? 1.4 : 1}"/>`;
  }
  svg += `<g class="spin-slow">${ticks}</g>`;
  // circular readout text
  const bits = [`KAIROS CORE`, `READINESS ${r ? r.score : '--'}`, `SLEEP ${sleep != null ? r1(sleep) : '--'} H`, `FUEL ${Math.round(vals.kcal * 100)}%`, `PROTEIN ${Math.round(vals.p * 100)}%`, `WATER ${Math.round(vals.water * 100)}%`, `UPTIME ${streak()} D`];
  let line = ''; while (line.length < 118) line += bits.join(' // ') + ' // ';
  svg += `<g class="spin-rev"><text class="core-text"><textPath href="#core-txt">${esc(line.slice(0, 124))}</textPath></text></g>`;
  // sleep (violet), the week, fuel (ember), protein (magenta), water (cyan), readiness (band colour)
  svg += arc(138, vals.sleep, 'var(--acc-4)', 5, 48);
  // the week: one block per day, brighter for both check-ins
  const segDeg = 360 / 7;
  for (let i = 0; i < 7; i++) {
    const d = addDays(t, i - 6), x = day(d), n = (x.morning ? 1 : 0) + (x.evening ? 1 : 0);
    const a0 = (i * segDeg + 3) * Math.PI / 180, a1 = ((i + 1) * segDeg - 3) * Math.PI / 180, R = 124;
    const p0 = [c + R * Math.sin(a0), c - R * Math.cos(a0)], p1 = [c + R * Math.sin(a1), c - R * Math.cos(a1)];
    svg += `<path d="M${p0[0].toFixed(1)},${p0[1].toFixed(1)} A${R},${R} 0 0,1 ${p1[0].toFixed(1)},${p1[1].toFixed(1)}" fill="none" stroke="var(--acc)" stroke-width="13" opacity="${[0.1, 0.38, 0.8][n]}" ${d === t ? 'class="glow"' : ''}/>`;
  }
  svg += arc(108, vals.kcal, 'var(--acc-2)', 6, 40);
  svg += arc(97, vals.p, 'var(--acc-3)', 6, 36);
  svg += arc(86, vals.water, 'var(--acc)', 6, 32);
  svg += arc(72, r ? r.score / 100 : 0, r ? r.band.color : 'var(--text-3)', 9, 24);
  svg += `<g class="spin-fast"><circle cx="${c}" cy="${c}" r="60" fill="none" stroke="var(--acc)" stroke-width="1" stroke-dasharray="6 5" opacity=".55"/></g>`;
  svg += `<circle cx="${c}" cy="${c}" r="54" fill="var(--panel-solid)" stroke="var(--line-2)"/>`;
  svg += `<text x="${c}" y="${c - 18}" text-anchor="middle" class="core-k">READINESS</text>`;
  svg += `<text x="${c}" y="${c + 15}" text-anchor="middle" class="core-v" fill="${r ? r.band.color : 'var(--text-3)'}">${r ? r.score : '--'}</text>`;
  svg += `<text x="${c}" y="${c + 32}" text-anchor="middle" class="core-k">${r ? esc(r.band.name.toUpperCase()) : 'AWAITING CHECK-IN'}</text>`;
  svg += '</svg>';
  const wk = Array.from({ length: 7 }, (_, i) => day(addDays(t, i - 6))).filter((x) => x.morning && x.evening).length;
  const leg = (col, k, v, sub) => `<div class="cl"><i style="background:${col}"></i><span class="cl-k">${k}</span><b>${v}</b><span class="cl-s">${sub}</span></div>`;
  const legend = `<div class="core-legend">
    ${leg('var(--acc-4)', 'Sleep', sleep != null ? r1(sleep) + ' h' : '--', sleep != null ? Math.round(vals.sleep * 100) + '% of 8 h' : 'no check-in')}
    ${leg('var(--acc-2)', 'Fuel', Math.round(tot.kcal) + '', Math.round(vals.kcal * 100) + '% kcal')}
    ${leg('var(--acc-3)', 'Protein', Math.round(tot.p) + ' g', Math.round(vals.p * 100) + '% of ' + g.p)}
    ${leg('var(--acc)', 'Water', r1(tot.water / 1000) + ' L', Math.round(vals.water * 100) + '% of ' + r1(g.water / 1000) + ' L')}
    ${leg('var(--acc)', 'Week', wk + '/7', 'full check-ins')}
    ${leg(r ? r.band.color : 'var(--text-3)', 'Ready', r ? r.score : '--', r ? r.band.name : 'morning check-in')}
  </div>`;
  const parts = { sleep: 35, recovery: 25, load: 15, mind: 15, wake: 10 };
  const names = { sleep: 'Sleep', recovery: 'Recovery', load: 'Training load', mind: 'Mind', wake: 'Waking up' };
  const breakdown = r ? `<details class="core-more"><summary>Readiness breakdown</summary>${Object.keys(parts).map((k) => {
    const p = Math.round((r.parts[k] / parts[k]) * 100);
    return `<div class="bio"><div class="bio-top"><span>${names[k]}</span><span>[ ${p}% ]</span></div><div class="mbar"><i style="width:${p}%"></i></div></div>`;
  }).join('')}<p class="tiny" style="margin-top:8px">Built from last night’s sleep, yesterday’s soreness, stress and mood, pain logged in the last 3 days and your training load. A guide, not a medical score.</p></details>` : '';
  const tone = !r ? '' : r.score >= 65 ? 'good' : r.score >= 50 ? 'amber' : 'bad';
  return `<div class="card core">${ph('BIO.01', 'Core status', r ? r.band.name : 'Standby', tone)}
    <div class="core-wrap">${svg}</div>
    ${r ? `<p class="core-advice">${readinessAdvice(r, planFor(t))}</p>` : ''}
    ${legend}${breakdown}</div>`;
}

/* ---------- schedule: today's events and session, with a live countdown ---------- */
function schedulePanel(t) {
  const rows = [];
  for (const e of eventsOn(t)) rows.push({ time: e.allDay ? 'ALL DAY' : e.start.slice(11, 16), iso: e.allDay ? null : e.start, title: shortTitle(e.title), tag: e.kind === 'class' ? 'CLASS' : e.kind === 'training' ? 'TRACK' : (e.kind || 'event').toUpperCase() });
  const p = planFor(t);
  if (p && p.type && p.type !== 'Rest' && !eventsOn(t).some((e) => e.kind === 'training')) {
    const tm = p.time && /^\d\d:\d\d$/.test(p.time) ? p.time : null;
    rows.push({ time: tm || '--:--', iso: tm ? `${t}T${tm}` : null, title: p.type, tag: 'TRACK', sub: (sessionInfo(p.type) || {}).plan });
  }
  rows.sort((a, b) => (a.time === 'ALL DAY' ? -1 : b.time === 'ALL DAY' ? 1 : a.time.localeCompare(b.time)));
  const now = new Date();
  const next = rows.find((x) => x.iso && new Date(x.iso + ':00') > now);
  const tm = (day(t).evening || {}).planType ? planFor(addDays(t, 1)) : null;
  const body = rows.length ? rows.map((x) => `<div class="sch ${x === next ? 'next' : ''}"><span class="sch-t">${x.time}</span><span class="sch-x">${esc(x.title)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span><span class="sch-g">${esc(x.tag)}</span></div>`).join('') : '<p class="small muted">Nothing on the calendar today.</p>';
  const tmr = tm && tm.type ? `<div class="sch tmr"><span class="sch-t">TMR</span><span class="sch-x">${tm.type === 'Rest' ? 'Rest day' : esc(tm.type)}${tm.time && /^\d\d:\d\d$/.test(tm.time) ? ' · ' + tm.time : ''}</span><span class="sch-g">${tm.confirmed ? 'CONF' : 'PLAN'}</span></div>` : '';
  return `<div class="card t1">${ph('CAL.02', 'Today / Schedule', next ? 'On time' : rows.length ? 'Done' : 'Clear')}
    <div class="sch-next"><span>Next event</span>${next ? `<b data-count="${next.iso}:00">T-00:00:00</b>` : '<b>—</b>'}</div>${body}${tmr}</div>`;
}

/* ---------- briefing log: the note and flags as log lines ---------- */
function briefingLog(flags, note) {
  const b = S.brief || {};
  const stamp = b.date === today() ? '05:00' : b.date ? fmtDay(b.date, { day: 'numeric', month: 'short' }) : '--:--';
  const rows = [];
  if (note) rows.push({ t: stamp, code: 'NOTE', level: 'info', text: esc(note) });
  for (const f of flags) rows.push({ t: (b.flags || []).some((x) => x.id === f.id) ? stamp : 'LIVE', code: String(f.id || 'sys').toUpperCase().slice(0, 5), level: f.level, text: `<b>${esc(f.title)}</b> ${f.html ? f.text : esc(f.text)}` });
  if (!rows.length) return '';
  const n = flags.filter((f) => f.level !== 'info').length;
  return `<div class="card t4">${ph('COM.04', 'Briefing log', n ? `${n} flagged` : 'Nominal', n ? 'amber' : 'good')}
    ${rows.map((x) => `<div class="log"><span class="log-t">${x.t}</span><span class="log-c ${x.level}">${x.code}</span><span class="log-x">${x.text}</span></div>`).join('')}</div>`;
}

/* ---------- status bar at the foot of Today ---------- */
function sysBar() {
  return `<div class="sysbar"><span>SEC.00 / OVERVIEW</span><span>UPTIME ${streak()} D</span><span>KAIROS OS</span></div>`;
}

/* ---------- live clock and countdowns ---------- */
function tickHud() {
  const n = new Date();
  document.querySelectorAll('[data-clock]').forEach((el) => { el.textContent = `${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`; });
  document.querySelectorAll('[data-count]').forEach((el) => {
    let s = Math.max(0, Math.round((new Date(el.dataset.count) - n) / 1000));
    const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
    el.textContent = `T-${pad(h)}:${pad(m)}:${pad(s)}`;
  });
}
