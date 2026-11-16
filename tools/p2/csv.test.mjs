// Unit test of the CSV exports (prototype/txdata.js, exportdata.js): plain open files, every data set, columns, quoting, secret columns, no leak.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, "../../prototype");
const win = { OBSYD: { screens: {}, overlays: {} } };
for (const f of ["format.js", "data.js", "txdata.js", "exportdata.js"]) { new Function("window", fs.readFileSync(path.join(root, f), "utf8"))(win); }
const O = win.OBSYD, T = O.tx, D = O.data, X = O.exp;
// the log cells come from screens/log.js; a stand-in is enough for the file format
O.logCells = { event: (e) => ({ time: e.iso, run: e.run || "", level: e.level, step: e.step || "", message: "m", item: e.item || "", attempt: "" }), audit: (a) => ({ time: a.iso, action: a.action, object: a.obj, result: a.result }) };
const STR = {}; new Function("window", fs.readFileSync(path.join(root, "strings.js"), "utf8"))(STR);
const ok = (m) => console.log("ok  " + m);
const evm = D.wallets.filter((w) => w.chain === "evm" && w.id !== "w0")[0], sol = D.wallets.filter((w) => w.chain === "solana")[0], btc = D.wallets.filter((w) => w.chain === "bitcoin")[0];

// 1. an EVM wallet lists several networks, each with its tokens
const nets = T.networkBalances(evm);
assert.ok(nets.length >= 3, "an EVM wallet is listed in several networks: " + nets.map((n) => n.net).join(", "));
assert.deepEqual(nets.map((n) => n.net).filter((n) => ["Ethereum", "BSC", "Arbitrum", "Optimism", "Base"].includes(n)), nets.map((n) => n.net), "only known EVM networks, in a fixed order");
assert.ok(nets.some((n) => n.net === "BSC" && n.tokens.some((x) => x.sym === "BNB")), "BNB sits on BSC");
assert.ok(nets.some((n) => n.net === "Arbitrum" && n.tokens.some((x) => x.sym === "ARB")), "ARB sits on Arbitrum");
assert.deepEqual(T.networkBalances(sol).map((n) => n.net), ["Solana"], "a Solana wallet has its own network");
assert.deepEqual(T.networkBalances(btc).map((n) => n.net), ["Bitcoin"]);
// the split keeps the total of a token (up to rounding)
const eth = D.wallets[0] && T.walletTokens(evm).filter((x) => x.sym === "ETH")[0].balance;
const ethSum = nets.reduce((s, n) => s + n.tokens.filter((x) => x.sym === "ETH").reduce((a, x) => a + x.amount, 0), 0);
assert.ok(Math.abs(ethSum - eth) < 1e-5, "ETH over the networks adds up to the wallet balance");
ok("balances by network");

// 2. floats: a dot, no grouping, no exponent, no trailing zeros
assert.equal(T.plain(312.45), "312.45"); assert.equal(T.plain(0.0000001), "0.0000001"); assert.equal(T.plain(1000), "1000"); assert.equal(T.plain(0), "0"); assert.equal(T.plain(1234567.5), "1234567.5");
for (const n of nets) for (const x of n.tokens) { assert.ok(/^\d+(\.\d+)?$/.test(T.plain(x.amount)), "a plain float: " + T.plain(x.amount)); }
ok("plain floats");

// 3. the cell: a network on its own line, then TOKEN amount lines
const cells = T.csvCells(evm);
const lines = cells.balances.split("\n");
assert.equal(lines[0], nets[0].net, "the first line is a network name");
assert.ok(/^[A-Z]+ \d+(\.\d+)?$/.test(lines[1]), "then a TOKEN amount line: " + lines[1]);
assert.equal(lines.filter((l) => !l.includes(" ")).length, nets.length, "one heading line per network");
ok("the balances cell");

// 4. the wallet file: header in the data set order, RFC 4180 quoting of the multi-line cell, the key column only when asked and supplied
const text = X.csv("wallets", [evm, sol], ["address", "balances", "private_key"], { secret: (id, col, w) => "KEY-" + w.id });
const rows = text.trimEnd().split("\n");
assert.equal(rows[0], "address,balances,private_key", "header order follows the data set");
assert.ok(rows[1].startsWith(T.walletAddress(evm) + ',"' + nets[0].net), "the balances cell is quoted and starts with the first network");
assert.ok(text.includes(',"Solana\nSOL '), "a Solana row has its own quoted cell");
assert.ok(text.includes("KEY-" + evm.id), "the secret column carries what the core supplies");
assert.equal(X.csv("wallets", [evm], ["address", "balances"]).split("\n")[0], "address,balances", "no key column unless asked");
assert.equal(X.csv("wallets", [evm], ["address"], { secret: () => "SECRET" }).includes("SECRET"), false, "a key never leaks into a file that did not ask for it");
assert.equal(X.csv("wallets", [evm], ["private_key"]).split("\n")[1], "", "a secret cell is empty unless the core supplies it");
assert.equal(X.csv("wallets", [{ id: "x", chain: "evm", label: 'A "b", c', addr: "0xabc", usd: 100, profile: null }], ["label"]).split("\n")[1], '"A ""b"", c"', "quotes are doubled");
ok("wallet file");

