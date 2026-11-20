import { useCallback, useEffect, useRef, useState } from "react";
import type { WalletsService } from "../../../core/wallets-service";
import {
  countOf,
  createdOf,
  type GenerateForm,
  type GenerateStart,
  type GenerateStep,
  totalOf,
} from "./generate-state";

// The reference opens the form with every offered network and ten wallets each.
const DEFAULT_COUNT = "10";

/**
 * The steps of the generation dialog over the wallets service: the offered networks, the form, the batch with the
 * progress of the core, the result. A failed or cancelled batch stored nothing and returns to the form.
 */
export function useGenerate(
  service: WalletsService | undefined,
  start: GenerateStart | undefined,
  onGenerated: () => void,
) {
  const [networks, setNetworks] = useState<string[] | null>(null);
  const [form, setForm] = useState<GenerateForm>({ chains: [], count: DEFAULT_COUNT });
  const [step, setStep] = useState<GenerateStep>({ kind: "config" });
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const run = useCallback(
    async (batch: GenerateForm) => {
      if (!service) return;
      setStep({ kind: "progress", done: 0, total: totalOf(batch) });
      const stop = service.onGenerateProgress((done, total) => {
        if (alive.current)
          setStep((now) => (now.kind === "progress" ? { kind: "progress", done, total } : now));
      });
      try {
        const report = await service.generate({
          chains: batch.chains,
          count: countOf(batch.count) ?? 0,
        });
        if (alive.current) setStep({ kind: "done", count: createdOf(report) });
        onGenerated();
      } catch {
        if (alive.current) setStep({ kind: "config" });
      } finally {
        stop();
      }
    },
    [service, onGenerated],
  );

  useEffect(() => {
    if (!service) return;
    void service.networks().then((offered) => {
      if (!alive.current) return;
      const first = { chains: offered, count: DEFAULT_COUNT };
      setNetworks(offered);
      setForm(first);
      if (start === "preview") setStep({ kind: "preview" });
      if (start === "progress") void run(first);
    });
  }, [service, start, run]);

  const cancel = () => void service?.cancelGenerate();
  return { networks, form, setForm, step, setStep, run, cancel };
}
