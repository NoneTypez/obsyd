/* Module 7: plugins (PL-01…PL-04). List with an exchange-adapters tab, plugin card, install flow, enable/disable and delete.
   A plugin never sees keys or secrets (ADR 0005, 0015); the card says so and lists exactly what the plugin asks the host for. */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var FILTERS = ["all", "on", "off"], REQ_ICON = { network: "wifi", browser: "layout", signing: "edit", exchange: "exchanges" };
  var short = function (h) { return h.slice(0, 8) + "…" + h.slice(-4); };
  var skel = function (n) { var r = ""; for (var i = 0; i < n; i++) { r += '<div class="skelrow"><span class="skeleton" style="--sk:34%"></span><span class="skeleton" style="--sk:14%"></span><span class="skeleton" style="--sk:20%"></span><span class="skeleton" style="--sk:12%"></span><span class="skeleton" style="--sk:10%"></span></div>'; } return r; };
  var errorBox = function (title, text) { return '<div class="empty empty--page">' + u.ic("alert") + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>"; };
  var emptyBox = function (icon, title, text, action) { return '<div class="empty empty--page">' + u.ic(icon) + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + (action || "") + "</div>"; };
  var foot = function (ok, kind, extra) { return u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn(Object.assign({ kind: kind || "primary", text: ok }, extra || {})); };
  var dlg = function (o) { return u.dialog(o); };
  var search = function () { return '<div class="input-wrap pr__search">' + u.ic("search", "icon--sm") + '<input class="input input--search" type="search" placeholder="' + esc(t("pl.search")) + '" aria-label="' + esc(t("pl.search")) + '"></div>'; };
  var statusPill = function (on) { return u.pill(on ? "done" : "", t(on ? "pl.status.on" : "pl.status.off"), on ? "check" : "stop"); };
  var find = function (id, state) { var src = D.plugins[state === "long" ? "long" : "normal"]; return src.filter(function (p) { return p.id === id; })[0] || src[6]; };
  var usedText = function (p) { return p.used.length ? O.plural("pl.used.count", p.used.length) : t("pl.used.none"); };
  /* run status → word + icon (same set as the runs module) and the run-card state it opens */
  var RUN = { running: ["run", "refresh"], paused: ["", "pause"], stopped: ["stopped", "stop"], limit: ["stopped", "alert"], done: ["done", "check"], doneErr: ["stopped", "alert"], failed: ["failed", "alert"] };
  var CARD = { running: "running", paused: "paused", stopped: "stopped-user", limit: "stopped-limit", done: "done", doneErr: "done-errors", failed: "failed" };
  var runPill = function (s) { return u.pill(RUN[s][0], t("rn.status." + s), RUN[s][1]); };
  var projPill = function (s) { return u.pill(s === "claim" ? "done" : (s === "active" ? "run" : ""), s === "ended" ? t("pj.status.ended") : t("dash.status." + s)); };

  /* the switch always carries its state as a word; turning off asks, turning on is a toast */
  function sw(p, kind) {
    var on = p.enabled, label = t(on ? "pl.switch.disable" : "pl.switch.enable", { name: p.name });
    return '<button type="button" class="switch" role="switch" aria-checked="' + on + '" aria-label="' + esc(label) + '" data-overlay="' + (on ? (kind === "adapter" ? "adapter-off" : "plugin-off") : (kind === "adapter" ? "adapter-enabled" : "plugin-enabled")) + '" data-target="' + p.id + '"><span class="switch__track"><span class="switch__thumb"></span></span><span class="switch__text">' + t(on ? "pl.status.on" : "pl.status.off") + "</span></button>";
  }
  var menuBtn = function (id, kind) { return u.btn({ id: (kind === "adapter" ? "adrow-" : "plrow-") + id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: kind === "adapter" ? "adapter-menu" : "plugin-menu", target: id }); };

  /* ---------- PL-01: list ---------- */
  function plRow(p) {
    return '<tr data-row><td><button type="button" class="rowlink pl__name" data-go="screen=plugin&target=' + p.id + '"><span class="ellipsis">' + esc(p.name) + '</span><span class="muted ellipsis pl__desc">' + esc(p.desc) + '</span></button></td><td><span class="mono ellipsis">v' + esc(p.version) + '</span></td><td><span class="mono muted">' + short(p.hash) + '</span></td><td class="' + (p.used.length ? "" : "muted") + '"><span class="ellipsis">' + esc(usedText(p)) + "</span></td><td>" + sw(p, "plugin") + '</td><td class="right">' + menuBtn(p.id, "plugin") + "</td></tr>";
  }
  function adRow(a) {
    return '<tr data-row><td><span class="pl__name pl__name--static"><span class="ellipsis">' + esc(a.name) + '</span><span class="muted ellipsis pl__desc">' + esc(a.desc) + '</span></span></td><td><span class="mono">v' + esc(a.version) + '</span></td><td><span class="mono muted">' + short(a.hash) + "</span></td><td>" + u.pill("done", t("pl.ad.test.passed", { date: f.date(a.testIso) }), "check") + "</td><td>" + sw(a, "adapter") + '</td><td class="right">' + menuBtn(a.id, "adapter") + "</td></tr>";
  }
  var cols = function (c2) { return "<colgroup>" + c2.map(function (w) { return '<col style="width:' + w + '">'; }).join("") + "</colgroup>"; };
  var th = function (keys) { return "<thead><tr>" + keys.map(function (k) { return k ? "<th>" + t(k) + "</th>" : '<th class="col-menu"></th>'; }).join("") + "</tr></thead>"; };

  O.screens.plugins = function (c) {
    var tab = c.tab === "adapters" ? "adapters" : "plugins", st = c.state, filter = FILTERS.indexOf(c.group) >= 0 ? c.group : "all";
    var src = D.plugins[st === "long" ? "long" : "normal"];
    var list = filter === "all" ? src : src.filter(function (p) { return (filter === "on") === p.enabled; }), body = "", lead = "";
    if (st === "loading") { body = skel(8); }
    else if (st === "error") { body = tab === "plugins" ? errorBox("pl.error.title", "pl.error.text") : errorBox("pl.ad.error.title", "pl.ad.error.text"); }
    else if (st === "empty") {
      body = tab === "plugins"
        ? emptyBox("plugins", "pl.empty.title", "pl.empty.text", u.btn({ kind: "primary", icon: "plus", text: t("pl.install"), overlay: "plugin-install" }))
        : emptyBox("exchanges", "pl.ad.empty.title", "pl.ad.empty.text", u.btn({ kind: "primary", icon: "plus", text: t("pl.installAdapter"), overlay: "adapter-install" }));
    } else if (tab === "plugins" && !list.length) { body = '<div class="empty empty--page">' + u.ic("plugins") + '<p class="muted">' + t("pl.empty.filter") + "</p></div>"; }
    else if (tab === "plugins") {
      body = '<table class="tbl tbl--rows tbl--fixed pl__tbl">' + cols(["38%", "11%", "13%", "14%", "16%", "var(--control-height)"]) + th(["pl.col.plugin", "pl.col.version", "pl.col.hash", "pl.col.used", "pl.col.enabled", ""]) + "<tbody>" + list.map(plRow).join("") + "</tbody></table>";
    } else {
      lead = '<p class="muted pl__lead">' + t("pl.ad.lead") + "</p>";
      body = '<table class="tbl tbl--rows tbl--fixed pl__tbl">' + cols(["34%", "10%", "13%", "20%", "16%", "var(--control-height)"]) + th(["pl.col.adapter", "pl.col.version", "pl.col.hash", "pl.col.test", "pl.col.enabled", ""]) + "<tbody>" + D.pluginAdapters.map(adRow).join("") + "</tbody></table>";
    }
    var bare = st === "empty" || st === "error";
    var tabs = '<div class="tabs" role="tablist">' + ["plugins", "adapters"].map(function (k) {
      var n = k === "plugins" ? D.plugins.normal.length : D.pluginAdapters.length;
      return '<button type="button" role="tab" class="tabs__tab" data-param="tab=' + k + '&group=all" aria-selected="' + (tab === k) + '">' + t("pl.tab." + k) + ' <span class="muted pl__count">' + (st === "empty" ? 0 : n) + "</span></button>";
    }).join("") + "</div>";
    var tools = tab === "plugins" && !bare ? search() + '<div class="seg" role="group" aria-label="' + esc(t("pl.filter.label")) + '">' + FILTERS.map(function (s) { return '<button type="button" class="seg__btn" data-param="group=' + s + '"' + (filter === s ? ' aria-pressed="true"' : "") + ">" + t("pl.filter." + s) + "</button>"; }).join("") + "</div>" : "";
    var action = tab === "plugins" ? u.btn({ kind: "primary", icon: "plus", text: t("pl.install"), overlay: "plugin-install" }) : u.btn({ kind: "primary", icon: "plus", text: t("pl.installAdapter"), overlay: "adapter-install" });
    return { layout: "app", nav: "plugins", title: "shell.nav.plugins", actions: u.btn({ icon: "download", text: t("ex2.btn"), overlay: "plugin-export" }) + action,
      body: '<section class="card pr__main"><div class="pr__toolbar pl__bar">' + tabs + '<div class="row-actions">' + tools + '</div></div><div class="card__scroll pr__table pl__list">' + lead + body + "</div></section>" };
  };

  /* ---------- PL-02: plugin card ---------- */
  function reqRows(p) {
    var all = p.exchange ? ["network", "exchange"] : ["network", "browser", "signing"];
    return '<ul class="pl__reqs">' + all.map(function (k) {
      var yes = p.requests.indexOf(k) >= 0;
      return '<li class="pl__req' + (yes ? "" : " pl__req--off") + '"><span class="pl__reqico">' + u.ic(REQ_ICON[k]) + '</span><div class="pl__reqtext"><p class="pl__reqname">' + t("pl.req." + k) + '</p><p class="muted">' + t("pl.req." + k + ".text") + "</p></div>" + u.pill(yes ? "run" : "", t(yes ? "pl.req.yes" : "pl.req.no"), yes ? "check" : "") + "</li>";
    }).join("") + "</ul>";
  }
  function manifest(p) {
    var rows = [["id", p.name], ["version", p.version], ["description", p.desc], ["entry", p.entry], ["requests", p.requests.join(", ")], ["hash", p.hash]];
    return '<dl class="pl__man">' + rows.map(function (r) { return '<div><dt class="mono muted">' + r[0] + '</dt><dd class="mono' + (r[0] === "hash" ? " pl__hash" : "") + '">' + esc(r[1]) + "</dd></div>"; }).join("") + "</dl>";
  }
  function usedTable(p) {
    if (!p.used.length) { return '<div class="empty empty--inline">' + u.ic("projects") + '<p class="muted">' + t("pl.used.empty") + "</p></div>"; }
    return '<table class="tbl tbl--rows tbl--fixed pl__mini">' + cols(["42%", "36%", "22%"]) + th(["pl.used.col.project", "pl.used.col.task", "pl.used.col.status"]) + "<tbody>" + p.used.map(function (x) {
      return '<tr data-row><td><button type="button" class="rowlink" data-go="screen=project"><span class="ellipsis">' + esc(x.name) + '</span></button></td><td><span class="ellipsis muted">' + (x.tasks.length ? esc(x.tasks.join(", ")) : "—") + "</span></td><td>" + projPill(x.status) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function runsTable(p) {
    var runs = D.runList.active.concat(D.runList.normal).filter(function (r) { return r.plugin === p.id; }).sort(function (a, b) { return b.startIso.localeCompare(a.startIso); }).slice(0, 5);
    if (!runs.length) { return '<div class="empty empty--inline">' + u.ic("runs") + '<p class="muted">' + t("pl.runs.empty") + "</p></div>"; }
    return '<table class="tbl tbl--rows tbl--fixed pl__mini">' + cols(["40%", "36%", "24%"]) + th(["pl.runs.col.run", "pl.runs.col.status", "pl.runs.col.actions"]) + "<tbody>" + runs.map(function (r) {
      return '<tr data-row><td><button type="button" class="rowlink pl__name" data-go="screen=run&state=' + CARD[r.status] + '"><span class="ellipsis">' + esc(r.project) + '</span><span class="muted pl__desc"><span>' + esc(f.date(r.startIso)) + "</span> <span>" + esc(f.time(r.startIso)) + "</span></span></button></td><td>" + runPill(r.status) + '</td><td class="muted"><span class="ellipsis">' + esc(t("pl.runs.of", { done: f.number(r.done), total: f.number(r.total) })) + "</span></td></tr>";
    }).join("") + "</tbody></table>";
  }
  var panel = function (title, body, extra, cls) { return '<section class="card pl__panel' + (cls ? " " + cls : "") + '"><header class="pl__phead"><h2 class="card__title">' + t(title) + "</h2>" + (extra || "") + '</header><div class="card__scroll pl__pbody">' + body + "</div></section>"; };
  var stat = function (k, v) { return '<div class="pf__stat"><span class="muted">' + t(k) + "</span>" + v + "</div>"; };

  O.screens.plugin = function (c) {
    var st = c.state, p = find(c.target || "claim", st);
    var back = u.btn({ kind: "ghost", size: "sm", icon: "arrow-left", text: t("pl.back"), go: "screen=plugins" });
    if (st === "error") {
      return { layout: "app", nav: "plugins", titleText: p.name, crumb: back, body: '<section class="card pr__main">' + errorBox("pl.error.card.title", "pl.error.card.text") + "</section>" };
    }
    var actions = (p.enabled ? u.btn({ icon: "stop", text: t("pl.card.disable"), overlay: "plugin-off", target: p.id }) : u.btn({ kind: "primary", icon: "check", text: t("pl.card.enable"), overlay: "plugin-enabled", target: p.id })) +
      u.btn({ kind: "ghost", iconOnly: true, icon: "trash", aria: t("pl.card.delete"), overlay: "plugin-delete", target: p.id });
    if (st === "loading") {
      var sk = '<div class="pl__sk">' + skel(3) + "</div>";
      return { layout: "app", nav: "plugins", titleText: p.name, crumb: back, actions: actions,
        body: '<div class="pl__grid"><section class="card pl__sum">' + sk + '</section><div class="pl__col">' + panel("pl.req.title", sk) + panel("pl.man.title", sk) + '</div><div class="pl__col">' + panel("pl.used.title", sk) + panel("pl.runs.title", sk) + "</div></div>" };
    }
    var sum = stat("pl.sum.version", '<strong class="pf__big mono">v' + esc(p.version) + "</strong>") + stat("pl.sum.status", "<span>" + statusPill(p.enabled) + "</span>") +
      stat("pl.sum.hash", '<span class="cell pl__hashrow"><span class="mono">' + short(p.hash) + "</span>" + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "copy", aria: t("pl.sum.copy") }) + "</span>") +
      stat("pl.sum.installed", "<strong>" + esc(f.date(p.installed)) + "</strong>") + stat("pl.sum.used", "<strong>" + esc(usedText(p)) + "</strong>");
    var safe = '<div class="banner banner--ok pl__safe">' + u.ic("shield") + '<div class="banner__text"><p><b>' + t("pl.req.safe.title") + "</b></p><p>" + t("pl.req.safe.text") + "</p></div></div>";
    var allRuns = u.btn({ kind: "ghost", size: "sm", text: t("pl.runs.all"), go: "screen=runs" });
    return { layout: "app", nav: "plugins", titleText: p.name, crumb: back, actions: actions,
      body: '<div class="pl__grid"><section class="card pl__sum"><div class="pf__sum pl__sumrow">' + sum + "</div></section>" +
        '<div class="pl__col">' + panel("pl.req.title", safe + reqRows(p), "", "pl__panel--fit") + panel("pl.man.title", manifest(p)) + '</div><div class="pl__col">' + panel("pl.used.title", usedTable(p)) + panel("pl.runs.title", runsTable(p), allRuns) + "</div></div>" };
  };

  /* ---------- menus ---------- */
  var menu = function (anchor, items) {
    return '<div class="menu" role="menu" data-opening data-anchor="' + anchor + '" data-place="bottom-end">' + items.map(function (m) {
      if (m === "sep") { return '<div class="menu__sep"></div>'; }
      return '<button type="button" class="menu__item' + (m[3] ? " menu__item--danger" : "") + '" role="menuitem"' + (m[2] ? ' data-overlay="' + m[2] + '"' : "") + (m[4] ? ' data-go="' + m[4] + '"' : "") + ">" + u.ic(m[1], "icon--sm") + "<span>" + t(m[0]) + "</span></button>";
    }).join("") + "</div>";
  };
  O.overlays["plugin-menu"] = function (c) {
    var p = find(c.target || "mint", "normal");
    return menu("plrow-" + p.id, [["pl.menu.open", "plugins", "", false, "screen=plugin&target=" + p.id], p.enabled ? ["pl.menu.disable", "stop", "plugin-off"] : ["pl.menu.enable", "check", "plugin-enabled"], "sep", ["pl.menu.delete", "trash", "plugin-delete", true]]);
  };
  O.overlays["adapter-menu"] = function (c) {
    var a = D.pluginAdapters[0];
    return menu("adrow-" + (c.target || a.id), [a.enabled ? ["pl.menu.disable", "stop", "adapter-off"] : ["pl.menu.enable", "check", "adapter-enabled"], "sep", ["pl.menu.delete", "trash", "adapter-delete", true]]);
  };

  /* ---------- PL-04: disable, enable, delete ---------- */
  O.overlays["plugin-off"] = function (c) {
    var p = find(c.target || "mint", "normal");
    return dlg({ icon: "stop", title: t("pl.off.title", { name: p.name }), body: p.used.length ? O.plural("pl.off.body", p.used.length) : t("pl.off.none"), footer: foot(t("pl.off.action"), "primary", { close: true }) });
  };
  O.overlays["plugin-enabled"] = function (c) {
    var p = find(c.target || "probe", "normal");
    return '<div class="toasts">' + u.toast("success", t("pl.toast.on.title", { name: p.name }), t("pl.toast.on.text"), "check") + "</div>";
  };
  O.overlays["plugin-delete"] = function (c) {
    var p = find(c.target || "mint", "normal");
    return dlg({ danger: true, icon: "trash", title: t("pl.del.title", { name: p.name }), body: p.used.length ? O.plural("pl.del.body", p.used.length) : t("pl.del.none"), footer: foot(t("pl.del.action"), "danger", { close: true }) });
  };
  O.overlays["adapter-off"] = function () {
    var a = D.pluginAdapters[0];
    return dlg({ icon: "stop", title: t("pl.off.title", { name: a.name }), body: t("pl.ad.off.body"), footer: foot(t("pl.off.action"), "primary", { close: true }) });
  };
  O.overlays["adapter-enabled"] = function () {
    var a = D.pluginAdapters[0];
    return '<div class="toasts">' + u.toast("success", t("pl.toast.on.title", { name: a.name }), t("pl.toast.on.text"), "check") + "</div>";
  };
  O.overlays["adapter-delete"] = function () {
    var a = D.pluginAdapters[0];
    return dlg({ danger: true, icon: "trash", title: t("pl.ad.del.title", { name: a.name }), body: t("pl.ad.del.body"), footer: foot(t("pl.ad.del.action"), "danger", { close: true }) });
  };

  /* ---------- PL-03: install (choose → check → confirm) ---------- */
  var STEPS = ["pick", "check", "confirm"];
  function stepper(cur) {
    var idx = STEPS.indexOf(cur);
    return '<ol class="steps">' + STEPS.map(function (s, i) {
      var state = i < idx ? "done" : (i === idx ? "current" : "todo");
      return '<li class="steps__item" data-state="' + state + '"' + (state === "current" ? ' aria-current="step"' : "") + '><span class="steps__mark">' + (state === "done" ? u.ic("check", "icon--sm") : (i + 1)) + "</span><span>" + t("pl.inst.step." + s) + "</span></li>";
    }).join("") + "</ol>";
  }
  var reqPills = function (reqs) { return '<span class="row-actions pl__pills">' + reqs.map(function (k) { return u.pill("run", t("pl.req." + k), REQ_ICON[k]); }).join("") + "</span>"; };
  function install(kind, step) {
    var I = D.pluginInstall[kind], ad = kind === "adapter", pre = ad ? "adapter-install" : "plugin-install";
    var head = { wide: true, icon: ad ? "exchanges" : "plugins", title: t(ad ? "pl.inst.title.adapter" : "pl.inst.title.plugin"), body: t("pl.inst.lead") };
    var picked = '<div class="filerow">' + u.ic("folder") + '<span class="filerow__name mono">' + esc(I.folder) + '</span><span class="muted">' + esc(O.plural("pl.inst.files", I.files)) + "</span></div>";
    var expected = function (val, err) { return u.field({ id: "pl-expected", label: t("pl.inst.expected"), value: val, mono: true, hint: err ? "" : t("pl.inst.expected.hint"), error: err || "" }); };
    if (step === "pick") {
      return dlg(Object.assign(head, { content: stepper("pick") + u.btn({ block: true, size: "lg", icon: "folder", text: t(ad ? "pl.inst.choose.adapter" : "pl.inst.choose.plugin"), overlay: pre + "-picked" }) + '<p class="muted pl__hint">' + t("pl.inst.hint") + "</p>", footer: foot(t("pl.inst.run"), "primary", { disabled: true }) }));
    }
    if (step === "picked") {
      return dlg(Object.assign(head, { content: stepper("pick") + picked + expected("", ""), footer: foot(t("pl.inst.run"), "primary", { overlay: pre + "-checking" }) }));
    }
    if (step === "checking") {
      var row = function (key, state) { return '<li class="pl__chk" data-state="' + state + '">' + (state === "done" ? u.ic("check", "icon--sm") : '<span class="spinner" aria-hidden="true"></span>') + "<span>" + t("pl.inst.check." + key) + "</span></li>"; };
      return dlg(Object.assign(head, { body: t("pl.inst.checking"), content: stepper("check") + picked + '<ul class="pl__chks">' + row("manifest", "done") + row("hash", "done") + row("requests", "run") + "</ul>", footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) }));
    }
    if (step === "error") {
      var fields = '<div class="rejects">' + D.pluginInstall.badFields.map(function (k) { return '<div class="reject"><span class="mono">manifest</span><span>' + esc(t("pl.inst.err.field", { field: k })) + "</span></div>"; }).join("") + "</div>";
      return dlg(Object.assign(head, { danger: true, icon: "alert", title: t("pl.inst.err.manifest.title"), body: t("pl.inst.err.manifest.text"), content: stepper("check") + picked + fields, footer: u.btn({ kind: "ghost", text: t("common.button.close"), close: true }) + u.btn({ kind: "primary", icon: "folder", text: t("pl.inst.err.again"), overlay: pre }) }));
    }
    if (step === "mismatch") {
      var cmp = '<dl class="kv pl__cmp"><div><dt>' + t("pl.inst.err.expected") + '</dt><dd class="mono">' + esc(D.pluginInstall.expected) + '</dd></div><div><dt>' + t("pl.inst.err.computed") + '</dt><dd class="mono">' + esc(D.pluginInstall.mismatch) + "</dd></div></dl>";
      return dlg(Object.assign(head, { danger: true, icon: "alert", title: t("pl.inst.err.hash.title"), body: t("pl.inst.err.hash.text"), content: stepper("check") + picked + cmp, footer: u.btn({ kind: "ghost", text: t("common.button.close"), close: true }) + u.btn({ kind: "primary", icon: "folder", text: t("pl.inst.err.again"), overlay: pre }) }));
    }
    var ok = '<div class="banner banner--ok">' + u.ic("check") + '<div class="banner__text"><p><b>' + t("pl.inst.ok.title") + "</b></p><p>" + t("pl.inst.ok.manifest") + ". " + t("pl.inst.ok.hash") + ".</p></div></div>";
    var kv = '<dl class="pl__man pl__man--sm"><div><dt class="muted">' + t("pl.col.plugin") + '</dt><dd class="mono">' + esc(I.name) + " v" + esc(I.version) + '</dd></div><div><dt class="muted">' + t("pl.inst.hash") + '</dt><dd class="mono pl__hash">' + esc(I.hash) + '</dd></div><div><dt class="muted">' + t("pl.inst.requests") + "</dt><dd>" + reqPills(I.requests) + "</dd></div></dl>";
    var trust = u.check({ id: "pl-trust", label: t("pl.inst.trust"), gates: "pl-install-go" });
    return dlg(Object.assign(head, { icon: "check", content: stepper("confirm") + ok + kv + trust, footer: foot(t(ad ? "pl.inst.action.adapter" : "pl.inst.action.plugin"), "primary", { id: "pl-install-go", disabled: true, overlay: ad ? "adapter-installed" : "plugin-installed" }) }));
  }
  ["pick", "picked", "checking", "confirm", "error", "mismatch"].forEach(function (s) {
    O.overlays["plugin-install" + (s === "pick" ? "" : "-" + s)] = function () { return install("plugin", s); };
  });
  ["pick", "picked", "checking", "confirm", "error", "mismatch"].forEach(function (s) {
    O.overlays["adapter-install" + (s === "pick" ? "" : "-" + s)] = function () { return install("adapter", s); };
  });
  O.overlays["plugin-installed"] = function () { return '<div class="toasts">' + u.toast("success", t("pl.toast.installed.title", { name: D.pluginInstall.plugin.name }), t("pl.toast.installed.text"), "check") + "</div>"; };
  O.overlays["adapter-installed"] = function () { return '<div class="toasts">' + u.toast("success", t("pl.toast.installed.title", { name: D.pluginInstall.adapter.name }), t("pl.toast.installed.text"), "check") + "</div>"; };
})();
