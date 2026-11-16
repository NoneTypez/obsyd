/* Transfers (wallets <-> exchanges): deterministic demo helpers on top of data.js.
   Demo values, not decisions: token mix per chain, which exchange holds an address for which wallet, balances of exchange accounts. */
(function () {
  var O = window.OBSYD, D = O.data;
  var hash = function (s) { var h = 7; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return Math.abs(h); };

  /* what a wallet of each chain holds: [symbol, logo, share of the wallet value] */
  var MIX = {
    evm: [["ETH", "networks-ethereum", 0.62], ["USDC", "tokens-usdc", 0.26], ["ARB", "", 0.08], ["OP", "", 0.04]],
    solana: [["SOL", "networks-solana", 0.7], ["USDC", "tokens-usdc", 0.3]],
    bitcoin: [["BTC", "networks-bitcoin", 1]],
    ton: [["TON", "networks-ton", 0.75], ["USDC", "tokens-usdc", 0.25]],
    sui: [["SUI", "networks-sui", 0.8], ["USDC", "tokens-usdc", 0.2]],
    cosmos: [["ATOM", "", 1]]
  };
  var PRICE = { ETH: 341280, USDC: 100, ARB: 82, OP: 195, SOL: 21435, BTC: 9742000, TON: 612, SUI: 431, ATOM: 785 };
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

  O.tx = T;
})();
