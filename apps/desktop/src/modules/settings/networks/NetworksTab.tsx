import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { AddEvmDialog } from "../../../ui/evm/AddEvmDialog";
import { SettingsCard } from "../SettingsCard";
import { Lead, SettingsError, SettingsSkeleton } from "../SettingsParts";
import { KeyDialog } from "./KeyDialog";
import { NetworkTable } from "./NetworkTable";
import { SourceDialog } from "./SourceDialog";
import { type NetworksOpen, useNetworksTab } from "./use-networks-tab";

function Dialogs(props: { open: NetworksOpen; tab: ReturnType<typeof useNetworksTab> }) {
  const { open, tab } = props;
  const close = () => tab.setOpen(null);
  if (open === null) return null;
  if (open.kind === "evm") {
    return (
      <AddEvmDialog
        start={open.start}
        onClose={() => {
          close();
          tab.read.reload();
        }}
      />
    );
  }
  if (open.kind === "check") return null;
  const source = tab.sourceOf(open.network);
  if (!source) return null;
  if (open.kind === "key")
    return <KeyDialog source={source} start={open.shown} still={open.still} onClose={close} />;
  const start = open.step === "edit" && open.replyMs === 0 ? undefined : open;
  return (
    <SourceDialog
      source={source}
      start={start}
      onClose={close}
      onSaved={() => {
        close();
        tab.read.reload();
      }}
    />
  );
}

/** «Networks» (ST-02, S02): the source of each network, its service key and state; own RPC, keys, «Check». */
export function NetworksTab(props: { title: string }) {
  const { t } = useT();
  const tab = useNetworksTab();
  const { state } = tab.read;
  const tools =
    state.kind === "ready" ? (
      <Button kind="primary" icon="plus" onClick={() => tab.setOpen({ kind: "evm" })}>
        {t("st.net.addEvm")}
      </Button>
    ) : null;
  return (
    <SettingsCard title={props.title} tools={tools}>
      {state.kind === "loading" ? <SettingsSkeleton /> : null}
      {state.kind === "error" ? <SettingsError onRetry={tab.read.reload} /> : null}
      {state.kind === "ready" ? (
        <>
          <Lead text={t("st.net.lead")} />
          <NetworkTable
            sources={state.value.sources}
            details={state.value.details}
            actions={{
              onCheck: (source) => void tab.check(source),
              onEdit: (source) =>
                tab.setOpen({ kind: "source", network: source.network, step: "edit", replyMs: 0 }),
              onShowKey: (source) => tab.setOpen({ kind: "key", network: source.network }),
            }}
          />
          <Dialogs open={tab.open} tab={tab} />
        </>
      ) : null}
    </SettingsCard>
  );
}
