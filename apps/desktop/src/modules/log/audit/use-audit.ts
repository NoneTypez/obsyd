import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditRow, LogService } from "../../../core/log-service";
import { useAlive } from "../../../ui/useAlive";

export type AuditLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; rows: AuditRow[]; total: number; more: boolean };

/**
 * The records of the «Audit» tab (L01): the newest page each time the tab shows (every record is an action of the
 * person elsewhere, so no event is needed); «Load more» goes on before the oldest held.
 */
export function useAudit(service: LogService | undefined) {
  const [load, setLoad] = useState<AuditLoad>({ kind: "loading" });
  const held = useRef<AuditRow[]>([]);
  const alive = useAlive();
  const read = useCallback(() => {
    if (!service) return;
    held.current = [];
    setLoad({ kind: "loading" });
    service.audit(null).then(
      (page) => {
        if (!alive.current) return;
        held.current = page.rows;
        setLoad({ kind: "ready", rows: page.rows, total: page.total, more: page.more });
      },
      () => alive.current && setLoad({ kind: "error" }),
    );
  }, [service]);
  useEffect(read, [read]);
  const more = load.kind === "ready" && load.more;
  const loadMore = useCallback(() => {
    const oldest = held.current[held.current.length - 1]?.seq;
    if (!service || !more || oldest === undefined) return;
    service.audit(oldest).then(
      (page) => {
        if (!alive.current) return;
        held.current = [...held.current, ...page.rows];
        setLoad({ kind: "ready", rows: held.current, total: page.total, more: page.more });
      },
      () => undefined,
    );
  }, [service, more]);
  return { load, retry: read, loadMore };
}
