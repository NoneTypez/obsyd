import { useId, useState } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import { useService } from "../../../../core/services";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";
import { proxyLabel } from "../../../../ui/proxy/proxy-form";
import { Radio, RadioGroup } from "../../../../ui/Radio";
import { useReadyHold } from "../../../../ui/ReadySignal";
import { Failed } from "../../dialogs/Failed";
import { useChange } from "../../dialogs/use-change";
import { useProxyList } from "../../dialogs/use-proxy-list";
import { ProxyStatus } from "../../parts";
import styles from "../Profile.module.css";

/**
 * «Proxy for this profile» (PR-09, P05): the proxies of the vault with their last check, the current one chosen
 * (the first without one); «Add a new proxy» opens «New proxy», «Use proxy» points the profile at the chosen one.
 */
export function ProxyPickDialog(props: {
  profileId: string;
  current: string | null;
  still: boolean;
  onClose: () => void;
  onNew: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const service = useService("proxies");
  const rows = useProxyList();
  useReadyHold(service !== undefined && rows === undefined);
  const [picked, setPicked] = useState<string>();
  const change = useChange();
  const known = (proxyId: string | null | undefined) => rows?.find((r) => r.id === proxyId)?.id;
  const chosen = known(picked) ?? known(props.current) ?? rows?.[0]?.id;
  const use = () => {
    if (!service || chosen === undefined) return;
    void change.run(() => service.assign(props.profileId, chosen), props.onDone);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={!props.still}
      icon="globe"
      title={t("pr.pick.title")}
      body=""
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="use"
          kind="primary"
          disabled={chosen === undefined}
          loading={change.status === "busy"}
          onClick={use}
        >
          {t("pr.pick.action")}
        </Button>,
      ]}
    >
      <RadioGroup
        name={`${id}-proxy`}
        label={t("pr.pick.title")}
        labelHidden
        value={chosen ?? ""}
        onChange={setPicked}
      >
        {(rows ?? []).map((row) => (
          <Radio
            key={row.id}
            value={row.id}
            label={proxyLabel(row)}
            mono
            aside={<ProxyStatus state={row.state} />}
          />
        ))}
      </RadioGroup>
      <div className={styles.pickNew}>
        <Button kind="ghost" icon="plus" onClick={props.onNew}>
          {t("pr.pick.new")}
        </Button>
      </div>
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
