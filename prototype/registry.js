/* Registry: every screen x state x overlay of the reference. Screenshot, check and freeze tools read this list. */
(function () {
  var O = (window.OBSYD = window.OBSYD || { screens: {}, overlays: {} });
  var R = [];
  function add(module, screen, states, extra) {
    states.forEach(function (s) { R.push(Object.assign({ module: module, screen: screen, state: s }, extra || {})); });
  }
  function over(module, screen, state, overlays, extra) {
    overlays.forEach(function (o) { R.push(Object.assign({ module: module, screen: screen, state: state, overlay: o }, extra || {})); });
  }

  /* module 0: shell and vault */
  add(0, "welcome", ["normal"]);
  add(0, "create-password", ["normal", "weak", "mismatch", "ready", "loading"]);
  add(0, "recovery-key", ["normal", "confirmed"]);
  add(0, "restore-backup", ["normal", "selected", "wrong", "loading", "done"]);
  add(0, "unlock", ["normal", "error", "loading"]);
  over(0, "unlock", "normal", ["wipe", "wipe-ready"]);
  add(0, "autolock", ["normal", "error"]);
  add(0, "forgot", ["normal", "error"]);
  add(0, "new-password", ["normal"]);
  add(0, "new-key", ["normal", "confirmed"]);
  add(0, "kit", ["normal", "offline"]);
  add(0, "brand", ["normal"]);
  ["ok", "partial", "off"].forEach(function (n) { R.push({ module: 0, screen: "kit", state: n === "off" ? "offline" : "normal", overlay: "net", net: n }); });
  over(0, "kit", "normal", ["menu-row", "menu-select", "tooltip", "dialog-confirm", "dialog-danger", "dialog-typed", "toasts"]);

  over(0, "kit", "normal", ["rail-tip"]);

  /* module 1: dashboard */
  add(1, "dashboard", ["normal", "todo", "futures", "loading", "empty", "error", "offline", "many", "long", "nohistory", "edit", "edit-empty"]);
  over(1, "dashboard", "normal", ["network-menu", "balance-info", "chart-tip"]);
  over(1, "dashboard", "edit", ["size-menu"], {});
  over(1, "dashboard", "edit-empty", ["edit-add"]);
  R.forEach(function (e) { if (e.overlay === "size-menu") { e.target = "balance"; } });

  /* module 2: profiles */
  add(2, "profiles", ["normal", "loading", "empty", "error", "offline", "many", "long", "selected", "group-empty"]);
  over(2, "profiles", "normal", ["profile-new", "profile-new-error", "group-new", "group-menu", "group-rename", "group-delete"]);
  over(2, "profiles", "selected", ["move", "delete-many"]);
  R.forEach(function (e) {
    if (e.module === 2 && e.overlay === "row-menu") { e.target = "farm014"; }
    if (e.module === 2 && /^group-(menu|rename|delete)$/.test(e.overlay || "")) { e.group = "main"; }
  });
  var pf = function (tab, states, extra) { states.forEach(function (s) { R.push(Object.assign({ module: 2, screen: "profile", state: s, tab: tab }, extra || {})); }); };
  pf("overview", ["normal", "loading", "error", "long"]);
  pf("accounts", ["normal", "empty"]); pf("proxy", ["normal", "empty"]); pf("projects", ["normal", "empty"]); pf("notes", ["normal", "empty"]);
  [["overview", ["profile-edit", "delete-one"]], ["accounts", ["account-add", "account-edit", "secret-reveal", "secret-shown"]], ["proxy", ["proxy-pick", "proxy-new", "proxy-checking", "proxy-check-ok", "proxy-check-fail"]]].forEach(function (g) {
    g[1].forEach(function (o) { R.push({ module: 2, screen: "profile", state: "normal", tab: g[0], overlay: o }); });
  });

  /* module 3: wallets and batch */
  add(3, "wallets", ["normal", "loading", "empty", "error", "offline", "many", "long", "selected", "pool"]);
  over(3, "wallets", "normal", ["net-filter", "gen-config", "gen-preview", "gen-progress", "gen-done", "import-pick", "import-selected", "import-loading", "import-report", "import-allrejected", "evm-add", "evm-add-error", "evm-add-ok", "send", "send-error", "send-signing", "send-done", "key-reveal", "key-shown", "export"]);
  over(3, "wallets", "selected", ["assign", "assign-error", "delete-wallets"]);
  over(3, "wallets", "normal", ["wallet-panel", "wallet-panel-loading", "wallet-panel-error", "wallet-panel-empty"]);
  R.push({ module: 3, screen: "wallets", state: "normal", overlay: "wallet-panel", tab: "history" });
  R.forEach(function (e) { if (e.module === 3 && e.overlay === "wallet-menu") { e.target = "w0"; } });
  add(3, "batch", ["config", "preview", "dryrun", "queue-running", "queue-partial", "queue-cancelled", "queue-done"]);
  over(3, "batch", "dryrun", ["batch-confirm"]);

  /* module 4: exchanges */
  add(4, "exchanges", ["normal", "loading", "empty", "error", "offline"]);
  over(4, "exchanges", "normal", ["exchange-export", "ex-menu", "connect", "connect-pass", "connect-checking", "connect-ok", "connect-withdraw", "connect-error", "disconnect"]);
  R.forEach(function (e) {
    if (e.module !== 4 || e.screen !== "exchanges") { return; }
    if (e.overlay === "ex-menu" || e.overlay === "disconnect") { e.target = "binance"; }
    if (/^connect/.test(e.overlay || "")) { e.target = e.overlay === "connect-pass" ? "okx" : "bingx"; }
  });
  var xc = function (tab, states, ex) { states.forEach(function (s) { var e = { module: 4, screen: "exchange", state: s, tab: tab }; if (ex) { e.ex = ex; } R.push(e); }); };
  var xo = function (tab, state, overlays, ex, target) { overlays.forEach(function (o) { var e = { module: 4, screen: "exchange", state: state, tab: tab, overlay: o }; if (ex) { e.ex = ex; } if (target) { e.target = target; } R.push(e); }); };
  xc("accounts", ["normal", "loading", "empty", "error", "offline", "long"]);
  xc("balances", ["normal", "loading", "empty", "error", "offline", "many"]);
  xc("addresses", ["normal", "loading", "empty", "error", "offline", "many", "long", "selected", "missing"]);
  xc("spot", ["normal", "loading", "empty", "error", "offline", "selected"]);
  xc("accounts", ["normal"], "kucoin"); xc("addresses", ["normal"], "kucoin"); xc("accounts", ["normal"], "okx");
  xo("accounts", "normal", ["exchange-export"]); xo("balances", "normal", ["exchange-export"]); xo("addresses", "normal", ["exchange-export"]);
  xo("accounts", "normal", ["account-add"]);
  xo("accounts", "normal", ["acc-menu", "acc-remove"], "", "a1"); xo("accounts", "normal", ["perm-info"], "", "a0");
  xo("addresses", "normal", ["addr-edit", "addr-edit-dup", "csv-pick", "csv-selected", "csv-loading", "csv-report", "csv-allrejected", "pull-loading", "pull-partial", "skipped", "skipped-empty"]);
  xo("addresses", "normal", ["addr-menu"], "", "d0"); xo("addresses", "selected", ["addr-clear"]); xo("addresses", "normal", ["pull-unsupported"], "kucoin");
  xo("spot", "normal", ["order", "order-limit", "order-error", "order-done"]); xo("spot", "normal", ["spot-menu"], "", "ARB");
  xo("spot", "selected", ["sell-config", "sell-preview", "sell-confirm", "sell-progress", "sell-partial", "sell-done"]);

  /* module 5: projects */
  add(5, "projects", ["normal", "loading", "empty", "error", "many", "long"]);
  R.push({ module: 5, screen: "projects", state: "long", group: "ended" });
  over(5, "projects", "normal", ["project-export", "project-new", "project-new-error", "project-menu", "project-delete"]);
  R.forEach(function (e) { if (e.module === 5 && e.overlay === "project-menu") { e.target = "orbit"; } });
  var pc = function (tab, states, extra) { states.forEach(function (s) { R.push(Object.assign({ module: 5, screen: "project", state: s, tab: tab }, extra || {})); }); };
  var po = function (tab, overlays, target) { overlays.forEach(function (o) { var e = { module: 5, screen: "project", state: "normal", tab: tab, overlay: o }; if (target) { e.target = target; } R.push(e); }); };
  po("checklist", ["project-export"]); po("volume", ["project-export"]);
  pc("checklist", ["normal", "loading", "empty", "error", "long"]);
  pc("progress", ["normal", "loading", "empty", "error", "many"]); pc("progress", ["normal"], { owner: "incomplete" });
  pc("volume", ["normal", "loading", "empty", "error", "many"]);
  pc("notes", ["normal", "loading", "empty", "error"]);
  po("checklist", ["project-edit", "project-delete", "task-add", "task-add-error", "task-edit", "task-delete", "mark-done", "mark-done-wallet"]); po("checklist", ["task-menu"], "t3");
  po("progress", ["mark-done"]);

  /* module 6: runs */
  add(6, "runs", ["normal", "idle", "loading", "empty", "error", "many", "long"]);
  R.push({ module: 6, screen: "runs", state: "long", group: "stopped" });
  over(6, "runs", "normal", ["run-export", "run-menu", "run-toasts"]);
  R.forEach(function (e) { if (e.module === 6 && e.overlay === "run-menu") { e.target = "h1"; } });
  var wz = function (step, states, extra) { states.forEach(function (s) { R.push(Object.assign({ module: 6, screen: "run-new", state: s, step: step }, extra || {})); }); };
  wz("project", ["normal"]); wz("project", ["normal"], { target: "nebula" }); wz("targets", ["normal"], { target: "nebula" });
  wz("limits", ["normal", "empty", "error"], { target: "nebula" }); wz("preview", ["normal", "loading"], { target: "nebula" }); wz("permit", ["normal"], { target: "nebula" });
  R.push({ module: 6, screen: "run-new", state: "normal", step: "permit", target: "nebula", overlay: "run-permit" });
  add(6, "run", ["running", "paused", "stopped-user", "stopped-limit", "done", "done-errors", "failed", "loading", "error", "many", "long"]);
  over(6, "run", "running", ["run-stop", "run-retry"]);


  /* module 7: plugins */
  add(7, "plugins", ["normal", "loading", "empty", "error", "long"]);
  R.push({ module: 7, screen: "plugins", state: "normal", group: "off" });
  add(7, "plugins", ["normal", "loading", "empty", "error"], { tab: "adapters" });
  over(7, "plugins", "normal", ["plugin-export", "plugin-menu", "plugin-off", "plugin-enabled", "plugin-delete", "plugin-install", "plugin-install-picked", "plugin-install-checking", "plugin-install-confirm", "plugin-install-error", "plugin-install-mismatch", "plugin-installed"]);
  R.forEach(function (e) { if (e.module === 7 && /^plugin-(menu|off|delete)$/.test(e.overlay || "")) { e.target = "mint"; } if (e.module === 7 && e.overlay === "plugin-enabled") { e.target = "probe"; } });
  over(7, "plugins", "normal", ["adapter-menu", "adapter-off", "adapter-enabled", "adapter-delete", "adapter-install", "adapter-install-picked", "adapter-install-confirm", "adapter-installed"], { tab: "adapters" });
  var pl = function (target, states, extra) { states.forEach(function (s) { R.push(Object.assign({ module: 7, screen: "plugin", state: s, target: target }, extra || {})); }); };
  pl("claim", ["normal", "loading", "error"]); pl("bridge", ["long"]); pl("form", ["normal"]); pl("probe", ["normal"]);
  over(7, "plugin", "normal", ["plugin-off", "plugin-delete"], { target: "mint" }); over(7, "plugin", "normal", ["plugin-delete"], { target: "probe" });

  /* module 8: log */
  add(8, "log", ["normal", "loading", "empty", "error", "many", "long"]);
  R.push({ module: 8, screen: "log", state: "normal", group: "error" });
  R.push({ module: 8, screen: "log", state: "normal", sort: "asc" });
  R.push({ module: 8, screen: "log", state: "normal", run: "r1" });
  R.push({ module: 8, screen: "log", state: "normal", run: "h6" });
  add(8, "log", ["normal", "loading", "empty", "error", "many"], { tab: "audit" });
  over(8, "log", "normal", ["log-event"], { target: "r1-5" });
  over(8, "log", "long", ["log-event"], { target: "r1-5" });
  over(8, "log", "normal", ["log-event"], { target: "t0" });
  over(8, "log", "normal", ["log-export", "log-export-done"]);
  over(8, "log", "normal", ["log-export-audit", "log-export-done"], { tab: "audit" });

  /* module 9: settings (section = tab). Networks and sources show Sui and OKX down, so the status bar says "partial". */
  var se = function (tab, states, extra) { states.forEach(function (s) { R.push(Object.assign({ module: 9, screen: "settings", state: s, tab: tab }, extra || {})); }); };
  var so = function (tab, state, overlays, extra) { overlays.forEach(function (o) { R.push(Object.assign({ module: 9, screen: "settings", state: state, tab: tab, overlay: o }, extra || {})); }); };
  se("general", ["normal"]);
  se("networks", ["normal", "loading", "error", "long"], { net: "partial" });
  se("sources", ["normal", "loading", "error"], { net: "partial" }); se("sources", ["offline"], { net: "off" });
  se("exchanges", ["normal"]);
  se("proxies", ["normal", "loading", "empty", "error", "many", "long"]);
  se("data", ["normal", "loading", "error"]); se("data", ["offline"], { net: "off" });
  so("data", "normal", ["data-export", "data-export-all", "data-export-select", "data-export-keys", "data-export-keys-ready", "data-export-done", "data-export-done-keys"]);
  se("security", ["normal"]); se("about", ["normal"]);
  so("networks", "normal", ["st-apikey-reveal", "st-apikey-shown", "st-net-edit", "st-net-checking", "st-net-ok", "st-net-fail", "evm-add"], { net: "partial", target: "ethereum" });
  so("networks", "normal", ["st-check"], { net: "partial", target: "ethereum" }); so("networks", "normal", ["st-check"], { net: "partial", target: "sui" });
  so("proxies", "normal", ["proxy-new", "proxy-check-fail"]);
  so("proxies", "normal", ["st-px-menu", "st-px-edit", "st-px-check", "st-px-delete"], { target: "px1" });
  so("proxies", "normal", ["st-px-check"], { target: "px3" }); so("proxies", "normal", ["st-px-delete-free"], { target: "px8" });
  so("security", "normal", ["st-password", "st-password-error", "st-key", "st-key-error", "st-key-shown", "st-export", "st-export-error", "st-export-done", "st-restore", "st-restore-error", "st-restore-done"]);

  /* table sorting (issue 14): one sorted state per table, mixed directions; selected states keep the wash visible */
  [[2, "profiles", "normal", "name", "asc"], [2, "profiles", "many", "usd", "asc"], [2, "profiles", "selected", "progress", "desc"], [3, "wallets", "normal", "label", "asc"], [3, "wallets", "many", "upd", "desc"],
    [5, "projects", "normal", "name", "asc"], [5, "projects", "many", "progress", "desc"], [6, "runs", "normal", "acts", "desc"], [6, "runs", "long", "spent", "asc"]].forEach(function (x) {
    R.push({ module: x[0], screen: x[1], state: x[2], by: x[3], sort: x[4] });
  });
  [["accounts", "normal", "label", "asc"], ["accounts", "long", "usd", "asc"], ["balances", "normal", "free", "desc"], ["balances", "many", "sym", "asc"], ["addresses", "normal", "wallet", "asc"], ["addresses", "selected", "wallet", "desc"],
    ["spot", "normal", "amount", "asc"], ["spot", "selected", "accounts", "desc"]].forEach(function (x) {
    R.push({ module: 4, screen: "exchange", state: x[1], tab: x[0], by: x[2], sort: x[3] });
  });

  /* transfers: the row menu of wallets and profiles, the exchange submenus, the transfer dialog, the dynamic batch preview.
     sel = checked rows, tag = a short name part so each variation keeps its own screenshot */
  var tx = function (module, screen, state, overlay, extra) { R.push(Object.assign({ module: module, screen: screen, state: state, overlay: overlay }, extra)); };
  tx(2, "profiles", "normal", "profile-export", {});
  tx(2, "profiles", "selected", "profile-export", { sel: "farm014,farm007,farm022", tag: "selected" });
  tx(2, "profiles", "normal", "profile-export-keys", {});
  tx(2, "profiles", "normal", "profile-export-keys-ready", {});
  tx(2, "profiles", "normal", "profile-export-done", {});
  tx(2, "profiles", "normal", "profile-export-done-keys", {});
  tx(2, "profiles", "many", "profile-export", { tag: "many" });
  tx(3, "wallets", "selected", "export", { sel: "w0,w1,w2", tag: "selected" });
  tx(3, "wallets", "many", "export", { tag: "many" });
  tx(3, "wallets", "normal", "export-keys", {});
  tx(3, "wallets", "normal", "export-keys-ready", {});
  tx(3, "wallets", "normal", "export-done", {});
  tx(3, "wallets", "normal", "export-done-keys", {});
  tx(3, "wallets", "normal", "wallet-menu", { target: "w3", tag: "single" });
  tx(3, "wallets", "selected", "wallet-menu", { target: "w1", sel: "w0,w1,w2", tag: "multi" });
  tx(3, "wallets", "selected", "wallet-menu", { target: "w1", sel: "w0,w1,w2", sub: "deposit", tag: "multi-deposit" });
  tx(3, "wallets", "selected", "wallet-menu", { target: "w1", sel: "w0,w1,w2", sub: "withdraw", tag: "multi-withdraw" });
  tx(3, "wallets", "selected", "wallet-menu", { sel: "w0,w1,w2", tag: "bar" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0", tok: "ETH", amt: "0.05", tag: "dep-one" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0,w3,w5", tok: "USDC", amt: "25%", tag: "dep-percent" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0,w3,w5,w8", tok: "ETH", amt: "0.002 - 0.15", tag: "dep-range" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0,w3,w5", tok: "ETH", amt: "all", tag: "dep-all" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0,w3,w5", tok: "ETH", amt: "5 - 10%", tag: "dep-mixed" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0,w3,w5", tok: "ETH", amt: "0.15 - 0.002", tag: "dep-order" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0,w3,w5", tok: "ETH", amt: "abc", tag: "dep-syntax" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0,w3,w5", tok: "ETH", amt: "400", tag: "dep-low" });
  tx(3, "wallets", "normal", "transfer", { dir: "deposit", ex: "binance", sel: "w0,w2,w7", tok: "ETH", amt: "0.1", tag: "dep-noaddr" });
  tx(3, "wallets", "normal", "transfer", { dir: "withdraw", ex: "binance", sel: "w0,w3", tok: "USDC", amt: "500", tag: "wd-exact" });
  tx(3, "wallets", "normal", "transfer", { dir: "withdraw", ex: "binance", sel: "w0,w3,w5", tok: "USDC", amt: "100 - 400", tag: "wd-range" });
  tx(3, "wallets", "normal", "transfer", { dir: "withdraw", ex: "binance", sel: "w0,w3,w5,w8", tok: "USDC", amt: "40%", tag: "wd-over" });
  tx(3, "wallets", "many", "transfer", { dir: "deposit", ex: "binance", sel: "*", tok: "USDC", amt: "10% - 30%", tag: "dep-many" });
  var bd = { dir: "deposit", ex: "binance", src: "wallets", sel: "w0,w3,w5,w8", tok: "ETH", amt: "0.002 - 0.15", seed: "1" };
  tx(3, "batch", "preview", "", Object.assign({ tag: "dep-range" }, bd));
  tx(3, "batch", "dryrun", "", Object.assign({ tag: "dep-range" }, bd));
  tx(3, "batch", "dryrun", "batch-confirm", Object.assign({ tag: "dep-range" }, bd));
  tx(3, "batch", "queue-running", "", Object.assign({ tag: "dep-range" }, bd));
  tx(3, "batch", "preview", "", { dir: "withdraw", ex: "binance", src: "wallets", sel: "w0,w3,w5", tok: "USDC", amt: "100 - 400", seed: "1", tag: "wd-range" });
  tx(2, "profiles", "normal", "row-menu", { target: "farm014", tag: "single" });
  tx(2, "profiles", "selected", "row-menu", { target: "farm007", sel: "farm014,farm007,farm022", tag: "multi" });
  tx(2, "profiles", "selected", "row-menu", { target: "farm007", sel: "farm014,farm007,farm022", sub: "deposit", tag: "multi-deposit" });
  tx(2, "profiles", "selected", "transfer", { dir: "deposit", ex: "binance", src: "profiles", sel: "farm014,farm007,farm022", tok: "USDC", amt: "25%", tag: "dep-percent" });
  tx(4, "exchange", "normal", "transfer", { dir: "deposit", ex: "binance", tab: "accounts", tag: "dep-default" });
  tx(4, "exchange", "normal", "transfer", { dir: "withdraw", ex: "binance", tab: "accounts", tag: "wd-default" });
  R.forEach(function (e) {
    e.name = e.screen + (e.overlay === "wallet-panel" && e.tab ? "-" + e.tab : "") + (e.group ? "-g" : "") + (e.tab && (e.screen === "profile" || e.screen === "exchange" || e.screen === "project") ? "-" + e.tab : "") + (e.ex ? "-" + e.ex : "") + (e.screen === "project" && e.owner ? "-" + e.owner : "") + (e.screen === "run-new" ? "-" + e.step + (e.target ? "-t" : "") : "") + (e.module === 6 && e.group ? "-" + e.group : "") + (e.module === 7 && e.screen === "plugins" && e.tab ? "-" + e.tab : "") + (e.module === 7 && e.screen === "plugin" ? "-" + e.target : "") + (e.module === 8 && e.tab ? "-" + e.tab : "") + (e.module === 8 && e.group ? "-" + e.group : "") + (e.module === 8 && e.sort ? "-" + e.sort : "") + (e.module === 8 && e.run ? "-" + e.run : "") + (e.module === 8 && e.target ? "-" + e.target : "") + (e.module === 9 ? "-" + e.tab + (e.target ? "-" + e.target : "") : "") + (e.by ? "-by-" + e.by + "-" + e.sort : "") + (e.tag ? "-" + e.tag : "") + "__" + e.state + (e.overlay && e.overlay !== "net" ? "-" + e.overlay : "") + (e.net ? "-net-" + e.net : "");
  });
  O.registry = R;
  O.urlFor = function (e, lang) {
    var q = "?screen=" + e.screen + "&state=" + e.state + (e.overlay ? "&overlay=" + e.overlay : "") + (e.net ? "&net=" + e.net : "") + (e.target ? "&target=" + e.target : "") + (e.tab ? "&tab=" + e.tab : "") + (e.group ? "&group=" + e.group : "") + (e.ex ? "&ex=" + e.ex : "") + (e.owner ? "&owner=" + e.owner : "") + (e.step ? "&step=" + e.step : "") + (e.sort ? "&sort=" + e.sort : "") + (e.run ? "&run=" + e.run : "") + (e.by ? "&by=" + e.by : "") + ["sel", "src", "dir", "tok", "amt", "seed", "sub", "acc"].map(function (k) { return e[k] ? "&" + k + "=" + encodeURIComponent(e[k]) : ""; }).join("") + "&lang=" + (lang || "en");
    return q;
  };
})();
