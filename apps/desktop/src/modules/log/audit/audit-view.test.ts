import { describe, expect, it } from "vitest";
import { CATALOGS } from "../../../core/i18n/catalog";
import { createTranslator } from "../../../core/i18n/translator";
import type { AuditObject } from "../../../core/log-service";
import { demoAudit } from "../../../core/stub/audit-demo";
import { actionText, objectText, resultPill, whyText } from "./audit-view";

const en = createTranslator("en", CATALOGS, { strict: true });
const ru = createTranslator("ru", CATALOGS, { strict: true });

describe("an audit record in the reference's words (L01)", () => {
  it("says every record of the reference as it does", () => {
    const rows = demoAudit("normal");
    const said = rows.map((row) => [
      actionText(row.action, en.t),
      objectText(row.object, en.t, "en"),
    ]);
    expect(said.slice(0, 4)).toEqual([
      ["Export", "Run log, CSV"],
      ["Run permission", "Helix Lend · daily, up to $300"],
      ["Secret reveal", "Wallet key: Farm 014 · EVM"],
      ["Secret reveal", "Wallet key: Farm 014 · EVM"],
    ]);
    expect(said[8]).toEqual(["Exchange connection", "OKX · main"]);
    expect(said[9]).toEqual(["Secret reveal", "Account secret: Farm 022 · Discord"]);
    expect(said[10]).toEqual(["Export", "Backup obsyd-backup-2026-11-10"]);
    expect(said[12]).toEqual(["Password change", "Vault"]);
    expect(objectText(rows[1]?.object as AuditObject, ru.t, "ru")).toBe(
      "Helix Lend · daily, до 300\u00a0$",
    );
  });

  it("names what the core could not name with its own words", () => {
    const pool: AuditObject = {
      kind: "walletKey",
      wallet: { profile: null, label: "", address: `0x${"ab".repeat(20)}`, chain: "evm" },
    };
    expect(objectText(pool, en.t, "en")).toBe("Wallet key: 0xabab…abab · EVM");
    expect(objectText({ kind: "walletKey", wallet: null }, en.t, "en")).toBe("Wallet key: —");
    expect(objectText({ kind: "export", set: "profiles" }, en.t, "en")).toBe("Profiles, CSV");
    expect(objectText({ kind: "exchange", exchange: "Gate", account: null }, en.t, "en")).toBe(
      "Gate",
    );
    const transfer: AuditObject = {
      kind: "permit",
      run: { kind: "transfer" },
      limit: { raw: "800", decimals: 0 },
    };
    expect(objectText(transfer, en.t, "en")).toBe("Send, up to $800");
    const old: AuditObject = { kind: "permit", run: { kind: "unknown" }, limit: null };
    expect(objectText(old, en.t, "en")).toBe("—, up to —");
    const other: AuditObject = {
      kind: "account",
      account: { profile: "Farm 1", service: "other" },
    };
    expect(objectText(other, en.t, "en")).toBe("Account secret: Farm 1 · Other");
  });

  it("gives each result a word and an icon and says why it was refused", () => {
    expect(resultPill("ok")).toEqual({ kind: "done", icon: "check" });
    expect(resultPill("denied")).toEqual({ kind: "stopped", icon: "alert" });
    expect(resultPill("failed")).toEqual({ kind: "failed", icon: "alert" });
    expect(whyText("unconfirmed", en.t)).toBe("Wrong password");
    expect(whyText("keyRefused", en.t)).toBe("The exchange rejected the API key");
    expect(whyText(null, en.t)).toBeNull();
  });
});