// 5. profile rows: one row per profile, multi-line cells, secret columns only when asked
const prof = D.profiles.normal[0];
const pc = T.profileCells(prof);
assert.equal(pc.name, prof.name);
assert.ok(pc.wallets.split("\n").length === prof.chains.length * 2, "wallets: a network line and an address line for each wallet of the profile");
assert.ok(pc.accounts.split("\n").every((l) => l.includes(" ")), "accounts: service and login per line, no secrets");
const prow = X.byId.profiles.cells(prof);
assert.ok(prow.proxy.startsWith("socks5://") && prow.proxy_login && prow.proxy_password === "", "proxy: address and login are open, the password is a secret column");
assert.ok(X.secretCols("profiles").join() === "proxy_password,account_secrets,private_keys", "profile secret columns: proxy password, account passwords and tokens, private keys");
const ptext = X.csv("profiles", [prof, D.profiles.normal[1]], ["name", "wallets", "balances"]);
assert.equal(ptext.split("\n")[0], "name,wallets,balances", "header in the data set order");
assert.equal(X.csv("profiles", [prof], ["name"], { secret: () => "SECRET" }).includes("SECRET"), false, "secrets never leak into a file that did not ask for them");
ok("profile rows");

// 6. every data set: unique columns, a cell for each column, no secret in the sample, a file the parser can read back
const parse = (txt) => { const out = []; let row = [], cell = "", q = false; for (let i = 0; i < txt.length; i++) { const ch = txt[i]; if (q) { if (ch === '"' && txt[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') { q = false; } else { cell += ch; } } else if (ch === '"') { q = true; } else if (ch === ",") { row.push(cell); cell = ""; } else if (ch === "\n") { row.push(cell); out.push(row); row = []; cell = ""; } else { cell += ch; } } return out; };
assert.equal(X.sets.length, 17, "seventeen data sets: all the information the app holds");
const everyCol = new Set();
for (const s of X.sets) {
  const keys = s.cols.map((c) => c.k);
  assert.equal(new Set(keys).size, keys.length, s.id + ": unique columns");
  const sm = X.sample(s.id, { state: "normal", sel: null });
  assert.ok(sm.rows.length >= 1, s.id + ": has sample rows");
  for (const r of sm.rows) for (const c of s.cols) { assert.ok(c.k in r, s.id + ": a cell for " + c.k); if (c.s) { assert.equal(r[c.k], "", s.id + "." + c.k + ": a secret is never in the interface data"); } }
  const list = s.rows({ state: "normal", sel: null }).list;
  const table = parse(X.csv(s.id, list, keys));
  assert.equal(table[0].join(), keys.join(), s.id + ": the full header");
  assert.ok(table.length === list.length + 1 && table.every((r) => r.length === keys.length), s.id + ": every row has every column (quoting round-trips)");
  assert.ok(s.file.endsWith(".csv") && !s.file.includes("obsyd."), s.id + ": an open .csv file name");
  for (const k of keys) everyCol.add(k);
  assert.ok(STR.STRINGS.en["ex2.ds." + s.id] && STR.STRINGS.ru["ex2.ds." + s.id] && STR.STRINGS.en["ex2.ds." + s.id + ".note"], s.id + ": named in EN and RU");
}
for (const k of everyCol) { assert.ok(STR.STRINGS.en["ex2.col." + k] && STR.STRINGS.ru["ex2.col." + k], "column label in EN and RU: " + k); }
ok("all data sets");

// 7. secret columns of the whole app: keys, passwords, tokens, API secrets, none of them open by default
const secretAll = X.sets.flatMap((s) => X.secretCols(s.id).map((k) => s.id + "." + k));
for (const k of ["wallets.private_key", "profiles.private_keys", "profiles.proxy_password", "profiles.account_secrets", "exchanges.api_key", "exchanges.api_secret", "exchanges.passphrase", "settings.service_api_key"]) { assert.ok(secretAll.includes(k), "a secret column: " + k); }
for (const s of X.sets) { for (const k of X.defaults(s.id)) { assert.ok(!X.secretCols(s.id).includes(k)); } }
ok("secret columns");

// 8. no encryption left in the sources
for (const f of ["txdata.js", "exportdata.js", "strings.js", "screens/exports.js"]) { assert.ok(!/csv\.obsyd/.test(fs.readFileSync(path.join(root, f), "utf8")), f + " has no .csv.obsyd"); }
ok("open files");

console.log("csv tests passed");
