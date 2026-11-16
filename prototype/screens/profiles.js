/* Module 2: profiles (PR-01…PR-10): list with groups, profile card, dialogs. */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var chainLogo = function (c) { return '<img class="logo" src="assets/logos/' + D.chainLogo[c] + '.svg" alt="' + esc(D.chainLabel[c]) + '">'; };
  var initials = function (n) {
    var d = n.match(/\d+/);
    return esc(d ? n[0].toUpperCase() + d[0].slice(-2) : n.replace(/[^A-Za-z0-9 ]/g, "").split(" ").filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase());
  };
  var groupName = function (id) { var g = D.groups.filter(function (x) { return x.id === id; })[0]; return g ? g.name : t("pr.groups.none"); };
  var status = function (s) { return '<span class="status status--' + s + '">' + (s === "none" ? "" : '<span class="net__dot"></span>') + esc(t("pr.proxy." + s)) + "</span>"; };
  var stack = function (cs) { return '<span class="stack">' + cs.map(chainLogo).join("") + "</span>"; };
  var skelRows = function (n) { var r = ""; for (var i = 0; i < n; i++) { r += '<div class="skelrow"><span class="skeleton" style="--sk:4%"></span><span class="skeleton" style="--sk:34%"></span><span class="skeleton" style="--sk:14%"></span><span class="skeleton" style="--sk:20%"></span><span class="skeleton" style="--sk:12%"></span></div>'; } return r; };
  var errorBox = function (title, text) { return '<div class="empty empty--page">' + u.ic("alert") + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>"; };
  var select = function (id, label, options, sel) {
    return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '">' + options.map(function (o) { return '<option' + (o === sel ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>";
  };
  var area = function (id, label, value, ph) { return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><textarea class="input input--area" id="' + id + '" placeholder="' + esc(ph || "") + '">' + esc(value || "") + "</textarea></div>"; };
  var choice = function (name, rows, sel) {
    return '<div class="choices" role="radiogroup">' + rows.map(function (r, i) {
      return '<label class="choice"><input type="radio" name="' + name + '"' + (i === sel ? " checked" : "") + '><span class="choice__mark"></span><span class="choice__text">' + r.html + "</span></label>";
    }).join("") + "</div>";
  };
  var proxyLabels = function () { return D.profileDetail.proxies.map(function (p) { return p.label; }); };

  /* ---------- list ---------- */
  function filtered(c) {
    var key = c.state === "many" ? "many" : (c.state === "long" ? "long" : "normal"), g = c.state === "group-empty" ? "cold" : c.group;
    var list = D.profiles[key];
    if (g === "none") { list = list.filter(function (p) { return !p.group; }); } else if (g !== "all") { list = list.filter(function (p) { return p.group === g; }); }
    return { list: list, group: g };
  }
  function row(p, selected, menuFor) {
    return '<tr data-row data-id="' + p.id + '"><td class="col-check">' + u.check({ id: "sel-" + p.id, aria: t("pr.col.select"), checked: selected, attrs: 'data-select' }) + '</td><td><button type="button" class="rowlink" data-go="screen=profile"><span class="cell"><span class="avatar">' + initials(p.name) + '</span><span class="ellipsis">' + esc(p.name) + "</span></span></button></td>" +
      '<td class="col-group muted"><span class="ellipsis">' + esc(groupName(p.group)) + "</span></td><td>" + stack(p.chains) + "</td><td>" + status(p.proxy) + "</td>" +
      '<td class="col-tasks">' + (p.total ? '<span class="tasks"><span class="muted">' + esc(O.plural("pr.tasks", p.total, { done: f.number(p.done) })) + "</span>" + u.meter(Math.round((p.done / p.total) * 100), false) + "</span>" : '<span class="muted">' + t("pr.tasks.none") + "</span>") + "</td>" +
      '<td class="right">' + esc(f.usd(p.usd)) + '</td><td class="right">' + u.btn({ id: "row-" + p.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "row-menu", target: p.id, attrs: 'data-ctx="profiles" aria-haspopup="menu"' }) + "</td></tr>";
  }
  var sorting = function (c) { return u.sorter(c, { def: { key: "usd", dir: "desc" }, text: ["name"], cols: { name: function (p) { return p.name; }, progress: function (p) { return p.total ? p.done / p.total : -1; }, usd: function (p) { return p.usd; } } }); };
  O.screens.profiles = function (c) {
    var st = c.state, F = filtered(c), S = sorting(c), list = S.rows(F.list), ids = c.sel === null ? null : (c.sel === "*" ? "*" : (c.sel ? c.sel.split(",") : [])), demo = st === "selected" ? 3 : 0, isSel = function (p, i) { return ids === null ? i < demo : (ids === "*" || ids.indexOf(p.id) >= 0); }, sel = ids === null ? demo : (ids === "*" ? list.length : ids.length);
    var groups = '<aside class="card pr__groups"><div class="pr__ghead"><h2 class="card__title">' + t("pr.groups.title") + "</h2>" + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "plus", aria: t("pr.action.newGroup"), overlay: "group-new" }) + "</div><nav class=\"grp-list\" aria-label=\"" + t("pr.groups.title") + "\">" +
      [["all", t("pr.groups.all"), st === "empty" ? 0 : 52]].concat(D.groups.map(function (g) { return [g.id, g.name, st === "empty" ? 0 : g.count]; })).concat([["none", t("pr.groups.none"), st === "empty" ? 0 : D.noGroupCount]]).map(function (g) {
        var cur = F.group === g[0];
        return '<div class="grp' + (cur ? " is-current" : "") + '"><button type="button" class="grp__btn" data-param="group=' + g[0] + '"' + (cur ? ' aria-current="true"' : "") + '><span class="ellipsis">' + esc(g[1]) + '</span><span class="muted">' + f.number(g[2]) + "</span></button>" +
          (cur && g[0] !== "all" && g[0] !== "none" ? u.btn({ id: "grp-menu", kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("pr.groups.menu"), overlay: "group-menu" }) : "") + "</div>";
      }).join("") + "</nav></aside>";
    var body;
    if (st === "loading") { body = skelRows(9); }
    else if (st === "error") { body = errorBox("pr.error.title", "pr.error.text"); }
    else if (st === "empty") { body = '<div class="empty empty--page">' + u.ic("profiles") + '<p class="empty__title">' + t("pr.empty.title") + '</p><p class="muted">' + t("pr.empty.text") + "</p>" + u.btn({ kind: "primary", icon: "plus", text: t("pr.action.new"), overlay: "profile-new" }) + "</div>"; }
    else if (!list.length) { body = '<div class="empty empty--page">' + u.ic("folder") + '<p class="empty__title">' + t("pr.empty.group") + "</p>" + u.btn({ icon: "plus", text: t("pr.action.new"), overlay: "profile-new" }) + "</div>"; }
    else {
      body = '<table class="tbl tbl--rows"><thead><tr><th class="col-check">' + u.check({ id: "sel-all", aria: t("pr.col.selectAll"), attrs: "data-select-all", checked: ids === "*" }) + "</th>" + S.th("name", t("pr.col.profile")) + '<th class="col-group">' + t("pr.col.group") + "</th><th>" + t("pr.col.wallets") + "</th><th>" + t("pr.col.proxy") + "</th>" + S.th("progress", t("pr.col.progress"), "col-tasks") + S.th("usd", t("pr.col.value"), "right") + '<th class="col-menu"></th></tr></thead><tbody>' +
        list.map(function (p, i) { return row(p, isSel(p, i)); }).join("") + "</tbody></table>";
    }
    var bar = '<div class="selbar"' + (sel ? " data-open" : "") + ' role="toolbar" aria-label="' + esc(t("common.selection")) + '"><span class="selbar__count">' + esc(t("pr.selected", { count: sel || 0 })) + '</span><span class="selbar__sp"></span>' +
      u.btn({ id: "bar-actions", iconOnly: true, icon: "more", aria: t("tx.menu.actions"), overlay: "row-menu", attrs: 'aria-haspopup="menu" title="' + esc(t("tx.menu.actions")) + '"' }) + u.btn({ icon: "folder", text: t("pr.bar.move"), overlay: "move" }) + u.btn({ icon: "runs", text: t("pr.bar.run"), go: "screen=run-new&step=project" }) + u.btn({ icon: "download", text: t("pr.bar.export"), overlay: "profile-export" }) +
      u.btn({ kind: "danger", icon: "trash", text: t("pr.bar.delete"), overlay: "delete-many" }) + u.btn({ kind: "ghost", iconOnly: true, icon: "x", aria: t("pr.bar.clear") }) + "</div>";
    var main = '<section class="card pr__main"><div class="pr__toolbar"><div class="input-wrap pr__search">' + u.ic("search", "icon--sm") + '<input class="input input--search" type="search" placeholder="' + esc(t("pr.search")) + '" aria-label="' + esc(t("pr.search")) + '"></div><span class="selbar__sp"></span>' + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "download", aria: t("wl.action.export"), overlay: "profile-export" }) + '</div><div class="card__scroll pr__table">' + body + "</div>" + bar + "</section>";
    var banner = st === "offline" ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(t("shell.stale.banner", { time: f.time(D.portfolio.staleIso) })) + "</p>" + u.btn({ text: t("common.button.retry"), icon: "refresh" }) + "</div>" : "";
    return { layout: "app", nav: "profiles", title: "shell.nav.profiles", actions: u.btn({ kind: "primary", icon: "plus", text: t("pr.action.new"), overlay: "profile-new" }), body: banner + '<div class="pr">' + groups + main + "</div>" };
  };

  /* ---------- profile card ---------- */
  var TABS = ["overview", "accounts", "proxy", "projects", "notes"];
  var KIND_ICON = { twitter: "at", discord: "message", telegram: "send", github: "code", email: "mail", phone: "phone", misc: "link" };
  function tabBody(c, P) {
    var tab = c.tab, st = c.state, empty = st === "empty";
    if (st === "loading") { return skelRows(6); }
    if (st === "error") { return errorBox("pr.error.title", "pr.error.text"); }
    if (tab === "overview") {
      return '<table class="tbl tbl--rows"><thead><tr><th>' + t("pr.wallet.network") + "</th><th>" + t("pr.wallet.address") + '</th><th class="right">' + t("pr.wallet.value") + '</th><th class="col-menu"></th></tr></thead><tbody>' + D.networks.map(function (n) {
        var w = P.wallets[n];
        return w ? '<tr><td><span class="cell">' + chainLogo(n) + "<span>" + esc(D.chainLabel[n]) + '</span></span></td><td><span class="cell mono muted">' + esc(w.addr) + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "copy", aria: t("pr.wallet.copy") }) + '</span></td><td class="right">' + esc(f.usd(w.usd)) + '</td><td></td></tr>'
          : '<tr class="is-missing"><td><span class="cell">' + chainLogo(n) + '<span class="muted">' + esc(D.chainLabel[n]) + '</span></span></td><td class="muted">' + t("pr.wallet.none") + '</td><td></td><td class="right">' + u.btn({ size: "sm", text: t("pr.wallet.assign") }) + "</td></tr>";
      }).join("") + "</tbody></table>";
    }
    if (tab === "accounts") {
      if (empty) { return '<div class="empty empty--page">' + u.ic("key") + '<p class="empty__title">' + t("pr.acc.empty.title") + '</p><p class="muted">' + t("pr.acc.empty.text") + "</p>" + u.btn({ kind: "primary", icon: "plus", text: t("pr.acc.add"), overlay: "account-add" }) + "</div>"; }
      return '<table class="tbl tbl--rows"><thead><tr><th>' + t("pr.acc.col.service") + "</th><th>" + t("pr.acc.col.login") + "</th><th>" + t("pr.acc.col.secret") + '</th><th class="col-menu"></th></tr></thead><tbody>' + P.accounts.map(function (a) {
        return '<tr><td><span class="cell">' + u.ic(KIND_ICON[a.kind]) + "<span>" + t("pr.acc.kind." + a.kind) + '</span></span></td><td class="mono"><span class="ellipsis">' + esc(a.login) + '</span></td><td><span class="cell"><span class="mono muted">••••••••••</span><span class="muted">' + t("pr.acc.stored") + "</span>" + u.btn({ kind: "ghost", size: "sm", text: t("pr.acc.show"), overlay: "secret-reveal" }) + '</span></td><td class="right"><span class="cell">' +
          u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "edit", aria: t("pr.acc.edit"), overlay: "account-edit" }) + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "trash", aria: t("pr.acc.remove") }) + "</span></td></tr>";
      }).join("") + "</tbody></table>";
    }
    if (tab === "proxy") {
      var px = P.proxy, br = P.browser;
      var proxy = empty ? '<div class="empty">' + u.ic("globe") + '<p class="empty__title">' + t("pr.px.none.title") + '</p><p class="muted">' + t("pr.px.none.text") + "</p>" + u.btn({ kind: "primary", text: t("pr.px.choose"), overlay: "proxy-pick" }) + "</div>"
        : '<dl class="kv"><div><dt>' + t("pr.px.scheme") + "</dt><dd>" + esc(px.scheme) + "</dd></div><div><dt>" + t("pr.px.host") + '</dt><dd class="mono">' + esc(px.host) + ":" + px.port + "</dd></div><div><dt>" + t("pr.px.login") + '</dt><dd class="mono">' + esc(px.login) + "</dd></div><div><dt>" + t("pr.px.password") + '</dt><dd class="mono">••••••••</dd></div></dl><div class="row-actions">' + status("ok") + '<span class="muted">' + esc(t("pr.px.reply", { ms: px.ms })) + "</span>" + '<span class="selbar__sp"></span>' + u.btn({ icon: "refresh", text: t("pr.px.check") }) + u.btn({ text: t("pr.px.change"), overlay: "proxy-pick" }) + "</div>";
      var browser = empty ? '<p class="muted">' + t("pr.br.none") + "</p>" : '<dl class="kv"><div><dt>' + t("pr.br.state") + "</dt><dd>" + u.pill("done", t("pr.br.active"), "check") + "</dd></div><div><dt>" + t("pr.br.size") + "</dt><dd>" + esc(t("pr.br.size.value", { mb: br.sizeMb })) + "</dd></div><div><dt>" + t("pr.br.used") + "</dt><dd>" + esc(f.time(br.lastUsed)) + "</dd></div></dl>";
      return '<div class="split"><section><h2 class="sec__title">' + t("pr.px.title") + "</h2>" + proxy + '</section><section><h2 class="sec__title">' + t("pr.br.title") + "</h2>" + browser + '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + t("pr.br.warning") + "</p></div></section></div>";
    }
    if (tab === "projects") {
      if (empty) { return '<div class="empty empty--page">' + u.ic("projects") + '<p class="muted">' + t("pr.proj.empty") + "</p></div>"; }
      return '<table class="tbl tbl--rows"><thead><tr><th>' + t("pr.proj.col.project") + "</th><th>" + t("pr.proj.col.tasks") + "</th><th>" + t("pr.proj.col.status") + "</th></tr></thead><tbody>" + P.projects.map(function (p) {
        return '<tr><td>' + esc(p.name) + '</td><td><span class="tasks">' + '<span class="muted">' + esc(O.plural("pr.tasks", p.total, { done: f.number(p.done) })) + "</span>" + u.meter(Math.round((p.done / p.total) * 100), false) + "</span></td><td>" + u.pill(p.status === "claim" ? "done" : (p.status === "active" ? "run" : ""), t("dash.status." + p.status)) + "</td></tr>";
      }).join("") + "</tbody></table>";
    }
    return '<div class="notes">' + area("notes", t("pr.tab.notes"), empty ? "" : P.notes, t("pr.notes.placeholder")) + '<p class="muted notes__saved">' + u.ic("check", "icon--sm") + (empty ? t("pr.notes.empty") : t("pr.notes.saved")) + "</p></div>";
  }
  O.screens.profile = function (c) {
    var P = D.profileDetail, long = c.state === "long", name = long ? "Nebula Layer-2 retroactive claim profile, first wave, EU region" : P.name;
    var tabs = '<div class="tabs" role="tablist">' + TABS.map(function (k) { return '<button type="button" role="tab" class="tabs__tab" data-param="tab=' + k + '" aria-selected="' + (c.tab === k) + '">' + t("pr.tab." + k) + "</button>"; }).join("") + "</div>";
    var head = '<div class="pf__sum"><div class="pf__stat"><span class="muted">' + t("pr.total") + '</span><strong class="pf__big">' + esc(f.usd(P.usd)) + '</strong></div><div class="pf__stat"><span class="muted">' + t("pr.col.group") + "</span><strong>" + esc(groupName(P.group)) + '</strong></div><div class="pf__stat"><span class="muted">' + t("pr.col.wallets") + "</span>" + stack(["evm", "solana", "sui"]) + '</div><div class="pf__stat"><span class="muted">' + t("pr.col.proxy") + "</span>" + status("ok") + "</div></div>";
    var act = c.tab === "accounts" && c.state !== "empty" ? u.btn({ icon: "plus", text: t("pr.acc.add"), overlay: "account-add" }) : "";
    return {
      layout: "app", nav: "profiles", titleText: name,
      crumb: u.btn({ kind: "ghost", size: "sm", icon: "arrow-left", text: t("pr.back"), go: "screen=profiles" }),
      actions: u.btn({ icon: "edit", text: t("pr.edit"), overlay: "profile-edit" }) + u.btn({ kind: "ghost", iconOnly: true, icon: "trash", aria: t("pr.menu.delete"), overlay: "delete-one" }) + u.btn({ kind: "primary", icon: "runs", text: t("pr.menu.run"), go: "screen=run-new&step=project" }),
      body: '<section class="card pf">' + head + '<div class="pf__tabs">' + tabs + act + '</div><div class="card__scroll pf__body">' + tabBody(c, P) + "</div></section>"
    };
  };

  /* ---------- overlays ---------- */
  var foot = function (cancel, ok, kind, extra) { return u.btn({ kind: "ghost", text: cancel || t("common.button.cancel"), close: true }) + u.btn(Object.assign({ kind: kind || "primary", text: ok }, extra || {})); };
  var groupOptions = function () { return [t("pr.f.noGroup")].concat(D.groups.map(function (g) { return g.name; })); };
  function profileForm(edit, err) {
    var P = D.profileDetail;
    return '<div class="form">' + u.field({ id: "pf-name", label: t("pr.f.name"), value: edit ? P.name : "", error: err ? t("pr.f.nameErr") : "" }) + select("pf-group", t("pr.f.group"), groupOptions(), edit ? "Main farm" : t("pr.f.noGroup")) +
      select("pf-proxy", t("pr.f.proxy"), [t("pr.f.noProxy")].concat(proxyLabels()), edit ? proxyLabels()[0] : t("pr.f.noProxy")) + area("pf-note", t("pr.f.note"), edit ? P.notes : "") + "</div>";
  }
  var dlg = function (o) { return u.dialog(o); };
  O.overlays["profile-new"] = function () { return dlg({ icon: "profiles", title: t("pr.dlg.new.title"), body: "", content: profileForm(false, false), footer: foot(null, t("pr.dlg.new.action")) }); };
  O.overlays["profile-new-error"] = function () { return dlg({ icon: "profiles", title: t("pr.dlg.new.title"), body: "", content: profileForm(false, true), footer: foot(null, t("pr.dlg.new.action")) }); };
  O.overlays["profile-edit"] = function () { return dlg({ icon: "edit", title: t("pr.dlg.edit.title"), body: "", content: profileForm(true, false), footer: foot(null, t("common.button.save")) }); };
  O.overlays["group-new"] = function () { return dlg({ icon: "folder", title: t("pr.grp.new.title"), body: "", content: u.field({ id: "g-name", label: t("pr.grp.name") }), footer: foot(null, t("pr.grp.create")) }); };
  O.overlays["group-rename"] = function () { return dlg({ icon: "folder", title: t("pr.grp.rename.title"), body: "", content: u.field({ id: "g-name", label: t("pr.grp.name"), value: "Main farm" }), footer: foot(null, t("common.button.save")) }); };
  O.overlays["group-delete"] = function () { return dlg({ danger: true, icon: "trash", title: t("pr.grp.delete.title", { name: "Main farm" }), body: O.plural("pr.grp.delete.body", 20), footer: foot(null, t("pr.grp.delete.action"), "danger") }); };
  O.overlays.move = function () {
    return dlg({ icon: "folder", title: t("pr.move.title"), body: O.plural("pr.move.body", 3), content: choice("mg", [{ html: esc(t("pr.f.noGroup")) }].concat(D.groups.map(function (g) { return { html: esc(g.name) + '<span class="muted">' + g.count + "</span>" }; })), 1), footer: foot(null, t("pr.move.action")) });
  };
  /* deleting profiles is a heavy action: the box says what goes with them and the button waits for the typed number of profiles */
  function deleteProfiles(list, title, action, who) {
    var n = list.length, sum = function (k) { return list.reduce(function (s, p) { return s + p[k]; }, 0); };
    var wallets = list.reduce(function (s, p) { return s + p.chains.length; }, 0);
    return dlg({ danger: true, icon: "trash", title: title, body: t("pr.del.body"),
      content: u.sumbox([who, [t("pr.del.sum.wallets"), esc(f.number(wallets))], [t("pr.del.sum.accounts"), esc(f.number(sum("accounts")))], [t("pr.del.sum.passwords"), esc(f.number(sum("passwords")))], [t("pr.del.sum.tokens"), esc(f.number(sum("tokens")))]]) +
        u.field({ id: "pd-n", label: t("pr.del.prompt", { n: n }), mono: true, attrs: 'data-typed="' + n + '" data-gates="pd-go"' }),
      footer: foot(null, action, "danger", { id: "pd-go", disabled: true }) });
  }
  O.overlays["delete-one"] = function () {
    var p = D.profiles.normal[0];
    return deleteProfiles([p], O.plural("pr.del.title", 1, { name: p.name }), O.plural("pr.del.action", 1), [t("pr.col.profile"), esc(p.name)]);
  };
  O.overlays["delete-many"] = function (c) {
    var list = sorting(c).rows(filtered(c).list).slice(0, 3);
    return deleteProfiles(list, O.plural("pr.del.title", list.length), O.plural("pr.del.action", list.length), [t("pr.del.sum.profiles"), esc(f.number(list.length))]);
  };
  function accountForm(edit) {
    return '<div class="form">' + select("ac-kind", t("pr.acc.col.service"), ["twitter", "discord", "telegram", "github", "email", "phone", "misc"].map(function (k) { return t("pr.acc.kind." + k); }), t("pr.acc.kind.twitter")) +
      u.field({ id: "ac-login", label: t("pr.acc.col.login"), mono: true, value: edit ? "farm014_x" : "" }) + u.field({ id: "ac-secret", label: t("pr.acc.col.secret"), type: "password", toggle: true, value: edit ? "••••••••••" : "", hint: t("pr.accdlg.hint") }) + "</div>";
  }
  O.overlays["account-add"] = function () { return dlg({ icon: "key", title: t("pr.accdlg.add.title"), body: "", content: accountForm(false), footer: foot(null, t("pr.accdlg.save")) }); };
  O.overlays["account-edit"] = function () { return dlg({ icon: "key", title: t("pr.accdlg.edit.title"), body: "", content: accountForm(true), footer: foot(null, t("pr.accdlg.save")) }); };
  O.overlays["secret-reveal"] = function () { return dlg({ icon: "lock", title: t("pr.reveal.title"), body: t("pr.reveal.body"), content: u.field({ id: "rv-pw", label: t("access.unlock.field"), type: "password", toggle: true }), footer: foot(null, t("pr.reveal.action")) }); };
  O.overlays["secret-shown"] = function () {
    return dlg({ icon: "lock", title: t("pr.reveal.title"), body: t("pr.reveal.shown", { s: 24 }), content: u.sumbox([[t("pr.col.profile"), esc(D.profileDetail.name)], [t("pr.acc.col.service"), esc(t("pr.acc.kind." + D.profileDetail.accounts[0].kind))], [t("pr.acc.col.login"), esc(D.profileDetail.accounts[0].login)]]) + u.drain(24) + '<div class="keybox mono">' + esc(D.secretSample) + "</div>", footer: u.btn({ kind: "ghost", text: t("common.button.close"), close: true }) + u.btn({ kind: "primary", icon: "copy", text: t("common.button.copy") }) });
  };
  O.overlays["proxy-pick"] = function () {
    var rows = D.profileDetail.proxies.map(function (p) { return { html: '<span class="mono">' + esc(p.label) + "</span>" + status(p.status) }; });
    return dlg({ icon: "globe", title: t("pr.pick.title"), body: "", content: choice("px", rows, 0) + u.btn({ kind: "ghost", icon: "plus", text: t("pr.pick.new"), overlay: "proxy-new" }), footer: foot(null, t("pr.pick.action")) });
  };
  function proxyNew(result) {
    var banner = result === "ok" ? '<div class="banner banner--ok">' + u.ic("check") + '<p class="banner__text">' + esc(t("pr.px.result.ok", { ms: 182 })) + "</p></div>" : (result === "fail" ? '<div class="banner banner--bad">' + u.ic("alert") + '<p class="banner__text">' + t("pr.px.result.fail") + "</p></div>" : "");
    var form = '<div class="form form--2">' + select("px-scheme", t("pr.px.scheme"), ["socks5", "http", "https"], "socks5") + u.field({ id: "px-host", label: t("pr.px.host"), mono: true, value: "198.51.100.24" }) + u.field({ id: "px-port", label: t("pr.px.port"), mono: true, value: "1080" }) +
      u.field({ id: "px-login", label: t("pr.px.login"), mono: true, value: "user14" }) + u.field({ id: "px-pw", label: t("pr.px.password"), type: "password", toggle: true, value: "harbor-lamp-42" }) + "</div>" + banner;
    var action = result === "checking" ? u.btn({ kind: "primary", loading: true, text: t("pr.pxdlg.checking") }) : u.btn({ kind: "primary", text: result === "ok" ? t("pr.pxdlg.save") : t("pr.pxdlg.check") });
    return dlg({ wide: true, icon: "globe", title: t("pr.pxdlg.title"), body: "", content: form, footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + action });
  }
  O.overlays["proxy-new"] = function () { return proxyNew(""); };
  O.overlays["proxy-checking"] = function () { return proxyNew("checking"); };
  O.overlays["proxy-check-ok"] = function () { return proxyNew("ok"); };
  O.overlays["proxy-check-fail"] = function () { return proxyNew("fail"); };
  O.overlays["group-menu"] = function () {
    return '<div class="menu" role="menu" data-opening data-anchor="grp-menu" data-place="bottom-end"><button type="button" class="menu__item" role="menuitem" data-overlay="group-rename">' + u.ic("edit", "icon--sm") + "<span>" + t("pr.groups.rename") + '</span></button><button type="button" class="menu__item menu__item--danger" role="menuitem" data-overlay="group-delete">' + u.ic("trash", "icon--sm") + "<span>" + t("pr.groups.delete") + "</span></button></div>";
  };

  /* live selection: show the bar and count when rows are checked */
  document.addEventListener("change", function (e) {
    var el = e.target, bar = document.querySelector(".selbar");
    if (!bar) { return; }
    if (el.hasAttribute && el.hasAttribute("data-select-all")) { document.querySelectorAll("[data-select]").forEach(function (c) { c.checked = el.checked; }); }
    else if (!(el.hasAttribute && el.hasAttribute("data-select"))) { return; }
    var n = document.querySelectorAll("[data-select]:checked").length;
    bar.querySelector(".selbar__count").textContent = t("pr.selected", { count: n });
    if (n) { bar.setAttribute("data-open", ""); } else { bar.removeAttribute("data-open"); }
  });
})();
