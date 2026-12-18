"use strict";

const $ = id => document.getElementById(id);
const DAY = 86400000;
const shift = (day, amount) => new Date(Date.parse(day + "T00:00:00Z") + amount * DAY).toISOString().slice(0, 10);
const span = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY) + 1;
const days = (a, b) => Array.from({length: span(a, b)}, (_, i) => shift(a, i));
const number = n => new Intl.NumberFormat("en-US").format(n);
const compact = n => new Intl.NumberFormat("en-US", {notation: "compact", maximumFractionDigits: 2}).format(n);
const money = n => new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0}).format(n);
const pct = n => (n * 100).toFixed(2) + "%";
const pp = n => n !== 0 && Math.abs(n) < 0.00005 ? (n > 0 ? "+<0.01 pp" : "−<0.01 pp") :
  (n >= 0 ? "+" : "−") + Math.abs(n * 100).toFixed(2) + " pp";
const shortDate = d => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", {month: "short", day: "numeric", timeZone: "UTC"});
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let rows = [], first = "", last = "", quality = {};

function totals(list) {
  const t = {requests: 0, errors: 0, cost: 0, missingCost: 0, latencies: [], count: list.length};
  for (const r of list) {
    t.requests += r.requests; t.errors += r.errors;
    if (r.cost_usd === null) t.missingCost++;
    else t.cost += r.cost_usd;
    if (r.p95_ms !== null) t.latencies.push(r.p95_ms);
  }
  t.rate = t.requests ? t.errors / t.requests : null;
  t.latencies.sort((a,b) => a-b);
  const m = t.latencies.length;
  t.latency = m ? (t.latencies[Math.floor((m-1)/2)] + t.latencies[Math.floor(m/2)]) / 2 : null;
  return t;
}
function within(list, a, b) { return list.filter(r => r.date >= a && r.date <= b); }
function delta(current, previous) {
  return current.rate === null || previous.rate === null ? null : current.rate - previous.rate;
}
function change(id, value, kind, available) {
  const el = $(id);
  if (!available || value === null || !Number.isFinite(value)) {
    el.textContent = "No prior-period comparison"; return;
  }
  const positive = value > 0, negative = value < 0;
  const label = kind === "rate" ? pp(value) : (value > 0 ? "+" : value < 0 ? "−" : "") + Math.abs(value * 100).toFixed(1) + "%";
  const state = !positive && !negative ? "neutral" : kind === "rate" ? (positive ? "bad" : "good") : "neutral";
  el.innerHTML = '<span class="pill ' + state + '">' + label + '</span> vs. prior period';
}

function drawChart(list, a, b) {
  const data = days(a,b).map(date => ({date, rate: totals(list.filter(r => r.date === date)).rate}));
  const width = 640, height = 218, left = 51, right = 14, top = 12, bottom = 34;
  const w = width-left-right, h = height-top-bottom;
  const max = Math.max(0.001, ...data.map(d => d.rate ?? 0));
  const step = Math.pow(10, Math.floor(Math.log10(max))) / 2;
  const ceiling = Math.ceil(max / step) * step;
  const x = i => left + (data.length === 1 ? w/2 : i*w/(data.length-1));
  const y = v => top + h - v/ceiling*h;
  let grid = "", ticks = "", paths = "", segment = [], points = "";
  for (let i=0; i<=4; i++) {
    const value = ceiling*i/4, pos = y(value);
    grid += '<line class="grid" x1="'+left+'" x2="'+(width-right)+'" y1="'+pos+'" y2="'+pos+'"/>';
    grid += '<text class="axis" x="'+(left-8)+'" y="'+(pos+4)+'" text-anchor="end">'+(value*100).toFixed(2)+'%</text>';
  }
  const tickIndices = new Set(Array.from({length: Math.min(6,data.length)}, (_,i) =>
    Math.round(i * (data.length-1) / Math.max(1,Math.min(6,data.length)-1))));
  for (const i of tickIndices) {
    ticks += '<text class="axis" x="'+x(i)+'" y="'+(height-9)+'" text-anchor="middle">'+shortDate(data[i].date)+'</text>';
  }
  function flush() {
    if (!segment.length) return;
    const line = segment.map((p,i) => (i ? "L" : "M") + p[0] + " " + p[1]).join(" ");
    const base = top+h;
    if (segment.length > 1) paths += '<path d="'+line+' L'+segment[segment.length-1][0]+' '+base+' L'+segment[0][0]+' '+base+' Z" fill="url(#area)"/>';
    paths += '<path class="trend" d="'+line+'"/>';
    segment = [];
  }
  data.forEach((d,i) => {
    if (d.rate === null) { flush(); return; }
    const px=x(i), py=y(d.rate);
    segment.push([px,py]);
    points += '<circle class="point" cx="'+px+'" cy="'+py+'" r="3.5"/>'+
      '<circle class="hit" cx="'+px+'" cy="'+py+'" r="10"><title>'+d.date+': '+pct(d.rate)+'</title></circle>';
  });
  flush();
  $("chart").innerHTML = '<svg viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Daily error rate from '+a+' to '+b+'">'+
    '<defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#657cf1" stop-opacity=".24"/><stop offset="1" stop-color="#657cf1" stop-opacity=".02"/></linearGradient></defs>'+
    grid+paths+points+ticks+'</svg>';
}

