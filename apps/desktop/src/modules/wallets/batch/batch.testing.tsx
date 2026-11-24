import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { vi } from "vitest";
import type {
  BatchPreview,
  BatchRequest,
  BatchService,
  BatchState,
} from "../../../core/batch-service";
import { I18nProvider } from "../../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../../core/services";
import { BatchPage } from "./BatchPage";

// For the tests of the batch screen (B01): a preview of three operations and one wallet left out, a stand-in
// `batch` service, and the page opened from the transfer dialog.

const cents = (raw: string) => ({ raw, decimals: 2 });
export const PREVIEW: BatchPreview = {
  direction: "deposit",
  exchange: "binance",
  asset: "ETH",
  ops: ["a", "b", "c"].map((id, i) => ({
    walletId: id,
    from: `Farm 00${i + 1} · EVM`,
    to: `0x00000000000000000000000000000000000E050${i + 1}`,
    amount: { raw: "1", decimals: 1 },
    usd: cents("30000"),
    feeUsd: cents("126"),
  })),
  skipped: [{ label: "Farm 004 · EVM", reason: "noAddress" }],
  totalUsd: cents("90000"),
  feesUsd: cents("378"),
  recipients: 3,
};
export const REQUEST: BatchRequest = {
  direction: "deposit",
  exchange: "binance",
  walletIds: ["a", "b", "c", "d"],
  accountId: null,
  token: "ETH@evm:1",
  amount: "0.1",
  roll: 1,
  limits: { maxUsd: "5000", maxOperations: 1000 },
};

export function state(
  statuses: BatchState["ops"][number]["status"][],
  phase: BatchState["phase"],
): BatchState {
  return {
    preview: PREVIEW,
    ops: PREVIEW.ops.map((op, i) => ({
      walletId: op.walletId,
      status: statuses[i] ?? "queued",
      error: statuses[i] === "failed" ? "unreachable" : null,
    })),
    phase,
    spentUsd: cents("30126"),
    limitUsd: cents("500000"),
  };
}

export function fakeBatch(overrides: Partial<BatchService> = {}): BatchService {
  return {
    preview: vi.fn(async () => PREVIEW),
    dryRun: vi.fn(async () => ({
      preview: PREVIEW,
      rows: PREVIEW.ops.map((op, i) => ({
        walletId: op.walletId,
        error: i === 1 ? ("reverted" as const) : null,
      })),
    })),
    start: vi.fn(async () => state(["confirmed", "failed", "confirmed"], "partial")),
    resume: vi.fn(async () => state(["confirmed", "confirmed", "confirmed"], "done")),
    cancel: vi.fn(async () => undefined),
    state: vi.fn(async () => null),
    onProgress: () => () => undefined,
    ...overrides,
  };
}

export function open(batch: BatchService) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: "/wallets/batch", state: { batch: REQUEST } }]}>
      <ServicesProvider services={{ batch }}>
        <I18nProvider initial="en">
          <Routes>
            <Route path="/wallets/batch" element={<BatchPage />} />
            <Route path="/wallets" element={<p>wallets</p>} />
          </Routes>
        </I18nProvider>
      </ServicesProvider>
    </MemoryRouter>,
  );
}
