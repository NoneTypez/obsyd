/* Module 3b: batch send (WL-10): setup → preview → dry run → queue. */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc, B = D.batch;
  var STEPS = ["config", "preview", "dryrun", "queue"];
  var money = function (c) { return f.usd(c, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var select = function (id, label, options, sel) { return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '">' + options.map(function (o) { return "<option" + (o === sel ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>"; };
  var T = O.tx, num = function (x) { return f.number(x, { maximumFractionDigits: 6 }); };
  /* what the batch acts on: the static demo (no parameters), or the transfer chosen in the dialog (dir, ex, src, sel, tok, amt, seed, acc in the URL) */
  var ETH_CENTS = 341280;
  var staticOps = B.ops.map(function (o) { return { from: o.from, toAddr: o.toAddr, amount: Math.round(o.amountCents / ETH_CENTS * 10000) / 10000, sym: "ETH", usdCents: o.amountCents, gasCents: o.gasCents }; });
  var ops = staticOps, skipped = [], dyn = null, totalCents = 0, gasCents = 0;
  var sum = function (key) { return ops.reduce(function (s, o) { return s + o[key]; }, 0); };
  function prepare(c) {
    dyn = null; ops = staticOps; skipped = B.skipped.map(function (s) { return { label: s.label, text: t("wl.batch.skip." + s.reason) }; });
    if (c.amt) {
      var ex = T.exchange(c.ex), dep = c.dir !== "withdraw", tg = T.selection(c, c.sel === null ? ex.id : null), accs = T.accounts(ex.id), acc = accs.filter(function (a) { return a.id === c.acc; })[0] || accs[0];
      var toks = dep ? T.commonTokens(tg.wallets) : T.accountTokens(ex.id, acc.id), tok = toks.filter(function (x) { return x.sym === c.tok; })[0] || toks[0];
      var P = tok && O.amount.parse(c.amt, { words: t("tx.amount.words").split("|"), maxDecimals: tok.dec });
      if (P && P.ok) {
        var avail = dep ? 0 : T.accountBalance(ex.id, acc.id, tok.sym), reserve = dep ? T.reserve(tok.sym) : 0;
        var send = dep ? tg.wallets.filter(function (w) { return T.hasAddress(w, ex.id); }) : tg.wallets;
        var plan = O.amount.plan(P, send.map(function (w) { return { id: w.id, balance: dep ? T.walletBalance(w, tok.sym) : avail }; }), { seed: Number(c.seed) || 1, maxDecimals: tok.dec, reserve: reserve });
        ops = []; skipped = [];
        if (dep) { tg.wallets.forEach(function (w) { if (!T.hasAddress(w, ex.id)) { skipped.push({ label: w.label, text: t("wl.batch.skip.noAddress") }); } }); }
        send.forEach(function (w, i) {
          var r = plan[i];
          if (r.status === "ok") { ops.push({ from: dep ? w.label : ex.name + " \u00b7 " + acc.label, toAddr: dep ? T.depositAddress(w, ex.id) : T.walletAddress(w), amount: r.amount, sym: tok.sym, usdCents: T.usdCents(tok.sym, r.amount), gasCents: dep ? T.gas(w.chain) : 100 }); }
          else { skipped.push({ label: w.label, text: t("wl.batch.skip.lowBalance", { token: tok.sym }) }); }
        });
        var cfg = { dir: dep ? "deposit" : "withdraw", dec: tok.dec, sym: tok.sym, reserve: reserve };
        dyn = { dep: dep, ex: ex, text: O.tx.describe(cfg, P), random: P.kind === "range" || P.kind === "range-percent", over: !dep && O.amount.total(plan) > avail + 1e-9, sym: tok.sym, total: O.amount.total(plan), avail: avail };
      }
    }
    totalCents = sum("usdCents"); gasCents = sum("gasCents");
  }
  /* every dynamic parameter travels with the links of the batch screen */
  function carry(c) { return c.amt ? ["dir", "ex", "src", "sel", "tok", "amt", "seed", "acc"].filter(function (k) { return c[k]; }).map(function (k) { return "&" + k + "=" + encodeURIComponent(c[k]); }).join("") : ""; }
  /* back from the preview reopens the transfer dialog where it was opened: the Exchange screen (no selection), Profiles or Wallets */
  function backUrl(c) {
    var screen = c.sel === null ? "exchange&tab=accounts" : (c.src === "profiles" ? "profiles" : "wallets");
    return "screen=" + screen + "&overlay=transfer" + carry(c);
  }

  function stepper(cur) {
    var idx = STEPS.indexOf(cur);
    return '<ol class="steps">' + STEPS.map(function (s, i) {
      var state = i < idx ? "done" : (i === idx ? "current" : "todo");
      return '<li class="steps__item" data-state="' + state + '"' + (state === "current" ? ' aria-current="step"' : "") + '><span class="steps__mark">' + (state === "done" ? u.ic("check", "icon--sm") : (i + 1)) + "</span><span>" + t("wl.batch.step." + s) + "</span></li>";
    }).join("") + "</ol>";
  }
  var stat = function (k, v) { return '<div class="pf__stat"><span class="muted">' + t("wl.batch.stat." + k) + '</span><strong class="pf__big">' + v + "</strong></div>"; };
  function opsTable(statusFn) {
    return '<table class="tbl tbl--rows"><thead><tr><th>' + t("wl.batch.col.from") + "</th><th>" + t("wl.batch.col.to") + '</th><th class="right">' + t("wl.batch.col.amount") + '</th><th class="right">' + t(dyn && !dyn.dep ? "wl.send.fee" : "wl.batch.col.gas") + "</th>" + (statusFn ? "<th>" + t("wl.batch.col.status") + "</th>" : "") + "</tr></thead><tbody>" + ops.map(function (o, i) {
      return '<tr><td><span class="ellipsis">' + esc(o.from) + '</span></td><td class="mono muted">' + esc(o.toAddr) + '</td><td class="right">' + esc(T.fmt(o.amount, T.decimals(o.sym)) + " " + o.sym) + ' <span class="muted amt-usd">' + esc(money(o.usdCents)) + '</span></td><td class="right muted">' + esc(money(o.gasCents)) + "</td>" + (statusFn ? "<td>" + statusFn(i) + "</td>" : "") + "</tr>";
    }).join("") + "</tbody></table>";
  }
  var qStatus = function (kind, err) {
    var map = { confirmed: ["done", "check"], sent: ["run", "send"], signing: ["run", "key"], queued: ["", "clock"], failed: ["failed", "alert"], cancelled: ["stopped", "stop"] };
    return u.pill(map[kind][0], t("wl.q." + kind), map[kind][1]) + (err ? ' <span class="muted qerr">' + t(err) + "</span>" : "");
  };

  /* indexes of the operations a dry run reports as failing, and the status of every operation per queue state, for any number of operations (12 reproduces the static demo) */
  var failIdx = function (n) { return n >= 3 ? [Math.floor(n * 0.6)] : []; };
  function queueSeq(st, n) {
    var k = function (fr) { return Math.max(0, Math.min(n - 1, Math.floor(n * fr))); }, out = [], i;
    for (i = 0; i < n; i++) { out.push("confirmed"); }
    if (st === "queue-running") { var c0 = Math.round(n * 0.58); for (i = c0; i < n; i++) { out[i] = i === c0 ? "signing" : (i === c0 + 1 ? "sent" : "queued"); } }
    else if (st === "queue-partial") { if (n >= 2) { out[k(0.25)] = "failed"; } if (n >= 4) { out[k(0.8)] = "failed"; } }
    else if (st === "queue-cancelled") { for (i = Math.round(n * 0.45); i < n; i++) { out[i] = "cancelled"; } }
    return out;
  }
  /* what this batch is: the transfer chosen in the dialog and how the amount was read */
  var header = function () {
    return dyn ? '<div class="bt__head"><h2 class="sec__title">' + esc(t(dyn.dep ? "tx.dep.title" : "tx.wd.title", { exchange: dyn.ex.name })) + '</h2><p class="muted">' + esc(dyn.text) + "</p>" + (dyn.over ? '<p class="field__error">' + u.ic("alert", "icon--sm") + "<span>" + esc(t("tx.st.over", { total: T.fmt(dyn.total, T.decimals(dyn.sym)), available: T.fmt(dyn.avail, T.decimals(dyn.sym)), token: dyn.sym })) + "</span></p>" : "") + "</div>" : "";
  };
  function content(c) {
    var st = c.state, foot = "", body = "";
    if (st === "config") {
      body = '<div class="split"><section class="form"><div class="field"><span class="field__label">' + t("wl.batch.source") + '</span><p>' + esc(O.plural("wl.batch.sources", 12)) + "</p></div>" + select("b-asset", t("wl.batch.asset"), ["ETH", "USDC"], "ETH") + select("b-rule", t("wl.batch.rule"), [t("wl.batch.rule.fixed"), t("wl.batch.rule.all")], t("wl.batch.rule.fixed")) + u.field({ id: "b-amt", label: t("wl.send.amount"), mono: true, value: "0.05" }) + "</section>" +
        '<section class="form"><div class="field"><span class="field__label">' + t("wl.batch.recipient") + '</span><div class="choices"><label class="choice"><input type="radio" name="rc" checked><span class="choice__mark"></span><span class="choice__text">' + t("wl.batch.recipient.own") + '</span></label><label class="choice"><input type="radio" name="rc"><span class="choice__mark"></span><span class="choice__text">' + t("wl.batch.recipient.single") + "</span></label></div></div>" +
        '<div class="field"><span class="field__label">' + t("wl.batch.limits") + '</span><div class="form form--2">' + u.field({ id: "b-max", label: t("wl.batch.limit.max"), mono: true, value: f.usd(B.limits.maxCents) }) + u.field({ id: "b-ops", label: t("wl.batch.limit.ops"), mono: true, value: String(B.limits.maxOps) }) + '</div><p class="field__hint">' + t("wl.batch.limit.hint") + "</p></div></section></div>";
      foot = u.btn({ kind: "ghost", text: t("wl.gen.back"), go: "screen=wallets" }) + u.btn({ kind: "primary", text: t("wl.batch.next"), go: "screen=batch&state=preview" });
    } else if (st === "preview") {
      body = header() + '<div class="pf__sum">' + stat("ops", ops.length) + stat("total", esc(money(totalCents))) + stat("recipients", ops.length) + stat("gas", esc(money(gasCents))) + '</div><div class="bt__cols"><div class="bt__ops">' + opsTable(null) + '</div><aside class="bt__skipbox"><h2 class="sec__title">' + t("wl.batch.skipped") + '</h2><div class="rejects">' + skipped.map(function (s) { return '<div class="reject reject--stack"><b>' + esc(s.label) + "</b><span class=\"muted\">" + esc(s.text) + "</span></div>"; }).join("") + '</div><p class="muted">' + t("wl.batch.skipped.note") + "</p></aside></div>";
      foot = u.btn({ kind: "ghost", text: t("wl.batch.back"), go: dyn ? backUrl(c) : "screen=batch&state=config" }) + (dyn && dyn.random ? u.btn({ id: "tx-reroll", kind: "ghost", icon: "refresh", text: t("tx.reroll"), attrs: 'data-keep data-param="seed=' + ((Number(c.seed) || 1) + 1) + '"' }) : "") + u.btn({ kind: "primary", text: t("wl.batch.dry"), go: "screen=batch&state=dryrun" + carry(c) });
    } else if (st === "dryrun") {
      body = header() + '<div class="banner banner--ok">' + u.ic("check") + '<div class="banner__text"><p><b>' + esc(t("wl.batch.dry.result", { ok: ops.length - failIdx(ops.length).length, total: ops.length })) + "</b></p><p>" + t("wl.batch.dry.note") + "</p></div></div>" + opsTable(function (i) { return failIdx(ops.length).indexOf(i) >= 0 ? qStatus("failed", "wl.err.gas") : u.pill("done", t("wl.batch.sim"), "check"); });
      foot = u.btn({ kind: "ghost", text: t("wl.batch.back"), go: "screen=batch&state=preview" + carry(c) }) + u.btn({ kind: "primary", icon: "send", text: t("wl.batch.send"), overlay: "batch-confirm" });
    } else {
      var seq = queueSeq(st, ops.length);
      var done = seq.filter(function (s) { return s === "confirmed"; }).length, failed = seq.filter(function (s) { return s === "failed"; }).length;
      var n = ops.length, spent = Math.round(totalCents * (done / n) + gasCents * (done / n)), limit = Math.max(B.limits.maxCents, Math.round((totalCents + gasCents) * 1.25));
      var banner = st === "queue-partial" ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(O.plural("wl.q.partial", failed)) + "</p></div>" : (st === "queue-cancelled" ? '<div class="banner">' + u.ic("stop") + '<p class="banner__text">' + t("wl.q.cancelled") + "</p></div>" : (st === "queue-done" ? '<div class="banner banner--ok">' + u.ic("check") + '<p class="banner__text">' + t("wl.q.done") + "</p></div>" : ""));
      body = header() + banner + '<div class="qstrip"><div><strong class="pf__big">' + esc(t("wl.q.progress", { done: done, total: n })) + '</strong><div class="muted">' + esc(t("run.limit", { spent: money(spent), limit: f.usd(limit) })) + "</div></div>" + u.meter(Math.round((spent / limit) * 100)) + "</div>" +
        opsTable(function (i) { return qStatus(seq[i], seq[i] === "failed" ? (seq.indexOf("failed") === i ? "wl.err.nonce" : "wl.err.gas") : ""); });
      foot = st === "queue-running" ? u.btn({ kind: "danger", icon: "stop", text: t("wl.q.cancel"), overlay: "delete-wallets" }) : (st === "queue-partial" ? u.btn({ kind: "ghost", text: t("wl.q.close"), go: "screen=wallets" }) + u.btn({ kind: "primary", icon: "refresh", text: t("wl.q.retry") })
        : (st === "queue-cancelled" ? u.btn({ kind: "ghost", text: t("wl.q.close"), go: "screen=wallets" }) + u.btn({ kind: "primary", icon: "runs", text: t("wl.q.resume") }) : u.btn({ kind: "primary", text: t("wl.q.close"), go: "screen=wallets" })));
    }
    return { body: body, foot: foot };
  }
  O.screens.batch = function (c) {
    prepare(c);
    var cur = c.state.indexOf("queue") === 0 ? "queue" : c.state, r = content(c);
    return { layout: "app", nav: "wallets", title: "wl.batch.title", crumb: u.btn({ kind: "ghost", size: "sm", icon: "arrow-left", text: t("shell.nav.wallets"), go: "screen=wallets" }),
      body: '<section class="card bt">' + stepper(cur) + '<div class="card__scroll bt__body">' + r.body + '</div><div class="bt__foot">' + r.foot + "</div></section>" };
  };
  O.overlays["batch-confirm"] = function (c) {
    prepare(c);
    var word = t("wl.batch.confirm.value");
    var sum = u.sumbox([[t("wl.batch.stat.total"), esc(money(totalCents))], [t("wl.batch.stat.gas"), esc(money(gasCents))], [t("wl.batch.limit.max"), esc(f.usd(B.limits.maxCents))]], failIdx(ops.length).length ? t("wl.batch.confirm.fail", { ok: ops.length - 1, total: ops.length, failed: 1 }) : "");
    return u.dialog({ icon: "send", title: t("wl.batch.confirm.title"), body: t("wl.batch.confirm.body"), content: sum + '<div class="field"><label class="field__label" for="bc-input">' + t("wl.batch.confirm.prompt") + '</label><input class="input input--mono" id="bc-input" data-typed="' + esc(word) + '" data-gates="bc-go" autocomplete="off"></div>',
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "bc-go", kind: "primary", text: t("wl.batch.confirm.action"), disabled: true, go: "screen=batch&state=queue-running" + carry(c) }) });
  };
})();
