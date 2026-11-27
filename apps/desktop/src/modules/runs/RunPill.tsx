import { useT } from "../../core/i18n/I18nProvider";
import type { RunState } from "../../core/runs-service";
import { Pill } from "../../ui/Pill";
import { statusPill } from "./runs-view";

/** The status of a run: a word and an icon, never colour alone. */
export function RunPill(props: { status: RunState }) {
  const { t } = useT();
  const pill = statusPill(props.status);
  return (
    <Pill kind={pill.kind} icon={pill.icon}>
      {t(pill.key)}
    </Pill>
  );
}
