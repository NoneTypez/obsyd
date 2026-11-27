# Plugin order: <name of the plugin>

Fill in every section, then give this folder to Claude with: "Write the plugin of this SPEC.md by
docs/PLUGINS.md". Write facts, not wishes; leave "none" where nothing applies. Never put a key, a seed phrase,
a password, a token or a real address of yours here: OBSYD gives the plugin what it needs at run time.

## 1. Goal
What the plugin does for one target, in one or two sentences, and why.

> Example: For each profile, check whether its EVM wallet is eligible for the Example Drop, and claim the drop
> when it is.

## 2. Steps
One row per step, in order. The step name is what the run log shows (`a-z`, `0-9`, `_`, at most 32, from a
letter). Say when a step is skipped and what makes it fail.

| # | Step name | What it does | Skipped when | Failed when |
|---|-----------|--------------|--------------|-------------|
| 1 | `first_step` | | | |

## 3. Sites and contracts
- Sites the plugin calls (host names, https only), and what each request is: method, path, what the reply
  looks like. Paste a sample reply if you have one (made-up values).
- Contracts the plugin calls: network (chain id), address, function and arguments. Only these can be signed.
- Messages the plugin signs to sign in to a site (EIP-191 text), if any.

## 4. Inputs and targets
- Who the plugin runs for: profiles, wallets of the pool, or both.
- Networks of the wallets it needs (EVM, Bitcoin, Solana, Cosmos, TON, Sui).
- Anything fixed the plugin needs to know (amounts, a referral code, a date): write the value here.

## 5. Accounts and wallets needed
- Profile accounts the steps use (Twitter, Discord, Telegram, GitHub, e-mail, phone, other) and what for.
- Exchange accounts, if a step reads a balance or the target's own deposit address.
- Does a step need the profile's browser (a page with a button, a captcha), or are plain requests enough?

## 6. Expected result and signs of an error
- What a good run of one target leaves behind (a transaction, a reply of the site, a page state).
- How to tell that a step went wrong (a status code, a text in the reply, a reverted transaction).
- What must never happen (for example: claim twice, sign without a check).

## 7. Limits
- Spend per run in USD (gas and fees), actions per target (signatures), the deadline of the run.
- Pauses between requests, and the site's own rate limits if you know them.
- Anything the plugin must stop on.
