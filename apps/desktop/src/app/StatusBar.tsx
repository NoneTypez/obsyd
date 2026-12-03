import { useService } from "../core/services";
import { cls } from "../ui/cls";
import { NetPopover } from "../ui/NetPopover";
import { useNetStatus } from "../ui/useNetStatus";
import styles from "./StatusBar.module.css";

/** The bottom bar: the connection indicator (a colour and a word) that opens the sources popover (SH-04). */
export function StatusBar() {
  const status = useNetStatus();
  const dev = useService("dev");
  const connection = status?.connection ?? "off";
  return (
    <footer className={cls(styles.bar)}>
      {/* A live region: a change of the connection is announced; the button inside opens the sources. */}
      <span role="status" data-state={connection}>
        <NetPopover status={status} defaultOpen={dev?.overlay === "net"} />
      </span>
    </footer>
  );
}
