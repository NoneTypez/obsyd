import type {
  DepositAddressList,
  DepositRow,
  DepositsService,
} from "../../../../core/deposits-service";
import { useT } from "../../../../core/i18n/I18nProvider";
import { Button } from "../../../../ui/Button";
import { chainOf } from "../../../../ui/brand/chains";
import { cls } from "../../../../ui/cls";
import { Dialog } from "../../../../ui/Dialog";
import { SelectMenu } from "../../../../ui/SelectMenu";
import { TextField } from "../../../../ui/TextField";
import styles from "./Addresses.module.css";
import { type AddressForm, networksFor } from "./address-form";
import { type AddressPreset, useAddressDialog } from "./use-address-dialog";

/** The wallet, the account, the network with the memo beside it, the address with the core's refusal. */
function Fields(props: {
  list: DepositAddressList;
  form: AddressForm;
  error: string | undefined;
  onWallet: (walletId: string) => void;
  onChange: (next: Partial<AddressForm>) => void;
}) {
  const { t } = useT();
  const { list, form, onChange } = props;
  const wallets = list.wallets.map((w) => ({ value: w.id, label: w.label || w.address }));
  const accounts = list.accounts.map((a) => ({ value: a.id, label: a.label }));
  const networks = networksFor(list, form.walletId).map((n) => ({
    value: n.key,
    label: `${chainOf(n.family).label} · ${n.name}`,
  }));
  return (
    <div className={cls(styles.form)}>
      <SelectMenu
        id="ae-wallet"
        label={t("ex.ae.wallet")}
        value={form.walletId}
        options={wallets}
        onChange={props.onWallet}
      />
      <SelectMenu
        id="ae-account"
        label={t("ex.ae.account")}
        value={form.accountId}
        options={accounts}
        onChange={(accountId) => onChange({ accountId })}
      />
      <div className={cls(styles.pair)}>
        <SelectMenu
          id="ae-network"
          label={t("ex.ae.network")}
          value={form.network}
          options={networks}
          onChange={(network) => onChange({ network })}
        />
        <TextField
          id="ae-memo"
          label={t("ex.ae.memo")}
          hint={t("ex.ae.memoHint")}
          mono
          value={form.memo}
          onChange={(event) => onChange({ memo: event.target.value })}
        />
      </div>
      <TextField
        id="ae-address"
        label={t("ex.ae.address")}
        mono
        error={props.error}
        value={form.address}
        onChange={(event) => onChange({ address: event.target.value })}
      />
    </div>
  );
}

/**
 * «Set address» / «Change address» (EX-04): the wallet, the account of the exchange, the network of the wallet,
 * a memo where the network needs one and the address. The core checks the address and refuses one that belongs to
 * another wallet; a shared address is never used.
 */
export function AddressDialog(props: {
  service: DepositsService | undefined;
  exchange: string;
  list: DepositAddressList;
  row?: DepositRow | undefined;
  preset?: AddressPreset | undefined;
  still?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useT();
  const saved = () => {
    props.onSaved();
    props.onClose();
  };
  const flow = useAddressDialog({ ...props, onSaved: saved });
  const error = flow.refusal ? t(flow.refusal.key, flow.refusal.vars) : undefined;
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      size="md"
      icon="link"
      title={t("ex.ae.title")}
      body={t("ex.ae.lead")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="save"
          kind="primary"
          disabled={!flow.canSave}
          loading={flow.busy}
          onClick={() => void flow.save()}
        >
          {t("common.button.save")}
        </Button>,
      ]}
    >
      <Fields
        list={props.list}
        form={flow.form}
        error={error}
        onWallet={flow.chooseWallet}
        onChange={flow.change}
      />
      {error ? null : <p className={cls(styles.hint)}>{t("ex.ae.hint")}</p>}
    </Dialog>
  );
}
