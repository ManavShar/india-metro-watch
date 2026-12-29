import { applyNews, upcoming } from './timeline.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (u) => (/^https?:\/\//.test(u) ? esc(u) : '#');
const day = (iso) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (d) => (/^\d{4}-\d\d-\d\d$/.test(d) ? day(d) : d); // targets may be plain text, such as "2027"
const km = (n) => (Math.round(n * 10) / 10).toLocaleString('en-IN');

const STATUS = { open: 'Open', building: 'Under construction', approved: 'Approved', proposed: 'Proposed' };
const KIND = { opening: 'Opening', start: 'New project', progress: 'Progress' };

const get = (n) => fetch(`data/${n}.json`, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(n); return r.json(); });
let lines, events, status;

// The previous visit decides what is marked New. It stays fixed while this tab is open.
const store = (kind, k, v) => { try { return v === undefined ? window[kind].getItem(k) : window[kind].setItem(k, v); } catch { return null; } };
const lastVisit = store('sessionStorage', 'since') ?? store('localStorage', 'visited') ?? '';
store('sessionStorage', 'since', lastVisit);
store('localStorage', 'visited', new Date().toISOString());
const isNew = (e) => lastVisit && e.kind !== 'progress' && (e.confirmedAt || e.date) > lastVisit;

const city = (id) => lines.cities.find((c) => c.id === id);
const sum = (segs, s) => segs.filter((x) => x.status === s).reduce((t, x) => t + (x.km || 0), 0);
const segsOf = (c) => c.lines.filter((l) => !l.regional).flatMap((l) => l.segments); // metro only, without regional rail
const major = (e) => e.kind !== 'progress' && e.confirmedAt;

function state(l) {
  const has = (s) => l.segments.some((x) => x.status === s);
  if (has('open')) return l.segments.every((x) => x.status === 'open') ? 'Open' : 'Partly open';
  return STATUS[['building', 'approved', 'proposed'].find(has)];
}

const strip = (l) => `<div class="strip" style="--c:${/^#[\da-f]{6}$/i.test(l.color) ? l.color : 'var(--ink)'}" role="img" aria-label="${esc(l.segments.map((s) => `${s.name}: ${STATUS[s.status]}`).join('; '))}">${
  l.segments.map((s) => `<span class="seg ${esc(s.status)}" style="flex:${s.km || 5}" title="${esc(s.name)}: ${STATUS[s.status]}"></span>`).join('')}</div>`;

const lineRow = (l) => `<details class="line"><summary><div><h3>${esc(l.name)}</h3><small>${esc(l.route)}</small></div>${strip(l)}<span class="state">${state(l)}</span></summary>
<div class="detail"><table><thead><tr><th>Section</th><th>Status</th><th>Opened or target</th><th class="num">km</th></tr></thead><tbody>${
  l.segments.map((s) => `<tr><td>${esc(s.name)}</td><td>${STATUS[s.status]}</td><td>${s.date ? when(esc(s.date)) : s.target ? 'Target: ' + esc(s.target) : 'No date set'}${newsNote(s.news)}</td><td class="num">${s.km ? km(s.km) : '–'}</td></tr>`).join('')
}</tbody></table>${l.note ? `<p>${esc(l.note)}</p>` : ''}${l.news ? `<p>${newsNote(l.news, 'Added automatically')}</p>` : ''}<p class="soft"><a href="${link(l.source)}" target="_blank" rel="noopener">Source</a></p></div></details>`;

