/* The one export dialog (decision 0022): open CSV, any data set, any rows and columns, selectively or completely.
   Entry points: the Data tab of Settings, the tables of wallets, profiles, exchanges, projects, runs, plugins and the log.
   The dialog lists the data sets on the left (a tick each) and the columns of the focused set on the right with a preview; a secret column is
   off by default and gated by the master password and a typed word. Where to save is NOT drawn: the system window asks (a folder for several
   sets). The live state stays in the DOM (no re-render), like the other forms. */
(function () {
  var O = window.OBSYD, u = O.ui, f = O.format, X = O.exp, T = O.tx, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var WORD = function () { return t("wl.exp.keys.word"); };
  var title = function (id) { return t("ex2.ds." + id); };
  var N = function (n) { return f.number(n); };

  /* what the dialog shows for a state: ticked sets, columns per set, the focused set, the gate, the typed values, or the result */
  function spec(c, o) {
    var cols = {}, sets = o.sets || [];
    X.sets.forEach(function (s) {
      var base = o.cols && o.cols[s.id] ? o.cols[s.id] : X.defaults(s.id);
      cols[s.id] = o.keys && sets.indexOf(s.id) >= 0 ? base.concat(X.secretCols(s.id).filter(function (k) { return base.indexOf(k) < 0; })) : base;
    });
    return { prefix: o.prefix, sets: sets, cols: cols, focus: o.focus || sets[0] || "wallets", keys: !!o.keys, typed: !!o.typed, done: !!o.done, c: c };
  }
  var order = function (id, cols) { return X.byId[id].cols.filter(function (col) { return cols.indexOf(col.k) >= 0; }).map(function (col) { return col.k; }); };

  /* ---------- the result ---------- */
  function result(sp) {
    var multi = sp.sets.length > 1, rows = 0, secret = 0, files = [];
    sp.sets.forEach(function (id) { rows += X.total(id, sp.c); files.push(X.byId[id].file); X.secretCols(id).forEach(function (k) { if (sp.cols[id].indexOf(k) >= 0) { secret++; } }); });
    var one = sp.sets[0], where = multi ? X.dir + "/" + X.folder + "/" : X.dir + "/" + X.byId[one].file;
    var rowsList = multi
      ? [[t("ex2.done.where"), esc(where), "addr"], [t("ex2.done.sets"), esc(N(sp.sets.length))], [t("ex2.done.rows"), esc(N(rows))]]
      : [[t("ex2.done.where"), esc(where), "addr"], [t("ex2.done.sets"), esc(title(one))], [t("ex2.done.rows"), esc(N(rows))], [t("ex2.done.cols"), esc(order(one, sp.cols[one]).join(", ")), "addr"]];
    return u.dialog({ icon: "check", title: t("ex2.done.title"), body: "", content: u.sumbox(rowsList) + (multi ? '<div class="field"><span class="field__label">' + t("ex2.done.files") + '</span><ul class="xp__files mono">' + files.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul></div>" : "") + (secret ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(t("ex2.done.secrets")) + "</p></div>" : ""),
      footer: u.btn({ kind: "primary", text: t("wl.exp.done.close"), close: true }) });
  }

  /* ---------- the form ---------- */
  function scopeText(s, c) {
    if (s.id === "wallets" || s.id === "profiles") {
      var own = c.screen === s.id, r = s.rows(own ? c : Object.assign({}, c, { sel: null })), key = (s.id === "wallets" ? "wl" : "pr") + ".exp.scope." + (r.all ? "all" : "sel");
      return O.plural(key, r.list.length);
    }
    return O.plural("ex2.scope.rows", X.total(s.id, c));
  }
  function periodField(id) {
    return '<div class="field"><label class="field__label" for="xp-per-' + id + '">' + t("lg.exp.period") + '</label><div class="select-wrap"><select class="input" id="xp-per-' + id + '">' + ["p24", "p7", "p30", "pall"].map(function (p, i) { return "<option" + (i === 1 ? " selected" : "") + ">" + esc(t("lg.exp." + p)) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>";
  }
  function colCheck(s, col, on) {
    var id = "xc-" + s.id + "-" + col.k;
    return '<label class="check xp__col"><input type="checkbox" id="' + id + '" data-set="' + s.id + '" data-col="' + col.k + '"' + (col.s ? " data-secret" : "") + (on ? " checked" : "") + '><span class="check__box">' + u.ic("check") + "</span><span>" + esc(t("ex2.col." + col.k)) + "</span>" + (col.s ? '<span class="xp__lock">' + u.ic("lock", "icon--sm") + '<span class="sr-only">' + esc(t("ex2.secret.tag")) + "</span></span>" : "") + "</label>";
  }
  function panel(s, sp) {
    var on = sp.cols[s.id], allOn = s.cols.every(function (col) { return on.indexOf(col.k) >= 0; });
    return '<section class="xp__panel" data-panel="' + s.id + '"' + (sp.focus === s.id ? "" : " hidden") + '><header class="xp__phead"><h3 class="sec__title">' + esc(title(s.id)) + '</h3><p class="muted">' + esc(t("ex2.ds." + s.id + ".note")) + "</p></header>" +
      '<dl class="kv"><div><dt>' + t("wl.exp.scope") + "</dt><dd>" + esc(scopeText(s, sp.c)) + "</dd></div></dl>" + (s.period ? periodField(s.id) : "") +
      '<div class="field"><span class="field__label">' + t("ex2.cols") + "</span>" + u.check({ id: "xca-" + s.id, label: t("ex2.cols.all"), checked: allOn, attrs: 'data-cols-all="' + s.id + '"' }) + '<div class="checks xp__cols">' + s.cols.map(function (col) { return colCheck(s, col, on.indexOf(col.k) >= 0); }).join("") + "</div></div>" +
      '<div class="field"><span class="field__label">' + t("wl.exp.preview") + '</span><div class="csvprev" id="xp-prev-' + s.id + '"></div></div></section>';
  }
  function listItem(s, sp, c) {
    var on = sp.sets.indexOf(s.id) >= 0;
    return '<li class="xp__item"><label class="check check--bare"><input type="checkbox" data-set-on="' + s.id + '" aria-label="' + esc(title(s.id)) + '"' + (on ? " checked" : "") + '><span class="check__box">' + u.ic("check") + '</span></label>' +
      '<button type="button" class="xp__name" data-focus="' + s.id + '" aria-pressed="' + (sp.focus === s.id) + '"><span class="ellipsis">' + esc(title(s.id)) + '</span><span class="muted xp__n">' + esc(N(X.total(s.id, c))) + "</span></button></li>";
  }
  /* the data the live code needs: header, flags and sample cells of every set (a secret cell is never filled) */
  function payload(c) {
    var out = {};
    X.sets.forEach(function (s) {
      var sm = X.sample(s.id, c);
      out[s.id] = { cols: s.cols.map(function (col) { return { k: col.k, s: col.s ? 1 : 0, m: col.m ? 1 : 0 }; }), rows: sm.rows, total: X.total(s.id, c), file: s.file };
    });
    return out;
  }
  function form(sp) {
    var c = sp.c, word = WORD();
    var warn = '<div class="banner" id="ex-warn" hidden>' + u.ic("alert") + '<p class="banner__text">' + esc(t("ex2.warn")) + "</p></div>";
    var gate = '<div class="exgate" id="ex-gate" hidden>' +
      u.field({ id: "ex-pw", label: t("access.unlock.field"), type: "password", toggle: true, hint: t("ex2.pw.hint"), value: sp.typed ? "harbor-lamp-4821" : "" }) +
      u.field({ id: "ex-word", label: t("wl.exp.keys.prompt", { word: word }), mono: true, placeholder: word, value: sp.typed ? word : "" }) + "</div>";
    var list = '<div class="xp__list"><div class="xp__listhead">' + u.check({ id: "xp-all", label: t("ex2.sets.all"), checked: sp.sets.length === X.sets.length, attrs: "data-set-all" }) + '</div><ul class="xp__sets" aria-label="' + esc(t("ex2.sets")) + '">' + X.sets.map(function (s) { return listItem(s, sp, c); }).join("") + "</ul>" +
      '<div class="xp__listfoot">' + u.check({ id: "xp-sec", label: t("ex2.secret.all"), checked: false, attrs: "data-secrets-all" }) + "</div>" + gate + "</div>";
    var panels = '<div class="xp__panels">' + X.sets.map(function (s) { return panel(s, sp); }).join("") + "</div>";
    return '<div class="form xp" data-export data-prefix="' + sp.prefix + '" data-word="' + esc(word) + '" data-folder="' + X.folder + '" data-ds="' + esc(JSON.stringify(payload(c))) + '">' + warn + '<div class="xp__grid">' + list + panels + "</div>" +
      '<p class="xp__sum" id="xp-sum" role="status"></p><p class="muted xp__place">' + u.ic("folder", "icon--sm") + '<span id="xp-place"></span></p></div>';
  }
  function dialogOf(sp) {
    var go = sp.prefix + (sp.keys ? "-done-keys" : "-done");
    return u.dialog({ xl: true, tall: true, icon: "download", title: t("ex2.title"), body: t("ex2.note"), content: form(sp),
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "ex-go", kind: "primary", text: t("wl.exp.action"), disabled: true, overlay: go }) });
  }

  /* ---------- the live state: previews, gate, summary, place, button ---------- */
  /* the header line exactly as the file has it, then the first sample row as "column: value" (a table would run past the box); a secret is a placeholder */
  function preview(d, cols) {
    var use = d.cols.filter(function (col) { return cols.indexOf(col.k) >= 0; });
    if (!use.length) { return '<p class="muted xp__none">' + esc(t("ex2.cols.none")) + "</p>"; }
    var r = d.rows[0] || {};
    return '<p class="csvprev__head mono">' + esc(use.map(function (col) { return col.k; }).join(",")) + '</p><dl class="csvprev__rec">' + use.map(function (col) {
      var v = col.s ? '<dd class="muted">' + esc(t("wl.exp.preview.key")) + "</dd>" : '<dd><pre class="csvcell">' + esc(r[col.k] == null ? "" : r[col.k]) + "</pre></dd>";
      return '<div><dt class="mono">' + col.k + "</dt>" + v + "</div>";
    }).join("") + "</dl>";
  }
  O.tx.exportLive = function () {
    var root = document.querySelector("[data-export]");
    if (!root) { return; }
    var ds = JSON.parse(root.getAttribute("data-ds")), q = function (s) { return [].slice.call(root.querySelectorAll(s)); };
    var on = q("[data-set-on]:checked").map(function (a) { return a.getAttribute("data-set-on"); });
    var colsOf = function (id) { return q('[data-set="' + id + '"][data-col]:checked').map(function (x) { return x.getAttribute("data-col"); }); };
    var rows = 0, ncols = 0, secrets = 0;
    on.forEach(function (id) { var cs = colsOf(id); ncols += cs.length; rows += ds[id].total; ds[id].cols.forEach(function (col) { if (col.s && cs.indexOf(col.k) >= 0) { secrets++; } }); });
    Object.keys(ds).forEach(function (id) {
      var el = root.querySelector("#xp-prev-" + id), cs = colsOf(id);
      if (el) { el.innerHTML = preview(ds[id], cs); }
      var all = root.querySelector('[data-cols-all="' + id + '"]'); if (all) { all.checked = cs.length === ds[id].cols.length; }
    });
    var allSets = root.querySelector("[data-set-all]"); if (allSets) { allSets.checked = on.length === Object.keys(ds).length; }
    var anySecretSet = on.some(function (id) { return ds[id].cols.some(function (col) { return col.s; }); });
    var secAll = root.querySelector("[data-secrets-all]");
    if (secAll) { secAll.disabled = !anySecretSet; secAll.checked = anySecretSet && on.every(function (id) { return ds[id].cols.every(function (col) { return !col.s || colsOf(id).indexOf(col.k) >= 0; }); }); }
    root.querySelector("#ex-gate").hidden = !secrets; root.querySelector("#ex-warn").hidden = !secrets;
    root.querySelector("#xp-sum").textContent = on.length ? O.plural("ex2.sum.sets", on.length) + " · " + O.plural("ex2.sum.rows", rows) + (secrets ? " · " + O.plural("ex2.sum.secret", secrets) : "") : t("ex2.sum.none");
    root.querySelector("#xp-place").textContent = on.length > 1 ? t("ex2.place.folder", { folder: root.getAttribute("data-folder") || "obsyd-export-2026-11-13" }) : t("ex2.place.file", { file: on.length ? ds[on[0]].file : ds[Object.keys(ds)[0]].file });
    var pw = document.getElementById("ex-pw"), word = document.getElementById("ex-word"), go = document.getElementById("ex-go");
    go.disabled = !on.length || !ncols || (secrets > 0 && (!pw.value || word.value !== root.getAttribute("data-word")));
    var pre = root.getAttribute("data-prefix");
    go.setAttribute("data-overlay", pre + (secrets ? "-done-keys" : "-done"));
  };
  function focusSet(id) {
    var root = document.querySelector("[data-export]");
    if (!root) { return; }
    [].forEach.call(root.querySelectorAll("[data-panel]"), function (p) { p.hidden = p.getAttribute("data-panel") !== id; });
    [].forEach.call(root.querySelectorAll("[data-focus]"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-focus") === id)); });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-focus]");
    if (b) { focusSet(b.getAttribute("data-focus")); }
  });
  document.addEventListener("change", function (e) {
    var el = e.target, root = el.closest && el.closest("[data-export]");
    if (!root) { return; }
    var q = function (s) { return [].slice.call(root.querySelectorAll(s)); };
    if (el.hasAttribute("data-set-all")) { q("[data-set-on]").forEach(function (x) { x.checked = el.checked; }); }
    if (el.hasAttribute("data-set-on") && el.checked) { focusSet(el.getAttribute("data-set-on")); }
    if (el.hasAttribute("data-cols-all")) { q('[data-set="' + el.getAttribute("data-cols-all") + '"][data-col]').forEach(function (x) { x.checked = el.checked; }); }
    if (el.hasAttribute("data-secrets-all")) {
      q("[data-set-on]:checked").forEach(function (s) { q('[data-set="' + s.getAttribute("data-set-on") + '"][data-secret]').forEach(function (x) { x.checked = el.checked; }); });
    }
    O.tx.exportLive();
  });
  document.addEventListener("input", function (e) {
    var el = e.target; /* a checkbox is handled on change (its input event fires before the change, with the old group state) */
    if (el.type !== "checkbox" && el.closest && el.closest("[data-export]")) { O.tx.exportLive(); }
  });
  O.afterRender = (O.afterRender || []).concat([function () { O.tx.exportLive(); }]);

  /* ---------- overlays ---------- */
  var ALL = X.sets.map(function (s) { return s.id; });
  var SECRET_SETS = X.sets.filter(function (s) { return s.cols.some(function (col) { return col.s; }); }).map(function (s) { return s.id; });
  function family(prefix, pick, extra) {
    var base = function (c) { return Object.assign({ prefix: prefix }, pick(c)); };
    O.overlays[prefix] = function (c) { return dialogOf(spec(c, base(c))); };
    O.overlays[prefix + "-keys"] = function (c) { return dialogOf(spec(c, Object.assign(base(c), { keys: true }))); };
    O.overlays[prefix + "-keys-ready"] = function (c) { return dialogOf(spec(c, Object.assign(base(c), { keys: true, typed: true }))); };
    O.overlays[prefix + "-done"] = function (c) { return result(spec(c, base(c))); };
    O.overlays[prefix + "-done-keys"] = function (c) { return result(spec(c, Object.assign(base(c), { keys: true }))); };
    if (extra) { extra(prefix); }
  }
  /* tables: the set the table shows is ticked, the rest of the list is one tick away */
  family("export", function () { return { sets: ["wallets"], focus: "wallets" }; });
  family("profile-export", function () { return { sets: ["profiles"], focus: "profiles" }; });
  family("exchange-export", function (c) { var id = { balances: "exchange_balances", addresses: "exchange_addresses" }[c.tab] || "exchanges"; return { sets: [id], focus: id }; });
  family("project-export", function (c) { var id = c.screen === "projects" ? "projects" : ({ volume: "project_volume", notes: "projects" }[c.tab] || "project_tasks"); return { sets: [id], focus: id }; });
  family("run-export", function () { return { sets: ["runs"], focus: "runs" }; });
  family("plugin-export", function () { return { sets: ["plugins"], focus: "plugins" }; });
  family("log-export", function () { return { sets: ["run_events"], focus: "run_events" }; });
  family("log-export-audit", function () { return { sets: ["audit"], focus: "audit" }; });
  /* the Data tab: nothing ticked, everything, a hand-picked choice, everything with the secret columns, and the results (a folder) */
  family("data-export", function () { return { sets: [], focus: "wallets" }; });
  O.overlays["data-export-all"] = function (c) { return dialogOf(spec(c, { prefix: "data-export", sets: ALL, focus: "wallets" })); };
  O.overlays["data-export-select"] = function (c) { return dialogOf(spec(c, { prefix: "data-export", sets: ["wallets", "transactions", "run_events"], focus: "transactions", cols: { transactions: ["wallet", "hash", "token", "amount", "status", "time"] } })); };
  O.overlays["data-export-keys"] = function (c) { return dialogOf(spec(c, { prefix: "data-export", sets: SECRET_SETS, focus: "profiles", keys: true })); };
  O.overlays["data-export-keys-ready"] = function (c) { return dialogOf(spec(c, { prefix: "data-export", sets: SECRET_SETS, focus: "profiles", keys: true, typed: true })); };
  O.overlays["data-export-done"] = function (c) { return result(spec(c, { prefix: "data-export", sets: ALL })); };
  O.overlays["data-export-done-keys"] = function (c) { return result(spec(c, { prefix: "data-export", sets: SECRET_SETS, keys: true })); };
})();
