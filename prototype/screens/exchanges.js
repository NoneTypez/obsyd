/* Module 4: exchanges (EX-01…EX-11). List, exchange card with four tabs, and all dialogs. */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var TABS = ["accounts", "balances", "addresses", "spot"];
  var usd = function (c) { return f.usd(c); };
  var usd2 = function (c) { return f.usd(c, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var num = function (n) { return f.number(n, { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 4 }); };
  var exOf = function (id) { return D.exchanges.filter(function (e) { return e.id === id; })[0] || D.exchanges[0]; };
  var chainLogo = function (c) { return '<img class="logo" src="assets/logos/' + D.chainLogo[c] + '.svg" alt="">'; };
  var exLogo = function (e, big) {
    return e.logo ? '<img class="logo' + (big ? " logo--lg" : "") + '" src="assets/logos/' + e.logo + '.svg" alt="">' : '<span class="logo logo--mono' + (big ? " logo--lg" : "") + '" aria-hidden="true">' + esc(e.mono) + "</span>";
  };
  var tokLogo = function (x) { return x.logo ? '<img class="logo" src="assets/logos/' + x.logo + '.svg" alt="">' : '<span class="logo logo--mono" aria-hidden="true">' + esc(x.sym.slice(0, 2)) + "</span>"; };
  var skel = function (n) { var r = ""; for (var i = 0; i < n; i++) { r += '<div class="skelrow"><span class="skeleton" style="--sk:4%"></span><span class="skeleton" style="--sk:34%"></span><span class="skeleton" style="--sk:14%"></span><span class="skeleton" style="--sk:20%"></span><span class="skeleton" style="--sk:12%"></span></div>'; } return r; };
  var errorBox = function (title, text) { return '<div class="empty empty--page">' + u.ic("alert") + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>"; };
  var select = function (id, label, options, sel) { return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '">' + options.map(function (o) { return "<option" + (o === sel ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>"; };
  var foot = function (ok, kind, extra) { return u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn(Object.assign({ kind: kind || "primary", text: ok }, extra || {})); };
  var banner = function (kind, text, title) { return '<div class="banner' + (kind ? " banner--" + kind : "") + '">' + u.ic(kind === "ok" ? "check" : "alert") + '<div class="banner__text">' + (title ? "<p><b>" + esc(title) + "</b></p>" : "") + "<p>" + esc(text) + "</p></div></div>"; };
  var staleBanner = function (text) { return '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(text) + "</p>" + u.btn({ text: t("common.button.retry"), icon: "refresh" }) + "</div>"; };
  var statusPill = function (s) { return s === "ok" ? u.pill("done", t("ex.status.ok"), "check") : (s === "down" ? u.pill("failed", t("ex.status.down"), "alert") : u.pill("", t("ex.status.off"))); };
  var rightPill = function (p) { return p === "withdraw" ? u.pill("stopped", t("ex.right.withdraw"), "alert") : u.pill("", t("ex.right." + p)); };
  var accounts = function (c) { return c.state === "long" ? D.exAccounts.long : D.exAccounts.normal; };
  var accLabel = function (id) { var all = D.exAccounts.normal.concat(D.exAccounts.long), a = all.filter(function (x) { return x.id === id; })[0]; return a ? a.label : id; };

  /* ---------- EX-01: list ---------- */
  function exRow(e) {
    var on = e.status !== "off";
    return '<tr data-row><td><span class="cell">' + exLogo(e) + (on ? '<button type="button" class="rowlink" data-go="screen=exchange&ex=' + e.id + '&tab=accounts"><span class="ellipsis">' + esc(e.name) + "</span></button>" : "<span>" + esc(e.name) + "</span>") + "</span></td><td>" + statusPill(e.status) + "</td>" +
      '<td class="right">' + (on ? e.accounts : '<span class="muted">—</span>') + '</td><td class="right">' + (on ? esc(t("ex.coverage", { done: e.withAddr, total: D.portfolio.walletCount })) : '<span class="muted">—</span>') + '</td><td class="right">' + (on ? esc(usd(e.usd)) : '<span class="muted">—</span>') + '</td><td class="col-upd muted">' + (on ? esc(f.time(e.upd)) : "") + '</td><td class="right">' +
      (on ? u.btn({ id: "exrow-" + e.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "ex-menu", target: e.id }) : u.btn({ size: "sm", text: t("ex.action.connect"), overlay: "connect", target: e.id })) + "</td></tr>";
  }
  O.screens.exchanges = function (c) {
    var st = c.state, body;
    var actions = u.btn({ icon: "refresh", text: t("ex.action.refresh") }) + u.btn({ kind: "primary", icon: "plus", text: t("ex.action.connectNew"), overlay: "connect" });
    if (st === "loading") { body = skel(8); }
    else if (st === "error") { body = errorBox("ex.error.title", "ex.error.text"); }
    else if (st === "empty") {
      body = '<div class="empty empty--page">' + u.ic("exchanges") + '<p class="empty__title">' + t("ex.empty.title") + '</p><p class="muted">' + t("ex.empty.text") + '</p><div class="row-actions row-actions--wrap">' +
        D.exchanges.map(function (e) { return '<button type="button" class="btn btn--sm" data-overlay="connect" data-target="' + e.id + '">' + exLogo(e) + "<span>" + esc(e.name) + "</span></button>"; }).join("") + "</div></div>";
    } else {
      body = '<table class="tbl tbl--rows"><thead><tr><th>' + t("ex.col.exchange") + "</th><th>" + t("ex.col.status") + '</th><th class="right">' + t("ex.col.accounts") + '</th><th class="right">' + t("ex.col.coverage") + '</th><th class="right">' + t("ex.col.balance") + '</th><th class="col-upd">' + t("ex.col.updated") + '</th><th class="col-menu"></th></tr></thead><tbody>' +
        D.exchanges.map(exRow).join("") +
        '<tr class="is-missing"><td colspan="7"><button type="button" class="rowlink" data-go="screen=plugins&tab=adapters"><span class="cell"><span class="logo logo--mono" aria-hidden="true">' + u.ic("plugins", "icon--sm") + '</span><span>' + t("ex.custom") + "</span></span></button></td></tr></tbody></table>";
    }
    var note = st === "offline" ? staleBanner(t("shell.stale.banner", { time: f.time(D.portfolio.staleIso) })) : "";
    return { layout: "app", nav: "exchanges", title: "shell.nav.exchanges", actions: actions, body: note + '<section class="card pr__main"><div class="card__scroll pr__table ex__list">' + body + "</div></section>" };
  };

  /* ---------- EX-03: exchange card ---------- */
  function accountsTab(c, e) {
    var st = c.state, list = accounts(c);
    if (st === "loading") { return skel(6); }
    if (st === "error") { return errorBox("ex.error.tab", "ex.acc.error"); }
    if (st === "empty") { list = list.slice(0, 1); }
    var S = u.sorter(c, { def: { key: "usd", dir: "desc" }, text: ["label"], cols: { label: function (a) { return a.label; }, wallets: function (a) { return a.wallets; }, usd: function (a) { return a.usd; } } });
    var rows = S.rows(list).map(function (a) {
      return '<tr data-row><td><span class="cell"><span class="ellipsis">' + esc(a.label) + "</span>" + u.pill(a.kind === "main" ? "run" : "", t("ex.kind." + a.kind)) + '</span></td><td class="mono muted">' + esc(a.uid) + '</td><td><button type="button" class="btn btn--ghost btn--sm rights-btn" data-overlay="perm-info" data-target="' + a.id + '" aria-haspopup="dialog" aria-label="' + esc(t("ex.acc.rights.open", { label: a.label })) + '"><span class="pills">' + a.perms.map(rightPill).join("") + '</span></button></td><td class="right">' + a.wallets + '</td><td class="right">' + esc(usd(a.usd)) + '</td><td class="right">' +
        u.btn({ id: "accrow-" + a.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "acc-menu", target: a.id }) + "</td></tr>";
    }).join("");
    var table = '<table class="tbl tbl--rows"><thead><tr>' + S.th("label", t("ex.acc.col.account")) + "<th>" + t("ex.acc.col.uid") + "</th><th>" + t("ex.acc.col.rights") + "</th>" + S.th("wallets", t("ex.acc.col.wallets"), "right") + S.th("usd", t("ex.col.balance"), "right") + '<th class="col-menu"></th></tr></thead><tbody>' + rows + "</tbody></table>";
    var hint = st === "empty" ? '<div class="empty empty--inline">' + u.ic("users") + '<p class="empty__title">' + t("ex.acc.empty.title") + '</p><p class="muted">' + t("ex.acc.empty.text") + "</p></div>" : "";
    var pass = e.pass ? '<p class="muted ex__note">' + u.ic("key", "icon--sm") + "<span>" + t("ex.acc.passNote") + "</span></p>" : "";
    return table + hint + pass;
  }
  function balancesTab(c) {
    var st = c.state;
    if (st === "loading") { return skel(8); }
    if (st === "error") { return errorBox("ex.error.tab", "ex.bal.error"); }
    if (st === "empty") { return '<div class="empty empty--page">' + u.ic("wallets") + '<p class="empty__title">' + t("ex.bal.empty") + "</p></div>"; }
    var S = u.sorter(c, { def: { key: "usd", dir: "desc" }, text: ["sym"], cols: { sym: function (x) { return x.sym; }, free: function (x) { return x.free; }, usd: function (x) { return x.usd; } } });
    var list = S.rows(st === "many" ? D.exBalances.many : D.exBalances.normal);
    return '<table class="tbl tbl--rows"><thead><tr>' + S.th("sym", t("ex.bal.col.asset")) + S.th("free", t("ex.bal.col.free"), "right") + '<th class="right">' + t("ex.bal.col.locked") + '</th><th class="right">' + t("ex.bal.col.price") + '</th>' + S.th("usd", t("ex.col.balance"), "right") + "</tr></thead><tbody>" + list.map(function (x) {
      return '<tr data-row><td><span class="cell">' + tokLogo(x) + "<span>" + esc(x.sym) + '</span></span></td><td class="right">' + esc(num(x.free)) + '</td><td class="right muted">' + esc(num(x.locked)) + '</td><td class="right muted">' + esc(usd2(x.cents)) + '</td><td class="right">' + esc(usd(x.usd)) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function addrRows(c) {
    var src = c.state === "many" ? D.exAddr.many : (c.state === "long" ? D.exAddr.long : D.exAddr.normal), miss = c.state === "missing" || c.owner === "missing";
    return { list: miss ? src.filter(function (r) { return !r.addr; }) : src, missing: miss, all: src };
  }
  function addrRow(r, selected) {
    var srcCell = r.addr ? u.pill("", t("ex.src." + r.src)) : u.pill("stopped", t("ex.addr.missing"), "alert");
    return '<tr data-row><td class="col-check">' + u.check({ id: "ea-" + r.id, aria: t("wl.col.select"), checked: selected, attrs: "data-select" }) + '</td><td><span class="cell">' + chainLogo(r.chain) + '<span class="ellipsis">' + esc(r.wallet) + '</span></span></td><td><span class="ellipsis">' + esc(accLabel(r.acc)) + "</span></td><td>" +
      (r.addr ? '<span class="cell mono muted"><span class="ellipsis">' + esc(r.addr) + "</span>" + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "copy", aria: t("wl.menu.copy") }) + "</span>" : '<span class="muted">—</span>') + '</td><td class="mono muted col-memo"><span class="ellipsis">' + esc(r.memo || "—") + "</span></td><td>" + srcCell + '</td><td class="right">' +
      u.btn({ id: "adrow-" + r.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "addr-menu", target: r.id }) + "</td></tr>";
  }
  function addressesTab(c, e) {
    var st = c.state;
    if (st === "loading") { return { body: skel(9), sel: 0 }; }
    if (st === "error") { return { body: errorBox("ex.error.tab", "ex.addr.error"), sel: 0 }; }
    if (st === "empty") {
      return { sel: 0, body: '<div class="empty empty--page">' + u.ic("link") + '<p class="empty__title">' + t("ex.addr.empty.title") + '</p><p class="muted">' + t("ex.addr.empty.text") + '</p><div class="row-actions">' + u.btn({ kind: "primary", icon: "plus", text: t("ex.addr.set"), overlay: "addr-edit" }) + u.btn({ icon: "file", text: t("ex.addr.csv"), overlay: "csv-pick" }) + u.btn({ icon: "download", text: t("ex.addr.pull"), overlay: e.api === "yes" ? "pull-loading" : "pull-unsupported" }) + "</div></div>" };
    }
    var R = addrRows(c), sel = st === "selected" ? 3 : 0, S = u.sorter(c, { def: { key: "", dir: "asc" }, text: ["wallet"], cols: { wallet: function (r) { return r.wallet; } } });
    var table = '<table class="tbl tbl--rows tbl--fixed"><thead><tr><th class="col-check">' + u.check({ id: "ea-all", aria: t("wl.col.selectAll"), attrs: "data-select-all" }) + '</th>' + S.th("wallet", t("ex.addr.col.wallet"), "col-wallet") + '<th class="col-account">' + t("ex.addr.col.account") + '</th><th class="col-addr">' + t("ex.addr.col.address") + '</th><th class="col-memo">' + t("ex.addr.col.memo") + '</th><th class="col-src">' + t("ex.addr.col.source") + '</th><th class="col-menu"></th></tr></thead><tbody>' +
      S.rows(R.list).map(function (r, i) { return addrRow(r, i < sel); }).join("") + "</tbody></table>";
    return { body: table, sel: sel };
  }
  function spotTab(c) {
    var st = c.state, sel = st === "selected" ? D.exSell.orders : 0;
    if (st === "loading") { return { body: skel(8), sel: 0 }; }
    if (st === "error") { return { body: errorBox("ex.error.tab", "ex.spot.error"), sel: 0 }; }
    if (st === "empty") { return { body: '<div class="empty empty--page">' + u.ic("exchanges") + '<p class="empty__title">' + t("ex.spot.empty") + "</p></div>", sel: 0 }; }
    var S = u.sorter(c, { def: { key: "usd", dir: "desc" }, text: ["sym"], cols: { sym: function (x) { return x.sym; }, amount: function (x) { return x.amount; }, accounts: function (x) { return x.accounts; }, usd: function (x) { return x.usd; } } });
    return { sel: sel, body: '<table class="tbl tbl--rows"><thead><tr><th class="col-check">' + u.check({ id: "es-all", aria: t("wl.col.selectAll"), attrs: "data-select-all" }) + "</th>" + S.th("sym", t("ex.bal.col.asset")) + S.th("amount", t("ex.spot.col.amount"), "right") + S.th("accounts", t("ex.spot.col.accounts"), "right") + '<th class="right">' + t("ex.bal.col.price") + '</th>' + S.th("usd", t("ex.col.balance"), "right") + '<th class="col-menu"></th></tr></thead><tbody>' + S.rows(D.exSpot).map(function (x, i) {
      return '<tr data-row><td class="col-check">' + u.check({ id: "es-" + x.sym, aria: t("wl.col.select"), checked: st === "selected" && D.exSell.rows.some(function (r) { return r.sym === x.sym; }), attrs: "data-select" }) + '</td><td><span class="cell">' + tokLogo(x) + "<span>" + esc(x.sym) + '</span></span></td><td class="right">' + esc(num(x.amount)) + '</td><td class="right muted">' + x.accounts + '</td><td class="right muted">' + esc(usd2(x.cents)) + '</td><td class="right">' + esc(usd(x.usd)) + '</td><td class="right">' +
        u.btn({ id: "sprow-" + x.sym, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "spot-menu", target: x.sym }) + "</td></tr>";
    }).join("") + "</tbody></table>" };
  }
  var search = function (key) { return '<div class="input-wrap pr__search">' + u.ic("search", "icon--sm") + '<input class="input input--search" type="search" placeholder="' + esc(t(key)) + '" aria-label="' + esc(t(key)) + '"></div>'; };

  O.screens.exchange = function (c) {
    var e = exOf(c.ex), tab = TABS.indexOf(c.tab) >= 0 ? c.tab : "accounts", st = c.state, toolbar = "", body, sel = 0, bar = "";
    var miss = D.exCounts.without;
    if (tab === "accounts") {
      toolbar = '<div class="pr__toolbar">' + search("ex.acc.search") + '<span class="selbar__sp"></span>' + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "refresh", aria: t("ex.action.refresh") }) + u.btn({ size: "sm", icon: "plus", text: t("ex.acc.add"), overlay: "account-add" }) + "</div>";
      body = accountsTab(c, e);
    } else if (tab === "balances") {
      toolbar = '<div class="pr__toolbar">' + search("ex.bal.search") + '<div class="ex__select">' + '<div class="select-wrap"><select class="input input--sm" aria-label="' + esc(t("ex.bal.account")) + '"><option>' + esc(D.exAccounts.normal[0].label) + "</option>" + D.exAccounts.normal.slice(1).map(function (a) { return "<option>" + esc(a.label) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>" + '<span class="selbar__sp"></span>' + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "refresh", aria: t("ex.action.refresh") }) + "</div>";
      body = balancesTab(c);
    } else if (tab === "addresses") {
      var R = addrRows(c), A = addressesTab(c, e); body = A.body; sel = A.sel;
      toolbar = '<div class="pr__toolbar">' + search("ex.addr.search") +
        '<div class="seg" role="group" aria-label="' + esc(t("ex.addr.show")) + '">' + ["all", "missing"].map(function (o) { return '<button type="button" class="seg__btn" data-param="owner=' + o + '"' + ((R.missing ? "missing" : "all") === o ? ' aria-pressed="true"' : "") + ">" + t("ex.addr.show." + o) + "</button>"; }).join("") + "</div>" +
        (st === "empty" || st === "loading" || st === "error" ? "" : '<button type="button" class="btn btn--sm" data-overlay="skipped">' + u.ic("alert", "icon--sm") + "<span>" + esc(O.plural("ex.addr.missingBtn", miss)) + "</span></button>") +
        '<span class="selbar__sp"></span>' + u.btn({ size: "sm", icon: "plus", text: t("ex.addr.set"), overlay: "addr-edit" }) + u.btn({ size: "sm", icon: "file", text: t("ex.addr.csv"), overlay: "csv-pick" }) + u.btn({ size: "sm", icon: "download", text: t("ex.addr.pull"), overlay: e.api === "yes" ? "pull-loading" : "pull-unsupported" }) + "</div>";
      bar = '<div class="selbar"' + (sel ? " data-open" : "") + ' role="toolbar" aria-label="' + esc(t("common.selection")) + '"><span class="selbar__count">' + esc(t("pr.selected", { count: sel })) + '</span><span class="selbar__sp"></span>' + u.btn({ icon: "send", text: t("ex.bar.deposit"), overlay: "deposit" }) + u.btn({ kind: "danger", icon: "trash", text: t("ex.bar.clear"), overlay: "addr-clear" }) + u.btn({ kind: "ghost", iconOnly: true, icon: "x", aria: t("pr.bar.clear") }) + "</div>";
    } else {
      var S = spotTab(c); body = S.body; sel = S.sel;
      toolbar = '<div class="pr__toolbar">' + search("ex.spot.search") + '<span class="selbar__sp"></span>' + u.btn({ size: "sm", icon: "plus", text: t("ex.spot.order"), overlay: "order" }) + "</div>";
      bar = '<div class="selbar"' + (sel ? " data-open" : "") + ' role="toolbar" aria-label="' + esc(t("common.selection")) + '"><span class="selbar__count">' + esc(t("pr.selected", { count: sel })) + '</span><span class="selbar__sp"></span>' + u.btn({ kind: "primary", icon: "exchanges", text: t("ex.spot.sell"), overlay: "sell-config" }) + u.btn({ kind: "ghost", iconOnly: true, icon: "x", aria: t("pr.bar.clear") }) + "</div>";
    }
    var tabs = '<div class="pf__tabs"><div class="tabs" role="tablist">' + TABS.map(function (k) { return '<button type="button" role="tab" class="tabs__tab" data-param="tab=' + k + '&owner=all" aria-selected="' + (tab === k) + '">' + t("ex.tab." + k) + "</button>"; }).join("") + "</div></div>";
    var sum = '<div class="pf__sum"><div class="pf__stat"><span class="muted">' + t("ex.col.status") + "</span><span>" + statusPill(e.status) + '</span></div><div class="pf__stat"><span class="muted">' + t("ex.col.balance") + '</span><strong class="pf__big">' + esc(usd(e.usd)) + '</strong></div><div class="pf__stat"><span class="muted">' + t("ex.col.accounts") + "</span><strong>" + e.accounts + '</strong></div><div class="pf__stat"><span class="muted">' + t("ex.col.coverage") + "</span><strong>" + esc(t("ex.coverage", { done: e.withAddr, total: D.portfolio.walletCount })) + '</strong></div><div class="pf__stat"><span class="muted">' + t("ex.col.updated") + "</span><strong>" + esc(f.time(e.upd)) + "</strong></div></div>";
    var note = e.status === "down" || st === "offline" ? staleBanner(e.status === "down" ? t("ex.down.banner", { name: e.name, time: f.time(e.upd) }) : t("shell.stale.banner", { time: f.time(D.portfolio.staleIso) })) : "";
    return { layout: "app", nav: "exchanges", titleText: e.name, crumb: u.btn({ kind: "ghost", size: "sm", icon: "arrow-left", text: t("shell.nav.exchanges"), go: "screen=exchanges" }),
      actions: u.btn({ icon: "download", text: t("ex.action.withdraw"), overlay: "withdraw" }) + u.btn({ kind: "primary", icon: "send", text: t("ex.action.deposit"), overlay: "deposit" }),
      body: note + '<section class="card pf ex">' + sum + tabs + toolbar + '<div class="card__scroll pr__table ex__table">' + body + "</div>" + bar + "</section>" };
  };

  /* ---------- menus ---------- */
  var menu = function (anchor, items, place) {
    return '<div class="menu" role="menu" data-opening data-anchor="' + anchor + '" data-place="' + (place || "bottom-end") + '">' + items.map(function (m) {
      if (m === "sep") { return '<div class="menu__sep"></div>'; }
      return '<button type="button" class="menu__item' + (m[3] ? " menu__item--danger" : "") + '" role="menuitem"' + (m[2] ? ' data-overlay="' + m[2] + '"' : "") + (m[2] && m[4] ? ' data-target="' + m[4] + '"' : "") + ">" + u.ic(m[1], "icon--sm") + "<span>" + t(m[0]) + "</span></button>";
    }).join("") + "</div>";
  };
  O.overlays["ex-menu"] = function (c) { var id = c.target || "binance"; return menu("exrow-" + id, [["ex.menu.open", "exchanges"], ["ex.menu.refresh", "refresh"], ["ex.menu.edit", "key", "connect", false, id], "sep", ["ex.menu.disconnect", "trash", "disconnect", true, id]]); };
  O.overlays["acc-menu"] = function (c) { var id = c.target || "a1"; return menu("accrow-" + id, [["ex.accmenu.edit", "key", "account-add"], ["ex.accmenu.addresses", "link"], "sep", ["ex.accmenu.remove", "trash", "acc-remove", true, id]]); };
  O.overlays["addr-menu"] = function (c) { var id = c.target || "d0"; return menu("adrow-" + id, [["ex.addrmenu.edit", "edit", "addr-edit"], ["wl.menu.copy", "copy"], "sep", ["ex.addrmenu.clear", "trash", "addr-clear", true]]); };
  O.overlays["spot-menu"] = function (c) { var id = c.target || "ARB"; return menu("sprow-" + id, [["ex.spotmenu.sell", "exchanges", "order"], ["ex.spotmenu.sellAll", "send", "sell-config"]]); };

  /* ---------- EX-02: connect ---------- */
  var dlg = function (o) { return u.dialog(o); };
  function connect(res, c) {
    var e = exOf(c.target || "bingx"), checking = res === "checking", ok = res === "ok" || res === "withdraw";
    var form = '<div class="form">' + u.field({ id: "cn-label", label: t("ex.conn.label"), value: t("ex.kind.main") }) + u.field({ id: "cn-key", label: t("ex.conn.key"), mono: true, value: "mx0vGLd5…p7Qa", disabled: checking }) +
      u.field({ id: "cn-secret", label: t("ex.conn.secret"), type: "password", toggle: true, value: "secret-demo-value", disabled: checking }) + (e.pass ? u.field({ id: "cn-pass", label: t("ex.conn.pass"), type: "password", toggle: true, value: "passphrase", hint: t("ex.conn.passHint"), disabled: checking }) : "") + "</div>";
    var out = "";
    if (checking) { out = '<div class="auth__progress">' + u.meter(52, false) + '<p class="muted">' + t("ex.conn.checking", { name: e.name }) + "</p></div>"; }
    if (ok) {
      out = banner("ok", t("ex.conn.ok.text", { count: 3 }), t("ex.conn.ok.title", { name: e.name })) + '<div class="row-actions row-actions--wrap">' + rightPill("read") + rightPill("trade") + (res === "withdraw" ? rightPill("withdraw") : "") + "</div>" + (res === "withdraw" ? banner("", t("ex.conn.withdrawWarn")) : "");
    }
    if (res === "error") { out = banner("bad", t("ex.conn.error.text", { name: e.name }), t("ex.conn.error.title")); }
    return dlg({ wide: true, icon: "exchanges", title: t("ex.conn.title", { name: e.name }), body: t("ex.conn.lead", { name: e.name }), content: form + out,
      footer: ok ? u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ kind: "primary", text: t("ex.conn.save", { name: e.name }), close: true }) : u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ kind: "primary", icon: checking ? "" : "shield", text: checking ? t("ex.conn.checkingBtn") : t("ex.conn.check"), loading: checking, overlay: checking ? "" : "connect-ok" }) });
  }
  O.overlays.connect = function (c) { return connect("", c); };
  O.overlays["connect-pass"] = function (c) { return connect("", c); };
  O.overlays["connect-checking"] = function (c) { return connect("checking", c); };
  O.overlays["connect-ok"] = function (c) { return connect("ok", c); };
  O.overlays["connect-withdraw"] = function (c) { return connect("withdraw", c); };
  O.overlays["connect-error"] = function (c) { return connect("error", c); };
  O.overlays.disconnect = function (c) { var e = exOf(c.target || "binance"); return dlg({ danger: true, icon: "trash", title: t("ex.disc.title", { name: e.name }), body: t("ex.disc.body", { name: e.name }), footer: foot(t("ex.disc.action"), "danger", { close: true }) }); };
  O.overlays["account-add"] = function () {
    return dlg({ wide: true, icon: "key", title: t("ex.accadd.title"), body: t("ex.accadd.lead"), content: '<div class="form"><div class="form form--2">' + u.field({ id: "aa-label", label: t("ex.conn.label"), value: "Farm 043 deposit" }) + u.field({ id: "aa-uid", label: t("ex.acc.col.uid"), mono: true, value: "48211502" }) + "</div>" + u.field({ id: "aa-key", label: t("ex.conn.key"), mono: true, value: "Sub0vGLd5…p7Qa" }) + u.field({ id: "aa-secret", label: t("ex.conn.secret"), type: "password", toggle: true, value: "secret-demo-value" }) + "</div>", footer: foot(t("ex.conn.check"), "primary", { icon: "shield" }) });
  };
  O.overlays["perm-info"] = function (c) {
    var a = D.exAccounts.normal.filter(function (x) { return x.id === (c.target || "a0"); })[0] || D.exAccounts.normal[0];
    var row = function (p) { var on = a.perms.indexOf(p) >= 0; return "<div><dt>" + t("ex.right." + p) + "</dt><dd>" + (on ? (p === "withdraw" ? u.pill("stopped", t("ex.right.on"), "alert") : u.pill("done", t("ex.right.on"), "check")) : u.pill("", t("ex.right.off"))) + "</dd></div>"; };
    return dlg({ icon: "shield", title: t("ex.perm.title", { label: a.label }), body: t("ex.perm.body"), content: '<dl class="kv">' + ["read", "trade", "withdraw"].map(row).join("") + "</dl>" + (a.perms.indexOf("withdraw") >= 0 ? banner("", t("ex.conn.withdrawWarn")) : ""), footer: u.btn({ kind: "primary", text: t("common.button.close"), close: true }) });
  };
  O.overlays["acc-remove"] = function (c) { var a = D.exAccounts.normal.filter(function (x) { return x.id === (c.target || "a1"); })[0] || D.exAccounts.normal[1]; return dlg({ danger: true, icon: "trash", title: t("ex.accrm.title", { label: a.label }), body: t("ex.accrm.body"), footer: foot(t("ex.accrm.action"), "danger", { close: true }) }); };

  /* ---------- EX-04…EX-07: deposit addresses ---------- */
  function addrEdit(dup) {
    var shared = D.exSharedWith;
    return dlg({ wide: true, icon: "link", title: t("ex.ae.title"), body: t("ex.ae.lead"), content: '<div class="form">' + select("ae-wallet", t("ex.ae.wallet"), ["Farm 040 · EVM", "Farm 043 · EVM", "Farm 051 · EVM"], "Farm 040 · EVM") + select("ae-acc", t("ex.ae.account"), D.exAccounts.normal.slice(1).map(function (a) { return a.label; }), "Farm 040 deposit") +
      '<div class="form form--2">' + u.field({ id: "ae-net", label: t("ex.ae.network"), mono: true, value: "EVM · Arbitrum One" }) + u.field({ id: "ae-memo", label: t("ex.ae.memo"), mono: true, value: "", hint: t("ex.ae.memoHint") }) + "</div>" +
      u.field({ id: "ae-addr", label: t("ex.ae.address"), mono: true, value: dup ? "0x9a03…f5c8" : "0x2e77…a9d1", error: dup ? t("ex.ae.dup", { wallet: shared }) : "" }) + "</div>" + (dup ? "" : '<p class="field__hint">' + t("ex.ae.hint") + "</p>"), footer: foot(t("common.button.save"), "primary", { disabled: !!dup }) });
  }
  O.overlays["addr-edit"] = function () { return addrEdit(false); };
  O.overlays["addr-edit-dup"] = function () { return addrEdit(true); };
  O.overlays["addr-clear"] = function () { return dlg({ danger: true, icon: "trash", title: O.plural("ex.clear.title", 3), body: t("ex.clear.body"), footer: foot(t("ex.clear.action"), "danger", { close: true }) }); };

  function csv(step) {
    var C = D.exCsv, all = step === "allrejected";
    var file = '<div class="filerow">' + u.ic("file") + '<span class="filerow__name mono">' + esc(C.file) + '</span><span class="muted">' + esc(O.plural("wl.imp.lines", C.lines)) + "</span></div>";
    var head = { wide: true, icon: "file", title: t("ex.csv.title"), body: t("ex.csv.lead") };
    var format = '<div class="field"><span class="field__label">' + t("ex.csv.format") + '</span><p class="mono ex__code">' + t("ex.csv.columns") + "</p></div>";
    if (step === "pick") { return dlg(Object.assign(head, { content: u.btn({ block: true, size: "lg", icon: "folder", text: t("wl.imp.choose"), overlay: "csv-selected" }) + format, footer: foot(t("wl.imp.run"), "primary", { disabled: true }) })); }
    if (step === "selected") { return dlg(Object.assign(head, { content: file + format, footer: foot(t("wl.imp.run"), "primary", { overlay: "csv-loading" }) })); }
    if (step === "loading") { return dlg(Object.assign(head, { content: file + '<div class="auth__progress">' + u.meter(46, false) + '<p class="muted">' + t("wl.imp.loading", { percent: f.percent(0.46) }) + "</p></div>", footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) })); }
    var rej = all ? C.rejected.concat([{ line: 2, reason: "format" }, { line: 3, reason: "format" }]) : C.rejected;
    var list = '<div class="rejects">' + rej.map(function (r) { return '<div class="reject"><span class="mono">' + esc(t("wl.imp.line", { line: r.line })) + "</span><span>" + t("ex.csv.reason." + r.reason) + "</span></div>"; }).join("") + "</div>";
    var stats = '<div class="row-actions">' + u.pill(all ? "failed" : "done", t("wl.imp.accepted", { count: all ? 0 : C.accepted }), all ? "alert" : "check") + u.pill(rej.length ? "failed" : "", t("wl.imp.rejected", { count: rej.length }), "alert") + "</div>";
    return dlg({ wide: true, icon: all ? "alert" : "check", danger: all, title: t("ex.csv.report"), body: all ? t("ex.csv.allrej") : t("ex.csv.reportNote"), content: stats + list, footer: u.btn({ kind: "primary", text: t("common.button.close"), close: true }) });
  }
  O.overlays["csv-pick"] = function () { return csv("pick"); };
  O.overlays["csv-selected"] = function () { return csv("selected"); };
  O.overlays["csv-loading"] = function () { return csv("loading"); };
  O.overlays["csv-report"] = function () { return csv("report"); };
  O.overlays["csv-allrejected"] = function () { return csv("allrejected"); };

  function pull(kind, c) {
    var e = exOf(c.ex), P = D.exPull, head = { wide: true, icon: "download", title: t("ex.pull.title", { name: e.name }) };
    if (kind === "unsupported") { return dlg(Object.assign(head, { icon: "info", body: "", content: banner("", t("ex.pull.unsupported", { name: e.name }), t("ex.pull.unsupported.title")) + '<p class="muted">' + t("ex.pull.alt") + "</p>", footer: u.btn({ kind: "ghost", text: t("common.button.close"), close: true }) + u.btn({ kind: "primary", icon: "file", text: t("ex.addr.csv"), overlay: "csv-pick" }) })); }
    if (kind === "loading") { return dlg(Object.assign(head, { body: t("ex.pull.lead"), content: '<div class="auth__progress">' + u.meter(Math.round(P.done / P.total * 100), false) + '<p class="muted">' + t("ex.pull.progress", { done: P.done, total: P.total }) + "</p></div>", footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) })); }
    return dlg(Object.assign(head, { icon: "check", body: "", content: banner("", O.plural("ex.pull.partial", 9, { found: P.found }), t("ex.pull.partial.title")) + '<p class="muted">' + t("ex.pull.partial.note") + "</p>", footer: u.btn({ kind: "primary", text: t("common.button.close"), close: true }) }));
  }
  O.overlays["pull-loading"] = function (c) { return pull("loading", c); };
  O.overlays["pull-partial"] = function (c) { return pull("partial", c); };
  O.overlays["pull-unsupported"] = function (c) { return pull("unsupported", c); };

  function skipped(empty) {
    var list = D.exAddr.normal.filter(function (r) { return !r.addr; });
    var body = empty ? '<div class="empty empty--page">' + u.ic("check") + '<p class="empty__title">' + t("ex.skip.empty") + "</p></div>" :
      '<div class="rejects rejects--tall">' + list.map(function (r) { return '<div class="reject"><span class="cell">' + chainLogo(r.chain) + "<span class=\"ellipsis\">" + esc(r.wallet) + "</span></span>" + u.btn({ kind: "ghost", size: "sm", text: t("ex.addr.set"), overlay: "addr-edit" }) + "</div>"; }).join("") + "</div>";
    return '<div class="overlay overlay--drawer" data-opening role="dialog" aria-modal="true" aria-label="' + esc(t("ex.skip.title")) + '"><div class="overlay__scrim" data-close></div><aside class="drawer"><header class="drawer__head"><div><h2 class="dialog__title">' + t("ex.skip.title") + '</h2><p class="muted">' + (empty ? "" : O.plural("ex.skip.count", list.length)) + "</p></div>" + u.btn({ kind: "ghost", iconOnly: true, icon: "x", aria: t("common.button.close"), close: true }) + "</header>" +
      banner("", t("ex.skip.note")) + '<div class="drawer__body">' + body + "</div></aside></div>";
  }
  O.overlays.skipped = function () { return skipped(false); };
  O.overlays["skipped-empty"] = function () { return skipped(true); };

  /* ---------- EX-08: deposit to exchange ---------- */
  function deposit(err) {
    var n = D.exCounts, withAddr = n.wallets - n.without;
    var sk = D.exAddr.normal.filter(function (r) { return !r.addr; }).slice(0, 3);
    var skipBox = '<div class="bt__skipbox"><h2 class="sec__title">' + t("wl.batch.skipped") + '</h2><div class="rejects">' + sk.map(function (s) { return '<div class="reject reject--stack"><b>' + esc(s.wallet) + '</b><span class="muted">' + t("wl.batch.skip.noAddress") + "</span></div>"; }).join("") + '</div><p class="muted">' + t("ex.dep.skipNote", { count: n.without - sk.length }) + "</p></div>";
    var content = '<div class="form">' + select("dp-net", t("ex.dep.network"), D.networks.map(function (x) { return D.chainLabel[x]; }), "EVM") + '<div class="form form--2">' + select("dp-asset", t("wl.batch.asset"), ["USDC", "ETH"], "USDC") + select("dp-rule", t("wl.batch.rule"), [t("wl.batch.rule.fixed"), t("wl.batch.rule.all")], t("wl.batch.rule.fixed")) + "</div>" + '<dl class="kv"><div><dt>' + t("ex.dep.target") + "</dt><dd>" + t("ex.dep.target.own") + "</dd></div><div><dt>" + t("ex.dep.wallets") + "</dt><dd>" + (err ? 0 : withAddr) + " / " + n.wallets + "</dd></div></dl>" + (err ? banner("bad", t("ex.dep.error")) : skipBox) + "</div>";
    return dlg({ wide: true, icon: "send", title: t("ex.dep.title"), body: t("ex.dep.lead"), content: content, footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + (err ? u.btn({ kind: "primary", icon: "link", text: t("ex.addr.set"), overlay: "addr-edit" }) : u.btn({ kind: "primary", text: t("ex.dep.open"), go: "screen=batch&state=preview" })) });
  }
  O.overlays.deposit = function () { return deposit(false); };
  O.overlays["deposit-error"] = function () { return deposit(true); };

  /* ---------- EX-09: withdraw ---------- */
  function withdraw(step) {
    var W = D.exWithdraw, err = step === "error";
    if (step === "confirm") { return dlg({ icon: "lock", title: t("ex.wd.confirm.title"), body: t("ex.wd.confirm.body", { amount: W.amount + " " + W.asset }), content: u.sumbox([[t("ex.wd.account"), esc(D.exAccounts.normal[0].label)], [t("wl.send.amount"), esc(W.amount + " " + W.asset)], [t("wl.send.fee"), esc(f.usd(W.feeCents))], [t("ex.dep.network"), esc(W.network)], [t("ex.wd.to"), esc(W.toAddr), "addr"]]) + u.field({ id: "wd-pw", label: t("access.unlock.field"), type: "password", toggle: true }), footer: foot(t("ex.wd.confirm.action"), "primary", { overlay: "withdraw-done" }) }); }
    if (step === "done") { return dlg({ icon: "check", title: t("ex.wd.done.title"), body: "", content: '<dl class="kv"><div><dt>' + t("ex.wd.done.id") + '</dt><dd class="mono">TX-48217730</dd></div><div><dt>' + t("wl.send.amount") + "</dt><dd>" + esc(W.amount + " " + W.asset) + "</dd></div><div><dt>" + t("wl.send.to") + '</dt><dd class="mono">' + esc(W.toAddr) + '</dd></div></dl>', footer: u.btn({ kind: "primary", text: t("common.button.close"), close: true }) }); }
    var form = '<div class="form">' + select("wd-acc", t("ex.wd.account"), [D.exAccounts.normal[0].label], D.exAccounts.normal[0].label) + '<div class="form form--2">' + select("wd-asset", t("wl.batch.asset"), ["USDC", "ETH"], "USDC") + select("wd-net", t("ex.dep.network"), [W.network, "Ethereum", "Base"], W.network) + "</div>" +
      select("wd-to", t("ex.wd.to"), ["Farm 014 · EVM", "Farm 007 · EVM", "Farm 022 · EVM"], "Farm 014 · EVM") + u.field({ id: "wd-amt", label: t("wl.send.amount"), mono: true, value: W.amount, hint: t("ex.wd.available", { amount: num(W.available) + " " + W.asset }), disabled: err }) +
      '<dl class="kv"><div><dt>' + t("wl.send.fee") + "</dt><dd>" + esc(usd2(W.feeCents)) + "</dd></div><div><dt>" + t("ex.wd.receive") + "</dt><dd>" + esc(num(Number(W.amount) - W.feeCents / 100) + " " + W.asset) + "</dd></div></dl>" + (err ? banner("bad", t("ex.wd.error"), t("ex.wd.error.title")) : "") + "</div>";
    return dlg({ wide: true, icon: "download", title: t("ex.wd.title"), body: t("ex.wd.lead"), content: form, footer: foot(t("ex.wd.next"), "primary", { disabled: err, overlay: err ? "" : "withdraw-confirm" }) });
  }
  O.overlays.withdraw = function () { return withdraw("normal"); };
  O.overlays["withdraw-error"] = function () { return withdraw("error"); };
  O.overlays["withdraw-confirm"] = function () { return withdraw("confirm"); };
  O.overlays["withdraw-done"] = function () { return withdraw("done"); };

  /* ---------- EX-10: spot order ---------- */
  function order(kind) {
    var limit = kind === "limit", err = kind === "error", done = kind === "done";
    if (done) { return dlg({ icon: "check", title: t("ex.ord.done.title"), body: "", content: '<dl class="kv"><div><dt>' + t("ex.ord.pair") + "</dt><dd>ARB / USDT</dd></div><div><dt>" + t("wl.send.amount") + "</dt><dd>1,000 ARB</dd></div><div><dt>" + t("ex.ord.total") + "</dt><dd>" + esc(usd2(82000)) + "</dd></div></dl>", footer: u.btn({ kind: "primary", text: t("common.button.close"), close: true }) }); }
    var content = '<div class="form">' + select("or-acc", t("ex.wd.account"), D.exAccounts.normal.map(function (a) { return a.label; }), D.exAccounts.normal[1].label) + '<div class="form form--2">' + select("or-pair", t("ex.ord.pair"), ["ARB / USDT", "OP / USDT", "TIA / USDT"], "ARB / USDT") +
      '<div class="field"><span class="field__label">' + t("ex.ord.side") + '</span><div class="choices choices--row"><label class="choice"><input type="radio" name="side"><span class="choice__mark"></span><span class="choice__text">' + t("ex.ord.buy") + '</span></label><label class="choice"><input type="radio" name="side" checked><span class="choice__mark"></span><span class="choice__text">' + t("ex.ord.sell") + "</span></label></div></div></div>" +
      '<div class="field"><span class="field__label">' + t("ex.ord.type") + '</span><div class="choices choices--row"><label class="choice"><input type="radio" name="otype" value="market" data-price-toggle="or-price"' + (limit ? "" : " checked") + '><span class="choice__mark"></span><span class="choice__text">' + t("ex.ord.market") + '</span></label><label class="choice"><input type="radio" name="otype" value="limit" data-price-toggle="or-price"' + (limit ? " checked" : "") + '><span class="choice__mark"></span><span class="choice__text">' + t("ex.ord.limit") + "</span></label></div></div>" +
      '<div class="form form--2">' + u.field({ id: "or-amt", label: t("wl.send.amount"), mono: true, value: err ? "5000" : "1000", error: err ? t("ex.ord.error", { amount: "4,120.2 ARB" }) : "" }) + u.field({ id: "or-price", label: t("ex.ord.price"), mono: true, value: limit ? "0.83" : t("ex.ord.market"), disabled: !limit, attrs: 'data-limit-value="0.83" data-market-value="' + esc(t("ex.ord.market")) + '"' }) + "</div>" +
      '<dl class="kv"><div><dt>' + t("ex.ord.total") + '</dt><dd id="or-total" data-limit="' + esc(usd2(83000)) + '" data-market="' + esc(usd2(82000)) + '">' + esc(usd2(err ? 410000 : (limit ? 83000 : 82000))) + "</dd></div><div><dt>" + t("ex.sell.fee") + "</dt><dd>" + esc(usd2(82)) + "</dd></div></dl></div>";
    return dlg({ wide: true, icon: "exchanges", title: t("ex.ord.title"), body: "", content: content, footer: foot(t("ex.ord.action"), "primary", { disabled: err, overlay: err ? "" : "order-done" }) });
  }
  O.overlays.order = function () { return order("market"); };
  O.overlays["order-limit"] = function () { return order("limit"); };
  O.overlays["order-error"] = function () { return order("error"); };
  O.overlays["order-done"] = function () { return order("done"); };

  /* ---------- EX-11: mass sell ---------- */
  var SELL = D.exSell, sellTotals = SELL.rows.reduce(function (s, r) { return { gross: s.gross + r.gross, fee: s.fee + r.fee }; }, { gross: 0, fee: 0 });
  function sellConfig() {
    return dlg({ wide: true, icon: "exchanges", title: t("ex.sell.title"), body: t("ex.sell.lead"), content: '<table class="tbl tbl--rows"><thead><tr><th>' + t("ex.bal.col.asset") + '</th><th class="right">' + t("ex.spot.col.accounts") + "</th><th>" + t("ex.sell.mode") + '</th><th class="right">' + t("ex.sell.qty") + "</th></tr></thead><tbody>" + SELL.rows.map(function (r) {
      return '<tr><td><span class="cell">' + tokLogo(r) + "<span>" + esc(r.sym) + '</span></span></td><td class="right muted">' + r.accounts + '</td><td><div class="select-wrap select-wrap--sm"><select class="input input--sm" aria-label="' + esc(t("ex.sell.mode")) + '"><option' + (r.mode === "all" ? " selected" : "") + ">" + t("ex.sell.mode.all") + "</option><option" + (r.mode === "part" ? " selected" : "") + ">" + t("ex.sell.mode.part") + "</option></select>" + u.ic("chevron-down", "icon--sm") + '</div></td><td class="right mono">' + esc(num(r.qty)) + "</td></tr>";
    }).join("") + "</tbody></table>", footer: foot(t("ex.sell.preview"), "primary", { overlay: "sell-preview" }) });
  }
  function sellPreview() {
    var rows = '<table class="tbl tbl--rows"><thead><tr><th>' + t("ex.bal.col.asset") + '</th><th class="right">' + t("ex.spot.col.accounts") + '</th><th class="right">' + t("ex.sell.qty") + '</th><th class="right">' + t("ex.bal.col.price") + '</th><th class="right">' + t("ex.sell.proceeds") + '</th><th class="right">' + t("ex.sell.fee") + "</th></tr></thead><tbody>" + SELL.rows.map(function (r) {
      return '<tr><td><span class="cell">' + tokLogo(r) + "<span>" + esc(r.sym) + '</span></span></td><td class="right muted">' + r.accounts + '</td><td class="right">' + esc(num(r.qty)) + '</td><td class="right muted">' + esc(usd2(r.cents)) + '</td><td class="right">' + esc(usd2(r.gross)) + '</td><td class="right muted">' + esc(usd2(r.fee)) + "</td></tr>";
    }).join("") + "</tbody></table>";
    var dust = '<div class="rejects">' + SELL.dust.map(function (d) { return '<div class="reject"><span>' + esc(d.sym) + "</span><span>" + t("ex.sell.dust." + d.reason) + "</span></div>"; }).join("") + "</div>";
    return dlg({ wide: true, icon: "exchanges", title: t("ex.sell.preview.title"), body: O.plural("ex.sell.summary", SELL.orders, { proceeds: usd2(sellTotals.gross - sellTotals.fee) }), content: rows + '<h2 class="sec__title">' + t("ex.sell.skipped") + "</h2>" + dust,
      footer: u.btn({ kind: "ghost", text: t("wl.gen.back"), overlay: "sell-config" }) + u.btn({ kind: "primary", text: t("ex.sell.run"), overlay: "sell-confirm" }) });
  }
  function sellConfirm() {
    return dlg({ icon: "exchanges", title: t("ex.sell.confirm.title"), body: t("ex.sell.confirm.body", { proceeds: usd2(sellTotals.gross - sellTotals.fee) }), content: u.sumbox([[t("ex.sell.confirm.orders"), esc(String(SELL.orders))], [t("ex.sell.confirm.proceeds"), esc(usd2(sellTotals.gross - sellTotals.fee))]]) + '<div class="field"><label class="field__label" for="sc-input">' + t("ex.sell.confirm.prompt") + '</label><input class="input input--mono" id="sc-input" data-typed="' + esc(String(SELL.orders)) + '" data-gates="sc-go" autocomplete="off"></div>',
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "sc-go", kind: "primary", text: t("ex.sell.confirm.action"), disabled: true, overlay: "sell-progress" }) });
  }
  function sellRun(kind) {
    var seq = { progress: ["done", "done", "run", "queued", "queued"], partial: ["done", "done", "done", "failed", "done"], done: ["done", "done", "done", "done", "done"] }[kind];
    var map = { done: ["done", "check"], run: ["run", "send"], queued: ["", "clock"], failed: ["failed", "alert"] };
    var table = '<table class="tbl tbl--rows"><thead><tr><th>' + t("ex.bal.col.asset") + '</th><th class="right">' + t("ex.sell.proceeds") + "</th><th>" + t("wl.batch.col.status") + "</th></tr></thead><tbody>" + SELL.rows.map(function (r, i) {
      return '<tr><td><span class="cell">' + tokLogo(r) + "<span>" + esc(r.sym) + '</span></span></td><td class="right">' + esc(usd2(r.gross)) + "</td><td>" + u.pill(map[seq[i]][0], t("ex.sell.st." + seq[i]), map[seq[i]][1]) + (seq[i] === "failed" ? ' <span class="muted">' + t("ex.sell.err") + "</span>" : "") + "</td></tr>";
    }).join("") + "</tbody></table>";
    var done = seq.filter(function (s) { return s === "done"; }).length;
    var head = kind === "progress" ? '<div class="auth__progress">' + u.meter(Math.round(done / 5 * 100), false) + '<p class="muted">' + t("wl.q.progress", { done: done, total: 5 }) + "</p></div>" : (kind === "partial" ? banner("", O.plural("ex.sell.partial", 1)) : banner("ok", t("ex.sell.done")));
    return dlg({ wide: true, icon: kind === "done" ? "check" : "exchanges", title: kind === "done" ? t("ex.sell.done.title") : t("ex.sell.run.title"), body: "", content: head + table,
      footer: kind === "progress" ? u.btn({ kind: "danger", icon: "stop", text: t("ex.sell.stop"), close: true }) : (kind === "partial" ? u.btn({ kind: "ghost", text: t("common.button.close"), close: true }) + u.btn({ kind: "primary", icon: "refresh", text: t("wl.q.retry") }) : u.btn({ kind: "primary", text: t("common.button.close"), close: true })) });
  }
  O.overlays["sell-config"] = sellConfig;
  O.overlays["sell-preview"] = sellPreview;
  O.overlays["sell-confirm"] = sellConfirm;
  O.overlays["sell-progress"] = function () { return sellRun("progress"); };
  O.overlays["sell-partial"] = function () { return sellRun("partial"); };
  O.overlays["sell-done"] = function () { return sellRun("done"); };
})();
