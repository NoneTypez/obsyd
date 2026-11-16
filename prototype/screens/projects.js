/* Module 5: projects (PJ-01…PJ-05). List, project card with four tabs, and the dialogs. */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var TABS = ["checklist", "progress", "volume", "notes"], STATUSES = ["all", "active", "claim", "new", "ended"];
  var usd = function (c) { return f.usd(c); };
  var usd2 = function (c) { return f.usd(c, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var chainLogo = function (c) { return '<img class="logo" src="assets/logos/' + D.chainLogo[c] + '.svg" alt="" title="' + esc(D.chainLabel[c]) + '">'; };
  var stack = function (nets) { return '<span class="stack">' + nets.map(chainLogo).join("") + "</span>"; };
  var statusPill = function (s) { return u.pill(s === "claim" ? "done" : (s === "active" ? "run" : ""), s === "ended" ? t("pj.status.ended") : t("dash.status." + s)); };
  var skel = function (n) { var r = ""; for (var i = 0; i < n; i++) { r += '<div class="skelrow"><span class="skeleton" style="--sk:34%"></span><span class="skeleton" style="--sk:14%"></span><span class="skeleton" style="--sk:20%"></span><span class="skeleton" style="--sk:12%"></span><span class="skeleton" style="--sk:10%"></span></div>'; } return r; };
  var errorBox = function (title, text) { return '<div class="empty empty--page">' + u.ic("alert") + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>"; };
  var emptyBox = function (icon, title, text, action) { return '<div class="empty empty--page">' + u.ic(icon) + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + (action || "") + "</div>"; };
  var select = function (id, label, options, sel) { return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '">' + options.map(function (o) { return "<option" + (o === sel ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>"; };
  var foot = function (ok, kind, extra) { return u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn(Object.assign({ kind: kind || "primary", text: ok }, extra || {})); };
  var progressCell = function (done, total) { return '<span class="tasks"><span class="muted">' + esc(t("pj.progress", { done: f.number(done), total: f.number(total) })) + "</span>" + u.meter(total ? Math.round((done / total) * 100) : 0, false) + "</span>"; };
  var search = function (key) { return '<div class="input-wrap pr__search">' + u.ic("search", "icon--sm") + '<input class="input input--search" type="search" placeholder="' + esc(t(key)) + '" aria-label="' + esc(t(key)) + '"></div>'; };
  var PJ = D.pjDetail;

  /* ---------- PJ-01: list ---------- */
  function listRow(p) {
    return '<tr data-row><td><button type="button" class="rowlink" data-go="screen=project"><span class="ellipsis">' + esc(p.name) + "</span></button></td><td>" + stack(p.nets) + "</td><td>" + statusPill(p.status) + "</td><td>" + progressCell(p.done, p.total) + '</td><td class="muted">' + esc(O.plural("pj.tasksCount", p.tasks)) + '</td><td class="col-upd muted">' + esc(f.time(p.upd)) + '</td><td class="right">' +
      u.btn({ id: "pjrow-" + p.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "project-menu", target: p.id }) + "</td></tr>";
  }
  O.screens.projects = function (c) {
    var st = c.state, src = D.projectsList[st === "many" ? "many" : (st === "long" ? "long" : "normal")], filter = STATUSES.indexOf(c.group) >= 0 ? c.group : "all";
    var S = u.sorter(c, { def: { key: "upd", dir: "desc" }, text: ["name"], cols: { name: function (p) { return p.name; }, progress: function (p) { return p.total ? p.done / p.total : -1; }, tasks: function (p) { return p.tasks; }, upd: function (p) { return Date.parse(p.upd); } } });
    var list = S.rows(filter === "all" ? src : src.filter(function (p) { return p.status === filter; })), body;
    if (st === "loading") { body = skel(8); }
    else if (st === "error") { body = errorBox("pj.error.title", "pj.error.text"); }
    else if (st === "empty") { body = emptyBox("projects", "pj.empty.title", "pj.empty.text", u.btn({ kind: "primary", icon: "plus", text: t("pj.new"), overlay: "project-new" })); }
    else if (!list.length) { body = '<div class="empty empty--page">' + u.ic("projects") + '<p class="muted">' + t("pj.empty.filter") + "</p></div>"; }
    else {
      body = '<table class="tbl tbl--rows"><thead><tr>' + S.th("name", t("pj.col.project")) + "<th>" + t("pj.col.networks") + "</th><th>" + t("pj.col.status") + "</th>" + S.th("progress", t("pj.col.progress")) + S.th("tasks", t("pj.col.tasks")) + S.th("upd", t("pj.col.updated"), "col-upd") + '<th class="col-menu"></th></tr></thead><tbody>' + list.map(listRow).join("") + "</tbody></table>";
    }
    var toolbar = '<div class="pr__toolbar">' + search("pj.search") + '<div class="seg" role="group" aria-label="' + esc(t("pj.filter.label")) + '">' + STATUSES.map(function (s) {
      return '<button type="button" class="seg__btn" data-param="group=' + s + '"' + (filter === s ? ' aria-pressed="true"' : "") + ">" + (s === "all" ? t("pj.filter.all") : (s === "ended" ? t("pj.status.ended") : t("dash.status." + s))) + "</button>";
    }).join("") + "</div></div>";
    return { layout: "app", nav: "projects", title: "shell.nav.projects", actions: u.btn({ icon: "download", text: t("ex2.btn"), overlay: "project-export" }) + u.btn({ kind: "primary", icon: "plus", text: t("pj.new"), overlay: "project-new" }),
      body: '<section class="card pr__main">' + (st === "empty" || st === "error" ? "" : toolbar) + '<div class="card__scroll pr__table pj__list">' + body + "</div></section>" };
  };

  /* ---------- PJ-02: project card ---------- */
  function checklistTab(c) {
    var st = c.state;
    if (st === "loading") { return skel(8); }
    if (st === "error") { return errorBox("pj.error.tab", "pj.check.error"); }
    if (st === "empty") { return emptyBox("log", "pj.check.empty.title", "pj.check.empty.text", u.btn({ kind: "primary", icon: "plus", text: t("pj.check.add"), overlay: "task-add" })); }
    var tasks = st === "long" ? PJ.tasksLong : PJ.tasks;
    return '<table class="tbl tbl--rows tbl--fixed"><thead><tr><th class="col-order">' + t("pj.check.col.order") + "</th><th>" + t("pj.check.col.task") + '</th><th class="col-plug">' + t("pj.check.col.plugin") + '</th><th class="col-prog">' + t("pj.check.col.progress") + '</th><th class="col-menu"></th></tr></thead><tbody>' + tasks.map(function (x, i) {
      var plug = x.plugin ? '<span class="cell">' + u.pill("run", x.plugin) + '<span class="muted">v' + esc(PJ.plugins[x.plugin]) + "</span></span>" : u.pill("", t("pj.check.manual"));
      return '<tr data-row><td class="muted">' + (i + 1) + '</td><td><span class="ellipsis">' + esc(x.label) + "</span></td><td>" + plug + "</td><td>" + progressCell(x.done, PJ.profiles) + '</td><td class="right">' +
        u.btn({ id: "taskrow-" + x.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "task-menu", target: x.id }) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function progressTab(c) {
    var st = c.state, inc = c.owner === "incomplete";
    if (st === "loading") { return { body: skel(10), bar: "" }; }
    if (st === "error") { return { body: errorBox("pj.error.tab", "pj.prog.error"), bar: "" }; }
    if (st === "empty") { return { body: emptyBox("projects", "pj.prog.empty.title", "pj.prog.empty.text"), bar: "" }; }
    var rows = D.pjMatrix[st === "many" ? "many" : "normal"], tasks = PJ.tasks, done = rows.filter(function (r) { return !r.miss.length; }).length;
    var list = inc ? rows.filter(function (r) { return r.miss.length; }) : rows;
    var table = '<table class="tbl tbl--rows tbl--matrix"><thead><tr><th class="col-prof">' + t("pj.prog.col.profile") + "</th>" + tasks.map(function (x) { return '<th class="col-cell" title="' + esc(x.label) + '"><span class="ellipsis">' + esc(x.short) + "</span></th>"; }).join("") + '<th class="col-count right">' + t("pj.prog.col.done") + "</th></tr></thead><tbody>" + list.map(function (r) {
      return "<tr data-row><td><span class=\"ellipsis\">" + esc(r.name) + "</span></td>" + tasks.map(function (x) {
        var ok = r.miss.indexOf(x.id) < 0;
        return '<td class="col-cell"><span class="mark mark--' + (ok ? "done" : "todo") + '" role="img" aria-label="' + esc(ok ? t("pj.prog.cell.done") : t("pj.prog.cell.todo")) + '">' + u.ic(ok ? "check" : "circle", "icon--sm") + "</span></td>";
      }).join("") + '<td class="right ' + (r.miss.length ? "" : "muted") + '">' + esc(t("pj.prog.count", { done: tasks.length - r.miss.length, total: tasks.length })) + "</td></tr>";
    }).join("") + "</tbody></table>";
    return { body: table, summary: t("pj.prog.summary", { done: done, total: rows.length }) };
  }
  function volumeTab(c) {
    var st = c.state;
    if (st === "loading") { return skel(10); }
    if (st === "error") { return errorBox("pj.error.tab", "pj.vol.error"); }
    if (st === "empty") { return emptyBox("clock", "pj.vol.empty.title", "pj.vol.empty.text"); }
    var rows = D.pjVolume[st === "many" ? "many" : "normal"], sum = rows.reduce(function (s, r) { return { txs: s.txs + r.txs, volume: s.volume + r.volume, fees: s.fees + r.fees }; }, { txs: 0, volume: 0, fees: 0 });
    var stat = function (k, v) { return '<div class="pf__stat"><span class="muted">' + t("pj.vol." + k) + '</span><strong class="pf__big">' + v + "</strong></div>"; };
    return '<div class="pj__stats">' + stat("txs", esc(f.number(sum.txs))) + stat("volume", esc(usd(sum.volume))) + stat("fees", esc(usd(sum.fees))) + stat("avg", esc(usd2(Math.round(sum.fees / sum.txs)))) + '</div><p class="muted pj__src">' + t("pj.vol.source") + '</p><table class="tbl tbl--rows"><thead><tr><th>' + t("pj.vol.col.profile") + '</th><th class="right">' + t("pj.vol.txs") + '</th><th class="right">' + t("pj.vol.volume") + '</th><th class="right">' + t("pj.vol.fees") + '</th><th class="col-upd">' + t("pj.vol.col.last") + "</th></tr></thead><tbody>" + rows.map(function (r) {
      return '<tr data-row><td><span class="ellipsis">' + esc(r.name) + '</span></td><td class="right">' + esc(f.number(r.txs)) + '</td><td class="right">' + esc(usd(r.volume)) + '</td><td class="right muted">' + esc(usd2(r.fees)) + '</td><td class="col-upd muted">' + esc(f.date(r.last)) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function notesTab(c) {
    var empty = c.state === "empty";
    if (c.state === "loading") { return skel(4); }
    if (c.state === "error") { return errorBox("pj.error.tab", "pj.error.text"); }
    return '<div class="notes"><div class="field"><label class="field__label" for="pj-notes">' + t("pj.tab.notes") + '</label><textarea class="input input--area" id="pj-notes" placeholder="' + esc(t("pj.notes.placeholder")) + '">' + (empty ? "" : esc(PJ.notes)) + '</textarea></div><p class="muted notes__saved">' + u.ic("check", "icon--sm") + (empty ? t("pj.notes.empty") : t("pj.notes.saved")) + "</p></div>";
  }
  O.screens.project = function (c) {
    var tab = TABS.indexOf(c.tab) >= 0 ? c.tab : "checklist", long = c.state === "long", name = long ? D.projectsList.long[0].name : PJ.name, nets = long ? D.projectsList.long[0].nets : PJ.nets;
    var body, tools = "", P = null, st = c.state;
    if (tab === "checklist") { body = checklistTab(c); }
    else if (tab === "progress") { P = progressTab(c); body = P.body; }
    else if (tab === "volume") { body = volumeTab(c); }
    else { body = notesTab(c); }
    if (tab === "checklist" && st !== "empty" && st !== "error") { tools = u.btn({ icon: "plus", text: t("pj.check.add"), overlay: "task-add" }); }
    if (tab === "progress" && P && P.summary) {
      tools = '<div class="seg" role="group" aria-label="' + esc(t("pj.prog.filter")) + '">' + ["all", "incomplete"].map(function (o) { return '<button type="button" class="seg__btn" data-param="owner=' + o + '"' + ((c.owner === "incomplete" ? "incomplete" : "all") === o ? ' aria-pressed="true"' : "") + ">" + t("pj.prog." + o) + "</button>"; }).join("") + "</div>" +
        '<span class="muted pj__sum">' + esc(P.summary) + "</span>" + u.btn({ icon: "check", text: t("pj.prog.mark"), overlay: "mark-done" });
    }
    var tabs = '<div class="tabs" role="tablist">' + TABS.map(function (k) { return '<button type="button" role="tab" class="tabs__tab" data-param="tab=' + k + '&owner=all" aria-selected="' + (tab === k) + '">' + t("pj.tab." + k) + "</button>"; }).join("") + "</div>";
    var noTasks = tab === "checklist" && st === "empty";
    var plugins = noTasks ? 0 : PJ.tasks.filter(function (x, i, a) { return x.plugin && a.map(function (y) { return y.plugin; }).indexOf(x.plugin) === i; }).length;
    var head = '<div class="pf__sum"><div class="pf__stat"><span class="muted">' + t("pj.sum.status") + "</span><span>" + statusPill(PJ.status) + '</span></div><div class="pf__stat"><span class="muted">' + t("pj.sum.networks") + "</span>" + stack(nets) + '</div><div class="pf__stat"><span class="muted">' + t("pj.sum.profiles") + "</span><strong>" + PJ.profiles + '</strong></div><div class="pf__stat"><span class="muted">' + t("pj.sum.finished") + '</span><strong class="pf__big">' + esc(t("pj.progress", { done: PJ.done, total: PJ.profiles })) + '</strong></div><div class="pf__stat"><span class="muted">' + t("pj.sum.tasks") + "</span><strong>" + (noTasks ? 0 : PJ.tasks.length) + '</strong></div><div class="pf__stat"><span class="muted">' + t("pj.sum.plugins") + "</span><strong>" + plugins + "</strong></div></div>";
    return { layout: "app", nav: "projects", titleText: name, crumb: u.btn({ kind: "ghost", size: "sm", icon: "arrow-left", text: t("pj.back"), go: "screen=projects" }),
      actions: u.btn({ icon: "download", text: t("ex2.btn"), overlay: "project-export" }) + u.btn({ icon: "edit", text: t("pj.edit"), overlay: "project-edit" }) + u.btn({ kind: "ghost", iconOnly: true, icon: "trash", aria: t("pj.menu.delete"), overlay: "project-delete" }) + u.btn({ kind: "primary", icon: "runs", text: t("pj.run"), go: "screen=run-new&step=targets&target=nebula" }),
      body: '<section class="card pf">' + head + '<div class="pf__tabs">' + tabs + '<div class="row-actions">' + tools + '</div></div><div class="card__scroll pf__body">' + body + "</div></section>" };
  };

  /* ---------- menus ---------- */
  var menu = function (anchor, items) {
    return '<div class="menu" role="menu" data-opening data-anchor="' + anchor + '" data-place="bottom-end">' + items.map(function (m) {
      if (m === "sep") { return '<div class="menu__sep"></div>'; }
      return '<button type="button" class="menu__item' + (m[3] ? " menu__item--danger" : "") + '" role="menuitem"' + (m[2] ? ' data-overlay="' + m[2] + '"' : "") + (m[4] ? ' data-go="' + m[4] + '"' : "") + ">" + u.ic(m[1], "icon--sm") + "<span>" + t(m[0]) + "</span></button>";
    }).join("") + "</div>";
  };
  O.overlays["project-menu"] = function (c) { return menu("pjrow-" + (c.target || "nebula"), [["pj.menu.open", "projects", "", false, "screen=project"], ["pj.menu.edit", "edit", "project-edit"], ["pj.menu.run", "runs", "", false, "screen=run-new&step=targets&target=nebula"], "sep", ["pj.menu.delete", "trash", "project-delete", true]]); };
  O.overlays["task-menu"] = function (c) { return menu("taskrow-" + (c.target || "t3"), [["pj.taskmenu.edit", "edit", "task-edit"], ["pj.taskmenu.up", "arrow-left"], ["pj.taskmenu.down", "arrow-right"], ["pj.taskmenu.done", "check", "mark-done"], "sep", ["pj.taskmenu.delete", "trash", "task-delete", true]]); };

  /* ---------- PJ-03: create / edit project ---------- */
  var dlg = function (o) { return u.dialog(o); };
  function projectForm(mode) {
    var edit = mode === "edit", err = mode === "error";
    var checks = '<div class="checks">' + D.networks.map(function (n) { return u.check({ id: "pn-" + n, label: D.chainLabel[n], checked: edit ? PJ.nets.indexOf(n) >= 0 : n === "evm" }); }).join("") + "</div>";
    var content = '<div class="form">' + u.field({ id: "pf-name", label: t("pj.form.name"), value: edit ? PJ.name : "", error: err ? t("pj.form.name.error") : "" }) +
      '<div class="field"><label class="field__label" for="pf-desc">' + t("pj.form.desc") + '</label><textarea class="input input--area" id="pf-desc">' + (edit ? esc(PJ.desc) : "") + "</textarea></div>" +
      '<div class="field"><span class="field__label">' + t("pj.form.networks") + "</span>" + checks + "</div>" + select("pf-status", t("pj.form.status"), [t("dash.status.new"), t("dash.status.active"), t("dash.status.claim"), t("pj.status.ended")], edit ? t("dash.status.claim") : t("dash.status.new")) + "</div>";
    return dlg({ wide: true, icon: "projects", title: edit ? t("pj.form.edit.title") : t("pj.form.new.title"), body: t("pj.form.lead"), content: content, footer: foot(edit ? t("common.button.save") : t("pj.form.create"), "primary", { close: !err, disabled: err }) });
  }
  O.overlays["project-new"] = function () { return projectForm("new"); };
  O.overlays["project-new-error"] = function () { return projectForm("error"); };
  O.overlays["project-edit"] = function () { return projectForm("edit"); };
  O.overlays["project-delete"] = function () { return dlg({ danger: true, icon: "trash", title: t("pj.del.title", { name: PJ.name }), body: t("pj.del.body"), footer: foot(t("pj.del.action"), "danger", { close: true }) }); };

  /* ---------- PJ-04: task ---------- */
  function taskForm(mode) {
    var edit = mode === "edit", err = mode === "error", x = PJ.tasks[2];
    var plugins = [t("pj.task.plugin.none")].concat(Object.keys(PJ.plugins).map(function (k) { return k; }));
    var content = '<div class="form">' + u.field({ id: "tk-label", label: t("pj.task.label"), value: edit ? x.label : "", error: err ? t("pj.task.label.error") : "" }) + select("tk-plugin", t("pj.task.plugin"), plugins, edit ? x.plugin : plugins[0]) + "</div>";
    return dlg({ wide: true, icon: "log", title: edit ? t("pj.task.edit.title") : t("pj.task.new.title"), body: t("pj.task.lead"), content: content, footer: foot(edit ? t("common.button.save") : t("pj.task.create"), "primary", { close: !err, disabled: err }) });
  }
  O.overlays["task-add"] = function () { return taskForm("new"); };
  O.overlays["task-add-error"] = function () { return taskForm("error"); };
  O.overlays["task-edit"] = function () { return taskForm("edit"); };
  O.overlays["task-delete"] = function () { return dlg({ danger: true, icon: "trash", title: t("pj.taskdel.title", { name: PJ.tasks[2].label }), body: t("pj.taskdel.body"), footer: foot(t("pj.taskdel.action"), "danger", { close: true }) }); };

  /* ---------- PJ-05: mark done by hand ---------- */
  function mark(kind) {
    var wallet = kind === "wallet", opts = wallet ? D.pjChoices.wallets : D.pjChoices.profiles;
    var radios = '<div class="field"><span class="field__label">' + t("pj.mark.for") + '</span><div class="choices choices--row"><label class="choice"><input type="radio" name="mk"' + (wallet ? "" : " checked") + '><span class="choice__mark"></span><span class="choice__text">' + t("pj.mark.profile") + '</span></label><label class="choice"><input type="radio" name="mk"' + (wallet ? " checked" : "") + '><span class="choice__mark"></span><span class="choice__text">' + t("pj.mark.wallet") + "</span></label></div></div>";
    var content = '<div class="form">' + select("mk-task", t("pj.mark.task"), PJ.tasks.map(function (x) { return x.label; }), PJ.tasks[3].label) + radios + select("mk-target", wallet ? t("pj.mark.target.wallet") : t("pj.mark.target.profile"), opts, opts[0]) + "</div>";
    return dlg({ wide: true, icon: "check", title: t("pj.mark.title"), body: t("pj.mark.lead"), content: content, footer: foot(t("pj.mark.action"), "primary", { close: true }) });
  }
  O.overlays["mark-done"] = function () { return mark("profile"); };
  O.overlays["mark-done-wallet"] = function () { return mark("wallet"); };
})();
