import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { RunDetail } from "../../../core/runs-service";
import { Button } from "../../../ui/Button";
import type { IconName } from "../../../ui/Icon";
import { PageActions } from "../../../ui/PageHead";
import { type ActionId, actionsOf, countsOf } from "./run-view";
import type { RunActions } from "./use-run-actions";

const LOOK: Record<ActionId, { icon: IconName; key: string }> = {
  pause: { icon: "pause", key: "rn.btn.pause" },
  resume: { icon: "arrow-right", key: "rn.btn.resume" },
  retry: { icon: "refresh", key: "rn.btn.retry" },
  stop: { icon: "stop", key: "rn.btn.stop" },
  log: { icon: "log", key: "rn.btn.log" },
  new: { icon: "plus", key: "rn.btn.new" },
  again: { icon: "refresh", key: "rn.btn.retry" },
  rest: { icon: "arrow-right", key: "rn.btn.rest" },
};

/**
 * The buttons of the card in the shell head (prototype runs.js `runActions`). «Open in log» opens the journal on
 * this run's lines (L01); a retry or a rest with no targets of its kind is off.
 */
export function RunHead(props: { detail: RunDetail; actions: RunActions }) {
  const { t } = useT();
  const navigate = useNavigate();
  const { detail, actions } = props;
  const counts = countsOf(detail.targets);
  const onClick: Partial<Record<ActionId, () => void>> = {
    pause: () => void actions.control(),
    resume: () => void actions.control(),
    retry: () => actions.open("retry"),
    stop: () => actions.open("stop"),
    log: () => navigate("/log", { state: { run: detail.id } }),
    new: () => navigate("/runs/new"),
    again: () => actions.open("again"),
    rest: () => actions.open("rest"),
  };
  const off: Partial<Record<ActionId, boolean>> = {
    retry: counts.failed === 0,
    again: counts.failed === 0,
    rest: counts.queued + counts.stopped === 0,
    pause: actions.busy,
    resume: actions.busy,
  };
  return (
    <PageActions>
      {actionsOf(detail.status).map((action) => (
        <Button
          key={action.id}
          kind={action.kind ?? "default"}
          icon={LOOK[action.id].icon}
          disabled={off[action.id] ?? false}
          onClick={onClick[action.id]}
        >
          {t(LOOK[action.id].key)}
        </Button>
      ))}
    </PageActions>
  );
}