function render() {
  const mode = $("period").value, custom = mode === "custom";
  $("custom").hidden = !custom;
  const a = custom ? $("start").value : shift(last, 1-Number(mode));
  const b = custom ? $("end").value : last;
  if (!a || !b || a > b || a < first || b > last) {
    $("error").hidden = false; $("error").textContent = "Choose an ordered date range within the available data.";
    return;
  }
  $("error").hidden = true;
  const n = span(a,b), prevA = shift(a,-n), prevB = shift(a,-1);
  const service = $("service").value;
  const scope = rows.filter(r => !service || r.service === service);
  const current = within(scope,a,b), previous = within(scope,prevA,prevB);
  // Compare only when the entire preceding date window is covered.
  const canCompare = prevA >= first && previous.length > 0;
  const t = totals(current), p = totals(previous);
  $("range-note").textContent = shortDate(a) + " – " + shortDate(b) + " · " + n + " days";
  $("requests").textContent = compact(t.requests);
  $("rate").textContent = t.rate === null ? "—" : pct(t.rate);
  $("cost").textContent = money(t.cost);
  change("requests-change", p.requests ? t.requests/p.requests-1 : null, "volume", canCompare);
  change("rate-change", delta(t,p), "rate", canCompare);
  change("cost-change", p.cost && !p.missingCost && !t.missingCost ? t.cost/p.cost-1 : null, "volume", canCompare);
  if (t.missingCost) $("cost-change").textContent = "Known spend only · missing cost";
  drawChart(current,a,b);
  const names = [...new Set(scope.map(r => r.service))];
  const performance = names.map(name => {
    const c = totals(current.filter(r => r.service === name));
    const prev = totals(previous.filter(r => r.service === name));
    return {name, ...c, delta: canCompare ? delta(c,prev) : null};
  }).sort((x,y) => (y.rate ?? -1) - (x.rate ?? -1));
  const watch = performance.filter(s => s.delta !== null && s.delta >= 0.0005)
    .sort((x,y) => y.delta-x.delta).slice(0,3);
  $("watch").innerHTML = watch.length ? watch.map((s,i) =>
    '<button type="button" class="watch-row" data-service="'+escapeHtml(s.name)+'"><span class="watch-rank">'+String(i+1).padStart(2,"0")+'</span>'+
    '<div><div class="watch-name">'+escapeHtml(s.name)+'</div><div class="watch-detail">'+pct(s.rate)+' error rate</div></div>'+
    '<span class="watch-delta">'+escapeHtml(pp(s.delta))+'</span></button>').join("") :
    '<p class="watch-empty">'+(canCompare ? "No increases meet the watch threshold." : "A full preceding period is unavailable for comparison.")+'</p>';
  $("watch").querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
    $("service").value = button.dataset.service;
    render();
    $("service").focus();
  }));
  renderTable(performance);
}
let tableData = [];
function renderTable(data) {
  tableData = data;
  const term = $("search").value.trim().toLowerCase();
  const filtered = data.filter(s => s.name.includes(term));
  $("services").innerHTML = filtered.length ? filtered.map(s => {
    const d = s.delta, state = d === null || d === 0 ? "neutral" : d > 0 ? "bad" : "good";
    return '<tr><td><span class="service-dot"></span>'+escapeHtml(s.name)+'</td>'+
      '<td>'+compact(s.requests)+'</td><td>'+(s.rate === null ? "—" : pct(s.rate))+'</td>'+
      '<td>'+(s.latency === null ? "—" : number(s.latency)+" ms")+'</td><td>'+money(s.cost)+(s.missingCost ? "*" : "")+'</td>'+
      '<td><span class="rate-chip '+state+'">'+(d === null ? "—" : escapeHtml(pp(d)))+'</span></td></tr>';
  }).join("") : '<tr><td class="empty" colspan="6">No matching services</td></tr>';
}

async function init() {
  try {
    const response = await fetch("./usage.json");
    if (!response.ok) throw new Error("API unavailable");
    const data = await response.json();
    rows = data.rows; quality = data.quality;
    if (!rows.length) throw new Error("No usage data available");
    first = rows[0].date; last = rows[rows.length-1].date;
    $("through").textContent = new Date(last+"T00:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
    for (const name of [...new Set(rows.map(r => r.service))].sort()) {
      const option = document.createElement("option"); option.value=name; option.textContent=name; $("service").append(option);
    }
    for (const id of ["start","end"]) { $(id).min=first; $(id).max=last; }
    $("start").value=shift(last,-6); $("end").value=last;
    $("quality").textContent = "Data checks · " + (quality.duplicate_rows || 0) + " duplicate · " +
      (quality.conflicting_rows || 0) + " conflict · " + (quality.invalid_rows || 0) + " invalid · " +
      (quality.missing_service_days || 0) + " missing service-days · " + (quality.missing_latency || 0) + " missing p95 · " +
      (quality.invalid_cost || 0) + " invalid cost";
    for (const id of ["service","period","start","end"]) $(id).addEventListener("change",render);
    $("search").addEventListener("input",() => renderTable(tableData));
    render();
  } catch (err) {
    $("error").hidden=false; $("error").textContent="Could not load usage data. Check the server and refresh.";
  }
}
init();
