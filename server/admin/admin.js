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
  ["submissions", "Forms and Submissions"],
  ["jotform", "Jotform Tables"],
  ["reports", "Reports Management"],
  ["originalReports", "Original-language submissions"],
  ["translatedReports", "Translated reports"],
  ["messages", "Original and translated messages"],
  ["documents", "Documents and Files"],
  ["posts", "Announcements and Posts Records"],
  ["audit", "Activity and Audit Records"],
];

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
  const kind = /APPROVED|COMPLETE|PUBLISHED|ACTIVE/.test(value) ? "ok" : /PENDING|DRAFT|SUBMITTED|UNDER_REVIEW|SCHEDULED/.test(value) ? "warn" : "";
  return `<span class="badge ${kind}">${escapeHtml(value)}</span>`;
}

function pageHead(title, subtitle) {
  return `<div class="page-head"><img class="page-logo" src="./logo.png" alt="GBTF" /><div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div></div>`;
}

function showHome() {
  state.workspace = "";
  $("home").classList.remove("hidden");
  $("workspace").classList.add("hidden");
}

function showWorkspace(workspace) {
  state.workspace = workspace;
  state.page = "overview";
  $("home").classList.add("hidden");
  $("workspace").classList.remove("hidden");
  const items = workspace === "modify" ? modifyNav : dataNav;
  $("side").innerHTML = `<h2>${workspace === "modify" ? "Modify the App" : "Manage User Data"}</h2>${items
    .map(([id, label]) => `<button data-page="${id}">${label}</button>`)
    .join("")}`;
  $("side").querySelectorAll("button").forEach((button) => {
    button.onclick = () => {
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
      link.download = exportPath.split("/").pop() + ".csv";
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
  await api("/admin/data/share", { method: "POST", body: JSON.stringify({ module, id, summary }) });
  if (navigator.share) await navigator.share({ title: "GBTF record", text: summary }).catch(() => undefined);
  else await navigator.clipboard.writeText(summary);
}

async function downloadPdf(path, filename) {
  const response = await fetch(path, { headers: { Authorization: `Bearer ${state.token}` } });
  if (!response.ok) throw new Error("The file could not be downloaded");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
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
          link.download = button.dataset.name;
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
    panel.innerHTML = `${pageHead("Announcements and Posts", "Create, schedule, publish, archive, and delete informational content.")}
      <label>Title <input id="postTitle" /></label>
      <label>Content <textarea id="postBody" rows="5"></textarea></label>
      <label>Type <select id="postType"><option>ANNOUNCEMENT</option><option>NEWS</option><option>POST</option><option>ARTICLE</option><option>VIDEO</option><option>MESSAGE</option><option>LIVESTREAM</option></select></label>
      <label>Home section <select id="postSection"><option>daily</option><option>news</option><option>announcements</option><option>messages</option><option>videos</option><option>articles</option><option>livestreams</option></select></label>
      <label>Category <input id="postCategory" /></label>
      <label>Author <input id="postAuthor" /></label>
      <label>Priority <select id="postPriority"><option>NORMAL</option><option>HIGH</option></select></label>
      <button id="createPost">Save draft</button>
      <button class="danger" id="clearDemo">Remove all DEMO content</button>
      ${data.posts.map((post) => `<article class="card-block"><strong>${escapeHtml(post.title)}</strong> ${badge(post.status)} ${post.isDemo ? badge("DEMO") : ""}
        <p>${escapeHtml(post.category || "")} · ${escapeHtml(post.authorName || "")} · ${escapeHtml(post.priority || "NORMAL")}</p>
        <label>Title <input data-edit-title="${post.id}" value="${escapeHtml(post.title)}" /></label>
        <label>Content <textarea data-edit-body="${post.id}" rows="4">${escapeHtml(post.body)}</textarea></label>
        <div class="actions">
          <button data-save-post="${post.id}">Save changes</button>
          <button data-publish-post="${post.id}">${post.status === "PENDING_REVIEW" ? "Approve" : "Publish"}</button>
          ${post.status === "PENDING_REVIEW" ? `<button class="danger" data-reject-post="${post.id}">Reject</button>` : ""}
          <button class="ghost" data-pin-post="${post.id}">${post.pinned ? "Unpin" : "Pin"}</button>
          <button class="ghost" data-archive-post="${post.id}">Archive</button>
        </div></article>`).join("")}`;
    $("createPost").onclick = async () => {
      await api("/admin/cms/posts", { method: "POST", body: JSON.stringify({ title: $("postTitle").value.trim(), body: $("postBody").value.trim(), contentType: $("postType").value, homeSection: $("postSection").value, category: $("postCategory").value.trim(), authorName: $("postAuthor").value.trim(), priority: $("postPriority").value }) });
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
        if (post?.status === "PENDING_REVIEW") await api(`/admin/cms/posts/${button.dataset.publishPost}/approve`, { method: "POST", body: "{}" });
        else await api(`/admin/cms/posts/${button.dataset.publishPost}`, { method: "PUT", body: JSON.stringify({ status: "PUBLISHED" }) });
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

  if (["publicHome", "publicContent", "languages", "translationSettings", "translationReview", "visibility", "integrations"].includes(state.page)) {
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

  if (state.page === "users") {
    const data = await api(`/admin/data/users?${queryString()}`);
    panel.innerHTML = tableShell("User Management", "Registered GBTF accounts from the live database.", data.total, ["User ID", "Name", "Email", "Phone", "Country", "Role", "Status", "Date Registered", "Actions"], data.records.map((item) => `<tr>
      <td>${escapeHtml(item.id.slice(0, 8))}</td><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.email)}</td><td>${escapeHtml(item.phone)}</td><td>${escapeHtml(item.country)}</td><td>${escapeHtml(item.role)}</td><td>${badge(item.status)}</td><td>${String(item.createdAt).slice(0, 10)}</td>
      <td class="actions"><button data-view-user="${item.id}">View</button><button class="ghost" data-approve-user="${item.id}">Allow post approval</button><button class="ghost" data-share="${item.email}">Share</button><button class="danger" data-delete-user="${item.id}">Delete</button></td></tr>`), `<button id="exportBtn" class="ghost">Export</button>`);
    bindTable(() => loadPage(), "/admin/data/users/export");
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

  if (state.page === "reports" || state.page === "originalReports" || state.page === "translatedReports") {
    const data = await api(`/admin/data/reports?${queryString()}`);
    const title = state.page === "originalReports" ? "Original-language submissions" : state.page === "translatedReports" ? "Translated reports" : "Reports Management";
    panel.innerHTML = tableShell(title, "Open a report to view the English translation or the original submission language.", data.total, ["Report ID", "Report Title", "Submitted By", "Country", "Language", "Translation", "Date Submitted", "Status", "Actions"], data.records.map((item) => `<tr>
      <td>${escapeHtml(item.id.slice(0, 8))}</td><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.submittedBy)}</td><td>${escapeHtml(item.country)}</td><td>${escapeHtml(item.originalLanguage || "en")}</td><td>${badge(item.translationStatus)}</td><td>${String(item.submittedAt).slice(0, 10)}</td><td>${badge(item.status)}</td>
      <td class="actions"><button data-view-report="${item.id}">View</button><button data-pdf="/pdfs/reports/${item.id}">Download</button><button class="ghost" data-review="${item.id}">Approve</button><button class="danger" data-archive-report="${item.id}">Archive</button></td></tr>`), `<input id="languageFilter" placeholder="Language code" value="${escapeHtml(state.query.language || "")}" /><button id="exportBtn" class="ghost">Export</button>`);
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
        const result = await api(`/admin/data/reports/${button.dataset.viewReport}`);
        if (result.imported) {
          const row = data.records.find((item) => item.id === button.dataset.viewReport);
          showImported([row?.title, result.submittedBy].filter(Boolean).join(" · "), result.imported, result.submittedAt);
          return;
        }
        panel.insertAdjacentHTML("beforeend", `<article class="card-block"><p>Original language: <strong>${escapeHtml(result.originalLanguage)}</strong> · ${badge(result.translationStatus)}</p>
          <div class="actions"><button id="viewEnglish">VIEW ENGLISH TRANSLATION</button><button class="ghost" id="viewOriginal">VIEW ORIGINAL LANGUAGE</button></div>
          <pre id="reportView">${escapeHtml(JSON.stringify(result.english, null, 2))}</pre></article>`);
        $("viewEnglish").onclick = () => {
          $("reportView").textContent = JSON.stringify(result.english, null, 2);
        };
        $("viewOriginal").onclick = () => {
          $("reportView").textContent = JSON.stringify(result.original, null, 2);
        };
      };
    });
    panel.querySelectorAll("[data-pdf]").forEach((button) => {
      button.onclick = () => downloadPdf(button.dataset.pdf, "gbtf-report.pdf");
    });
    panel.querySelectorAll("[data-review]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/reports/${button.dataset.review}`, { method: "PUT", body: JSON.stringify({ status: "APPROVED" }) });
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
  if (state.page === "publicHome") {
    const home = await api("/admin/i18n/home");
    const sections = home.sections || [];
    panel.innerHTML = `${pageHead("Public Home Page Manager", "Choose which public sections appear, their order, and whether they are visible.")}
      ${sections.map((section, index) => `<article class="card-block">
        <label>Title <input data-section-title="${index}" value="${escapeHtml(section.title)}" /></label>
        <label>Order <input data-section-order="${index}" type="number" value="${escapeHtml(section.sortOrder)}" /></label>
        <label><input data-section-visible="${index}" type="checkbox" ${section.visible ? "checked" : ""} /> Visible</label>
      </article>`).join("")}
      <button id="saveHome">Save home page</button>`;
    $("saveHome").onclick = async () => {
      const next = sections.map((section, index) => ({
        ...section,
        title: panel.querySelector(`[data-section-title="${index}"]`).value,
        sortOrder: Number(panel.querySelector(`[data-section-order="${index}"]`).value),
        visible: panel.querySelector(`[data-section-visible="${index}"]`).checked,
      }));
      await api("/admin/i18n/home", { method: "PUT", body: JSON.stringify({ ...home, sections: next }) });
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
      <label><input id="autoTranslate" type="checkbox" ${settings.autoTranslate !== false ? "checked" : ""} /> Translate new publications automatically</label>
      <label><input id="reviewBefore" type="checkbox" ${settings.reviewBeforePublish ? "checked" : ""} /> Review translations before publication</label>
      <button id="saveTranslationSettings">Save settings</button>
      <div class="stats">
        <div class="stat"><strong>${stats.stats.usage.requests}</strong>Requests</div>
        <div class="stat"><strong>${stats.stats.usage.characters}</strong>Characters</div>
        <div class="stat"><strong>${stats.stats.usage.failures}</strong>Failures</div>
        <div class="stat"><strong>${stats.stats.usage.estimatedCost}</strong>Estimated cost</div>
      </div>
      <p>Provider: ${escapeHtml(stats.stats.usage.provider)} · Key configured: ${stats.stats.usage.keyConfigured ? "yes" : "no"}</p>`;
    $("saveTranslationSettings").onclick = async () => {
      await api("/admin/i18n/settings", { method: "PUT", body: JSON.stringify({ fallback: $("fallbackLang").value.trim() || "en", autoTranslate: $("autoTranslate").checked, reviewBeforePublish: $("reviewBefore").checked, adminLanguage: "en" }) });
      loadPage();
    };
    return;
  }

  if (state.page === "translationReview") {
    const data = await api("/admin/i18n/translations");
    panel.innerHTML = `${pageHead("Translation Review Centre", "Review machine translations, correct them, and retry failed items. Original text is never overwritten.")}
      ${data.records.map((record) => `<article class="card-block"><strong>${escapeHtml(record.entityType)}</strong> · ${escapeHtml(record.field)} · ${escapeHtml(record.sourceLang)} → ${escapeHtml(record.targetLang)} ${badge(record.status)}
        <p>Original: ${escapeHtml(record.sourceText)}</p>
        <textarea data-translation="${record.id}" rows="3">${escapeHtml(record.translatedText || "")}</textarea>
        <div class="actions"><button data-save-translation="${record.id}">Save correction</button><button class="ghost" data-retry-translation="${record.id}">Retry</button></div></article>`).join("") || "<p>No translations yet.</p>"}`;
    panel.querySelectorAll("[data-save-translation]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/i18n/translations/${button.dataset.saveTranslation}`, { method: "PUT", body: JSON.stringify({ translatedText: panel.querySelector(`[data-translation="${button.dataset.saveTranslation}"]`).value, reviewed: true }) });
        loadPage();
      };
    });
    panel.querySelectorAll("[data-retry-translation]").forEach((button) => {
      button.onclick = async () => {
        await api(`/admin/i18n/translations/${button.dataset.retryTranslation}/retry`, { method: "POST", body: "{}" });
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
      <label>Social links JSON <textarea id="socialJson" rows="6">${escapeHtml(JSON.stringify(home.social || [], null, 2))}</textarea></label>
      <button id="saveIntegrations">Save links</button>`;
    $("saveIntegrations").onclick = async () => {
      await api("/admin/i18n/home", { method: "PUT", body: JSON.stringify({ ...home, website: $("websiteUrl").value.trim(), social: JSON.parse($("socialJson").value || "[]") }) });
      loadPage();
    };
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
