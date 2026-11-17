import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { BrandSymbol } from "../../ui/brand/BrandSymbol";
import { Wordmark } from "../../ui/brand/Wordmark";
import { cls } from "../../ui/cls";
import { ReadySignal } from "../../ui/ReadySignal";
import styles from "./Access.module.css";

/** The card of an access screen: the brand, the step of the first run, «Back» and the content. */
export function AuthCard(props: { step?: number; back?: string; children: ReactNode }) {
  const { t } = useT();
  const navigate = useNavigate();
  const { step, back } = props;
  return (
    <section className={cls(styles.card)}>
      <header className={cls(styles.head)}>
        <span className={cls(styles.brand)} role="img" aria-label={t("access.brand")}>
          <BrandSymbol />
          <Wordmark />
        </span>
        {step ? (
          <span className={cls(styles.step)}>{t("access.step", { n: step, total: 2 })}</span>
        ) : null}
      </header>
      {back ? (
        <div className={cls(styles.back)}>
          <Button kind="ghost" icon="arrow-left" onClick={() => navigate(back)}>
            {t("common.button.back")}
          </Button>
        </div>
      ) : null}
      {props.children}
      <ReadySignal />
    </section>
  );
}

/** The title of an access screen and the lead under it. */
export function AuthText(props: { title: string; lead?: string }) {
  return (
    <div className={cls(styles.text)}>
      <h1 className={cls(styles.title)}>{props.title}</h1>
      {props.lead ? <p className={cls(styles.lead)}>{props.lead}</p> : null}
    </div>
  );
}
