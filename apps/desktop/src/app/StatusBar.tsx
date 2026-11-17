import { useService } from "../core/services";
import { cls } from "../ui/cls";
import { NetPopover } from "../ui/NetPopover";
import styles from "./StatusBar.module.css";

/** The bottom bar: the connection indicator (a colour and a word) that opens the sources popover (SH-04). */
export function StatusBar() {
  const shell = useService("shell");
  const dev = useService("dev");
  return (
    <footer className={cls(styles.bar)}>
      {/* A live region: a change of the connection is announced; the button inside opens the sources. */}
      <span role="status" data-state={shell?.connection ?? "off"}>
        <NetPopover
          state={shell?.connection ?? "off"}
          sources={shell?.sources}
          defaultOpen={dev?.overlay === "net"}
        />
      </span>
    </footer>
  );
}
