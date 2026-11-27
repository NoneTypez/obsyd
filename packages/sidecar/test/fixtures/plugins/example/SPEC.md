# Plugin order: Example Drop

The control example of PL06: written from this SPEC.md by docs/PLUGINS.md. Everything here is made up.

## 1. Goal
For each profile, check whether its EVM wallet is eligible for the fictional Example Drop, and claim the drop
when it is.

## 2. Steps

| # | Step name | What it does | Skipped when | Failed when |
|---|-----------|--------------|--------------|-------------|
| 1 | `eligibility` | Asks the drop's site whether the wallet is eligible | the target has no EVM wallet | the site does not answer or answers with an error |
| 2 | `claim` | Calls `claim()` of the drop contract from the wallet | the wallet is not eligible, or step 1 was not ok | OBSYD refuses the signature (the run then fails the target) |

## 3. Sites and contracts
- `GET https://api.example.org/drop/eligibility?address=<EVM address>` answers `200` with
  `{"eligible": true}` or `{"eligible": false}`.
- Ethereum (chain id 1), contract `0x000000000000000000000000000000000000e0a1`, function `claim()` without
  arguments and without value (call data `0x4e71d92d`).
- No messages to sign.

## 4. Inputs and targets
- Profiles; wallets of the pool too.
- EVM only.
- Nothing fixed.

## 5. Accounts and wallets needed
- No profile accounts, no exchange accounts, no browser.

## 6. Expected result and signs of an error
- An eligible wallet: one transaction to the drop contract; the log shows `eligibility ok`, `claim ok`.
- Not eligible: no transaction; `eligibility ok`, `claim skipped`.
- The site is silent: no transaction; `eligibility failed`, `claim skipped`.
- Never claim without a `true` from the site, never claim twice for one target.

## 7. Limits
- $5 per run, 1 action per target, 1 hour.
- No pause needed between targets.
