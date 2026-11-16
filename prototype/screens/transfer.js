/* Transfers between wallets and exchanges: the row context menu (wallets and profiles) with exchange submenus, the transfer dialog with the smart amount field.
   Selection is carried in the URL (sel = ids, "*" = every row); the menu, the dialog and the batch preview all read it. */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, T = O.tx, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var exLogo = function (e) { return e.logo ? '<img class="logo" src="assets/logos/' + e.logo + '.svg" alt="">' : '<span class="logo logo--mono" aria-hidden="true">' + esc(e.mono || e.name.slice(0, 2)) + "</span>"; };

  /* ids the menu acts on, as the URL string: the checked rows, else the row the menu was opened on, else the demo selection of three */
  function idsOf(c, kind) {
    if (c.sel) { return c.sel; }
    if (c.target) { return c.target; }
    return (kind === "profiles" ? D.profiles.normal : D.wallets).slice(0, 3).map(function (x) { return x.id; }).join(",");
  }
  function targets(c, kind) { return T.selection(Object.assign({}, c, { src: kind, sel: idsOf(c, kind) })); }
  var countText = function (kind, n) { return O.plural(kind === "profiles" ? "tx.menu.profiles" : "tx.menu.wallets", n); };

  /* one exchange row of a submenu: a real choice, or a disabled one that says why */
  function exRow(ex, dir, kind, ids, tg) {
    var st = T.exchangeState(ex, tg.wallets, dir), note = st.state === "disabled" ? t("tx.sub." + st.reason) : (st.missing ? O.plural("tx.sub.missing", st.missing) : "");
    var inner = exLogo(ex) + "<span>" + esc(ex.name) + "</span>" + (note ? '<span class="menu__note">' + esc(note) + "</span>" : "");
    if (st.state === "disabled") { return '<button type="button" class="menu__item menu__item--sub-row" role="menuitem" aria-disabled="true">' + inner + "</button>"; }
    return '<button type="button" class="menu__item menu__item--sub-row" role="menuitem" data-param="overlay=transfer&amp;dir=' + dir + "&amp;ex=" + ex.id + "&amp;src=" + kind + "&amp;sel=" + encodeURIComponent(ids) + '&amp;sub=&amp;target=">' + inner + "</button>";
  }
  var subItem = function (dir, label, icon, open) {
    return '<button type="button" id="mi-' + dir + '" class="menu__item menu__item--sub" role="menuitem" aria-haspopup="menu" aria-expanded="' + open + '" data-sub-of="' + dir + '">' + u.ic(icon, "icon--sm") + "<span>" + t(label) + "</span>" + u.ic("chevron-right", "icon--sm menu__chev") + "</button>";
  };
  var subPanel = function (dir, kind, ids, tg, open) {
    return '<div class="menu menu--sub" role="menu" aria-label="' + esc(t("tx.menu.exchanges")) + '" data-sub="' + dir + '" data-anchor="mi-' + dir + '" data-place="right-start"' + (open ? " data-subopen" : "") + ">" + D.exchanges.map(function (ex) { return exRow(ex, dir, kind, ids, tg); }).join("") + "</div>";
  };
  var item = function (label, icon, attrs, danger) { return '<button type="button" class="menu__item' + (danger ? " menu__item--danger" : "") + '" role="menuitem" ' + (attrs || "") + ">" + u.ic(icon, "icon--sm") + "<span>" + t(label) + "</span></button>"; };
  var sep = '<div class="menu__sep"></div>';

  /* the menu of a wallet row, of a profile row, or of the selection bar (no target): the same markup and rules everywhere */
  function rowMenu(c, kind) {
    var ids = idsOf(c, kind), tg = targets(c, kind), single = tg.count === 1 && c.target, one = c.target || ids;
    var anchor = c.target ? (kind === "profiles" ? "row-" : "wrow-") + c.target : "bar-actions", place = c.target ? "bottom-end" : "top-end";
    var at = O.pointerAt && O.pointerAt.overlay === c.overlay && c.target ? " data-pointer" : "";
    var head = tg.count > 1 || !c.target ? '<div class="menu__head" role="presentation">' + esc(countText(kind, tg.count)) + "</div>" : "";
    var sub = c.sub, body;
    if (kind === "wallets") {
      body = (single ? item("wl.menu.open", "wallets", 'data-overlay="wallet-panel" data-target="' + one + '"') + item("wl.menu.copy", "copy") + item("wl.menu.key", "key", 'data-overlay="key-reveal"') + item("wl.menu.send", "send", 'data-overlay="send"') + sep : "") +
        subItem("deposit", "tx.menu.deposit", "send", sub === "deposit") + subItem("withdraw", "tx.menu.withdraw", "download", sub === "withdraw") + sep +
        item("wl.menu.assign", "profiles", 'data-overlay="assign"') + item("tx.menu.export", "download", 'data-overlay="export"') + sep + item("wl.menu.delete", "trash", 'data-overlay="delete-wallets"', true);
    } else {
      body = (single ? item("pr.menu.open", "profiles", 'data-go="screen=profile"') + item("pr.menu.edit", "edit") : "") + item("pr.menu.move", "folder", 'data-overlay="move"') + item("pr.menu.run", "runs", 'data-go="screen=run-new&amp;step=project"') + item("tx.menu.export", "download", 'data-overlay="profile-export"') + sep +
        subItem("deposit", "tx.menu.deposit", "send", sub === "deposit") + subItem("withdraw", "tx.menu.withdraw", "download", sub === "withdraw") + sep + item("pr.menu.delete", "trash", 'data-overlay="' + (single ? "delete-one" : "delete-many") + '"', true);
    }
    return '<div class="menu" role="menu" data-opening data-anchor="' + anchor + '" data-place="' + place + '"' + at + ">" + head + body + "</div>" + subPanel("deposit", kind, ids, tg, sub === "deposit") + subPanel("withdraw", kind, ids, tg, sub === "withdraw");
  }
  O.overlays["wallet-menu"] = function (c) { return rowMenu(c, "wallets"); };
  O.overlays["row-menu"] = function (c) { return rowMenu(c, "profiles"); };

  /* ---------- the transfer dialog ---------- */
  var num = function (x, d) { return f.number(x, { maximumFractionDigits: d == null ? 6 : d }); };
  var line = function (kind, text) { return '<li class="tx__line tx__line--' + kind + '">' + u.ic(kind === "ok" ? "check" : "alert", "icon--sm") + "<span>" + esc(text) + "</span></li>"; };

  /* one sentence: how the typed amount is understood */
  function describe(cfg, P) {
    var dep = cfg.dir === "deposit", sym = cfg.sym;
    return { exact: t(dep ? "tx.st.exact" : "tx.st.exact.wd", { amount: num(P.from, cfg.dec), token: sym }), percent: t(dep ? "tx.st.percent" : "tx.st.percent.wd", { pct: num(P.from), token: sym }),
      range: t("tx.st.range", { from: num(P.from, cfg.dec), to: num(P.to, cfg.dec), token: sym }), "range-percent": t("tx.st.rangePct", { from: num(P.from), to: num(P.to), token: sym }),
      all: dep && cfg.reserve > 0 ? t("tx.st.allReserve", { token: sym, reserve: num(cfg.reserve) }) : t("tx.st.all", { token: sym }) }[P.kind];
  }
  /* how the typed text is understood for these wallets and this token: { valid, html }; cfg is the data the dialog was rendered with */
  function status(cfg, text) {
    var A = O.amount, P = A.parse(text, { words: cfg.words, maxDecimals: cfg.dec });
    if (!String(text).trim()) { return { valid: false, html: "" }; }
    if (!P.ok) { return { valid: false, html: line("bad", t("tx.err." + P.error, { token: cfg.sym, count: cfg.dec })) }; }
    var dep = cfg.dir === "deposit", send = cfg.rows.filter(function (r) { return r.addr; }), noaddr = cfg.rows.length - send.length, v = { token: cfg.sym };
    var plan = A.plan(P, send.map(function (r) { return { id: r.id, balance: r.bal }; }), { seed: cfg.seed, maxDecimals: cfg.dec, reserve: dep ? cfg.reserve : 0 });
    var okN = plan.filter(function (x) { return x.status === "ok"; }).length, short = plan.length - okN, total = A.total(plan), lines = [];
    var desc = describe(cfg, P);
    lines.push(line("ok", desc));
    var over = !dep && total > cfg.avail + 1e-9;
    if (okN) { lines.push(line("ok", t(P.kind === "range" || P.kind === "range-percent" ? "tx.st.totalAbout" : "tx.st.total", { total: T.fmt(total, cfg.dec), token: cfg.sym }))); }
    if (over) { lines.push(line("bad", t("tx.st.over", { total: T.fmt(total, cfg.dec), available: T.fmt(cfg.avail, cfg.dec), token: cfg.sym }))); }
    else if (!okN) { lines.push(line("bad", t("tx.st.none"))); }
    if (short && okN) { lines.push(line("warn", O.plural("tx.st.short", short, v))); }
    if (noaddr && dep) { lines.push(line("warn", O.plural("tx.st.noaddr", noaddr))); }
    return { valid: okN > 0 && !over, html: lines.join("") };
  }
  /* the batch preview of what the dialog describes: every parameter is in the URL, so the amounts are reproducible */
  function previewUrl(cfg, text) {
    var q = { screen: "batch", state: "preview", dir: cfg.dir, ex: cfg.ex, src: cfg.src, sel: cfg.sel, tok: cfg.sym, amt: text, seed: cfg.seed, acc: cfg.acc };
    return Object.keys(q).filter(function (k) { return q[k] !== "" && q[k] != null; }).map(function (k) { return k + "=" + encodeURIComponent(q[k]); }).join("&");
  }
  var choose = function (id, label, opts, cur, key) {
    return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '" data-param-key="' + key + '" data-keep>' + opts.map(function (o) { return '<option value="' + esc(o.v) + '"' + (o.v === cur ? " selected" : "") + ">" + esc(o.l) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>";
  };

  function transfer(c) {
    var dir = c.dir === "withdraw" ? "withdraw" : "deposit", dep = dir === "deposit", ex = T.exchange(c.ex), tg = T.selection(c, c.sel === null ? ex.id : null), wallets = tg.wallets;
    var accs = T.accounts(ex.id), acc = (accs.filter(function (a) { return a.id === c.acc; })[0] || accs[0]).id;
    var toks = dep ? T.commonTokens(wallets) : T.accountTokens(ex.id, acc), tok = toks.filter(function (x) { return x.sym === c.tok; })[0] || toks[0] || { sym: "ETH", dec: 8 };
    var avail = dep ? 0 : T.accountBalance(ex.id, acc, tok.sym);
    var cfg = { dir: dir, ex: ex.id, src: tg.src, sel: c.sel || "", sym: tok.sym, dec: tok.dec, reserve: dep ? T.reserve(tok.sym) : 0, seed: Number(c.seed) || 1, acc: dep ? "" : acc, avail: avail, words: t("tx.amount.words").split("|"),
      rows: wallets.map(function (w) { return { id: w.id, bal: dep ? T.walletBalance(w, tok.sym) : avail, addr: dep ? T.hasAddress(w, ex.id) : true }; }) };
    var st = status(cfg, c.amt), single = wallets.length === 1;
    var exOpts = D.exchanges.filter(function (e) { return e.status !== "off" && !(dir === "withdraw" && e.status === "down"); }).map(function (e) { return { v: e.id, l: e.name }; });
    var kv = '<dl class="kv"><div><dt>' + t(dep ? "tx.f.wallets" : "tx.f.recipients") + "</dt><dd>" + esc(single ? wallets[0].label : countText("wallets", wallets.length)) + "</dd></div><div><dt>" + t("tx.f.address") + "</dt><dd>" + esc(dep ? t("tx.to.deposit", { exchange: ex.name }) : t("tx.to.withdraw")) + "</dd></div></dl>";
    var hint = !dep ? t("tx.avail", { amount: T.fmt(avail, tok.dec), token: tok.sym }) : (single ? t("tx.avail", { amount: T.fmt(cfg.rows[0].bal, tok.dec), token: tok.sym }) : t("tx.amount.hint"));
    var form = '<div class="form tx" data-tx="' + esc(JSON.stringify(cfg)) + '">' + kv +
      '<div class="form form--2">' + choose("tx-ex", t("tx.f.exchange"), exOpts, ex.id, "ex") + (dep ? choose("tx-tok", t("tx.f.token"), toks.map(function (x) { return { v: x.sym, l: x.sym }; }), tok.sym, "tok") : choose("tx-acc", t("tx.f.account"), accs.map(function (a) { return { v: a.id, l: a.label }; }), acc, "acc")) + "</div>" +
      (dep ? "" : choose("tx-tok", t("tx.f.token"), toks.map(function (x) { return { v: x.sym, l: x.sym }; }), tok.sym, "tok")) +
      u.field({ id: "tx-amt", label: t("tx.f.amount"), mono: true, value: c.amt, placeholder: t("tx.amount.placeholder"), hint: hint, attrs: 'data-amount aria-describedby="tx-status"' }) +
      '<ul class="tx__lines tx__status" id="tx-status" role="status" aria-live="polite">' + st.html + "</ul></div>";
    return u.dialog({ wide: true, icon: dep ? "send" : "download", title: t(dep ? "tx.dep.title" : "tx.wd.title", { exchange: ex.name }), body: t(dep ? "tx.dep.lead" : "tx.wd.lead"), content: form,
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "tx-go", kind: "primary", text: t("tx.next"), disabled: !st.valid, go: previewUrl(cfg, c.amt) }) });
  }
  O.overlays.transfer = function (c) { return transfer(c); };
  /* live: the typed text changes the status, the button and the preview link without a re-render; the text is kept in the URL (amt) */
  O.tx.live = function () {
    var root = document.querySelector("[data-tx]"), inp = document.getElementById("tx-amt");
    if (!root || !inp) { return; }
    var cfg = JSON.parse(root.getAttribute("data-tx")), r = status(cfg, inp.value), go = document.getElementById("tx-go");
    document.getElementById("tx-status").innerHTML = r.html;
    if (go) { go.disabled = !r.valid; go.setAttribute("data-go", previewUrl(cfg, inp.value)); }
    var p = new URLSearchParams(location.search);
    if (inp.value) { p.set("amt", inp.value); } else { p.delete("amt"); }
    history.replaceState(null, "", "?" + p.toString());
  };
  O.tx.status = status; O.tx.previewUrl = previewUrl; O.tx.describe = describe;
  O.tx.countText = countText; O.tx.idsOf = idsOf; O.tx.exLogo = exLogo;
})();
