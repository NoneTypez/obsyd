import type { BatchDryRun, BatchPreview, BatchState } from "../../../core/batch-service";
import { formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { Banner } from "../../../ui/Banner";
import { cls } from "../../../ui/cls";
import { Meter } from "../../../ui/Meter";
import { Pill } from "../../../ui/Pill";
import styles from "./Batch.module.css";
import { PILLS, queueCounts, SKIP_KEYS, spentShare } from "./batch-view";
import { FailedPill, OpsTable } from "./OpsTable";

type Usd = { raw: string; decimals: number };

function useMoney() {
  const { lang } = useT();
  return (usd: Usd, whole = false) => {
    const round = whole && usd.raw.endsWith("0".repeat(usd.decimals));
    const digits = round
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    return formatUsdRaw(lang, usd.raw, usd.decimals, digits);
  };
}

function Stat(props: { label: string; value: string }) {
  return (
    <div className={cls(styles.stat)}>
      <span className={cls(styles.muted)}>{props.label}</span>
      <strong className={cls(styles.big)}>{props.value}</strong>
    </div>
  );
}

/** The operations, the totals, the recipients and the gas; the wallets left out and why. */
export function PreviewBody(props: { preview: BatchPreview }) {
  const { t } = useT();
  const money = useMoney();
  const { preview } = props;
  return (
    <>
      <div className={cls(styles.sum)}>
        <Stat label={t("wl.batch.stat.ops")} value={String(preview.ops.length)} />
        <Stat label={t("wl.batch.stat.total")} value={money(preview.totalUsd)} />
        <Stat label={t("wl.batch.stat.recipients")} value={String(preview.recipients)} />
        <Stat label={t("wl.batch.stat.gas")} value={money(preview.feesUsd)} />
      </div>
      <div className={cls(styles.cols)}>
        <OpsTable preview={preview} />
        <aside className={cls(styles.skipbox)}>
          <h2 className={cls(styles.title)}>{t("wl.batch.skipped")}</h2>
          <div className={cls(styles.rejects)}>
            {preview.skipped.map((skip) => (
              <div key={skip.label} className={cls(styles.reject)}>
                <b>{skip.label}</b>
                <span className={cls(styles.muted)}>
                  {t(SKIP_KEYS[skip.reason], { token: preview.asset })}
                </span>
              </div>
            ))}
          </div>
          <p className={cls(styles.note)}>{t("wl.batch.skipped.note")}</p>
        </aside>
      </div>
    </>
  );
}

/** «Dry run: N of M operations passed», and every operation simulated or failing with its reason. */
export function DryRunBody(props: { dry: BatchDryRun }) {
  const { t } = useT();
  const { preview, rows } = props.dry;
  const failed = rows.filter((row) => row.error !== null).length;
  const result = t("wl.batch.dry.result", { ok: rows.length - failed, total: rows.length });
  return (
    <>
      <Banner tone="ok" title={result}>
        {t("wl.batch.dry.note")}
      </Banner>
      <OpsTable
        preview={preview}
        status={(walletId) => {
          const error = rows.find((row) => row.walletId === walletId)?.error ?? null;
          if (error) return <FailedPill error={error} asset={preview.asset} />;
          return (
            <Pill kind="done" icon="check">
              {t("wl.batch.sim")}
            </Pill>
          );
        }}
      />
    </>
  );
}

/** The queue: how far it went, what it spent of its limit, and the status of every operation. */
export function QueueBody(props: { state: BatchState }) {
  const { t, plural } = useT();
  const money = useMoney();
  const { state } = props;
  const { done, failed, total } = queueCounts(state);
  const progress = t("wl.q.progress", { done, total });
  const ops = new Map(state.ops.map((op) => [op.walletId, op]));
  return (
    <>
      {state.phase === "partial" ? <Banner>{plural("wl.q.partial", failed)}</Banner> : null}
      {state.phase === "cancelled" || state.phase === "stopped" ? (
        <Banner icon="stop">{t("wl.q.cancelled")}</Banner>
      ) : null}
      {state.phase === "done" ? <Banner tone="ok">{t("wl.q.done")}</Banner> : null}
      <div className={cls(styles.strip)}>
        <div>
          <strong className={cls(styles.big)}>{progress}</strong>
          <div className={cls(styles.muted)}>
            {t("run.limit", {
              spent: money(state.spentUsd),
              limit: money(state.limitUsd, true),
            })}
          </div>
        </div>
        <Meter value={spentShare(state)} label={progress} />
      </div>
      <OpsTable
        preview={state.preview}
        status={(walletId) => {
          const op = ops.get(walletId);
          if (!op) return null;
          if (op.status === "failed")
            return <FailedPill error={op.error} asset={state.preview.asset} />;
          const pill = PILLS[op.status];
          return (
            <Pill {...(pill.kind ? { kind: pill.kind } : {})} icon={pill.icon}>
              {t(`wl.q.${op.status}`)}
            </Pill>
          );
        }}
      />
    </>
  );
}