const color = (l) => (/^#[\da-f]{6}$/i.test(l.color) ? l.color : 'var(--ink)');

const newsNote = (u, what) => (u ? `<small class="fromnews">${what || (u.status ? `Marked ${STATUS[u.status].toLowerCase()}` : 'Date updated')} from the news on ${day(u.updatedAt)}${u.previous ?? u.was ? `, was ${esc(u.previous ?? u.was)}` : ''}: ${
  u.sources.map((x) => `<a href="${link(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join(', ')}</small>` : '');

function timeline(list, title, note = 'Reported targets, which often slip') {
  const many = list.length > 1;
  const { rows, undated } = upcoming(list);
  if (!rows.length && !undated.length) return '';
  const label = (r) => (many ? `<a href="#/city/${esc(r.city.id)}">${esc(r.city.name)}</a>, ` : '') + esc(r.line.name);
  const now = new Date(), lastYear = Math.max(now.getFullYear() + 1, ...rows.map((r) => r.date.getFullYear()));
  const span = new Date(lastYear + 1, 0, 1) - now;
  const at = (d) => Math.min(100, Math.max(0, ((d - now) / span) * 100));
  const step = Math.ceil((lastYear - now.getFullYear()) / 6);
  let years = '', grid = '';
  for (let y = now.getFullYear() + 1; y <= lastYear; y += step) {
    const left = at(new Date(y, 0, 1));
    years += `<span style="left:${left}%">${y}</span>`;
    grid += `<i style="left:${left}%"></i>`;
  }
  const row = (r) => {
    const end = at(r.date), late = r.date < now, text = (late ? 'Was due ' : '') + r.target;
    return `<li><div><h3>${label(r)}</h3><small>${r.sections.map(esc).join('; ')}${r.status === 'approved' ? '. Approved, not yet being built' : ''}</small>${newsNote(r.news)}</div>
<div class="track" style="--c:${color(r.line)}">${grid}<div class="bar ${r.status}" style="width:${end}%"></div><b class="${end >= 42 ? 'in' : ''}" style="${end >= 42 ? `right:${100 - end}%` : `left:${end}%`}">${esc(text[0].toUpperCase() + text.slice(1))}</b></div></li>`;
  };
  return `<section class="band next"><div class="head"><h2>${title}</h2><span class="soft">${note}</span></div>${
    rows.length ? `<div class="years"><span></span><div>${years}</div></div><ul>${rows.map(row).join('')}</ul>` : ''}${
    undated.length ? `<details class="undated"${many ? '' : ' open'}><summary>No date announced: ${undated.length} ${undated.length === 1 ? 'section' : 'sections'}</summary><p class="soft">${
      undated.map((u) => `${label(u)}: ${esc(u.section.name)}`).join('; ')}.</p></details>` : ''}</section>`;
}

const key = `<div class="key">${Object.entries(STATUS).map(([k, v]) => `<span><i class="${k}"></i>${v}</span>`).join('')}</div>`;

const eventRow = (e) => {
  const [first, ...rest] = e.sources;
  return `<li><div><span class="tag ${esc(e.kind)}">${KIND[e.kind]}</span>${isNew(e) ? '<span class="new">New</span>' : ''}<br><small>${day(e.date)}</small></div>
<div><h3><a href="${link(first.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></h3>
<small><a href="#/city/${esc(e.city)}">${esc(city(e.city)?.name || e.city)}</a> · ${esc(first.name)}${rest.map((s) => `, <a href="${link(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('')}${
  e.kind !== 'progress' && !e.confirmedAt ? ' · one source so far, not confirmed' : ''}</small></div></li>`;
};
const eventList = (list, empty) => (list.length ? `<ul class="events">${list.map(eventRow).join('')}</ul>` : `<p class="soft">${empty}</p>`);

function home() {
  const top = events.filter(major);
  const fresh = top.filter(isNew).length;
  const all = lines.cities.flatMap(segsOf);
  const latest = top[0];
  const m = city('mumbai');
  const local = top.find((e) => e.city === 'mumbai' && e !== latest);
  const big = (n) => Math.round(n).toLocaleString('en-IN');
  return `<section class="hero band"><p>${fresh ? `${fresh} new since your last visit. ` : ''}Latest ${KIND[latest.kind].toLowerCase()}, ${day(latest.date)}</p>
<div class="lead"><h1><a href="${link(latest.sources[0].url)}" target="_blank" rel="noopener">${esc(latest.title)}</a></h1>${local ? `<div><p>In Mumbai: ${KIND[local.kind].toLowerCase()}, ${day(local.date)}</p><h2><a href="${link(local.sources[0].url)}" target="_blank" rel="noopener">${esc(local.title)}</a></h2></div>` : ''}</div>
<div class="facts"><div><b>${big(sum(all, 'open'))} km</b>open in India</div><div><b>${big(sum(all, 'building'))} km</b>under construction</div><div><b>${top.filter((e) => e.kind === 'opening' && Date.now() - new Date(e.date) < 365 * 864e5).length}</b>openings in the last 12 months</div></div></section>
${timeline([m], 'What opens next in Mumbai')}
<section class="band after"><div class="head"><h2>Mumbai, line by line</h2>${key}</div>${m.lines.map(lineRow).join('')}</section>
<section class="band" style="padding-top:0"><div class="head"><h2>Latest new projects and openings</h2></div>${eventList(top.slice(0, 8), '')}<a class="more" href="#/updates">See all updates</a></section>`;
}

function cityPage(id) {
  const c = city(id);
  if (!c) return `<section class="band"><h1>City not found</h1><p><a href="#/cities">See all cities</a></p></section>`;
  const s = segsOf(c), mine = events.filter((e) => e.city === id);
  return `<section class="hero band"><h1>${esc(c.name)}</h1><p>${esc(c.state)}${c.note ? '. ' + esc(c.note) : ''}</p>
<div class="facts">${Object.keys(STATUS).map((k) => [sum(s, k), STATUS[k].toLowerCase()]).filter(([n]) => n).map(([n, t]) => `<div><b>${km(n)} km</b>${t}</div>`).join('')}</div></section>
${timeline([c], 'What opens next')}
<section class="band after"><div class="head"><h2>Lines</h2>${key}</div>${c.lines.map(lineRow).join('') || '<p class="soft">No line details yet.</p>'}</section>
<section class="band" style="padding-top:0"><div class="head"><h2>Updates</h2></div>${eventList(mine.slice(0, 40), 'No updates recorded yet.')}</section>`;
}

function cities(root) {
  root.innerHTML = `<section class="band"><div class="head"><h1>All cities</h1>${key}</div>
<div class="filters"><label>Search city or line<input id="q" type="search" autocomplete="off"></label>
<label>Has lines that are<select id="st"><option value="">Any status</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>
<ul class="cities" id="list"></ul></section><div id="when"></div>`;
  const max = Math.max(...lines.cities.map((c) => segsOf(c).reduce((t, x) => t + (x.km || 0), 0)));
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase(), st = $('#st').value;
    const hit = lines.cities.filter((c) => c.lines.length && (!st || segsOf(c).some((s) => s.status === st))
      && [c.name, c.state, ...(c.aliases || []), ...c.lines.flatMap((l) => [l.name, l.route])].join(' ').toLowerCase().includes(q))
      .sort((a, b) => sum(segsOf(b), 'open') - sum(segsOf(a), 'open') || sum(segsOf(b), 'building') - sum(segsOf(a), 'building'));
    $('#list').innerHTML = hit.map((c) => {
      const t = Object.keys(STATUS).map((k) => [k, sum(segsOf(c), k)]).filter(([, n]) => n);
      const total = t.reduce((a, [, n]) => a + n, 0);
      return `<li><a href="#/city/${esc(c.id)}"><h3>${esc(c.name)}</h3><div class="strip" style="width:${Math.max(4, (total / max) * 100)}%">${t.map(([k, n]) => `<span class="seg ${k}" style="flex:${n}"></span>`).join('')}</div><span class="soft">${t.slice(0, 2).map(([k, n]) => `${km(n)} km ${STATUS[k].toLowerCase()}`).join(', ')}</span></a></li>`;
    }).join('') || '<li class="soft">No city matches. Try a shorter search.</li>';
    $('#when').innerHTML = timeline(hit, hit.length > 1 ? 'What opens next, all cities' : `What opens next in ${esc(hit[0]?.name)}`);
  };
  $('#q').oninput = $('#st').onchange = draw;
  draw();
}

function updates(root) {
  const used = [...new Set(events.map((e) => e.city))].map(city).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  root.innerHTML = `<section class="band"><div class="head"><h1>Updates</h1></div><div class="filters">
<label>City<select id="c"><option value="">All of India</option>${used.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
<label>Show<select id="k"><option value="major">New projects and openings</option><option value="opening">Openings only</option><option value="start">New projects only</option><option value="">Everything, with progress and unconfirmed news</option></select></label></div><div id="list"></div></section>`;
  let n = 40;
  const draw = () => {
    const c = $('#c').value, k = $('#k').value;
    const hit = events.filter((e) => (!c || e.city === c) && (!k || (k === 'major' ? major(e) : major(e) && e.kind === k)));
    $('#list').innerHTML = eventList(hit.slice(0, n), 'Nothing here yet. Try another city or show everything.') + (hit.length > n ? '<button id="more">Show more</button>' : '');
    if ($('#more')) $('#more').onclick = () => { n += 40; draw(); };
  };
  $('#c').onchange = $('#k').onchange = () => { n = 40; draw(); };
  draw();
}

function route(moved) {
  const [, page = '', id] = location.hash.split('/');
  const root = $('#main');
  if (page === 'cities') cities(root);
  else if (page === 'updates') updates(root);
  else root.innerHTML = page === 'city' ? cityPage(id) : home();
  const here = page === 'city' && id !== 'mumbai' ? '#/cities' : location.hash || '#/';
  document.querySelectorAll('nav a').forEach((a) => (a.getAttribute('href') === here ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (moved) { scrollTo(0, 0); root.focus({ preventScroll: true }); }
}

try {
  let ev, dates;
  [lines, ev, status, dates] = await Promise.all(['lines', 'events', 'status', 'dates'].map(get));
  applyNews(lines.cities, dates);
  events = ev.events;
  const stale = Date.now() - new Date(status.checkedAt) > 2 * 864e5;
  $('#checked').textContent = status.checkedAt
    ? `News last checked ${new Date(status.checkedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.${stale ? ' The daily check looks stuck.' : ''}`
    : 'The first daily news check has not run yet.';
  $('#checked').classList.toggle('warn', Boolean(status.checkedAt && stale));
  $('#asof').textContent = `Line details were last reviewed ${day(lines.asOf)}; opening dates also update from the news. Lengths are approximate.`;
  addEventListener('hashchange', () => route(true));
  route(false);
} catch (err) {
  console.error(err);
  $('#main').innerHTML = '<section class="band"><h1>The data did not load</h1><p>Check your connection and reload the page.</p></section>';
}
