import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { DEMO_IMPORT, DEMO_KEY_FILE } from "../../core/stub/stub-import";
import { demoWalletPanel } from "../../core/stub/wallet-panel-demo";
import type {
  GenerateRequest,
  GenerationReport,
  RefreshReport,
  WalletRow,
  WalletsService,
} from "../../core/wallets-service";
import { PageActionsSlot } from "../../ui/PageHead";
import { WalletsPage } from "./WalletsPage";

/** The key the fake shows: 64 hex digits that are nobody's key (it is 1). */
export const FAKE_KEY = `${"0".repeat(63)}1`;

/** A wallets service that answers with `rows` (later answers may change) and records its calls; the panel of
 * every wallet is the demo panel of the reference. */
export function fakeWallets(...answers: WalletRow[][]): WalletsService & {
  list: ReturnType<typeof vi.fn>;
  refresh: ReturnType<typeof vi.fn>;
  panel: ReturnType<typeof vi.fn>;
  refreshWallet: ReturnType<typeof vi.fn>;
  setTokenHidden: ReturnType<typeof vi.fn>;
  addToken: ReturnType<typeof vi.fn>;
  generate: ReturnType<typeof vi.fn>;
  cancelGenerate: ReturnType<typeof vi.fn>;
  /** Tells the dialog how far the batch has got, as the core's event would. */
  progress: (done: number, total: number) => void;
  pickKeyFile: ReturnType<typeof vi.fn>;
  importKeys: ReturnType<typeof vi.fn>;
  cancelImport: ReturnType<typeof vi.fn>;
  deleteKeyFile: ReturnType<typeof vi.fn>;
  forgetKeyFile: ReturnType<typeof vi.fn>;
  /** Tells the import dialog how far the core has read, as its event would. */
  importProgress: (done: number, total: number) => void;
  assign: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  revealKey: ReturnType<typeof vi.fn>;
  /** Hides a revealed key, as the core's `RevealExpired` would. */
  expire: (id: number) => void;
  /** Tells that a balance refresh began or ended, as the core's `BalancesRefresh` would (D02). */
  refreshing: (running: boolean) => void;
} {
  const listeners = new Set<(done: number, total: number) => void>();
  const reading = new Set<(done: number, total: number) => void>();
  const expiring = new Set<(id: number) => void>();
  let call = 0;
  const report: RefreshReport = { written: 1, failed: [] };
  return {
    list: vi.fn(() => {
      const rows = answers[Math.min(call, answers.length - 1)] ?? [];
      call += 1;
      return Promise.resolve(rows);
    }),
    refresh: vi.fn(() => Promise.resolve(report)),
    panel: vi.fn(() => Promise.resolve(demoWalletPanel())),
    refreshWallet: vi.fn(() => Promise.resolve()),
    setTokenHidden: vi.fn(() => Promise.resolve()),
    addToken: vi.fn(() => Promise.resolve({ name: "FICT" })),
    tokenNetworks: () => Promise.resolve([{ network: "evm:56", name: "BSC" }]),
    networks: () => Promise.resolve(["evm", "bitcoin", "solana", "cosmos", "ton", "sui"]),
    generate: vi.fn((request: GenerateRequest) =>
      Promise.resolve({
        created: request.chains.map((chain) => ({ chain, count: request.count })),
      } as GenerationReport),
    ),
    cancelGenerate: vi.fn(() => Promise.resolve()),
    onGenerateProgress: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    progress: (done, total) => {
      for (const listener of listeners) listener(done, total);
    },
    pickKeyFile: vi.fn(() => Promise.resolve({ ...DEMO_KEY_FILE })),
    importKeys: vi.fn(() => Promise.resolve(DEMO_IMPORT)),
    cancelImport: vi.fn(() => Promise.resolve()),
    onImportProgress: (listener) => {
      reading.add(listener);
      return () => reading.delete(listener);
    },
    deleteKeyFile: vi.fn(() => Promise.resolve()),
    forgetKeyFile: vi.fn(() => Promise.resolve()),
    importProgress: (done, total) => {
      for (const listener of reading) listener(done, total);
    },
    assign: vi.fn(() => Promise.resolve()),
    remove: vi.fn(() => Promise.resolve()),
    revealKey: vi.fn((_walletId: string, password: string) =>
      password === "fictional-pass-1234"
        ? Promise.resolve({ id: 7, value: FAKE_KEY, hideAfterMs: 30000 })
        : Promise.reject("WrongPassword"),
    ),
    onRevealExpired: (listener) => {
      expiring.add(listener);
      return () => expiring.delete(listener);
    },
    expire: (id) => {
      for (const listener of expiring) listener(id);
    },
    ...refreshEvents(),
  };
}

/** The core's `BalancesRefresh` for the fake: listeners, and a way to tell them (D02). */
function refreshEvents(): Pick<WalletsService, "onRefresh"> & {
  refreshing: (running: boolean) => void;
} {
  const listeners = new Set<(running: boolean) => void>();
  return {
    onRefresh: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refreshing: (running) => {
      for (const listener of listeners) listener(running);
    },
  };
}

/** For the tests of the wallets module: the page with the slot of the shell head, a language and services. */
export function openWallets(services: Partial<CoreServices>, lang: Lang = "en") {
  return render(
    <MemoryRouter>
      <ServicesProvider services={services}>
        <I18nProvider initial={lang}>
          <PageActionsSlot>
            {(slot) => (
              <>
                {slot}
                <WalletsPage />
              </>
            )}
          </PageActionsSlot>
        </I18nProvider>
      </ServicesProvider>
    </MemoryRouter>,
  );
}
