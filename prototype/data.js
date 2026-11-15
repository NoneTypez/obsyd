/* Demo data: fictional, realistic. No real addresses, keys, accounts. Money is integer cents. */
(function () {
  var O = (window.OBSYD = window.OBSYD || { screens: {}, overlays: {} });

  /* deterministic pseudo-random so every screenshot is identical */
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(s) { var h = 7; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return h; }

  var NETWORKS = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"];
  var NET_TOTAL = { evm: 9420000, bitcoin: 4210000, solana: 2640000, cosmos: 760000, ton: 690000, sui: 712640 };
  var TOTAL = 18432640;
  var PERIOD = { "24h": { n: 24, pct: 0.009, step: 3600000 }, "7d": { n: 28, pct: 0.024, step: 21600000 }, "30d": { n: 30, pct: 0.0726, step: 86400000 }, "90d": { n: 45, pct: 0.18, step: 172800000 } };
  var NOW = "2026-11-13T21:42:00Z";

  /* portfolio value series in integer cents; ends at the current total */
  function series(network, period) {
    var p = PERIOD[period], end = network === "all" ? TOTAL : NET_TOTAL[network];
    var r = rng(hash(network + period)), start = end / (1 + p.pct * (network === "all" ? 1 : 0.7 + (hash(network) % 7) / 10));
    var out = [];
    for (var i = 0; i < p.n; i++) {
      var f = i / (p.n - 1), curve = start + (end - start) * (f * f * 0.45 + f * 0.55);
      var wob = (r() - 0.5) * (end - start) * 0.22 * Math.sin(Math.PI * Math.min(1, f * 1.1));
      out.push(Math.round(i === p.n - 1 ? end : curve + wob));
    }
    return { values: out, stepMs: p.step, endIso: NOW };
  }

  var CHAIN_LABEL = { evm: "EVM", bitcoin: "BTC", solana: "SOL", cosmos: "ATOM", ton: "TON", sui: "SUI" };
  var CHAIN_LOGO = { evm: "networks-ethereum", bitcoin: "networks-bitcoin", solana: "networks-solana", cosmos: "networks-cosmos", ton: "networks-ton", sui: "networks-sui" };

  function addr(chain, r) {
    var hex = "0123456789abcdef", b58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", pick = function (a, n) { var s = ""; for (var i = 0; i < n; i++) { s += a[Math.floor(r() * a.length)]; } return s; };
    if (chain === "evm" || chain === "sui") { return "0x" + pick(hex, 4) + "…" + pick(hex, 4); }
    if (chain === "bitcoin") { return "bc1q" + pick(b58, 2).toLowerCase() + "…" + pick(b58, 3).toLowerCase(); }
    if (chain === "cosmos") { return "cosmos…" + pick(b58, 4).toLowerCase(); }
    if (chain === "ton") { return "UQ" + pick(b58, 2) + "…" + pick(b58, 4); }
    return pick(b58, 4) + "…" + pick(b58, 4);
  }

  var topFixed = [
    { name: "Farm 014", chain: "evm", usd: 1428000, addr: "0x7a3e…f21c" },
    { name: "Farm 007", chain: "solana", usd: 984500, addr: "7xKq…9vRt" },
    { name: "Cold storage", chain: "bitcoin", usd: 812000, addr: "bc1q…8m2k" },
    { name: "Farm 022", chain: "evm", usd: 690500, addr: "0x1c90…a804" },
    { name: "Farm 031", chain: "ton", usd: 473000, addr: "UQBx…gI9k" },
    { name: "Farm 009", chain: "evm", usd: 421800, addr: "0x93bd…4e2a" },
    { name: "Farm 040", chain: "sui", usd: 318200, addr: "0x5a1d…b6c5" },
    { name: "Farm 018", chain: "cosmos", usd: 287400, addr: "cosmos…k9xz" }
  ];
  var topLong = topFixed.slice(0, 5).map(function (w, i) {
    return Object.assign({}, w, { name: ["Arbitrum One liquidity farming wallet, second batch", "Solana validator rewards and staking wallet (do not touch)", "Cold storage — bitcoin savings 2024 hardware backup", "Farm 022 · Base · airdrop season three eligible wallet", "TON wallet used for the community claim campaign"][i] });
  });
  function manyWallets() {
    var r = rng(11), out = [], cs = NETWORKS;
    for (var i = 0; i < 140; i++) {
      var c = cs[i % 6];
      out.push({ name: "Farm " + String(i + 1).padStart(3, "0"), chain: c, usd: Math.round(1428000 * Math.pow(0.965, i) * (0.9 + r() * 0.2)), addr: addr(c, r) });
    }
    return out.sort(function (a, b) { return b.usd - a.usd; });
  }

  var quotesFixed = [
    { sym: "ETH", logo: "networks-ethereum", cents: 341280, ch: 0.012 },
    { sym: "BTC", logo: "networks-bitcoin", cents: 9742000, ch: 0.004 },
    { sym: "SOL", logo: "networks-solana", cents: 21435, ch: -0.008 },
    { sym: "TON", logo: "networks-ton", cents: 612, ch: 0.021 },
    { sym: "SUI", logo: "networks-sui", cents: 431, ch: 0.041 },
    { sym: "ATOM", logo: "networks-cosmos", cents: 785, ch: -0.019 },
    { sym: "USDC", logo: "tokens-usdc", cents: 100, ch: 0 }
  ];
  var quotesMany = quotesFixed.concat(["ARB", "OP", "BASE", "LINEA", "ZK", "STRK", "TIA", "JUP", "PYTH", "BLUR", "ENA", "WLD", "LDO"].map(function (s, i) {
    var r = rng(hash(s));
    return { sym: s, logo: "", cents: Math.round(40 + r() * 900), ch: (r() - 0.5) * 0.1 };
  }));

  O.data = {
    now: NOW,
    counters: { runsActive: 2, logErrors: 3 },
    recoveryKey: "OBSYD-K7MQ-X94H-D3VR-8TN5-WZPC-6EAB-JY2F",
    newRecoveryKey: "OBSYD-4NHB-R2XQ-9WDC-T7KM-E5VZ-PJ3A-8GYF",
    backup: { name: "obsyd-backup-2026-11-10", sizeKb: 842, profiles: 52, wallets: 112, exchanges: 6 },
    runs: [
      { id: "r1", project: "Nebula L2", plugin: "claim", done: 62, total: 100, spentCents: 41200, limitCents: 80000, minutesLeft: 84 },
      { id: "r2", project: "Helix Lend", plugin: "daily", done: 38, total: 50, spentCents: 9600, limitCents: 30000, minutesLeft: 310 }
    ],
    /* data sources for the connectivity popover: proper names, not UI text */
    sources: {
      networks: ["Ethereum", "Bitcoin", "Solana", "Cosmos Hub", "TON", "Sui"],
      exchanges: ["Binance", "Bybit", "KuCoin", "Gate", "MEXC", "OKX"], /* connected exchanges only; BingX and HTX are not connected and are not counted */
      downPartial: ["Sui", "OKX"],
      lastOk: "2026-11-13T21:31:00Z",
      lastOkOffline: "2026-11-13T20:58:00Z"
    },
    sampleRow: { wallet: "Farm 014 · EVM", address: "0x7a3e…f21c" },
    tooltipTime: NOW,
    typedConfirm: { pool: 37 },

    /* dashboard */
    networks: NETWORKS,
    chainLabel: CHAIN_LABEL,
    chainLogo: CHAIN_LOGO,
    portfolio: { totalCents: TOTAL, walletCount: 112, missingPrices: 3, updatedIso: NOW, staleIso: "2026-11-13T20:58:00Z" },
    netTotals: NET_TOTAL,
    series: series,
    topWallets: { normal: topFixed, long: topLong, many: manyWallets() },
    quotes: { normal: quotesFixed, many: quotesMany },
    todo: [
      { task: "Daily check-in", project: "Helix Lend", left: 38, total: 52 },
      { task: "Bridge 0.01 ETH", project: "Orbit Bridge", left: 21, total: 48 },
      { task: "Swap and add liquidity", project: "Kite DEX", left: 17, total: 40 },
      { task: "Mint the season pass", project: "Nebula L2", left: 9, total: 52 },
      { task: "Vote in the governance poll", project: "Prism Perps", left: 31, total: 52 }
    ],
    todoLong: [
      { task: "Complete the community quest, watch the video and fill in the feedback form", project: "Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign", left: 38, total: 52 },
      { task: "Bridge funds and swap on three different decentralised exchanges", project: "Orbit Cross-Chain Bridge", left: 21, total: 48 }
    ],
    projects: [
      { name: "Nebula L2", done: 45, total: 52, status: "claim" },
      { name: "Helix Lend", done: 14, total: 52, status: "active" },
      { name: "Orbit Bridge", done: 27, total: 48, status: "active" },
      { name: "Kite DEX", done: 23, total: 40, status: "active" },
      { name: "Prism Perps", done: 21, total: 52, status: "new" },
      { name: "Aster Vault", done: 5, total: 30, status: "new" }
    ],
    projectsLong: [
      { name: "Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign", done: 45, total: 52, status: "claim" },
      { name: "Helix Lending Protocol Genesis Liquidity Programme", done: 14, total: 52, status: "active" },
      { name: "Orbit Cross-Chain Bridge Points Season", done: 27, total: 48, status: "active" }
    ],
    projectsMany: Array.from({ length: 22 }, function (_, i) {
      var r = rng(100 + i), total = 30 + Math.floor(r() * 23);
      return { name: ["Nebula", "Helix", "Orbit", "Kite", "Prism", "Aster", "Vela", "Quartz", "Lumen", "Sable", "Tarn"][i % 11] + " " + ["L2", "Lend", "Bridge", "DEX", "Perps", "Vault"][i % 6] + " " + (i + 1), done: Math.floor(r() * total), total: total, status: ["active", "new", "claim"][i % 3] };
    }),
    positions: [
      { pair: "SUI-PERP", side: "long", lev: 10, ex: "OKX", exLogo: "exchanges-okx", sizeCents: 90000, entry: 3.84, mark: 3.71, liq: 3.49, pnlCents: -3000, dist: 0.059, risk: true },
      { pair: "ETH-PERP", side: "long", lev: 5, ex: "Bybit", exLogo: "exchanges-bybit", sizeCents: 420000, entry: 3412, mark: 3538, liq: 2781, pnlCents: 15500, dist: 0.214 },
      { pair: "SOL-PERP", side: "short", lev: 3, ex: "Binance", exLogo: "exchanges-binance", sizeCents: 210000, entry: 182.4, mark: 179.1, liq: 238.6, pnlCents: 3800, dist: 0.332 }
    ],
    log: [
      { t: "2026-11-13T21:42:00Z", level: "error", src: "data", key: "rpc" },
      { t: "2026-11-13T21:31:00Z", level: "error", src: "run", key: "sign" },
      { t: "2026-11-13T21:12:00Z", level: "info", src: "run", key: "run" },
      { ref: "r2-3", src: "run", key: "retry" },
      { t: "2026-11-13T19:58:00Z", level: "info", src: "data", key: "sync" },
      { t: "2026-11-13T19:12:00Z", level: "info", src: "audit", key: "audit" },
      { ref: "h1-5", src: "run", key: "limit" },
      { t: "2026-11-13T17:05:00Z", level: "warn", src: "data", key: "rpc" }
    ],
    stats: { profiles: 52, wallets: 112, networks: 6, exchanges: 6, runsDone: 31, runsFailed: 4 },

    /* profiles */
    groups: [
      { id: "main", name: "Main farm", count: 20 }, { id: "second", name: "Second batch", count: 14 },
      { id: "hunt", name: "Late airdrops", count: 10 }, { id: "cold", name: "Cold storage", count: 0 }
    ],
    noGroupCount: 8,
    profiles: {
      normal: [
        { id: "farm014", name: "Farm 014", group: "main", chains: ["evm", "solana", "sui"], proxy: "ok", host: "198.51.100.24", usd: 2058000, done: 14, total: 18 },
        { id: "farm007", name: "Farm 007", group: "main", chains: ["evm", "solana", "ton", "cosmos"], proxy: "ok", host: "198.51.100.31", usd: 1648500, done: 18, total: 18 },
        { id: "farm022", name: "Farm 022", group: "second", chains: ["evm", "bitcoin"], proxy: "fail", host: "203.0.113.8", usd: 1102000, done: 9, total: 18 },
        { id: "farm031", name: "Farm 031", group: "second", chains: ["evm", "ton", "sui"], proxy: "ok", host: "198.51.100.77", usd: 873000, done: 11, total: 18 },
        { id: "farm009", name: "Farm 009", group: "main", chains: ["evm", "solana"], proxy: "ok", host: "203.0.113.52", usd: 721800, done: 16, total: 18 },
        { id: "farm040", name: "Farm 040", group: "hunt", chains: ["evm", "sui", "cosmos"], proxy: "unchecked", host: "198.51.100.90", usd: 518200, done: 4, total: 12 },
        { id: "farm018", name: "Farm 018", group: "hunt", chains: ["evm", "cosmos"], proxy: "ok", host: "203.0.113.12", usd: 387400, done: 6, total: 12 },
        { id: "farm051", name: "Farm 051", group: "", chains: ["evm"], proxy: "none", host: "", usd: 41200, done: 0, total: 12 }
      ],
      long: [
        { id: "l1", name: "Nebula Layer-2 retroactive claim profile, first wave, EU region", group: "main", chains: ["evm", "solana", "sui"], proxy: "ok", host: "198.51.100.24", usd: 2058000, done: 14, total: 18 },
        { id: "l2", name: "Cold storage \u2014 long-term holdings (do not use for runs)", group: "cold", chains: ["evm", "bitcoin"], proxy: "none", host: "", usd: 1648500, done: 0, total: 0 },
        { id: "l3", name: "Farm 022 with a very long profile name that should be cut with an ellipsis", group: "second", chains: ["evm", "bitcoin", "solana", "ton", "cosmos", "sui"], proxy: "fail", host: "203.0.113.8", usd: 1102000, done: 9, total: 18 }
      ],
      many: Array.from({ length: 520 }, function (_, i) {
        var r = rng(500 + i), cs = NETWORKS.filter(function () { return r() > 0.45 }); if (!cs.length) { cs = ["evm"]; }
        return { id: "m" + i, name: "Farm " + String(i + 1).padStart(3, "0"), group: ["main", "second", "hunt", ""][i % 4], chains: cs, proxy: ["ok", "ok", "ok", "fail", "unchecked", "none"][i % 6], host: "198.51.100." + (i % 250), usd: Math.round(2058000 * Math.pow(0.992, i) * (0.8 + r() * 0.4)), done: Math.floor(r() * 19), total: 18 };
      })
    },
    profileDetail: {
      id: "farm014", name: "Farm 014", group: "main", usd: 2058000,
      wallets: { evm: { addr: "0x7a3e\u2026f21c", usd: 1428000 }, solana: { addr: "7xKq\u20269vRt", usd: 512000 }, sui: { addr: "0x5a1d\u2026b6c5", usd: 118000 } },
      accounts: [
        { kind: "twitter", login: "farm014_x" }, { kind: "discord", login: "farm014#2210" }, { kind: "telegram", login: "@farm014" },
        { kind: "email", login: "farm014@mailbox.example" }, { kind: "github", login: "farm014-dev" }
      ],
      proxy: { scheme: "socks5", host: "198.51.100.24", port: 1080, login: "user14", ms: 182 },
      browser: { sizeMb: 184, lastUsed: "2026-11-13T21:10:00Z" },
      projects: [
        { name: "Nebula L2", done: 6, total: 8, status: "claim" }, { name: "Helix Lend", done: 3, total: 6, status: "active" },
        { name: "Orbit Bridge", done: 5, total: 7, status: "active" }, { name: "Prism Perps", done: 0, total: 5, status: "new" }
      ],
      notes: "Main farm profile. Season 2 snapshot expected mid-December. Keep bridge volume under the weekly cap; do not touch the Sui wallet before the claim opens.",
      proxies: [
        { id: "p1", label: "socks5://198.51.100.24:1080", status: "ok", ms: 182 }, { id: "p2", label: "socks5://198.51.100.31:1080", status: "ok", ms: 240 },
        { id: "p3", label: "http://203.0.113.8:8080", status: "fail", ms: 0 }, { id: "p4", label: "socks5://203.0.113.52:1080", status: "unchecked", ms: 0 }
      ]
    },
    secretSample: "tw-9f2c-Lk83-qPz0-4mRt",

    /* wallets */
    wallets: (function () {
      var r = rng(77), names = ["Farm 014", "Farm 007", "Cold storage", "Farm 022", "Farm 031", "Farm 009", "Farm 040", "Farm 018"];
      var fixed = [
        ["evm", "Farm 014 \u00b7 EVM", "Farm 014", 1428000], ["solana", "Farm 007 \u00b7 SOL", "Farm 007", 984500], ["bitcoin", "Cold storage \u00b7 BTC", "Cold storage", 812000], ["evm", "Farm 022 \u00b7 EVM", "Farm 022", 690500],
        ["ton", "Farm 031 \u00b7 TON", "Farm 031", 473000], ["evm", "Farm 009 \u00b7 EVM", "Farm 009", 421800], ["sui", "Farm 040 \u00b7 SUI", "Farm 040", 318200], ["cosmos", "Farm 018 \u00b7 ATOM", "Farm 018", 287400],
        ["evm", "Pool 0412", null, 120400], ["solana", "Pool 0413", null, 98000], ["evm", "Pool 0414", null, 41200], ["sui", "Pool 0415", null, 0], ["ton", "Pool 0416", null, 15600], ["evm", "Pool 0417", null, 0]
      ];
      var out = fixed.map(function (w, i) { return { id: "w" + i, chain: w[0], label: w[1], profile: w[2], usd: w[3], addr: i === 0 ? "0x7a3e\u2026f21c" : addr(w[0], r), updated: i % 5 === 4 ? "2026-11-13T20:58:00Z" : NOW }; });
      return out;
    })(),
    walletsLong: [
      { id: "wl0", chain: "evm", label: "Arbitrum One liquidity farming wallet \u00b7 second batch \u00b7 do not use for claims", addr: "0x7a3e\u2026f21c", profile: "Nebula Layer-2 retroactive claim profile, first wave, EU region", usd: 1428000, updated: NOW },
      { id: "wl1", chain: "solana", label: "Solana validator rewards and staking wallet (do not touch)", addr: "7xKq\u20269vRt", profile: "Farm 007", usd: 984500, updated: NOW },
      { id: "wl2", chain: "bitcoin", label: "Cold storage \u2014 bitcoin savings 2024 hardware backup", addr: "bc1q\u20268m2k", profile: null, usd: 812000, updated: NOW }
    ],
    walletsMany: Array.from({ length: 1200 }, function (_, i) {
      var r = rng(900 + i), c = NETWORKS[i % 6];
      return { id: "wm" + i, chain: c, label: "Farm " + String(Math.floor(i / 6) + 1).padStart(3, "0") + " \u00b7 " + CHAIN_LABEL[c], addr: addr(c, r), profile: i % 9 === 0 ? null : "Farm " + String(Math.floor(i / 6) + 1).padStart(3, "0"), usd: Math.round(1428000 * Math.pow(0.996, i) * (0.7 + r() * 0.6)), updated: i % 7 === 0 ? "2026-11-13T20:58:00Z" : NOW };
    }),
    poolCount: 37,
    walletTokens: [
      { sym: "ETH", logo: "networks-ethereum", amount: 312.45, cents: 341280, usd: 1066000 }, { sym: "USDC", logo: "tokens-usdc", amount: 4120, cents: 100, usd: 412000 },
      { sym: "ARB", logo: "", amount: 1980.2, cents: 82, usd: 162400 }, { sym: "OP", logo: "", amount: 420, cents: 195, usd: 81900 }
    ],
    walletHistory: [
      { t: "2026-11-13T19:12:00Z", dir: "out", sym: "ETH", amount: 0.40, fee: 0.0004, st: "ok" }, { t: "2026-11-13T11:40:00Z", dir: "in", sym: "USDC", amount: 250.00, fee: 0, st: "ok" },
      { t: "2026-11-12T22:05:00Z", dir: "out", sym: "ETH", amount: 0.05, fee: 0.0003, st: "ok" }, { t: "2026-11-12T09:30:00Z", dir: "out", sym: "ARB", amount: 120.00, fee: 0.0002, st: "failed" },
      { t: "2026-11-11T17:18:00Z", dir: "in", sym: "ETH", amount: 1.20, fee: 0, st: "ok" }, { t: "2026-11-10T08:02:00Z", dir: "out", sym: "OP", amount: 40.00, fee: 0.0003, st: "ok" }
    ],
    privateKeySample: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    importReport: { accepted: 98, rejected: [{ line: 14, reason: "format" }, { line: 57, reason: "duplicate" }, { line: 91, reason: "network" }] },
    batch: {
      asset: "ETH", ops: Array.from({ length: 12 }, function (_, i) {
        var r = rng(300 + i);
        return { from: "Farm " + String(i * 3 + 1).padStart(3, "0") + " \u00b7 EVM", fromAddr: addr("evm", r), toAddr: addr("evm", r), amountCents: 15000 + Math.round(r() * 40000), gasCents: 180 + Math.round(r() * 240) };
      }),
      skipped: [{ label: "Farm 040 \u00b7 EVM", reason: "noAddress" }, { label: "Farm 043 \u00b7 EVM", reason: "noAddress" }, { label: "Pool 0417", reason: "lowGas" }],
      limits: { maxCents: 500000, maxOps: 20 }
    },
    evmNetworks: [
      { name: "Arbitrum One", chainId: 42161, symbol: "ETH", rpc: "rpc.arbitrum.example" }, { name: "Base", chainId: 8453, symbol: "ETH", rpc: "rpc.base.example" }
    ],
    onboarding: { done: 0 }
  };

  /* exchanges (module 4): 8 supported; six connected, OKX does not answer (as in sources.downPartial), BingX and HTX not connected.
     mono = two letters for exchanges whose mark is not in the logo set. Demo values: passphrase (KuCoin, OKX) and which exchanges return deposit addresses (api) are assumptions. */
  var EXCH = [
    { id: "binance", name: "Binance", logo: "exchanges-binance", status: "ok", accounts: 7, withAddr: 41, usd: 6240000, upd: NOW, pass: false, api: "yes" },
    { id: "bybit", name: "Bybit", logo: "exchanges-bybit", status: "ok", accounts: 4, withAddr: 22, usd: 3180000, upd: NOW, pass: false, api: "yes" },
    { id: "kucoin", name: "KuCoin", logo: "exchanges-kucoin", status: "ok", accounts: 3, withAddr: 12, usd: 1420000, upd: NOW, pass: true, api: "no" },
    { id: "gate", name: "Gate", logo: "exchanges-gate-io", status: "ok", accounts: 3, withAddr: 9, usd: 860000, upd: NOW, pass: false, api: "yes" },
    { id: "mexc", name: "MEXC", logo: "", mono: "MX", status: "ok", accounts: 2, withAddr: 6, usd: 410000, upd: NOW, pass: false, api: "no" },
    { id: "okx", name: "OKX", logo: "exchanges-okx", status: "down", accounts: 5, withAddr: 18, usd: 2210000, upd: "2026-11-13T20:58:00Z", pass: true, api: "yes" },
    { id: "bingx", name: "BingX", logo: "", mono: "BX", status: "off", accounts: 0, withAddr: 0, usd: 0, upd: "", pass: false, api: "no" },
    { id: "htx", name: "HTX", logo: "", mono: "HT", status: "off", accounts: 0, withAddr: 0, usd: 0, upd: "", pass: false, api: "no" }
  ];
  var ACC_NAMES = ["Farm 014 deposit", "Farm 007 deposit", "Farm 022 deposit", "Farm 031 deposit", "Farm 009 deposit", "Farm 040 deposit"];
  var subList = ACC_NAMES.map(function (n, i) {
    var r = rng(2000 + i);
    return { id: "a" + (i + 1), kind: "sub", label: n, uid: String(48211000 + Math.round(r() * 8999)), perms: i % 3 === 0 ? ["read", "trade"] : ["read"], wallets: i === 5 ? 0 : 1 + (i % 2), usd: Math.round(300000 + r() * 900000) };
  });
  var BIN_TOTAL = EXCH[0].usd;
  var accList = [{ id: "a0", kind: "main", label: "Main account", uid: "48210937", perms: ["read", "trade", "withdraw"], wallets: 0, usd: BIN_TOTAL - subList.reduce(function (s, a) { return s + a.usd; }, 0) }].concat(subList);
  var accLong = [
    { id: "l0", kind: "main", label: "Main account · operating balance for claims, sales and the quarterly rebalance", uid: "48210937", perms: ["read", "trade", "withdraw"], wallets: 0, usd: 1820000 },
    { id: "l1", kind: "sub", label: "Farm 014 deposit · Nebula Layer-2 retroactive claim profile, first wave, EU region", uid: "482109371204", perms: ["read", "trade"], wallets: 2, usd: 1204000 },
    { id: "l2", kind: "sub", label: "Farm 022", uid: "48211377", perms: ["read"], wallets: 1, usd: 540000 }
  ];
  var DEP_ROWS = [
    ["Farm 014 · EVM", "evm", "a1", "0x4b19…70ae", "", "manual"], ["Farm 007 · SOL", "solana", "a2", "9fRc…Xk2p", "", "csv"],
    ["Farm 022 · EVM", "evm", "a3", "0xc6a0…2e51", "", "csv"], ["Farm 031 · TON", "ton", "a4", "UQDp…k7Rw", "5092841", "api"],
    ["Farm 009 · EVM", "evm", "a5", "0x81fd…b043", "", "api"], ["Farm 009 · ATOM", "cosmos", "a5", "cosmos…m4qt", "1184907", "manual"],
    ["Farm 014 · SOL", "solana", "a1", "H3qW…p9Ne", "", "csv"], ["Farm 040 · SUI", "sui", "a6", "0x2e77…a9d1", "", "manual"],
    ["Farm 007 · EVM", "evm", "a2", "0x9a03…f5c8", "", "api"], ["Farm 040 · EVM", "evm", "a6", "", "", ""],
    ["Farm 043 · EVM", "evm", "a6", "", "", ""], ["Farm 051 · EVM", "evm", "a3", "", "", ""],
    ["Pool 0412", "evm", "a4", "", "", ""], ["Pool 0413", "solana", "a4", "", "", ""]
  ];
  var depRows = DEP_ROWS.map(function (d, i) { return { id: "d" + i, wallet: d[0], chain: d[1], acc: d[2], addr: d[3], memo: d[4], src: d[5] }; });
  var depMany = Array.from({ length: 640 }, function (_, i) {
    var r = rng(4000 + i), c = NETWORKS[i % 6], miss = i % 9 === 4;
    return { id: "dm" + i, wallet: "Farm " + String(Math.floor(i / 6) + 1).padStart(3, "0") + " · " + CHAIN_LABEL[c], chain: c, acc: "a" + (1 + (i % 6)), addr: miss ? "" : addr(c, r), memo: !miss && (c === "ton" || c === "cosmos") ? String(1000000 + Math.round(r() * 8999999)) : "", src: miss ? "" : ["manual", "csv", "api"][i % 3] };
  });
  var depLong = [
    { id: "dl0", wallet: "Arbitrum One liquidity farming wallet · second batch · do not use for claims", chain: "evm", acc: "l1", addr: "0x4b19…70ae", memo: "", src: "manual" },
    { id: "dl1", wallet: "Farm 031 · TON", chain: "ton", acc: "l1", addr: "UQDpk7Rw6f2Zq9LmN4xTbV8cYhE1sJ3aWdK5oPuIgXy0rMnB", memo: "5092841770216345", src: "api" },
    { id: "dl2", wallet: "Farm 040 · EVM", chain: "evm", acc: "l2", addr: "", memo: "", src: "" }
  ];
  function tok(sym, logo, free, locked, cents) { return { sym: sym, logo: logo, free: free, locked: locked, cents: cents, usd: Math.round((free + locked) * cents) }; }
  var balOthers = [
    tok("ETH", "networks-ethereum", 3.2, 0.5, 341280), tok("BTC", "networks-bitcoin", 0.0841, 0, 9742000),
    tok("SOL", "networks-solana", 40.5, 0, 21435), tok("TON", "networks-ton", 1200, 0, 612), tok("SUI", "networks-sui", 640, 0, 431),
    tok("ARB", "", 4120.2, 0, 82), tok("OP", "", 1840, 0, 195), tok("TIA", "", 612.4, 0, 512), tok("JUP", "", 5000, 0, 86), tok("PYTH", "", 15400, 0, 31)
  ];
  /* USDC is the remainder, so the asset values add up to the exchange total */
  var usdcCents = BIN_TOTAL - balOthers.reduce(function (s, x) { return s + x.usd; }, 0);
  var balances = [tok("USDC", "tokens-usdc", Math.round(usdcCents) / 100, 0, 100)].concat(balOthers);
  var balMany = balances.concat(["TIA", "JUP", "PYTH", "BLUR", "ENA", "WLD", "LDO", "STRK", "ZK", "LINEA", "BASE", "INJ", "SEI", "APT", "NEAR", "FET", "RNDR", "GRT", "IMX", "MKR", "SNX", "CRV", "AAVE", "UNI"].map(function (s, i) {
    var r = rng(hash(s)); return tok(s, "", Math.round((50 + r() * 4000) * 100) / 100, 0, Math.round(40 + r() * 900));
  }));
  var spotAccounts = { ARB: 5, OP: 4, TIA: 3, JUP: 6, PYTH: 4, ETH: 5, SOL: 4, SUI: 3 };
  var spot = ["ARB", "OP", "TIA", "JUP", "PYTH", "ETH", "SOL", "SUI"].map(function (sym) {
    var b = balances.filter(function (x) { return x.sym === sym; })[0];
    return { sym: sym, logo: b.logo, amount: b.free + b.locked, accounts: spotAccounts[sym], cents: b.cents, usd: b.usd };
  });
  var sellSel = spot.slice(0, 5).map(function (s, i) { var part = i === 3; var q = part ? Math.round(s.amount * 0.5 * 100) / 100 : s.amount; return { sym: s.sym, logo: s.logo, accounts: s.accounts, qty: q, mode: part ? "part" : "all", cents: s.cents, gross: Math.round(q * s.cents), fee: Math.round(q * s.cents * 0.001) }; });

  O.data.exchanges = EXCH;
  O.data.exAccounts = { normal: accList, long: accLong };
  O.data.exBalances = { normal: balances, many: balMany };
  O.data.exAddr = { normal: depRows, many: depMany, long: depLong };
  O.data.exSpot = spot;
  O.data.exSell = { rows: sellSel, dust: [{ sym: "WLD", reason: "min" }, { sym: "BLUR", reason: "min" }], orders: sellSel.length };
  O.data.exCsv = { file: "binance-deposit-addresses.csv", lines: 45, accepted: 41, rejected: [{ line: 7, reason: "format" }, { line: 19, reason: "duplicate" }, { line: 33, reason: "unknownWallet" }, { line: 36, reason: "shared" }] };
  O.data.exSharedWith = "Farm 007 · EVM";
  O.data.exPull = { done: 31, total: 64, found: 22 };
  O.data.exWithdraw = { asset: "USDC", network: "Arbitrum One", amount: "500", feeCents: 100, available: 3619.99, toAddr: "0x7a3e5c19d8b402f6a1e7c93d05bf2e84a6d1f21c" };
  O.data.exCounts = { sub: 6, without: 5, wallets: 14 };

  /* projects (module 5). List progress = profiles that finished every task / profiles in the project, matching the dashboard tile.
     Only the first project has full detail (like Farm 014 for profiles). Plugin names are the short ids already shown on the dashboard. */
  var PJ_LIST = [
    { id: "nebula", name: "Nebula L2", nets: ["evm"], status: "claim", done: 45, total: 52, tasks: 8, upd: NOW },
    { id: "helix", name: "Helix Lend", nets: ["evm"], status: "active", done: 14, total: 52, tasks: 6, upd: "2026-11-13T20:20:00Z" },
    { id: "orbit", name: "Orbit Bridge", nets: ["evm", "solana"], status: "active", done: 27, total: 48, tasks: 7, upd: "2026-11-13T18:40:00Z" },
    { id: "kite", name: "Kite DEX", nets: ["evm"], status: "active", done: 23, total: 40, tasks: 5, upd: "2026-11-12T22:05:00Z" },
    { id: "prism", name: "Prism Perps", nets: ["evm", "solana"], status: "new", done: 21, total: 52, tasks: 5, upd: "2026-11-12T09:30:00Z" },
    { id: "aster", name: "Aster Vault", nets: ["sui", "ton"], status: "new", done: 5, total: 30, tasks: 4, upd: "2026-11-10T08:02:00Z" },
    { id: "lumen", name: "Lumen Staking", nets: ["cosmos"], status: "ended", done: 38, total: 38, tasks: 3, upd: "2026-10-28T11:00:00Z" }
  ];
  var PJ_LONG = [
    { id: "nebula", name: "Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign", nets: ["evm", "solana", "sui", "ton", "cosmos", "bitcoin"], status: "claim", done: 45, total: 52, tasks: 8, upd: NOW },
    { id: "helix", name: "Helix Lending Protocol Genesis Liquidity Programme", nets: ["evm"], status: "active", done: 14, total: 52, tasks: 6, upd: "2026-11-13T20:20:00Z" },
    { id: "orbit", name: "Orbit Cross-Chain Bridge Points Season", nets: ["evm", "solana"], status: "active", done: 27, total: 48, tasks: 7, upd: "2026-11-13T18:40:00Z" }
  ];
  var PJ_MANY = Array.from({ length: 40 }, function (_, i) {
    var r = rng(700 + i), total = 24 + Math.floor(r() * 29), names = ["Nebula", "Helix", "Orbit", "Kite", "Prism", "Aster", "Vela", "Quartz", "Lumen", "Sable", "Tarn"], kinds = ["L2", "Lend", "Bridge", "DEX", "Perps", "Vault"];
    return { id: "pm" + i, name: names[i % 11] + " " + kinds[i % 6] + " " + (i + 1), nets: NETWORKS.filter(function (_, k) { return (i + k) % 3 === 0; }).slice(0, 3).concat(i % 3 ? [] : ["evm"]).filter(function (v, k, a) { return a.indexOf(v) === k; }), status: ["active", "new", "claim", "ended"][i % 4], done: Math.floor(r() * (total + 1)), total: total, tasks: 3 + Math.floor(r() * 6), upd: i % 5 === 0 ? "2026-11-13T20:58:00Z" : NOW };
  });
  var PJ_TASKS = [
    { id: "t1", label: "Bridge ETH to Nebula", short: "Bridge", plugin: "bridge", done: 52 },
    { id: "t2", label: "Swap on Nebula DEX", short: "Swap", plugin: "swap", done: 52 },
    { id: "t3", label: "Add liquidity to the ETH/USDC pool", short: "Liquidity", plugin: "liquidity", done: 50 },
    { id: "t4", label: "Mint the season pass", short: "Mint pass", plugin: "mint", done: 45 },
    { id: "t5", label: "Join the Discord and link the wallet", short: "Discord", plugin: "", done: 48 },
    { id: "t6", label: "Fill in the eligibility form", short: "Form", plugin: "form", done: 47 },
    { id: "t7", label: "Check eligibility", short: "Eligibility", plugin: "check", done: 52 },
    { id: "t8", label: "Claim tokens", short: "Claim", plugin: "claim", done: 45 }
  ];
  var PJ_TASKS_LONG = PJ_TASKS.map(function (x, i) { return i % 2 ? x : Object.assign({}, x, { label: x.label + " \u00b7 do it once per profile, from the profile wallet and through the profile proxy, then wait for the confirmation email" }); });
  var PJ_PLUGINS = { bridge: "0.9.3", swap: "0.9.3", liquidity: "0.8.0", mint: "0.2.1", form: "0.4.0", check: "1.1.0", claim: "1.2.0", daily: "1.0.1", vote: "0.3.0" };
  /* progress matrix: 52 profiles, 7 of them incomplete (45 complete); missing marks follow the per-task counts above. Farm 014 has 6 of 8 (the profile card says the same). */
  var INCOMPLETE = { 14: ["t4", "t8"], 18: ["t4", "t8", "t5"], 22: ["t4", "t8", "t3", "t6"], 31: ["t4", "t8", "t5", "t6"], 40: ["t4", "t8", "t3", "t6"], 47: ["t4", "t8", "t5", "t6"], 51: ["t4", "t8", "t5", "t6"] };
  function matrixRows(n) {
    return Array.from({ length: n }, function (_, i) {
      var num = i + 1, miss = INCOMPLETE[num] || [];
      if (n > 52) { var r = rng(1300 + i); miss = r() < 0.3 ? PJ_TASKS.filter(function () { return r() < 0.35; }).map(function (x) { return x.id; }) : []; }
      return { id: "mp" + num, name: "Farm " + String(num).padStart(3, "0"), miss: miss };
    });
  }
  function volumeRows(n) {
    return Array.from({ length: n }, function (_, i) {
      var r = rng(1700 + i);
      return { name: "Farm " + String(i + 1).padStart(3, "0"), txs: 18 + Math.round(r() * 260), volume: Math.round((40000 + r() * 2200000) * (i === 13 ? 1.8 : 1)), fees: Math.round(900 + r() * 14000), last: i % 6 === 0 ? "2026-11-12T22:05:00Z" : NOW };
    });
  }
  O.data.projectsList = { normal: PJ_LIST, long: PJ_LONG, many: PJ_MANY };
  O.data.pjDetail = {
    id: "nebula", name: "Nebula L2", nets: ["evm"], status: "claim", profiles: 52, done: 45, desc: "Season 2 retroactive claim. Eligibility is checked from the profile wallets; the claim window closes on 2026-12-15.",
    tasks: PJ_TASKS, tasksLong: PJ_TASKS_LONG, plugins: PJ_PLUGINS,
    notes: "Claim opens in two weeks. Keep the bridge volume under the weekly cap. Farm 014 and Farm 022 need the form re-submitted after the email change."
  };
  /* profiles that still have open tasks come first, as the operator looks for those */
  var byOpen = function (rows) { return rows.filter(function (r) { return r.miss.length; }).concat(rows.filter(function (r) { return !r.miss.length; })); };
  O.data.pjMatrix = { normal: byOpen(matrixRows(52)), many: byOpen(matrixRows(200)) };
  O.data.pjVolume = { normal: volumeRows(52), many: volumeRows(200) };
  O.data.pjChoices = { profiles: ["Farm 014", "Farm 022", "Farm 031", "Farm 040", "Farm 047"], wallets: ["Farm 014 \u00b7 EVM", "Farm 022 \u00b7 EVM", "Pool 0412"] };

  /* runs (module 6). One permission = one run. Target = profile; each target takes two plugin actions (claim: check, then claim),
     so 50 targets give the 100 planned actions already shown on the dashboard. Money in integer cents. */
  var MIN = 60000;
  var RUN_LIMITS = { maxCents: 80000, maxActions: 150, hours: 6 };
  var RUN_ERRS = ["rpc", "gas", "captcha", "nonce", "eligible", "proxy"];
  function runNames(n, long) {
    return Array.from({ length: n }, function (_, i) {
      var base = "Farm " + String(i + 1).padStart(3, "0");
      return long && i % 7 === 0 ? base + " — Nebula Layer-2 retroactive claim profile, first wave, EU region, second device" : base;
    });
  }
  /* Build the item list for one scenario. Status order: finished first (failures scattered), then in flight, then waiting. */
  function runItems(total, c, long) {
    var names = runNames(total, long), r = rng(900 + total), items = [], failedAt = {}, k = 0;
    while (k < c.failed) { var at = Math.floor(r() * (c.done + c.failed)); if (!failedAt[at]) { failedAt[at] = true; k++; } }
    var doneLeft = c.done, failLeft = c.failed, retried = 0;
    for (var i = 0; i < c.done + c.failed; i++) {
      var bad = failedAt[i];
      if (bad) { items.push({ id: "i" + i, name: names[i], status: "failed", steps: 1, attempts: 4, err: RUN_ERRS[failLeft % RUN_ERRS.length], at: i }); failLeft--; }
      else { var retry = retried < c.retried && i % 9 === 4; if (retry) { retried++; } items.push({ id: "i" + i, name: names[i], status: "done", steps: 2, attempts: retry ? 3 : 2, err: "", at: i }); doneLeft--; }
    }
    var idx = items.length, add = function (n, status, steps, attempts, err) { for (var q = 0; q < n; q++) { items.push({ id: "i" + idx, name: names[idx], status: status, steps: steps, attempts: attempts, err: err || "", at: idx }); idx++; } };
    add(c.running, "running", 1, 1);
    add(c.queued, "queued", 0, 0);
    add(c.stopped, "stopped", 0, 0);
    return items;
  }
  var sum = function (a, f) { return a.reduce(function (s, x) { return s + f(x); }, 0); };
  /* scenarios: counts of targets by status plus money, elapsed minutes, the final reason */
  var RUN_SCEN = {
    running: { done: 29, failed: 3, running: 1, queued: 17, stopped: 0, retried: 2, spent: 41200, elapsed: 276, status: "running" },
    paused: { done: 29, failed: 3, running: 0, queued: 18, stopped: 0, retried: 2, spent: 41200, elapsed: 276, status: "paused" },
    "stopped-user": { done: 29, failed: 3, running: 0, queued: 0, stopped: 18, retried: 2, spent: 41200, elapsed: 276, status: "stopped" },
    "stopped-limit": { done: 36, failed: 4, running: 0, queued: 0, stopped: 10, retried: 3, spent: 80000, elapsed: 318, status: "limit" },
    done: { done: 50, failed: 0, running: 0, queued: 0, stopped: 0, retried: 3, spent: 61300, elapsed: 331, status: "done" },
    "done-errors": { done: 44, failed: 6, running: 0, queued: 0, stopped: 0, retried: 3, spent: 58700, elapsed: 347, status: "doneErr" },
    failed: { done: 17, failed: 1, running: 0, queued: 0, stopped: 32, retried: 1, spent: 20100, elapsed: 143, status: "failed" }
  };
  RUN_SCEN.loading = RUN_SCEN.running; RUN_SCEN.error = RUN_SCEN.running;
  var RUN_MANY = { done: 301, failed: 12, running: 4, queued: 163, stopped: 0, retried: 20, spent: 168400, elapsed: 276, status: "running" };
  function runEvents(sc, st, items, lim) {
    var ev = [], t0 = Date.parse(NOW), at = function (min) { return new Date(t0 - min * 60000).toISOString(); }, E = function (min, level, step, key, vars) { ev.push({ iso: at(min), level: level, step: step, key: key, vars: vars || {} }); };
    var nm = function (x) { return x.name.slice(0, 8); }, failed = items.filter(function (x) { return x.status === "failed"; }), retried = items.filter(function (x) { return x.attempts === 3; }),
      first = items[0], rt = retried[0] || items[4], f0 = failed[0] || items[1], f1 = failed[failed.length - 1] || items[2], last = items.filter(function (x) { return x.status === "done"; }).pop() || first,
      cur = items.filter(function (x) { return x.status === "running"; })[0] || items[Math.min(sc.done + sc.failed, items.length - 1)];
    var e = sc.elapsed, early = function (fr) { return e * (1 - fr); };
    E(e, "info", "run", "start", { limit: lim.maxCents, actions: lim.maxActions, hours: lim.hours });
    E(early(0.03), "info", "check", "itemDone", { profile: nm(first) });
    E(early(0.04), "info", "claim", "itemDone", { profile: nm(first) });
    E(early(0.3), "warn", "claim", "retry", { profile: nm(rt), n: "2", err: "rpc" });
    E(early(0.32), "info", "claim", "itemDone", { profile: nm(rt) });
    E(early(0.55), "error", "claim", "failedItem", { profile: nm(f0), err: f0.err || "nonce" });
    if (st === "paused") { E(14, "info", "run", "pause"); E(11, "info", "run", "resume"); E(7, "info", "run", "pause"); }
    else if (st === "stopped-user") { E(14, "warn", "claim", "retry", { profile: nm(f1), n: "2", err: "gas" }); E(9, "error", "claim", "failedItem", { profile: nm(f1), err: f1.err || "captcha" }); E(3, "info", "run", "userStop"); }
    else if (st === "stopped-limit") { E(22, "warn", "limit", "nearLimit", { spent: 76000, limit: lim.maxCents }); E(9, "error", "claim", "failedItem", { profile: nm(f1), err: f1.err || "gas" }); E(4, "error", "limit", "limitReached", { spent: lim.maxCents, limit: lim.maxCents }); E(4, "info", "run", "limitStop"); }
    else if (st === "done") { E(40, "info", "claim", "itemDone", { profile: nm(items[44]) }); E(18, "info", "check", "itemDone", { profile: nm(items[48]) }); E(6, "info", "claim", "itemDone", { profile: nm(last) }); E(2, "info", "run", "done"); }
    else if (st === "done-errors") { E(40, "error", "claim", "failedItem", { profile: nm(f1), err: f1.err || "eligible" }); E(18, "error", "claim", "failedItem", { profile: nm(failed[failed.length - 2] || f0), err: "proxy" }); E(6, "info", "claim", "itemDone", { profile: nm(last) }); E(2, "warn", "run", "doneErrors", { n: String(sc.failed) }); }
    else if (st === "failed") { E(30, "warn", "claim", "retry", { profile: nm(f1), n: "2", err: "rpc" }); E(12, "error", "claim", "failedItem", { profile: nm(f1), err: f1.err || "rpc" }); E(4, "error", "run", "crash", { plugin: "claim" }); }
    else { E(26, "info", "claim", "itemDone", { profile: nm(last) }); E(19, "warn", "claim", "retry", { profile: nm(cur), n: "2", err: "gas" }); E(13, "info", "check", "itemDone", { profile: nm(cur) }); E(8, "info", "claim", "itemDone", { profile: nm(cur) }); E(3, "info", "check", "itemStart", { profile: nm(cur) }); }
    return ev.sort(function (a, b) { return a.iso < b.iso ? -1 : 1; });
  }
  function runDetail(key) {
    var long = key === "long", many = key === "many", sc = many ? RUN_MANY : RUN_SCEN[key] || RUN_SCEN.running;
    var total = many ? 480 : 50, items = runItems(total, sc, long);
    if (long) { items.forEach(function (x) { if (x.status === "failed") { x.err = "long"; } }); }
    var rank = { running: 0, failed: 1 }; items = items.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) { var ra = rank[a.x.status] === undefined ? 2 : rank[a.x.status], rb = rank[b.x.status] === undefined ? 2 : rank[b.x.status]; return ra - rb || a.i - b.i; }).map(function (o) { return o.x; });
    var stepsDone = sum(items, function (x) { return x.steps; }), attempts = sum(items, function (x) { return x.attempts; });
    var lim = many ? { maxCents: 300000, maxActions: 1200, hours: 6 } : RUN_LIMITS;
    return {
      id: "r1", project: long ? "Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign" : "Nebula L2", plugin: "claim", version: PJ_PLUGINS.claim, status: sc.status,
      items: items, total: total, planned: total * 2, stepsDone: stepsDone, attempts: attempts, counts: { done: sc.done, failed: sc.failed, running: sc.running, queued: sc.queued, stopped: sc.stopped },
      limits: lim, spentCents: sc.spent, elapsed: sc.elapsed, minutesLeft: Math.max(lim.hours * 60 - sc.elapsed, 0), startIso: new Date(Date.parse(NOW) - sc.elapsed * 60000).toISOString(),
      events: runEvents(sc, key, items, lim), crash: key === "failed" ? "claim" : ""
    };
  }
  var RUN_STATES = ["running", "paused", "stopped-user", "stopped-limit", "done", "done-errors", "failed", "long", "many"];
  O.data.runDetail = {};
  RUN_STATES.concat(["loading", "error"]).forEach(function (k) { O.data.runDetail[k] = runDetail(k === "loading" || k === "error" ? "running" : k); });
  /* list: two active + history; ids and numbers of the active ones match D.runs (dashboard) */
  var HIST = [
    ["h1", "Orbit Bridge", "bridge", "limit", 33, 40, 150000, 150000, "2026-11-13T14:10:00Z", 214],
    ["h2", "Kite DEX", "swap", "done", 80, 80, 36400, 120000, "2026-11-13T09:05:00Z", 188],
    ["h3", "Prism Perps", "vote", "doneErr", 46, 52, 4100, 20000, "2026-11-12T20:30:00Z", 95],
    ["h4", "Nebula L2", "check", "done", 52, 52, 0, 10000, "2026-11-12T18:00:00Z", 26],
    ["h5", "Helix Lend", "daily", "done", 50, 50, 8800, 30000, "2026-11-12T08:00:00Z", 240],
    ["h6", "Aster Vault", "form", "failed", 9, 30, 2300, 20000, "2026-11-11T21:15:00Z", 43],
    ["h7", "Orbit Bridge", "bridge", "stopped", 18, 48, 52500, 150000, "2026-11-11T10:20:00Z", 120],
    ["h8", "Helix Lend", "daily", "done", 50, 50, 9200, 30000, "2026-11-11T08:00:00Z", 252],
    ["h9", "Lumen Staking", "claim", "done", 38, 38, 21400, 50000, "2026-11-09T12:40:00Z", 77]
  ].map(function (h) { return { id: h[0], project: h[1], plugin: h[2], status: h[3], done: h[4], total: h[5], spentCents: h[6], limitCents: h[7], startIso: h[8], minutes: h[9] }; });
  var HIST_LONG = HIST.slice(0, 5).map(function (h, i) { return i % 2 ? h : Object.assign({}, h, { project: h.project + " Cross-Chain Season 2 Retroactive Programme With A Very Long Name" }); });
  var HIST_MANY = Array.from({ length: 200 }, function (_, i) {
    var r = rng(1900 + i), st = ["done", "done", "done", "doneErr", "limit", "failed", "stopped"][i % 7], total = 20 + Math.floor(r() * 90), names = ["Nebula L2", "Helix Lend", "Orbit Bridge", "Kite DEX", "Prism Perps", "Aster Vault", "Lumen Staking"], plugs = ["claim", "daily", "bridge", "swap", "vote", "form", "check"];
    var done = st === "done" ? total : Math.floor(total * (0.2 + r() * 0.7)), lim = (100 + Math.round(r() * 20) * 50) * 100;
    return { id: "hm" + i, project: names[i % 7], plugin: plugs[(i * 3) % 7], status: st, done: done, total: total, spentCents: st === "limit" ? lim : Math.round(lim * (0.1 + r() * 0.7)), limitCents: lim, startIso: new Date(Date.parse(NOW) - (6 + i * 7) * 3600000).toISOString(), minutes: 20 + Math.floor(r() * 300) };
  });
  var ACTIVE = [
    { id: "r1", project: "Nebula L2", plugin: "claim", status: "running", done: 62, total: 100, spentCents: 41200, limitCents: 80000, minutesLeft: 84, startIso: "2026-11-13T17:06:00Z" },
    { id: "r2", project: "Helix Lend", plugin: "daily", status: "running", done: 38, total: 50, spentCents: 9600, limitCents: 30000, minutesLeft: 310, startIso: "2026-11-13T19:50:00Z" }
  ];
  O.data.runList = { active: ACTIVE, normal: HIST, long: HIST_LONG, many: HIST_MANY };
  /* new-run wizard */
  O.data.runNew = {
    ceilingCents: 500000, defaultLimits: { maxCents: 80000, maxActions: 150, hours: 6 },
    projects: [
      { id: "nebula", name: "Nebula L2", status: "claim", profiles: 52, plugins: ["claim", "check", "mint", "form"] },
      { id: "helix", name: "Helix Lend", status: "active", profiles: 52, plugins: ["daily", "check"] },
      { id: "orbit", name: "Orbit Bridge", status: "active", profiles: 48, plugins: ["bridge", "swap"] },
      { id: "kite", name: "Kite DEX", status: "active", profiles: 40, plugins: ["swap", "liquidity"] },
      { id: "prism", name: "Prism Perps", status: "new", profiles: 52, plugins: ["vote", "swap"] }
    ],
    plugins: PJ_PLUGINS, scopes: [{ id: "all", name: "", count: 52 }, { id: "main", name: "Main farm", count: 20 }, { id: "second", name: "Second batch", count: 14 }, { id: "hunt", name: "Late airdrops", count: 10 }],
    targets: 50, perTarget: 2, skipped: [{ label: "Farm 051", reason: "noWallet" }, { label: "Farm 022", reason: "proxyFail" }],
    preview: { estCents: 64000, gasCents: 18500, rows: runNames(8, false).map(function (n, i) { return { name: n, addr: ["0x7a3e…f21c", "0x91bd…3a04", "0x2c77…e9d0", "0xb40f…117a", "0x5e29…c8b3", "0xd813…0f66", "0x38a1…b2e5", "0xf64c…09d2"][i], cents: [1400, 1250, 1600, 1100, 1350, 1500, 1200, 1450][i] }; }) },
    dry: { total: 50, ok: 49, failedLabel: "Farm 040" }
  };

  /* plugins (module 7). Names and versions are the ones already used by projects and runs (PJ_PLUGINS).
     DEMO ASSUMPTIONS (not in the vault yet): manifest fields, what a package is (a folder), the hash being SHA-256, the extra plugin "probe"
     (disabled, unused) and the adapter "acme-ex". "Used in" is derived, never typed twice: Nebula L2 by task, the other projects by the plugin
     lists of the run wizard plus the two projects that only appear in run history (Aster Vault: form, Lumen Staking: claim). */
  function hex64(seed) { var r = rng(seed), out = ""; for (var i = 0; i < 64; i++) { out += "0123456789abcdef".charAt(Math.floor(r() * 16)); } return out; }
  var PL_DEF = [
    ["bridge", "Moves ETH between L1 and an L2 through the project's official bridge", ["network", "signing"], true, "2026-09-14T10:12:00Z"],
    ["swap", "Swaps one token for another on a DEX with a slippage cap", ["network", "signing"], true, "2026-09-14T10:12:00Z"],
    ["liquidity", "Adds liquidity to a pool and removes it on a schedule", ["network", "signing"], true, "2026-09-30T18:40:00Z"],
    ["mint", "Mints a season pass from the project contract", ["network", "signing"], true, "2026-10-21T09:05:00Z"],
    ["form", "Fills in a web form in the profile's own browser", ["network", "browser"], true, "2026-10-02T13:30:00Z"],
    ["check", "Checks airdrop eligibility without signing anything", ["network"], true, "2026-09-05T08:00:00Z"],
    ["claim", "Checks eligibility, then claims the airdrop to the wallet", ["network", "signing"], true, "2026-09-05T08:00:00Z"],
    ["daily", "Daily check-in on a lending protocol", ["network", "signing"], true, "2026-10-08T07:15:00Z"],
    ["vote", "Votes on governance proposals in the browser", ["network", "browser"], true, "2026-11-01T19:20:00Z"],
    ["probe", "Reads a contract and logs the result; used to test a new RPC", ["network"], false, "2026-11-10T16:45:00Z"]
  ];
  var PL_LONG_NAMES = ["nebula-season-2-retroactive-claim-with-eligibility-prechecks", "cross-chain-bridge-points-season-daily-volume-top-up", "genesis-liquidity-programme-pool-rebalancer"];
  function plRow(d, i, long) {
    var id = d[0], ver = PJ_PLUGINS[id] || "0.1.0", lg = long && i < 3;
    return { id: id, name: lg ? PL_LONG_NAMES[i] : id, version: lg && i === 0 ? ver + "-rc.12+build.20261113" : ver, hash: hex64(3100 + i), desc: lg ? d[1] + " across every wave of the season, with retries and a per-profile delay that follows the project rules" : d[1], requests: d[2], enabled: d[3], installed: d[4], entry: "src/index.ts" };
  }
  var PL_USED_EXTRA = { aster: ["form"], lumen: ["claim"] };
  function plUsage(id) {
    return PJ_LIST.map(function (p) {
      var rp = O.data.runNew.projects.filter(function (x) { return x.id === p.id; })[0];
      if (p.id === "nebula") { var tasks = PJ_TASKS.filter(function (x) { return x.plugin === id; }).map(function (x) { return x.label; }); return tasks.length ? { id: p.id, name: p.name, status: p.status, tasks: tasks } : null; }
      return (rp ? rp.plugins : (PL_USED_EXTRA[p.id] || [])).indexOf(id) >= 0 ? { id: p.id, name: p.name, status: p.status, tasks: [] } : null;
    }).filter(Boolean);
  }
  O.data.plugins = { normal: PL_DEF.map(function (d, i) { return plRow(d, i, false); }), long: PL_DEF.map(function (d, i) { return plRow(d, i, true); }) };
  O.data.plugins.normal.forEach(function (p) { p.used = plUsage(p.id); });
  O.data.plugins.long.forEach(function (p, i) { p.used = O.data.plugins.normal[i].used; });
  O.data.pluginAdapters = [{ id: "acme-ex", name: "acme-ex", exchange: "Acme Exchange", version: "0.1.0", hash: hex64(3200), desc: "Spot balances and deposit addresses for Acme Exchange", requests: ["network", "exchange"], enabled: true, testIso: "2026-11-12T16:20:00Z", installed: "2026-11-12T16:18:00Z" }];
  /* install flow: what the check reads from the picked folder */
  O.data.pluginInstall = {
    plugin: { folder: "recap", name: "recap", version: "0.2.0", desc: "Collects the day's run results into one summary line per project", requests: ["network"], hash: hex64(3300), files: 6, entry: "src/index.ts" },
    adapter: { folder: "zenith-ex", name: "zenith-ex", version: "0.3.0", desc: "Spot balances and deposit addresses for Zenith Exchange", requests: ["network", "exchange"], hash: hex64(3400), files: 9, entry: "src/index.ts" },
    badFields: ["version", "entry"], expected: "9c41e0a7d2b8", mismatch: hex64(3500).slice(0, 12)
  };
  /* log (module 8). One list of run events (run_events) across runs plus events that belong to no run ("system": data sources),
     and the audit log. The dashboard tile (D.log) is part of it: same time, level and text. DEMO ASSUMPTIONS (not in the vault):
     unread = errors newer than the last time the log was opened (LOG_SEEN), system events shown on the runs tab, the audit action list,
     the export periods and columns, and a window of 400 rows over 10 482 events in the "many" state (the product virtualises). */
  var LOG_SEEN = "2026-11-13T19:30:00Z", LOG_MANY_TOTAL = 10482, AUD_MANY_TOTAL = 1806, LOG_WINDOW = 400;
  var plus = function (iso, min) { return new Date(Date.parse(iso) + min * 60000).toISOString(); };
  function fromDetail(runId, label, d) {
    return d.events.map(function (e, i) {
      var it = e.vars && e.vars.profile ? d.items.filter(function (x) { return x.name.slice(0, 8) === e.vars.profile; })[0] : null;
      return { id: runId + "-" + i, iso: e.iso, level: e.level, run: runId, runLabel: label, step: e.step, key: e.key, vars: e.vars, item: it ? it.name : "", attempt: it ? it.attempts : 0 };
    });
  }
  /* hand-written timelines: [minutes after start, level, step, key, vars, attempt] */
  function fromList(runId, label, startIso, list) {
    return list.map(function (l, i) {
      return { id: runId + "-" + i, iso: plus(startIso, l[0]), level: l[1], run: runId, runLabel: label, step: l[2], key: l[3], vars: l[4] || {}, item: (l[4] && l[4].profile) || "", attempt: l[5] || 0 };
    });
  }
  var LG_HIST = {
    r2: fromList("r2", "Helix Lend · daily", "2026-11-13T19:50:00Z", [
      [0, "info", "run", "start", { limit: 30000, actions: 100, hours: 6 }], [6, "info", "daily", "itemDone", { profile: "Farm 003" }, 1], [21, "info", "daily", "itemDone", { profile: "Farm 008" }, 1],
      [44, "warn", "daily", "retry", { profile: "Farm 011", n: "2", err: "gas" }, 2], [47, "info", "daily", "itemDone", { profile: "Farm 011" }, 2], [78, "info", "daily", "itemDone", { profile: "Farm 029" }, 1], [101, "info", "daily", "itemStart", { profile: "Farm 038" }, 1]]),
    h1: fromList("h1", "Orbit Bridge · bridge", "2026-11-13T14:10:00Z", [
      [0, "info", "run", "start", { limit: 150000, actions: 120, hours: 6 }], [20, "info", "bridge", "itemDone", { profile: "Farm 004" }, 1], [70, "warn", "bridge", "retry", { profile: "Farm 017", n: "2", err: "rpc" }, 2],
      [112, "error", "bridge", "failedItem", { profile: "Farm 017", err: "gas" }, 4], [172, "warn", "limit", "nearLimit", { spent: 142000, limit: 150000 }], [214, "error", "limit", "limitReached", { spent: 150000, limit: 150000 }], [214, "info", "run", "limitStop"]]),
    h2: fromList("h2", "Kite DEX · swap", "2026-11-13T09:05:00Z", [
      [0, "info", "run", "start", { limit: 120000, actions: 160, hours: 6 }], [40, "info", "swap", "itemDone", { profile: "Farm 012" }, 1], [95, "warn", "swap", "retry", { profile: "Farm 022", n: "2", err: "proxy" }, 2],
      [150, "info", "swap", "itemDone", { profile: "Farm 031" }, 1], [188, "info", "run", "done"]]),
    h6: fromList("h6", "Aster Vault · form", "2026-11-11T21:15:00Z", [
      [0, "info", "run", "start", { limit: 20000, actions: 60, hours: 3 }], [9, "info", "form", "itemDone", { profile: "Farm 006" }, 1], [21, "error", "form", "failedItem", { profile: "Farm 040", err: "captcha" }, 4], [43, "error", "run", "crash", { plugin: "form" }]])
  };
  /* dashboard tile (D.log) is built from the run data: an entry with `ref` IS a run event (time, level, run, step and values are copied from it,
     so the tile and the journal cannot disagree); the progress entry takes its numbers from the active run list. Other tile events
     (data sources, audit) have no run. Tile events that are not run events become journal rows; audit events live on the audit tab. */
  var histAll = [].concat(LG_HIST.r2, LG_HIST.h1, LG_HIST.h2, LG_HIST.h6);
  var tileRun = O.data.runList.active.filter(function (r) { return r.id === "r1"; })[0];
  O.data.log.forEach(function (e) {
    if (e.ref) {
      var ev = histAll.filter(function (x) { return x.id === e.ref; })[0];
      e.t = ev.iso; e.level = ev.level; e.run = ev.run; e.runLabel = ev.runLabel; e.step = ev.step; e.vars = ev.vars;
    } else if (e.src === "run" && e.key === "run") {
      e.run = tileRun.id; e.runLabel = tileRun.project + " · " + tileRun.plugin; e.step = "run"; e.vars = { done: tileRun.done, total: tileRun.total };
    }
  });
  O.data.log.sort(function (a, b) { return a.t < b.t ? 1 : -1; });
  var LG_TILE_RUN = { sign: ["r2", "Helix Lend · daily", "sign"] };
  var lgTile = O.data.log.filter(function (e) { return e.src !== "audit" && !e.ref; }).map(function (e, i) {
    var r = e.src === "run" ? (LG_TILE_RUN[e.key] || [e.run, e.runLabel, e.step]) : null;
    return { id: "t" + i, iso: e.t, level: e.level, run: r ? r[0] : "", runLabel: r ? r[1] : "", step: r ? r[2] : "", key: e.key, vars: e.vars || {}, tile: true, item: "", attempt: 0 };
  });
  var lgSort = function (a) { return a.sort(function (x, y) { return x.iso < y.iso ? 1 : (x.iso > y.iso ? -1 : (x.id < y.id ? 1 : -1)); }); };
  var lgMark = function (a) { a.forEach(function (e) { e.unread = e.level === "error" && e.iso > LOG_SEEN; }); return a; };
  function lgBase(detailKey) {
    var d = O.data.runDetail[detailKey], label = d.project + " · " + d.plugin;
    return lgMark(lgSort(fromDetail("r1", label, d).concat(LG_HIST.r2, LG_HIST.h1, LG_HIST.h2, LG_HIST.h6, lgTile)));
  }
  /* "many": the newest events are the same as in the normal list, older ones are generated filler */
  function lgFiller(base, n) {
    var r = rng(8800), oldest = base[base.length - 1].iso, runs = [["hm1", "Helix Lend · daily", "daily"], ["hm2", "Orbit Bridge · bridge", "bridge"], ["hm3", "Nebula L2 · claim", "claim"], ["hm4", "Kite DEX · swap", "swap"], ["hm5", "Prism Perps · vote", "vote"]], out = [];
    for (var i = 0; i < n; i++) {
      var q = r(), ru = runs[Math.floor(r() * runs.length)], level = q < 0.8 ? "info" : (q < 0.93 ? "warn" : "error"), profile = "Farm " + String(1 + Math.floor(r() * 52)).padStart(3, "0");
      out.push({ id: "m" + i, iso: plus(oldest, -(i + 1) * 7), level: level, run: ru[0], runLabel: ru[1], step: ru[2], key: level === "info" ? (q < 0.4 ? "itemDone" : "itemStart") : (level === "warn" ? "retry" : "failedItem"),
        vars: { profile: profile, n: "2", err: RUN_ERRS[Math.floor(r() * RUN_ERRS.length)] }, item: profile, attempt: level === "info" ? 1 : (level === "warn" ? 2 : 4), unread: false });
    }
    return out;
  }
  var lgNormal = lgBase("running"), lgLong = lgBase("long");
  O.data.logEvents = { normal: lgNormal, long: lgLong, many: lgNormal.concat(lgFiller(lgNormal, LOG_WINDOW - lgNormal.length)), manyTotal: LOG_MANY_TOTAL, seenIso: LOG_SEEN, window: LOG_WINDOW };
  O.data.logRuns = ["r1", "r2", "h1", "h2", "h6"];

  /* audit: sensitive actions only; a record never contains a key, a password or a secret */
  var AUD = [
    ["2026-11-13T21:15:00Z", "export", "logRuns", {}, "ok"],
    ["2026-11-13T19:50:00Z", "permit", "permit", { run: "Helix Lend · daily", limit: 30000 }, "ok"],
    ["2026-11-13T19:12:00Z", "reveal", "walletKey", { name: "Farm 014 · EVM" }, "ok"],
    ["2026-11-13T19:11:00Z", "reveal", "walletKey", { name: "Farm 014 · EVM" }, "denied", "password"],
    ["2026-11-13T17:06:00Z", "permit", "permit", { run: "Nebula L2 · claim", limit: 80000 }, "ok"],
    ["2026-11-13T16:40:00Z", "export", "wallets", {}, "ok"],
    ["2026-11-13T14:10:00Z", "permit", "permit", { run: "Orbit Bridge · bridge", limit: 150000 }, "ok"],
    ["2026-11-13T13:48:00Z", "connect", "exchange", { name: "Bybit · main" }, "ok"],
    ["2026-11-13T13:44:00Z", "connect", "exchange", { name: "OKX · main" }, "failed", "key"],
    ["2026-11-12T22:05:00Z", "reveal", "accountSecret", { name: "Farm 022 · Discord" }, "ok"],
    ["2026-11-12T21:30:00Z", "export", "backup", { name: O.data.backup.name }, "ok"],
    ["2026-11-11T21:15:00Z", "permit", "permit", { run: "Aster Vault · form", limit: 20000 }, "ok"],
    ["2026-11-11T09:10:00Z", "password", "vault", {}, "ok"],
    ["2026-11-10T20:02:00Z", "export", "backup", { name: O.data.backup.name }, "ok"],
    ["2026-11-10T19:55:00Z", "connect", "exchange", { name: "Binance · main" }, "ok"]
  ].map(function (a, i) { return { id: "a" + i, iso: a[0], action: a[1], obj: a[2], vars: a[3], result: a[4], why: a[5] || "" }; });
  var AUD_KINDS = [["reveal", "walletKey", "Farm 0", " · EVM", "ok"], ["export", "wallets", "", "", "ok"], ["permit", "permit", "", "", "ok"], ["connect", "exchange", "", "", "ok"], ["reveal", "accountSecret", "Farm 0", " · Telegram", "ok"], ["reveal", "walletKey", "Farm 0", " · EVM", "denied"]];
  var audFiller = Array.from({ length: LOG_WINDOW - AUD.length }, function (_, i) {
    var r = rng(9100 + i), k = AUD_KINDS[Math.floor(r() * AUD_KINDS.length)], n = String(1 + Math.floor(r() * 52)).padStart(2, "0");
    var vars = k[1] === "permit" ? { run: ["Helix Lend", "Nebula L2", "Kite DEX"][i % 3] + " · " + ["daily", "claim", "swap"][i % 3], limit: 10000 * (1 + (i % 9)) } : (k[1] === "exchange" ? { name: ["Binance", "Bybit", "KuCoin", "Gate"][i % 4] + " · main" } : (k[2] ? { name: k[2] + n + k[3] } : {}));
    return { id: "am" + i, iso: plus("2026-11-10T19:55:00Z", -(i + 1) * 53), action: k[0], obj: k[1], vars: vars, result: k[4], why: k[4] === "denied" ? "password" : "" };
  });
  O.data.auditEvents = { normal: AUD, many: AUD.concat(audFiller), manyTotal: AUD_MANY_TOTAL };
  O.data.logExport = { runsFile: "obsyd-run-log-2026-11-13.csv", auditFile: "obsyd-audit-2026-11-13.csv" };

  /* settings (module 9). DEMO ASSUMPTIONS (not in the vault): the auto-lock choices and the 15 min default, the app version, the backup
     file name and extension, request limits of the sources, which networks use their own RPC, the service names Alchemy / Helius (examples
     from ADR 0008). Everything else follows data that already exists: six networks and two own EVM networks (evmNetworks), Sui and OKX
     not answering (sources.downPartial), 52 profiles (stats), 6 of 8 exchanges connected. */
  /* the counts of "profiles" below add up to 42 of the 52 profiles; the other 10 have no proxy (checked in the review script, not shown on screen) */
  /* hosts, schemes and statuses of the first eight come from the profile list (D.profiles.normal); px8 is not used by any profile */
  var PX = [
    ["px1", "socks5", "198.51.100.24", 1080, "ok", 182, 6], ["px2", "socks5", "198.51.100.31", 1080, "ok", 240, 5], ["px3", "http", "203.0.113.8", 8080, "fail", 0, 3],
    ["px4", "socks5", "203.0.113.52", 1080, "ok", 310, 4], ["px5", "socks5", "198.51.100.77", 1080, "ok", 205, 5], ["px6", "socks5", "198.51.100.90", 1080, "unchecked", 0, 3],
    ["px7", "socks5", "203.0.113.12", 1080, "ok", 271, 4], ["px8", "https", "203.0.113.60", 443, "ok", 198, 0], ["px9", "http", "198.51.100.140", 3128, "ok", 226, 12]
  ];
  var pxRow = function (r) { return { id: r[0], scheme: r[1], host: r[2], port: r[3], status: r[4], ms: r[5], used: r[6] }; };
  var PX_LONG_HOST = ["residential-gateway-eu-central-1.proxy-provider.example", "rotating-mobile-pool-us-east-2.proxy-provider.example", "dedicated-datacenter-frankfurt-07.proxy-provider.example"];
  var pxNormal = PX.map(pxRow);
  var pxLong = pxNormal.map(function (p, i) { return i < 3 ? Object.assign({}, p, { host: PX_LONG_HOST[i], port: p.port }) : p; });
  var pxMany = Array.from({ length: 180 }, function (_, i) {
    var r = rng(9500 + i), st = ["ok", "ok", "ok", "ok", "fail", "unchecked"][i % 6], net = i % 2 ? "203.0.113." : "198.51.100.";
    return { id: "pxm" + i, scheme: ["socks5", "socks5", "http", "https"][i % 4], host: net + (1 + (i % 250)), port: [1080, 8080, 3128, 443][i % 4], status: st, ms: st === "ok" ? Math.round(120 + r() * 400) : 0, used: Math.round(r() * 3) };
  });
  O.data.proxyList = { normal: pxNormal, long: pxLong, many: pxMany };

  /* networks: [id, chain, name, rpc mode, rpc url, service, key set, status, ms]; the two own EVM networks come from evmNetworks */
  var NS = [
    ["ethereum", "evm", "Ethereum", "custom", "https://eth-mainnet.g.alchemy.example/v2", "Alchemy", true, "ok", 96],
    ["bitcoin", "bitcoin", "Bitcoin", "default", "", "", false, "ok", 143],
    ["solana", "solana", "Solana", "custom", "https://mainnet.helius-rpc.example", "Helius", true, "ok", 74],
    ["cosmos", "cosmos", "Cosmos Hub", "default", "", "", false, "ok", 210],
    ["ton", "ton", "TON", "default", "", "", false, "ok", 188],
    ["sui", "sui", "Sui", "default", "", "", false, "down", 0]
  ];
  var nsRow = function (r) { return { id: r[0], chain: r[1], name: r[2], mode: r[3], rpc: r[4], service: r[5], keySet: r[6], status: r[7], ms: r[8], own: false }; };
  var nsEvm = O.data.evmNetworks.map(function (n, i) { return { id: "evm" + n.chainId, chain: "evm", name: n.name, mode: "custom", rpc: "https://" + n.rpc, service: "", keySet: false, status: "ok", ms: [128, 141][i] || 150, own: true, chainId: n.chainId, symbol: n.symbol }; });
  var nsLong = NS.map(nsRow).map(function (n) {
    if (n.id === "ethereum") { return Object.assign({}, n, { rpc: "https://eth-mainnet.g.alchemy.example/v2/private-endpoint-for-farm-batches-eu-central-1-primary-region" }); }
    if (n.id === "solana") { return Object.assign({}, n, { rpc: "https://mainnet.helius-rpc.example/?cluster=mainnet-beta&region=eu-central-1&tier=dedicated-low-latency" }); }
    return n;
  }).concat(nsEvm.map(function (n, i) { return i === 0 ? Object.assign({}, n, { name: "Arbitrum One · private sequencer endpoint for farm batches, EU region", rpc: "https://rpc.arbitrum.example/private/sequencer/eu-central-1/farm-batches/v1" }) : n; }));
  O.data.networkSettings = { normal: NS.map(nsRow).concat(nsEvm), long: nsLong, revealSample: "alk-demo-7Hq2-Zr41-Vm8x-Pt03", checkMs: 118 };

  /* data sources: requests per minute used / allowed (demo). Sui is at its limit (429), OKX rejects the signature, as in the dashboard log tile. */
  var SRC_NET = { ethereum: [96, 41, 300], bitcoin: [143, 12, 30], solana: [74, 58, 100], cosmos: [210, 9, 30], ton: [188, 14, 30], sui: [0, 30, 30] };
  O.data.sourceStatus = {
    networks: NS.map(function (r) { var l = SRC_NET[r[0]]; return { id: r[0], chain: r[1], name: r[2], status: r[7], ms: l[0], used: l[1], limit: l[2], reason: r[7] === "down" ? "rate" : "" }; }),
    exchanges: O.data.exchanges.map(function (e) {
      var lim = { binance: [380, 1200], bybit: [96, 600], kucoin: [44, 300], gate: [31, 200], mexc: [22, 120], okx: [0, 600] }[e.id] || [0, 0];
      return { id: e.id, name: e.name, logo: e.logo, mono: e.mono || "", status: e.status === "off" ? "off" : e.status, ms: e.status === "ok" ? [142, 118, 205, 187, 231][["binance", "bybit", "kucoin", "gate", "mexc"].indexOf(e.id)] : 0, used: lim[0], limit: lim[1], reason: e.status === "down" ? "sign" : "" };
    }),
    rates: { status: "ok", ms: 88, used: 6, limit: 60, iso: NOW }
  };

  O.data.settings = {
    autolock: 15, autolockOptions: [5, 15, 30, 60, 120],
    version: "0.1.0",
    backupExport: { dir: "~/Documents", name: "obsyd-backup-2026-11-13", ext: ".obsyd" },
    licenses: [
      { id: "manrope", name: "Manrope", license: "SIL OFL 1.1" },
      { id: "jbmono", name: "JetBrains Mono", license: "SIL OFL 1.1" },
      { id: "web3icons", name: "@web3icons/core", license: "MIT" }
    ],
    monograms: ["MEXC", "BingX", "HTX"]
  };

  /* what goes with a profile when it is deleted (demo assumption, issue 7): every stored account holds one secret, a password or a token.
     Farm 014 matches the five accounts of its card (three passwords: Discord, email, GitHub; two tokens: X, Telegram). */
  var CASCADE = { farm014: [3, 2], farm007: [3, 1], farm022: [2, 1], farm031: [2, 2], farm009: [2, 1], farm040: [1, 1], farm018: [1, 1], farm051: [0, 0] };
  ["normal", "long", "many"].forEach(function (k) {
    O.data.profiles[k].forEach(function (p, i) {
      var c = CASCADE[p.id] || [1 + (i % 3), i % 3];
      p.passwords = c[0]; p.tokens = c[1]; p.accounts = c[0] + c[1];
    });
  });
  O.data.profileDetail.passwords = 3; O.data.profileDetail.tokens = 2;
})();
