import { cls } from "./cls";
import { Icon } from "./Icon";
import styles from "./Layout.module.css";

export interface StepData {
  label: string;
  state: "done" | "current" | "todo";
}

/**
 * The steps of a wizard: done ones get a check, the current one is marked for assistive technology. Inside a
 * dialog they stand closer, without the line under them (prototype `.dialog .steps`, PL04).
 */
export function Steps(props: { label: string; steps: StepData[]; inDialog?: boolean }) {
  return (
    <ol
      aria-label={props.label}
      className={cls(styles.steps, props.inDialog && styles.dialogSteps)}
    >
      {props.steps.map((step, index) => (
        <li
          key={step.label}
          className={cls(styles.step)}
          data-state={step.state}
          aria-current={step.state === "current" ? "step" : undefined}
        >
          <span className={cls(styles.mark)} aria-hidden="true">
            {step.state === "done" ? <Icon name="check" size="sm" /> : index + 1}
          </span>
          {step.label}
        </li>
      ))}
    </ol>
  );
}
