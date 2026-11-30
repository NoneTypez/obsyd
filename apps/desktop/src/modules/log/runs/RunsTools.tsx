import { useT } from "../../../core/i18n/I18nProvider";
import type { LogFilters, LogLevel } from "../../../core/log-service";
import { cls } from "../../../ui/cls";
import { FilterMenu } from "../../../ui/FilterMenu";
import { Icon } from "../../../ui/Icon";
import { SearchField } from "../../../ui/SearchField";
import { Segmented } from "../../../ui/Segmented";
import styles from "../Log.module.css";
import { LEVEL_FILTERS, type LevelFilter, runName } from "./events-view";

const ALL = "";

/** A filter of the reference (`.lg__select`): a field-like button and a menu of choices, «all» first. */
function Choice(props: {
  label: string;
  all: string;
  value: string | null;
  options: { value: string; label: string }[];
  onChange: (value: string | null) => void;
}) {
  const chosen = props.options.find((option) => option.value === props.value)?.label ?? props.all;
  const trigger = (
    <button type="button" className={cls(styles.choice)} aria-label={props.label}>
      <span className={cls(styles.ellipsis)}>{chosen}</span>
      <Icon name="chevron-down" size="sm" />
    </button>
  );
  const options = [{ value: ALL, label: props.all }, ...props.options].map((option) => ({
    ...option,
    lead: null,
  }));
  return (
    <FilterMenu
      trigger={trigger}
      value={props.value ?? ALL}
      options={options}
      onChange={(value) => props.onChange(value === ALL ? null : value)}
    />
  );
}

/** Search, the level, the run and the step of the «Runs» tab (prototype `.lg__tools`). */
export function RunsTools(props: {
  query: string;
  onQuery: (query: string) => void;
  level: LogLevel | null;
  onLevel: (level: LogLevel | null) => void;
  run: string | null;
  onRun: (run: string | null) => void;
  step: string | null;
  onStep: (step: string | null) => void;
  filters: LogFilters | undefined;
}) {
  const { t } = useT();
  const levels = LEVEL_FILTERS.map((value) => ({ value, label: t(`lg.filter.${value}`) }));
  const runs = (props.filters?.runs ?? []).map((run) => ({
    value: run.id,
    label: runName(run, t),
  }));
  const steps = (props.filters?.steps ?? []).map((step) => ({ value: step, label: step }));
  return (
    <div className={cls(styles.tools)}>
      <SearchField label={t("lg.search")} value={props.query} onChange={props.onQuery} />
      <Segmented<LevelFilter>
        label={t("lg.filter.label")}
        value={props.level ?? "all"}
        options={levels}
        onChange={(value) => props.onLevel(value === "all" ? null : value)}
      />
      <Choice
        label={t("lg.select.run")}
        all={t("lg.all.runs")}
        value={props.run}
        options={runs}
        onChange={props.onRun}
      />
      <Choice
        label={t("lg.select.step")}
        all={t("lg.all.steps")}
        value={props.step}
        options={steps}
        onChange={props.onStep}
      />
    </div>
  );
}
