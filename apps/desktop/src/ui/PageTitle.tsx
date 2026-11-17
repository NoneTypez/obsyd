import { Button } from "./Button";
import { cls } from "./cls";
import styles from "./Layout.module.css";

/** The title of a page; with a parent, the way back comes first («← All profiles / Farm 014»). */
export function PageTitle(props: {
  title: string;
  parent?: { label: string; onClick: () => void };
}) {
  return (
    <div className={cls(styles.titleBox)}>
      {props.parent ? (
        <span className={cls(styles.back)}>
          <Button kind="ghost" size="sm" icon="arrow-left" onClick={props.parent.onClick}>
            {props.parent.label}
          </Button>
        </span>
      ) : null}
      <h1 className={cls(styles.title)}>{props.title}</h1>
    </div>
  );
}
