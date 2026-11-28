import { formatDuration, formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { RunDetail } from "../../../core/runs-service";
import { cls } from "../../../ui/cls";
import { Meter } from "../../../ui/Meter";
import { Pill } from "../../../ui/Pill";
import { RunPill } from "../RunPill";
import { usdShort } from "../runs-view";
import styles from "./RunCard.module.css";
import { countsOf, type LimitMeter, limitsOf, plannedOf } from "./run-view";

// prototype runs.js: done and failed always, the others only when some target is in them.
const ALWAYS = new Set(["done", "failed"]);
const ORDER = ["done", "failed", "running", "queued", "stopped"] as const;

/** The status, the targets by status and «Actions done N of M» (prototype `.rn__counts`). */
export function RunCounts(props: { detail: RunDetail }) {
  const { t, lang } = useT();
  const counts = countsOf(props.detail.targets);
  const planned = plannedOf(props.detail);
  return (
    <div className={cls(styles.counts)} data-testid="run-counts">
      <RunPill status={props.detail.status} />
      {ORDER.filter((key) => ALWAYS.has(key) || counts[key] > 0).map((key) => (
        <span
          key={key}
          className={cls(styles.count, key === "failed" && counts.failed > 0 && styles.bad)}
        >
          {t(`rn.r.count.${key}`)} <strong>{formatNumber(lang, counts[key])}</strong>
        </span>
      ))}
      <span className={cls(styles.count, styles.end)}>
        {t("rn.r.planned")}{" "}
        <strong>
          {t("rn.r.of", {
            value: formatNumber(lang, planned.done),
            limit: formatNumber(lang, planned.total),
          })}
        </strong>
      </span>
    </div>
  );
}

function Limit(props: { label: string; value: string; limit: string; meter: LimitMeter }) {
  const { t } = useT();
  return (
    <div className={cls(styles.limit)}>
      <div className={cls(styles.row)}>
        <span>{props.label}</span>
        <strong>
          {props.meter.full ? (
            <>
              <Pill kind="stopped" icon="alert">
                {t("rn.r.atLimit")}
              </Pill>{" "}
            </>
          ) : null}
          {t("rn.r.of", { value: props.value, limit: props.limit })}
        </strong>
      </div>
      <Meter value={props.meter.percent} label={props.label} full={props.meter.full} />
    </div>
  );
}

/** The three limits against what the run used: spent, actions with retries, time (prototype `.rn__limits`). */
export function RunLimits(props: { detail: RunDetail; now: number }) {
  const { t, lang } = useT();
  const { detail } = props;
  const [spend, actions, time] = limitsOf(detail, props.now);
  const minutes = (value: number | bigint) => formatDuration(t, Number(value));
  return (
    <div className={cls(styles.limits)}>
      <Limit
        label={t("rn.r.spent")}
        value={usdShort(lang, detail.spent)}
        limit={usdShort(lang, detail.limit)}
        meter={spend}
      />
      <Limit
        label={t("rn.r.actions")}
        value={formatNumber(lang, Number(actions.value))}
        limit={formatNumber(lang, Number(actions.limit))}
        meter={actions}
      />
      <Limit
        label={t("rn.r.time")}
        value={minutes(time.value)}
        limit={minutes(time.limit)}
        meter={time}
      />
    </div>
  );
}
