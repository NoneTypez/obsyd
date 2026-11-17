import { useService } from "../core/services";
import { cls } from "../ui/cls";
import { NetIndicator } from "../ui/NetIndicator";
import styles from "./StatusBar.module.css";

/** The bottom bar: the connection indicator, a colour and a word (the colour is never alone). */
export function StatusBar() {
  const connection = useService("shell")?.connection ?? "off";
  return (
    <footer className={cls(styles.bar)}>
      <NetIndicator role="status" state={connection} />
    </footer>
  );
}
