# OBSYD plugins

The rules every plugin follows. A person fills in `SPEC.md` of the template, Claude (or anyone) writes the
plugin by these rules, `pnpm plugin:check` says `ok`, and the folder is added to the running app with
"Add plugin": no restart, no build. Decisions behind these rules: ADR 0080 (sandbox, package, SDK) and
ADR 0081 (template and check) in the OBSYD vault.

## 1. Start from the template

```sh
cp -R templates/plugin ~/plugins/my-plugin   # anywhere; the folder needs nothing from this repository
```

| Path | What it is | Installed |
|------|------------|-----------|
| `manifest.json` | what the plugin is and what it asks for (section 3) | yes |
| `src/index.ts` | the entry: one default function (section 4) | yes |
| `SPEC.md` | the order: what to do, filled in by a person | yes (it is a plain file) |
| `tsconfig.json` | type checking for your editor and `tsc`; Node never reads it | yes |
| `.sdk/` | a copy of the SDK types (`@obsyd/plugin-sdk`), found through `tsconfig.json` `paths` | **no**: hidden |

Type-check outside this repository with any TypeScript 5.8 or later: `npx tsc -p tsconfig.json`.
Write the code in `src/`; split it into as many files as you like.

## 2. The folder

- **Regular files only.** A symbolic link, a hard link, a device or a socket refuses the package.
- **Hidden files are skipped**: a name that starts with `.` (`.git`, `.DS_Store`, `.sdk`) is neither
  installed nor hashed.
- **Names**: every part of a path uses only `A-Z a-z 0-9 . _ -`. Two paths that differ only in case are
  refused (they are one file on macOS and Windows).
- **Size**: at most 2000 files and 20 MiB in all; `manifest.json` at most 64 KiB.
- **Dependencies** lie in the folder's own `node_modules` as plain JavaScript (Node strips no types there).
  OBSYD installs and builds nothing. Their code is counted and hashed but not read by the check: you answer
  for it, and the sandbox gives it nothing either.

## 3. `manifest.json`

Every field below; any other field refuses the package.

| Field | Rule |
|-------|------|
| `id` | 1 to 64 of `a-z`, `0-9`, `-`, starting with a letter or a digit. The same `id` again is an update: running runs finish on the old version. |
| `name` | optional, 1 to 64 characters; the screens show `id` without it. |
| `version` | Semantic Versioning 2.0.0: `1.0.0`, `2.0.0-rc.1`. |
| `description` | 1 to 200 characters, one sentence. |
| `entry` | the file Node starts: a relative path with `/`, inside the folder, `.ts`, `.mts`, `.js` or `.mjs`. |
| `kind` | `task`, or `adapter` for an own exchange adapter (section 11). |
| `sdk` | `1`, the level of `ctx` this document describes. |
| `requests` | what the code asks for, each at most once; the install dialog shows them and the person confirms: `network`, `browser`, `signing`, `exchange`. An empty list leaves `ctx.log`, `ctx.account` and `ctx.target`. |
| `hosts` | required with `network` or `browser`, forbidden without both: the only hosts `ctx.http` reaches and a browser page may go to, over https. `api.example.org` is that host; `*.example.org` its subdomains, not the host itself. Lower case, no scheme, port or path; a bare `*` is refused. |
| `contracts` | optional: by network `evm:<chain id>`, the contracts the plugin signs calls to. The run permission offers them as its allow list; nothing outside it is signed. Addresses are `0x` and 40 hex digits; mixed case must be EIP-55. |
| `steps` | optional: the step names `ctx.log.step` writes, `a-z`, `0-9`, `_`, at most 32, starting with a letter. A step outside this list is refused. |
| `exchange` | required with `kind: "adapter"`, forbidden with `task`: the exchange, its reads and how it signs (section 11). |

## 4. `run(ctx)`

```ts
import type { PluginContext } from "@obsyd/plugin-sdk";

export default async function run(ctx: PluginContext): Promise<void> {
  await ctx.log.step("first_step", "ok");
}
```

