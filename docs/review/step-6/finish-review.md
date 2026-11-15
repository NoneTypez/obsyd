# Step 6: final review

Reviewer: a fresh `impeccable-finish-reviewer` agent with no session context, judging about 45 screenshots (EN and RU, all modules) and six own renders at 1200x800 against the direction contract, PRODUCT.md and the confirmed decisions. Verdict: **ship after fixes** (eight material items, none a rebuild).

## Material fixes

| # | Finding | Result |
|---|---------|--------|
| 1 | Runs list (RU, 1200x800): the Started and Duration columns collide | Fixed: column widths rebalanced. `check.mjs` now flags a table cell whose content runs past, or is silently cut by, its own box (it reported 80 hits on the old widths) |
| 2 | Projects: the Tasks cell wraps to two lines on every row | Fixed: no wrapping in the cell |
| 3 | Run-card meters and the run-detail counters mix quantities | Partly: the card meter is the spend meter (the text under it says "$412 of $800 limit", the amber stop is the spend limit), so it already marks the right quantity. The limit meter label now says "Actions used, with retries" to separate it from "Actions done" |
| 4 | Selected table rows have no wash bleed | Not done: table changes were left out of the scope the owner chose. Open for the next pass |
| 5 | Irreversible and secret dialogs do not restate scope | Fixed: mass-sell confirmation shows the number of orders and the proceeds; withdrawal confirmation shows the source account and the fee; secret dialogs say whose secret it is |
| 6 | Rail counters contradict empty states | Fixed: the counter is zero on the empty, loading and error states of its own screen |
| 7 | Live-log step tag glued to the message | Fixed |
| 8 | Settings > Networks truncates the chain id at 1440 | Fixed: first column widened |

## Minor observations

Done: the batch confirmation says how many operations will fail; "Failed" is one word in RU for item statuses (the log level and the audit result keep their own word).

Not done, with reasons:

- Dashboard long RU wrapping and the run-name ellipsis hiding the plugin suffix: long-content edge cases, the full text is in the title.
- Wallet and profile rows with dead zones and 49 px rows: accepted density, a table decision.
- Run limits step has no amber end-stop preview: layout of an accepted module, no new feature.
- Profile-delete dialog does not count the stored passwords that go with the profile: deferred (needs the owner's decision on a typed confirmation).
- Secret timer bar is amber: kept as a caution state.
- RU terms: the word the reviewer called colloquial for a batch is the glossary term, so it stays. The top-wallets title and the backup wording come from earlier accepted modules and are not changed here.
- Header primaries differ between detail screens: a content difference, not a geometry one.

The reviewer could not corroborate the seed in the surface brief (`concept-seed --check-seed` is unknown on this machine); re-run it on the machine that rolled it.
