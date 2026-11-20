import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyFileInfo, WalletsService } from "../../../core/wallets-service";
import type { ImportStart, ImportStep } from "./import-state";

/**
 * The steps of the import dialog over the wallets service: the core's "Open" dialog, the import with its progress,
 * the report. A refused import keeps the file chosen; a cancelled one closes the dialog (it stored nothing).
 */
export function useImport(
  service: WalletsService | undefined,
  start: ImportStart | undefined,
  onImported: () => void,
  onClose: () => void,
) {
  const [step, setStep] = useState<ImportStep>({ kind: "pick" });
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const set = useCallback((next: ImportStep) => {
    if (alive.current) setStep(next);
  }, []);

  const pick = useCallback(async () => {
    if (!service) return null;
    try {
      const file = await service.pickKeyFile();
      if (file) set({ kind: "selected", file });
      return file;
    } catch {
      set({ kind: "pick", failed: true });
      return null;
    }
  }, [service, set]);

  const run = useCallback(
    async (file: KeyFileInfo) => {
      if (!service) return;
      set({ kind: "loading", file, done: 0, total: file.lines });
      const stop = service.onImportProgress((done, total) => {
        if (alive.current)
          setStep((now) => (now.kind === "loading" ? { ...now, done, total } : now));
      });
      try {
        set({ kind: "report", summary: await service.importKeys() });
        onImported();
      } catch (reason) {
        if (reason === "Cancelled") onClose();
        else set({ kind: "selected", file, failed: true });
      } finally {
        stop();
      }
    },
    [service, set, onImported, onClose],
  );

  // A reference state runs the flow up to its step through the service (the stub stands still at «loading»).
  useEffect(() => {
    if (!start || start === "pick") return;
    void pick().then((file) => {
      if (file && start !== "selected") void run(file);
    });
  }, [start, pick, run]);

  const remove = async () => {
    try {
      await service?.deleteKeyFile();
      onClose();
    } catch {
      setStep((now) => (now.kind === "report" ? { ...now, failed: true } : now));
    }
  };
  const forget = () => void service?.forgetKeyFile();
  const cancel = () => void service?.cancelImport();
  return { step, pick, run, remove, forget, cancel };
}
