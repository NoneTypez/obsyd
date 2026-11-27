import { useT } from "../../../core/i18n/I18nProvider";
import { Banner } from "../../../ui/Banner";
import { cls } from "../../../ui/cls";
import { Meter } from "../../../ui/Meter";
import { TextField } from "../../../ui/TextField";
import { usdText } from "./money";
import styles from "./NewRun.module.css";
import {
  CEILING_USD,
  defaultLimits,
  type LimitIssue,
  type LimitsForm,
  parseUsd,
} from "./new-run-state";
import type { NewRunFlow } from "./use-new-run";

/** An empty meter with its amber end-stop: the run stops when the fill reaches it (prototype `rn__gauge`). */
function Gauge(props: { label: string; text: string }) {
  return (
    <div className={cls(styles.gauge)}>
      <Meter value={0} label={props.label} />
      <p>{props.text}</p>
    </div>
  );
}

interface LimitField {
  key: keyof LimitsForm;
  id: string;
  label: string;
  hint: string;
  gauge: string;
  /** The default of the limit, shown in an empty field. */
  placeholder: string;
}

function Limit(props: { field: LimitField; flow: NewRunFlow; error?: string; show: boolean }) {
  const { t } = useT();
  const { field, flow } = props;
  const issue: LimitIssue | undefined = flow.limits.issues[field.key];
  const ceiling = issue === "ceiling";
  return (
    <>
      <TextField
        id={field.id}
        label={field.label}
        mono
        value={flow.draft.limits[field.key]}
        placeholder={field.placeholder}
        hint={ceiling ? undefined : field.hint}
        error={issue === "required" ? t("rn.l.required") : ceiling ? props.error : undefined}
        invalid={issue !== undefined}
        onChange={(event) =>
          flow.set({ limits: { ...flow.draft.limits, [field.key]: event.target.value } })
        }
      />
      {props.show ? <Gauge label={field.label} text={field.gauge} /> : null}
    </>
  );
}

/** Step 3: the three limits a run cannot start without, each with the meter that will fill (ADR 0006). */
export function LimitsStep(props: { flow: NewRunFlow }) {
  const { t, lang } = useT();
  const { flow } = props;
  const form = flow.draft.limits;
  const spend = parseUsd(form.maxUsd);
  const money = (plain: string) => usdText(lang, plain);
  const ceiling = money(String(CEILING_USD));
  const defaults = defaultLimits(money);
  const fields: LimitField[] = [
    {
      key: "maxUsd",
      id: "run-max",
      label: t("rn.l.max"),
      hint: t("rn.l.max.hint"),
      gauge: t("rn.l.gauge.max", { value: money(typeof spend === "string" ? spend : "0") }),
      placeholder: defaults.maxUsd,
    },
    {
      key: "maxActions",
      id: "run-actions",
      label: t("rn.l.actions"),
      hint: t("rn.l.actions.hint"),
      gauge: t("rn.l.gauge.actions", { value: form.maxActions.trim() }),
      placeholder: defaults.maxActions,
    },
    {
      key: "hours",
      id: "run-hours",
      label: t("rn.l.time"),
      hint: t("rn.l.time.hint"),
      gauge: t("rn.l.gauge.time", { value: form.hours.trim() }),
      placeholder: defaults.hours,
    },
  ];
  const value = typeof spend === "string" ? money(spend) : form.maxUsd;
  const error = t("rn.l.error.ceiling", { value, ceiling });
  const show = flow.limits.input !== null;
  return (
    <>
      {flow.limits.missing ? <Banner tone="caution">{t("rn.l.error.empty")}</Banner> : null}
      <p className={cls(styles.muted, styles.narrow)}>
        {t("rn.l.intro")} {t("rn.l.ceiling", { limit: ceiling })}
      </p>
      <div className={cls(styles.narrow)}>
        {fields.map((field) => (
          <Limit key={field.key} field={field} flow={flow} error={error} show={show} />
        ))}
      </div>
    </>
  );
}
