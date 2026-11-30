import { describe, expect, it } from "vitest";
import { CATALOGS } from "../../core/i18n/catalog";
import { createTranslator } from "../../core/i18n/translator";
import { demoAudit } from "../../core/stub/audit-demo";
import { demoLog, demoLogSeq } from "../../core/stub/log-demo";
import { createStubExport } from "../../core/stub/stub-export";
import { actionText, objectText } from "./audit/audit-view";
import { messageOf, runName } from "./runs/events-view";

// The preview of the journal's sets in Russian (L02): the stub core gives the words the journal itself says for the
// same lines and records, as the real core does in the window's language.

const { t } = createTranslator("ru", CATALOGS, { strict: true });

async function preview(set: "run_events" | "audit") {
  const [answer] = await createStubExport("normal", "ru").preview({ sets: [{ set }] });
  return answer?.rows ?? [];
}

describe("the journal's export preview in Russian", () => {
  it("says the run lines as the «Runs» tab does", async () => {
    const lines = demoLog("normal");
    const rows = await preview("run_events");
    ["t0", "r1-10"].forEach((id, at) => {
      const line = lines.find((l) => l.seq === demoLogSeq("normal", id));
      if (!line) throw new Error(id);
      expect(rows[at]?.[4]).toBe(messageOf(line, t, "ru"));
      expect(rows[at]?.[1]).toBe(line.run ? runName(line.run, t) : "");
    });
  });

  it("names the audit records as the «Audit» tab does", async () => {
    const records = demoAudit("normal");
    const rows = await preview("audit");
    records.slice(0, 2).forEach((record, at) => {
      expect(rows[at]?.[1]).toBe(actionText(record.action, t));
      expect(rows[at]?.[2]).toBe(objectText(record.object, t, "ru"));
    });
  });
});
