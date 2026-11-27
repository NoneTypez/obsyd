import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginRow, PluginsService } from "../../../core/plugins-service";
import { Button } from "../../../ui/Button";
import { PageActions } from "../../../ui/PageHead";
import { DeleteDialog, OffDialog } from "../dialogs/PluginDialogs";
import type { useCardActions } from "./use-card-actions";

/** «Disable» or «Enable» and the bin (prototype plugins.js card `actions`). */
export function HeadActions(props: { row: PluginRow; actions: ReturnType<typeof useCardActions> }) {
  const { t } = useT();
  const { actions } = props;
  return (
    <PageActions>
      {props.row.enabled ? (
        <Button icon="stop" onClick={actions.disable}>
          {t("pl.card.disable")}
        </Button>
      ) : (
        <Button kind="primary" icon="check" onClick={actions.enable}>
          {t("pl.card.enable")}
        </Button>
      )}
      <Button
        kind="ghost"
        iconOnly
        icon="trash"
        aria-label={t("pl.card.delete")}
        onClick={actions.remove}
      />
    </PageActions>
  );
}

/** The dialogs of the head: «Disable» reads the card again, a deletion leaves for the list. */
export function CardDialogs(props: {
  row: PluginRow;
  service: PluginsService | undefined;
  actions: ReturnType<typeof useCardActions>;
  onDone: () => void;
  onDeleted: () => void;
}) {
  const { dialog, close } = props.actions;
  if (!dialog) return null;
  const common = { row: props.row, service: props.service, still: dialog.still, onClose: close };
  if (dialog.kind === "off") {
    const done = () => {
      close();
      props.onDone();
    };
    return <OffDialog {...common} onDone={done} />;
  }
  return <DeleteDialog {...common} onDone={props.onDeleted} />;
}