- **Import the SDK with `import type` only.** Node erases type imports; the SDK has no code and is not there
  when the plugin runs. `import { type X }` leaves an empty import behind and fails: use `import type { X }`.
- **One call per target.** A run has targets: profiles, or wallets of the pool. Each target gets a fresh Node
  process; nothing in memory reaches another target, and nothing is kept between runs.
- **Resolve to finish the target, throw to fail it.** A thrown error or a rejected promise fails this target
  only; the run goes on with the next one.
- **`ctx.mode`** is `dry` in the trial before a run and `live` in the run. The trial runs every target the run
  would, with no key: reads are real (`ctx.chain`, exchange balances, a GET or HEAD through `ctx.http`, with an
  account's token too), `ctx.sign.evm` builds the transaction, has the core estimate it by the run's rules (allow list,
  network, price) and returns `{ hash: null, simulated: true }` — nothing is signed or sent. In `dry`,
  `ctx.sign.evmMessage` and any other HTTP method are refused with `notAllowed`, and `ctx.log.step` is checked but
  not logged. No browser starts in `dry`: each `ctx.browser` call is judged as in a run (a page on a host of
  `hosts`, the selector, the account) and answers as if done — `text` is empty, `waitFor` and `play` end at once,
  nothing is typed. Check `ctx.mode` before a sign-in or a write, and keep each step working without the one before it
  (an `approve` of the trial is never mined, so a swap after it may not estimate).
- **`ctx.signal`** aborts when the run is stopped, paused or reaches its deadline; pending calls then fail
  with `stopped`, and a process that does not end within 5 seconds is killed. Stop at once. The abort may come
  before you listen: check `ctx.signal.aborted` before you add a listener. A paused target starts again from the
  beginning after the resume (if it was not given a signature yet), so make each step safe to repeat.
- **TypeScript as Node runs it**: only syntax Node can strip. No `enum`, no `namespace`, no parameter
  properties; relative imports name their extension (`./steps.ts`).

## 5. What `ctx` gives

| Call | Needs | What it does |
|------|-------|--------------|
| `ctx.target` | — | the target: `kind`, `profile` (`id`, `name`) or `null`, `wallets` (`network`, public `address`). |
| `ctx.account.list()` | — | the profile's accounts: `service` and `login`, never a password or token. |
| `ctx.log.step(step, result)` | — | one line of the run log: a step of `steps` and `ok`, `failed` or `skipped`. |
| `ctx.http.fetch(request)` | `network` | https to `hosts` only, through the profile's proxy (directly without one; a broken proxy fails the call, never a direct retry). Body and reply text at most 512 KiB, time-out at most 60 s (30 s default). `auth: { account, login? }` puts the token of the target's account of that service into `Authorization`, only for the service's own hosts in the core's table (`discord` → `discord.com`, the token as it is; `github` → `api.github.com`, `Bearer`); any other host is `hostNotAllowed`, a missing account or token `missing`, several accounts without `login` `invalid`. The plugin never sees the token: it may not set `Authorization` itself then, and a reply that carries the token back fails with `invalid`. |
| `ctx.chain.evm.call / balance / receipt` | `network` | EVM reads through OBSYD's sources. Amounts are exact decimal text of the smallest unit. |
| `ctx.sign.evm(transaction)` | `signing` | asks the core to sign and send one EVM transaction from the target's wallet: `chainId`, `to`, `value?`, `data?`. The core picks nonce and fees and refuses anything outside the run's network, allow list and limits. One signature is one action of the run. |
| `ctx.sign.evmMessage(text)` | `signing` | an EIP-191 (`personal_sign`) signature by the target's EVM wallet for a site's sign-in: 1 to 2048 bytes of UTF-8 text without control characters (tab and line breaks are fine), one action of the run at no cost; returns `{ signature }` (`0x`, r, s, v 27/28). The core always signs the prefixed text, so a raw hash or typed data (EIP-712) is never signed. |
| `ctx.browser.open()` | `browser` | a tab of the target profile's own browser (its cookies and sessions stay between runs), at most four per target; a wallet of the pool has no browser (`missing`). The browser is the system's Google Chrome (Microsoft Edge on Windows without Chrome; neither: `missing`), without a window, and every connection goes through the profile's proxy — never around it (`proxy`). A tab has `goto(url)` (https to `hosts`, at most 60 s), `click`, `fill(selector, text)` (at most 4 KiB), `text(selector)` (visible text, at most 4 KiB; a field's value is not its text), `waitFor(selector, timeoutMs?)` (30 s default, 60 s at most), `play(selector, seconds)` (a video or audio element played muted for 1–600 s within the run's time; one that does not play is `network`) and `close()`. A selector is CSS of the page's main frame, at most 512 characters, the first match; other Playwright engines and `>>` are `invalid`. A tab acts only while its page stays on a host of `hosts` (a redirect elsewhere is `hostNotAllowed`). `fillAccount(selector, service, field, login?)`: the host types the login or the password of the target's account of that service (`login` chooses among several). A password goes only into an `<input type="password">` (else `invalid`) of a page whose host the core's table names for the service — `twitter` → `x.com`, `twitter.com`; `telegram` → `web.telegram.org`; any other host or service (`email`, `phone`, `other`) is `hostNotAllowed`. The plugin never sees it, and there is no call to read a page's HTML, a field's value, a screenshot or the page's URL. |
| `ctx.exchange.balances(exchange)` | `exchange` | spot balances of the exchange's main account (`asset`, `free`, `locked`, exact text; empty assets left out), read with its key in the core — reads only. `missing` when the exchange is not connected. |
| `ctx.exchange.depositAddress(exchange, network)` | `exchange` | `network` is a network key (`evm:1`, `evm:56`, `bitcoin`, `solana`, `cosmos`, `ton`, `sui`). The address the target's own wallet of that network has on the exchange as OBSYD keeps it (the main account's first), or `null`: none stored, an address with a memo, no wallet of that network. The exchange is never asked here, so an address several wallets share is never given. |

