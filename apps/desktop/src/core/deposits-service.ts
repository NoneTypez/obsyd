import type {
  AccountChoice,
  AddressError,
  AddressFileInfo,
  AddressRefusal_Serialize,
  AddressSource,
  CsvReason,
  CsvReport,
  DepositAddressList_Serialize,
  ExchangeError,
  NetworkChoice,
  PullReport,
  SetAddressRequest_Serialize,
  WalletChoice,
} from "./bindings";

/** The deposit addresses tab of one exchange (E05, ADR 0063) and the choices of the address dialog. */
export type DepositAddressList = DepositAddressList_Serialize;
/** A wallet bound to an exchange account in one network; `address: null` waits for one and is skipped. */
export type DepositRow = DepositAddressList["rows"][number];
/** What the address dialog sends; the core checks the form against the network and refuses a taken address. */
export type SetAddressRequest = SetAddressRequest_Serialize;
/** Why the core did not store an address; `wallet` names the owner of a taken one (`ex.ae.dup`). */
export type AddressRefusal = AddressRefusal_Serialize;
export type {
  AccountChoice,
  AddressError,
  AddressFileInfo,
  AddressSource,
  CsvReason,
  CsvReport,
  ExchangeError,
  NetworkChoice,
  PullReport,
  WalletChoice,
};

/**
 * The deposit addresses of the exchanges (EX-04…EX-07). A shared address is never used: the core refuses an
 * address bound to another wallet, and «Pull via API» gives an address only to the one wallet waiting for it.
 * The CSV file stays in the core: the window learns its name and rows, never its path or its text.
 */
export interface DepositsService {
  list: (exchange: string) => Promise<DepositAddressList>;
  /** Rejects with an `AddressRefusal`. */
  set: (exchange: string, request: SetAddressRequest) => Promise<string>;
  /** Takes the addresses off; the wallets stay bound and wait. */
  clear: (exchange: string, ids: string[]) => Promise<number>;
  /** The system "Open" dialog for a CSV file; `null` when it was closed. */
  pickFile: () => Promise<AddressFileInfo | null>;
  importFile: (exchange: string) => Promise<CsvReport>;
  cancelImport: () => Promise<void>;
  forgetFile: () => Promise<void>;
  /** Another pull running rejects with `Busy`. */
  pull: (exchange: string) => Promise<PullReport>;
  onImportProgress: (listener: (done: number, total: number) => void) => () => void;
  onPullProgress: (listener: (done: number, total: number) => void) => () => void;
}
