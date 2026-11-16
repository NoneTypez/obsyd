/* Transfers (wallets <-> exchanges): deterministic demo helpers on top of data.js.
   Demo values, not decisions: token mix per chain, which exchange holds an address for which wallet, balances of exchange accounts. */
(function () {
  var O = window.OBSYD, D = O.data;
  var hash = function (s) { var h = 7; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return Math.abs(h); };

  /* what a wallet of each chain holds: [symbol, logo, share of the wallet value] */
  var MIX = {
    evm: [["ETH", "networks-ethereum", 0.58], ["USDC", "tokens-usdc", 0.26], ["BNB", "", 0.04], ["ARB", "", 0.08], ["OP", "", 0.04]],
    solana: [["SOL", "networks-solana", 0.7], ["USDC", "tokens-usdc", 0.3]],
    bitcoin: [["BTC", "networks-bitcoin", 1]],
    ton: [["TON", "networks-ton", 0.75], ["USDC", "tokens-usdc", 0.25]],
    sui: [["SUI", "networks-sui", 0.8], ["USDC", "tokens-usdc", 0.2]],
    cosmos: [["ATOM", "", 1]]
  };
  var PRICE = { ETH: 341280, USDC: 100, BNB: 61000, ARB: 82, OP: 195, SOL: 21435, BTC: 9742000, TON: 612, SUI: 431, ATOM: 785 };
  var NATIVE = { evm: "ETH", solana: "SOL", bitcoin: "BTC", ton: "TON", sui: "SUI", cosmos: "ATOM" };
  var RESERVE = { ETH: 0.002, SOL: 0.01, BTC: 0.0001, TON: 0.1, SUI: 0.05, ATOM: 0.01 };
  var DECIMALS = { ETH: 8, BTC: 8 };
  /* the share of wallets that have their own deposit address on an exchange (Binance is read from the address list) */
  var ADDR_SHARE = { bybit: 70, kucoin: 55, gate: 50, mexc: 40, okx: 60 };

  var MIXED = { ETH: 1, USDC: 1, SOL: 1, BTC: 1, TON: 1, SUI: 1, ARB: 1, OP: 1 };
  var floor6 = function (x) { return Math.floor(x * 1e6 + 1e-9) / 1e6; };
  var tokenLogo = function (sym, logo) { return logo || ""; };

  var T = {};
  /* a computed amount for display: few digits for big values, up to the token precision (max 6) for small ones; typed amounts keep what was typed */
  T.fmt = function (x, dec) { return O.format.number(x, { maximumFractionDigits: x >= 100 ? 2 : (x >= 1 ? 4 : Math.min(dec || 6, 6)) }); };
  T.price = function (sym) { return PRICE[sym] || 0; };
  T.decimals = function (sym) { return DECIMALS[sym] || 6; };
  T.native = function (chain) { return NATIVE[chain]; };
  T.reserve = function (sym) { return RESERVE[sym] || 0; };
  T.usdCents = function (sym, amount) { return Math.round(amount * (PRICE[sym] || 0)); };

  /* wallets a profile owns: one per chain of the profile, the profile value split evenly (the profile list has no separate wallet rows) */
  T.profileWallets = function (p) {
    var share = Math.round(p.usd / Math.max(1, p.chains.length));
    return p.chains.map(function (ch) { return { id: p.id + ":" + ch, chain: ch, label: p.name + " · " + D.chainLabel[ch], profile: p.name, usd: share }; });
  };
  var allProfiles = function () { return [].concat(D.profiles.normal, D.profiles.many || []); };
  var allWallets = function () { return [].concat(D.wallets, D.walletsMany, D.walletsLong); };
  T.walletById = function (id) {
    var i = id.indexOf(":");
    if (i > 0) { var p = allProfiles().filter(function (x) { return x.id === id.slice(0, i); })[0]; return p ? T.profileWallets(p).filter(function (w) { return w.id === id; })[0] : null; }
    return allWallets().filter(function (w) { return w.id === id; })[0] || null;
  };

  /* what the dialog and the preview act on. c = O.ctx(): sel (ids, "*" = every row), src (wallets|profiles), state.
     With no sel: three demo rows, or on the Exchange screen (exId given) every wallet that has an address there. */
  T.selection = function (c, exId) {
    var ids = c.sel && c.sel !== "*" ? c.sel.split(",") : null;
    if (c.src === "profiles") {
      var ps = c.state === "many" ? D.profiles.many : D.profiles.normal;
      var picked = c.sel === "*" ? ps : (ids ? ps.filter(function (p) { return ids.indexOf(p.id) >= 0; }) : ps.slice(0, 3));
      return { src: "profiles", wallets: picked.reduce(function (a, p) { return a.concat(T.profileWallets(p)); }, []), count: picked.length };
    }
    var rows = c.state === "many" ? D.walletsMany : (c.state === "long" ? D.walletsLong : D.wallets), list;
    if (c.sel === "*") { list = rows; }
    else if (ids) { list = ids.map(T.walletById).filter(Boolean); }
    else { list = exId ? D.wallets.filter(function (w) { return T.hasAddress(w, exId); }) : D.wallets.slice(0, 3); }
    return { src: "wallets", wallets: list, count: list.length };
  };

  var binanceLabels = null;
  T.hasAddress = function (w, exId) {
    if (exId === "binance") {
      if (!binanceLabels) { binanceLabels = {}; [].concat(D.exAddr.normal, D.exAddr.many).forEach(function (r) { if (r.addr) { binanceLabels[r.wallet] = true; } }); }
      return !!binanceLabels[w.label];
    }
    var share = ADDR_SHARE[exId];
    return share ? hash(w.id + exId) % 100 < share : false;
  };

  /* tokens a wallet holds, biggest first: { sym, logo, balance, dec } */
  T.walletTokens = function (w) {
    if (w.id === "w0") { return D.walletTokens.map(function (x) { return { sym: x.sym, logo: x.logo, balance: x.amount, dec: T.decimals(x.sym) }; }); }
    return (MIX[w.chain] || []).map(function (m) { return { sym: m[0], logo: tokenLogo(m[0], m[1]), balance: floor6(w.usd * m[2] / PRICE[m[0]]), dec: T.decimals(m[0]) }; });
  };
  T.walletBalance = function (w, sym) { var x = T.walletTokens(w).filter(function (t) { return t.sym === sym; })[0]; return x ? x.balance : 0; };

  /* tokens the chosen wallets hold in common order of value: [{ sym, logo, dec, wallets }] */
  T.commonTokens = function (wallets) {
    var seen = {}, out = [];
    wallets.forEach(function (w) { T.walletTokens(w).forEach(function (x) { if (!seen[x.sym]) { seen[x.sym] = { sym: x.sym, logo: x.logo, dec: x.dec, total: 0 }; out.push(seen[x.sym]); } seen[x.sym].total += x.balance * (PRICE[x.sym] || 0); }); });
    return out.sort(function (a, b) { return b.total - a.total; });
  };

  /* exchange side */
  T.exchange = function (id) { return D.exchanges.filter(function (e) { return e.id === id; })[0] || D.exchanges[0]; };
  T.accounts = function (exId) {
    return exId === "binance" ? D.exAccounts.normal.map(function (a) { return { id: a.id, label: a.label, usd: a.usd }; }) : [{ id: "main", label: D.exAccounts.normal[0].label, usd: T.exchange(exId).usd }];
  };
  /* tokens an exchange account can pay out: free balances scaled to the account */
  T.accountTokens = function (exId, accId) {
    var bin = T.exchange("binance"), ex = T.exchange(exId), acc = T.accounts(exId).filter(function (a) { return a.id === accId; })[0] || T.accounts(exId)[0];
    var k = exId === "binance" ? acc.usd / bin.usd : ex.usd / bin.usd;
    return D.exBalances.normal.filter(function (b) { return PRICE[b.sym] && MIXED[b.sym]; }).map(function (b) { return { sym: b.sym, logo: b.logo, balance: floor6(b.free * k), dec: T.decimals(b.sym) }; });
  };
  T.accountBalance = function (exId, accId, sym) { var x = T.accountTokens(exId, accId).filter(function (t) { return t.sym === sym; })[0]; return x ? x.balance : 0; };

  /* can this exchange take part in a transfer from these wallets: { state: "ok"|"disabled", reason, missing } */
  T.exchangeState = function (ex, wallets, dir) {
    if (ex.status === "off") { return { state: "disabled", reason: "notConnected", missing: 0 }; }
    if (dir === "withdraw" && ex.status === "down") { return { state: "disabled", reason: "notResponding", missing: 0 }; }
    var missing = wallets.filter(function (w) { return !T.hasAddress(w, ex.id); }).length;
    if (wallets.length && missing === wallets.length) { return { state: "disabled", reason: "noAddress", missing: missing }; }
    return { state: "ok", reason: "", missing: missing };
  };

  /* addresses are fictional and shortened; Binance uses the deposit address list, the others get a stable fake one */
  var fake = function (chain, seed) {
    var h = (hash(seed) * 2654435761) >>> 0, hex = h.toString(16).padStart(8, "0"), b36 = h.toString(36).toUpperCase().padStart(6, "0");
    return chain === "evm" || chain === "sui" ? "0x" + hex.slice(0, 4) + "\u2026" + hex.slice(4) : (chain === "bitcoin" ? "bc1q" : "") + b36.slice(0, 4) + "\u2026" + b36.slice(-4);
  };
  T.walletAddress = function (w) { return w.addr || fake(w.chain, w.id); };
  T.depositAddress = function (w, exId) {
    if (exId === "binance") { var r = [].concat(D.exAddr.normal, D.exAddr.many).filter(function (x) { return x.wallet === w.label && x.addr; })[0]; if (r) { return r.addr; } }
    return fake(w.chain, w.id + exId);
  };
  /* gas per transfer in cents, by chain (demo values) */
  T.gas = function (chain) { return { evm: 240, solana: 2, bitcoin: 150, ton: 5, sui: 3, cosmos: 4 }[chain] || 100; };

  /* ---------- wallet CSV export (demo): balances by network and token ---------- */
  /* an EVM address exists on every EVM network, so its tokens are listed per network; the split is a fixed demo share */
  var EVM_NETS = { ETH: [["Ethereum", 0.55], ["Arbitrum", 0.3], ["Optimism", 0.1], ["Base", 0.05]], USDC: [["Ethereum", 0.5], ["Arbitrum", 0.3], ["Base", 0.2]], ARB: [["Arbitrum", 1]], OP: [["Optimism", 1]], BNB: [["BSC", 1]] };
  var EVM_ORDER = ["Ethereum", "BSC", "Arbitrum", "Optimism", "Base"];
  var OWN_NET = { solana: "Solana", bitcoin: "Bitcoin", ton: "TON", sui: "Sui", cosmos: "Cosmos" };
  /* [{ net, tokens: [{ sym, amount }] }] */
  T.networkBalances = function (w) {
    var toks = T.walletTokens(w);
    if (w.chain !== "evm") { return [{ net: OWN_NET[w.chain] || w.chain, tokens: toks.map(function (x) { return { sym: x.sym, amount: x.balance }; }) }]; }
    var by = {};
    toks.forEach(function (x) { (EVM_NETS[x.sym] || []).forEach(function (n) { var a = floor6(x.balance * n[1]); if (a > 0) { (by[n[0]] = by[n[0]] || []).push({ sym: x.sym, amount: a }); } }); });
    return EVM_ORDER.filter(function (n) { return by[n]; }).map(function (n) { return { net: n, tokens: by[n] }; });
  };
  /* a float as plain text: a dot, no grouping, no exponent, no trailing zeros */
  T.plain = function (x) { var s = x.toFixed(8).replace(/\.?0+$/, ""); return s === "" ? "0" : s; };
  /* the file format is a machine format and is not translated */
  T.CSV_COLUMNS = ["private_key", "address", "balances", "network", "label", "profile", "value_usd"];
  T.csvCells = function (w) {
    return { private_key: "", address: T.walletAddress(w), balances: T.networkBalances(w).map(function (n) { return n.net + "\n" + n.tokens.map(function (x) { return x.sym + " " + T.plain(x.amount); }).join("\n"); }).join("\n"),
      network: D.chainLabel[w.chain], label: w.label, profile: w.profile || "", value_usd: (w.usd / 100).toFixed(2) };
  };
  var quote = function (s) { return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  /* opts.keys: a function wallet -> private key text (the core supplies it; the interface and the preview never do) */
  T.csv = function (wallets, cols, opts) {
    var use = T.CSV_COLUMNS.filter(function (c) { return cols.indexOf(c) >= 0; }), keyOf = (opts && opts.keys) || function () { return ""; };
    var lines = [use.join(",")];
    wallets.forEach(function (w) { var cells = T.csvCells(w); cells.private_key = keyOf(w); lines.push(use.map(function (c) { return quote(cells[c]); }).join(",")); });
    return lines.join("\n") + "\n";
  };
  /* a CSV export is encrypted with the master password: the file name says so */
  T.csvFile = "obsyd-wallets-2026-11-13.csv.obsyd";
  T.csvPath = "~/Documents/" + T.csvFile;

  /* ---------- profile CSV export (demo): one row per profile ---------- */
  T.CSV_PROFILE_COLUMNS = ["name", "group", "wallets", "balances", "private_keys", "proxy", "accounts", "progress", "value_usd"];
  T.csvProfileFile = "obsyd-profiles-2026-11-13.csv.obsyd";
  T.csvProfilePath = "~/Documents/" + T.csvProfileFile;
  var SERVICES = ["x", "discord", "telegram", "email", "github"];
  /* login lines of a profile: the detailed profile uses its own accounts, the others get a stable set derived from the name */
  T.profileAccounts = function (p) {
    if (p.id === D.profileDetail.id) { return D.profileDetail.accounts.map(function (a) { return { service: a.kind, login: a.login }; }); }
    var slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, ""), n = 2 + (hash(p.id) % 3);
    return SERVICES.slice(0, n).map(function (s) { return { service: s, login: slug + (s === "email" ? "@mailbox.example" : "_" + s) }; });
  };
  var groupName = function (id) { var g = D.groups.filter(function (x) { return x.id === id; })[0]; return g ? g.name : ""; };
  /* balances of all wallets of a profile, one block per network (tokens of the same network are added up) */
  var profileBalances = function (p) {
    var order = [], by = {};
    T.profileWallets(p).forEach(function (w) { T.networkBalances(w).forEach(function (n) { if (!by[n.net]) { by[n.net] = {}; order.push(n.net); } n.tokens.forEach(function (x) { by[n.net][x.sym] = (by[n.net][x.sym] || 0) + x.amount; }); }); });
    return order.map(function (net) { return net + "\n" + Object.keys(by[net]).map(function (sym) { return sym + " " + T.plain(by[net][sym]); }).join("\n"); }).join("\n");
  };
  /* the cells of a profile row; private_keys is empty here, the core supplies it (opts.keys) */
  T.profileCells = function (p) {
    return { name: p.name, group: groupName(p.group), wallets: T.profileWallets(p).map(function (w) { return D.chainLabel[w.chain] + "\n" + T.walletAddress(w); }).join("\n"), balances: profileBalances(p), private_keys: "",
      proxy: p.host || "", accounts: T.profileAccounts(p).map(function (a) { return a.service + " " + a.login; }).join("\n"), progress: p.total ? p.done + "/" + p.total : "", value_usd: (p.usd / 100).toFixed(2) };
  };
  T.csvProfiles = function (profiles, cols, opts) {
    var use = T.CSV_PROFILE_COLUMNS.filter(function (c) { return cols.indexOf(c) >= 0; }), keyOf = (opts && opts.keys) || function () { return ""; }, lines = [use.join(",")];
    profiles.forEach(function (p) { var cells = T.profileCells(p); cells.private_keys = keyOf(p); lines.push(use.map(function (c) { return quote(cells[c]); }).join(",")); });
    return lines.join("\n") + "\n";
  };
  /* the profiles an export refers to: the checked rows (sel), or every row when nothing is selected */
  T.selectedProfiles = function (c) {
    var ps = c.state === "many" ? D.profiles.many : D.profiles.normal, ids = c.sel && c.sel !== "*" ? c.sel.split(",") : null;
    return ids ? ps.filter(function (p) { return ids.indexOf(p.id) >= 0; }) : ps;
  };

  O.tx = T;
})();
