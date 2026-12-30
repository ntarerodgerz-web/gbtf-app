const state = {
  token: localStorage.getItem("gbtf.admin.token") || "",
  user: null,
  workspace: "",
  page: "overview",
  query: { search: "", status: "", country: "", from: "", to: "", page: 1, language: "" },
};

const modifyNav = [
  ["overview", "App Dashboard and Overview"],
  ["pages", "Page and Screen Builder"],
  ["forms", "Forms and Documents"],
  ["posts", "Announcements and Posts"],
  ["publicHome", "Public Home Page Manager"],
  ["slideshow", "Image Slideshow Effect"],
  ["publicContent", "Public Content Manager"],
  ["languages", "Language Management Centre"],
  ["translationSettings", "Translation Settings"],
  ["translationReview", "Translation Review Centre"],
  ["visibility", "Public Visibility Settings"],
  ["integrations", "Website and Social Media Integrations"],
  ["designer", "Visual Interface Designer"],
  ["navigation", "Navigation Manager"],
  ["media", "Media and External Integrations"],
  ["publishing", "Publishing Centre"],
];

const dataNav = [
  ["overview", "Data Overview"],
  ["users", "User Management"],
  ["demo", "Demo Accounts"],
  ["submissions", "Forms and Submissions"],
  ["jotform", "Jotform Tables"],
  ["reports", "Reports Management"],
  ["reportSettings", "Report Settings"],
  ["originalReports", "Original-language submissions"],
  ["translatedReports", "Translated reports"],
  ["messages", "Original and translated messages"],
  ["documents", "Documents and Files"],
  ["posts", "Announcements and Posts Records"],
  ["audit", "Activity and Audit Records"],
];

function can(code) {
  const user = state.user || {};
  return Boolean(user.adminAccess?.manage || (user.roles || []).includes("super_administrator") || (code && (user.permissions || []).includes(code)));
}

function navItems(workspace) {
  if (workspace === "modify") return modifyNav;
  return dataNav.filter(([id]) => {
    if (id === "demo" || id === "reportSettings") return can();
    if (id === "users") return can("users.manage") || can("admin.data");
    if (id === "audit") return can("audit.view");
    if (["overview", "reports", "originalReports", "translatedReports"].includes(id)) return true;
    return can("admin.data");
  });
}

function openDialog(html, onClose) {
  $("recordDetail")?.remove();
  const dialog = document.createElement("dialog");
  dialog.id = "recordDetail";
  dialog.className = "record-detail";
  dialog.innerHTML = html;
  dialog.querySelectorAll("[data-close]").forEach((button) => (button.onclick = () => dialog.close()));
  dialog.onclose = () => {
    dialog.remove();
    onClose?.();
  };
  document.body.appendChild(dialog);
  dialog.showModal();
  return dialog;
}

// Runs an action from a button and shows any failure beside it.
async function attempt(button, target, work) {
  button.disabled = true;
  target.textContent = "";
  target.className = "";
  try {
    await work();
  } catch (error) {
    target.className = "error";
    target.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

const syncLabels = { LOCAL_ONLY: "App only", PENDING: "Sending", SYNCED_WITH_JOTFORM: "In Jotform", SYNC_FAILED: "Failed", RECEIVED: "Received", NOT_APPLICABLE: "" };

// Confirms, then approves every waiting report that matches the current filters.
function approveAllReports(path, count, scope, extra = {}, done = loadPage) {
  const amount = `${count.toLocaleString("en-US")} report${count === 1 ? "" : "s"}`;
  const dialog = openDialog(`<div class="detail-head"><div><h2>Approve ${count === 1 ? "" : "all "}${amount}?</h2><p>${escapeHtml(scope)}</p></div></div>
    <p>Every report waiting for review in this selection will be approved. Returned and rejected reports stay as they are. Authors with an app account are notified.</p>
    <label>Note (optional)<textarea data-notes rows="2" maxlength="2000"></textarea></label>
    <div class="actions"><button data-confirm>Approve ${amount}</button><button class="ghost" data-close>Cancel</button></div><p data-message></p>`);
  const button = dialog.querySelector("[data-confirm]");
  button.onclick = () =>
    attempt(button, dialog.querySelector("[data-message]"), async () => {
      button.textContent = "Approving...";
      try {
        const result = await api(path, { method: "POST", body: JSON.stringify({ ...extra, expected: count, notes: dialog.querySelector("[data-notes]").value.trim() }) });
        dialog.close();
        await done();
        document.querySelector("[data-approved-all]")?.remove();
        const head = document.querySelector(".page-head");
        head?.insertAdjacentHTML("afterend", `<p class="badge ok" role="status" data-approved-all>${result.approved.toLocaleString("en-US")} report${result.approved === 1 ? "" : "s"} approved.</p>`);
      } finally {
        button.textContent = `Approve ${amount}`;
      }
    });
}

async function showReport(id, row, startOriginal) {
  const result = await api(`/admin/data/reports/${id}`);
  const translated = result.fields.some((field) => field.english !== field.value);
  let original = startOriginal || !translated;
  let changed = false;
  const title = [row?.title, row?.submittedBy || result.submittedBy].filter(Boolean).join(" · ");
  const decisions = [["APPROVED", "Approve", ""], ["RETURNED", "Return for changes", "ghost"], ["REJECTED", "Reject", "danger"], ["UNDER_REVIEW", "Mark under review", "ghost"]];
  const dialog = openDialog(
    `<div class="detail-head"><div><h2>${escapeHtml(title)}</h2><p>${badge(result.report.status)} ${escapeHtml(String(result.submittedAt).slice(0, 10))} · Original language: ${escapeHtml(result.originalLanguage)} · ${escapeHtml(syncLabels[result.report.syncStatus] || "")}${result.imported ? ` · Jotform submission ${escapeHtml(result.imported.id)}` : ""}</p></div><div class="actions"><button class="ghost" data-print>Print</button><button data-close>Close</button></div></div>
    ${translated ? '<div class="actions sync-bar"><button data-lang="en">English translation</button><button data-lang="original">Original language</button></div>' : result.originalLanguage !== "en" ? '<p class="error">The English translation is not ready yet. The original text is shown.</p>' : ""}
    <dl data-fields></dl>
    ${result.photos.length && !result.imported ? `<div class="report-photos">${result.photos.map((photo) => `<a href="${escapeHtml(photo.path)}" title="${escapeHtml(photo.name)}" target="_blank" rel="noopener"><img src="${escapeHtml(photo.path)}" alt="${escapeHtml(photo.name)}" /></a>`).join("")}</div>` : ""}
    ${result.history.length ? `<h3>Review history</h3>${result.history.map((item) => `<p>${badge(item.decision)} ${escapeHtml(item.reviewer)} · ${escapeHtml(String(item.createdAt).slice(0, 10))}${item.notes ? `<br>${escapeHtml(item.notes)}` : ""}</p>`).join("")}` : ""}
    ${result.canReview ? `<section class="card-block no-print"><h3>Review</h3><label>Notes for the author (required to return or reject)<textarea data-notes rows="3" maxlength="2000"></textarea></label><div class="actions">${decisions.filter(([value]) => value !== result.report.status).map(([value, label, kind]) => `<button class="${kind}" data-decide="${value}">${label}</button>`).join("")}</div><p data-message></p></section>` : ""}`,
    () => changed && loadPage(),
  );
  const files = new Map((result.imported?.answers || []).filter((answer) => answer.files.length).map((answer) => [`q${answer.key}`, answer.files]));
  const draw = () => {
    const rows = result.fields.filter((field) => !files.has(field.key)).map((field) => `<dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(original ? field.value : field.english)}</dd>`);
    for (const answer of result.imported?.answers || []) if (answer.files.length) rows.push(`<dt>${escapeHtml(answer.label)}</dt><dd>${fileLinks(answer.files)}</dd>`);
    const list = dialog.querySelector("[data-fields]");
    list.innerHTML = rows.join("") || "<dd>This report has no answered fields.</dd>";
    bindFiles(list);
    dialog.querySelectorAll("[data-lang]").forEach((button) => (button.className = (button.dataset.lang === "original") === original ? "" : "ghost"));
  };
  draw();
  dialog.querySelectorAll("[data-lang]").forEach((button) => (button.onclick = () => { original = button.dataset.lang === "original"; draw(); }));
  dialog.querySelector("[data-print]").onclick = () => window.print();
  dialog.querySelectorAll("[data-decide]").forEach((button) => {
    button.onclick = () =>
      attempt(button, dialog.querySelector("[data-message]"), async () => {
        await api(`/reports/${id}/review`, { method: "POST", body: JSON.stringify({ status: button.dataset.decide, notes: dialog.querySelector("[data-notes]").value.trim() }) });
        changed = true;
        dialog.close();
      });
  });
}

async function editUser(user) {
  const [{ roles }, places] = await Promise.all([api("/admin/roles"), api("/admin/countries")]);
  const options = (list, value, empty) => `<option value="">${empty}</option>${list.map((name) => `<option ${name === value ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}`;
  const dialog = openDialog(`<div class="detail-head"><div><h2>${escapeHtml(user.name || user.email)}</h2><p>${escapeHtml(user.email)}</p></div><button class="ghost" data-close>Close</button></div>
    <h3>Roles</h3>
    <div class="checks">${roles.map((role) => `<label class="check"><input type="checkbox" value="${escapeHtml(role.code)}" ${user.roles.includes(role.code) ? "checked" : ""} /> ${escapeHtml(role.name)}</label>`).join("")}</div>
    <div class="row">
      <label>Country <select data-country>${options(places.countryNames, user.country, "Not assigned")}</select></label>
      <label>Region <select data-region>${options(places.regions.map((item) => item.name), user.region, "Same as the country")}</select></label>
    </div>
    <p class="muted">National coordinators review reports from their country. Regional directors review reports from their region. The change applies the next time the user signs in.</p>
    <button data-save>Save role and area</button><p data-message></p>`);
  const country = dialog.querySelector("[data-country]");
  const region = dialog.querySelector("[data-region]");
  country.onchange = () => (region.value = "");
  const save = dialog.querySelector("[data-save]");
  save.onclick = () =>
    attempt(save, dialog.querySelector("[data-message]"), async () => {
      const chosen = [...dialog.querySelectorAll("input:checked")].map((input) => input.value);
      if (!chosen.length) throw new Error("Choose at least one role.");
      await api(`/admin/users/${user.id}`, { method: "PUT", body: JSON.stringify({ roles: chosen, countryName: country.value, regionName: region.value }) });
      dialog.close();
      loadPage();
    });
}

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function api(path, options = {}) {
  const headers = { ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}), ...(options.headers || {}) };
  if (!(options.body instanceof FormData) && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const response = await fetch(path, { ...options, headers });
  if (options.raw) return response;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || "Request failed");
  return data;
}

function badge(status) {
  const value = String(status || "");
  const kind = /APPROVED|COMPLETE|PUBLISHED|ACTIVE|SYNCED/.test(value) ? "ok" : /PENDING|DRAFT|SUBMITTED|UNDER_REVIEW|SCHEDULED/.test(value) ? "warn" : "";
  return `<span class="badge ${kind}">${escapeHtml(value)}</span>`;
}

function pageHead(title, subtitle) {
  return `<div class="page-head"><img class="page-logo" src="./logo.png" alt="GBTF" /><div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div></div>`;
}

function leavePage() {
  if (!window.reportSettingsDirty?.()) return true;
  if (!confirm("Leave without saving your report settings?")) return false;
  $("panel").innerHTML = "";
  return true;
}

function showHome() {
  if (!leavePage()) return;
  state.workspace = "";
  $("home").classList.remove("hidden");
  $("workspace").classList.add("hidden");
}

function showWorkspace(workspace) {
  state.workspace = workspace;
  state.page = "overview";
  $("home").classList.add("hidden");
  $("workspace").classList.remove("hidden");
  const items = navItems(workspace);
  $("side").innerHTML = `<h2>${workspace === "modify" ? "Modify the App" : "Manage User Data"}</h2>${items
    .map(([id, label]) => `<button data-page="${id}">${label}</button>`)
    .join("")}`;
  $("side").querySelectorAll("button").forEach((button) => {
    button.onclick = () => {
      if (!leavePage()) return;
      state.page = button.dataset.page;
      state.jotformId = "";
      state.query = { search: "", status: "", country: "", from: "", to: "", page: 1, language: "" };
      loadPage();
    };
  });
  loadPage();
}

function setCrumbs() {
  const section = state.workspace === "modify" ? "Modify the App" : "Manage User Data";
  const items = state.workspace === "modify" ? modifyNav : dataNav;
  const current = items.find(([id]) => id === state.page)?.[1] || "Overview";
  $("crumbs").textContent = `Dashboard / ${section} / ${current}`;
  $("side").querySelectorAll("button").forEach((button) => button.classList.toggle("active", button.dataset.page === state.page));
}

function tableShell(title, subtitle, total, headers, rows, extras = "") {
  const pageSize = 100;
  const pages = Math.max(1, Math.ceil(Number(total || 0) / pageSize));
  return `${pageHead(title, subtitle)}
    <div class="toolbar">
      <input id="search" placeholder="Search" value="${escapeHtml(state.query.search)}" />
      <input id="status" placeholder="Status or category" value="${escapeHtml(state.query.status)}" />
      <input id="country" placeholder="Country" value="${escapeHtml(state.query.country)}" />
      <input id="from" type="date" value="${escapeHtml(state.query.from)}" />
      <button id="applyFilters" class="ghost">Filter</button>
      ${extras}
    </div>
    <p><strong>${total}</strong> records</p>
    <div class="table-wrap"><table><thead><tr>${headers.map((item) => `<th>${item}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>
    <div class="pager"><button id="prevPage" class="ghost" ${state.query.page <= 1 ? "disabled" : ""}>Previous</button><span>Page ${state.query.page} of ${pages}</span><button id="nextPage" class="ghost" ${state.query.page >= pages ? "disabled" : ""}>Next</button></div>`;
}

function bindTable(reload, exportPath) {
  $("applyFilters").onclick = () => {
    state.query.search = $("search").value.trim();
    state.query.status = $("status").value.trim();
    state.query.country = $("country").value.trim();
    state.query.from = $("from").value;
    state.query.page = 1;
    reload();
  };
  $("prevPage").onclick = () => {
    state.query.page = Math.max(1, state.query.page - 1);
    reload();
  };
  $("nextPage").onclick = () => {
    state.query.page += 1;
    reload();
  };
  if (exportPath && $("exportBtn")) {
    $("exportBtn").onclick = async () => {
      const response = await api(exportPath, { raw: true });
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = serverFilename(response, exportPath.split("/").pop() + ".csv");
      link.click();
    };
  }
}

function queryString() {
  const params = new URLSearchParams({
    search: state.query.search,
    status: state.query.status,
    country: state.query.country,
    from: state.query.from,
    page: String(state.query.page),
    pageSize: "100",
    language: state.query.language || "",
  });
  return params.toString();
}

async function shareRecord(module, id, summary) {
  const { summary: text } = await api("/admin/data/share", { method: "POST", body: JSON.stringify({ module, id, summary }) });
  if (navigator.share) await navigator.share({ title: "GBTF App", text }).catch(() => undefined);
  else {
    await navigator.clipboard.writeText(text);
    alert("Copied. Paste it where you want to share.");
  }
}

function serverFilename(response, fallback) {
  const header = response.headers.get("Content-Disposition") || "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      return fallback;
    }
  }
  return /filename="([^"]+)"/i.exec(header)?.[1] || fallback;
}

