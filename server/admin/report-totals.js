// Filterable totals report and report sheet inside Reports Management.
(() => {
  const dims = ["continent", "region", "country", "person", "church"];
  const kindNames = { named: "Saved periods", quarter: "Quarters", half: "Half-years", year: "Years", month: "Months" };
  const chartHeights = { small: 140, medium: 210, large: 320 };
  const mapHeights = { small: 380, medium: 620, large: 900 };
  let worldMap = null;

  // "preview" lets Report Settings draw the same report from unsaved changes.
  function create(preview) {
  let textCols = [], countCols = [];
  const ui = { tab: preview?.tab || "summary", query: { columns: {} }, view: "World", opens: "", data: null, limit: 200, turn: 0, timer: 0, sortTable: null, root: null };
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");
  const esc = (v) => escapeHtml(v);
  const $r = (sel) => ui.root.querySelector(sel);
  const metric = (key) => ui.data.metrics.find((m) => m.key === key);
  const nameOf = (label) => label || ui.data.layout.unspecified;

  function dateText(value) {
    const [y, m, d] = value.split("-");
    const style = ui.data.layout.dateFormat;
    if (style === "iso") return value;
    if (style === "dmy") return `${d}/${m}/${y}`;
    if (style === "mdy") return `${m}/${d}/${y}`;
    return new Intl.DateTimeFormat("en", { year: "numeric", month: style === "long" ? "long" : "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
  }

  const clean = () => {
    const q = {};
    for (const [k, v] of Object.entries(ui.query)) if (v !== "" && v != null) q[k] = v;
    q.columns = Object.fromEntries(Object.entries(ui.query.columns || {}).filter(([, v]) => v.trim()));
    return q;
  };
  const post = (path, extra = {}) => ({ method: "POST", body: JSON.stringify({ query: clean(), ...extra }) });
  const fetchData = (fresh) => (preview ? preview.load(clean()) : api("/admin/data/reports/totals", post("", { fresh })));

  async function load(fresh = false) {
    const turn = ++ui.turn;
    ui.root?.classList.add("rt-busy");
    try {
      let sent = clean();
      let data = await fetchData(fresh);
      if (turn !== ui.turn) return;
      if (data.layout.opens !== ui.opens) {
        // Report Settings changed how the report opens, so start over.
        if (ui.opens) {
          ui.query = { columns: {} };
          ui.sortTable = null;
          sent = clean();
          data = await fetchData(false);
          if (turn !== ui.turn) return;
          if ($r("[data-search]")) $r("[data-search]").value = "";
        }
        if (!preview && !ui.picked) ui.tab = data.layout.tab;
        ui.opens = data.layout.opens;
        ui.view = data.layout.mapArea;
      }
      ui.data = data;
      textCols = data.columns.map((c) => [c.key, c.label]);
      countCols = data.counts;
      // Approval applies to exactly what is on screen.
      ui.shown = { ...sent, period: data.period.id, from: data.period.from, to: data.period.to, source: data.source, status: data.status };
      ui.limit = data.layout.sheetRows;
      Object.assign(ui.query, { period: data.period.id, from: data.period.from, to: data.period.to, source: data.source, status: data.status, ...data.selected });
      if (ui.tab !== "list" && ui.root?.isConnected && $r("[data-error]")) {
        $r("[data-error]").textContent = "";
        render();
      }
    } catch (error) {
      if (turn !== ui.turn) return;
      if (!ui.root?.isConnected || !$r("[data-error]")) throw error;
      $r("[data-error]").textContent = error.message;
    } finally {
      if (turn === ui.turn) ui.root?.classList.remove("rt-busy");
    }
  }
  const reload = (fresh) => load(fresh).catch((error) => alert(error.message));
  const later = () => {
    clearTimeout(ui.timer);
    ui.timer = setTimeout(reload, 350);
  };

  function setFilter(key, value) {
    ui.query[key] = value;
    const at = dims.indexOf(key);
    if (at >= 0) for (const d of dims.slice(at + 1)) ui.query[d] = "";
    if (at >= 0 && at < 4) delete ui.query.group;
    reload();
  }

  // ---------- shell ----------

  const option = (value, label, on) => `<option value="${esc(value)}" ${on ? "selected" : ""}>${esc(label)}</option>`;

  function shell() {
    ui.watch?.disconnect();
    ui.watch = null;
    ui.root.innerHTML = `
      <div class="rt-bar">
        <input type="search" data-search placeholder="Search all reports" aria-label="Search all reports" value="${esc(ui.query.search || "")}" />
        <button class="ghost" data-reset>Clear filters</button>
        <button class="ghost" data-refresh>Refresh</button>
        <button class="ghost hidden" data-approve-all></button>
        <span class="rs-gap"></span>
        <button class="ghost hidden" data-customize>Customize</button>
        <button data-export="pdf">Download PDF</button>
        <button class="ghost" data-export="csv">Download CSV</button>
      </div>
      <p class="error" data-error role="alert"></p>
      <div class="rt-sheet">
        <div class="rt-top">
          <div class="rt-head"><div class="rt-brand"><div class="rt-logo"><img src="./logo.png" alt="GBTF" /></div><h2 data-title></h2></div><div class="rt-sub" data-sub></div></div>
          <div class="rt-dates"><label>Start Date <input type="date" data-date="from" /></label><label>End Date <input type="date" data-date="to" /></label></div>
        </div>
        <div class="rt-filters">
          ${["period", ...dims, "source", "status"].map((k) => `<label><span></span><select data-f="${k}"></select></label>`).join("")}
        </div>
        <div class="rt-metrics" data-metrics></div>
        <div class="rt-chips" data-chips></div>
        <div data-body></div>
        <p class="muted rt-note" data-note></p>
      </div>`;

    $r("[data-search]").oninput = (e) => { ui.query.search = e.target.value; later(); };
    $r("[data-reset]").onclick = () => {
      ui.query = { period: ui.query.period, from: ui.query.from, to: ui.query.to, columns: {} };
      ui.sortTable = null;
      $r("[data-search]").value = "";
      $r("[data-body]").innerHTML = "";
      reload();
    };
    $r("[data-refresh]").onclick = () => reload(true);
    $r("[data-customize]").onclick = () => {
      window.reportSettingsTab = "totals";
      document.querySelector('#side [data-page="reportSettings"]')?.click();
    };
    ui.root.querySelectorAll("[data-f]").forEach((s) => (s.onchange = () => {
      if (s.dataset.f === "period" && s.value !== "custom") { delete ui.query.from; delete ui.query.to; }
      setFilter(s.dataset.f, s.value);
    }));
    ui.root.querySelectorAll("[data-date]").forEach((input) => (input.onchange = () => {
      const from = $r('[data-date="from"]').value, to = $r('[data-date="to"]').value;
      if (!from || !to || from < "1990") return;
      if (to < from) { $r("[data-error]").textContent = "The end date must be after the start date."; return; }
      Object.assign(ui.query, { period: "custom", from, to });
      reload();
    }));
    ui.root.querySelectorAll("[data-export]").forEach((b) => (b.onclick = () => download(b)));
    $r("[data-approve-all]").onclick = () => {
      const d = ui.data, query = ui.shown;
      const extra = [query.search && `Search: ${query.search}`, ...Object.entries(query.columns).map(([k, v]) => `${colName(k)}: ${v}`)].filter(Boolean);
      approveAllReports("/admin/data/reports/totals/approve-all", d.approvable, [d.subtitle, ...extra].join(" | "), { query }, () => reload(true));
    };
  }

  async function download(button) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Preparing...";
    try {
      const format = button.dataset.export;
      const view = ui.tab === "sheet" ? "sheet" : "summary";
      const response = preview ? await preview.file(clean(), format, view) : await api(`/admin/data/reports/totals/export/${format}`, { ...post("", { view }), raw: true });
      if (!response.ok) throw new Error((await response.json().catch(() => ({})))?.error?.message || "The file could not be downloaded.");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = serverFilename(response, `GBTF-report.${format}`);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch (error) {
      $r("[data-error]").textContent = error.message;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  function render() {
    const d = ui.data, o = d.options, l = d.layout;
    for (const k of ["accent", "accentInk", "logoColor", "filterColor", "filterInk", "filterBoxColor", "filterBoxInk", "chartColor"]) ui.root.style.setProperty(`--rt-${k}`, l[k]);
    ui.root.style.setProperty("--rt-mapHeight", `${mapHeights[l.mapSize]}px`);
    ui.root.classList.toggle("rt-serif", l.font === "serif");
    ui.root.classList.toggle("rt-plain", !l.stripes);
    $r(".rt-logo").classList.toggle("hidden", !l.showLogo);
    $r(".rt-dates").classList.toggle("hidden", !l.showDates);
    $r(".rt-top").classList.toggle("solo", !l.showDates);
    $r("[data-metrics]").classList.toggle("hidden", !l.showMetrics);
    $r("[data-customize]").classList.toggle("hidden", !d.canCustomize);
    ui.root.querySelectorAll("[data-f]").forEach((s) => {
      const k = s.dataset.f;
      s.previousElementSibling.textContent = l.groups[k] || l.labels[k];
      // A hidden filter comes back while it is in use, so it can be cleared.
      s.parentElement.classList.toggle("hidden", l.filters[k] === false && !d.selected[k]);
    });
    $r("[data-title]").textContent = d.title;
    $r("[data-sub]").textContent = d.subtitle;
    ui.root.querySelectorAll("[data-date]").forEach((i) => { i.value = d.period[i.dataset.date]; i.disabled = !o.custom; });
    $r('[data-export="pdf"]').classList.toggle("hidden", !o.pdf);
    $r('[data-export="csv"]').classList.toggle("hidden", !o.csv);
    ui.root.querySelectorAll("[data-export]").forEach((b) => (b.disabled = !d.reports));
    const approve = $r("[data-approve-all]");
    approve.classList.toggle("hidden", !d.approvable);
    approve.textContent = `Approve all (${fmt(d.approvable)})`;

    const kinds = [...new Set(o.periods.map((p) => p.kind))];
    $r('[data-f="period"]').innerHTML = option("all", "All-Time", d.period.id === "all") + (o.custom ? option("custom", "Custom dates", d.period.id === "custom") : "") +
      kinds.map((k) => `<optgroup label="${kindNames[k]}">${o.periods.filter((p) => p.kind === k).map((p) => option(p.id, p.label, p.id === d.period.id)).join("")}</optgroup>`).join("");
    for (const k of dims) {
      const s = $r(`[data-f="${k}"]`);
      s.innerHTML = option("", "All", !d.selected[k]) + o[k].map((v) => option(v, v, v === d.selected[k])).join("");
      s.disabled = !o[k].length;
      s.title = d.selected[k] || "All";
    }
    $r('[data-f="source"]').innerHTML = o.sources.map((s) => option(s.value, s.label, s.value === d.source)).join("");
    const status = $r('[data-f="status"]');
    status.innerHTML = option("all", "All active", d.status === "all") + option("approved", "Approved only", d.status === "approved");
    status.disabled = o.statusLocked;

    // Paired figures sit together so totals can be read against what is new.
    const groups = [];
    for (const m of d.metrics) {
      const last = groups[groups.length - 1];
      if (m.pair && last && last[0].pair === m.pair) last.push(m); else groups.push([m]);
    }
    const compact = l.cards === "compact";
    const box = $r("[data-metrics]");
    box.classList.toggle("compact", compact);
    const card = (m) => `<button class="rt-metric ${m.key === d.metric && ui.tab === "summary" ? "on" : ""}" style="--c:${m.color}" data-metric="${m.key}" title="${ui.tab === "summary" ? `Show ${esc(m.label)} in the chart and map` : countCols.includes(m.key) ? `Only reports with ${esc(m.label)}` : esc(m.label)}"><span>${esc(m.label)}</span><strong>${fmt(d.totals[m.key])}</strong></button>`;
    box.innerHTML = compact ? d.metrics.map(card).join("") : groups.map((g) => `<div class="rt-group ${g.length > 1 ? "pair" : ""}">${g.map((m) =>
      `<button class="rt-metric ${m.key === d.metric && ui.tab === "summary" ? "on" : ""}" style="background:${m.color};color:${m.ink}" data-metric="${m.key}" title="${ui.tab === "summary" ? `Show ${esc(m.label)} in the chart and map` : countCols.includes(m.key) ? `Only reports with ${esc(m.label)}` : esc(m.label)}"><span>${esc(m.label)}</span><strong>${fmt(d.totals[m.key])}</strong></button>`).join('<i aria-hidden="true">/</i>')}</div>`).join("");
    fitCards();
    if (!ui.watch) {
      ui.watch = new ResizeObserver(fitCards);
      ui.watch.observe(ui.root);
    }
    ui.root.querySelectorAll("[data-metric]").forEach((b) => (b.onclick = () => {
      const key = b.dataset.metric;
      if (ui.tab === "summary") { ui.query.metric = key; ui.sortTable = null; reload(); }
      else if (countCols.includes(key)) { ui.query.columns[key] = ">0"; syncInputs(); reload(); }
    }));

    const chips = Object.entries(clean().columns);
    $r("[data-chips]").innerHTML = (l.showCount ? `<span>${fmt(d.reports)} report${d.reports === 1 ? "" : "s"}</span>` : "") + chips.map(([k, v]) =>
      `<button class="rs-chip" data-chip="${esc(k)}" title="Remove filter">${esc(colName(k))}: ${esc(countCols.includes(k) && /^\d+$/.test(v) ? `>=${v}` : v)} ×</button>`).join("");
    ui.root.querySelectorAll("[data-chip]").forEach((b) => (b.onclick = () => { delete ui.query.columns[b.dataset.chip]; syncInputs(); reload(); }));
    $r("[data-note]").textContent = [d.note, l.note].filter(Boolean).join("\n\n");
    if (ui.tab === "sheet") renderSheet(); else renderSummary();
  }

  // Spreads compact cards over even rows.
  function fitCards() {
    const box = ui.root?.querySelector(".rt-metrics.compact");
    if (!box || !box.clientWidth) return;
    const count = box.children.length;
    const most = Math.max(1, Math.floor((box.clientWidth + 6) / 90));
    box.style.gridTemplateColumns = `repeat(${Math.ceil(count / Math.ceil(count / most))}, minmax(0, 1fr))`;
  }

  const colName = (k) => (textCols.find(([c]) => c === k) || [])[1] || metric(k)?.label || k;

  // ---------- summary ----------

  function renderSummary() {
    const d = ui.data;
    const body = $r("[data-body]");
    const set = d.chart.series.map((s) => [s.key, s.color, s.label]);
    const parts = d.layout.sections.filter((s) => s.enabled).map((s) => s.key);
    const sections = {
      chart: `<section class="rt-chart"><h3>${esc(d.chart.title)}</h3>
        <div class="rt-legend">${set.map(([, c, l]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join("")}</div>
        <div class="rt-plot"></div></section>`,
      map: `<section class="rt-mapbox"><h3>${esc(d.layout.mapTitle)} <small>${d.mapKey.focus && d.layout.mapArea === "auto" ? `${esc(d.mapKey.focus.name)} · ` : ""}${esc(metric(d.metric).label)} by ${esc(d.layout.groups.country.toLowerCase())}</small></h3><div class="rt-map" data-map></div></section>`,
      ranked: `<div class="rt-lower">
        <section><h3>${esc(d.chart.ranked)}</h3>
          <div class="rt-scroll"><table class="rt-mini"><thead><tr><th></th><th>${esc(d.groupLabel)}</th>${set.map(([, , l]) => `<th class="n">${esc(l)}</th>`).join("")}</tr></thead>
          <tbody>${d.table.map((r, i) => `<tr ${pick(r)}><td class="idx">${i + 1}</td><td>${esc(nameOf(r.label))}</td>${set.map(([k]) => `<td class="n">${fmt(r.values[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>
      </div>`,
      full: `<section><h3>${esc(d.chart.full)}</h3><div class="rt-scroll tall" data-full></div></section>`,
    };
    body.innerHTML = `<div class="rt-tools">
        <label>Group by <select data-group>${d.options.groups.map((g) => option(g.value, g.label, g.value === d.group)).join("")}</select></label>
        <label>Show <select data-show>${d.metrics.map((m) => option(m.key, m.label, m.key === d.metric)).join("")}</select></label>
        ${d.layout.showHints ? '<span class="muted">Click a total to chart it. Click a bar, row, or country to filter by it.</span>' : ""}
      </div>` + (!d.reports ? `<p class="rt-empty">No reports found for the selected filters.</p>${d.mapKey.elsewhere.length && parts.includes("map") ? `<div class="rt-map" data-map></div>` : ""}` : parts.map((p) => sections[p]).join(""));
    $r("[data-group]").onchange = (e) => { ui.query.group = e.target.value; reload(); };
    $r("[data-show]").onchange = (e) => { ui.query.metric = e.target.value; ui.sortTable = null; reload(); };
    if (!d.reports) { if ($r("[data-map]")) drawMap(); return; }
    if ($r(".rt-plot")) $r(".rt-plot").innerHTML = chart(d.table, set);
    bindPicks(body);
    if ($r("[data-full]")) renderFull();
    if ($r("[data-map]")) drawMap();
  }

  const pickable = () => dims.includes(ui.data.group) && ui.data.options[ui.data.group].length > 0;
  const pick = (r) => (pickable() && r.value && ui.data.selected[ui.data.group] !== r.value ? `data-pick="${esc(r.value)}" data-in="${esc(r.country)}" tabindex="0" role="button"` : "");
  function bindPicks(root) {
    root.querySelectorAll("[data-pick]").forEach((el) => {
      const go = () => {
        const g = ui.data.group;
        if ((g === "church" || g === "person") && el.dataset.in) ui.query.country = el.dataset.in;
        setFilter(g, el.dataset.pick);
      };
      el.onclick = go;
      el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
    });
  }

  function chart(rows, set) {
    const shown = rows.slice(0, ui.data.layout.chartBars);
    if (!shown.length) return '<p class="rt-empty">Nothing to chart.</p>';
    const peak = Math.max(0, ...shown.flatMap((r) => set.map(([k]) => r.values[k])));
    const raw = Math.max(1, peak / 4);
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((m) => m >= raw && Number.isInteger(m)) || Math.ceil(raw);
    const max = step * 4;
    const room = ($r(".rt-plot")?.clientWidth || 1000) - 60;
    const slot = Math.max(64, Math.min(160, Math.floor(room / shown.length)));
    const ph = chartHeights[ui.data.layout.chartSize], w = 56 + slot * shown.length, h = ph + 70, top = 22;
    const bw = Math.min(34, (slot * 0.84) / set.length);
    const grid = [0, 1, 2, 3, 4].map((i) => { const y = top + ph - (ph * i) / 4; return `<line x1="50" x2="${w}" y1="${y}" y2="${y}" stroke="${i ? "#d6d6d6" : "#555"}"/><text x="44" y="${y + 4}" text-anchor="end">${fmt(step * i)}</text>`; }).join("");
    const wrap = (t) => {
      const max = Math.floor(slot / 6);
      if (t.length <= max) return [t];
      let cut = t.lastIndexOf(" ", max); if (cut < 4) cut = max;
      const rest = t.slice(cut).trim();
      return [t.slice(0, cut), rest.length > max ? rest.slice(0, max - 1) + "…" : rest];
    };
    const bars = shown.map((r, i) => {
      const cx = 56 + slot * (i + 0.5);
      return `<g ${pick(r)}><title>${esc(nameOf(r.label))}: ${set.map(([k, , l]) => `${esc(l)} ${fmt(r.values[k])}`).join(", ")}</title><rect x="${cx - slot / 2}" y="${top}" width="${slot}" height="${h - top}" fill="transparent"/>` +
        set.map(([k, c], j) => { const v = r.values[k], bh = (ph * v) / max, x = cx - (bw * set.length) / 2 + j * bw; return `<rect x="${x}" y="${top + ph - bh}" width="${bw - 2}" height="${bh}" fill="${c}"/>${ui.data.layout.chartValues ? `<text x="${x + bw / 2 - 1}" y="${top + ph - bh - 5}" text-anchor="middle" fill="${c}" class="${fmt(v).length > 3 && bw < 30 ? "sm" : ""}">${fmt(v)}</text>` : ""}`; }).join("") +
        wrap(nameOf(r.label)).map((t, j) => `<text x="${cx}" y="${top + ph + 18 + j * 14}" text-anchor="middle">${esc(t)}</text>`).join("") + `</g>`;
    }).join("");
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Bar chart">${grid}${bars}</svg>`;
  }

  const paint = (m) => (m ? `background:${m.color};color:${m.ink}` : `background:${ui.data.layout.headerColor};color:${ui.data.layout.headerInk}`);

  function renderFull() {
    const d = ui.data;
    const cols = [...d.metrics.map((m) => [m.key, m.label, paint(m)]), ...(d.layout.showReports ? [["reports", d.layout.labels.reports, paint()]] : [])];
    const val = (r, k) => (k === "reports" ? r.reports : r.values[k]);
    const rows = [...d.table];
    const s = ui.sortTable;
    if (s) rows.sort((a, b) => s.dir * (s.key === "label" ? a.label.localeCompare(b.label) : val(a, s.key) - val(b, s.key)));
    const arrow = (k) => (s && s.key === k ? (s.dir > 0 ? " ▲" : " ▼") : "");
    const box = $r("[data-full]");
    box.innerHTML = `<table class="rt-grid"><thead><tr><th data-sort="label" style="${paint()}">${esc(d.groupLabel)}${arrow("label")}</th>${cols.map(([k, l, c]) => `<th class="n" data-sort="${k}" style="${c}">${esc(l)}${arrow(k)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr ${pick(r)}><td>${esc(nameOf(r.label))}</td>${cols.map(([k]) => `<td class="n ${val(r, k) ? "" : "zero"}">${fmt(val(r, k))}</td>`).join("")}</tr>`).join("")}</tbody>
      <tfoot><tr><td>${esc(d.layout.total)}</td>${cols.map(([k]) => `<td class="n">${fmt(k === "reports" ? d.reports : d.totals[k])}</td>`).join("")}</tr></tfoot></table>`;
    box.querySelectorAll("[data-sort]").forEach((th) => (th.onclick = () => {
      const key = th.dataset.sort;
      ui.sortTable = { key, dir: s && s.key === key ? -s.dir : key === "label" ? 1 : -1 };
      renderFull();
    }));
    bindPicks(box);
  }

  // ---------- map ----------

  const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;

  async function drawMap() {
    const box = $r("[data-map]");
    try {
      worldMap ||= await (await fetch("./world-map.json?v=2")).json();
    } catch {
      box.innerHTML = `<p class="muted">The map could not be loaded.</p>`;
      return;
    }
    if (!box.isConnected) return;
    const d = ui.data, key = d.metric, k = d.mapKey, label = metric(key).label;
    const by = new Map();
    for (const m of d.map) if (m.shape && (!by.has(m.shape) || m.values[key] > by.get(m.shape).values[key])) by.set(m.shape, m);
    const shapes = new Map(worldMap.map((s) => [s.n, s]));
    const canPick = d.options.country.length > 0;
    const chosen = d.selected.country && d.map.find((m) => m.country === d.selected.country);
    const focus = k.focus;
    // The map follows the filters until another area is picked above it.
    const scope = [d.selected.continent, d.selected.region, d.selected.country, d.selected.person, d.selected.church].join("|");
    if (ui.scope !== undefined && ui.scope !== scope && d.layout.mapArea === "auto") ui.view = "auto";
    ui.scope = scope;
    const view = ui.view === "auto" ? (focus ? "auto" : "World") : k.views[ui.view] ? ui.view : "World";
    const views = focus ? ["auto", ...Object.keys(k.views).filter((v) => v !== focus.name)] : Object.keys(k.views);
    const inside = view === "auto" ? new Set(focus.inside) : null;

    let [x0, y0, x1, y1] = view === "auto" ? focus.box : k.views[view];
    if (view !== "World") {
      // Keep every reported country of that continent in view.
      for (const [n] of by) {
        const s = shapes.get(n);
        if (s?.c !== view) continue;
        x0 = Math.min(x0, s.p[0] - 40); y0 = Math.min(y0, s.p[1] - 40); x1 = Math.max(x1, s.p[0] + 40); y1 = Math.max(y1, s.p[1] + 40);
      }
      const ratio = Math.min(2, Math.max(1.1, (box.clientWidth - 26) / mapHeights[d.layout.mapSize]));
      let w = x1 - x0, h = y1 - y0;
      if (w / h < ratio) w = h * ratio; else h = w / ratio;
      [x0, y0, x1, y1] = [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, (x0 + x1 + w) / 2, (y0 + y1 + h) / 2];
    }
    const w = x1 - x0, h = y1 - y0, unit = w / 1000;
    const describe = (m) => `${m.country}: ${fmt(m.values[key])} ${label.toLowerCase()} · ${plural(m.reports, "report")}`;
    const hint = canPick ? "Point at a country to see its figures. Click a colored country to filter by it." : "Point at a country to see its figures.";

    const land = [], marks = [];
    let dots = false;
    const dotted = new Set();
    for (const s of worldMap) {
      const m = by.get(s.n);
      if (!m) {
        if (s.d) land.push(`<path d="${s.d}" fill="${k.none}" ${inside && !inside.has(s.n) ? 'fill-opacity="0.4" ' : ""}data-tip="${esc(s.n)}: no reports"/>`);
        continue;
      }
      const small = !s.d || k.dots && Math.max(s.b[2] - s.b[0], s.b[3] - s.b[1]) < unit * 16;
      if (small) dots = true;
      if (small) dotted.add(s.n);
      marks.push(`<g data-tip="${esc(describe(m))}" ${canPick ? `data-country="${esc(m.country)}"` : ""} class="${chosen === m ? "on" : ""}">${s.d ? `<path d="${s.d}" fill="${m.color}"/>` : ""}${small ? `<circle cx="${s.p[0]}" cy="${s.p[1]}" r="${unit * 5}" fill="${m.color}"/>` : ""}</g>`);
    }
    const names = [];
    if (view !== "World" && k.names) {
      // Sized in screen pixels, skipping names that would overlap.
      const px = w / Math.max(280, Math.min(box.clientWidth - 26, mapHeights[d.layout.mapSize] * (w / h)));
      const taken = [];
      const short = { "Democratic Republic of the Congo": "DR Congo", "Central African Republic": "C. African Rep." };
      for (const [n, m] of [...by].sort((p, q) => q[1].values[key] - p[1].values[key])) {
        const s = shapes.get(n);
        if (!s) continue;
        const [cx, cy] = s.p;
        if (cx < x0 || cx > x1 || cy < y0 || cy > y1) continue;
        const text = short[m.country] || m.country;
        const tw = (text.length * 6.4 + 8) * px, th = 16 * px, gap = unit * 5 + 3 * px;
        const fits = !dotted.has(n) && s.b[2] - s.b[0] >= tw * 0.7 && s.b[3] - s.b[1] >= th;
        if (!fits && by.size > 1) continue;
        const spots = fits ? [[cx - tw / 2, cy - th / 2]] : [[s.b[2] + gap, cy - th / 2], [s.b[0] - gap - tw, cy - th / 2]];
        const spot = spots.map(([x, y]) => [Math.min(Math.max(x, x0 + 2 * px), x1 - tw - 2 * px), Math.min(Math.max(y, y0 + 2 * px), y1 - th - 2 * px)])
          .find(([x, y]) => !taken.some((t) => x < t[2] && x + tw > t[0] && y < t[3] && y + th > t[1]));
        if (!spot) continue;
        taken.push([spot[0], spot[1], spot[0] + tw, spot[1] + th]);
        names.push(`<text x="${spot[0] + tw / 2}" y="${spot[1] + th / 2}" font-size="${12 * px}" stroke-width="${3 * px}">${esc(text)}</text>`);
      }
    }
    const swatch = (color, text) => `<li><i style="background:${color}"></i>${esc(text)}</li>`;
    const listed = [...d.map].sort((a, b) => b.values[key] - a.values[key] || b.reports - a.reports || a.country.localeCompare(b.country));
    const lost = d.map.filter((m) => !m.shape).map((m) => m.country);
    const others = k.elsewhere;
    const when = d.period.id === "all" ? "all time" : d.period.label;

    box.innerHTML = `
      ${d.layout.showMapViews ? `<div class="rt-views" role="group" aria-label="Map area">${views.map((v) => `<button class="${v === view ? "on" : ""}" data-view="${esc(v)}" aria-pressed="${v === view}">${esc(v === "auto" ? focus.name : v)}</button>`).join("")}</div>` : ""}
      <div class="rt-canvas"><svg viewBox="${x0} ${y0} ${w} ${h}" role="img" aria-label="Map of ${esc(label)} by country">${land.join("")}${marks.join("")}<g class="rt-names" aria-hidden="true">${names.join("")}</g></svg>
        <div class="rt-tip" data-readout>${esc(hint)}</div></div>
      ${k.legend ? `<div class="rt-key">
        <strong>What the colors mean</strong>
        <span>${esc(label)} per country (${esc(when)}).${k.bands.length > 1 ? k.shade ? ` Darker ${k.shade} means a higher number.` : " The colors run from the lowest to the highest range." : ""}</span>
        <ul>${k.bands.map((b) => swatch(b.color, b.label)).join("")}${swatch(k.zero, `Has reports, but 0 ${label.toLowerCase()}`)}${swatch(k.none, "No reports")}${dots ? `<li><i class="dot"></i>A dot marks a small country</li>` : ""}</ul>
      </div>` : ""}
      ${listed.length && !d.layout.showMapList ? "" : listed.length ? `<div class="rt-places"><strong>${fmt(listed.length)} ${listed.length === 1 ? "country" : "countries"} with reports</strong><div>${listed.map((m) => `<button data-country="${esc(m.country)}" title="${esc(describe(m))}" ${canPick ? "" : "disabled"} class="${chosen === m ? "on" : ""}"><i style="background:${m.color}"></i>${esc(m.country)} <b>${fmt(m.values[key])}</b></button>`).join("")}</div></div>` : d.reports ? `<p class="muted">No country is recorded for these reports.</p>` : ""}
      ${lost.length ? `<p class="muted">Not shown on the map because the place was not recognized: ${esc(lost.join(", "))}.</p>` : ""}
      ${others.length ? `<p class="rt-others">${fmt(others.length)}${listed.length ? " more" : ""} ${others.length === 1 ? "country has" : "countries have"} reports outside ${esc(d.period.label)}: ${esc(others.slice(0, 8).join(", "))}${others.length > 8 ? ` and ${fmt(others.length - 8)} more` : ""}. <button class="ghost" data-alltime>Show All-Time</button></p>` : ""}`;

    const readout = box.querySelector("[data-readout]");
    const svg = box.querySelector("svg");
    svg.onmouseover = (e) => { const tip = e.target.closest("[data-tip]"); readout.textContent = tip ? tip.dataset.tip : hint; };
    svg.onmouseleave = () => { readout.textContent = hint; };
    box.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => { ui.view = b.dataset.view; drawMap(); }));
    box.querySelectorAll("[data-country]").forEach((g) => (g.onclick = () => {
      const next = d.selected.country === g.dataset.country ? "" : g.dataset.country;
      setFilter("country", next);
    }));
    const all = box.querySelector("[data-alltime]");
    if (all) all.onclick = () => { delete ui.query.from; delete ui.query.to; setFilter("period", "all"); };
  }

  // ---------- sheet ----------

  function syncInputs() {
    ui.root.querySelectorAll("[data-col]").forEach((i) => (i.value = ui.query.columns[i.dataset.col] || ""));
  }

  function renderSheet() {
    const d = ui.data;
    const body = $r("[data-body]");
    const shape = JSON.stringify([textCols, d.metrics, d.layout]);
    if (!$r("[data-rows]") || body.dataset.shape !== shape) {
      body.dataset.shape = shape;
      const head = (k, l, c, n) => `<th class="${n ? "n" : ""}" style="${c}"><button data-sort="${k}">${esc(l)}<span></span></button></th>`;
      const filter = (k, l, n) => `<th><input size="4" data-col="${k}" aria-label="Filter ${esc(l)}" placeholder="${n ? ">0" : "Filter"}" title="${n ? "Examples: 10 (10 or more), >5, <5, =0, 5-20" : "Show rows containing this text"}" value="${esc(ui.query.columns[k] || "")}" /></th>`;
      body.innerHTML = `<p class="muted ${d.layout.showHints ? "" : "hidden"}">Type under a heading to filter that column. For numbers use 10 (10 or more), &gt;5, &lt;5, =0, or 5-20. Click a heading to sort, a total above to show only reports that have it, or a row to open the report.</p>
        <div class="rt-scroll tall"><table class="rt-grid rt-rows"><thead><tr><th class="idx" style="${paint()}">#</th>${textCols.map(([k, l]) => head(k, l, paint())).join("")}${countCols.map((k) => head(k, metric(k).label, paint(metric(k)), true)).join("")}</tr>
        <tr class="rt-filter-row"><th></th>${textCols.map(([k, l]) => filter(k, l)).join("")}${countCols.map((k) => filter(k, metric(k).label, true)).join("")}</tr></thead><tbody data-rows></tbody><tfoot data-foot></tfoot></table></div><div class="rt-more" data-more></div>`;
      body.querySelectorAll("[data-col]").forEach((i) => (i.oninput = () => { ui.query.columns[i.dataset.col] = i.value; later(); }));
      body.querySelectorAll("[data-sort]").forEach((b) => (b.onclick = () => {
        const k = b.dataset.sort, now = sortNow();
        Object.assign(ui.query, { sort: k, dir: now.key === k ? (now.dir === "asc" ? "desc" : "asc") : k === "date" || countCols.includes(k) ? "desc" : "asc" });
        reload();
      }));
    }
    const s = sortNow();
    body.querySelectorAll("[data-sort]").forEach((b) => (b.querySelector("span").textContent = b.dataset.sort === s.key ? (s.dir === "asc" ? " ▲" : " ▼") : ""));
    const cell = (r, k) => {
      const v = r.values[k];
      if (v === undefined) return `<td class="n zero"></td>`;
      return r.omitted.includes(k) ? `<td class="n omitted" title="Not added to the total because more direct reports cover this place and quarter">${fmt(v)}</td>` : `<td class="n ${v ? "" : "zero"}">${fmt(v)}</td>`;
    };
    $r("[data-rows]").innerHTML = d.sheet.slice(0, ui.limit).map((r, i) => `<tr ${preview ? "" : `data-open="${esc(r.id)}" tabindex="0"`}><td class="idx">${i + 1}</td>${textCols.map(([k]) => `<td class="${k === "date" || k === "contact" ? "nowrap" : ""}">${esc(k === "date" && /^\d{4}-/.test(r.date) ? dateText(r.date) : r[k])}</td>`).join("")}${countCols.map((k) => cell(r, k)).join("")}</tr>`).join("") ||
      `<tr><td colspan="${textCols.length + countCols.length + 1}" class="rt-empty">No reports found for the selected filters.</td></tr>`;
    const foot = { role: `${fmt(d.reports)} reports`, continent: fmt(d.totals.continents), region: fmt(d.totals.regions), country: fmt(d.totals.countries), church: fmt(d.totals.churches) };
    $r("[data-foot]").innerHTML = `<tr><td></td>${textCols.map(([k], i) => `<td>${esc(i ? foot[k] || "" : d.layout.total)}</td>`).join("")}${countCols.map((k) => `<td class="n">${fmt(d.totals[k])}</td>`).join("")}</tr>`;
    $r("[data-more]").innerHTML = d.sheet.length > ui.limit ? `<button class="ghost">Show more (${fmt(ui.limit)} of ${fmt(d.sheet.length)})</button>` : "";
    const more = $r("[data-more] button");
    if (more) more.onclick = () => { ui.limit += 500; renderSheet(); };
    body.querySelectorAll("[data-open]").forEach((tr) => {
      const open = () => {
        const r = d.sheet.find((x) => x.id === tr.dataset.open);
        showReport(r.id, { title: r.role, submittedBy: r.person }).catch((error) => alert(error.message));
      };
      tr.onclick = open;
      tr.onkeydown = (e) => { if (e.key === "Enter") open(); };
    });
  }

  function sortNow() {
    const key = ui.query.sort || "date";
    return { key, dir: ui.query.dir || (key === "date" || countCols.includes(key) ? "desc" : "asc") };
  }

  // ---------- entry ----------

  function tabs() {
    return `<div class="rs-tabs rt-tabs" role="tablist">${[["summary", "Totals report"], ["sheet", "Report sheet"], ["list", "Manage reports"]].map(([k, l]) => `<button role="tab" aria-selected="${ui.tab === k}" class="${ui.tab === k ? "on" : ""}" data-tab="${k}">${l}</button>`).join("")}</div>`;
  }
  function bindTabs(root) {
    root.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { ui.tab = b.dataset.tab; ui.picked = true; loadPage(); }));
  }

  return {
    get tab() { return ui.tab; },
    settingsSaved() { if (ui.tab === "list" && !ui.picked) ui.tab = "summary"; },
    addTabs(panel) {
      panel.querySelector(".page-head").insertAdjacentHTML("afterend", tabs());
      bindTabs(panel);
    },
    async open(panel) {
      panel.innerHTML = `${pageHead("Reports Management", "Filter report totals and browse every report behind them.")}${tabs()}<div class="rt">Loading...</div>`;
      bindTabs(panel);
      ui.root = panel.querySelector(".rt");
      try {
        await load(true);
      } catch (error) {
        ui.root.innerHTML = `<p class="error">${esc(error.message)}</p>`;
        return;
      }
      if (!ui.root.isConnected || !ui.data) return;
      if (ui.tab === "list") return loadPage();
      panel.querySelector(".rt-tabs").outerHTML = tabs();
      bindTabs(panel);
      shell();
      render();
    },
    async show(root) {
      ui.root = root;
      await load();
      if (!root.isConnected) return;
      shell();
      render();
    },
  };
  }

  window.reportTotals = create();
  window.reportTotals.preview = (root, options) => create(options).show(root);
})();
