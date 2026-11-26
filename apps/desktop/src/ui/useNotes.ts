import { useCallback, useEffect, useRef, useState } from "react";
import { useAlive } from "./useAlive";

/** How long the typing must stop before the notes are saved (the reference has no «Save» button). */
export const NOTES_DELAY_MS = 600;

/** `empty`/`saved`: what the core holds; `pending`: typed, not saved yet; `failed`: the last save was refused. */
export type NotesStatus = "empty" | "saved" | "pending" | "failed";

/**
 * A notes field of a page (profile P03, project J03): it saves the text once the typing stops, or at once when the field is left;
 * only the latest text, and nothing when the text is what the core already holds.
 */
export function useNotes(save: (notes: string) => Promise<unknown>, initial: string) {
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState<NotesStatus>(initial ? "saved" : "empty");
  const stored = useRef(initial);
  const latest = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const alive = useAlive();

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const notes = latest.current;
    if (notes === stored.current) return;
    try {
      await save(notes);
      stored.current = notes;
      if (alive.current && latest.current === notes) setStatus(notes ? "saved" : "empty");
    } catch {
      if (alive.current) setStatus("failed");
    }
  }, [save]);

  const change = useCallback(
    (next: string) => {
      latest.current = next;
      setText(next);
      setStatus("pending");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), NOTES_DELAY_MS);
    },
    [flush],
  );

  // Leaving the page while typing still saves the text (StrictMode's first cleanup finds nothing typed yet).
  const saveOnLeave = useRef(save);
  saveOnLeave.current = save;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (latest.current !== stored.current)
        void saveOnLeave.current(latest.current).catch(() => undefined);
    },
    [],
  );
  return { text, status, change, flush };
}
