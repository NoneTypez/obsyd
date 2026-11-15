/* Module 3b: batch send (WL-10): setup → preview → dry run → queue. */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc, B = D.batch;
  var STEPS = ["config", "preview", "dryrun", "queue"];
  var money = function (c) { return f.usd(c, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var select = function (id, label, options, sel) { return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '">' + options.map(function (o) { return "<option" + (o === sel ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>"; };
  var totalCents = B.ops.reduce(function (s, o) { return s + o.amountCents; }, 0), gasCents = B.ops.reduce(function (s, o) { return s + o.gasCents; }, 0);

  function stepper(cur) {
    var idx = STEPS.indexOf(cur);
    return '<ol class="steps">' + STEPS.map(function (s, i) {
      var state = i < idx ? "done" : (i === idx ? "current" : "todo");
      return '<li class="steps__item" data-state="' + state + '"' + (state === "current" ? ' aria-current="step"' : "") + '><span class="steps__mark">' + (state === "done" ? u.ic("check", "icon--sm") : (i + 1)) + "</span><span>" + t("wl.batch.step." + s) + "</span></li>";
    }).join("") + "</ol>";
  }
  var stat = function (k, v) { return '<div class="pf__stat"><span class="muted">' + t("wl.batch.stat." + k) + '</span><strong class="pf__big">' + v + "</strong></div>"; };
  function opsTable(statusFn) {
    return '<table class="tbl tbl--rows"><thead><tr><th>' + t("wl.batch.col.from") + "</th><th>" + t("wl.batch.col.to") + '</th><th class="right">' + t("wl.batch.col.amount") + '</th><th class="right">' + t("wl.batch.col.gas") + "</th>" + (statusFn ? "<th>" + t("wl.batch.col.status") + "</th>" : "") + "</tr></thead><tbody>" + B.ops.map(function (o, i) {
      return '<tr><td><span class="ellipsis">' + esc(o.from) + '</span></td><td class="mono muted">' + esc(o.toAddr) + '</td><td class="right">' + esc(money(o.amountCents)) + '</td><td class="right muted">' + esc(money(o.gasCents)) + "</td>" + (statusFn ? "<td>" + statusFn(i) + "</td>" : "") + "</tr>";
    }).join("") + "</tbody></table>";
  }
  var qStatus = function (kind, err) {
    var map = { confirmed: ["done", "check"], sent: ["run", "send"], signing: ["run", "key"], queued: ["", "clock"], failed: ["failed", "alert"], cancelled: ["stopped", "stop"] };
    return u.pill(map[kind][0], t("wl.q." + kind), map[kind][1]) + (err ? ' <span class="muted qerr">' + t(err) + "</span>" : "");
  };

  function content(c) {
    var st = c.state, foot = "", body = "";
    if (st === "config") {
      body = '<div class="split"><section class="form"><div class="field"><span class="field__label">' + t("wl.batch.source") + '</span><p>' + esc(O.plural("wl.batch.sources", 12)) + "</p></div>" + select("b-asset", t("wl.batch.asset"), ["ETH", "USDC"], "ETH") + select("b-rule", t("wl.batch.rule"), [t("wl.batch.rule.fixed"), t("wl.batch.rule.all")], t("wl.batch.rule.fixed")) + u.field({ id: "b-amt", label: t("wl.send.amount"), mono: true, value: "0.05" }) + "</section>" +
        '<section class="form"><div class="field"><span class="field__label">' + t("wl.batch.recipient") + '</span><div class="choices"><label class="choice"><input type="radio" name="rc" checked><span class="choice__mark"></span><span class="choice__text">' + t("wl.batch.recipient.own") + '</span></label><label class="choice"><input type="radio" name="rc"><span class="choice__mark"></span><span class="choice__text">' + t("wl.batch.recipient.single") + "</span></label></div></div>" +
        '<div class="field"><span class="field__label">' + t("wl.batch.limits") + '</span><div class="form form--2">' + u.field({ id: "b-max", label: t("wl.batch.limit.max"), mono: true, value: f.usd(B.limits.maxCents) }) + u.field({ id: "b-ops", label: t("wl.batch.limit.ops"), mono: true, value: String(B.limits.maxOps) }) + '</div><p class="field__hint">' + t("wl.batch.limit.hint") + "</p></div></section></div>";
      foot = u.btn({ kind: "ghost", text: t("wl.gen.back"), go: "screen=wallets" }) + u.btn({ kind: "primary", text: t("wl.batch.next"), go: "screen=batch&state=preview" });
    } else if (st === "preview") {
      body = '<div class="pf__sum">' + stat("ops", B.ops.length) + stat("total", esc(money(totalCents))) + stat("recipients", B.ops.length) + stat("gas", esc(money(gasCents))) + '</div><div class="bt__cols"><div class="bt__ops">' + opsTable(null) + '</div><aside class="bt__skipbox"><h2 class="sec__title">' + t("wl.batch.skipped") + '</h2><div class="rejects">' + B.skipped.map(function (s) { return '<div class="reject reject--stack"><b>' + esc(s.label) + "</b><span class=\"muted\">" + t("wl.batch.skip." + s.reason) + "</span></div>"; }).join("") + '</div><p class="muted">' + t("wl.batch.skipped.note") + "</p></aside></div>";
      foot = u.btn({ kind: "ghost", text: t("wl.batch.back"), go: "screen=batch&state=config" }) + u.btn({ kind: "primary", text: t("wl.batch.dry"), go: "screen=batch&state=dryrun" });
    } else if (st === "dryrun") {
      body = '<div class="banner banner--ok">' + u.ic("check") + '<div class="banner__text"><p><b>' + esc(t("wl.batch.dry.result", { ok: 11, total: 12 })) + "</b></p><p>" + t("wl.batch.dry.note") + "</p></div></div>" + opsTable(function (i) { return i === 7 ? qStatus("failed", "wl.err.gas") : u.pill("done", t("wl.batch.sim"), "check"); });
      foot = u.btn({ kind: "ghost", text: t("wl.batch.back"), go: "screen=batch&state=preview" }) + u.btn({ kind: "primary", icon: "send", text: t("wl.batch.send"), overlay: "batch-confirm" });
    } else {
      var seq = { "queue-running": ["confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "signing", "sent", "queued", "queued", "queued"],
        "queue-partial": ["confirmed", "confirmed", "confirmed", "failed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "failed", "confirmed", "confirmed"],
        "queue-cancelled": ["confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "cancelled", "cancelled", "cancelled", "cancelled", "cancelled", "cancelled", "cancelled"],
        "queue-done": ["confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed", "confirmed"] }[st];
      var done = seq.filter(function (s) { return s === "confirmed"; }).length, failed = seq.filter(function (s) { return s === "failed"; }).length;
      var spent = Math.round(totalCents * (done / 12) + gasCents * (done / 12)), limit = B.limits.maxCents;
      var banner = st === "queue-partial" ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(O.plural("wl.q.partial", failed)) + "</p></div>" : (st === "queue-cancelled" ? '<div class="banner">' + u.ic("stop") + '<p class="banner__text">' + t("wl.q.cancelled") + "</p></div>" : (st === "queue-done" ? '<div class="banner banner--ok">' + u.ic("check") + '<p class="banner__text">' + t("wl.q.done") + "</p></div>" : ""));
      body = banner + '<div class="qstrip"><div><strong class="pf__big">' + esc(t("wl.q.progress", { done: done, total: 12 })) + '</strong><div class="muted">' + esc(t("run.limit", { spent: money(spent), limit: f.usd(limit) })) + "</div></div>" + u.meter(Math.round((spent / limit) * 100)) + "</div>" +
        opsTable(function (i) { return qStatus(seq[i], seq[i] === "failed" ? (i === 3 ? "wl.err.nonce" : "wl.err.gas") : ""); });
      foot = st === "queue-running" ? u.btn({ kind: "danger", icon: "stop", text: t("wl.q.cancel"), overlay: "delete-wallets" }) : (st === "queue-partial" ? u.btn({ kind: "ghost", text: t("wl.q.close"), go: "screen=wallets" }) + u.btn({ kind: "primary", icon: "refresh", text: t("wl.q.retry") })
        : (st === "queue-cancelled" ? u.btn({ kind: "ghost", text: t("wl.q.close"), go: "screen=wallets" }) + u.btn({ kind: "primary", icon: "runs", text: t("wl.q.resume") }) : u.btn({ kind: "primary", text: t("wl.q.close"), go: "screen=wallets" })));
    }
    return { body: body, foot: foot };
  }
  O.screens.batch = function (c) {
    var cur = c.state.indexOf("queue") === 0 ? "queue" : c.state, r = content(c);
    return { layout: "app", nav: "wallets", title: "wl.batch.title", crumb: u.btn({ kind: "ghost", size: "sm", icon: "arrow-left", text: t("shell.nav.wallets"), go: "screen=wallets" }),
      body: '<section class="card bt">' + stepper(cur) + '<div class="card__scroll bt__body">' + r.body + '</div><div class="bt__foot">' + r.foot + "</div></section>" };
  };
  O.overlays["batch-confirm"] = function () {
    var word = t("wl.batch.confirm.value");
    var sum = u.sumbox([[t("wl.batch.stat.total"), esc(money(totalCents))], [t("wl.batch.stat.gas"), esc(money(gasCents))], [t("wl.batch.limit.max"), esc(f.usd(B.limits.maxCents))]], t("wl.batch.confirm.fail", { ok: 11, total: 12, failed: 1 }));
    return u.dialog({ icon: "send", title: t("wl.batch.confirm.title"), body: t("wl.batch.confirm.body"), content: sum + '<div class="field"><label class="field__label" for="bc-input">' + t("wl.batch.confirm.prompt") + '</label><input class="input input--mono" id="bc-input" data-typed="' + esc(word) + '" data-gates="bc-go" autocomplete="off"></div>',
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "bc-go", kind: "primary", text: t("wl.batch.confirm.action"), disabled: true, go: "screen=batch&state=queue-running" }) });
  };
})();
