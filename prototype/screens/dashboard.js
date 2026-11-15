/* Module 1: dashboard (DB-01…DB-06). A customizable 12-column grid of widgets (ADR 0016). */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); };
  var esc = u.esc;
  /* text of a log tile event; the journal (screens/log.js) uses the same function, so both show the same line */
  O.tileText = function (key, runLabel, vars) {
    var v = Object.assign({ run: runLabel || "" }, vars);
    if (v.err) { v.err = t("rn.err." + v.err); }
    return t("dash.log.evt." + key, v);
  };

  /* ---------- widget specs: sizes are presets [name, w, h]; drag-resize snaps inside min/max ---------- */
  var SPEC = {
    balance: { title: "dash.w.balance", desc: "dash.desc.balance", sizes: [["medium", 5, 3], ["large", 6, 3], ["wide", 8, 3], ["wide", 12, 3], ["tall", 6, 4]], def: [6, 3] },
    top: { title: "dash.w.top", desc: "dash.desc.top", sizes: [["small", 3, 3], ["medium", 4, 3], ["large", 6, 3], ["tall", 3, 4], ["tall", 4, 4]], def: [3, 3] },
    quotes: { title: "dash.w.quotes", desc: "dash.desc.quotes", sizes: [["small", 3, 3], ["medium", 4, 3], ["tall", 3, 4], ["tall", 3, 6]], def: [3, 3] },
    work: { title: "dash.w.work", desc: "dash.desc.work", sizes: [["small", 3, 3], ["medium", 4, 3], ["large", 6, 3], ["tall", 3, 4]], def: [3, 3] },
    projects: { title: "dash.w.projects", desc: "dash.desc.projects", sizes: [["small", 3, 3], ["medium", 4, 3], ["large", 6, 3], ["tall", 3, 4]], def: [3, 3] },
    positions: { title: "dash.w.positions", desc: "dash.desc.positions", sizes: [["medium", 4, 3], ["large", 6, 3], ["wide", 8, 3]], def: [4, 3], onlyWithData: true },
    log: { title: "dash.w.log", desc: "dash.desc.log", sizes: [["small", 3, 3], ["medium", 4, 3], ["large", 6, 3], ["wide", 8, 2]], def: [3, 3] },
    stats: { title: "dash.w.stats", desc: "dash.desc.stats", sizes: [["small", 3, 3], ["medium", 4, 2], ["large", 6, 2], ["wide", 12, 2]], def: [3, 3] }
  };
  Object.keys(SPEC).forEach(function (k) {
    var s = SPEC[k], ws = s.sizes.map(function (z) { return z[1]; }), hs = s.sizes.map(function (z) { return z[2]; });
    s.min = [Math.min.apply(null, ws), Math.min.apply(null, hs)]; s.max = [Math.max.apply(null, ws), Math.max.apply(null, hs)];
  });
  var DEFAULT = [
    { id: "balance", x: 0, y: 0, w: 6, h: 3 }, { id: "quotes", x: 6, y: 0, w: 3, h: 3 }, { id: "stats", x: 9, y: 0, w: 3, h: 3 },
    { id: "top", x: 0, y: 3, w: 3, h: 3 }, { id: "work", x: 3, y: 3, w: 3, h: 3 }, { id: "projects", x: 6, y: 3, w: 3, h: 3 }, { id: "log", x: 9, y: 3, w: 3, h: 3 }
  ];
  var DEFAULT_FUTURES = [
    { id: "balance", x: 0, y: 0, w: 5, h: 3 }, { id: "quotes", x: 5, y: 0, w: 3, h: 3 }, { id: "positions", x: 8, y: 0, w: 4, h: 3 },
    { id: "top", x: 0, y: 3, w: 3, h: 3 }, { id: "work", x: 3, y: 3, w: 3, h: 3 }, { id: "projects", x: 6, y: 3, w: 3, h: 3 }, { id: "log", x: 9, y: 3, w: 3, h: 3 }
  ];
  O.dash = { spec: function (id) { return SPEC[id]; } };
  O.layout.MIN_ROWS = 6;

  /* ---------- small helpers ---------- */
  var logo = function (name, big) {
    if (name) { return '<img class="logo' + (big ? " logo--lg" : "") + '" src="assets/logos/' + name + '.svg" alt="">'; }
    return '<span class="logo logo--mono' + (big ? " logo--lg" : "") + '" aria-hidden="true"></span>';
  };
  var monoLogo = function (label) { return '<span class="logo logo--mono" aria-hidden="true">' + esc(label.slice(0, 2).toUpperCase()) + "</span>"; };
  var usd2 = function (cents) { return f.usd(cents, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var signed = function (n, kind) { return new Intl.NumberFormat(O.lang === "ru" ? "ru-RU" : "en-US", kind).format(n); };
  var pct = function (n) { return signed(n, { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }); };
  var skel = function (widths) { return '<div class="skeletons">' + widths.map(function (w) { return '<span class="skeleton" style="--sk:' + w + '%"></span>'; }).join("") + "</div>"; };
  var errorBox = function () {
    return '<div class="empty">' + u.ic("alert") + '<p class="empty__title">' + t("dash.error.title") + '</p><p class="muted">' + t("dash.error.text") + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>";
  };
  var link = function (key, go) { return '<div class="widget__foot">' + u.btn({ kind: "ghost", text: t(key), go: go }) + u.ic("arrow-right", "icon--sm muted") + "</div>"; };
  var chainName = function (c) { return D.chainLabel[c]; };
  var pnum = function (n) { return f.number(n, { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }); };

  /* ---------- chart (SVG with non-scaling stroke, HTML labels) ---------- */
  function chart(S, tipIndex) {
    var v = S.values, n = v.length, min = Math.min.apply(null, v), max = Math.max.apply(null, v), pad = (max - min) * 0.14 || 1, lo = min - pad, hi = max + pad;
    var xy = v.map(function (val, i) { return [(i / (n - 1)) * 100, 100 - ((val - lo) / (hi - lo)) * 100]; });
    var line = "M" + xy.map(function (p) { return p[0].toFixed(2) + " " + p[1].toFixed(2); }).join(" L");
    var ticks = [0.85, 0.5, 0.15].map(function (k) { var val = lo + (hi - lo) * k; return { top: 100 - k * 100, text: f.usd(Math.round(val), { notation: "compact", maximumFractionDigits: 0 }) }; });
    var dateAt = function (i) { return new Date(new Date(S.endIso).getTime() - (n - 1 - i) * S.stepMs).toISOString(); };
    var fmtD = function (iso, withTime) {
      return new Intl.DateTimeFormat(O.lang === "ru" ? "ru-RU" : "en-US", withTime ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false } : { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso));
    };
    var hourly = S.stepMs < 86400000;
    var alt = t("dash.chart.alt", { from: f.usd(Math.round(v[0])), to: f.usd(Math.round(v[n - 1])), min: f.usd(Math.round(min)), max: f.usd(Math.round(max)) });
    return '<div class="chart" role="img" aria-label="' + esc(alt) + '" data-values="' + v.join(",") + '" data-step="' + S.stepMs + '" data-end="' + S.endIso + '"' + (tipIndex !== undefined ? ' data-tip-index="' + tipIndex + '"' : "") + ">" +
      '<svg class="chart__svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop class="chart__stop chart__stop--top" offset="0"/><stop class="chart__stop chart__stop--bottom" offset="1"/></linearGradient></defs>' +
      ticks.map(function (k) { return '<line class="chart__grid" x1="0" x2="100" y1="' + k.top + '" y2="' + k.top + '"/>'; }).join("") +
      '<path class="chart__area" d="' + line + ' L100 100 L0 100Z" fill="url(#chart-fill)"/><path class="chart__line" d="' + line + '"/></svg>' +
      ticks.map(function (k) { return '<span class="chart__y" style="--top:' + k.top + '">' + esc(k.text) + "</span>"; }).join("") +
      '<div class="chart__x"><span>' + fmtD(dateAt(0), hourly) + "</span><span>" + fmtD(dateAt(Math.round((n - 1) / 2)), hourly) + "</span><span>" + fmtD(dateAt(n - 1), hourly) + "</span></div>" +
      '<div class="chart__cursor" hidden></div><div class="chart__tip" hidden></div></div>';
  }
  function bindChart() {
    document.querySelectorAll(".chart").forEach(function (el) {
      var vals = el.getAttribute("data-values").split(",").map(Number), step = Number(el.getAttribute("data-step")), end = new Date(el.getAttribute("data-end")).getTime();
      var tip = el.querySelector(".chart__tip"), cur = el.querySelector(".chart__cursor"), n = vals.length, hourly = step < 86400000;
      var show = function (i) {
        var frac = i / (n - 1), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = (hi - lo) * 0.14 || 1;
        var topPct = 100 - ((vals[i] - (lo - pad)) / (hi + pad - (lo - pad))) * 100;
        var d = new Intl.DateTimeFormat(O.lang === "ru" ? "ru-RU" : "en-US", hourly ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false } : { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(end - (n - 1 - i) * step));
        tip.innerHTML = '<span class="muted">' + esc(d) + "</span><b>" + esc(f.usd(vals[i])) + "</b>";
        tip.hidden = false; cur.hidden = false;
        tip.style.setProperty("--left", frac * 100 + "%"); tip.style.setProperty("--top", topPct); tip.setAttribute("data-flip", frac > 0.7 ? "1" : "0");
        cur.style.setProperty("--left", frac * 100 + "%");
      };
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))); show(i);
      });
      el.addEventListener("pointerleave", function () { if (!el.hasAttribute("data-tip-index")) { tip.hidden = true; cur.hidden = true; } });
      if (el.hasAttribute("data-tip-index")) { show(Number(el.getAttribute("data-tip-index"))); }
    });
  }
  O.afterRender = (O.afterRender || []).concat([bindChart]);

  /* ---------- widget bodies ---------- */
  var BODY = {};

  BODY.balance = function (c) {
    var net = c.network, per = c.period, S = c.state === "nohistory" ? null : D.series(net, per), total = net === "all" ? D.portfolio.totalCents : D.netTotals[net];
    if (c.state === "loading") { return { body: '<div class="bal">' + skel([34, 18]) + '<div class="skeleton skeleton--block"></div></div>' }; }
    if (c.state === "error") { return { body: errorBox() }; }
    var change = S ? S.values[S.values.length - 1] - S.values[0] : 0, ratio = S ? change / S.values[0] : 0;
    var stale = c.state === "offline";
    var netLabel = net === "all" ? t("dash.balance.network.all") : chainName(net);
    var controls = '<div class="bal__controls"><button type="button" id="dash-network" class="btn btn--sm" data-overlay="network-menu" aria-haspopup="menu">' + (net === "all" ? "" : logo(D.chainLogo[net])) + "<span>" + esc(netLabel) + "</span>" + u.ic("chevron-down", "icon--sm") + "</button>" +
      '<div class="seg" role="group">' + ["24h", "7d", "30d", "90d"].map(function (p) { return '<button type="button" class="seg__btn" data-param="period=' + p + '"' + (p === per ? ' aria-pressed="true"' : "") + ">" + t("dash.balance.period." + p) + "</button>"; }).join("") + "</div>" +
      u.btn({ id: "dash-info", kind: "ghost", iconOnly: true, icon: "info", aria: t("dash.balance.info"), overlay: "balance-info" }) + "</div>";
    var head = '<div class="bal__head"><div><div class="bal__total">' + esc(f.usd(total)) + '</div><div class="bal__delta ' + (change < 0 ? "negative" : "positive") + '">' +
      (S ? esc((change < 0 ? "−" : "+") + f.usd(Math.abs(change)) + " · " + pct(ratio)) + ' <span class="muted">' + t("dash.balance.change") + "</span>" : '<span class="muted">' + t("dash.balance.change") + "</span>") + "</div></div>" + controls + "</div>";
    var graph = S ? chart(S, c.overlay === "chart-tip" ? Math.round((S.values.length - 1) * 0.72) : undefined)
      : '<div class="empty empty--chart">' + u.ic("clock") + '<p class="muted">' + t("dash.balance.nohistory") + "</p></div>";
    var foot = '<div class="bal__foot muted"><span>' + esc(O.plural("dash.balance.wallets", D.portfolio.walletCount)) + "</span><span>" + esc(stale ? t("dash.balance.stale", { time: f.time(D.portfolio.staleIso) }) : t("dash.balance.updated", { time: f.time(D.portfolio.updatedIso) })) + "</span></div>";
    return { body: '<div class="bal">' + head + '<div class="bal__graph">' + graph + "</div>" + foot + "</div>" };
  };

  BODY.quotes = function (c) {
    if (c.state === "loading") { return { body: skel([100, 100, 100, 100, 100, 100]) }; }
    if (c.state === "error") { return { body: errorBox() }; }
    var rows = (c.state === "many" ? D.quotes.many : D.quotes.normal).map(function (q) {
      return "<tr><td>" + '<span class="cell">' + (q.logo ? logo(q.logo) : monoLogo(q.sym)) + "<span>" + esc(q.sym) + "</span></span></td><td class=\"right\">" + esc(usd2(q.cents)) + '</td><td class="right ' + (q.ch < 0 ? "negative" : (q.ch > 0 ? "positive" : "muted")) + '">' + esc(pct(q.ch)) + "</td></tr>";
    }).join("");
    return { body: '<table class="tbl"><thead><tr><th>' + t("dash.quotes.col.asset") + '</th><th class="right">' + t("dash.quotes.col.price") + '</th><th class="right">' + t("dash.quotes.col.change") + "</th></tr></thead><tbody>" + rows + "</tbody></table>" };
  };

  BODY.top = function (c) {
    if (c.state === "loading") { return { body: skel([100, 100, 100, 100, 100]) }; }
    var list = D.topWallets[c.state === "many" ? "many" : (c.state === "long" ? "long" : "normal")];
    var rows = list.map(function (w) {
      return "<tr><td><span class=\"cell\">" + logo(D.chainLogo[w.chain]) + '<span class="cell__text"><span class="ellipsis">' + esc(w.name) + '</span></span></span></td><td class="col-addr mono muted">' + esc(w.addr) + '</td><td class="right">' + esc(f.usd(w.usd)) + "</td></tr>";
    }).join("");
    return { body: '<table class="tbl"><thead><tr><th>' + t("dash.top.col.wallet") + '</th><th class="col-addr">' + t("dash.top.col.address") + '</th><th class="right">' + t("dash.top.col.value") + "</th></tr></thead><tbody>" + rows + "</tbody></table>", foot: link("dash.link.wallets", "screen=wallets") };
  };

  BODY.work = function (c) {
    var todo = c.state === "todo" || c.state === "long";
    if (c.state === "loading") { return { body: skel([60, 100, 60, 100]) }; }
    if (!todo) { return { body: D.runs.map(u.run).join(""), foot: link("dash.link.runs", "screen=runs") }; }
    var list = c.state === "long" ? D.todoLong : D.todo;
    if (!list.length) { return { body: '<div class="empty">' + u.ic("check") + '<p class="muted">' + t("dash.todo.empty") + "</p></div>" }; }
    return { title: "dash.w.todo", body: list.map(function (x) {
      return '<div class="todo"><div class="todo__main"><p class="ellipsis">' + esc(x.task) + '</p><p class="muted todo__meta"><span class="ellipsis">' + esc(x.project) + "</span><span>" + esc(O.plural("dash.todo.left", x.total, { left: f.number(x.left) })) + "</span></p></div>" +
        u.btn({ kind: "ghost", text: t("dash.todo.open"), go: "screen=projects" }) + "</div>";
    }).join(""), foot: link("dash.link.projects", "screen=projects") };
  };

  BODY.projects = function (c) {
    if (c.state === "loading") { return { body: skel([100, 100, 100, 100]) }; }
    var list = c.state === "many" ? D.projectsMany : (c.state === "long" ? D.projectsLong : D.projects);
    return { body: list.map(function (p) {
      return '<div class="proj"><div class="proj__row"><span class="ellipsis proj__name">' + esc(p.name) + "</span>" + u.pill(p.status === "claim" ? "done" : (p.status === "active" ? "run" : ""), t("dash.status." + p.status)) + "</div>" +
        u.meter(Math.round((p.done / p.total) * 100), false) + '<p class="muted proj__meta">' + esc(O.plural("dash.profiles.of", p.total, { done: f.number(p.done) })) + "</p></div>";
    }).join(""), foot: link("dash.link.projects", "screen=projects") };
  };

  BODY.positions = function (c) {
    if (c.state === "loading") { return { body: skel([100, 100, 100]) }; }
    return { body: D.positions.map(function (p) {
      var side = t(p.side === "long" ? "dash.pos.long" : "dash.pos.short", { lev: p.lev });
      return '<div class="pos"><div class="pos__head"><span class="pos__pair">' + esc(p.pair) + "</span>" + u.pill(p.side === "long" ? "done" : "failed", side) + '<span class="cell muted">' + logo(p.exLogo) + "<span>" + esc(p.ex) + '</span></span><span class="pos__pnl ' + (p.pnlCents < 0 ? "negative" : "positive") + '">' + esc((p.pnlCents < 0 ? "−" : "+") + f.usd(Math.abs(p.pnlCents))) + "</span></div>" +
        '<dl class="pos__grid"><div><dt>' + t("dash.pos.col.size") + "</dt><dd>" + esc(f.usd(p.sizeCents)) + "</dd></div><div><dt>" + t("dash.pos.col.entry") + "</dt><dd>" + esc(pnum(p.entry)) + "</dd></div><div><dt>" + t("dash.pos.col.mark") + "</dt><dd>" + esc(pnum(p.mark)) + "</dd></div><div><dt>" + t("dash.pos.col.liq") + "</dt><dd>" + esc(pnum(p.liq)) + "</dd></div></dl>" +
        '<div class="pos__dist"><span class="muted">' + t("dash.pos.dist") + "</span>" + u.meter(Math.round(p.dist * 100), false) + "<span>" + esc(f.percent(p.dist)) + "</span></div>" +
        (p.risk ? '<p class="pos__risk negative">' + u.ic("alert", "icon--sm") + t("dash.pos.risk") + "</p>" : "") + "</div>";
    }).join(""), foot: link("dash.link.positions", "screen=exchanges") };
  };

  BODY.log = function (c) {
    if (c.state === "loading") { return { body: skel([100, 100, 100, 100]) }; }
    var list = c.state === "many" ? D.log.concat(D.log, D.log, D.log) : D.log.slice(0, 6);
    return { body: list.map(function (e) {
      var icon = e.level === "info" ? "info" : "alert";
      return '<div class="evt evt--' + e.level + '">' + u.ic(icon, "icon--sm") + '<div class="evt__main"><p class="evt__msg">' + esc(O.tileText(e.key, e.runLabel, e.vars)) + '</p><p class="muted evt__meta">' + esc(t("dash.log.level." + e.level)) + " · " + esc(t("dash.log.src." + e.src)) + " · " + f.time(e.t) + "</p></div></div>";
    }).join(""), foot: link("dash.link.log", "screen=log") };
  };

  BODY.stats = function (c) {
    if (c.state === "loading") { return { body: skel([50, 50, 50, 50]) }; }
    var s = D.stats, items = [["profiles", s.profiles], ["wallets", s.wallets], ["networks", s.networks], ["exchanges", s.exchanges], ["runsDone", s.runsDone], ["runsFailed", s.runsFailed]];
    return { body: '<dl class="stats-grid">' + items.map(function (i) { return "<div><dt>" + t("dash.stats." + i[0]) + "</dt><dd" + (i[0] === "runsFailed" ? ' class="negative"' : "") + ">" + f.number(i[1]) + "</dd></div>"; }).join("") + "</dl>" };
  };

  /* ---------- widget chrome ---------- */
  function widget(it, c, edit) {
    var spec = SPEC[it.id], r = BODY[it.id](c), title = r.title || spec.title;
    var meta = c.state === "offline" && (it.id === "quotes" || it.id === "top") ? u.pill("", t("dash.balance.stale", { time: f.time(D.portfolio.staleIso) }), "clock") : "";
    var tools = edit ? '<div class="widget__tools"><button type="button" class="btn btn--ghost btn--icon btn--sm" data-grip aria-label="' + esc(t("dash.edit.drag")) + '">' + u.ic("grip") + "</button>" +
      u.btn({ id: "size-" + it.id, kind: "ghost", iconOnly: true, size: "sm", icon: "sliders", aria: t("dash.edit.size"), overlay: "size-menu", target: it.id }) +
      '<button type="button" class="btn btn--ghost btn--icon btn--sm" data-remove="' + it.id + '" aria-label="' + esc(t("dash.edit.remove")) + '">' + u.ic("x") + "</button></div>" : "";
    return '<section class="widget card" data-widget="' + it.id + '" data-size="' + O.layout.sizeClass(it.w) + '" style="--x:' + it.x + ";--y:" + it.y + ";--w:" + it.w + ";--h:" + it.h + '">' +
      '<header class="widget__head"><h2 class="card__title">' + t(title) + "</h2>" + meta + tools + '</header><div class="widget__body card__scroll">' + r.body + "</div>" + (r.foot || "") +
      (edit ? '<span class="widget__resize" data-resize aria-label="' + esc(t("dash.edit.resize")) + '">' + u.ic("resize", "icon--sm") + "</span>" : "") + "</section>";
  }

  function onboarding() {
    var steps = [["profile", "profiles", "screen=profiles"], ["keys", "wallets", "screen=wallets"], ["sources", "settings", "screen=settings"], ["backup", "download", "screen=settings"]];
    return '<section class="card start"><div class="start__head"><h2 class="start__title">' + t("dash.start.title") + '</h2><p class="muted">' + t("dash.start.lead") + "</p></div>" +
      '<div class="start__steps">' + steps.map(function (s) {
        return '<div class="start__step"><span class="start__icon">' + u.ic(s[1]) + '</span><div class="start__text"><p class="start__name">' + t("dash.start." + s[0] + ".title") + '</p><p class="muted">' + t("dash.start." + s[0] + ".text") + "</p></div>" + u.btn({ text: t("dash.start.action"), go: s[2] }) + "</div>";
      }).join("") + '</div><div class="start__foot">' + u.meter(0, false) + '<p class="muted">' + t("dash.start.progress", { done: 0 }) + "</p></div></section>";
  }

  O.screens.dashboard = function (c) {
    var st = c.state, edit = st === "edit" || st === "edit-empty";
    var layout = O.layout.get(c, st === "futures" ? DEFAULT_FUTURES : DEFAULT);
    var hasPositions = st === "futures";
    var items = layout.filter(function (i) { return SPEC[i.id] && (!SPEC[i.id].onlyWithData || hasPositions); });
    var banner = st === "offline" ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(t("shell.stale.banner", { time: f.time(D.portfolio.staleIso) })) + "</p>" + u.btn({ text: t("common.button.retry"), icon: "refresh" }) + "</div>" : "";
    var actions = edit
      ? u.btn({ icon: "plus", text: t("dash.action.add"), overlay: "edit-add" }) + u.btn({ kind: "ghost", text: t("dash.action.reset"), id: "dash-reset" }) + u.btn({ kind: "primary", icon: "check", text: t("dash.action.done"), go: "screen=dashboard&state=normal" })
      : u.btn({ icon: "layout", text: t("dash.action.customize"), go: "screen=dashboard&state=edit" }) + u.btn({ kind: "primary", icon: "refresh", text: t("dash.action.refresh") });
    var body;
    if (st === "empty") { body = onboarding(); }
    else if (!items.length) {
      body = '<div class="dash__grid dash__grid--empty"><div class="empty empty--page">' + u.ic("layout") + '<p class="empty__title">' + t("dash.layout.empty.title") + '</p><p class="muted">' + t("dash.layout.empty.text") + "</p>" + u.btn({ kind: "primary", icon: "plus", text: t("dash.action.add"), overlay: "edit-add" }) + "</div></div>";
    } else {
      body = '<div class="dash__grid" style="--rows:' + Math.max(6, O.layout.rows(items)) + '">' + items.map(function (i) { return widget(i, c, edit); }).join("") + "</div>";
    }
    return { layout: "app", nav: "dashboard", title: "shell.nav.dashboard", actions: actions, body: banner + '<div class="dash"' + (edit ? " data-edit" : "") + ">" + body + "</div>" };
  };

  /* ---------- overlays ---------- */
  O.overlays["network-menu"] = function (c) {
    var items = [["all", null]].concat(D.networks.map(function (n) { return [n, D.chainLogo[n]]; }));
    return '<div class="menu" role="menu" data-opening data-anchor="dash-network" data-place="bottom-start">' + items.map(function (i) {
      var label = i[0] === "all" ? t("dash.balance.network.all") : chainName(i[0]);
      return '<button type="button" class="menu__item" role="menuitemradio" aria-checked="' + (c.network === i[0]) + '" data-param="network=' + i[0] + '&overlay=">' + (i[1] ? logo(i[1]) : u.ic("layout", "icon--sm")) + "<span>" + esc(label) + "</span>" + (c.network === i[0] ? '<span class="check-slot">' + u.ic("check", "icon--sm") + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  };
  O.overlays["balance-info"] = function () {
    return '<div class="popover popover--anchored" role="dialog" aria-label="' + esc(t("dash.info.title")) + '" data-opening data-anchor="dash-info" data-place="bottom-end"><p class="popover__title">' + t("dash.info.title") + "</p><p class=\"muted\">" + esc(t("dash.info.body", { time: f.time(D.portfolio.updatedIso) })) + "</p><p>" + esc(O.plural("dash.info.missing", D.portfolio.missingPrices)) + "</p></div>";
  };
  O.overlays["size-menu"] = function (c) {
    var id = c.target || "balance", spec = SPEC[id], cur = (O.layout.current() || []).filter(function (i) { return i.id === id; })[0] || { w: spec.def[0], h: spec.def[1] };
    return '<div class="menu" role="menu" data-opening data-anchor="size-' + id + '" data-place="bottom-end"><p class="menu__title">' + t("dash.edit.size") + "</p>" + spec.sizes.map(function (z) {
      var on = z[1] === cur.w && z[2] === cur.h;
      return '<button type="button" class="menu__item" role="menuitemradio" aria-checked="' + on + '" data-resize-to="' + id + "," + z[1] + "," + z[2] + '"><span>' + t("dash.size." + z[0]) + '</span><span class="muted mono">' + z[1] + " × " + z[2] + "</span>" + (on ? '<span class="check-slot">' + u.ic("check", "icon--sm") + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  };
  O.overlays["edit-add"] = function (c) {
    var onBoard = (O.layout.current() || []).map(function (i) { return i.id; });
    var rest = Object.keys(SPEC).filter(function (k) { return onBoard.indexOf(k) < 0; });
    var list = rest.length ? rest.map(function (k) {
      return '<div class="gallery__item"><div class="gallery__text"><p class="gallery__name">' + t(SPEC[k].title) + '</p><p class="muted">' + t(SPEC[k].desc) + "</p>" + (SPEC[k].onlyWithData ? '<p class="gallery__note">' + u.ic("info", "icon--sm") + t("dash.add.futures") + "</p>" : "") + "</div>" +
        '<button type="button" class="btn" data-add="' + k + '">' + u.ic("plus", "icon--sm") + "<span>" + t("dash.add.action") + "</span></button></div>";
    }).join("") : '<p class="muted">' + t("dash.add.none") + "</p>";
    return '<div class="overlay overlay--drawer" data-opening role="dialog" aria-modal="true" aria-label="' + esc(t("dash.add.title")) + '"><div class="overlay__scrim" data-close></div><aside class="drawer"><header class="drawer__head"><div><h2 class="dialog__title">' + t("dash.add.title") + '</h2><p class="muted">' + t("dash.add.lead") + "</p></div>" +
      u.btn({ kind: "ghost", iconOnly: true, icon: "x", aria: t("common.button.close"), close: true }) + '</header><div class="drawer__body">' + list + "</div></aside></div>";
  };

  /* ---------- edit actions ---------- */
  document.addEventListener("click", function (e) {
    var c = O.ctx && O.ctx(), frozen = document.documentElement.hasAttribute("data-freeze");
    var rm = e.target.closest("[data-remove]");
    if (rm) { O.layout.set(O.layout.compact(O.layout.clone(O.layout.current().filter(function (i) { return i.id !== rm.getAttribute("data-remove"); }))), { freeze: frozen }); O.render(); e.stopPropagation(); return; }
    var add = e.target.closest("[data-add]");
    if (add) {
      var id = add.getAttribute("data-add"), s = SPEC[id], cur = O.layout.current().slice(), pos = O.layout.firstFree(cur, s.def[0], s.def[1]);
      cur.push({ id: id, x: pos.x, y: pos.y, w: s.def[0], h: s.def[1] });
      O.layout.set(cur, { freeze: frozen }); O.render(); e.stopPropagation(); return;
    }
    var rz = e.target.closest("[data-resize-to]");
    if (rz) { var p = rz.getAttribute("data-resize-to").split(","); O.layout.set(O.layout.place(O.layout.current(), p[0], undefined, undefined, Number(p[1]), Number(p[2])), { freeze: frozen }); var q = new URLSearchParams(location.search); q.delete("overlay"); q.delete("target"); history.pushState(null, "", "?" + q.toString()); O.render(); e.stopPropagation(); return; }
    if (e.target.closest("#dash-reset")) { O.layout.reset(); O.render(); e.stopPropagation(); }
    void c;
  }, true);
})();
