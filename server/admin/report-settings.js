// Report Settings page for the Super Admin. Relies on helpers in admin.js.
(() => {
  const tabs = [["naming", "File naming"], ["headings", "Headings and layout"], ["senders", "Senders"], ["periods", "Periods"], ["areas", "Areas"], ["sources", "Sources"], ["totals", "Totals Report"], ["preview", "Preview"]];
  const typeNames = { CHURCH_PLANTER_MONTHLY: "Church planter", TRAINER_QUARTERLY: "Trainer", NATIONAL_COORDINATOR: "National coordinator", REGIONAL_DIRECTOR: "Regional director", CONTINENTAL_DIRECTOR: "Continent director", OTHER: "Other" };
  const periodNames = { month: "Monthly", quarter: "Quarterly", half: "Half-yearly", year: "Yearly", custom: "Custom dates" };
  const groupNames = { region: "Region", country: "Country", church: "Church", person: "Person", location: "Location", month: "Month", quarter: "Quarter" };
  const tokenHelp = {
    prefix: "Prefix", period: "Period", type: "Report type", place: "Country, or region for directors", country: "Country", region: "Region", person: "Person", church: "Church",
    ref: "Reference", document: "Document word", area: "Area", source: "Source", group: "Grouping, when changed", status: "Approved, when filtered", date: "Today's date",
    year: "Year", title: "Report title", sender: "Person sending",
  };
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const e = (value) => escapeHtml(value);
  const clone = (value) => JSON.parse(JSON.stringify(value));

  let meta, draft, saved, tab, root, examples, timer, previewQuery = {}, preview = null, openSource = "", part = "look", trying = "summary", tryUrl = "";

  const get = (path) => path.split(".").reduce((node, key) => node[key], draft);
  const set = (path, value) => {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((node, key) => node[key], draft)[last] = value;
  };
  const dirty = () => JSON.stringify(draft) !== saved;

  // ---------- controls ----------
  const hint = (text) => (text ? `<small class="rs-hint">${e(text)}</small>` : "");
  const text = (path, label, o = {}) =>
    `<label class="${o.wide ? "rs-wide" : ""}">${e(label)}<input data-path="${path}" type="${o.type || "text"}" value="${e(get(path))}" ${o.max ? `maxlength="${o.max}"` : ""} ${o.placeholder ? `placeholder="${e(o.placeholder)}"` : ""} ${o.list ? `list="${o.list}"` : ""} ${o.redraw ? "data-redraw" : ""} />${hint(o.hint)}</label>`;
  const area = (path, label, o = {}) =>
    `<label class="rs-wide">${e(label)}<textarea data-path="${path}" ${o.lines ? 'data-kind="lines"' : ""} rows="${o.rows || 3}" ${o.max ? `maxlength="${o.max}"` : ""} placeholder="${e(o.placeholder || "")}">${e(o.lines ? get(path).join("\n") : get(path))}</textarea>${hint(o.hint)}</label>`;
  const check = (path, label, o = {}) =>
    `<label class="check ${o.wide ? "rs-wide" : ""}"><input data-path="${path}" type="checkbox" ${get(path) ? "checked" : ""} ${o.redraw ? "data-redraw" : ""} /><span>${e(label)}${hint(o.hint)}</span></label>`;
  const select = (path, label, options, o = {}) =>
    `<label>${e(label)}<select data-path="${path}" ${o.number ? 'data-kind="number"' : ""} ${o.redraw ? "data-redraw" : ""}>${options.map(([value, name]) => `<option value="${e(value)}" ${String(get(path)) === String(value) ? "selected" : ""}>${e(name)}</option>`).join("")}</select>${hint(o.hint)}</label>`;
  const number = (path, label, min, max, o = {}) =>
    `<label>${e(label)}<input data-path="${path}" data-kind="number" type="number" min="${min}" max="${max}" value="${e(get(path))}" />${hint(o.hint)}</label>`;
  const grid = (...items) => `<div class="rs-grid">${items.join("")}</div>`;
  const card = (title, intro, body) => `<section class="card-block"><h3>${e(title)}</h3>${intro ? `<p class="muted">${e(intro)}</p>` : ""}${body}</section>`;
  const tokens = (path, list) =>
    `<div class="rs-tokens">${list.map((token) => `<button type="button" class="ghost" data-token="${token}" data-for="${path}" title="${e(tokenHelp[token])}">{${token}} <span>${e(tokenHelp[token])}</span></button>`).join("")}</div>`;
  const example = (key) => `<p class="rs-example"><span>Example</span><code data-example="${key}">${e(examples[key])}</code></p>`;
  const remove = (path, index, label = "Remove") => `<button type="button" class="danger" data-remove="${path}" data-index="${index}">${label}</button>`;
  const add = (kind, label) => `<button type="button" class="ghost" data-add="${kind}">+ ${e(label)}</button>`;
  const countries = (path, label) => `<div class="rs-wide rs-field"><span class="rs-label">${e(label)}</span>
    <div class="rs-chips">${get(path).map((name, index) => `<button type="button" class="rs-chip" data-remove="${path}" data-index="${index}" aria-label="Remove ${e(name)}">${e(name)} ×</button>`).join("") || '<span class="muted">None</span>'}</div>
    <div class="rs-inline"><input data-country="${path}" list="rsCountries" placeholder="Type a country" aria-label="Add a country: ${e(label)}" /><button type="button" class="ghost" data-add-country="${path}">Add</button></div></div>`;

  // ---------- Totals Report ----------
  const sectionNames = { chart: "Chart", map: "Map", ranked: "Ranked table", full: "Full table of all totals" };
  const cardStyles = [["compact", "Compact (small, light cards)"], ["classic", "Classic (large, solid colors)"]];
  const sizes = [["small", "Small"], ["medium", "Medium"], ["large", "Large"]];
  const ink = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return (r * 299 + g * 587 + b * 114) / 1000 > 170 ? "#222222" : "#FFFFFF";
  };
  const paint = (hex) => `style="background:${e(hex)};color:${ink(hex)}"`;
  const tint = (path, label, o = {}) => text(path, label, { ...o, type: "color" });
  const checks = (...items) => `<div class="rs-checks">${items.join("")}</div>`;
  const shownMetrics = (keep) => draft.totals.metrics.filter((m) => m.enabled || m.key === keep).map((m) => [m.key, m.label || meta.totals.metrics[m.key]]);
  const mapAreas = () => [["auto", "Zoom to the selected area"], ...meta.totals.areas.map((a) => [a, a === "World" ? "Always the whole world" : `Always ${a}`])];
  const areaHint = "Follows the Continent, Region, and Country filters, and shows the whole world when none is chosen.";
  const mover = (path, index, count) => `<div class="actions"><button type="button" class="ghost" data-shift="${path}" data-index="${index}" data-by="-1" aria-label="Move up" ${index ? "" : "disabled"}>↑</button><button type="button" class="ghost" data-shift="${path}" data-index="${index}" data-by="1" aria-label="Move down" ${index < count - 1 ? "" : "disabled"}>↓</button></div>`;
  const orderList = (path, names, o = {}) => get(path).map((item, i, list) => {
    const p = `${path}.${i}`, name = names[item.key];
    return `<div class="rs-col ${o.color ? "tint" : o.label ? "" : "line"}">${check(`${p}.enabled`, name)}` +
      (o.label ? `<input data-path="${p}.label" maxlength="40" value="${e(item.label)}" aria-label="Name for ${e(name)}" />` : "") +
      (o.color ? `<input type="color" data-path="${p}.color" value="${e(item.color)}" aria-label="Color for ${e(name)}" />` : "") + mover(path, i, list.length) + "</div>";
  }).join("");

  function sample() {
    const t = draft.totals;
    return `<div class="rs-sample ${t.font === "serif" ? "serif" : ""}" aria-label="Sample of the header">
      <div class="top" ${paint(t.accent)}>${t.showLogo ? `<span ${paint(t.logoColor)}><img src="./logo.png" alt="" /></span>` : ""}<strong>${e(t.title)}</strong></div>
      <div class="sub">${e(t.allTime)}</div>
      <div class="bar" ${paint(t.filterColor)}><span ${paint(t.filterBoxColor)}>${e(t.labels.period)}</span><span ${paint(t.filterBoxColor)}>${e(t.groups.country)}</span><span ${paint(t.filterBoxColor)}>${e(t.labels.source)}</span></div>
      ${t.screen.cards === "compact" ? `<div class="tiles compact">${t.metrics.filter((m) => m.enabled).map((m) => `<span style="border-top-color:${e(m.color)}">${e(m.label)}</span>`).join("")}</div>` : `<div class="tiles">${t.metrics.filter((m) => m.enabled).map((m) => `<span ${paint(m.color)}>${e(m.label)}</span>`).join("")}</div>`}</div>`;
  }
  const sampleBox = () => `<div data-sample>${sample()}</div>`;

  function swatches() {
    const m = draft.totals.map;
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const a = rgb(m.low), b = rgb(m.high);
    const list = meta.totals.palettes[m.palette] || [0, 1, 2, 3, 4].map((i) => `rgb(${a.map((v, c) => Math.round(v + ((b[c] - v) * i) / 4)).join(",")})`);
    return list.map((c) => `<i style="background:${c}"></i>`).join("");
  }

  const totalParts = {
    look() {
      const t = "totals.";
      return card("Header", "These settings apply to the Totals Report in Reports Management, both on screen and in downloads.", sampleBox() + grid(
        text(t + "title", "Report title", { max: 80 }),
        text(t + "allTime", "Subtitle for all time", { max: 60, hint: "Shown when no period or filter is chosen." }),
        select(t + "font", "Font", [["sans", "Sans serif (Arial)"], ["serif", "Serif (Times)"]]),
        check(t + "showLogo", "Show the GBTF logo"),
      )) + card("Totals cards", "", grid(
        select(t + "screen.cards", "Card style on screen", cardStyles),
        select(t + "pdf.cards", "Card style in the PDF", cardStyles),
      )) + card("Colors", "Text on a colored background turns dark or white automatically so it stays readable. Colors for each total are under Totals and labels.", grid(
        tint(t + "accent", "Title bar"),
        tint(t + "logoColor", "Behind the logo"),
        tint(t + "filterColor", "Filter bar"),
        tint(t + "filterBoxColor", "Filter boxes"),
        tint(t + "headerColor", "Table headings"),
        tint(t + "chartColor", "Chart background", { hint: "A light color works best." }),
      ));
    },
    figures() {
      const t = "totals.";
      return card("Totals", "Choose which totals appear, what they are called, their colors, and their order. This applies on screen and in downloads.", sampleBox() + orderList(t + "metrics", meta.totals.metrics, { label: true, color: true })) +
        card("Tables", "", grid(
          select(t + "sort", "Row order", [["highest", "Highest first"], ["name", "A to Z"], ["reports", "Most reports first"]], { hint: "Months and quarters always stay in date order." }),
          text(t + "labels.total", "Total row label", { max: 30 }),
          text(t + "labels.unspecified", "Label for missing names", { max: 40 }),
          text(t + "labels.reports", "Reports column label", { max: 30 }),
          check(t + "showReports", "Show the Reports column"),
          check(t + "stripes", "Shade every other row"),
          check(t + "hideEmpty", "Hide rows where every figure is zero", { wide: true }),
        )) +
        card("Section headings", "{what} becomes the total being shown, such as Salvations and Baptisms. {by} becomes the grouping, such as country.", grid(
          text(t + "headings.chart", "Chart heading", { max: 80 }),
          text(t + "headings.ranked", "Ranked table heading", { max: 80 }),
          text(t + "headings.full", "Full table heading", { max: 80 }),
          text(t + "headings.map", "Map heading on screen", { max: 60 }),
        )) +
        card("Filter and grouping names", "", grid(
          text(t + "labels.period", "Period", { max: 40 }),
          ...Object.entries(meta.totals.groups).map(([key, name]) => text(`${t}groups.${key}`, name, { max: 40 })),
          text(t + "labels.source", "Reports from", { max: 40 }),
          text(t + "labels.combined", "Choice for all sources together", { max: 60 }),
          text(t + "labels.status", "Status", { max: 40 }),
        )) +
        card("Report sheet columns", "The columns before the figures, on screen and in the CSV download.", orderList(t + "sheet", meta.totals.columns, { label: true }));
    },
    chart() {
      const c = "totals.chart.", m = "totals.map.";
      return card("Chart", "Other totals use their own color in the chart.", grid(
        check(c + "pairs", "Show related totals side by side", { wide: true, hint: "Salvations with baptisms, and total trainers or churches with new ones." }),
        tint(c + "first", "Salvations bar color"),
        tint(c + "second", "Baptisms bar color"),
        text(c + "saved", "Salvations legend label", { max: 30 }),
        text(c + "baptized", "Baptisms legend label", { max: 30 }),
        check(c + "values", "Show numbers above the bars", { wide: true }),
      )) + card("Map", "", grid(
        select(m + "palette", "Color scale", [...Object.keys(meta.totals.palettes).map((k) => [k, k[0].toUpperCase() + k.slice(1)]), ["custom", "My own colors"]], { redraw: true }),
        ...(draft.totals.map.palette === "custom" ? [tint(m + "low", "Lowest range"), tint(m + "high", "Highest range")] : []),
      ) + `<div class="rs-swatches" data-swatches>${swatches()}</div>` + grid(
        tint(m + "zero", "Countries with reports but a total of 0"),
        tint(m + "none", "Countries with no reports"),
        check(m + "legend", "Show what the colors mean"),
        check(m + "dots", "Mark small countries with a dot"),
        check(m + "names", "Show country names when zoomed in"),
      ));
    },
    screen() {
      const s = "totals.screen.", now = draft.totals.screen;
      const periods = ["month", "quarter", "half", "year"].filter((k) => draft.periods.kinds[k].enabled || k === now.period).map((k) => [k, periodNames[k]]);
      const sources = Object.keys(draft.sources.kinds).filter((k) => draft.sources.kinds[k].enabled || k === now.source).map((k) => [k, draft.sources.kinds[k].label]);
      return card("When the report opens", "", grid(
        select(s + "tab", "Open on", [["summary", "Totals report"], ["sheet", "Report sheet"], ["list", "Manage reports"]]),
        select(s + "period", "Period", [["all", "All-Time"], ["default", "Same as the Periods tab"], ...periods]),
        select(s + "source", "Reports from", [["combined", draft.totals.labels.combined], ...sources]),
        select(s + "group", "Group by", Object.entries(draft.totals.groups)),
        select(s + "metric", "Total in the chart and map", shownMetrics(now.metric)),
        select(s + "mapArea", "Map area", mapAreas(), { hint: areaHint }),
        select(s + "cards", "Totals card style", cardStyles),
      )) + card("Sections", "Choose which parts appear and in what order.", orderList(s + "sections", sectionNames) + grid(
        select(s + "chartSize", "Chart height", sizes),
        number(s + "chartBars", "Most groups in the chart", 5, 100),
        select(s + "mapSize", "Map height", sizes),
        number(s + "sheetRows", "Report sheet rows shown at first", 50, 2000),
      )) + card("Show on screen", "", checks(
        check(s + "showMetrics", "Row of totals"),
        check(s + "showDates", "Start and end dates"),
        check(s + "showCount", "Number of reports"),
        check(s + "showHints", "Help text"),
        check(s + "showMapViews", "Continent buttons above the map"),
        check(s + "showMapList", "List of countries below the map"),
        check(s + "showNote", "Explanation of how totals are counted"),
      ) + area(s + "note", "Your own note below the report", { max: 600, placeholder: "Optional" })) +
        card("Filters", "The Period filter is always shown. A hidden filter reappears if someone clicks a bar, row, or country to use it.", checks(
          ...Object.keys(now.filters).map((k) => check(`${s}filters.${k}`, draft.totals.groups[k] || draft.totals.labels[k])),
        ));
    },
    pdf() {
      const p = "totals.pdf.";
      return card("Page", "", grid(
        select(p + "pageSize", "Page size", [["A4", "A4"], ["LETTER", "US Letter"], ["A3", "A3"]]),
        select(p + "orientation", "Orientation", [["landscape", "Landscape"], ["portrait", "Portrait"]]),
        select(p + "cards", "Totals card style", cardStyles),
      )) + card("What to include", "", checks(
        check(p + "showDates", "Start and end dates"),
        check(p + "showFilters", "Filter bar"),
        check(p + "showMetrics", "Row of totals"),
        check(p + "showChart", "Chart"),
        check(p + "showRanked", "Ranked table"),
        check(p + "showMap", "Map"),
        check(p + "showFull", "Full table of all totals"),
      )) + card("Chart and map", "", grid(
        select(p + "metric", "Total shown", [["follow", "Whatever is selected on screen"], ...shownMetrics(draft.totals.pdf.metric)]),
        number(p + "chartBars", "Most groups in the chart", 4, 30),
        select(p + "mapArea", "Map area", mapAreas(), { hint: areaHint }),
        select(p + "mapSide", "Map position", [["right", "Right of the ranked table"], ["left", "Left of the ranked table"]]),
      )) + card("Notes and footer", "", grid(
        text(p + "footer", "Footer text", { max: 120, hint: "Leave empty to hide it." }),
        check(p + "showFooterDate", "Show the date the report was created"),
        check(p + "showPageNumbers", "Show page numbers"),
        check(p + "showNote", "Explanation of how totals are counted"),
        area(p + "note", "Your own note at the end", { max: 600, placeholder: "Optional", hint: "Also added to the CSV download." }),
      )) + `<div class="actions"><button type="button" data-part="try" data-try="pdf">Preview the PDF</button></div>`;
    },
    csv() {
      const c = "totals.csv.";
      return card("CSV download", "", checks(
        check(c + "showHeader", "Title, dates, and filters above the table"),
        check(c + "showTotal", "Total row"),
        check(c + "showNote", "Explanation of how totals are counted"),
        check(c + "blankZeros", "Leave zeros blank"),
      ) + grid(select(c + "separator", "Separate columns with", [["comma", "Comma ( , )"], ["semicolon", "Semicolon ( ; )"], ["tab", "Tab"]]))) +
        card("File names", "These replace {document} in the compiled report pattern on the File naming tab.", grid(
          text("totals.pdf.fileWord", "Document word for the totals report", { max: 32 }),
          text("totals.pdf.sheetWord", "Document word for the report sheet", { max: 32 }),
        ) + example("totals") + example("totalsSheet")) +
        `<div class="actions"><button type="button" data-part="try" data-try="csv">Preview the CSV</button></div>`;
    },
    try() {
      const kinds = [["summary", "On screen"], ["sheet", "Report sheet"], ["pdf", "PDF"], ["csv", "CSV"]];
      return card("Preview", "Shows the Totals Report from live data using your current changes, before you save them.",
        `<div class="rs-parts">${kinds.map(([id, label]) => `<button type="button" class="${trying === id ? "on" : ""}" aria-pressed="${trying === id}" data-part="try" data-try="${id}">${label}</button>`).join("")}</div><div id="rsTry"><p>Loading...</p></div>`);
    },
  };

  const askTotals = (query, format, view = "summary") => api("/admin/report-settings/totals-preview", { method: "POST", raw: format !== "json", body: JSON.stringify({ settings: draft, query, format, view }) });
  async function totalsFile(query, format, view) {
    const response = await askTotals(query, format, view);
    if (!response.ok) throw new Error((await response.json().catch(() => ({})))?.error?.message || "The file could not be created.");
    return response;
  }
  async function loadTry() {
    const box = $("rsTry");
    if (!box) return;
    if (tryUrl) { URL.revokeObjectURL(tryUrl); tryUrl = ""; }
    try {
      if (trying === "summary" || trying === "sheet") {
        box.innerHTML = '<div class="rt">Loading...</div>';
        await window.reportTotals.preview(box.firstChild, { tab: trying, load: (query) => askTotals(query, "json"), file: totalsFile });
        return;
      }
      const response = await totalsFile({}, trying, "summary");
      const blob = await response.blob();
      if (!box.isConnected) return;
      tryUrl = URL.createObjectURL(blob);
      const name = serverFilename(response, `report.${trying}`);
      const link = `<div class="actions"><a class="rs-download" href="${tryUrl}" download="${e(name)}">Download ${e(name)}</a></div>`;
      box.innerHTML = link + (trying === "pdf" ? `<iframe class="rs-pdf" title="PDF preview" src="${tryUrl}"></iframe>` : `<pre class="rs-csv">${e(await blob.text())}</pre>`);
    } catch (error) {
      box.innerHTML = `<p class="error">${e(error.message)}</p>`;
    }
  }

  // ---------- tabs ----------
  const views = {
    naming() {
      const n = "naming.";
      return [
        card("Style", "Applies to every report file name. Only plain letters and digits are used, so files open on any device.", grid(
          text(n + "prefix", "Prefix", { max: 20, hint: "Leave empty for no prefix." }),
          select(n + "separator", "Between parts", [["_", "Underscore  A_B"], ["-", "Hyphen  A-B"], [".", "Dot  A.B"]]),
          select(n + "wordSeparator", "Between words", [["-", "Hyphen  South-Sudan"], ["_", "Underscore  South_Sudan"], ["", "Nothing  SouthSudan"]]),
          select(n + "letterCase", "Letter case", [["title", "Title Case"], ["lower", "lowercase"], ["upper", "UPPERCASE"]]),
          select(n + "dateStyle", "Date style", [["iso", "2026-12-30"], ["compact", "20261230"], ["dmy", "30-12-2026"]]),
          number(n + "referenceLength", "Reference length", 4, 12, { hint: "Characters taken from the report ID." }),
        )),
        card("Individual report", "Put the parts in the order you want. You can also type your own words between them. Keep {ref} so every file name is unique.",
          text(n + "report", "Pattern", { max: 200 }) + tokens(n + "report", meta.tokens.report) + example("report")),
        card("Compiled report", "", text(n + "compiled", "Pattern", { max: 200 }) + tokens(n + "compiled", meta.tokens.compiled) + grid(text(n + "compiledWord", "Document word", { max: 30 })) + example("compiled")),
        card("Admin export", "Used for the reports register and Jotform table exports.",
          text(n + "export", "Pattern", { max: 200 }) + tokens(n + "export", meta.tokens.export) + grid(text(n + "exportWord", "Document word for the reports register", { max: 40 })) + example("export")),
        card("Photos and attachments", "", check(n + "renameAttachments", "Rename attachments to match their report", { redraw: true, hint: "When off, the uploaded file name is kept." }) +
          (draft.naming.renameAttachments ? grid(text(n + "photoWord", "Word for photos", { max: 20 }), text(n + "attachmentWord", "Word for other files", { max: 20 })) : "") + example("photo") + example("attachment")),
        card("Report type names in file names", "", grid(...Object.keys(draft.naming.types).map((key) => text(`${n}types.${key}`, typeNames[key], { max: 40 })))),
        card("Source names in compiled file names", "", grid(...Object.keys(draft.naming.sources).map((key) => text(`${n}sources.${key}`, typeNames[key], { max: 40 })))),
      ].join("");
    },

    headings() {
      const h = "headings.";
      return [
        card("Header", "Shown on compiled reports and on individual report PDFs.", grid(
          text(h + "organization", "Organization name", { max: 100 }),
          text(h + "tagline", "Tagline", { max: 140, hint: "Leave empty to hide it." }),
          check(h + "showLogo", "Show the GBTF logo"),
        )),
        card("Compiled report titles", "You can insert {year}, {period}, {area}, or {source}. For example: GBTF {period} Report",
          grid(...Object.keys(periodNames).map((key) => text(`periods.kinds.${key}.title`, `${periodNames[key]} title`, { max: 80 })))),
        card("Summary lines", "The lines above the table.", grid(
          check(h + "showPeriod", "Show period"), text(h + "labels.period", "Period label", { max: 40 }),
          check(h + "showArea", "Show area"), text(h + "labels.area", "Area label", { max: 40 }),
          select(h + "showSource", "Show source", [["auto", "Only for sources other than church planters"], ["always", "Always"], ["never", "Never"]]), text(h + "labels.source", "Source label", { max: 40 }),
          text(h + "labels.status", "Status label", { max: 40 }), text(h + "labels.approved", "Text for approved reports only", { max: 60 }),
          check(h + "showReports", "Show number of reports"), text(h + "labels.reports", "Number of reports label", { max: 40 }),
          check(h + "showCount", "Show how many reported", { hint: "The label for this line is set under Sources." }), check(h + "showTop", "Show the top result"),
        )),
        card("Table", "Column headings for figures are set under Sources.", grid(
          text(h + "total", "Total row label", { max: 30 }),
          text(h + "unspecified", "Label for missing names", { max: 40 }),
          select(h + "sort", "Row order", [["name", "A to Z"], ["highest", "Highest first (by first column)"]]),
          text(h + "accent", "Accent color", { type: "color", hint: "Tints the table header and colors individual report titles." }),
          check(h + "hideEmpty", "Hide rows where every figure is zero"),
        ) + `<div class="table-wrap compact"><table><thead><tr><th>Grouped by</th><th>Column heading</th><th>Top result label</th></tr></thead><tbody>${Object.keys(groupNames)
          .map((key) => `<tr><td>${groupNames[key]}</td><td><input data-path="${h}groups.${key}.label" maxlength="40" value="${e(draft.headings.groups[key].label)}" aria-label="${groupNames[key]} heading" /></td><td><input data-path="${h}groups.${key}.top" maxlength="50" value="${e(draft.headings.groups[key].top)}" aria-label="${groupNames[key]} top label" /></td></tr>`)
          .join("")}</tbody></table></div>` + grid(text(h + "continentGroup", "Column heading for continent directors", { max: 40 }))),
        card("Footer and page", "", grid(
          text(h + "footer", "Footer text", { max: 120, hint: "Leave empty to hide it." }),
          select(h + "pageSize", "PDF page size", [["A4", "A4"], ["LETTER", "US Letter"]]),
          check(h + "showFooterDate", "Show the date the report was created", { wide: true }),
          area(h + "note", "Note below the table", { max: 600, placeholder: "Optional" }),
        )),
        card("Individual report titles", "The heading on each report's PDF.", grid(...Object.keys(draft.headings.reportTitles).map((key) => text(`${h}reportTitles.${key}`, typeNames[key], { max: 80 })))),
      ].join("");
    },

    senders() {
      const s = "senders.";
      const list = draft.senders.list;
      const mail = meta.mail.configured
        ? `<p class="muted">Your mail provider must allow any address you enter here. Leave the address empty to use ${e(meta.mail.address)}.</p>`
        : '<p class="rs-warn">Email is not set up on this server, so report emails and the Email button in the app stay off until SMTP is configured.</p>';
      return [
        card("Email senders", "The names and addresses report emails come from. The first sender is the default.", mail +
          list.map((item, index) => `<div class="rs-item">${grid(
            text(`${s}list.${index}.name`, "Sender name", { max: 80, redraw: true }),
            text(`${s}list.${index}.email`, "From address", { type: "email", max: 200, placeholder: meta.mail.address || "Server default" }),
            text(`${s}list.${index}.replyTo`, "Reply-to address", { type: "email", max: 200, placeholder: "Same as from address" }),
          )}<div class="actions">${index ? `<button type="button" class="ghost" data-first="${index}">Make default</button>` : '<span class="badge">Default</span>'}<button type="button" class="ghost" data-test="${e(item.id)}" ${meta.mail.configured ? "" : "disabled"}>Send me a test</button>${remove(s + "list", index)}</div></div>`).join("") +
          add("sender", "Add sender")),
        card("Report notifications", "Emails sent when a report is submitted or reviewed.", grid(
          select(s + "notificationSender", "Send from", [["", "Server default"], ...list.map((item) => [item.id, item.name || "Unnamed sender"])]),
          text(s + "subjectPrefix", "Subject prefix", { max: 30, hint: 'Appears before every report email subject, as in "GBTF: Report approved".' }),
        )),
        card("Emailing compiled reports", "Lets reviewers send a compiled report from the app, up to 5 recipients at a time and 20 an hour.", check(s + "allowEmail", "Allow reviewers to email compiled reports", { redraw: true }) +
          (draft.senders.allowEmail ? grid(
            select(s + "recipients", "Who can receive them", [["leaders", "GBTF leaders and administrators"], ["members", "Anyone with a GBTF account"], ["anyone", "Any email address"]]),
            text(s + "emailSubject", "Subject", { max: 150 }),
            area(s + "emailBody", "Message", { max: 1500, rows: 4 }),
          ) + tokens(s + "emailBody", meta.tokens.email) : "")),
        card("Sender line on compiled reports", "", grid(
          select(s + "preparedBy", "Show who prepared the report", [["none", "Do not show"], ["user", "The person compiling the report"], ["fixed", "Fixed text"]], { redraw: true }),
          draft.senders.preparedBy === "none" ? "" : text(s + "preparedByLabel", "Label", { max: 40 }),
          draft.senders.preparedBy === "fixed" ? text(s + "preparedByText", "Text", { max: 120, placeholder: "GBTF Africa Office" }) : "",
        )),
        card("Excluded report senders", "Reports from these people are left out of compiled totals, for example test submissions. The reports themselves are kept.",
          area(s + "excluded", "Email addresses or full names", { lines: true, rows: 4, placeholder: "One per line" })),
      ].join("");
    },

    periods() {
      const p = "periods.";
      return [
        card("Available periods", "Choose which periods reviewers can pick and what they are called.", `<div class="table-wrap compact"><table><thead><tr><th>Period</th><th>Button label</th><th>Report title</th></tr></thead><tbody>${Object.keys(periodNames)
          .map((key) => `<tr><td>${check(`${p}kinds.${key}.enabled`, periodNames[key], { redraw: true })}</td><td><input data-path="${p}kinds.${key}.label" maxlength="30" value="${e(draft.periods.kinds[key].label)}" aria-label="${periodNames[key]} label" /></td><td><input data-path="${p}kinds.${key}.title" maxlength="80" value="${e(draft.periods.kinds[key].title)}" aria-label="${periodNames[key]} title" /></td></tr>`)
          .join("")}</tbody></table></div>` + grid(
          select(p + "defaultKind", "Default period", Object.keys(periodNames).filter((key) => draft.periods.kinds[key].enabled || key === draft.periods.defaultKind).map((key) => [key, periodNames[key]])),
          select(p + "openOn", "Open on", [["current", "The current period"], ["previous", "The previous period"]]),
        )),
        card("Calendar and dates", "", grid(
          select(p + "yearStart", "Reporting year starts in", months.map((name, index) => [index + 1, name]), { number: true, hint: "Quarters, half-years, and years follow this. Trainers and leaders report by calendar quarter, so January, April, July, or October fits best." }),
          select(p + "dateBasis", "Count each report by", [["reported", "The date or quarter it covers"], ["submitted", "The date it was submitted"]]),
          select(p + "dateFormat", "Date format", [["medium", "Dec 30, 2026"], ["long", "December 30, 2026"], ["dmy", "30/12/2026"], ["mdy", "12/30/2026"], ["iso", "2026-12-30"]]),
          number(p + "maxCustomDays", "Longest custom range (days)", 0, 36500, { hint: "0 means no limit." }),
        )),
        card("Saved periods", "Fixed date ranges, such as a campaign or ministry season, that reviewers can pick by name.",
          draft.periods.named.map((_, index) => `<div class="rs-item"><div class="rs-row">${text(`${p}named.${index}.name`, "Name", { max: 60 })}${text(`${p}named.${index}.from`, "Start", { type: "date" })}${text(`${p}named.${index}.to`, "End", { type: "date" })}${remove(p + "named", index)}</div></div>`).join("") +
          add("period", "Add period")),
      ].join("");
    },

    areas() {
      const a = "areas.";
      const pick = (keys) => keys.map((key) => [key, key === "church" ? "Church (or person for trainers)" : key === "month" ? "Month or quarter" : groupNames[key]]);
      return [
        card("Area names", "", grid(
          text(a + "continentLabel", "Name for the continent director's area", { max: 60 }),
          text(a + "allLabel", "Name for administrators' area", { max: 60 }),
          check(a + "allowNarrowing", "Let reviewers narrow a report to one region, country, or group", { wide: true }),
        )),
        card("Default grouping", "How the table is grouped when a report opens.", grid(
          select(a + "defaultGroup.all", "All countries", pick(["country", "region", "church", "month"])),
          select(a + "defaultGroup.region", "One region or group", pick(["country", "church", "month"])),
          select(a + "defaultGroup.country", "One country", pick(["church", "location", "month"])),
        )),
        card("Area groups", "Named sets of countries that appear in the Area filter. Reviewers only see the countries in a group that they already have access to.",
          draft.areas.groups.map((_, index) => `<div class="rs-item"><div class="rs-row">${text(`${a}groups.${index}.name`, "Group name", { max: 60 })}${remove(a + "groups", index)}</div>${countries(`${a}groups.${index}.countries`, "Countries")}</div>`).join("") +
          add("group", "Add group")),
        card("Countries in compiled totals", "These rules affect compiled reports only. Individual reports stay available.",
          check(a + "africaOnly", "Only count African countries") + check(a + "includeUnknown", "Count reports with no country") + countries(a + "excluded", "Excluded countries")),
        card("Move a country to another region", "Changes where a country is counted in continent-wide compiled reports. It does not change who can see or approve its reports.",
          draft.areas.regionOverrides.map((_, index) => `<div class="rs-item"><div class="rs-row">${text(`${a}regionOverrides.${index}.country`, "Country", { max: 80, list: "rsCountries" })}${text(`${a}regionOverrides.${index}.region`, "Region", { max: 60, list: "rsRegions", placeholder: "Pick or type a region" })}${remove(a + "regionOverrides", index)}</div></div>`).join("") +
          add("move", "Move a country")),
      ].join("");
    },

    sources() {
      const s = "sources.";
      const kinds = Object.keys(draft.sources.kinds);
      return [
        card("Report sources", "Each compiled report adds up one source. Reviewers only see the sources their role allows.",
          grid(select(s + "defaultKind", "Default source", kinds.filter((key) => draft.sources.kinds[key].enabled || key === draft.sources.defaultKind).map((key) => [key, typeNames[key]]))) +
          kinds.map((key) => {
            const path = `${s}kinds.${key}`;
            const item = draft.sources.kinds[key];
            const on = item.columns.filter((column) => column.enabled).map((column) => column.label).join(", ");
            return `<details class="rs-item" data-source="${key}" ${openSource === key ? "open" : ""}><summary><strong>${e(item.label)}</strong> <span class="badge ${item.enabled ? "ok" : ""}">${item.enabled ? "On" : "Off"}</span> <span class="muted">${e(on)}</span></summary>
              ${check(`${path}.enabled`, "Available for compiling", { redraw: true })}
              ${grid(text(`${path}.label`, "Source name", { max: 50 }), text(`${path}.counted`, "Label for how many reported", { max: 60 }))}
              <span class="rs-label">Columns</span><small class="rs-hint">The first column decides the top result.</small>
              ${item.columns.map((column, index) => {
                const info = meta.metrics[key].find((m) => m.key === column.key);
                return `<div class="rs-col"><label class="check"><input type="checkbox" data-path="${path}.columns.${index}.enabled" ${column.enabled ? "checked" : ""} /><span>${e(info.label)}${info.latest ? hint("Uses each person's latest figure") : ""}</span></label>
                  <input data-path="${path}.columns.${index}.label" maxlength="40" value="${e(column.label)}" aria-label="Heading for ${e(info.label)}" />
                  <div class="actions"><button type="button" class="ghost" data-shift="${path}.columns" data-index="${index}" data-by="-1" aria-label="Move up" ${index ? "" : "disabled"}>↑</button><button type="button" class="ghost" data-shift="${path}.columns" data-index="${index}" data-by="1" aria-label="Move down" ${index < item.columns.length - 1 ? "" : "disabled"}>↓</button></div></div>`;
              }).join("")}</details>`;
          }).join("")),
        card("Which reports count", "", grid(
          select(s + "channel", "Submitted through", [["both", "The app and Jotform"], ["app", "The app only"], ["jotform", "Jotform only"]]),
          select(s + "status", "Default status", [["all", "All submitted"], ["approved", "Approved only"]]),
          check(s + "lockStatus", "Lock this status so reviewers cannot change it", { wide: true }),
        )),
        card("Downloads", "", check(s + "allowPdf", "Allow PDF") + check(s + "allowCsv", "Allow CSV") + check(s + "translateExports", "Translate downloads into the reviewer's language")),
      ].join("");
    },

    totals() {
      const parts = [["look", "Title and colors"], ["figures", "Totals and labels"], ["chart", "Chart and map"], ["screen", "On screen"], ["pdf", "PDF download"], ["csv", "CSV and file names"], ["try", "Preview"]];
      return `<div class="rs-parts" role="group" aria-label="Totals Report settings">${parts.map(([id, label]) => `<button type="button" class="${part === id ? "on" : ""}" aria-pressed="${part === id}" data-part="${id}">${label}</button>`).join("")}</div>` + totalParts[part]();
    },

    preview() {
      const controls = preview
        ? `<div class="rs-grid">
          <label>Period<select data-q="period">${preview.options.periods.map((o) => `<option value="${o.value}" ${preview.period === o.value ? "selected" : ""}>${e(o.label)}</option>`).join("")}${preview.options.namedPeriods.map((o) => `<option value="named:${e(o.name)}" ${preview.named === o.name ? "selected" : ""}>${e(o.name)}</option>`).join("")}</select></label>
          ${preview.period === "named" ? "" : `<label>${preview.period === "custom" ? "Start" : "Any date in the period"}<input type="date" data-q="from" value="${e(preview.from)}" /></label>`}
          ${preview.period === "custom" ? `<label>End<input type="date" data-q="to" value="${e(preview.to)}" /></label>` : ""}
          <label>Source<select data-q="source">${preview.options.sources.map((o) => `<option value="${o.value}" ${preview.source === o.value ? "selected" : ""}>${e(o.label)}</option>`).join("")}</select></label>
          <label>Area<select data-q="area"><option value="">Whole area</option>${preview.options.areas.map((o) => `<option ${preview.options.area === o ? "selected" : ""}>${e(o)}</option>`).join("")}</select></label>
          <label>Group by<select data-q="group">${preview.options.groups.map((o) => `<option value="${o.value}" ${preview.group === o.value ? "selected" : ""}>${e(o.label)}</option>`).join("")}</select></label>
        </div>`
        : "";
      return card("Preview", "Shows a compiled report from live data using your current changes, before you save them.",
        `${controls}<p id="rsPreviewMessage" role="status">${preview ? "" : "Loading..."}</p>${preview ? sheet(preview) : ""}`);
    },
  };

  function fmt(value) {
    const [y, m, d] = value.split("-");
    const style = preview.layout.dateFormat;
    if (style === "iso") return value;
    if (style === "dmy") return `${d}/${m}/${y}`;
    if (style === "mdy") return `${m}/${d}/${y}`;
    return new Intl.DateTimeFormat("en", { year: "numeric", month: style === "long" ? "long" : "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
  }

  function sheet(data) {
    if (!data.rows.length) return `<p class="muted">No reports found from ${e(fmt(data.from))} to ${e(fmt(data.to))}. Try another period or source.</p>`;
    const l = data.layout;
    const name = (label) => !label ? l.unspecified : data.group !== "month" ? label : data.quarterly ? `Q${Math.floor((Number(label.slice(5, 7)) - 1) / 3) + 1} ${label.slice(0, 4)}` : `${months[Number(label.slice(5, 7)) - 1]} ${label.slice(0, 4)}`;
    const span = `${fmt(data.from)} - ${fmt(data.to)}`;
    const value = (fact) => (fact.kind === "period" ? (fact.value ? `${fact.value} (${span})` : span) : fact.kind === "top" ? `${name(data.top.label)} (${data.top.value})` : fact.value);
    const footer = [l.footer, l.showFooterDate ? fmt(data.generatedAt) : ""].filter(Boolean).join(" | ");
    const cells = (values) => values.map((v) => `<td class="rs-num">${v}</td>`).join("");
    return `<div class="rs-sheet"><div class="rs-brand">${l.showLogo ? '<img src="./logo.png" alt="" />' : ""}<strong>${e(l.organization)}</strong>${l.tagline ? `<span>${e(l.tagline)}</span>` : ""}</div>
      <h2>${e(data.title)}</h2>${data.facts.map((fact) => `<p><strong>${e(fact.label)}:</strong> ${e(value(fact))}</p>`).join("")}
      <div class="table-wrap compact"><table><thead><tr style="background:${e(l.tint || "#F4EEFC")}">${[data.groupLabel, ...data.columns.map((c) => c.label)].map((c, i) => `<th class="${i ? "rs-num" : ""}">${e(c)}</th>`).join("")}</tr></thead>
      <tbody>${data.rows.map((row) => `<tr><td>${e(name(row.label))}</td>${cells(row.values)}</tr>`).join("")}<tr class="rs-total"><td>${e(l.total.toUpperCase())}</td>${cells(data.total)}</tr></tbody></table></div>
      ${l.note ? `<p class="muted rs-note">${e(l.note)}</p>` : ""}${footer ? `<p class="rs-footer">${e(footer)}</p>` : ""}</div>
      <p class="rs-example"><span>File name</span><code>${e(data.filename)}</code></p>
      <div class="actions"><button type="button" class="ghost" data-file="pdf">Download PDF</button><button type="button" class="ghost" data-file="csv">Download CSV</button></div>`;
  }

  // ---------- behavior ----------
  function status(message, isError) {
    const target = $("rsMessage");
    if (!target) return;
    target.textContent = message;
    target.className = isError ? "error" : "rs-ok";
  }
  function sync() {
    const changed = dirty();
    $("rsSave").disabled = !changed;
    $("rsDiscard").disabled = !changed;
    if (changed) {
      $("rsMessage").textContent = "Unsaved changes";
      $("rsMessage").className = "muted";
    } else if ($("rsMessage").textContent === "Unsaved changes") status("");
  }

  function refreshExamples() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        examples = (await api("/admin/report-settings/examples", { method: "POST", body: JSON.stringify(draft) })).examples;
        root.querySelectorAll("[data-example]").forEach((node) => (node.textContent = examples[node.dataset.example]));
        if ($("rsMessage")?.className === "error") sync();
      } catch (error) {
        status(error.message, true);
      }
    }, 350);
  }

  const post = (format, raw) => api("/admin/report-settings/preview", { method: "POST", raw, body: JSON.stringify({ settings: draft, query: previewQuery, format }) });
  async function loadPreview() {
    const target = $("rsPreviewMessage");
    if (target) { target.className = ""; target.textContent = "Loading..."; }
    try {
      const data = await post("json");
      preview = data;
      previewQuery = { period: data.period, named: data.named, from: data.from, to: data.to, source: data.source, area: data.options.area, group: previewQuery.group || "" };
      if (tab === "preview") draw();
    } catch (error) {
      const now = $("rsPreviewMessage");
      if (now) { now.className = "error"; now.textContent = error.message; }
    }
  }

  function draw() {
    root.querySelectorAll("[data-tab]").forEach((node) => {
      node.classList.toggle("on", node.dataset.tab === tab);
      node.setAttribute("aria-selected", String(node.dataset.tab === tab));
    });
    $("rsBody").innerHTML = views[tab]();
    $("rsResetTab").classList.toggle("hidden", tab === "preview");
    if (tab === "totals" && part === "try") loadTry();
  }

  function changed(redraw) {
    if (redraw) draw();
    else if (tab === "totals") {
      const s = root.querySelector("[data-sample]"), w = root.querySelector("[data-swatches]");
      if (s) s.innerHTML = sample();
      if (w) w.innerHTML = swatches();
    }
    sync();
    refreshExamples();
  }

  function read(node) {
    if (node.type === "checkbox") return node.checked;
    if (node.dataset.kind === "number") return Number(node.value);
    if (node.dataset.kind === "lines") return node.value.split("\n").map((line) => line.trim()).filter(Boolean);
    return node.value;
  }

  function addCountry(path) {
    const input = root.querySelector(`[data-country="${path}"]`);
    const typed = input.value.trim();
    if (!typed) return;
    const name = meta.countries.find((item) => item.toLowerCase() === typed.toLowerCase()) || typed;
    const list = get(path);
    if (!list.some((item) => item.toLowerCase() === name.toLowerCase())) list.push(name);
    changed(true);
    root.querySelector(`[data-country="${path}"]`).focus();
  }

  const blanks = {
    sender: () => draft.senders.list.push({ id: `s${Date.now().toString(36)}`, name: "", email: "", replyTo: "" }),
    period: () => { const y = new Date().getFullYear(); draft.periods.named.push({ name: "", from: `${y}-01-01`, to: `${y}-12-31` }); },
    group: () => draft.areas.groups.push({ name: "", countries: [] }),
    move: () => draft.areas.regionOverrides.push({ country: "", region: "" }),
  };

  async function run(button, work) {
    button.disabled = true;
    try {
      await work();
    } catch (error) {
      status(error.message, true);
    } finally {
      button.disabled = false;
      if (button.id === "rsSave" || button.id === "rsDiscard") button.disabled = !dirty();
    }
  }

  function accept(result, message) {
    draft = result.settings;
    saved = JSON.stringify(draft);
    examples = result.examples;
    window.reportTotals?.settingsSaved?.();
    draw();
    sync();
    status(message);
    if (tab === "preview") { previewQuery = {}; loadPreview(); }
  }

  async function onClick(event) {
    const button = event.target.closest("button");
    if (!button) return;
    const d = button.dataset;
    if (d.tab) {
      tab = d.tab;
      if (tab === "preview") { preview = null; previewQuery = {}; draw(); loadPreview(); } else draw();
    } else if (d.part) {
      part = d.part;
      if (d.try) trying = d.try;
      draw();
      if (root.getBoundingClientRect().top < 0) root.scrollIntoView();
    } else if (d.token) {
      const input = root.querySelector(`[data-path="${d.for}"]`);
      const at = input.dataset.touched ? input.selectionStart : input.value.length;
      const before = input.value.slice(0, at);
      const insert = `${before && !/\s$/.test(before) ? " " : ""}{${d.token}}`;
      input.value = before + insert + input.value.slice(at);
      set(d.for, input.value);
      input.focus();
      input.setSelectionRange(at + insert.length, at + insert.length);
      changed();
    } else if (d.add) {
      const section = button.closest("section");
      const index = [...root.querySelectorAll("section")].indexOf(section);
      blanks[d.add]();
      changed(true);
      const items = root.querySelectorAll("section")[index].querySelectorAll(".rs-item");
      items[items.length - 1].querySelector("input").focus();
    } else if (d.remove) {
      get(d.remove).splice(Number(d.index), 1);
      if (!draft.senders.list.some((item) => item.id === draft.senders.notificationSender)) draft.senders.notificationSender = "";
      changed(true);
    } else if (d.addCountry) addCountry(d.addCountry);
    else if (d.shift) {
      const list = get(d.shift);
      const [item] = list.splice(Number(d.index), 1);
      list.splice(Number(d.index) + Number(d.by), 0, item);
      changed(true);
    } else if (d.first) {
      draft.senders.list.unshift(...draft.senders.list.splice(Number(d.first), 1));
      changed(true);
    } else if (d.test) {
      if (dirty()) return status("Save your changes before sending a test email.", true);
      run(button, async () => {
        const result = await api("/admin/report-settings/test-email", { method: "POST", body: JSON.stringify({ sender: d.test }) });
        status(`Test email sent to ${result.to}.`);
      });
    } else if (d.file) {
      run(button, async () => {
        const response = await post(d.file, true);
        if (!response.ok) throw new Error((await response.json().catch(() => ({})))?.error?.message || "The file could not be created.");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(await response.blob());
        link.download = serverFilename(response, `report.${d.file}`);
        link.click();
      });
    } else if (button.id === "rsSave") {
      run(button, async () => accept(await api("/admin/report-settings", { method: "PUT", body: JSON.stringify(draft) }), "Saved. The new settings apply now."));
    } else if (button.id === "rsDiscard") {
      draft = JSON.parse(saved);
      draw(); sync(); status(""); refreshExamples();
      if (tab === "preview") { previewQuery = {}; loadPreview(); }
    } else if (button.id === "rsResetTab") {
      draft[tab] = clone(meta.defaults[tab]);
      if (tab === "headings") for (const key of Object.keys(periodNames)) draft.periods.kinds[key].title = meta.defaults.periods.kinds[key].title;
      changed(true);
    } else if (button.id === "rsResetAll") {
      if (!confirm("Restore every report setting to its default? This applies immediately.")) return;
      run(button, async () => accept(await api("/admin/report-settings", { method: "DELETE" }), "Default settings restored."));
    }
  }

  function onInput(event) {
    const node = event.target;
    if (!node.dataset.path) return;
    set(node.dataset.path, read(node));
    if (node.dataset.path.startsWith("totals.metrics.") && node.type === "checkbox" && !node.checked) {
      // Keep the opening choices on a total that is still shown.
      const t = draft.totals, left = t.metrics.filter((m) => m.enabled).map((m) => m.key);
      if (left.length && !left.includes(t.screen.metric)) t.screen.metric = left[0];
      if (left.length && t.pdf.metric !== "follow" && !left.includes(t.pdf.metric)) t.pdf.metric = left[0];
    }
    changed(node.hasAttribute("data-redraw") && (node.type === "checkbox" || node.tagName === "SELECT"));
  }

  function onChange(event) {
    const node = event.target;
    const key = node.dataset.q;
    if (key) {
      if (key === "period") {
        const [period, ...rest] = node.value.split(":");
        previewQuery = { ...previewQuery, period, named: rest.join(":") };
      } else if (key === "source") previewQuery = { ...previewQuery, source: node.value, area: "", group: "" };
      else if (key === "area") previewQuery = { ...previewQuery, area: node.value, group: "" };
      else previewQuery = { ...previewQuery, [key]: node.value };
      loadPreview();
    } else if (node.dataset.country && meta.countries.includes(node.value)) addCountry(node.dataset.country);
    else if (node.dataset.path && node.hasAttribute("data-redraw") && node.type === "text") {
      // Update dependent labels in place so focus is not lost.
      const option = root.querySelector(`select[data-path="senders.notificationSender"] option[value="${CSS.escape(get(node.dataset.path.replace(/name$/, "id")))}"]`);
      if (option) option.textContent = node.value || "Unnamed sender";
    }
  }

  window.addEventListener("beforeunload", (event) => {
    if (window.reportSettingsDirty()) event.preventDefault();
  });
  window.reportSettingsDirty = () => Boolean(root?.isConnected && dirty());

  window.loadReportSettings = async (panel) => {
    meta = await api("/admin/report-settings");
    draft = meta.settings;
    saved = JSON.stringify(draft);
    examples = meta.examples;
    tab = window.reportSettingsTab || "naming";
    window.reportSettingsTab = "";
    part = "look";
    trying = "summary";
    preview = null;
    openSource = "";
    const last = meta.lastChange ? ` Last changed ${meta.lastChange.at.slice(0, 10)}${meta.lastChange.by ? ` by ${meta.lastChange.by}` : ""}.` : "";
    panel.innerHTML = `${pageHead("Report Settings", `Control how reports are named, headed, sent, and compiled.${last}`)}
      <div class="rs" id="rs">
        <div class="rs-tabs" role="tablist">${tabs.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}">${label}</button>`).join("")}</div>
        <div id="rsBody"></div>
        <div class="rs-bar"><button type="button" id="rsSave" disabled>Save changes</button><button type="button" id="rsDiscard" class="ghost" disabled>Discard</button><span id="rsMessage" role="status"></span>
          <span class="rs-gap"></span><button type="button" id="rsResetTab" class="ghost">Reset this tab</button><button type="button" id="rsResetAll" class="danger">Reset all</button></div>
        <datalist id="rsCountries">${meta.countries.map((c) => `<option value="${e(c)}"></option>`).join("")}</datalist>
        <datalist id="rsRegions">${meta.regions.map((c) => `<option value="${e(c)}"></option>`).join("")}</datalist>
      </div>`;
    root = $("rs");
    root.addEventListener("click", onClick);
    root.addEventListener("input", onInput);
    root.addEventListener("change", onChange);
    root.addEventListener("focusin", (event) => { if (event.target.dataset?.path) event.target.dataset.touched = "1"; });
    root.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.dataset.country) { event.preventDefault(); addCountry(event.target.dataset.country); }
    });
    root.addEventListener("toggle", (event) => {
      const key = event.target.dataset?.source;
      if (!key) return;
      if (event.target.open) openSource = key;
      else if (openSource === key) openSource = "";
    }, true);
    draw();
  };
})();
