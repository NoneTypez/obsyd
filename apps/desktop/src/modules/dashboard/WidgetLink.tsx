import { useNavigate } from "react-router";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { Icon } from "../../ui/Icon";
import styles from "./Dashboard.module.css";

/** The footer of a tile: a ghost button to the section it summarises and an arrow (prototype `.widget__foot`). */
export function WidgetLink(props: { label: string; to: string }) {
  const navigate = useNavigate();
  return (
    <div className={cls(styles.foot)}>
      <Button kind="ghost" onClick={() => navigate(props.to)}>
        {props.label}
      </Button>
      <Icon name="arrow-right" size="sm" className={styles.muted} />
    </div>
  );
}
