// Unit test of the wallet CSV format (prototype/txdata.js): columns, the multi-line balances cell, floats, the key column.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, "../../prototype");
const win = { OBSYD: { screens: {}, overlays: {} } };
for (const f of ["format.js", "data.js", "txdata.js"]) { new Function("window", fs.readFileSync(path.join(root, f), "utf8"))(win); }
const O = win.OBSYD, T = O.tx, D = O.data;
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

// 4. the file: header in the author's order, RFC 4180 quoting of the multi-line cell, the key column only when asked
const text = T.csv([evm, sol], ["private_key", "address", "balances"], { keys: (w) => "KEY-" + w.id });
const rows = text.trimEnd().split("\n");
assert.equal(rows[0], "private_key,address,balances", "header order: private key, address, balances");
assert.ok(rows[1].startsWith("KEY-" + evm.id + "," + T.walletAddress(evm) + ',"' + nets[0].net), "the balances cell is quoted and starts with the first network");
assert.ok(text.includes('\n"Solana\n') === false && text.includes(',"Solana\nSOL '), "a Solana row has its own quoted cell");
const noKey = T.csv([evm], ["address", "balances"]);
assert.equal(noKey.split("\n")[0], "address,balances", "no key column unless asked");
assert.ok(!noKey.includes("KEY-"), "no key text without the column");
const extra = T.csv([evm], ["address", "balances", "label", "value_usd", "network", "profile"]);
assert.equal(extra.split("\n")[0], "address,balances,network,label,profile,value_usd", "optional columns follow in a fixed order");
assert.equal(T.csv([evm], ["address"], { keys: () => "SECRET" }).includes("SECRET"), false, "a key never leaks into a file that did not ask for it");
// a cell with a quote or a comma is escaped
assert.equal(T.csv([{ id: "x", chain: "evm", label: 'A "b", c', addr: "0xabc", usd: 100, profile: null }], ["label"]).split("\n")[1], '"A ""b"", c"', "quotes are doubled");
ok("file format");

// 5. profile rows: one row per profile, multi-line cells, the secret column only when asked
const prof = D.profiles.normal[0];
assert.equal(T.CSV_PROFILE_COLUMNS[0], "name");
const pc = T.profileCells(prof);
assert.equal(pc.name, prof.name);
assert.ok(pc.wallets.split("\n").length === prof.chains.length * 2, "wallets: a network line and an address line for each wallet of the profile");
assert.ok(pc.balances.split("\n").some((l) => /^[A-Za-z]+$/.test(l)) && /\w+ \d/.test(pc.balances), "balances: networks with TOKEN amount lines");
assert.ok(pc.accounts.split("\n").every((l) => l.includes(" ")), "accounts: service and login per line, no secrets");
const ptext = T.csvProfiles([prof, D.profiles.normal[1]], ["name", "wallets", "balances"]);
assert.equal(ptext.split("\n")[0], "name,wallets,balances", "header in the fixed order");
assert.ok(!ptext.includes("SECRET"));
const pkeys = T.csvProfiles([prof], ["name", "private_keys"], { keys: () => "evm\nSECRET" });
assert.ok(pkeys.split("\n")[0] === "name,private_keys" && pkeys.includes("SECRET"), "the key column carries what the core supplies, only when asked");
assert.equal(T.csvProfiles([prof], ["name"], { keys: () => "SECRET" }).includes("SECRET"), false, "keys never leak into a file that did not ask for them");
assert.ok(T.csvProfileFile.endsWith(".csv.obsyd") && T.csvFile.endsWith(".csv.obsyd"), "exports are encrypted files");
ok("profile rows");

console.log("csv tests passed");
