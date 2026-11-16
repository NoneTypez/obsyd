/* Module 9: settings (ST-01…ST-09). One screen with sections (tab=general|networks|sources|exchanges|proxies|security|about);
   password, recovery key and backup (ST-07, ST-08) are dialogs of "Security". O3, O5, D1, P5, S1, S3, ADR 0004, 0006, 0008.
   Secrets (API keys, recovery key) appear only after the password is entered again and only for a few seconds (ADR 0004).
   Demo assumptions are listed in data.js (module 9 block). The language switch is here and only here (decision of 2026-11-13). */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var SECTIONS = [["general", "sliders"], ["networks", "link"], ["sources", "wifi"], ["exchanges", "exchanges"], ["proxies", "globe"], ["data", "download"], ["security", "shield"], ["about", "info"]];
  var chainLogo = function (c) { return '<img class="logo" src="assets/logos/' + D.chainLogo[c] + '.svg" alt="">'; };
  var exLogo = function (e) { return e.logo ? '<img class="logo" src="assets/logos/' + e.logo + '.svg" alt="">' : '<span class="logo logo--mono" aria-hidden="true">' + esc(e.mono) + "</span>"; };
  var skel = function (n) { var r = ""; for (var i = 0; i < n; i++) { r += '<div class="skelrow st__skel"><span class="skeleton" style="--sk:60%"></span><span class="skeleton" style="--sk:80%"></span><span class="skeleton" style="--sk:50%"></span><span class="skeleton" style="--sk:40%"></span></div>'; } return r; };
  var errorBox = function () { return '<div class="empty empty--page">' + u.ic("alert") + '<p class="empty__title">' + t("st.error.title") + '</p><p class="muted">' + t("st.error.text") + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>"; };
  var foot = function (ok, kind, extra) { return u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn(Object.assign({ kind: kind || "primary", text: ok }, extra || {})); };
  var dlg = function (o) { return u.dialog(o); };
  var status = function (s, label) { return '<span class="status status--' + (s === "down" || s === "fail" ? "fail" : (s === "ok" ? "ok" : "unchecked")) + '"><span class="net__dot"></span>' + esc(label || t("st.status." + (s === "down" ? "fail" : s))) + "</span>"; };
  var pick = function (id, label, options, sel) {
    return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '">' + options.map(function (o) { return "<option" + (o[0] === sel ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>";
  };
  var choice = function (name, rows, sel) {
    return '<div class="choices" role="radiogroup">' + rows.map(function (r, i) { return '<label class="choice"><input type="radio" name="' + name + '"' + (i === sel ? " checked" : "") + '><span class="choice__mark"></span><span class="choice__text">' + esc(r) + "</span></label>"; }).join("") + "</div>";
  };
  var banner = function (kind, icon, text) { return '<div class="banner banner--' + kind + '">' + u.ic(icon) + '<p class="banner__text">' + esc(text) + "</p></div>"; };
  var row = function (label, hint, control) { return '<div class="st__row"><div class="st__text"><p class="st__label">' + esc(label) + '</p><p class="muted st__hint">' + esc(hint) + '</p></div><div class="st__control">' + control + "</div></div>"; };
  var cols = function (k) { return "<colgroup>" + k.map(function (c) { return '<col class="' + c + '">'; }).join("") + "</colgroup>"; };
  var th = function (keys) { return "<thead><tr>" + keys.map(function (k) { return k ? (k.charAt(0) === ">" ? '<th class="right">' + t(k.slice(1)) + "</th>" : "<th>" + t(k) + "</th>") : '<th class="col-menu"></th>'; }).join("") + "</tr></thead>"; };
  var findIn = function (list, id) { return list.filter(function (x) { return x.id === id; })[0] || list[0]; };

  /* ---------- ST-01: general ---------- */
  function general() {
    var seg = '<div class="seg" role="group" aria-label="' + esc(t("st.gen.lang.aria")) + '">' + ["en", "ru"].map(function (l) {
      return '<button type="button" class="seg__btn" data-lang="' + l + '"' + (O.lang === l ? ' aria-pressed="true"' : "") + ">" + t("common.lang." + l) + "</button>";
    }).join("") + "</div>";
    return '<div class="st__rows">' + row(t("st.gen.lang"), t("st.gen.lang.hint"), seg) + "</div>";
  }

  /* ---------- ST-02: networks ---------- */
  function netRow(n) {
    var rpc = n.mode === "custom"
      ? '<span class="cell">' + u.pill("", t("st.net.mode.custom"), "edit") + '<span class="mono ellipsis" title="' + esc(n.rpc) + '">' + esc(n.rpc) + "</span></span>"
      : '<span class="cell">' + u.pill("", t("st.net.mode.default")) + '<span class="muted ellipsis">' + t("st.net.default.text") + "</span></span>";
    var key = n.keySet
      ? '<span class="cell"><span class="mono muted">••••••••••</span>' + u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "eye", aria: t("st.net.key.show", { name: n.name }), overlay: "st-apikey-reveal", target: n.id }) + '<span class="muted ellipsis">' + esc(n.service) + "</span></span>"
      : '<span class="muted">' + t("st.net.key.none") + "</span>";
    var name = '<span class="cell">' + chainLogo(n.chain) + '<span class="st__name"><span class="ellipsis" title="' + esc(n.name) + '">' + esc(n.name) + "</span>" + (n.own ? '<span class="muted ellipsis">' + esc(t("st.net.own", { id: n.chainId })) + "</span>" : "") + "</span></span>";
    return '<tr data-row><td>' + name + "</td><td>" + rpc + "</td><td>" + key + "</td><td>" + status(n.status, n.status === "ok" ? t("st.status.okms", { ms: n.ms }) : null) + '</td><td class="right"><span class="row-actions">' +
      u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "refresh", aria: t("st.net.check.aria", { name: n.name }), overlay: "st-check", target: n.id }) +
      u.btn({ kind: "ghost", size: "sm", iconOnly: true, icon: "edit", aria: t("st.net.edit.aria", { name: n.name }), overlay: "st-net-edit", target: n.id }) + "</span></td></tr>";
  }
  function networks(c) {
    if (c.state === "loading") { return skel(8); }
    if (c.state === "error") { return errorBox(); }
    var list = D.networkSettings[c.state === "long" ? "long" : "normal"];
    return '<p class="muted st__lead">' + t("st.net.lead") + '</p><table class="tbl tbl--rows tbl--fixed st__tbl">' + cols(["stc-net", "stc-rpc", "stc-key", "stc-stat", "stc-act"]) + th(["st.net.col.net", "st.net.col.rpc", "st.net.col.key", "st.net.col.status", ""]) + "<tbody>" + list.map(netRow).join("") + "</tbody></table>";
  }

  /* ---------- ST-03: data sources ---------- */
  function srcRow(s, kind, off) {
    var down = s.status === "down", none = s.status === "off";
    var label = none ? t("st.status.unchecked") : (off ? t("st.status.nonet") : null);
    var st = off ? "unchecked" : (none ? "unchecked" : s.status);
    var reason = !off && down ? '<span class="muted ellipsis">' + esc(t("st.src.reason." + s.reason)) + "</span>" : "";
    var last = off ? D.sources.lastOkOffline : (down ? D.sources.lastOk : D.now);
    var live = !off && !none && !down;
    var limit = live ? '<span class="st__limit"><span class="muted">' + esc(t("st.src.limit", { used: f.number(s.used), limit: f.number(s.limit) })) + "</span>" + u.meter(Math.round(s.used / s.limit * 100)) + "</span>"
      : (down && !off ? '<span class="st__limit"><span class="muted">' + esc(t("st.src.limit", { used: f.number(s.used), limit: f.number(s.limit) })) + "</span>" + u.meter(100) + "</span>" : '<span class="muted">—</span>');
    var lead = kind === "net" ? chainLogo(s.chain) : (kind === "ex" ? exLogo(s) : "");
    var name = kind === "rates" ? t("st.src.rates") : s.name;
    return '<tr data-row><td><span class="cell">' + lead + '<span class="ellipsis" title="' + esc(name) + '">' + esc(name) + "</span></span></td><td><span class=\"st__stat\">" + status(st, label) + reason + '</span></td><td class="mono muted">' + (live ? esc(t("st.net.reply", { ms: s.ms })) : "—") + '</td><td class="mono muted">' + (none ? "—" : esc(f.time(last))) + "</td><td>" + limit + "</td></tr>";
  }
  function srcGroup(titleKey, list, kind, off, count) {
    return '<tbody><tr class="st__grouprow"><td colspan="5"><span class="sec__title">' + t(titleKey) + "</span> " + (count ? '<span class="muted">' + esc(count) + "</span>" : "") + "</td></tr>" + list.map(function (s) { return srcRow(s, kind, off); }).join("") + "</tbody>";
  }
  function sources(c) {
    if (c.state === "loading") { return skel(8); }
    if (c.state === "error") { return errorBox(); }
    var off = c.state === "offline", S = D.sourceStatus, up = function (l) { return off ? 0 : l.filter(function (x) { return x.status === "ok"; }).length; };
    var conn = S.exchanges.filter(function (e) { return e.status !== "off"; });
    var banner = off ? '<div class="banner banner--warn">' + u.ic("wifi") + '<p class="banner__text">' + t("shell.net.popover.offline") + " " + esc(t("st.src.last", { time: f.time(D.sources.lastOkOffline) })) + "</p></div>" : "";
    return '<p class="muted st__lead">' + t("st.src.lead") + "</p>" + banner + '<table class="tbl tbl--rows tbl--fixed st__tbl">' + cols(["stc-src", "stc-sst", "stc-rep", "stc-lst", "stc-lim"]) + th(["st.src.col.source", "st.src.col.status", "st.src.col.reply", "st.src.col.last", "st.src.col.limit"]) +
      srcGroup("st.src.group.networks", S.networks, "net", off, t("shell.net.popover.count", { up: up(S.networks), total: S.networks.length })) +
      srcGroup("st.src.group.exchanges", S.exchanges, "ex", off, t("shell.net.popover.count", { up: up(conn), total: conn.length })) +
      srcGroup("st.src.group.rates", [S.rates], "rates", off, "") + "</table>";
  }

  /* ---------- ST-04: exchanges ---------- */
  function exchanges() {
    var on = D.exchanges.filter(function (e) { return e.status !== "off"; });
    var stack = '<span class="stack">' + on.map(exLogo).join("") + "</span>";
    return '<div class="st__rows">' + row(t("st.ex.label"), t("st.ex.lead"), '<span class="row-actions">' + stack + '<span class="muted">' + esc(t("st.ex.count", { n: on.length, total: D.exchanges.length })) + "</span>" + u.btn({ icon: "exchanges", text: t("st.ex.open"), go: "screen=exchanges" }) + "</span>") + "</div>";
  }

  /* ---------- ST-05: proxies ---------- */
  function pxRow(p) {
    var used = p.used ? O.plural("st.px.profiles", p.used) : t("st.px.unused");
    return '<tr data-row><td class="mono">' + esc(p.scheme) + '</td><td class="mono"><span class="ellipsis" title="' + esc(p.host) + '">' + esc(p.host) + '</span></td><td class="mono">' + p.port + "</td><td>" + status(p.status === "fail" ? "fail" : p.status, p.status === "ok" ? t("st.status.okms", { ms: p.ms }) : null) + '</td><td class="' + (p.used ? "" : "muted") + '"><span class="ellipsis">' + esc(used) + '</span></td><td class="right">' +
      u.btn({ id: "stpx-" + p.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "st-px-menu", target: p.id }) + "</td></tr>";
  }
  function proxies(c) {
    if (c.state === "loading") { return skel(9); }
    if (c.state === "error") { return errorBox(); }
    if (c.state === "empty") { return '<div class="empty empty--page">' + u.ic("globe") + '<p class="empty__title">' + t("st.px.empty.title") + '</p><p class="muted">' + t("st.px.empty.text") + "</p>" + u.btn({ kind: "primary", icon: "plus", text: t("st.px.add"), overlay: "proxy-new" }) + "</div>"; }
    var list = D.proxyList[c.state === "many" || c.state === "long" ? c.state : "normal"];
    return '<p class="muted st__lead">' + t("st.px.lead") + '</p><table class="tbl tbl--rows tbl--fixed st__tbl">' + cols(["stc-pscheme", "stc-phost", "stc-pport", "stc-pstat", "stc-pused", "stc-act1"]) + th(["st.px.col.scheme", "st.px.col.host", "st.px.col.port", "st.px.col.status", "st.px.col.used", ""]) + "<tbody>" + list.map(pxRow).join("") + "</tbody></table>";
  }

  /* ---------- ST-10: data (export of everything, decision 0022) ---------- */
  function dataTab(c) {
    if (c.state === "loading") { return skel(8); }
    if (c.state === "error") { return errorBox(); }
    var sets = O.exp.sets;
    var head = '<div class="st__rows">' + row(t("st.data.export.label"), t("st.data.export.hint"), '<span class="row-actions">' + u.btn({ icon: "download", text: t("st.data.choose"), overlay: "data-export" }) + u.btn({ kind: "primary", icon: "download", text: t("st.data.all"), overlay: "data-export-all" }) + "</span>") + "</div>";
    var body = sets.map(function (s) {
      var sec = s.cols.filter(function (col) { return col.s; }).length;
      return '<tr data-row><td><span class="ellipsis" title="' + esc(t("ex2.ds." + s.id)) + '">' + esc(t("ex2.ds." + s.id)) + '</span></td><td class="muted"><span class="ellipsis" title="' + esc(t("ex2.ds." + s.id + ".note")) + '">' + esc(t("ex2.ds." + s.id + ".note")) + '</span></td><td class="right">' + esc(f.number(O.exp.total(s.id, c))) + '</td><td class="right">' + (sec ? u.pill("", O.plural("st.data.secret", sec), "lock") : '<span class="muted">' + t("st.data.none") + "</span>") + "</td></tr>";
    }).join("");
    return '<p class="muted st__lead">' + t("st.data.lead") + "</p>" + head + '<section class="st__sec"><h2 class="sec__title">' + t("st.data.sets") + '</h2><table class="tbl tbl--rows tbl--fixed st__tbl">' + cols(["stc-dname", "stc-dwhat", "stc-drows", "stc-dsec"]) + th(["st.data.col.set", "st.data.col.what", ">st.data.col.rows", ">st.data.col.secret"]) + "<tbody>" + body + "</tbody></table></section>";
  }

  /* ---------- ST-06: security ---------- */
  function security() {
    var S = D.settings;
    var lockSel = '<div class="select-wrap st__select"><select class="input" id="st-lock" aria-label="' + esc(t("st.sec.lock.label")) + '">' + S.autolockOptions.map(function (m) { return "<option" + (m === S.autolock ? " selected" : "") + ">" + esc(m % 60 ? t("st.lock.m", { n: m }) : t("st.lock.h", { n: m / 60 })) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div>";
    return '<section class="st__sec"><h2 class="sec__title">' + t("st.sec.lock.title") + '</h2><div class="st__rows">' + row(t("st.sec.lock.label"), t("st.sec.lock.hint"), lockSel) + "</div></section>" +
      '<section class="st__sec"><h2 class="sec__title">' + t("st.sec.access.title") + '</h2><div class="st__rows">' +
      row(t("st.sec.pw.label"), t("st.sec.pw.hint"), u.btn({ icon: "lock", text: t("st.sec.pw.action"), overlay: "st-password" })) +
      row(t("st.sec.key.label"), t("st.sec.key.hint"), u.btn({ icon: "key", text: t("st.sec.key.action"), overlay: "st-key" })) + "</div></section>" +
      '<section class="st__sec"><h2 class="sec__title">' + t("st.sec.bk.title") + '</h2><div class="st__rows">' +
      row(t("st.sec.bk.label"), t("st.sec.bk.hint"), '<span class="row-actions">' + u.btn({ icon: "download", text: t("st.sec.bk.export"), overlay: "st-export" }) + u.btn({ icon: "file", text: t("st.sec.bk.restore"), overlay: "st-restore" }) + "</span>") + "</div></section>";
  }

  /* ---------- ST-09: about ---------- */
  function about() {
    var S = D.settings;
    var lic = S.licenses.map(function (l) {
      return '<tr data-row><td><span class="ellipsis">' + esc(l.name) + '</span></td><td class="muted"><span class="ellipsis">' + t("st.about.what." + l.id) + '</span></td><td class="mono"><span class="ellipsis">' + esc(l.license) + "</span></td></tr>";
    }).join("") + '<tr data-row><td><span class="ellipsis">' + esc(S.monograms.join(", ")) + '</span></td><td class="muted" colspan="2"><span class="ellipsis">' + t("st.about.what.mono") + "</span></td></tr>";
    return '<div class="st__brand lockup" role="img" aria-label="' + esc(t("brand.name")) + '">' + O.brand.symbol() + O.brand.wordmark("thin") + "</div>" + '<div class="st__rows">' + row(t("st.about.version"), t("st.about.data"), '<span class="mono">' + esc(S.version) + "</span>") + "</div>" +
      '<section class="st__sec"><h2 class="sec__title">' + t("st.about.lic.title") + '</h2><table class="tbl tbl--rows tbl--fixed st__tbl">' + cols(["stc-lname", "stc-lwhat", "stc-llic"]) + th(["st.about.col.name", "st.about.col.what", "st.about.col.license"]) + "<tbody>" + lic + "</tbody></table>" +
      banner("warn", "alert", t("st.about.warn")) + "</section>";
  }

  O.screens.settings = function (c) {
    var tab = SECTIONS.filter(function (s) { return s[0] === c.tab; })[0] ? c.tab : "general", st = c.state;
    var nav = '<aside class="card pr__groups st__nav"><nav class="grp-list" aria-label="' + esc(t("st.nav.label")) + '">' + SECTIONS.map(function (s) {
      var cur = tab === s[0];
      return '<div class="grp' + (cur ? " is-current" : "") + '"><button type="button" class="grp__btn" data-param="tab=' + s[0] + '&state=normal"' + (cur ? ' aria-current="true"' : "") + '><span class="cell">' + u.ic(s[1], "icon--sm") + '<span class="ellipsis">' + t("st.sec." + s[0]) + "</span></span></button></div>";
    }).join("") + "</nav></aside>";
    var body = { general: general, networks: networks, sources: sources, exchanges: exchanges, proxies: proxies, data: dataTab, security: security, about: about }[tab](c);
    var bare = st === "loading" || st === "error";
    var tools = "";
    if (tab === "networks" && !bare) { tools = u.btn({ kind: "primary", icon: "plus", text: t("st.net.addEvm"), overlay: "evm-add" }); }
    if (tab === "sources" && !bare) { tools = u.btn({ icon: "refresh", text: t("st.src.checkAll") }); }
    if (tab === "proxies" && !bare && st !== "empty") {
      var list = D.proxyList[st === "many" || st === "long" ? st : "normal"], withProxy = list.reduce(function (n, p) { return n + p.used; }, 0), all = st === "many" ? D.profiles.many.length : D.stats.profiles;
      tools = '<span class="muted st__sum">' + esc(O.plural("st.px.summary", list.length, { used: f.number(withProxy), total: f.number(all) })) + '</span><div class="input-wrap pr__search st__search">' + u.ic("search", "icon--sm") + '<input class="input input--search" type="search" placeholder="' + esc(t("st.px.search")) + '" aria-label="' + esc(t("st.px.search")) + '"></div>' + u.btn({ kind: "primary", icon: "plus", text: t("st.px.add"), overlay: "proxy-new" });
    }
    return { layout: "app", nav: "settings", title: "shell.nav.settings",
      body: '<div class="pr st">' + nav + '<section class="card pr__main st__main"><div class="pr__toolbar st__head"><h2 class="card__title">' + t("st.sec." + tab) + '</h2><div class="row-actions st__tools">' + tools + '</div></div><div class="card__scroll st__body">' + body + "</div></section></div>" };
  };

  /* ---------- ST-02 dialogs: API key, network source, checks ---------- */
  O.overlays["st-apikey-reveal"] = function (c) {
    var n = findIn(D.networkSettings.normal, c.target || "ethereum");
    return dlg({ icon: "lock", title: t("st.key.reveal.title"), body: t("st.key.reveal.body", { service: n.service, name: n.name, s: 20 }), content: u.field({ id: "ak-pw", label: t("access.unlock.field"), type: "password", toggle: true }), footer: foot(t("st.key.reveal.action")) });
  };
  O.overlays["st-apikey-shown"] = function (c) {
    var n = findIn(D.networkSettings.normal, c.target || "ethereum");
    return dlg({ icon: "lock", title: t("st.key.reveal.title"), body: t("st.key.shown.body", { service: n.service, name: n.name, s: 20 }), content: u.drain(20) + '<div class="keybox mono">' + esc(D.networkSettings.revealSample) + "</div>", footer: u.btn({ kind: "ghost", text: t("common.button.close"), close: true }) + u.btn({ kind: "primary", icon: "copy", text: t("common.button.copy") }) });
  };
  function netEdit(c, result) {
    var n = findIn(D.networkSettings.normal, c.target || "ethereum");
    var form = '<div class="form"><div class="field"><span class="field__label">' + t("st.netdlg.mode") + "</span>" + choice("st-mode", [t("st.netdlg.mode.default"), t("st.netdlg.mode.custom")], n.mode === "custom" ? 1 : 0) + "</div>" +
      u.field({ id: "st-rpc", label: t("st.netdlg.url"), mono: true, value: n.mode === "custom" ? n.rpc : "" }) +
      u.field({ id: "st-key", label: t("st.netdlg.key"), type: "password", toggle: true, value: n.keySet ? D.networkSettings.revealSample : "", hint: t("st.netdlg.key.hint") }) +
      (result === "ok" ? banner("ok", "check", t("st.netdlg.ok", { ms: D.networkSettings.checkMs })) : (result === "fail" ? banner("bad", "alert", t("st.netdlg.fail")) : "")) + "</div>";
    var action = result === "checking" ? u.btn({ kind: "primary", loading: true, text: t("st.netdlg.checking") }) : u.btn({ kind: "primary", text: result === "ok" ? t("common.button.save") : t("st.netdlg.check") });
    return dlg({ wide: true, icon: "link", title: t("st.netdlg.title", { name: n.name }), body: "", content: form, footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + action });
  }
  O.overlays["st-net-edit"] = function (c) { return netEdit(c, ""); };
  O.overlays["st-net-checking"] = function (c) { return netEdit(c, "checking"); };
  O.overlays["st-net-ok"] = function (c) { return netEdit(c, "ok"); };
  O.overlays["st-net-fail"] = function (c) { return netEdit(c, "fail"); };
  O.overlays["st-check"] = function (c) {
    var n = findIn(D.networkSettings.normal, c.target || "ethereum"), ok = n.status === "ok";
    return '<div class="toasts">' + (ok ? u.toast("success", t("st.chk.ok.title", { name: n.name }), t("st.chk.ok.text", { ms: n.ms }), "check") : u.toast("error", t("st.chk.fail.title", { name: n.name }), t("st.src.reason.rate"), "alert")) + "</div>";
  };

  /* ---------- ST-05 dialogs: menu, edit, check, delete (adding and checking a new proxy reuse the module 2 dialogs) ---------- */
  O.overlays["st-px-menu"] = function (c) {
    var id = c.target || "px1";
    return '<div class="menu" role="menu" data-opening data-anchor="stpx-' + id + '" data-place="bottom-end">' + [["edit", "edit", "st-px-edit"], ["check", "refresh", "st-px-check"]].map(function (m) {
      return '<button type="button" class="menu__item" role="menuitem" data-overlay="' + m[2] + '" data-target="' + id + '">' + u.ic(m[1], "icon--sm") + "<span>" + t("st.px.menu." + m[0]) + "</span></button>";
    }).join("") + '<div class="menu__sep"></div><button type="button" class="menu__item menu__item--danger" role="menuitem" data-overlay="' + (findIn(D.proxyList.normal, id).used ? "st-px-delete" : "st-px-delete-free") + '" data-target="' + id + '">' + u.ic("trash", "icon--sm") + "<span>" + t("st.px.menu.delete") + "</span></button></div>";
  };
  O.overlays["st-px-edit"] = function (c) {
    var p = findIn(D.proxyList.normal, c.target || "px1");
    var form = '<div class="form form--2">' + pick("sp-scheme", t("pr.px.scheme"), ["socks5", "http", "https"].map(function (s) { return [s, s]; }), p.scheme) + u.field({ id: "sp-host", label: t("pr.px.host"), mono: true, value: p.host }) + u.field({ id: "sp-port", label: t("pr.px.port"), mono: true, value: String(p.port) }) +
      u.field({ id: "sp-login", label: t("pr.px.login"), mono: true, value: "user" + p.id.slice(2) }) + u.field({ id: "sp-pw", label: t("pr.px.password"), type: "password", toggle: true, value: "harbor-lamp-42" }) + "</div>";
    return dlg({ wide: true, icon: "globe", title: t("st.pxedit.title"), body: "", content: form, footer: foot(t("pr.pxdlg.check")) });
  };
  O.overlays["st-px-check"] = function (c) {
    var p = findIn(D.proxyList.normal, c.target || "px1"), ok = p.status !== "fail";
    return '<div class="toasts">' + (ok ? u.toast("success", t("st.pxchk.ok.title"), t("st.pxchk.ok.text", { host: p.host, ms: p.ms || 190 }), "check") : u.toast("error", t("st.pxchk.fail.title"), t("st.pxchk.fail.text", { host: p.host }), "alert")) + "</div>";
  };
  O.overlays["st-px-delete"] = function (c) {
    var p = findIn(D.proxyList.normal, c.target || "px1");
    return dlg({ danger: true, icon: "trash", title: t("st.pxdel.title"), body: O.plural("st.pxdel.used", p.used, { host: p.host }),
      content: u.field({ id: "spd-n", label: t("st.pxdel.prompt", { n: p.used }), mono: true, attrs: 'data-typed="' + p.used + '" data-gates="spd-go"' }),
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "spd-go", kind: "danger", text: t("st.pxdel.action"), disabled: true }) });
  };
  O.overlays["st-px-delete-free"] = function (c) {
    var p = findIn(D.proxyList.normal, c.target || "px8");
    return dlg({ danger: true, icon: "trash", title: t("st.pxdel.title"), body: t("st.pxdel.free", { host: p.host }), content: "", footer: foot(t("st.pxdel.action"), "danger") });
  };

  /* ---------- ST-07: password and recovery key ---------- */
  function passwordDialog(wrong) {
    var NEW = "harbor-lamp-4821", long = NEW.length >= 12, mix = /[a-z]/i.test(NEW) && /\d/.test(NEW);
    var rule = function (met, key) { return '<li class="rule" data-met="' + (met ? "1" : "0") + '">' + u.ic(met ? "check" : "circle", "icon--sm") + "<span>" + t(key) + "</span></li>"; };
    var form = '<div class="form">' + u.field({ id: "pw0", label: t("st.pw.current"), type: "password", toggle: true, value: wrong ? "harbor-lamp-4820" : "", error: wrong ? t("st.err.password") : "" }) +
      u.field({ id: "pw1", label: t("st.pw.new"), type: "password", toggle: true, value: NEW }) + '<ul class="rules">' + rule(long, "access.password.rule.length") + rule(mix, "access.password.rule.mix") + "</ul>" +
      u.field({ id: "pw2", label: t("access.password.repeat"), type: "password", toggle: true, value: NEW }) + "</div>";
    return dlg({ icon: "lock", title: t("st.pw.title"), body: t("st.pw.body"), content: form, footer: foot(t("st.sec.pw.action")) });
  }
  O.overlays["st-password"] = function () { return passwordDialog(false); };
  O.overlays["st-password-error"] = function () { return passwordDialog(true); };
  function keyDialog(wrong) {
    return dlg({ icon: "key", title: t("st.key.title"), body: t("st.key.body"), content: u.field({ id: "kpw", label: t("access.unlock.field"), type: "password", toggle: true, value: wrong ? "harbor-lamp-4820" : "", error: wrong ? t("st.err.password") : "" }), footer: foot(t("st.key.action")) });
  }
  O.overlays["st-key"] = function () { return keyDialog(false); };
  O.overlays["st-key-error"] = function () { return keyDialog(true); };
  O.overlays["st-key-shown"] = function () {
    return dlg({ icon: "key", title: t("st.keyshown.title"), body: t("st.keyshown.body"), content: '<div class="keybox mono">' + esc(D.newRecoveryKey) + "</div>" + u.check({ id: "kc", label: t("st.keyshown.saved"), gates: "kdone" }),
      footer: u.btn({ icon: "copy", text: t("common.button.copy") }) + u.btn({ id: "kdone", kind: "primary", text: t("st.keyshown.done"), disabled: true, close: true }) });
  };

  /* ---------- ST-08: backup ---------- */
  function exportDialog(failed) {
    var place = '<p class="muted xp__place">' + u.ic("folder", "icon--sm") + "<span>" + esc(t("st.exp.os", { file: D.settings.backupExport.name + D.settings.backupExport.ext })) + "</span></p>";
    var form = '<div class="form">' + u.field({ id: "ex-pw", label: t("access.unlock.field"), type: "password", toggle: true, value: "harbor-lamp-4821" }) + place + (failed ? banner("bad", "alert", t("st.exp.error")) : "") + "</div>";
    return dlg({ icon: "download", title: t("st.exp.title"), body: t("st.exp.body"), content: form, footer: foot(t("st.exp.action")) });
  }
  O.overlays["st-export"] = function () { return exportDialog(false); };
  O.overlays["st-export-error"] = function () { return exportDialog(true); };
  O.overlays["st-export-done"] = function () {
    return '<div class="toasts">' + u.toast("success", t("st.exp.done.title"), t("st.exp.done.text", { file: D.settings.backupExport.name + D.settings.backupExport.ext, size: D.backup.sizeKb }), "check") + "</div>";
  };
  function restoreDialog(failed) {
    var B = D.backup, word = t("st.rst.word");
    var file = '<div class="field"><span class="field__label">' + t("access.restore.file") + '</span><div class="filerow">' + u.ic("file", "icon--sm") + '<span class="filerow__name mono">' + esc(B.name + D.settings.backupExport.ext) + '</span><span class="muted">' + esc(t("access.restore.size", { size: B.sizeKb })) + "</span></div></div>";
    var form = '<div class="form">' + file + u.field({ id: "rs-pw", label: t("access.restore.password"), type: "password", toggle: true, value: "harbor-lamp-4821", error: failed ? t("access.restore.error") : "" }) +
      u.field({ id: "rs-word", label: t("st.rst.prompt", { word: word }), mono: true, attrs: 'data-typed="' + esc(word) + '" data-gates="rs-go"' }) + "</div>";
    return dlg({ danger: true, icon: "alert", title: t("st.rst.title"), body: t("st.rst.body"), content: form, footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "rs-go", kind: "danger", text: t("st.rst.action"), disabled: true }) });
  }
  O.overlays["st-restore"] = function () { return restoreDialog(false); };
  O.overlays["st-restore-error"] = function () { return restoreDialog(true); };
  O.overlays["st-restore-done"] = function () {
    var B = D.backup;
    return '<div class="toasts">' + u.toast("success", t("st.rst.done.title"), t("st.rst.done.text", { profiles: B.profiles, wallets: B.wallets, exchanges: B.exchanges }), "check") + "</div>";
  };
})();
