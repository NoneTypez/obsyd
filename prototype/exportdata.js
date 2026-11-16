/* Export data sets (decision 0022): every kind of information the app holds can leave as an open CSV, selectively or completely.
   A data set lists its columns (the header names are a machine format and are not translated); a secret column (private keys, passwords,
   tokens, API secrets) is off by default and is gated by the master password and a typed word. Rows below are demo values: a few sample
   rows for the preview and a demo total. The core writes the real file; the interface and the preview never hold a secret. */
(function () {
  var O = (window.OBSYD = window.OBSYD || { screens: {}, overlays: {} });
  var D = O.data, T = O.tx, X = (O.exp = {});
  var STAMP = "2026-11-13";
  /* c = column; s = secret (gated), m = multi-line cell */
  var c = function (k, o) { return Object.assign({ k: k }, o || {}); };
  var hex = function (seed, n) { var s = "", x = seed * 2654435761 % 4294967296; for (var i = 0; i < n; i++) { x = (x * 1103515245 + 12345) % 2147483648; s += "0123456789abcdef".charAt(x % 16); } return s; };
  var iso = function (s) { return s || ""; };
  var money = function (cents) { return (cents / 100).toFixed(2); };
  var firstN = function (list, n) { return list.slice(0, n); };
  var all = function (cIn) { return cIn.sel === null || cIn.sel === "*" || cIn.sel === ""; };

  var SETS = [
    { id: "wallets", total: function () { return D.stats.wallets; }, sel: true, cols: [c("address"), c("network"), c("label"), c("profile"), c("balances", { m: 1 }), c("value_usd"), c("updated"), c("private_key", { s: 1 })],
      rows: function (cx) {
        var list = cx.state === "many" ? D.walletsMany : (cx.state === "long" ? D.walletsLong : D.wallets), everyone = all(cx), pick = everyone ? list : T.selection(Object.assign({}, cx, { src: "wallets" })).wallets;
        return { list: pick, all: everyone, total: list.length };
      },
      cells: function (w) { var k = T.csvCells(w); return { address: k.address, network: k.network, label: k.label, profile: k.profile, balances: k.balances, value_usd: k.value_usd, updated: iso(w.updated), private_key: "" }; } },
    { id: "profiles", total: function () { return D.stats.profiles; }, sel: true, cols: [c("name"), c("group"), c("notes"), c("wallets", { m: 1 }), c("balances", { m: 1 }), c("proxy"), c("proxy_login"), c("proxy_password", { s: 1 }), c("accounts", { m: 1 }), c("account_secrets", { s: 1, m: 1 }), c("private_keys", { s: 1, m: 1 }), c("progress"), c("value_usd")],
      rows: function (cx) { var everyone = all(cx), list = T.selectedProfiles(cx); return { list: list, all: everyone, total: (cx.state === "many" ? D.profiles.many : D.profiles.normal).length }; },
      cells: function (p) {
        var k = T.profileCells(p), n = p.id.replace(/\D/g, "");
        return { name: k.name, group: k.group, notes: p.id === D.profileDetail.id ? D.profileDetail.notes : "", wallets: k.wallets, balances: k.balances, proxy: p.host ? "socks5://" + p.host + ":1080" : "", proxy_login: p.host ? "user" + n : "", proxy_password: "", accounts: k.accounts, account_secrets: "", private_keys: "", progress: k.progress, value_usd: k.value_usd };
      } },
    { id: "balances", total: 640, cols: [c("wallet"), c("network"), c("token"), c("amount"), c("price_usd"), c("value_usd")],
      rows: function () { var w = D.wallets[0]; return { list: T.networkBalances(w).slice(0, 2).reduce(function (a, n) { return a.concat(n.tokens.slice(0, 1).map(function (x) { return { w: w, net: n.net, x: x }; })); }, []) }; },
      cells: function (r) { var tok = T.walletTokens(r.w).filter(function (x) { return x.sym === r.x.sym; })[0]; return { wallet: r.w.label, network: r.net, token: r.x.sym, amount: T.plain(r.x.amount), price_usd: money(tok ? tok.cents : 100), value_usd: money(Math.round(r.x.amount * (tok ? tok.cents : 100))) }; } },
    { id: "transactions", total: 3204, cols: [c("wallet"), c("network"), c("hash"), c("direction"), c("token"), c("amount"), c("fee"), c("status"), c("time")],
      rows: function () { return { list: firstN(D.walletHistory, 3) }; },
      cells: function (h, i) { return { wallet: D.wallets[0].label, network: "Ethereum", hash: "0x" + hex(40 + (i || 0), 16) + "…", direction: h.dir, token: h.sym, amount: T.plain(h.amount), fee: T.plain(h.fee), status: h.st, time: h.t }; } },
    { id: "exchanges", total: 24, cols: [c("exchange"), c("account"), c("kind"), c("uid"), c("permissions"), c("status"), c("value_usd"), c("api_key", { s: 1 }), c("api_secret", { s: 1 }), c("passphrase", { s: 1 })],
      rows: function () { return { list: D.exAccounts.normal.slice(0, 3) }; },
      cells: function (a) { var e = D.exchanges[0]; return { exchange: e.name, account: a.label, kind: a.kind, uid: a.uid, permissions: a.perms.join(" "), status: e.status, value_usd: money(a.usd), api_key: "", api_secret: "", passphrase: "" }; } },
    { id: "exchange_balances", total: 240, cols: [c("exchange"), c("account"), c("token"), c("free"), c("locked"), c("value_usd")],
      rows: function () { return { list: firstN(D.exBalances.normal, 3) }; },
      cells: function (b) { return { exchange: "Binance", account: "Main account", token: b.sym, free: T.plain(b.free), locked: T.plain(b.locked), value_usd: money(b.usd) }; } },
    { id: "exchange_addresses", total: 108, cols: [c("wallet"), c("exchange"), c("account"), c("network"), c("address"), c("memo"), c("source")],
      rows: function () { return { list: firstN(D.exAddr.normal.filter(function (r) { return r.addr; }), 3) }; },
      cells: function (r) { return { wallet: r.wallet, exchange: "Binance", account: r.acc, network: D.chainLabel[r.chain], address: r.addr, memo: r.memo, source: r.src }; } },
    { id: "projects", total: 7, cols: [c("name"), c("networks"), c("status"), c("tasks"), c("profiles"), c("done"), c("notes"), c("updated")],
      rows: function () { return { list: firstN(D.projectsList.normal, 3) }; },
      cells: function (p, i) { return { name: p.name, networks: p.nets.join(" "), status: p.status, tasks: String(p.tasks), profiles: String(p.total), done: String(p.done), notes: i ? "" : D.pjDetail.notes, updated: p.upd }; } },
    { id: "project_tasks", total: 38, cols: [c("project"), c("task"), c("plugin"), c("order"), c("done_profiles"), c("profiles")],
      rows: function () { return { list: firstN(D.pjDetail.tasks, 3) }; },
      cells: function (k, i) { return { project: "Nebula L2", task: k.label, plugin: k.plugin, order: String((i || 0) + 1), done_profiles: String(k.done), profiles: "52" }; } },
    { id: "project_volume", total: 364, cols: [c("project"), c("profile"), c("transactions"), c("volume_usd"), c("fees_usd")],
      rows: function () { return { list: firstN(D.pjVolume.normal, 3) }; },
      cells: function (v) { return { project: "Nebula L2", profile: v.name, transactions: String(v.txs), volume_usd: money(v.volume), fees_usd: money(v.fees) }; } },
    { id: "runs", total: 35, cols: [c("run"), c("project"), c("plugin"), c("version"), c("status"), c("targets"), c("done"), c("failed"), c("max_usd"), c("max_actions"), c("spent_usd"), c("started"), c("finished")],
      rows: function () { return { list: D.runs.slice(0, 2).map(function (r, i) { return { r: r, i: i }; }) }; },
      cells: function (x) { var r = x.r; return { run: r.id, project: r.project, plugin: r.plugin, version: "1.2.0", status: "running", targets: "50", done: String(r.done), failed: "0", max_usd: money(r.limitCents), max_actions: "150", spent_usd: money(r.spentCents), started: "2026-11-13T19:50:00Z", finished: "" }; } },
    { id: "run_events", total: function () { return D.logEvents.manyTotal; }, period: true, cols: [c("time"), c("run"), c("level"), c("step"), c("message"), c("item"), c("attempt")],
      rows: function () { return { list: firstN(D.logEvents.normal, 3) }; },
      cells: function (e) { return O.logCells.event(e); } },
    { id: "audit", total: function () { return D.auditEvents.manyTotal; }, period: true, cols: [c("time"), c("action"), c("object"), c("result")],
      rows: function () { return { list: firstN(D.auditEvents.normal, 3) }; },
      cells: function (a) { return O.logCells.audit(a); } },
    { id: "plugins", total: 11, cols: [c("name"), c("version"), c("hash"), c("enabled"), c("requests"), c("used_in")],
      rows: function () { return { list: firstN(D.plugins.normal, 3) }; },
      cells: function (p) { return { name: p.name, version: p.version, hash: p.hash.slice(0, 16) + "…", enabled: p.enabled === false ? "no" : "yes", requests: (p.requests || []).join(" "), used_in: (p.used || []).map(function (x) { return x.name; }).join(" ") }; } },
    { id: "settings", total: 31, cols: [c("area"), c("name"), c("value"), c("service_api_key", { s: 1 })],
      rows: function () { return { list: [["general", "language", O.lang], ["general", "autolock_minutes", String(D.settings.autolock)], ["network", "ethereum_rpc", "default"]] }; },
      cells: function (r) { return { area: r[0], name: r[1], value: r[2], service_api_key: "" }; } },
    { id: "prices", total: 48, cols: [c("token"), c("price_usd"), c("change_24h"), c("updated")],
      rows: function () { return { list: firstN(D.quotes.normal, 3) }; },
      cells: function (q) { return { token: q.sym, price_usd: money(q.cents), change_24h: String(q.ch), updated: D.now }; } },
    { id: "snapshots", total: 2160, cols: [c("time"), c("network"), c("value_usd")],
      rows: function () { return { list: [0, 1, 2] }; },
      cells: function (s, i) { return { time: "2026-11-13T" + ["19", "20", "21"][i || 0] + ":00:00Z", network: "all", value_usd: money(D.portfolio.totalCents - 18000 * (2 - (i || 0))) }; } }
  ];
  SETS.forEach(function (s) { s.file = "obsyd-" + s.id.replace(/_/g, "-") + "-" + STAMP + ".csv"; });
  X.sets = SETS;
  X.byId = {}; SETS.forEach(function (s) { X.byId[s.id] = s; });
  X.folder = "obsyd-export-" + STAMP;
  X.secretCols = function (id) { return X.byId[id].cols.filter(function (col) { return col.s; }).map(function (col) { return col.k; }); };
  X.defaults = function (id) { return X.byId[id].cols.filter(function (col) { return !col.s; }).map(function (col) { return col.k; }); };
  /* preview rows of a set for a state; secrets are never present */
  /* the selection of a table belongs to that table's own data set only: another set is shown whole */
  var scoped = function (s, cx) { return !s.sel || cx.screen === s.id ? cx : Object.assign({}, cx, { sel: null }); };
  X.sample = function (id, cx) {
    var s = X.byId[id], r = s.rows(scoped(s, cx)), list = r.list.slice(0, 2);
    return { rows: list.map(function (x, i) { return s.cells(x, i); }), count: r.list.length, total: r.total, all: r.all };
  };
  X.total = function (id, cx) { var s = X.byId[id], r = s.sel ? s.rows(scoped(s, cx)) : null; return r ? r.list.length : (typeof s.total === "function" ? s.total() : s.total); };

  /* quoting of one cell (RFC 4180) and a whole file; a secret cell comes from opts.secret(id, col, row) (the core), never from the interface */
  var quote = function (s) { s = s == null ? "" : String(s); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  X.csv = function (id, rows, cols, opts) {
    var s = X.byId[id], use = s.cols.filter(function (col) { return cols.indexOf(col.k) >= 0; }), secret = (opts && opts.secret) || function () { return ""; };
    var lines = [use.map(function (col) { return col.k; }).join(",")];
    rows.forEach(function (row, i) {
      var cells = s.cells(row, i);
      lines.push(use.map(function (col) { return quote(col.s ? secret(id, col.k, row) : cells[col.k]); }).join(","));
    });
    return lines.join("\n") + "\n";
  };
  /* where the files land in the demo result */
  X.dir = "~/Documents";
})();
