import type {
  AccountRow,
  ExchangeRow,
  ExchangesService,
  KeyRights,
  SubaccountRequest,
} from "../exchanges-service";
import type { ScreenSelection } from "./dev-params";
import { DEMO_ADAPTER, DEMO_FORM, DEMO_WALLET_COUNT, demoExchanges } from "./exchanges-demo";
import { stubBalances } from "./stub-exchange-balances";
import { stubCard } from "./stub-exchange-card";

/** The step the reference connect dialog stands at. `ok` and `withdraw` show the result of a good key. */
export type ConnectStep = "form" | "checking" | "ok" | "withdraw" | "error";

/** How the reference opens the exchanges screen: the connect dialog, the row menu or the disconnect dialog. */
export interface ExchangesPreset {
  /** The dialog on an exchange at a step, its fields filled as the reference shows them, with the rights of a
   * good key. */
  connect?: {
    exchange: string;
    step: ConnectStep;
    // check:secrets-allow: the reference demo field, fictional
    form: { apiKey: string; apiSecret: string; passphrase: string };
    rights: KeyRights;
  };
  menu?: string;
  disconnect?: string;
}

const CONNECT: Record<string, ConnectStep> = {
  connect: "form",
  "connect-pass": "form",
  "connect-checking": "checking",
  "connect-ok": "ok",
  "connect-withdraw": "withdraw",
  "connect-error": "error",
};

/** The rights of the reference result: read and spot; with `withdraw` the key may withdraw too. */
export const DEMO_RIGHTS: KeyRights = { read: true, spot: true, withdraw: false };

/** The targets of the prototype registry: the menu and the disconnect on Binance, OKX with a passphrase, BingX. */
export function exchangesPreset(dev: ScreenSelection): ExchangesPreset | undefined {
  if (dev.screen !== "exchanges") return undefined;
  const overlay = dev.overlay ?? "";
  const step = CONNECT[overlay];
  if (step) {
    const exchange = overlay === "connect-pass" ? "okx" : "bingx";
    const rights = step === "withdraw" ? { ...DEMO_RIGHTS, withdraw: true } : DEMO_RIGHTS;
    return { connect: { exchange, step, form: DEMO_FORM, rights } };
  }
  if (overlay === "ex-menu") return { menu: "binance" };
  if (overlay === "disconnect") return { disconnect: "binance" };
  return {};
}

function listOf(state: string | undefined): ExchangeRow[] {
  return state === "empty" ? [] : demoExchanges();
}

/** A sub-account added here: the reference rights, no wallet, no balance yet. */
function subRow(id: string, request: SubaccountRequest): AccountRow {
  const named = { id, kind: "sub" as const, label: request.label.trim(), uid: request.uid.trim() };
  return { ...named, rights: DEMO_RIGHTS, wallets: 0, usd: null };
}

/**
 * The stand-in exchanges: the reference list of the state; its read never answers in the loading state and is
 * refused in the error state. Connecting accepts any key with the reference rights; all changes live in memory.
 * The card of an exchange (E03) comes from `stubCard`.
 */
export function createStubExchanges(dev: ScreenSelection): ExchangesService {
  // The card states (E03) name the state of its accounts tab, the settings states (S03) that of another tab; the
  // exchanges stay those of the reference.
  const fixed = dev.screen === "exchange" || dev.screen === "settings";
  let rows = fixed ? demoExchanges() : listOf(dev.state);
  const accounts = new Map<string, string>();
  const cards = stubCard(dev, () => rows);
  let next = 1;
  const nextId = () => `stub-account-${next++}`;
  const change = (exchange: string, by: number) => {
    const found = rows.find((row) => row.exchange === exchange);
    const count = (found?.accounts ?? 0) + by;
    const others = rows.filter((row) => row.exchange !== exchange);
    const added: ExchangeRow = found
      ? { ...found, accounts: count }
      : { exchange, accounts: count, withAddress: 0, status: "ok", usd: null, updatedAt: null };
    rows = count > 0 ? [...others, added] : others;
  };
  return {
    list: () => {
      // On a card (E03) the state is that of its accounts tab: the summary above it stands.
      const card = fixed;
      if (!card && dev.state === "loading") return new Promise(() => undefined);
      if (!card && dev.state === "error") return Promise.reject("Refused");
      const adapters = dev.extra.adapter === "acme" ? [DEMO_ADAPTER] : [];
      return Promise.resolve({ rows: [...rows], walletCount: DEMO_WALLET_COUNT, adapters });
    },
    connect: (request) => {
      const id = nextId();
      accounts.set(id, request.exchange);
      change(request.exchange, 1);
      cards.connected(request.exchange, id, request.label);
      return Promise.resolve({ id, rights: DEMO_RIGHTS });
    },
    forget: (id) => {
      const exchange = accounts.get(id) ?? cards.remove(id);
      if (!exchange) return Promise.reject("UnknownAccount");
      accounts.delete(id);
      cards.remove(id);
      change(exchange, -1);
      return Promise.resolve();
    },
    disconnect: (exchange) => {
      rows = rows.filter((row) => row.exchange !== exchange);
      return Promise.resolve();
    },
    card: cards.card,
    addSub: (request) => {
      const id = nextId();
      const refused = cards.add(request.exchange, subRow(id, request));
      if (refused) return Promise.reject(refused);
      accounts.set(id, request.exchange);
      change(request.exchange, 1);
      return Promise.resolve({ id, rights: DEMO_RIGHTS });
    },
    replaceKeys: () => Promise.resolve(DEMO_RIGHTS),
    ...stubBalances(dev),
  };
}
