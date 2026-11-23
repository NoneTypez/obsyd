import { useCallback, useEffect, useRef, useState } from "react";
import type { AddressFileInfo, DepositsService } from "../../../../core/deposits-service";
import type { CsvStart, CsvStep } from "./csv-state";

/**
 * The CSV dialog over the deposits service: the core's "Open" dialog, the import with its progress, the report.
 * A refused file or import keeps the dialog with the one general line; a closed dialog forgets the file.
 */
export function useCsv(props: {
  service: DepositsService | undefined;
  exchange: string;
  start?: CsvStart | undefined;
  onImported: () => void;
}) {
  const { service, exchange, onImported } = props;
  const [step, setStep] = useState<CsvStep>({ kind: "pick" });
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const set = useCallback((next: CsvStep) => {
    if (alive.current) setStep(next);
  }, []);

  const pick = useCallback(async () => {
    if (!service) return null;
    try {
      const file = await service.pickFile();
      if (file) set({ kind: "selected", file });
      return file;
    } catch {
      set({ kind: "pick", failed: true });
      return null;
    }
  }, [service, set]);

  const run = useCallback(
    async (file: AddressFileInfo) => {
      if (!service) return;
      set({ kind: "loading", file, done: 0, total: file.lines });
      const stop = service.onImportProgress((done, total) => {
        if (alive.current)
          setStep((now) => (now.kind === "loading" ? { ...now, done, total } : now));
      });
      try {
        set({ kind: "report", report: await service.importFile(exchange) });
        onImported();
      } catch {
        set({ kind: "selected", file, failed: true });
      } finally {
        stop();
      }
    },
    [service, exchange, set, onImported],
  );

  // A reference state runs the flow up to its step through the service (the stub stands still at «loading»).
  const start = props.start;
  useEffect(() => {
    if (!start || start === "pick") return;
    void pick().then((file) => {
      if (file && start !== "selected") void run(file);
    });
  }, [start, pick, run]);

  const close = () => {
    if (step.kind === "loading") void service?.cancelImport();
    void service?.forgetFile();
  };
  return { step, pick, run, close };
}
