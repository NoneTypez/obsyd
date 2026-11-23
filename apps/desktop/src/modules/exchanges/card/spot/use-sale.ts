import { useEffect, useRef, useState } from "react";
import type { SalePreview, SaleReport, SpotRow, SpotService } from "../../../../core/spot-service";
import type { SalePreset } from "../../../../core/stub/spot-presets";
import {
  failedOrders,
  itemsOf,
  queued,
  retryPreview,
  type SaleStep,
  type SellItem,
  saleRequestOf,
  statusesOf,
} from "./sell-state";

/** The step a reference state opens on, once its preview is there. */
function presetStep(preset: SalePreset, preview: SalePreview): SaleStep {
  if (preset.step === "confirm") return { kind: "confirm", preview, typed: "", retry: false };
  if (preset.step === "run") {
    return {
      kind: "run",
      preview,
      statuses: statusesOf(preview, preset.statuses ?? []),
      report: null,
    };
  }
  return { kind: "preview", preview };
}

/** Follows `SaleProgress` while the run step is on the screen. */
function useProgress(
  service: SpotService,
  step: SaleStep,
  setStep: (next: (s: SaleStep) => SaleStep) => void,
) {
  const running = step.kind === "run" && step.report === null;
  useEffect(() => {
    if (!running) return;
    return service.onProgress((asset, status) =>
      setStep((s) =>
        s.kind === "run" ? { ...s, statuses: { ...s.statuses, [asset]: status } } : s,
      ),
    );
  }, [service, running, setStep]);
}

/**
 * «Sell selected tokens» (EX-11, E07): all or a part of each asset, the core's preview (orders, proceeds, fees,
 * the assets under the minimum), the typed number of orders, the run with its statuses, «Retry failed».
 */
export function useSale(props: {
  service: SpotService;
  exchange: string;
  rows: SpotRow[];
  assets: string[];
  preset?: SalePreset | undefined;
}) {
  const { service, preset } = props;
  const [items, setItems] = useState<SellItem[]>(() =>
    itemsOf(props.rows, props.assets, preset?.parts),
  );
  const [step, setStep] = useState<SaleStep>({ kind: "config" });
  const request = saleRequestOf(props.exchange, items);
  const started = useRef(false);
  useProgress(service, step, setStep);
  useEffect(() => {
    if (started.current || !preset || preset.step === "config" || !request) return;
    started.current = true;
    void service.preview(request).then((preview) => setStep(presetStep(preset, preview)));
  }, [service, preset, request]);
  const review = async () => {
    if (!request) return;
    setStep({ kind: "preview", preview: null });
    try {
      setStep({ kind: "preview", preview: await service.preview(request) });
    } catch (error) {
      setStep({ kind: "preview", preview: null, error });
    }
  };
  const confirm = () =>
    setStep((s) =>
      s.kind === "preview" && s.preview
        ? { kind: "confirm", preview: s.preview, typed: "", retry: false }
        : s,
    );
  const type = (typed: string) =>
    setStep((s) => (s.kind === "confirm" ? { ...s, typed, error: undefined } : s));
  const sell = async () => {
    if (step.kind !== "confirm" || !request) return;
    const { preview, typed, retry } = step;
    setStep({ kind: "run", preview, statuses: queued(preview), report: null });
    try {
      const report: SaleReport = retry
        ? await service.retry(Number(typed))
        : await service.sell(request, Number(typed));
      const statuses = Object.fromEntries(report.rows.map((row) => [row.asset, row.status]));
      setStep({ kind: "run", preview, statuses, report });
    } catch (error) {
      setStep({ kind: "confirm", preview, typed, retry, error });
    }
  };
  const retryFailed = () =>
    setStep((s) => {
      if (s.kind !== "run") return s;
      const orders = failedOrders(s.statuses, s.report);
      return {
        kind: "confirm",
        preview: retryPreview(s.preview, s.statuses, orders),
        typed: "",
        retry: true,
      };
    });
  const back = () => setStep({ kind: "config" });
  const stop = () => void service.stop();
  return { items, setItems, request, step, review, confirm, type, sell, retryFailed, back, stop };
}
