import type {
  DepositAddressList,
  DepositRow,
  NetworkChoice,
  SetAddressRequest,
} from "../../../../core/deposits-service";

/** What the address dialog holds; the core judges the address against the network (the window does not). */
export interface AddressForm {
  walletId: string;
  accountId: string;
  network: string;
  address: string;
  memo: string;
}

/** The networks the wallet can take a deposit address in: those of its family. */
export function networksFor(list: DepositAddressList, walletId: string): NetworkChoice[] {
  const chain = list.wallets.find((w) => w.id === walletId)?.chain;
  return list.networks.filter((n) => n.family === chain);
}

/** The dialog on a row (change its address), else on the first wallet and the first sub-account. */
export function startForm(list: DepositAddressList, row?: DepositRow): AddressForm {
  if (row) {
    return {
      ...{ walletId: row.walletId, accountId: row.accountId, network: row.network },
      ...{ address: row.address ?? "", memo: row.memo ?? "" },
    };
  }
  const walletId = list.wallets[0]?.id ?? "";
  const account = list.accounts.find((a) => a.kind === "sub") ?? list.accounts[0];
  const network = networksFor(list, walletId)[0]?.key ?? "";
  return { walletId, accountId: account?.id ?? "", network, address: "", memo: "" };
}

/** Another wallet: the network stays while it fits the wallet, else the first one that does. */
export function chooseWallet(
  form: AddressForm,
  list: DepositAddressList,
  walletId: string,
): AddressForm {
  const fits = networksFor(list, walletId);
  const network = fits.some((n) => n.key === form.network) ? form.network : (fits[0]?.key ?? "");
  return { ...form, walletId, network };
}

export function ready(form: AddressForm): boolean {
  return [form.walletId, form.accountId, form.network, form.address.trim()].every((v) => v !== "");
}

export function toRequest(form: AddressForm): SetAddressRequest {
  const memo = form.memo.trim();
  return {
    ...{ walletId: form.walletId, accountId: form.accountId, network: form.network },
    ...{ address: form.address.trim(), memo: memo === "" ? null : memo },
  };
}
