import { useRef, useState } from "react";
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
 * The fields and «Cancel» stay on while the core checks (Z01): an answer to an older draft is forgotten at once.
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
  // Each check, change and close starts a new round; an answer of an older round is not the person's draft.
  const round = useRef(0);
  const drop = () => void settings?.forgetChecked().catch(() => undefined);
  const forget = () => {
    round.current++;
    if (form.step === "ok") drop();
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
    const mine = ++round.current;
    const current = () => alive.current && round.current === mine;
    try {
      const answer = await settings.checkSource(draftOf(props.source, form));
      if (!current()) return drop();
      setReplyMs(answer.replyMs);
      setForm((now) => ({ ...now, step: "ok" }));
    } catch (error) {
      if (!current()) return;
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
