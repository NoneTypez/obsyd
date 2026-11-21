import { useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { WalletRow, WalletsService } from "../../../core/wallets-service";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { chainOf } from "../../../ui/brand/chains";
import { Dialog } from "../../../ui/Dialog";
import { PasswordField } from "../../../ui/PasswordField";
import { useReadyHold } from "../../../ui/ReadySignal";
import { Drain, KeyBox, SumBox } from "../../../ui/Reveal";
import { Failed, nameOf } from "./ManageParts";
import { type KeyStart, useKeyReveal } from "./use-key-reveal";

const FORM = "key-reveal-form";

/** The wallet, the bar of the time left, the key and the warning. */
function ShownKey(props: { row: WalletRow; value: string; seconds: number }) {
  const { t } = useT();
  return (
    <>
      <SumBox
        rows={[
          { key: t("wl.col.label"), value: nameOf(props.row) },
          { key: t("wl.col.network"), value: chainOf(props.row.chain).label },
        ]}
      />
      <Drain seconds={props.seconds} />
      <KeyBox value={props.value} />
      <Banner>{t("wl.key.warning")}</Banner>
    </>
  );
}

/**
 * «Show key» (WL-07, W05): the master password again, then the key with its wallet, the time left and «Copy».
 * The key is dropped after 30 seconds, on the core's `RevealExpired` and on «Close» (ADR 0046).
 */
export function KeyDialog(props: {
  service: WalletsService | undefined;
  row: WalletRow;
  start?: KeyStart | undefined;
  /** A reference state keeps the focus off the field for the still shot. */
  still?: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const { step, submit } = useKeyReveal({
    service: props.service,
    walletId: props.row.id,
    start: props.start,
    onHidden: props.onClose,
  });
  const [password, setPassword] = useState("");
  useReadyHold(props.start !== undefined && step.kind !== "shown");
  const close = (
    <Button key="close" kind="ghost" onClick={props.onClose}>
      {step.kind === "shown" ? t("common.button.close") : t("common.button.cancel")}
    </Button>
  );
  const common = {
    open: true,
    onOpenChange: (open: boolean) => (open ? undefined : props.onClose()),
    autoFocus: props.still !== true,
    title: t("wl.key.title"),
  };
  if (step.kind === "shown") {
    const copy = (
      <Button
        key="copy"
        kind="primary"
        icon="copy"
        onClick={() => void navigator.clipboard?.writeText(step.value)}
      >
        {t("common.button.copy")}
      </Button>
    );
    return (
      <Dialog
        {...common}
        tone="danger"
        icon="key"
        body={t("wl.key.hide", { s: step.left })}
        footer={[close, copy]}
      >
        <ShownKey row={props.row} value={step.value} seconds={step.total} />
      </Dialog>
    );
  }
  const show = (
    <Button key="show" kind="primary" type="submit" form={FORM} loading={step.busy}>
      {t("wl.key.action")}
    </Button>
  );
  return (
    <Dialog {...common} icon="lock" body={t("wl.key.body")} footer={[close, show]}>
      <form
        id={FORM}
        onSubmit={(event) => {
          event.preventDefault();
          void submit(password);
        }}
      >
        <PasswordField
          id="key-reveal-password"
          label={t("access.unlock.field")}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={step.error === "password" ? t("access.unlock.error") : undefined}
        />
      </form>
      {step.error === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