`console.*` writes only to a short log in memory while the app runs; it never reaches the run log.

Exchange orders and withdrawals are no plugin calls at all. A `ctx.sign.evm` with `data` is a contract call: `to` must be a contract the
person allowed for the run, its `value` counts into the run's spend, and token moves inside it (`transfer` and
`approve` to an address outside the allow list, `transferFrom`, `increaseAllowance`, `setApprovalForAll`,
`permit`, `safeTransferFrom`, `safeBatchTransferFrom`) are refused.

## 6. What a plugin cannot do

Read files outside its folder or write any; open sockets, resolve names, `fetch`, listen; start processes,
workers, addons, WASI or the inspector; `eval` or `new Function`; send signals; read the environment; see a
private key, seed phrase, exchange API secret, password, token or proxy password; choose another target or
run; sign outside the run's network, allow list and limits, after it stopped, typed data, or for another
network than EVM; place exchange orders or withdraw (those go through the exchange screens with their own
confirmation); talk to the core; keep state between targets or runs.

The sandbox enforces this: Node's permission model with read access to the loader and the plugin's
installed folder only, no code from strings, a 256 MiB heap and an empty environment, plus a loader that
removes `process.kill` and the like before the plugin's code runs.

## 7. Errors and limits

A refused or failed `ctx` call rejects with an error whose `code` is one of:

