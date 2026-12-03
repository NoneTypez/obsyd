import { useId } from "react";
import { useNavigate } from "react-router";
import type { SetupProgress } from "../../core/dashboard-service";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { Icon, type IconName } from "../../ui/Icon";
import layout from "../../ui/Layout.module.css";
import { Meter } from "../../ui/Meter";
import styles from "./Onboarding.module.css";

const STEPS: { id: keyof SetupProgress; icon: IconName; to: string }[] = [
  { id: "profile", icon: "profiles", to: "/profiles" },
  { id: "keys", icon: "wallets", to: "/wallets" },
  { id: "sources", icon: "settings", to: "/settings/networks" },
  { id: "backup", icon: "download", to: "/settings/security" },
];

/** «Get started» (the empty state of the dashboard): four steps to a working setup and how many are done. */
export function Onboarding(props: { setup: SetupProgress }) {
  const { t } = useT();
  const navigate = useNavigate();
  const titleId = useId();
  const done = STEPS.filter((step) => props.setup[step.id]).length;
  const progress = t("dash.start.progress", { done });
  return (
    <section aria-labelledby={titleId} className={cls(layout.card, styles.start)}>
      <div className={cls(styles.head)}>
        <h2 id={titleId} className={cls(styles.title)}>
          {t("dash.start.title")}
        </h2>
        <p className={cls(styles.muted)}>{t("dash.start.lead")}</p>
      </div>
      <div className={cls(styles.steps)}>
        {STEPS.map((step) => (
          <div key={step.id} className={cls(styles.step)}>
            <span className={cls(styles.icon)}>
              <Icon name={step.icon} />
            </span>
            <div className={cls(styles.text)}>
              <p className={cls(styles.name)}>{t(`dash.start.${step.id}.title`)}</p>
              <p className={cls(styles.muted)}>{t(`dash.start.${step.id}.text`)}</p>
            </div>
            <Button
              {...(props.setup[step.id] ? { icon: "check" as const } : {})}
              onClick={() => navigate(step.to)}
            >
              {props.setup[step.id] ? t("dash.start.done") : t("dash.start.action")}
            </Button>
          </div>
        ))}
      </div>
      <div className={cls(styles.foot)}>
        <Meter value={(done / STEPS.length) * 100} label={progress} stop={false} />
        <p className={cls(styles.muted)}>{progress}</p>
      </div>
    </section>
  );
}
