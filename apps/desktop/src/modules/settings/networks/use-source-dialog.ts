import { useState } from "react";
import { useService } from "../../../core/services";
import type { NetworkSource } from "../../../core/settings-service";
import { useAlive } from "../../../ui/useAlive";
import { draftOf, edited, type SourceForm, type SourceStep, startForm } from "./source-form";

/** The field a refusal of the core points at; the rest read as «no reply». */
export type Invalid = "url" | "key" | null;

function invalidOf(error: unknown): Invalid | "fail" {
  const kind = (error as { kind?: string } | null)?.kind;
  if (kind === "BadUrl") return "url";
  if (kind === "KeyNoPlace" || kind === "KeyInvalid" || kind === "NoKey") return "key";
  return "fail";
}

/**
 * The dialog of a network's source (ST-02, S02): «Check and save» asks the core to check the draft; a source that
 * answered is kept by the core until «Save», and a changed field, «Cancel» or closing drops it (`forgetChecked`).
 */
export function useSourceDialog(props: {
  source: NetworkSource;
  start?: { step: SourceStep; replyMs: number } | undefined;
  onSaved: () => void;
  onClose: () => void;
}) {
  const settings = useService("settings");
  const alive = useAlive();
  const [form, setForm] = useState<SourceForm>(() => ({
    ...startForm(props.source),
    step: props.start?.step ?? "edit",
  }));
  const [replyMs, setReplyMs] = useState(props.start?.replyMs ?? 0);
  const [invalid, setInvalid] = useState<Invalid>(null);
  const forget = () => {
    if (form.step === "ok") void settings?.forgetChecked().catch(() => undefined);
  };
  const change = (patch: Partial<Omit<SourceForm, "step">>) => {
    forget();
    setInvalid(null);
    setForm((now) => edited(now, patch));
  };
  const check = async () => {
    if (!settings) return;
    setInvalid(null);
    setForm((now) => ({ ...now, step: "checking" }));
    try {
      const answer = await settings.checkSource(draftOf(props.source, form));
      if (!alive.current) return;
      setReplyMs(answer.replyMs);
      setForm((now) => ({ ...now, step: "ok" }));
    } catch (error) {
      if (!alive.current) return;
      const why = invalidOf(error);
      setInvalid(why === "fail" ? null : why);
      setForm((now) => ({ ...now, step: why === "fail" ? "fail" : "edit" }));
    }
  };
  const save = async () => {
    try {
      await settings?.saveChecked();
      if (alive.current) props.onSaved();
    } catch {
      if (alive.current) setForm((now) => ({ ...now, step: "fail" }));
    }
  };
  const close = () => {
    forget();
    props.onClose();
  };
  return { form, replyMs, invalid, change, check, save, close };
}
