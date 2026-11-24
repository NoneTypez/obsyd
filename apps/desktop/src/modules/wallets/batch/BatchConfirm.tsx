import { useId, useState } from "react";
import type { BatchPreview } from "../../../core/batch-service";
import { formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { SumBox } from "../../../ui/Reveal";
import { TextField } from "../../../ui/TextField";
import styles from "./Batch.module.css";
import { confirmTitle } from "./batch-view";

export interface BatchConfirmProps {
  /** How many operations «Send» sends: the number to type. */
  count: number;
  preview: BatchPreview;
  /** The batch's limit in USD, as typed (`5000`). */
  limit: string;
  /** Operations the dry run says will fail (none on a resume). */
  failing: number;
  onSend: (typed: number) => void;
  onClose: () => void;
  autoFocus?: boolean;
}

/**
 * «Send 12 transactions?» (prototype overlay `batch-confirm`): the total, the gas and the limit, what the dry run
 * says will fail, and the number of operations typed exactly (ADR 0020) before «Send» opens.
 */
export function BatchConfirm(props: BatchConfirmProps) {
  const { t, lang } = useT();
  const id = useId();
  const [typed, setTyped] = useState("");
  const money = (usd: { raw: string; decimals: number }) =>
    formatUsdRaw(lang, usd.raw, usd.decimals, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const limit = formatUsdRaw(lang, props.limit.replace(/[^\d.]/g, "") || "0", 0, {
    maximumFractionDigits: 0,
  });
  const ok = props.count - props.failing;
  const matches = typed.trim() === String(props.count);
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && props.onClose()}
      icon="send"
      title={confirmTitle(t("wl.batch.confirm.title"), props.count)}
      body={t("wl.batch.confirm.body")}
      {...(props.autoFocus === false ? { autoFocus: false } : {})}
      footer={
        <>
          <Button kind="ghost" onClick={props.onClose}>
            {t("common.button.cancel")}
          </Button>
          <Button kind="primary" disabled={!matches} onClick={() => props.onSend(props.count)}>
            {t("wl.batch.confirm.action")}
          </Button>
        </>
      }
    >
      <div className={cls(styles.form)}>
        <SumBox
          rows={[
            { key: t("wl.batch.stat.total"), value: money(props.preview.totalUsd) },
            { key: t("wl.batch.stat.gas"), value: money(props.preview.feesUsd) },
            { key: t("wl.batch.limit.max"), value: limit },
          ]}
        />
        {props.failing > 0 ? (
          <p className={cls(styles.caution)}>
            <Icon name="alert" size="sm" />
            {t("wl.batch.confirm.fail", { ok, total: props.count, failed: props.failing })}
          </p>
        ) : null}
        <TextField
          id={`${id}-typed`}
          label={t("wl.batch.confirm.prompt")}
          mono
          inputMode="numeric"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