| `code` | Meaning | What to do |
|--------|---------|------------|
| `notRequested` | the manifest does not request this capability | add it to `requests` |
| `hostNotAllowed` | a host outside `hosts`, or not https; with `auth` or a typed password, a host that is not the service's own; a browser tab whose page left `hosts` | add the host, use https; send a token or a password only to its service |
| `notAllowed` | a contract or recipient outside the run's allow list, another network, or an exchange key the exchange refused | list it in `contracts` |
| `limit` | the run's spend, action or time limit is reached; the run stops | rethrow: do not retry |
| `stopped` | the run was stopped or paused | rethrow: do not retry |
| `missing` | the target has no wallet of that network, no such account, token or password, the exchange is not connected; no browser (a wallet of the pool, or neither Chrome nor Edge installed) | log the step `skipped` |
| `proxy` | the profile's proxy does not answer; nothing was sent | log the step `failed` |
| `network` | the node, site or exchange did not answer or answered with an error | log the step `failed` |
| `invalid` | a field, a size or a time-out out of its bounds | a bug in the plugin |

Limits are the run's, set by the person in the run permission: spend in USD (gas and fees, worst case until
the receipt), actions (signatures), deadline. A plugin cannot raise them. Plan steps so that a `limit` or
`stopped` in the middle leaves nothing half done that a retry would repeat: a retry is a new run of the
failed targets only, and a target whose signature was given is never repeated.

## 8. Secrets

