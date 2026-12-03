import { useId } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { WalletsService } from "../../../../core/wallets-service";
import { Banner } from "../../../../ui/Banner";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";
import { SelectMenu } from "../../../../ui/SelectMenu";
import { TextField } from "../../../../ui/TextField";
import { type AddTokenStart, contractError, refusalOf } from "./add-token-state";
import styles from "./Tokens.module.css";
import { useAddToken } from "./use-add-token";

/**
 * «Add token by contract» (W11, ADR 0103): an EVM network and the contract; the core describes the token and keeps
 * it on the wallet. While the core asks the node the dialog cannot close; a success stays with its banner.
 */
export function AddTokenDialog(props: {
  service: WalletsService;
  walletId: string;
  start?: AddTokenStart | undefined;
  onAdded: () => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const flow = useAddToken(props.service, props.walletId, props.start, props.onAdded);
  const { phase, adding } = flow;
  const refused = phase.kind === "refused" ? phase.error : null;
  const fieldError = contractError(flow.fields.contract, refused);
  const banner = phase.kind === "refused" ? refusalOf(phase.error) : null;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !adding && props.onClose()}
      size="md"
      icon="plus"
      title={t("wl.tok.add")}
      body={t("wl.tok.add.text")}
      autoFocus={props.start === undefined}
      footer={
        <>
          <Button kind="ghost" onClick={props.onClose} disabled={adding}>
            {t(phase.kind === "added" ? "common.button.close" : "common.button.cancel")}
          </Button>
          <Button kind="primary" type="submit" form={id} disabled={!flow.ready} loading={adding}>
            {t("wl.tok.add.submit")}
          </Button>
        </>
      }
    >
      <form
        id={id}
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          flow.submit();
        }}
      >
        <SelectMenu
          id={`${id}-network`}
          label={t("wl.col.network")}
          value={flow.fields.network}
          options={flow.networks.map((n) => ({ value: n.network, label: n.name }))}
          onChange={(value) => flow.edit("network", value)}
          disabled={adding}
        />
        <TextField
          id={`${id}-contract`}
          label={t("wl.tok.add.contract")}
          mono
          placeholder="0x…"
          value={flow.fields.contract}
          onChange={(event) => flow.edit("contract", event.target.value)}
          error={fieldError ? t(fieldError) : undefined}
          disabled={adding}
        />
      </form>
      {banner ? <Banner tone="bad">{t(banner)}</Banner> : null}
      {phase.kind === "added" ? (
        <Banner tone="ok">{t("wl.tok.add.ok", { name: phase.name })}</Banner>
      ) : null}
    </Dialog>
  );
}