async function downloadPdf(path, filename) {
  const response = await fetch(path, { headers: { Authorization: `Bearer ${state.token}` } });
  if (!response.ok) throw new Error("The file could not be downloaded");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = serverFilename(response, filename);
  link.click();
}

function fileLinks(files) {
  return files.map((file) => `<button class="link" data-file="${escapeHtml(file.path)}" data-name="${escapeHtml(file.name)}">${escapeHtml(file.name)}</button>`).join("");
}

function bindFiles(root) {
  root.querySelectorAll("[data-file]").forEach((button) => {
    button.onclick = async () => {
      const label = button.textContent;
      button.disabled = true;
      button.textContent = "Opening...";
      try {
        const response = await fetch(button.dataset.file, { headers: { Authorization: `Bearer ${state.token}` } });
        if (!response.ok) throw new Error("unavailable");
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        if (/^(image\/|application\/pdf)/.test(blob.type)) {
          const viewer = document.createElement("dialog");
          viewer.className = "file-viewer";
          viewer.innerHTML = `<div class="detail-head"><strong>${escapeHtml(button.dataset.name)}</strong><div class="actions"><a href="${url}" download="${escapeHtml(button.dataset.name)}">Download</a><button class="ghost">Close</button></div></div>${blob.type === "application/pdf" ? `<iframe src="${url}" title="File preview"></iframe>` : `<img src="${url}" alt="${escapeHtml(button.dataset.name)}" />`}`;
          viewer.querySelector("button").onclick = () => viewer.close();
          viewer.onclose = () => {
            viewer.remove();
            URL.revokeObjectURL(url);
          };
          document.body.appendChild(viewer);
          viewer.showModal();
        } else {
          const link = document.createElement("a");
          link.href = url;
          link.download = serverFilename(response, button.dataset.name);
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
        }
        button.textContent = label;
      } catch {
        button.textContent = `${label} (could not open, try again)`;
      } finally {
        button.disabled = false;
      }
    };
  });
}

function showImported(title, imported, submittedAt) {
  $("recordDetail")?.remove();
  const dialog = document.createElement("dialog");
  dialog.id = "recordDetail";
  dialog.className = "record-detail";
  const meta = [`Submission ${imported.id}`, submittedAt ? String(submittedAt).slice(0, 10) : "", imported.jotformStatus !== "ACTIVE" ? `Jotform status: ${imported.jotformStatus}` : ""].filter(Boolean).join(" · ");
  dialog.innerHTML = `<div class="detail-head"><div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(meta)}</p></div><div class="actions"><button class="ghost" data-print>Print</button><button data-close>Close</button></div></div>
    ${imported.answers.length ? `<dl>${imported.answers.map((answer) => `<dt>${escapeHtml(answer.label)}</dt><dd>${answer.files.length ? fileLinks(answer.files) : escapeHtml(answer.value)}</dd>`).join("")}</dl>` : "<p>This submission has no answered fields in Jotform.</p>"}`;
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.querySelector("[data-print]").onclick = () => window.print();
  dialog.onclose = () => dialog.remove();
  document.body.appendChild(dialog);
  bindFiles(dialog);
  dialog.showModal();
}

