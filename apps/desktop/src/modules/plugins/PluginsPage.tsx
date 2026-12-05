import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import type { PluginRow } from "../../core/plugins-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { ExportButton, useExportStill } from "../../ui/export/ExportButton";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { useToasts } from "../../ui/Toasts";
import { DeleteDialog, OffDialog } from "./dialogs/PluginDialogs";
import { InstallDialog } from "./install/InstallDialog";
import type { RowActions } from "./PluginCells";
import styles from "./Plugins.module.css";
import { PluginsBody } from "./PluginsBody";
import { PluginTabs, PluginTools } from "./PluginsToolbar";
import { tabCount } from "./plugins-view";
import { usePluginsScreen } from "./use-plugins-screen";

type Screen = ReturnType<typeof usePluginsScreen>;

/** Turning on is at once with a toast; turning off asks first (prototype `sw`). */
function useRowActions(screen: Screen): RowActions {
  const { t } = useT();
  const navigate = useNavigate();
  const { show } = useToasts();
  const enable = async (row: PluginRow) => {
    try {
      await screen.service?.setEnabled(row.id, true);
      show({
        kind: "success",
        title: t("pl.toast.on.title", { name: row.name }),
        text: t("pl.toast.on.text"),
      });
    } finally {
      screen.reload();
    }
  };
  return {
    onOpen: (row) => navigate(`/plugins/${row.id}`),
    onToggle: (row, on) => (on ? void enable(row) : screen.open({ kind: "off", row })),
    onDelete: (row) => screen.open({ kind: "delete", row }),
    menuOpen: screen.preset?.menu,
  };
}

function Dialogs(props: { screen: Screen; onInstalled: (name: string, enabled: boolean) => void }) {
  const { screen } = props;
  const { dialog } = screen;
  if (!dialog) return null;
  const still = screen.preset !== undefined;
  const done = () => {
    screen.close();
    screen.reload();
  };
  if (dialog.kind === "install") {
    return (
      <InstallDialog
        service={screen.service}
        kind={dialog.install}
        start={dialog.start}
        onClose={screen.close}
        onInstalled={props.onInstalled}
      />
    );
  }
  const common = {
    row: dialog.row,
    service: screen.service,
    still,
    onClose: screen.close,
    onDone: done,
  };
  return dialog.kind === "off" ? <OffDialog {...common} /> : <DeleteDialog {...common} />;
}

/**
 * The plugins screen (PL-01, PL-03, PL-04, PL04): the installed plugins and the exchange adapters, each with its
 * version, short code hash and switch; install, enable, disable, delete. «Export CSV» (O02), the plugin card (PL05)
 * have no action until their tasks (Q55); «Install adapter» opens the wizard (E09).
 */
export function PluginsPage() {
  const { t } = useT();
  const { show } = useToasts();
  const screen = usePluginsScreen();
  const { load, tab } = screen;
  const actions = useRowActions(screen);
  useReadyHold(
    load.kind === "loading" && screen.service !== undefined && screen.dev?.state !== "loading",
  );
  // The adapters tab opens the same wizard in the adapter's words (E09).
  const install = () =>
    screen.open({ kind: "install", install: tab === "plugins" ? "plugin" : "adapter" });
  const onInstalled = (name: string, enabled: boolean) => {
    screen.close();
    screen.reload();
    const text = enabled ? "" : t("pl.toast.installed.text");
    show({ kind: "success", title: t("pl.toast.installed.title", { name }), text });
  };
  const any = tabCount(screen.all, tab) > 0;
  // The reference hides the tools only for no plugins and for a failed read.
  const bare = load.kind === "error" || (load.kind === "ready" && !any);
  // No number before the list is read (the reference shows its demo count there: Q97).
  const counts =
    load.kind === "ready"
      ? { plugins: tabCount(screen.all, "plugins"), adapters: tabCount(screen.all, "adapters") }
      : undefined;
  const tools =
    tab === "plugins" && !bare ? (
      <PluginTools
        query={screen.query}
        onQuery={screen.setQuery}
        filter={screen.filter}
        onFilter={screen.setFilter}
      />
    ) : null;
  return (
    <>
      <PageActions>
        <ExportButton
          start={{ sets: ["plugins"], focus: "plugins" }}
          still={useExportStill("plugins")}
        />
        <Button kind="primary" icon="plus" onClick={install}>
          {t(tab === "plugins" ? "pl.install" : "pl.installAdapter")}
        </Button>
      </PageActions>
      <section className={cls(styles.card)}>
        <PluginTabs tab={tab} counts={counts} onTab={screen.chooseTab} tools={tools}>
          <PluginsBody
            tab={tab}
            load={load}
            rows={screen.rows}
            any={any}
            actions={actions}
            onRetry={screen.retry}
            onInstall={install}
          />
        </PluginTabs>
      </section>
      <Dialogs screen={screen} onInstalled={onInstalled} />
    </>
  );
}