A plugin never holds a secret, so it can never leak one. Keys, seed phrases, exchange secrets, passwords,
tokens and proxy passwords stay in the core; the host puts an account's token into a request or types a
password into a page for the plugin. The browser's cookies and sessions are kept in the profile's folder on this
computer and are not encrypted by OBSYD (the disk's own encryption covers them); deleting the profile deletes them.
Never write a secret, a real address or real personal data into the
plugin, its `SPEC.md`, its tests or its log steps.

## 9. Check, hash, install

```sh
pnpm plugin:check ~/plugins/my-plugin
```

It runs the same check as "Add plugin" and prints `ok`, the id, the version and the **code hash**, or every
problem with its file and line (exit code 1). Besides the rules of sections 2 and 3, it reads the code of the
plugin (outside `node_modules`) as Node will run it, after stripping the types, and refuses:

- imports of built-in modules other than `assert`, `buffer`, `crypto`, `events`, `path`, `querystring`,
  `string_decoder`, `timers`, `url`, `util` (and their subpaths `assert/strict`, `path/posix`,
  `timers/promises`, `util/types`): so `fs`, `net`, `child_process`, `http`, `os`, `vm`, `worker_threads`,
  `module`, … are refused;
- imports outside the folder, of a file that is not there, of a package missing from `node_modules`, of a URL,
  a value import of the SDK, and `import()` of a computed name;
- the globals `process` (so `process.env`), `require`, `fetch`, `WebSocket`, `XMLHttpRequest`,
  `EventSource`, `eval`, also through `globalThis`. A local name like these is refused too: rename it.

The check catches mistakes before the install; it is not the boundary. The sandbox is.

The code hash is the SHA-256 of the `shasum -a 256` lines of the files, hidden ones left out, in byte order
of their paths. The author gets the same value with:

```sh
cd ~/plugins/my-plugin && find . -type f ! -path '*/.*' | sed 's|^\./||' | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256
```

"Add plugin" shows the hash; compare it whole (64 digits) with the one you computed. The app installs a
read-only copy of the checked bytes and keeps the plugin off until the person turns it on. Installing the same
`id` again is an update: a run that already started finishes with the version it started with (its files are
hashed again before each target), new runs take the new one, and the old copy goes once no run holds it.

## 10. Example

`packages/sidecar/test/fixtures/plugins/example` is the control example: a filled `SPEC.md` with two steps
(`eligibility` asks a site, `claim` signs a call to a contract of `contracts` when the wallet is eligible),
its manifest and its code. Its test runs it in the sandbox on the real Node.

```ts
import type { PluginCallError, PluginContext } from "@obsyd/plugin-sdk";
import { CLAIM_CALL, DROP, eligibilityUrl, isEligible } from "./drop.ts";

export default async function run(ctx: PluginContext): Promise<void> {
  const wallet = ctx.target.wallets.find((candidate) => candidate.network === "evm");
  if (wallet === undefined) {
    await ctx.log.step("eligibility", "skipped");
    await ctx.log.step("claim", "skipped");
    return;
  }
  const eligible = await eligibility(ctx, wallet.address); // null when the site did not answer
  await ctx.log.step("eligibility", eligible === null ? "failed" : "ok");
  if (eligible === true) await claim(ctx); // ctx.sign.evm({ chainId: 1, to: DROP.contract, data: CLAIM_CALL })
  else await ctx.log.step("claim", "skipped");
}
```

## 11. An own exchange adapter

An adapter connects an exchange OBSYD does not list (E09, ADR 0091). It is a plugin of `kind: "adapter"`. It never sees the API key or the secret: its manifest describes how the exchange signs a request, and the core signs every request by that description.

The manifest of an adapter:
- requests `network` and `exchange` and nothing else;
- names exactly one host in `hosts`, the exchange's API (no `*.`);
- has no `contracts` or `steps`;
- has an `exchange` block:

```json
"exchange": {
  "name": "Acme",
  "reads": [{ "method": "GET", "path": "/api/v1/key" }, { "method": "GET", "path": "/api/v1/balance" }],
  "signing": {
    "algorithm": "hmac-sha256",
    "encoding": "hex",
    "timestamp": { "unit": "ms", "in": "header:X-TS" },
    "apiKey": "header:X-KEY",
    "signature": "header:X-SIGN",
    "prehash": ["timestamp", "method", "path", "query"],
    "separator": ""
  }
}
```

The fields of the `exchange` block:
- `reads`: 1 to 16 GET reads by their exact path. Nothing else is ever signed: no POST, no orders, no withdrawals, no transfers in v1.
- `algorithm`: `hmac-sha256` or `hmac-sha512`.
- `encoding`: `hex` (lower case) or `base64`.
- `timestamp.unit`: `ms` or `s`.
- `timestamp.in`, `apiKey`, `signature`: `header:<Name>` or `query:<name>`, each a different place.
- `prehash`: the parts the core joins with `separator` (at most 8 printable characters) and signs:
  - `timestamp`;
  - `method` (`GET`);
  - `path`;
  - `query` (the adapter's parameters in its order, then the time and the key if they go into the query; never the signature);
  - `apiKey`.
- The query is percent-encoded by RFC 3986 (only `A-Z a-z 0-9 - _ . ~` stay as they are).
- A signature in the query comes last.

The entry's default export answers one operation (`AdapterRun` of `@obsyd/plugin-sdk`):

```ts
import type { AdapterContext, KeyRights } from "@obsyd/plugin-sdk";

export default async function run(ctx: AdapterContext): Promise<KeyRights> {
  const reply = await ctx.exchange.request({ method: "GET", path: "/api/v1/key", query: [["scope", "spot"]] });
  if (reply.status !== 200) throw new Error(`the exchange answered ${reply.status}`);
  const rights = JSON.parse(reply.body);
  return { read: rights.read === true, spot: rights.spot ?? null, withdraw: rights.withdraw ?? null };
}
```

How the adapter is run:
- `ctx.operation` is `checkKey`, which answers `KeyRights`, or `balances`, which answers `AdapterBalance[]`. A thrown error reads as a refused key; a failed request (`network`) reads as an exchange that does not answer.
- `balances` runs with every balance refresh, once per account of the adapter's exchange. It answers at most 1000 assets, each `{ asset, free, locked }` and nothing else: the symbol is 1 to 16 letters and digits, an amount is digits with at most one point (no sign, no exponent). Any other answer is a failed read: the account keeps its last balances and the exchange reads «not responding», as does a switched-off adapter.
- `ctx.exchange.request` takes the adapter's own query parameters only. A parameter with the name of the time, the key or the signature is refused.
- An operation has a minute.
- An exchange account of an adapter is `adapter:<id>`. Its keys are checked through the adapter when it is connected, and a passed check marks the adapter tested.
- Give an adapter a key with the read right only.

The control adapter of the tests is `packages/sidecar/test/fixtures/plugins/adapter-sample`.