async function loadJotform(panel) {
  if (state.jotformId) {
    const data = await api(`/admin/data/jotform/forms/${state.jotformId}?${queryString()}`);
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
    const rows = data.records.map((row) => {
      const byKey = new Map(row.answers.map((answer) => [answer.key, answer]));
      return `<tr><td><button data-open="${escapeHtml(row.id)}">View</button></td><td class="nowrap">${escapeHtml(String(row.submittedAt || "").slice(0, 10))}${row.jotformStatus !== "ACTIVE" ? `<br>${badge(row.jotformStatus)}` : ""}</td>${data.columns
        .map((column) => {
          const answer = byKey.get(column.key);
          if (!answer) return "<td></td>";
          return answer.files.length ? `<td><div class="cell files">${fileLinks(answer.files)}</div></td>` : `<td><div class="cell">${escapeHtml(answer.value)}</div></td>`;
        })
        .join("")}</tr>`;
    });
    panel.innerHTML = `${pageHead(data.form.title, "Every answered field from this Jotform form.")}
      <div class="toolbar jotform-bar"><button id="jotformBack" class="ghost">All forms</button><input id="search" placeholder="Search all fields" value="${escapeHtml(state.query.search)}" /><button id="applyFilters">Search</button><button id="exportJotform" class="ghost">Export CSV</button></div>
      <p><strong>${data.total}</strong> records</p>
      ${rows.length ? `<div class="table-wrap wide"><table><thead><tr><th></th><th>Submitted</th>${data.columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>` : "<p>No submissions found.</p>"}
      <div class="pager"><button id="prevPage" class="ghost" ${state.query.page <= 1 ? "disabled" : ""}>Previous</button><span>Page ${state.query.page} of ${pages}</span><button id="nextPage" class="ghost" ${state.query.page >= pages ? "disabled" : ""}>Next</button></div>`;
    const search = () => {
      state.query.search = $("search").value.trim();
      state.query.page = 1;
      loadPage();
    };
    $("applyFilters").onclick = search;
    $("search").onkeydown = (event) => {
      if (event.key === "Enter") search();
    };
    $("jotformBack").onclick = () => {
      state.jotformId = "";
      state.query.search = "";
      state.query.page = 1;
      loadPage();
    };
    $("prevPage").onclick = () => {
      state.query.page -= 1;
      loadPage();
    };
    $("nextPage").onclick = () => {
      state.query.page += 1;
      loadPage();
    };
    $("exportJotform").onclick = () => downloadPdf(`/admin/data/jotform/forms/${state.jotformId}/export?${queryString()}`, `${data.form.title}.csv`);
    panel.querySelectorAll("[data-open]").forEach((button) => {
      button.onclick = () => {
        const row = data.records.find((item) => item.id === button.dataset.open);
        showImported(data.form.title, row, row.submittedAt);
      };
    });
    bindFiles(panel);
    return;
  }

  const data = await api("/admin/data/jotform/forms");
  const synced = data.lastSyncAt ? `Last synced ${String(data.lastSyncAt).slice(0, 16).replace("T", " ")} UTC.` : "Not synced yet.";
  panel.innerHTML = `${pageHead("Jotform Tables", "All forms and submissions imported from Jotform.")}
    <div class="actions sync-bar">${data.configured ? `<button id="syncJotform" ${data.sync.running ? "disabled" : ""}>${data.sync.running ? "Syncing..." : "Sync from Jotform"}</button>` : ""}<span><strong>${data.forms.length}</strong> forms · <strong>${data.total}</strong> submissions · ${escapeHtml(synced)}</span></div>
    ${data.sync.error ? `<p class="error">${escapeHtml(data.sync.error)}</p>` : ""}
    ${autoSyncCard(data.autoSync)}
    <div class="table-wrap compact"><table><thead><tr><th>Form</th><th>Submissions</th><th>Latest submission</th></tr></thead><tbody>${data.forms
      .map((form) => `<tr><td title="Form ID ${escapeHtml(form.id)}">${form.count ? `<button class="link" data-form="${escapeHtml(form.id)}">${escapeHtml(form.title)}</button>` : escapeHtml(form.title)}</td><td>${form.count}</td><td>${escapeHtml(String(form.latestAt || "").slice(0, 10))}</td></tr>`)
      .join("")}</tbody></table></div>`;
  panel.querySelectorAll("[data-form]").forEach((button) => {
    button.onclick = () => {
      state.jotformId = button.dataset.form;
      state.query.search = "";
      state.query.page = 1;
      loadPage();
    };
  });
  bindAutoSync();
  if ($("syncJotform")) {
    $("syncJotform").onclick = async () => {
      $("syncJotform").disabled = true;
      await api("/admin/data/jotform/sync", { method: "POST", body: "{}" });
      loadPage();
    };
  }
  if (data.sync.running) {
    const poll = async () => {
      if (state.page !== "jotform" || state.jotformId) return;
      const next = await api("/admin/data/jotform/forms").catch(() => null);
      if (next && !next.sync.running) loadPage();
      else setTimeout(poll, 5000);
    };
    setTimeout(poll, 5000);
  }
}

function autoSyncCard(sync) {
  if (!sync) return "";
  const locked = can() ? "" : "disabled";
  const last = sync.lastPullAt ? `Last checked ${String(sync.lastPullAt).slice(0, 16).replace("T", " ")} UTC.` : "Not checked since the server started.";
  return `<section class="card-block"><h3>Automatic report sync</h3>
    ${sync.available ? "" : '<p class="error">Automatic sync is off on this server. It needs the live server, a Jotform API key, and JOTFORM_SYNC_ENABLED=true.</p>'}
    <label class="check"><input id="autoPush" type="checkbox" ${sync.push ? "checked" : ""} ${locked} /> Send new app reports to the GBTF Reports table in Jotform</label>
    <p class="muted">Answers are sent through the Jotform API. Photos stay in the app, and Jotform does not run its own email notifications or integrations for these reports.</p>
    <label class="check"><input id="autoPull" type="checkbox" ${sync.pull ? "checked" : ""} ${locked} /> Bring new Jotform reports into the database</label>
    <p class="muted">${sync.webhook ? "Jotform notifies the server immediately, and the server also checks every 2 minutes." : "The server checks Jotform every 2 minutes."} ${escapeHtml(last)}</p>
    <div class="actions sync-bar">${sync.available ? '<button id="runAutoSync">Sync reports now</button>' : ""}<span><strong>${sync.sent}</strong> sent to Jotform · <strong>${sync.pending}</strong> waiting · <strong>${sync.failed}</strong> failed</span></div>
    ${sync.error ? `<p class="error">${escapeHtml(sync.error)}</p>` : ""}<p id="autoSyncMessage"></p></section>`;
}

function bindAutoSync() {
  for (const [id, key] of [["autoPush", "push"], ["autoPull", "pull"]]) {
    const box = $(id);
    if (box) box.onchange = () => attempt(box, $("autoSyncMessage"), async () => {
      try {
        await api("/admin/data/jotform/auto-sync", { method: "PUT", body: JSON.stringify({ [key]: box.checked }) });
        $("autoSyncMessage").textContent = "Saved.";
      } catch (error) {
        box.checked = !box.checked;
        throw error;
      }
    });
  }
  const run = $("runAutoSync");
  if (run) run.onclick = () => attempt(run, $("autoSyncMessage"), async () => {
    run.textContent = "Syncing...";
    try {
      await api("/admin/data/jotform/auto-sync/run", { method: "POST", body: "{}" });
    } finally {
      run.textContent = "Sync reports now";
    }
    loadPage();
  });
}

function slideshowCard(home) {
  const show = home.slideshow || { effect: "slide", seconds: 4 };
  return `<section class="card-block"><h3>Image slideshow</h3>
    <p class="muted">Controls how featured images change on the home page and in posts.</p>
    <div class="row">
      <label>Effect <select id="slideEffect"><option value="slide" ${show.effect === "slide" ? "selected" : ""}>Slide</option><option value="fade" ${show.effect === "fade" ? "selected" : ""}>Fade</option></select></label>
      <label>Seconds per image <input id="slideSeconds" type="number" min="2" max="30" value="${escapeHtml(show.seconds)}" /></label>
    </div>
    <div class="slide-preview" id="slidePreview"><div>Image 1</div><div>Image 2</div><div>Image 3</div></div>
    <button id="saveSlideshow">Save slideshow</button> <span id="slideshowMessage"></span></section>`;
}

function bindSlideshow() {
  const preview = $("slidePreview");
  const slides = [...preview.children];
  let index = 0;
  let timer;
  const seconds = () => Math.min(30, Math.max(2, Math.round(Number($("slideSeconds").value) || 4)));
  const draw = () => {
    preview.className = "slide-preview " + $("slideEffect").value;
    slides.forEach((slide, at) => {
      slide.classList.toggle("on", at === index);
      slide.style.setProperty("--shift", `${(at - index) * 100}%`);
    });
  };
  const start = () => {
    clearInterval(timer);
    draw();
    timer = setInterval(() => {
      if (!preview.isConnected) return clearInterval(timer);
      index = (index + 1) % slides.length;
      draw();
    }, seconds() * 1000);
  };
  $("slideEffect").onchange = start;
  $("slideSeconds").onchange = start;
  start();
  $("saveSlideshow").onclick = () => attempt($("saveSlideshow"), $("slideshowMessage"), async () => {
    await api("/admin/i18n/home", { method: "PUT", body: JSON.stringify({ slideshow: { effect: $("slideEffect").value, seconds: seconds() } }) });
    $("slideSeconds").value = seconds();
    $("slideshowMessage").textContent = "Saved. The app uses this the next time the home page loads.";
  });
}

async function loadPage() {
  setCrumbs();
  const panel = $("panel");
  panel.innerHTML = "Loading...";
  try {
    if (state.workspace === "modify") await loadModify(panel);
    else await loadData(panel);
  } catch (error) {
    panel.innerHTML = `<p class="error">${escapeHtml(error.message)}</p>`;
  }
}

async function loadModify(panel) {
  if (state.page === "overview") {
    const data = await api("/admin/cms/overview");
    panel.innerHTML = `${pageHead("App Dashboard and Overview", "See the current app structure, drafts, and recently modified content.")}
      <div class="stats">
        <div class="stat"><strong>${data.pages}</strong>Pages</div>
        <div class="stat"><strong>${data.drafts}</strong>Drafts</div>
        <div class="stat"><strong>${data.scheduled}</strong>Pending publications</div>
        <div class="stat"><strong>${data.forms}</strong>Custom forms</div>
        <div class="stat"><strong>${data.announcements}</strong>Posts</div>
      </div>
      <p>Published branding: ${escapeHtml(data.themePublished.appName || "GBTF App")}</p>
      <button id="openEditor">Open visual app editor</button>
      <h2>Recently modified components</h2>
      <div class="table-wrap"><table><thead><tr><th>Title</th><th>Module</th><th>Status</th><th>Updated</th></tr></thead><tbody>
        ${data.recent.map((item) => `<tr><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.module)}</td><td>${badge(item.status)}</td><td>${String(item.updatedAt).slice(0, 16).replace("T", " ")}</td></tr>`).join("")}
      </tbody></table></div>`;
    $("openEditor").onclick = () => {
      state.page = "designer";
      loadPage();
    };
    return;
  }

  if (state.page === "pages") {
    const data = await api("/admin/cms/pages");
    panel.innerHTML = `${pageHead("Page and Screen Builder", "Create screens, add content blocks, preview, and publish.")}
      <div class="row"><label>Slug <input id="newSlug" placeholder="new-page" /></label><label>Title <input id="newTitle" /></label></div>
      <button id="createPage">Create screen</button>
      <div class="builder" style="margin-top:18px">
        <div>${data.pages.map((page) => `<button class="ghost" data-open="${page.id}" style="width:100%;margin-bottom:6px">${escapeHtml(page.title)} · ${escapeHtml(page.status)}</button>`).join("")}</div>
        <div id="editor">Select a screen to edit.</div>
      </div>`;
    $("createPage").onclick = async () => {
      await api("/admin/cms/pages", { method: "POST", body: JSON.stringify({ slug: $("newSlug").value.trim(), title: $("newTitle").value.trim() }) });
      loadPage();
    };
    panel.querySelectorAll("[data-open]").forEach((button) => {
      button.onclick = () => openPageEditor(data.pages.find((page) => page.id === button.dataset.open));
    });
    return;
  }

  if (state.page === "forms") {
    const data = await api("/admin/cms/forms");
    const contracts = await api("/admin/contracts");
    panel.innerHTML = `${pageHead("Forms and Documents", "Create forms, edit official documents, and control publication.")}
      <h2>Create a form</h2>
      <div class="row"><label>Slug <input id="formSlug" /></label><label>Title <input id="formTitle" /></label></div>
      <label>Fields JSON <textarea id="formFields" rows="4">[{"key":"fullName","label":"Full name","type":"text","required":true}]</textarea></label>
      <button id="createForm">Create form</button>
      <h2>Custom forms</h2>
      ${data.forms.map((form) => `<article class="card-block"><strong>${escapeHtml(form.title)}</strong> ${badge(form.status)}
        <label>Visibility <select data-form-visibility="${form.id}"><option ${form.visibility === "PUBLIC" ? "selected" : ""}>PUBLIC</option><option ${form.visibility === "REGISTERED" ? "selected" : ""}>REGISTERED</option><option ${form.visibility === "ADMIN" ? "selected" : ""}>ADMIN</option><option ${form.visibility === "RESTRICTED" ? "selected" : ""}>RESTRICTED</option></select></label>
        <label><input data-form-public="${form.id}" type="checkbox" ${form.publicSubmit ? "checked" : ""} /> Allow public submission without an account</label>
        <div class="actions"><button data-publish-form="${form.id}">Publish</button><button class="ghost" data-save-form="${form.id}">Save visibility</button></div></article>`).join("") || "<p>No custom forms yet.</p>"}
      <h2>Contract forms</h2>
      ${contracts.templates.map((item) => `<article class="card-block"><label>Title <input data-contract-title="${item.id}" value="${escapeHtml(item.title)}" /></label>
        <label>Wording <textarea data-contract-body="${item.id}" rows="6">${escapeHtml(item.body)}</textarea></label>
        <button data-save-contract="${item.id}">Save contract</button></article>`).join("")}
      <h2>Statement of Faith wording</h2>
      <textarea id="faithBody" rows="10">${escapeHtml(data.faith?.body || "")}</textarea>
      <button id="saveFaith">Save wording</button>`;
    $("createForm").onclick = async () => {
      await api("/admin/cms/forms", { method: "POST", body: JSON.stringify({ slug: $("formSlug").value.trim(), title: $("formTitle").value.trim(), fields: JSON.parse($("formFields").value) }) });
      loadPage();
    };
    panel.querySelectorAll("[data-publish-form]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/cms/forms/${button.dataset.publishForm}`, { method: "PUT", body: JSON.stringify({ status: "PUBLISHED" }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-save-form]").forEach((button) => {
      button.onclick = async () => {
        const id = button.dataset.saveForm;
        await api(`/admin/cms/forms/${id}`, {
          method: "PUT",
          body: JSON.stringify({
            visibility: panel.querySelector(`[data-form-visibility="${id}"]`).value,
            publicSubmit: panel.querySelector(`[data-form-public="${id}"]`).checked,
          }),
        });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-save-contract]").forEach((button) => {
      button.onclick = async () => {
        const id = button.dataset.saveContract;
        await api(`/admin/contracts/${id}`, { method: "PUT", body: JSON.stringify({ title: panel.querySelector(`[data-contract-title="${id}"]`).value, body: panel.querySelector(`[data-contract-body="${id}"]`).value }) });
        loadPage();
      };
    });
    $("saveFaith").onclick = async () => {
      await api("/admin/faith", { method: "PUT", body: JSON.stringify({ body: $("faithBody").value }) });
      loadPage();
    };
    return;
  }

  if (state.page === "posts") {
    const data = await api("/admin/cms/posts");
    const willNotify = (post) => post?.contentType === "ANNOUNCEMENT" && !post.isDemo && !post.publishedAt && !post.broadcast;
    panel.innerHTML = `${pageHead("Announcements and Posts", "Create, schedule, publish, archive, and delete informational content.")}
      <p class="muted">When an ANNOUNCEMENT is published for the first time, it pops up in the app and is sent to ${data.audience ?? 0} member${data.audience === 1 ? "" : "s"} by email and push notification. Other types are only posted.</p>
      <label>Title <input id="postTitle" /></label>
      <label>Content <textarea id="postBody" rows="5"></textarea></label>
      <label>Type <select id="postType"><option>ANNOUNCEMENT</option><option>NEWS</option><option>POST</option><option>ARTICLE</option><option>VIDEO</option><option>MESSAGE</option><option>LIVESTREAM</option></select></label>
      <label>Home section <select id="postSection"><option>announcements</option><option>daily</option><option>news</option><option>messages</option><option>videos</option><option>articles</option><option>livestreams</option></select></label>
      <label>Category <input id="postCategory" /></label>
      <label>Author <input id="postAuthor" /></label>
      <label>Priority <select id="postPriority"><option>NORMAL</option><option>HIGH</option></select></label>
      <label>Image (optional) <input id="postImage" type="file" accept="image/jpeg,image/png,image/webp,image/gif" /></label>
      <button id="createPost">Save draft</button>
      <button class="danger" id="clearDemo">Remove all DEMO content</button>
      ${data.posts.map((post) => `<article class="card-block"><strong>${escapeHtml(post.title)}</strong> ${badge(post.status)} ${post.isDemo ? badge("DEMO") : ""}
        <p>${escapeHtml(post.category || "")} · ${escapeHtml(post.authorName || "")} · ${escapeHtml(post.priority || "NORMAL")} · ${escapeHtml(post.contentType)}</p>
        ${post.broadcast ? `<p class="muted">${post.broadcast.status === "SKIPPED" ? "Published without email or push alerts." : `${post.broadcast.status === "SENDING" ? "Sending alerts..." : "Alerts sent."} Members: ${post.broadcast.people} · Emails: ${post.broadcast.emails}${post.broadcast.emailFailed ? ` (${post.broadcast.emailFailed} failed)` : ""} · Push: ${post.broadcast.pushes}`}</p>` : ""}
        <label>Title <input data-edit-title="${post.id}" value="${escapeHtml(post.title)}" /></label>
        <label>Content <textarea data-edit-body="${post.id}" rows="4">${escapeHtml(post.body)}</textarea></label>
        <div class="actions">
          <button data-save-post="${post.id}">Save changes</button>
          <button data-publish-post="${post.id}">${post.status === "PENDING_REVIEW" ? "Approve" : "Publish"}</button>
          ${post.status === "PENDING_REVIEW" ? `<button class="danger" data-reject-post="${post.id}">Reject</button>` : ""}
          ${willNotify(post) ? `<button class="ghost" data-publish-post="${post.id}" data-quiet="1">Publish without alerts</button>` : ""}
          <button class="ghost" data-pin-post="${post.id}">${post.pinned ? "Unpin" : "Pin"}</button>
          <button class="ghost" data-archive-post="${post.id}">Archive</button>
        </div></article>`).join("")}`;
    $("postType").onchange = () => { $("postSection").value = { ANNOUNCEMENT: "announcements", NEWS: "news", POST: "daily", ARTICLE: "articles", VIDEO: "videos", MESSAGE: "messages", LIVESTREAM: "livestreams" }[$("postType").value]; };
    $("createPost").onclick = async () => {
      let featuredImageId;
      const image = $("postImage").files[0];
      if (image && $("postTitle").value.trim() && $("postBody").value.trim()) {
        const form = new FormData();
        form.append("file", image);
        form.append("title", $("postTitle").value.trim());
        form.append("category", "Post images");
        form.append("visibility", "ADMIN");
        featuredImageId = (await api("/admin/cms/media", { method: "POST", body: form })).file.id;
      }
      await api("/admin/cms/posts", { method: "POST", body: JSON.stringify({ featuredImageId, title: $("postTitle").value.trim(), body: $("postBody").value.trim(), contentType: $("postType").value, homeSection: $("postSection").value, category: $("postCategory").value.trim(), authorName: $("postAuthor").value.trim(), priority: $("postPriority").value }) });
      loadPage();
    };
    $("clearDemo").onclick = async () => {
      await api("/admin/cms/demo/clear", { method: "POST", body: "{}" });
      loadPage();
    };
    panel.querySelectorAll("[data-save-post]").forEach((button) => {
      button.onclick = async () => {
        const id = button.dataset.savePost;
        await api(`/admin/cms/posts/${id}`, { method: "PUT", body: JSON.stringify({ title: panel.querySelector(`[data-edit-title="${id}"]`).value.trim(), body: panel.querySelector(`[data-edit-body="${id}"]`).value.trim() }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-publish-post]").forEach((button) => {
      button.onclick = async () => {
        const post = data.posts.find((item) => item.id === button.dataset.publishPost);
        const notify = !button.dataset.quiet;
        if (notify && willNotify(post) && !confirm(`Publish "${post.title}" and send it to members by email and push notification?`)) return;
        if (post?.status === "PENDING_REVIEW") await api(`/admin/cms/posts/${button.dataset.publishPost}/approve`, { method: "POST", body: JSON.stringify({ notify }) });
        else await api(`/admin/cms/posts/${button.dataset.publishPost}`, { method: "PUT", body: JSON.stringify({ status: "PUBLISHED", notify }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-reject-post]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/cms/posts/${button.dataset.rejectPost}/reject`, { method: "POST", body: JSON.stringify({ reviewNote: "This submission was not approved." }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-archive-post]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/cms/posts/${button.dataset.archivePost}`, { method: "PUT", body: JSON.stringify({ status: "ARCHIVED" }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-pin-post]").forEach((button) => {
      button.onclick = async () => {
        const post = data.posts.find((item) => item.id === button.dataset.pinPost);
        await api(`/admin/cms/posts/${button.dataset.pinPost}`, { method: "PUT", body: JSON.stringify({ pinned: !post.pinned }) });
        loadPage();
      };
    });
    return;
  }

  if (state.page === "designer") {
    const theme = await api("/admin/cms/theme");
    const draft = theme.draft || {};
    panel.innerHTML = `${pageHead("Visual Interface Designer", "Change branding, colours, type, and spacing, then preview before publication.")}
      <div class="builder">
        <div>
          <label>Organisation name <input id="orgName" value="${escapeHtml(draft.organizationName || "")}" /></label>
          <label>App name <input id="appName" value="${escapeHtml(draft.appName || "")}" /></label>
          <label>Tagline <input id="tagline" value="${escapeHtml(draft.tagline || "")}" /></label>
          <label>Primary colour <input id="primary" value="${escapeHtml(draft.colors?.primary || "#9111FF")}" /></label>
          <label>Gold colour <input id="gold" value="${escapeHtml(draft.colors?.gold || "#FDC200")}" /></label>
          <label>Heading size <input id="headingSize" type="number" value="${escapeHtml(draft.fonts?.headingSize || 26)}" /></label>
          <label>Card radius <input id="cardRadius" type="number" value="${escapeHtml(draft.layout?.cardRadius || 16)}" /></label>
          <label>Logo file <input id="logoFile" type="file" accept="image/*" /></label>
          <div class="actions"><button id="saveTheme">Save draft</button><button id="publishTheme">Publish theme</button></div>
        </div>
        <div class="preview" id="themePreview">
          <header style="background:${escapeHtml(draft.colors?.primary || "#9111FF")}"><strong>${escapeHtml(draft.organizationName || "")}</strong><div>${escapeHtml(draft.tagline || "")}</div></header>
          <div style="padding:16px"><div style="border:1px solid #e6ddf2;border-radius:${escapeHtml(draft.layout?.cardRadius || 16)}px;padding:16px">${escapeHtml(draft.appName || "GBTF App")}</div></div>
        </div>
      </div>`;
    $("saveTheme").onclick = async () => {
      let logoFileId = draft.logoFileId || null;
      if ($("logoFile").files[0]) {
        const form = new FormData();
        form.append("file", $("logoFile").files[0]);
        form.append("title", "App logo");
        form.append("category", "Branding");
        const uploaded = await api("/admin/cms/media", { method: "POST", body: form });
        logoFileId = uploaded.file.id;
      }
      await api("/admin/cms/theme", {
        method: "PUT",
        body: JSON.stringify({
          ...draft,
          organizationName: $("orgName").value,
          appName: $("appName").value,
          tagline: $("tagline").value,
          logoFileId,
          colors: { ...(draft.colors || {}), primary: $("primary").value, gold: $("gold").value },
          fonts: { ...(draft.fonts || {}), headingSize: Number($("headingSize").value) },
          layout: { ...(draft.layout || {}), cardRadius: Number($("cardRadius").value) },
        }),
      });
      loadPage();
    };
    $("publishTheme").onclick = async () => {
      await api("/admin/cms/theme/publish", { method: "POST", body: "{}" });
      loadPage();
    };
    return;
  }

  if (state.page === "navigation") {
    const data = await api("/admin/cms/menus");
    panel.innerHTML = `${pageHead("Navigation Manager", "Edit labels, icons, order, and destinations for bottom navigation, home cards, and the page menu.")}
      ${data.menus.map((menu) => `<article class="card-block"><h2>${escapeHtml(menu.title)}</h2>
        <div data-menu="${menu.code}">${menu.items.map((item) => `<div class="menu-item">
          <input data-label value="${escapeHtml(item.label)}" />
          <input data-icon value="${escapeHtml(item.icon || "")}" />
          <input data-href value="${escapeHtml(item.href)}" />
          <label><input data-visible type="checkbox" ${item.visible ? "checked" : ""} /> Show</label>
        </div>`).join("")}</div>
        <button data-save-menu="${menu.code}">Save ${escapeHtml(menu.title)}</button></article>`).join("")}`;
    panel.querySelectorAll("[data-save-menu]").forEach((button) => {
      button.onclick = async () => {
        const wrap = panel.querySelector(`[data-menu="${button.dataset.saveMenu}"]`);
        const items = [...wrap.querySelectorAll(".menu-item")].map((row) => ({
          label: row.querySelector("[data-label]").value,
          icon: row.querySelector("[data-icon]").value,
          href: row.querySelector("[data-href]").value,
          visible: row.querySelector("[data-visible]").checked,
        }));
        await api(`/admin/cms/menus/${button.dataset.saveMenu}`, { method: "PUT", body: JSON.stringify({ items }) });
        loadPage();
      };
    });
    return;
  }

  if (state.page === "media") {
    const data = await api("/admin/cms/media");
    panel.innerHTML = `${pageHead("Media and External Integrations", "Upload files, add website links, YouTube videos, livestreams, and social posts.")}
      <label>Upload file <input id="mediaFile" type="file" /></label>
      <button id="uploadMedia">Upload</button>
      <div class="row"><label>Link title <input id="linkTitle" /></label><label>URL <input id="linkUrl" placeholder="https://" /></label></div>
      <label>Category <input id="linkCategory" placeholder="YouTube, Livestream, Website" /></label>
      <button id="addLink">Add external resource</button>
      <h2>Uploaded files</h2>
      <div class="table-wrap"><table><thead><tr><th>Name</th><th>Caption</th><th>Type</th><th>Category</th><th>DEMO</th><th>Actions</th></tr></thead><tbody>
        ${data.files.map((file) => `<tr><td><input data-file-title="${file.id}" value="${escapeHtml(file.title || file.originalName)}" /></td><td><input data-file-caption="${file.id}" value="${escapeHtml(file.caption || "")}" /></td><td>${escapeHtml(file.mimeType)}</td><td>${escapeHtml(file.category || "")}</td><td>${file.isDemo ? "DEMO" : ""}</td><td><button data-save-file="${file.id}">Save</button></td></tr>`).join("")}
      </tbody></table></div>
      <h2>External resources</h2>
      ${data.links.map((link) => `<article class="card-block">${link.isDemo ? badge("DEMO") : ""}
        <label>Title <input data-link-title="${link.id}" value="${escapeHtml(link.title)}" /></label>
        <label>Description <input data-link-description="${link.id}" value="${escapeHtml(link.description || "")}" /></label>
        <label>URL <input data-link-url="${link.id}" value="${escapeHtml(link.url || "")}" placeholder="Add the verified URL" /></label>
        <button data-save-link="${link.id}">Save link</button>
      </article>`).join("") || "<p>No external resources yet.</p>"}`;
    $("uploadMedia").onclick = async () => {
      const form = new FormData();
      form.append("file", $("mediaFile").files[0]);
      await api("/admin/cms/media", { method: "POST", body: form });
      loadPage();
    };
    $("addLink").onclick = async () => {
      await api("/admin/cms/media/links", { method: "POST", body: JSON.stringify({ title: $("linkTitle").value.trim(), url: $("linkUrl").value.trim(), category: $("linkCategory").value.trim() }) });
      loadPage();
    };
    panel.querySelectorAll("[data-save-file]").forEach((button) => {
      button.onclick = async () => {
        const id = button.dataset.saveFile;
        await api(`/admin/cms/media/${id}`, { method: "PUT", body: JSON.stringify({ title: panel.querySelector(`[data-file-title="${id}"]`).value.trim(), caption: panel.querySelector(`[data-file-caption="${id}"]`).value.trim() }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-save-link]").forEach((button) => {
      button.onclick = async () => {
        const id = button.dataset.saveLink;
        await api(`/admin/cms/media/links/${id}`, { method: "PUT", body: JSON.stringify({ title: panel.querySelector(`[data-link-title="${id}"]`).value.trim(), description: panel.querySelector(`[data-link-description="${id}"]`).value.trim(), url: panel.querySelector(`[data-link-url="${id}"]`).value.trim() }) });
        loadPage();
      };
    });
    return;
  }

  if (["publicHome", "slideshow", "publicContent", "languages", "translationSettings", "translationReview", "visibility", "integrations"].includes(state.page)) {
    await loadPublicAdmin(panel);
    return;
  }

  if (state.page === "publishing") {
    const data = await api("/admin/cms/publishing");
    panel.innerHTML = `${pageHead("Publishing Centre", "Save drafts, preview, publish, schedule, unpublish, and restore earlier versions.")}
      <h2>Pages</h2>
      ${data.pages.map((page) => `<article class="card-block"><strong>${escapeHtml(page.title)}</strong> ${badge(page.status)}
        <div class="actions">
          <button data-publish-page="${page.id}">Publish</button>
          <button class="ghost" data-unpublish-page="${page.id}">Unpublish</button>
          <button class="ghost" data-versions="${page.id}">Versions</button>
        </div><div id="versions-${page.id}"></div></article>`).join("")}
      <h2>Recent publication activity</h2>
      ${data.events.map((event) => `<p>${escapeHtml(event.action)} · ${escapeHtml(event.entityType)} · ${String(event.createdAt).slice(0, 16).replace("T", " ")}</p>`).join("")}`;
    panel.querySelectorAll("[data-publish-page]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/cms/pages/${button.dataset.publishPage}/publish`, { method: "POST", body: "{}" });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-unpublish-page]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/cms/pages/${button.dataset.unpublishPage}/unpublish`, { method: "POST", body: "{}" });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-versions]").forEach((button) => {
      button.onclick = async () => {
        const versions = await api(`/admin/cms/pages/${button.dataset.versions}/versions`);
        $(`versions-${button.dataset.versions}`).innerHTML = versions.versions
          .map((version) => `<button class="ghost" data-restore="${version.id}" data-page="${button.dataset.versions}">Restore v${version.version}</button>`)
          .join("");
        panel.querySelectorAll("[data-restore]").forEach((restore) => {
          restore.onclick = async () => {
            await api(`/admin/cms/pages/${restore.dataset.page}/restore/${restore.dataset.restore}`, { method: "POST", body: "{}" });
            loadPage();
          };
        });
      };
    });
  }
}

function openPageEditor(page) {
  const blocks = Array.isArray(page.draftBlocks) ? page.draftBlocks : [];
  $("editor").innerHTML = `<label>Title <input id="pageTitle" value="${escapeHtml(page.title)}" /></label>
    <label>Summary <input id="pageSummary" value="${escapeHtml(page.summary || "")}" /></label>
    <div class="actions">
      <button class="ghost" data-add="heading">Heading</button>
      <button class="ghost" data-add="paragraph">Paragraph</button>
      <button class="ghost" data-add="image">Image</button>
      <button class="ghost" data-add="video">Video</button>
      <button class="ghost" data-add="button">Button</button>
      <button class="ghost" data-add="card">Card</button>
    </div>
    <div id="blocks">${blocks.map((block, index) => blockEditor(block, index)).join("")}</div>
    <div class="actions"><button id="savePage">Save draft</button><button id="publishPage">Publish</button></div>`;
  $("editor").querySelectorAll("[data-add]").forEach((button) => {
    button.onclick = () => {
      blocks.push({ id: String(Date.now()), type: button.dataset.add, text: "", url: "" });
      openPageEditor({ ...page, title: $("pageTitle").value, summary: $("pageSummary").value, draftBlocks: blocks });
    };
  });
  $("blocks").querySelectorAll(".block").forEach((node) => {
    node.ondragstart = (event) => event.dataTransfer.setData("text/plain", node.dataset.index);
    node.ondragover = (event) => event.preventDefault();
    node.ondrop = (event) => {
      event.preventDefault();
      const from = Number(event.dataTransfer.getData("text/plain"));
      const to = Number(node.dataset.index);
      const [moved] = blocks.splice(from, 1);
      blocks.splice(to, 0, moved);
      openPageEditor({ ...page, draftBlocks: collectBlocks(page, blocks) });
    };
  });
  $("savePage").onclick = async () => {
    await api(`/admin/cms/pages/${page.id}`, { method: "PUT", body: JSON.stringify({ title: $("pageTitle").value, summary: $("pageSummary").value, draftBlocks: collectBlocks(page, blocks) }) });
    loadPage();
  };
  $("publishPage").onclick = async () => {
    await api(`/admin/cms/pages/${page.id}`, { method: "PUT", body: JSON.stringify({ title: $("pageTitle").value, summary: $("pageSummary").value, draftBlocks: collectBlocks(page, blocks) }) });
    await api(`/admin/cms/pages/${page.id}/publish`, { method: "POST", body: "{}" });
    loadPage();
  };
}

function blockEditor(block, index) {
  return `<div class="block" draggable="true" data-index="${index}">
    <strong>${escapeHtml(block.type)}</strong>
    <input data-text value="${escapeHtml(block.text || "")}" placeholder="Text" />
    <input data-url value="${escapeHtml(block.url || "")}" placeholder="Link, image, or video URL" />
  </div>`;
}

function collectBlocks(page, blocks) {
  return [...$("blocks").querySelectorAll(".block")].map((node, index) => ({
    ...(blocks[index] || {}),
    type: blocks[index]?.type || "paragraph",
    text: node.querySelector("[data-text]").value,
    url: node.querySelector("[data-url]").value,
  }));
}

async function loadData(panel) {
  if (state.page === "overview") {
    const data = await api("/admin/data/overview");
    if (data.limited) {
      const area = data.level === "all" ? "Reports from all countries." : data.places.length ? `Reports from ${data.places.join(", ")}.` : "No country or region is assigned to your account yet. Ask the Super Admin to assign one.";
      panel.innerHTML = `${pageHead("Data Overview", area)}
        <div class="stats"><div class="stat"><strong>${data.reports}</strong>Reports</div><div class="stat"><strong>${data.pending}</strong>Waiting for review</div><div class="stat"><strong>${data.approved}</strong>Approved</div></div>
        <h2>Latest reports</h2>
        ${data.recentModified.map((item) => `<p>${escapeHtml(item.title)} · ${escapeHtml(String(item.at).slice(0, 10))}</p>`).join("") || "<p>No reports yet.</p>"}`;
      return;
    }
    panel.innerHTML = `${pageHead("Data Overview", "Live totals from the GBTF database.")}
      <div class="stats">
        <div class="stat"><strong>${data.users}</strong>Registered users</div>
        <div class="stat"><strong>${data.submissions}</strong>Submissions</div>
        <div class="stat"><strong>${data.reports}</strong>Reports</div>
        <div class="stat"><strong>${data.formsCompleted}</strong>Forms completed</div>
        <div class="stat"><strong>${data.pending}</strong>Pending attention</div>
      </div>
      <h2>Recently added records</h2>
      ${data.recentAdded.map((item) => `<p>${escapeHtml(item.title)} · ${escapeHtml(item.module)}</p>`).join("")}
      <h2>Recently modified records</h2>
      ${data.recentModified.map((item) => `<p>${escapeHtml(item.title)} · ${escapeHtml(item.module)}</p>`).join("")}`;
    return;
  }

  if (state.page === "reportSettings") return loadReportSettings(panel);

  if (state.page === "demo") {
    const data = await api("/admin/demo");
    panel.innerHTML = `${pageHead("Demo Accounts", "Let people explore the app as each role using sample data.")}
      <section class="card-block">
        <label class="check"><input id="demoEnabled" type="checkbox" ${data.enabled ? "checked" : ""} /> Show "Try a demo account" in the app</label>
        <p class="muted">Demo accounts open with one tap and need no password. They only see sample records and public content. Nothing they do reaches real records, email, or Jotform, and they cannot open this portal.</p>
        <div class="actions sync-bar"><button id="resetDemo" class="ghost">Reset sample data</button><span>${data.seededAt ? `Sample data created ${escapeHtml(String(data.seededAt).slice(0, 16).replace("T", " "))} UTC. It resets automatically after 24 hours.` : "Sample data is created the first time someone opens a demo account."}</span></div>
        <p id="demoMessage"></p>
      </section>
      <div class="table-wrap compact"><table><thead><tr><th>Role</th><th>Sample user</th><th>Area</th><th>What they do</th></tr></thead><tbody>${data.accounts.map((item) => `<tr><td><strong>${escapeHtml(item.roleName)}</strong></td><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.place)}</td><td>${escapeHtml(item.summary)}</td></tr>`).join("")}</tbody></table></div>`;
    $("demoEnabled").onchange = () => attempt($("demoEnabled"), $("demoMessage"), async () => {
      await api("/admin/demo", { method: "PUT", body: JSON.stringify({ enabled: $("demoEnabled").checked }) });
      $("demoMessage").textContent = $("demoEnabled").checked ? "Demo accounts are on." : "Demo accounts are off.";
    });
    $("resetDemo").onclick = () => attempt($("resetDemo"), $("demoMessage"), async () => {
      $("demoMessage").textContent = "Resetting...";
      await api("/admin/demo/reset", { method: "POST", body: "{}" });
      await loadPage();
      if ($("demoMessage")) $("demoMessage").textContent = "Sample data was reset.";
    });
    return;
  }

  if (state.page === "users") {
    const data = await api(`/admin/data/users?${queryString()}`);
    panel.innerHTML = tableShell("User Management", "Registered GBTF accounts from the live database.", data.total, ["User ID", "Name", "Email", "Phone", "Country", "Region", "Role", "Status", "Date Registered", "Actions"], data.records.map((item) => `<tr>
      <td>${escapeHtml(item.id.slice(0, 8))}</td><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.email)}</td><td>${escapeHtml(item.phone)}</td><td>${escapeHtml(item.country)}</td><td>${escapeHtml(item.region)}</td><td>${escapeHtml(item.role)}</td><td>${badge(item.status)}</td><td>${String(item.createdAt).slice(0, 10)}</td>
      <td class="actions"><button data-view-user="${item.id}">View</button>${can("users.manage") ? `<button class="ghost" data-edit-user="${item.id}">Role and area</button>` : ""}<button class="ghost" data-approve-user="${item.id}">Allow post approval</button><button class="ghost" data-share="${item.email}">Share</button><button class="danger" data-delete-user="${item.id}">Delete</button></td></tr>`), `<button id="exportBtn" class="ghost">Export</button>`);
    bindTable(() => loadPage(), "/admin/data/users/export");
    panel.querySelectorAll("[data-edit-user]").forEach((button) => {
      button.onclick = () => editUser(data.records.find((item) => item.id === button.dataset.editUser)).catch((error) => alert(error.message));
    });
    panel.querySelectorAll("[data-view-user]").forEach((button) => {
      button.onclick = async () => {
        const result = await api(`/admin/data/users/${button.dataset.viewUser}`);
        panel.insertAdjacentHTML("beforeend", `<pre class="card-block">${escapeHtml(JSON.stringify(result.user, null, 2))}</pre>`);
      };
    });
    panel.querySelectorAll("[data-approve-user]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/data/users/${button.dataset.approveUser}/post-approval`, { method: "PUT", body: JSON.stringify({ allowed: true }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-share]").forEach((button) => {
      button.onclick = () => shareRecord("User", button.dataset.share, button.dataset.share);
    });
    panel.querySelectorAll("[data-delete-user]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/data/users/${button.dataset.deleteUser}`, { method: "DELETE" });
        loadPage();
      };
    });
    return;
  }

  if (state.page === "jotform") {
    await loadJotform(panel);
    return;
  }

  if (state.page === "submissions") {
    const data = await api(`/admin/data/submissions?${queryString()}`);
    panel.innerHTML = tableShell("Forms and Submissions", "App submissions and imported Jotform submissions. GBTF Reports are under Reports Management.", data.total, ["Submission ID", "Form Name", "Submitted By", "Country", "Submission Date", "Status", "Actions"], data.records.map((item) => `<tr>
      <td>${escapeHtml(item.id.slice(0, 8))}</td><td>${escapeHtml(item.formName)}</td><td>${escapeHtml(item.submittedBy)}</td><td>${escapeHtml(item.country)}</td><td>${String(item.submittedAt).slice(0, 10)}</td><td>${badge(item.status)}</td>
      <td class="actions"><button data-view-sub="${item.kind}:${item.id}">View</button><button class="ghost" data-print-sub="${item.kind}:${item.id}">Print</button><button class="danger" data-archive-sub="${item.kind}:${item.id}">Archive</button></td></tr>`));
    bindTable(() => loadPage());
    panel.querySelectorAll("[data-view-sub]").forEach((button) => {
      button.onclick = async () => {
        const [kind, id] = button.dataset.viewSub.split(":");
        const result = await api(`/admin/data/submissions/${kind}/${id}`);
        const record = result.record || {};
        if (result.imported && !(kind === "payment" && record.status === "RECEIVED")) {
          const row = data.records.find((item) => item.id === id);
          showImported(row?.formName || "Submission", result.imported, row?.submittedAt);
          return;
        }
        panel.insertAdjacentHTML("beforeend", `<article class="card-block"><p>Original language: <strong>${escapeHtml(record.originalLanguage || "en")}</strong> · ${badge(record.translationStatus || "ORIGINAL")}</p>
          <div class="actions"><button id="viewEnglishSub">VIEW ENGLISH TRANSLATION</button><button class="ghost" id="viewOriginalSub">VIEW ORIGINAL LANGUAGE</button>${kind === "payment" && record.status === "RECEIVED" ? `<button class="ghost" id="downloadPaymentPdf">Download receipt PDF</button>` : ""}</div>
          <pre id="submissionView">${escapeHtml(JSON.stringify(record.translatedJson || record, null, 2))}</pre></article>`);
        const pdfButton = $("downloadPaymentPdf");
        if (pdfButton) {
          pdfButton.onclick = async () => {
            const response = await fetch(`/pdfs/payments/${id}`, { headers: { Authorization: `Bearer ${state.token}` } });
            if (!response.ok) return;
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `gbtf-payment-receipt-${id}.pdf`;
            link.click();
            URL.revokeObjectURL(url);
          };
        }
        $("viewEnglishSub").onclick = () => {
          $("submissionView").textContent = JSON.stringify(record.translatedJson || record, null, 2);
        };
        $("viewOriginalSub").onclick = () => {
          $("submissionView").textContent = JSON.stringify(record.payload || record, null, 2);
        };
      };
    });
    panel.querySelectorAll("[data-print-sub]").forEach((button) => {
      button.onclick = () => window.print();
    });
    panel.querySelectorAll("[data-archive-sub]").forEach((button) => {
      button.onclick = async () => {
        const [kind, id] = button.dataset.archiveSub.split(":");
        await api(`/admin/data/submissions/${kind}/${id}/archive`, { method: "POST", body: "{}" });
        loadPage();
      };
    });
    return;
  }

  if (state.page === "reports" && window.reportTotals.tab !== "list") return window.reportTotals.open(panel);

  if (state.page === "reports" || state.page === "originalReports" || state.page === "translatedReports") {
    const data = await api(`/admin/data/reports?${queryString()}`);
    const title = state.page === "originalReports" ? "Original-language submissions" : state.page === "translatedReports" ? "Translated reports" : "Reports Management";
    panel.innerHTML = tableShell(title, "Open a report to read it, see the English translation, and review it.", data.total, ["Report ID", "Report Title", "Submitted By", "Country", "Language", "Translation", "Date Submitted", "Status", "Jotform", "Actions"], data.records.map((item) => `<tr>
      <td>${escapeHtml(item.id.slice(0, 8))}</td><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.submittedBy)}</td><td>${escapeHtml(item.country)}</td><td>${escapeHtml(item.originalLanguage || "en")}</td><td>${badge(item.translationStatus)}</td><td>${String(item.submittedAt).slice(0, 10)}</td><td>${badge(item.status)}</td><td>${escapeHtml(syncLabels[item.syncStatus] || "")}</td>
      <td class="actions"><button data-view-report="${item.id}">${item.canReview ? "Review" : "View"}</button><button class="ghost" data-pdf="/pdfs/reports/${item.id}">Download</button>${item.canReview && item.status !== "APPROVED" ? `<button class="ghost" data-review="${item.id}">Approve</button>` : ""}${data.canArchive ? `<button class="danger" data-archive-report="${item.id}">Archive</button>` : ""}</td></tr>`), `<input id="languageFilter" placeholder="Language code" value="${escapeHtml(state.query.language || "")}" /><button id="exportBtn" class="ghost">Export</button>${data.approvable ? `<button id="approveAll">Approve all (${data.approvable.toLocaleString("en-US")})</button>` : ""}`);
    if (state.page === "reports") window.reportTotals.addTabs(panel);
    if ($("approveAll")) {
      const filters = queryString();
      const used = [state.query.search, state.query.status, state.query.country, state.query.from && `From ${state.query.from}`, state.query.language].filter(Boolean);
      $("approveAll").onclick = () => approveAllReports(`/admin/data/reports/approve-all?${filters}`, data.approvable, used.length ? `Filters: ${used.join(", ")}` : "All reports in every page of this list");
    }
    bindTable(() => loadPage(), "/admin/data/reports/export");
    $("applyFilters").onclick = () => {
      state.query.search = $("search").value.trim();
      state.query.status = $("status").value.trim();
      state.query.country = $("country").value.trim();
      state.query.from = $("from").value;
      state.query.language = $("languageFilter").value.trim();
      state.query.page = 1;
      loadPage();
    };
    panel.querySelectorAll("[data-view-report]").forEach((button) => {
      button.onclick = async () => {
        const label = button.textContent;
        button.disabled = true;
        button.textContent = "Opening...";
        try {
          await showReport(button.dataset.viewReport, data.records.find((item) => item.id === button.dataset.viewReport), state.page === "originalReports");
        } catch (error) {
          alert(error.message);
        } finally {
          button.disabled = false;
          button.textContent = label;
        }
      };
    });
    panel.querySelectorAll("[data-pdf]").forEach((button) => {
      button.onclick = () => downloadPdf(button.dataset.pdf, "gbtf-report.pdf");
    });
    panel.querySelectorAll("[data-review]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/reports/${button.dataset.review}`, { method: "PUT", body: JSON.stringify({ status: "APPROVED" }) }).catch((error) => alert(error.message));
        loadPage();
      };
    });
    panel.querySelectorAll("[data-archive-report]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/data/reports/${button.dataset.archiveReport}/archive`, { method: "POST", body: "{}" });
        loadPage();
      };
    });
    return;
  }

  if (state.page === "messages") {
    const data = await api("/admin/data/conversations");
    panel.innerHTML = `${pageHead("Original and translated messages", "Review public conversations and the original language of each post.")}
      ${data.conversations.map((item) => `<article class="card-block"><strong>${escapeHtml(item.title)}</strong> · ${escapeHtml(item.originalLanguage)} · ${escapeHtml(item.visibility)}
        ${(item.posts || []).map((post) => `<p><strong>${escapeHtml(post.authorName)}</strong> (${escapeHtml(post.originalLanguage)}): ${escapeHtml(post.body)}</p>`).join("")}</article>`).join("") || "<p>No conversations yet.</p>"}`;
    return;
  }

  if (state.page === "documents") {
    const data = await api(`/admin/data/documents?${queryString()}`);
    panel.innerHTML = tableShell("Documents and Files", "Uploaded files stored by the GBTF API.", data.total, ["Document ID", "Document Name", "Category", "Uploaded By", "Date Uploaded", "File Type", "Actions"], data.records.map((item) => `<tr>
      <td>${escapeHtml(item.id.slice(0, 8))}</td><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.category)}</td><td>${escapeHtml(item.uploadedBy)}</td><td>${String(item.uploadedAt).slice(0, 10)}</td><td>${escapeHtml(item.fileType)}</td>
      <td class="actions"><button data-file="${item.id}">Download</button><button class="danger" data-archive-file="${item.id}">Archive</button></td></tr>`));
    bindTable(() => loadPage());
    panel.querySelectorAll("[data-file]").forEach((button) => {
      button.onclick = () => downloadPdf(`/files/${button.dataset.file}`, "gbtf-file");
    });
    panel.querySelectorAll("[data-archive-file]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/data/documents/${button.dataset.archiveFile}/archive`, { method: "POST", body: "{}" });
        loadPage();
      };
    });
    return;
  }

  if (state.page === "posts") {
    const data = await api(`/admin/data/posts?${queryString()}`);
    panel.innerHTML = tableShell("Announcements and Posts Records", "Published and unpublished announcements and posts.", data.total, ["ID", "Title", "Content Type", "Created By", "Publication Date", "Status", "Actions"], data.records.map((item) => `<tr>
      <td>${escapeHtml(item.id.slice(0, 8))}</td><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.contentType)}</td><td>${escapeHtml(item.createdBy)}</td><td>${item.publishedAt ? String(item.publishedAt).slice(0, 10) : ""}</td><td>${badge(item.status)}</td>
      <td class="actions"><button data-share-post="${item.id}">Share</button></td></tr>`));
    bindTable(() => loadPage());
    panel.querySelectorAll("[data-share-post]").forEach((button) => {
      button.onclick = () => shareRecord("Announcement", button.dataset.sharePost, button.dataset.sharePost);
    });
    return;
  }

  if (state.page === "audit") {
    const data = await api(`/admin/data/audit?${queryString()}`);
    panel.innerHTML = tableShell("Activity and Audit Records", "Administrative actions recorded by the platform.", data.total, ["Activity ID", "Administrator", "Action Performed", "Module", "Date", "Time", "Actions"], data.records.map((item) => `<tr>
      <td>${escapeHtml(item.id.slice(0, 8))}</td><td>${escapeHtml(item.administrator)}</td><td>${escapeHtml(item.action)}</td><td>${escapeHtml(item.module)}</td><td>${escapeHtml(item.date)}</td><td>${escapeHtml(item.time)}</td>
      <td class="actions"><button class="ghost" data-share-audit="${item.id}">Share</button></td></tr>`));
    bindTable(() => loadPage());
  }
}

