import type { ExportPeriod, ExportSet } from "../../core/bindings";
import { useT } from "../../core/i18n/I18nProvider";
import { SelectMenu } from "../SelectMenu";

/** The periods the reference offers (`lg.exp.p24|p7|p30|pall`); `all` is no period. */
const PERIODS: { value: ExportPeriod | "all"; key: string }[] = [
  { value: "day", key: "lg.exp.p24" },
  { value: "week", key: "lg.exp.p7" },
  { value: "month", key: "lg.exp.p30" },
  { value: "all", key: "lg.exp.pall" },
];

/** The period of a set with a time (L02, prototype exports.js `periodField`), under the scope of the set. */
export function ExportPeriodField(props: {
  set: ExportSet;
  period: ExportPeriod | null;
  onPeriod: (period: ExportPeriod | null) => void;
}) {
  const { t } = useT();
  return (
    <SelectMenu
      id={`xp-per-${props.set}`}
      label={t("lg.exp.period")}
      value={props.period ?? "all"}
      options={PERIODS.map((p) => ({ value: p.value, label: t(p.key) }))}
      onChange={(value) => props.onPeriod(value === "all" ? null : (value as ExportPeriod))}
    />
  );
}
