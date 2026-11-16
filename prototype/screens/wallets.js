/* Module 3: wallets (WL-01…WL-11, without the batch flow which lives in batch.js). */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var chainLogo = function (c, big) { return '<img class="logo' + (big ? " logo--lg" : "") + '" src="assets/logos/' + D.chainLogo[c] + '.svg" alt="">'; };
  var tokenLogo = function (x) { return x.logo ? '<img class="logo" src="assets/logos/' + x.logo + '.svg" alt="">' : '<span class="logo logo--mono" aria-hidden="true">' + esc(x.sym.slice(0, 2)) + "</span>"; };
  var usd = function (c) { return f.usd(c); };
  var num = function (n) { return f.number(n, { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 4 }); };
  var skel = function (n) { var r = ""; for (var i = 0; i < n; i++) { r += '<div class="skelrow"><span class="skeleton" style="--sk:4%"></span><span class="skeleton" style="--sk:34%"></span><span class="skeleton" style="--sk:14%"></span><span class="skeleton" style="--sk:20%"></span><span class="skeleton" style="--sk:12%"></span></div>'; } return r; };
  var errorBox = function (title, text) { return '<div class="empty empty--page">' + u.ic("alert") + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>"; };
  var select = function (id, label, options, sel) { return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '">' + options.map(function (o) { return "<option" + (o === sel ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>"; };
  var foot = function (ok, kind, extra) { return u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn(Object.assign({ kind: kind || "primary", text: ok }, extra || {})); };
  var checks = function (items) { return '<div class="checks">' + items.map(function (i, k) { return u.check({ id: i.id, label: i.label, checked: i.on }); }).join("") + "</div>"; };
  var netOptions = function () { return D.networks.map(function (n) { return D.chainLabel[n]; }); };

  /* ---------- list ---------- */
  function rows(c) {
    var src = c.state === "many" ? D.walletsMany : (c.state === "long" ? D.walletsLong : D.wallets), owner = c.state === "pool" ? "pool" : c.owner, out = src;
    if (owner === "pool") { out = out.filter(function (w) { return !w.profile; }); } else if (owner === "assigned") { out = out.filter(function (w) { return w.profile; }); }
    if (c.network !== "all") { out = out.filter(function (w) { return w.chain === c.network; }); }
    return { list: out, owner: owner };
  }
  function row(w, selected) {
    return '<tr data-row data-id="' + w.id + '"><td class="col-check">' + u.check({ id: "ws-" + w.id, aria: t("wl.col.select"), checked: selected, attrs: "data-select" }) + '</td><td><span class="cell">' + chainLogo(w.chain) + "<span>" + esc(D.chainLabel[w.chain]) + "</span></span></td>" +
      '<td><button type="button" class="rowlink" data-overlay="wallet-panel" data-target="' + w.id + '"><span class="ellipsis">' + esc(w.label) + '</span></button></td><td><span class="cell mono muted"><span class="ellipsis">' + esc(w.addr) + "</span>" + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "copy", aria: t("wl.menu.copy") }) + "</span></td>" +
      '<td class="col-profile">' + (w.profile ? '<span class="ellipsis">' + esc(w.profile) + "</span>" : u.pill("", t("wl.pool"))) + '</td><td class="right">' + esc(usd(w.usd)) + '</td><td class="col-upd muted">' + esc(f.time(w.updated)) + '</td><td class="right">' +
      u.btn({ id: "wrow-" + w.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "wallet-menu", target: w.id, attrs: 'data-ctx="wallets" aria-haspopup="menu"' }) + "</td></tr>";
  }
  O.screens.wallets = function (c) {
    var st = c.state, R = rows(c), S = u.sorter(c, { def: { key: "usd", dir: "desc" }, text: ["label"], cols: { label: function (w) { return w.label; }, usd: function (w) { return w.usd; }, upd: function (w) { return Date.parse(w.updated); } } }), list = S.rows(R.list), ids = c.sel === null ? null : (c.sel === "*" ? "*" : (c.sel ? c.sel.split(",") : [])), demo = st === "selected" || st === "pool" ? 3 : 0, isSel = function (w, i) { return ids === null ? i < demo : (ids === "*" || ids.indexOf(w.id) >= 0); }, sel = ids === null ? demo : (ids === "*" ? list.length : ids.length), netLabel = c.network === "all" ? t("dash.balance.network.all") : D.chainLabel[c.network];
    var toolbar = '<div class="pr__toolbar"><div class="input-wrap pr__search">' + u.ic("search", "icon--sm") + '<input class="input input--search" type="search" placeholder="' + esc(t("wl.search")) + '" aria-label="' + esc(t("wl.search")) + '"></div>' +
      '<button type="button" id="wl-net" class="btn btn--sm" data-overlay="net-filter" aria-haspopup="menu">' + (c.network === "all" ? "" : chainLogo(c.network)) + "<span>" + esc(netLabel) + "</span>" + u.ic("chevron-down", "icon--sm") + "</button>" +
      '<div class="seg" role="group" aria-label="' + esc(t("wl.owner.label")) + '">' + ["all", "pool", "assigned"].map(function (o) { return '<button type="button" class="seg__btn" data-param="owner=' + o + '"' + (R.owner === o ? ' aria-pressed="true"' : "") + ">" + t("wl.owner." + o) + "</button>"; }).join("") + "</div>" +
      '<span class="selbar__sp"></span>' + u.btn({ kind: "ghost", size: "sm", icon: "plus", text: t("wl.action.evm"), overlay: "evm-add" }) + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "refresh", aria: t("wl.action.refresh") }) + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "download", aria: t("wl.action.export"), overlay: "export" }) + "</div>";
    var body;
    if (st === "loading") { body = skel(10); }
    else if (st === "error") { body = errorBox("wl.error.title", "wl.error.text"); }
    else if (st === "empty") { body = '<div class="empty empty--page">' + u.ic("wallets") + '<p class="empty__title">' + t("wl.empty.title") + '</p><p class="muted">' + t("wl.empty.text") + '</p><div class="row-actions">' + u.btn({ kind: "primary", icon: "plus", text: t("wl.action.generate"), overlay: "gen-config" }) + u.btn({ text: t("wl.action.import"), overlay: "import-pick" }) + "</div></div>"; }
    else if (!list.length) { body = '<div class="empty empty--page">' + u.ic("wallets") + '<p class="empty__title">' + t("wl.empty.pool") + "</p></div>"; }
    else {
      body = '<table class="tbl tbl--rows"><thead><tr><th class="col-check">' + u.check({ id: "ws-all", aria: t("wl.col.selectAll"), checked: ids === "*", attrs: "data-select-all" }) + "</th><th>" + t("wl.col.network") + "</th>" + S.th("label", t("wl.col.label")) + "<th>" + t("wl.col.address") + '</th><th class="col-profile">' + t("wl.col.profile") + "</th>" + S.th("usd", t("wl.col.value"), "right") + S.th("upd", t("wl.col.updated"), "col-upd") + '<th class="col-menu"></th></tr></thead><tbody>' +
        list.map(function (w, i) { return row(w, isSel(w, i)); }).join("") + "</tbody></table>";
    }
    var bar = '<div class="selbar"' + (sel ? " data-open" : "") + ' role="toolbar" aria-label="' + esc(t("common.selection")) + '"><span class="selbar__count">' + esc(t("pr.selected", { count: sel })) + '</span><span class="selbar__sp"></span>' +
      u.btn({ id: "bar-actions", iconOnly: true, icon: "more", aria: t("tx.menu.actions"), overlay: "wallet-menu", attrs: 'aria-haspopup="menu" title="' + esc(t("tx.menu.actions")) + '"' }) + u.btn({ icon: "profiles", text: t("wl.bar.assign"), overlay: "assign" }) + u.btn({ icon: "exchanges", text: t("wl.bar.batch"), go: "screen=batch" }) + u.btn({ icon: "download", text: t("wl.bar.export"), overlay: "export" }) + u.btn({ kind: "danger", icon: "trash", text: t("wl.bar.delete"), overlay: "delete-wallets" }) + u.btn({ kind: "ghost", iconOnly: true, icon: "x", aria: t("pr.bar.clear") }) + "</div>";
    var banner = st === "offline" ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(t("shell.stale.banner", { time: f.time(D.portfolio.staleIso) })) + "</p>" + u.btn({ text: t("common.button.retry"), icon: "refresh" }) + "</div>" : "";
    return { layout: "app", nav: "wallets", title: "shell.nav.wallets", actions: u.btn({ icon: "download", text: t("wl.action.import"), overlay: "import-pick" }) + u.btn({ kind: "primary", icon: "plus", text: t("wl.action.generate"), overlay: "gen-config" }),
      body: banner + '<section class="card pr__main wl__main">' + toolbar + '<div class="card__scroll pr__table">' + body + "</div>" + bar + "</section>" };
  };

  /* ---------- overlays: menus and panel ---------- */
  O.overlays["net-filter"] = function (c) {
    var items = [["all", null]].concat(D.networks.map(function (n) { return [n, n]; }));
    return '<div class="menu" role="menu" data-opening data-anchor="wl-net" data-place="bottom-start">' + items.map(function (i) {
      var label = i[0] === "all" ? t("dash.balance.network.all") : D.chainLabel[i[0]];
      return '<button type="button" class="menu__item" role="menuitemradio" aria-checked="' + (c.network === i[0]) + '" data-param="network=' + i[0] + '&overlay=">' + (i[1] ? chainLogo(i[1]) : u.ic("layout", "icon--sm")) + "<span>" + esc(label) + "</span>" + (c.network === i[0] ? '<span class="check-slot">' + u.ic("check", "icon--sm") + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  };
  function panel(c, mode) {
    var w = D.wallets[0], tab = mode.tab || (c.tab === "history" ? "history" : "tokens");
    var tabs = '<div class="tabs" role="tablist">' + ["tokens", "history"].map(function (k) { return '<button type="button" role="tab" class="tabs__tab" data-param="tab=' + k + '" aria-selected="' + (tab === k) + '">' + t("wl.panel." + k) + "</button>"; }).join("") + "</div>";
    var body;
    if (mode.loading) { body = skel(6); }
    else if (mode.error) { body = errorBox("wl.error.title", "wl.panel.error"); }
    else if (tab === "tokens") {
      body = '<table class="tbl tbl--rows"><thead><tr><th>' + t("wl.panel.asset") + '</th><th class="right">' + t("wl.panel.amount") + '</th><th class="right">' + t("wl.panel.price") + '</th><th class="right">' + t("wl.col.value") + "</th></tr></thead><tbody>" + D.walletTokens.map(function (x) {
        return '<tr><td><span class="cell">' + tokenLogo(x) + "<span>" + esc(x.sym) + '</span></span></td><td class="right">' + esc(num(x.amount)) + '</td><td class="right muted">' + esc(f.usd(x.cents, { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + '</td><td class="right">' + esc(usd(x.usd)) + "</td></tr>";
      }).join("") + "</tbody></table>";
    } else if (mode.noHistory) { body = '<div class="empty empty--page">' + u.ic("clock") + '<p class="muted">' + t("wl.panel.noHistory") + "</p></div>"; }
    else {
      body = '<table class="tbl tbl--rows"><thead><tr><th>' + t("wl.panel.when") + "</th><th>" + t("wl.panel.dir") + "</th><th>" + t("wl.panel.asset") + '</th><th class="right">' + t("wl.panel.amount") + '</th><th class="right">' + t("wl.panel.fee") + "</th><th>" + t("wl.panel.status") + "</th></tr></thead><tbody>" + D.walletHistory.map(function (h) {
        return '<tr><td class="muted">' + esc(new Intl.DateTimeFormat(O.lang === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false }).format(new Date(h.t))) + "</td><td>" + u.pill(h.dir === "in" ? "done" : "", t("wl.dir." + h.dir)) + "</td><td>" + esc(h.sym) + '</td><td class="right">' + esc(num(h.amount)) + '</td><td class="right muted">' + esc(num(h.fee)) + "</td><td>" + u.pill(h.st === "ok" ? "done" : "failed", t("wl.st." + h.st)) + "</td></tr>";
      }).join("") + "</tbody></table>";
    }
    return '<div class="overlay overlay--drawer" data-opening role="dialog" aria-modal="true" aria-label="' + esc(w.label) + '"><div class="overlay__scrim" data-close></div><aside class="drawer drawer--wide"><header class="drawer__head"><div class="cell">' + chainLogo(w.chain, true) + '<div class="wp__title"><h2 class="dialog__title ellipsis">' + esc(w.label) + '</h2><span class="cell mono muted">' + esc(w.addr) + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "copy", aria: t("wl.menu.copy") }) + "</span></div></div>" +
      u.btn({ kind: "ghost", iconOnly: true, icon: "x", aria: t("common.button.close"), close: true }) + '</header><div class="wp__sum"><div class="pf__stat"><span class="muted">' + t("wl.panel.total") + '</span><strong class="pf__big">' + esc(usd(w.usd)) + '</strong></div><div class="pf__stat"><span class="muted">' + t("wl.panel.profile") + "</span><strong>" + esc(w.profile) + "</strong></div></div>" +
      '<div class="row-actions">' + u.btn({ icon: "key", text: t("wl.menu.key"), overlay: "key-reveal" }) + u.btn({ icon: "send", text: t("wl.menu.send"), overlay: "send" }) + u.btn({ kind: "ghost", iconOnly: true, icon: "refresh", aria: t("wl.action.refresh") }) + "</div>" + tabs + '<div class="drawer__body">' + body + "</div></aside></div>";
  }
  O.overlays["wallet-panel"] = function (c) { return panel(c, {}); };
  O.overlays["wallet-panel-loading"] = function (c) { return panel(c, { loading: true }); };
  O.overlays["wallet-panel-error"] = function (c) { return panel(c, { error: true }); };
  O.overlays["wallet-panel-empty"] = function (c) { return panel(c, { tab: "history", noHistory: true }); };

  /* ---------- overlays: dialogs ---------- */
  var dlg = function (o) { return u.dialog(o); };
  function gen(step) {
    var total = 60, perNet = 10;
    if (step === "config") {
      return dlg({ wide: true, icon: "wallets", title: t("wl.gen.title"), body: t("wl.gen.lead"), content: '<div class="form"><div class="field"><span class="field__label">' + t("wl.gen.networks") + "</span>" + checks(D.networks.map(function (n) { return { id: "gn-" + n, label: D.chainLabel[n], on: true }; })) + "</div>" +
        u.field({ id: "g-count", label: t("wl.gen.count"), mono: true, value: String(perNet) }) + select("g-target", t("wl.gen.target"), [t("wl.gen.target.pool"), t("wl.gen.target.profiles")], t("wl.gen.target.pool")) + "</div>", footer: foot(t("wl.gen.next"), "primary", { overlay: "gen-preview" }) });
    }
    if (step === "preview") {
      return dlg({ wide: true, icon: "wallets", title: t("wl.gen.preview.title"), body: O.plural("wl.gen.total", total), content: '<dl class="kv">' + D.networks.map(function (n) { return "<div><dt>" + '<span class="cell">' + chainLogo(n) + "<span>" + esc(D.chainLabel[n]) + "</span></span></dt><dd>" + perNet + "</dd></div>"; }).join("") + "</dl>",
        footer: u.btn({ kind: "ghost", text: t("wl.gen.back"), overlay: "gen-config" }) + u.btn({ kind: "primary", text: t("wl.gen.run"), overlay: "gen-progress" }) });
    }
    if (step === "progress") {
      return dlg({ wide: true, icon: "wallets", title: t("wl.gen.title"), body: t("wl.gen.progress", { done: 38, total: total }), content: u.meter(63, false), footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) });
    }
    return dlg({ wide: true, icon: "check", title: t("wl.gen.done.title"), body: O.plural("wl.gen.done.body", total), footer: u.btn({ kind: "primary", text: t("common.button.close"), close: true }) });
  }
  O.overlays["gen-config"] = function () { return gen("config"); };
  O.overlays["gen-preview"] = function () { return gen("preview"); };
  O.overlays["gen-progress"] = function () { return gen("progress"); };
  O.overlays["gen-done"] = function () { return gen("done"); };

  function imp(step) {
    var file = '<div class="filerow">' + u.ic("file") + '<span class="filerow__name mono">keys-batch-03.txt</span><span class="muted">' + esc(O.plural("wl.imp.lines", 101)) + "</span></div>";
    var head = { wide: true, icon: "download", title: t("wl.imp.title"), body: t("wl.imp.lead") };
    if (step === "pick") { return dlg(Object.assign(head, { content: u.btn({ block: true, size: "lg", icon: "folder", text: t("wl.imp.choose"), overlay: "import-selected" }), footer: foot(t("wl.imp.run"), "primary", { disabled: true }) })); }
    if (step === "selected") { return dlg(Object.assign(head, { content: file, footer: foot(t("wl.imp.run"), "primary", { overlay: "import-loading" }) })); }
    if (step === "loading") { return dlg(Object.assign(head, { content: file + '<div class="auth__progress">' + u.meter(46, false) + '<p class="muted">' + t("wl.imp.loading", { percent: f.percent(0.46) }) + "</p></div>", footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) })); }
    var R = D.importReport, all = step === "allrejected", rej = all ? R.rejected.concat([{ line: 3, reason: "format" }, { line: 4, reason: "format" }]) : R.rejected;
    var list = '<div class="rejects">' + rej.map(function (r) { return '<div class="reject"><span class="mono">' + esc(t("wl.imp.line", { line: r.line })) + "</span><span>" + t("wl.imp.reason." + r.reason) + "</span></div>"; }).join("") + "</div>";
    var stats = '<div class="row-actions">' + u.pill(all ? "failed" : "done", t("wl.imp.accepted", { count: all ? 0 : R.accepted }), all ? "alert" : "check") + u.pill(rej.length ? "failed" : "", t("wl.imp.rejected", { count: rej.length }), "alert") + "</div>";
    var del = '<div class="banner">' + u.ic("alert") + '<div class="banner__text"><p><b>' + t("wl.imp.delete.title") + "</b></p><p>" + t("wl.imp.delete.text") + "</p></div></div>";
    return dlg({ wide: true, icon: all ? "alert" : "check", danger: all, title: t("wl.imp.report.title"), body: all ? t("wl.imp.allrej") : "", content: stats + list + (all ? "" : del),
      footer: all ? u.btn({ kind: "primary", text: t("common.button.close"), close: true }) : u.btn({ kind: "ghost", text: t("wl.imp.delete.keep"), close: true }) + u.btn({ kind: "danger", icon: "trash", text: t("wl.imp.delete.action"), close: true }) });
  }
  O.overlays["import-pick"] = function () { return imp("pick"); };
  O.overlays["import-selected"] = function () { return imp("selected"); };
  O.overlays["import-loading"] = function () { return imp("loading"); };
  O.overlays["import-report"] = function () { return imp("report"); };
  O.overlays["import-allrejected"] = function () { return imp("allrejected"); };

  function assign(err) {
    var c = '<div class="form">' + select("as-p", t("wl.asg.profile"), D.profiles.normal.map(function (p) { return p.name; }), "Farm 014") + "</div>" + (err ? '<div class="banner banner--bad">' + u.ic("alert") + '<p class="banner__text">' + t("wl.asg.error") + "</p></div>" : "");
    return dlg({ icon: "profiles", title: t("wl.asg.title"), body: t("wl.asg.body", { label: "Pool 0412" }), content: c, footer: foot(t("wl.asg.action"), "primary", { disabled: !!err }) });
  }
  O.overlays.assign = function () { return assign(false); };
  O.overlays["assign-error"] = function () { return assign(true); };
  O.overlays["key-reveal"] = function () { return dlg({ icon: "lock", title: t("wl.key.title"), body: t("wl.key.body"), content: u.field({ id: "kr-pw", label: t("access.unlock.field"), type: "password", toggle: true }), footer: foot(t("wl.key.action")) }); };
  O.overlays["key-shown"] = function () {
    return dlg({ danger: true, icon: "key", title: t("wl.key.title"), body: t("wl.key.hide", { s: 24 }), content: u.sumbox([[t("wl.col.label"), esc(D.wallets[0].label)], [t("wl.col.network"), esc(D.chainLabel[D.wallets[0].chain])]]) + u.drain(24) + '<div class="keybox mono">' + esc(D.privateKeySample) + '</div><div class="banner">' + u.ic("alert") + '<p class="banner__text">' + t("wl.key.warning") + "</p></div>",
      footer: u.btn({ kind: "ghost", text: t("common.button.close"), close: true }) + u.btn({ kind: "primary", icon: "copy", text: t("common.button.copy") }) });
  };
  function evm(res) {
    var n = D.evmNetworks[0], banner = res === "error" ? '<div class="banner banner--bad">' + u.ic("alert") + '<p class="banner__text">' + t("wl.evm.error") + "</p></div>" : (res === "ok" ? '<div class="banner banner--ok">' + u.ic("check") + '<p class="banner__text">' + t("wl.evm.ok") + "</p></div>" : "");
    return dlg({ wide: true, icon: "globe", title: t("wl.evm.title"), body: "", content: '<div class="form form--2">' + u.field({ id: "ev-name", label: t("wl.evm.name"), value: n.name }) + u.field({ id: "ev-id", label: t("wl.evm.chainId"), mono: true, value: String(n.chainId) }) +
      u.field({ id: "ev-rpc", label: t("wl.evm.rpc"), mono: true, value: "https://" + n.rpc }) + u.field({ id: "ev-sym", label: t("wl.evm.symbol"), mono: true, value: n.symbol }) + "</div>" + banner, footer: foot(t("wl.evm.check")) });
  }
  O.overlays["evm-add"] = function () { return evm(""); };
  O.overlays["evm-add-error"] = function () { return evm("error"); };
  O.overlays["evm-add-ok"] = function () { return evm("ok"); };
  function send(step) {
    if (step === "done") { return dlg({ icon: "check", title: t("wl.send.done.title"), body: "", content: '<dl class="kv"><div><dt>' + t("wl.send.done.hash") + '</dt><dd class="mono">0x9c4e…71ab</dd></div><div><dt>' + t("wl.send.amount") + "</dt><dd>0.40 ETH</dd></div></dl>", footer: u.btn({ kind: "primary", text: t("common.button.close"), close: true }) }); }
    var err = step === "error", signing = step === "signing";
    var form = '<div class="form">' + select("sd-from", t("wl.send.from"), [D.wallets[0].label], D.wallets[0].label) + u.field({ id: "sd-to", label: t("wl.send.to"), mono: true, value: err ? "0x12ab…zz" : "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8", error: err ? t("wl.send.error") : "", disabled: signing }) +
      '<div class="form form--2">' + select("sd-asset", t("wl.send.asset"), ["ETH", "USDC", "ARB", "OP"], "ETH") + u.field({ id: "sd-amt", label: t("wl.send.amount"), mono: true, value: "0.40", disabled: signing }) + "</div>" +
      '<dl class="kv"><div><dt>' + t("wl.send.fee") + "</dt><dd>0.0004 ETH · " + esc(f.usd(137, { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + "</dd></div><div><dt>" + t("wl.send.total") + "</dt><dd>0.4004 ETH</dd></div></dl></div>";
    return dlg({ wide: true, icon: "send", title: t("wl.send.title"), body: "", content: form, footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ kind: "primary", text: signing ? t("wl.send.signing") : t("wl.send.action"), loading: signing, disabled: err }) });
  }
  O.overlays.send = function () { return send("normal"); };
  O.overlays["send-error"] = function () { return send("error"); };
  O.overlays["send-signing"] = function () { return send("signing"); };
  O.overlays["send-done"] = function () { return send("done"); };
  /* ---------- export CSV (WL-11 and the profile list): the file is encrypted with the master password; a private key column is optional and gated ---------- */
  var T = O.tx;
  var KINDS = {
    wallets: { prefix: "export", order: function () { return T.CSV_COLUMNS; }, cols: ["address", "balances", "private_key", "network", "label", "profile", "value_usd"], first: 3, secret: "private_key", multi: ["balances"],
      labels: { address: "wl.col.address", balances: "wl.exp.col.balances", private_key: "wl.exp.col.key", network: "wl.col.network", label: "wl.col.label", profile: "wl.col.profile", value_usd: "wl.col.value" },
      defaults: ["address", "balances"], cells: function (x) { return T.csvCells(x); }, path: function () { return T.csvPath; }, noun: "wl.exp.done.wallets", history: true,
      scope: function (c) { var rows = c.state === "many" ? D.walletsMany : (c.state === "long" ? D.walletsLong : D.wallets), all = c.sel === null || c.sel === "*" || c.sel === "", list = all ? rows : T.selection(Object.assign({}, c, { src: "wallets" })).wallets; return { list: list, text: O.plural(all ? "wl.exp.scope.all" : "wl.exp.scope.sel", list.length) }; } },
    profiles: { prefix: "profile-export", order: function () { return T.CSV_PROFILE_COLUMNS; }, cols: ["name", "group", "wallets", "balances", "private_keys", "proxy", "accounts", "progress", "value_usd"], first: 5, secret: "private_keys", multi: ["wallets", "balances", "accounts"],
      labels: { name: "pr.col.profile", group: "pr.col.group", wallets: "pr.exp.col.wallets", balances: "wl.exp.col.balances", private_keys: "pr.exp.col.keys", proxy: "pr.col.proxy", accounts: "pr.exp.col.accounts", progress: "pr.col.progress", value_usd: "pr.col.value" },
      defaults: ["name", "group", "wallets", "balances"], cells: function (x) { return T.profileCells(x); }, path: function () { return T.csvProfilePath; }, noun: "pr.exp.done.profiles", history: false,
      scope: function (c) { var all = c.sel === null || c.sel === "*" || c.sel === "", list = T.selectedProfiles(c); return { list: list, text: O.plural(all ? "pr.exp.scope.all" : "pr.exp.scope.sel", list.length) }; } }
  };
  /* the header and sample rows exactly as the file will have them; a secret cell is a placeholder, the core writes the real one */
  function csvPreview(data, cols) {
    var shown = data.order.filter(function (k) { return cols.indexOf(k) >= 0; });
    return '<table class="tbl csvprev__t"><thead><tr>' + shown.map(function (k) { return '<th class="mono">' + k + "</th>"; }).join("") + "</tr></thead><tbody>" + data.rows.map(function (r) {
      return "<tr>" + shown.map(function (k) { return k === data.secret ? '<td class="muted">' + esc(t("wl.exp.preview.key")) + "</td>" : (data.multi.indexOf(k) >= 0 ? '<td><pre class="csvcell">' + esc(r[k]) + "</pre></td>" : '<td class="mono">' + esc(r[k]) + "</td>"); }).join("") + "</tr>";
    }).join("") + "</tbody></table>";
  }
  /* the live state of the dialog: the preview follows the chosen columns, the key gate follows the secret column, Export needs the master password (and the word with keys) */
  O.tx.exportLive = function () {
    var root = document.querySelector("[data-export]");
    if (!root) { return; }
    var data = JSON.parse(root.getAttribute("data-csv")), cols = [].map.call(root.querySelectorAll("[data-col]:checked"), function (x) { return x.getAttribute("data-col"); });
    var hist = (root.querySelector('input[name="exwhat"]:checked') || {}).value === "history", keys = cols.indexOf(data.secret) >= 0 && !hist;
    root.querySelector("#ex-cols").hidden = hist; if (root.querySelector("#ex-hist")) { root.querySelector("#ex-hist").hidden = !hist; } root.querySelector("#ex-gate").hidden = !keys;
    root.querySelector("#ex-prev").innerHTML = csvPreview(data, cols);
    var pw = document.getElementById("ex-pw"), word = document.getElementById("ex-word"), go = document.getElementById("ex-go");
    go.disabled = !pw.value || (keys && word.value !== root.getAttribute("data-word")) || (!hist && !cols.length);
    go.setAttribute("data-overlay", data.prefix + (keys ? "-done-keys" : "-done"));
  };
  /* mode: normal (nothing typed), ready (password typed), keys (key column on), keys-ready (password and word typed), done, done-keys */
  function exportDialog(c, mode, kind) {
    var K = KINDS[kind], sc = K.scope(c), keysOn = mode === "keys" || mode === "keys-ready" || mode === "done-keys", typed = mode === "ready" || mode === "keys-ready", word = t("wl.exp.keys.word");
    var cols = K.defaults.concat(keysOn ? [K.secret] : []), order = K.order();
    if (mode === "done" || mode === "done-keys") {
      var used = order.filter(function (k) { return cols.indexOf(k) >= 0; });
      return dlg({ icon: "check", title: t("wl.exp.done.title"), body: "", content: u.sumbox([[t("wl.exp.done.file"), esc(K.path()), "addr"], [t(K.noun), esc(f.number(sc.list.length))], [t("wl.exp.done.cols"), esc(used.join(", ")), "addr"], [t("wl.exp.done.enc"), esc(t("wl.exp.done.encv"))]]) +
        (keysOn ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(t("wl.exp.done.keys")) + "</p></div>" : ""), footer: u.btn({ kind: "primary", text: t("wl.exp.done.close"), close: true }) });
    }
    var rows = sc.list.slice(0, 2).map(K.cells), data = { rows: rows, order: order, secret: K.secret, multi: K.multi, prefix: K.prefix };
    var radio = function (v, label, on) { return '<label class="choice"><input type="radio" name="exwhat" value="' + v + '"' + (on ? " checked" : "") + '><span class="choice__mark"></span><span class="choice__text">' + label + "</span></label>"; };
    var colCheck = function (k) { return u.check({ id: "exc-" + k, label: t(K.labels[k]), checked: cols.indexOf(k) >= 0, attrs: 'data-col="' + k + '"' }); };
    var checksHtml = '<div class="checks">' + K.cols.slice(0, K.first).map(colCheck).join("") + '</div><div class="checks checks--4">' + K.cols.slice(K.first).map(colCheck).join("") + "</div>";
    var gate = '<div class="exgate" id="ex-gate"' + (keysOn ? "" : " hidden") + '><div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(t("wl.exp.keys.warn")) + "</p></div>" +
      u.field({ id: "ex-word", label: t("wl.exp.keys.prompt", { word: word }), mono: true, placeholder: word, value: mode === "keys-ready" ? word : "" }) + "</div>";
    var pw = u.field({ id: "ex-pw", label: t("access.unlock.field"), type: "password", toggle: true, hint: t("wl.exp.pw.hint"), value: typed ? "harbor-lamp-4821" : "" });
    var place = '<div class="field"><span class="field__label">' + t("st.exp.place") + '</span><div class="filerow">' + u.ic("file", "icon--sm") + '<span class="filerow__name mono" title="' + esc(K.path()) + '">' + esc(K.path()) + "</span>" + u.btn({ kind: "ghost", size: "sm", text: t("st.exp.choose") }) + "</div></div>";
    var content = '<div class="form" data-export data-csv="' + esc(JSON.stringify(data)) + '" data-word="' + esc(word) + '"><dl class="kv"><div><dt>' + t("wl.exp.scope") + "</dt><dd>" + esc(sc.text) + "</dd></div></dl>" +
      (K.history ? '<div class="field"><span class="field__label">' + t("wl.exp.what") + '</span><div class="choices choices--row">' + radio("wallets", t("wl.exp.wallets"), true) + radio("history", t("wl.exp.history"), false) + "</div></div>" : "") +
      '<div id="ex-cols" class="form"><div class="field"><span class="field__label">' + t("wl.exp.columns") + "</span>" + checksHtml + '</div><div class="field"><span class="field__label">' + t("wl.exp.preview") + '</span><div class="csvprev" id="ex-prev">' + csvPreview(data, cols) + "</div></div></div>" +
      (K.history ? '<p class="muted" id="ex-hist" hidden>' + t("wl.exp.hist.note") + "</p>" : "") + pw + gate + place + "</div>";
    var go = typed ? (keysOn ? K.prefix + "-done-keys" : K.prefix + "-done") : (keysOn ? K.prefix + "-done-keys" : K.prefix + "-done");
    return dlg({ wide: true, tall: true, icon: "download", title: t("wl.exp.title"), body: t("wl.exp.note"), content: content,
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "ex-go", kind: "primary", text: t("wl.exp.action"), disabled: !typed, overlay: go }) });
  }
  ["wallets", "profiles"].forEach(function (kind) {
    var pre = KINDS[kind].prefix;
    O.overlays[pre] = function (c) { return exportDialog(c, "normal", kind); };
    O.overlays[pre + "-ready"] = function (c) { return exportDialog(c, "ready", kind); };
    O.overlays[pre + "-keys"] = function (c) { return exportDialog(c, "keys", kind); };
    O.overlays[pre + "-keys-ready"] = function (c) { return exportDialog(c, "keys-ready", kind); };
    O.overlays[pre + "-done"] = function (c) { return exportDialog(c, "done", kind); };
    O.overlays[pre + "-done-keys"] = function (c) { return exportDialog(c, "done-keys", kind); };
  });
  O.overlays["delete-wallets"] = function () { return dlg({ danger: true, icon: "trash", title: O.plural("wl.del.title", 3), body: t("wl.del.body"), footer: foot(O.plural("wl.del.action", 3), "danger") }); };
})();
