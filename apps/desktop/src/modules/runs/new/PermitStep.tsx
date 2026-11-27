import { useT } from "../../../core/i18n/I18nProvider";
import { Banner } from "../../../ui/Banner";
import { cls } from "../../../ui/cls";
import { usdText } from "./money";
import styles from "./NewRun.module.css";
import type { NewRunFlow } from "./use-new-run";

/** The words of the permission: the project and plugin, the targets, the limits. */
export function usePermitWords(flow: NewRunFlow) {
  const { t, plural, lang } = useT();
  const count = flow.plan?.kind === "ready" ? flow.plan.value.targets.length : 0;
  const input = flow.limits.input;
  const plugin = flow.options.kind === "ready" ? flow.options.value.plugins : [];
  const chosen = plugin.find((p) => p.id === flow.plugin);
  return {
    count,
    project: `${flow.project?.name ?? ""} · ${chosen ? `${chosen.name} v${chosen.version}` : ""}`,
    targets:
      flow.draft.on === "profiles"
        ? plural("rn.p.profiles", count)
        : plural("tx.menu.wallets", count),
    limits: input
      ? t("rn.perm.limits", {
          spend: usdText(lang, input.maxUsd ?? "0"),
          actions: String(input.maxActions),
          hours: String(input.hours),
        })
      : "",
  };
}

function Row(props: { label: string; value: string }) {
  return (
    <div className={cls(styles.kv)}>
      <span className={cls(styles.muted)}>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  );
}

/** Step 5: what the permission allows, before «Start run» asks for the typed number. */
export function PermitStep(props: { flow: NewRunFlow }) {
  const { t } = useT();
  const words = usePermitWords(props.flow);
  return (
    <div className={cls(styles.permit)}>
      <h2 className={cls(styles.title)}>{t("rn.perm.title")}</h2>
      <p className={cls(styles.muted)}>{t("rn.perm.text")}</p>
      <div className={cls(styles.summary)}>
        <Row label={t("rn.perm.sum.project")} value={words.project} />
        <Row label={t("rn.perm.sum.targets")} value={words.targets} />
        <Row label={t("rn.perm.sum.limits")} value={words.limits} />
      </div>
      <Banner tone="caution" icon="lock">
        {t("rn.perm.note")}
      </Banner>
    </div>
  );
}