async function loadPublicAdmin(panel) {
  if (state.page === "slideshow") {
    const home = await api("/admin/i18n/home");
    panel.innerHTML = `${pageHead("Image Slideshow Effect", "Choose whether images slide or fade.")}${slideshowCard(home)}`;
    bindSlideshow();
    return;
  }

  if (state.page === "publicHome") {
    const home = await api("/admin/i18n/home");
    const sections = home.sections || [];
    panel.innerHTML = `${pageHead("Public Home Page Manager", "Choose which public sections appear, their order, and whether they are visible.")}
      ${slideshowCard(home)}
      ${sections.map((section, index) => `<article class="card-block">
        <label>Title <input data-section-title="${index}" value="${escapeHtml(section.title)}" /></label>
        <label>Order <input data-section-order="${index}" type="number" value="${escapeHtml(section.sortOrder)}" /></label>
        <label><input data-section-visible="${index}" type="checkbox" ${section.visible ? "checked" : ""} /> Visible</label>
      </article>`).join("")}
      <button id="saveHome">Save home page</button>`;
    bindSlideshow();
    $("saveHome").onclick = async () => {
      const next = sections.map((section, index) => ({
        ...section,
        title: panel.querySelector(`[data-section-title="${index}"]`).value,
        sortOrder: Number(panel.querySelector(`[data-section-order="${index}"]`).value),
        visible: panel.querySelector(`[data-section-visible="${index}"]`).checked,
      }));
      await api("/admin/i18n/home", { method: "PUT", body: JSON.stringify({ sections: next }) });
      loadPage();
    };
    return;
  }

  if (state.page === "publicContent") {
    const posts = await api("/admin/cms/posts");
    const conversations = await api("/admin/i18n/conversations");
    panel.innerHTML = `${pageHead("Public Content Manager", "Publish posts, conversations, and public updates without a new APK.")}
      <label>Conversation title <input id="conversationTitle" /></label>
      <label>Conversation introduction <textarea id="conversationBody" rows="3"></textarea></label>
      <button id="createConversation">Publish conversation</button>
      <h2>Published posts</h2>
      ${posts.posts.map((post) => `<p>${escapeHtml(post.title)} · ${escapeHtml(post.status)} · ${escapeHtml(post.visibility || "PUBLIC")}</p>`).join("")}
      <h2>Conversations</h2>
      ${conversations.conversations.map((item) => `<p>${escapeHtml(item.title)} · ${escapeHtml(item.visibility)}</p>`).join("") || "<p>No conversations yet.</p>"}`;
    $("createConversation").onclick = async () => {
      await api("/admin/i18n/conversations", { method: "POST", body: JSON.stringify({ title: $("conversationTitle").value.trim(), body: $("conversationBody").value.trim() }) });
      loadPage();
    };
    return;
  }

  if (state.page === "languages") {
    const data = await api("/admin/i18n/languages");
    panel.innerHTML = `${pageHead("Language Management Centre", "SUPER ADMIN → MODIFY THE APP → APP SETTINGS → LANGUAGES. Enable languages, set the default, and add new options.")}
      <div class="row"><label>Code <input id="langCode" placeholder="rw" /></label><label>Name <input id="langName" /></label><label>Native name <input id="langNative" /></label></div>
      <label><input id="langRtl" type="checkbox" /> Right-to-left</label>
      <button id="addLanguage">Add or update language</button>
      ${data.languages.map((language) => `<article class="card-block"><strong>${escapeHtml(language.name)}</strong> · ${escapeHtml(language.nativeName)} · ${escapeHtml(language.code)}
        <div class="actions">
          <button data-toggle-lang="${language.code}" data-enabled="${language.enabled}">${language.enabled ? "Disable" : "Enable"}</button>
          <button class="ghost" data-default-lang="${language.code}">Set default</button>
        </div></article>`).join("")}`;
    $("addLanguage").onclick = async () => {
      await api("/admin/i18n/languages", { method: "POST", body: JSON.stringify({ code: $("langCode").value.trim(), name: $("langName").value.trim(), nativeName: $("langNative").value.trim(), rtl: $("langRtl").checked, enabled: true }) });
      loadPage();
    };
    panel.querySelectorAll("[data-toggle-lang]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/i18n/languages/${button.dataset.toggleLang}`, { method: "PUT", body: JSON.stringify({ enabled: button.dataset.enabled !== "true" }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-default-lang]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/i18n/languages/${button.dataset.defaultLang}`, { method: "PUT", body: JSON.stringify({ isDefault: true, enabled: true }) });
        loadPage();
      };
    });
    return;
  }

  if (state.page === "translationSettings") {
    const data = await api("/admin/i18n/languages");
    const settings = data.settings || {};
    const stats = await api("/admin/i18n/translations");
    panel.innerHTML = `${pageHead("Translation Settings", "Control fallback language, automatic translation, review, usage, and estimated cost.")}
      <label>Fallback language <input id="fallbackLang" value="${escapeHtml(settings.fallback || "en")}" /></label>
      <label><input id="autoTranslate" type="checkbox" ${settings.autoTranslate !== false ? "checked" : ""} /> Translate content automatically</label>
      <label><input id="reviewBefore" type="checkbox" ${settings.reviewBeforePublish ? "checked" : ""} /> Hold translations of published content until they are reviewed</label>
      <p class="muted">Translations are prepared in advance when content changes and every 30 minutes. App menus, reports, and notifications are always translated immediately.</p>
      <button id="saveTranslationSettings">Save settings</button>
      <div class="stats">
        <div class="stat"><strong>${stats.stats.usage.requests}</strong>Requests</div>
        <div class="stat"><strong>${stats.stats.usage.characters}</strong>Characters</div>
        <div class="stat"><strong>${stats.stats.usage.failures}</strong>Failures</div>
        <div class="stat"><strong>${stats.stats.usage.estimatedCost}</strong>Estimated cost</div>
      </div>
      <p>Provider: ${escapeHtml(stats.stats.usage.provider)} · Key configured: ${stats.stats.usage.keyConfigured ? "yes" : "no"}</p>
      ${stats.stats.usage.keyConfigured ? "" : '<p class="muted">The free translation service can slow down or refuse requests under heavy use. Add TRANSLATION_API_KEY (Google Cloud Translation) on the server for guaranteed capacity.</p>'}
      <p><strong>${stats.stats.records.COMPLETE || 0}</strong> translations ready · <strong>${stats.stats.records.FAILED || 0}</strong> failed</p>
      <div class="actions sync-bar"><button id="prepareTranslations" class="ghost" ${stats.sweep?.running ? "disabled" : ""}>${stats.sweep?.running ? "Preparing..." : "Prepare translations now"}</button><span id="prepareMessage">${stats.sweep?.finishedAt ? `Last prepared ${escapeHtml(String(stats.sweep.finishedAt).slice(0, 16).replace("T", " "))} UTC.` : ""}</span></div>
      ${stats.sweep?.error ? `<p class="error">${escapeHtml(stats.sweep.error)}</p>` : ""}`;
    $("prepareTranslations").onclick = () => attempt($("prepareTranslations"), $("prepareMessage"), async () => {
      await api("/admin/i18n/translations/prepare", { method: "POST", body: "{}" });
      $("prepareMessage").textContent = "Translations are being prepared in the background.";
    });
    $("saveTranslationSettings").onclick = async () => {
      await api("/admin/i18n/settings", { method: "PUT", body: JSON.stringify({ fallback: $("fallbackLang").value.trim() || "en", autoTranslate: $("autoTranslate").checked, reviewBeforePublish: $("reviewBefore").checked, adminLanguage: "en" }) });
      loadPage();
    };
    return;
  }

  if (state.page === "translationReview") {
    const filter = state.translationFilter || { kind: "", search: "", language: "" };
    const data = await api(`/admin/i18n/translations?${new URLSearchParams(filter)}`);
    panel.innerHTML = `${pageHead("Translation Review Centre", "Review machine translations, correct them, and retry failed items. Original text is never overwritten.")}
      <div class="toolbar"><input id="tSearch" placeholder="Search text" value="${escapeHtml(filter.search)}" />
        <select id="tKind">${[["", "Published content"], ["ui", "App interface text"], ["failed", "Failed"]].map(([value, label]) => `<option value="${value}" ${filter.kind === value ? "selected" : ""}>${label}</option>`).join("")}</select>
        <select id="tLang"><option value="">All languages</option>${data.stats.languages.map((item) => `<option value="${escapeHtml(item.code)}" ${filter.language === item.code ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select>
        <button id="tApply" class="ghost">Filter</button></div>
      ${data.records.map((record) => `<article class="card-block"><strong>${escapeHtml(record.entityType)}</strong> · ${escapeHtml(record.field)} · ${escapeHtml(record.sourceLang)} → ${escapeHtml(record.targetLang)} ${badge(record.reviewed ? "REVIEWED" : record.status)}
        <p>Original: ${escapeHtml(record.sourceText)}</p>
        <textarea data-translation="${record.id}" rows="3">${escapeHtml(record.translatedText || "")}</textarea>
        <div class="actions"><button data-save-translation="${record.id}">Save correction</button><button class="ghost" data-retry-translation="${record.id}">Retry</button></div></article>`).join("") || "<p>No translations yet.</p>"}`;
    $("tApply").onclick = $("tKind").onchange = $("tLang").onchange = () => {
      state.translationFilter = { kind: $("tKind").value, search: $("tSearch").value.trim(), language: $("tLang").value };
      loadPage();
    };
    $("tSearch").onkeydown = (event) => event.key === "Enter" && $("tApply").click();
    panel.querySelectorAll("[data-save-translation]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/i18n/translations/${button.dataset.saveTranslation}`, { method: "PUT", body: JSON.stringify({ translatedText: panel.querySelector(`[data-translation="${button.dataset.saveTranslation}"]`).value, reviewed: true }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-retry-translation]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/i18n/translations/${button.dataset.retryTranslation}/retry`, { method: "POST", body: "{}" }).catch((error) => alert(error.message));
        loadPage();
      };
    });
    return;
  }

  if (state.page === "visibility") {
    const [pages, posts, media, forms] = await Promise.all([api("/admin/cms/pages"), api("/admin/cms/posts"), api("/admin/cms/media"), api("/admin/cms/forms")]);
    const rows = [
      ...pages.pages.map((item) => ({ entityType: "AppPage", id: item.id, title: item.title, visibility: item.visibility || "PUBLIC" })),
      ...posts.posts.map((item) => ({ entityType: "Announcement", id: item.id, title: item.title, visibility: item.visibility || "PUBLIC" })),
      ...media.files.map((item) => ({ entityType: "UploadedFile", id: item.id, title: item.title || item.originalName, visibility: item.visibility || "ADMIN" })),
      ...forms.forms.map((item) => ({ entityType: "FormDefinition", id: item.id, title: item.title, visibility: item.visibility || "REGISTERED" })),
    ];
    panel.innerHTML = `${pageHead("Public Visibility Settings", "PUBLIC, REGISTERED USERS, ADMIN ONLY, or RESTRICTED. Private reports and signatures stay hidden.")}
      ${rows.map((item) => `<article class="card-block"><strong>${escapeHtml(item.title)}</strong> · ${escapeHtml(item.entityType)}
        <select data-visibility="${item.entityType}:${item.id}">
          ${["PUBLIC", "REGISTERED", "ADMIN", "RESTRICTED"].map((value) => `<option ${item.visibility === value ? "selected" : ""}>${value}</option>`).join("")}
        </select></article>`).join("")}`;
    panel.querySelectorAll("[data-visibility]").forEach((select) => {
      select.onchange = async () => {
        const [entityType, id] = select.dataset.visibility.split(":");
        await api("/admin/i18n/visibility", { method: "PUT", body: JSON.stringify({ entityType, id, visibility: select.value }) });
      };
    });
    return;
  }

  if (state.page === "integrations") {
    const home = await api("/admin/i18n/home");
    panel.innerHTML = `${pageHead("Website and Social Media Integrations", "Publish the official GBTF website and social links on the public home page.")}
      <label>Official website <input id="websiteUrl" value="${escapeHtml(home.website || "https://gbtfinafrica.com")}" /></label>
      <label>Google Play link for shared content (optional) <input id="playStoreUrl" placeholder="https://play.google.com/store/apps/details?id=com.gbtf.app" value="${escapeHtml(home.playStoreUrl || "")}" /></label>
      <p class="muted">${home.links?.playStore ? `Shared content includes ${escapeHtml(home.links.playStore)} and ${escapeHtml(home.links.web)}.` : `The Google Play listing for com.gbtf.app is not public yet, so shared content includes ${escapeHtml(home.links?.web || location.origin)}. The Google Play link is added automatically once the listing is public.`}</p>
      <label>Social links JSON <textarea id="socialJson" rows="6">${escapeHtml(JSON.stringify(home.social || [], null, 2))}</textarea></label>
      <button id="saveIntegrations">Save links</button><p id="linksMessage"></p>`;
    $("saveIntegrations").onclick = () => attempt($("saveIntegrations"), $("linksMessage"), async () => {
      await api("/admin/i18n/home", { method: "PUT", body: JSON.stringify({ website: $("websiteUrl").value.trim(), playStoreUrl: $("playStoreUrl").value.trim(), social: JSON.parse($("socialJson").value || "[]") }) });
      await loadPage();
    });
  }
}

async function boot() {
  $("loginBtn").onclick = async () => {
    $("loginError").textContent = "";
    try {
      const result = await api("/auth/login", { method: "POST", body: JSON.stringify({ email: $("email").value.trim(), password: $("password").value }) });
      if (!result.user.adminAccess?.allowed && !result.user.roles.includes("super_administrator")) throw new Error("Administrator access is required.");
      state.token = result.accessToken;
      state.user = result.user;
      localStorage.setItem("gbtf.admin.token", state.token);
      enterDash();
    } catch (error) {
      $("loginError").textContent = error.message;
    }
  };
  $("logoutBtn").onclick = () => {
    localStorage.removeItem("gbtf.admin.token");
    location.reload();
  };
  $("homeBtn").onclick = showHome;
  $("openModify").onclick = () => showWorkspace("modify");
  $("openData").onclick = () => showWorkspace("data");
  if (state.token) {
    try {
      state.user = await api("/me");
      if (!state.user.adminAccess?.allowed && !state.user.roles.includes("super_administrator")) throw new Error("Forbidden");
      enterDash();
    } catch {
      localStorage.removeItem("gbtf.admin.token");
    }
  }
}

function enterDash() {
  $("login").classList.add("hidden");
  $("dash").classList.remove("hidden");
  $("who").textContent = state.user ? `${state.user.email} · ${state.user.roles.join(", ")}` : "";
  if (state.user.adminAccess && !state.user.adminAccess.modify) $("openModify").classList.add("hidden");
  if (state.user.adminAccess && !state.user.adminAccess.data) $("openData").classList.add("hidden");
  showHome();
}

boot();
