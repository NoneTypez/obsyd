import { useT } from "../../core/i18n/I18nProvider";
import { KeyValue } from "../../ui/KeyValue";
import { PageTitle } from "../../ui/PageTitle";
import { Section } from "../../ui/Section";
import { Steps } from "../../ui/Steps";
import { Tabs } from "../../ui/Tabs";
import { KitCard } from "./KitCard";

// Dev-only card of task C06: the way back before a title, tabs, the steps of a wizard, a section with key and
// value rows. The card itself is the Card of the interface.
export function LayoutPlayground() {
  const { t } = useT();
  const tabs = ["overview", "accounts", "proxy", "projects", "notes"].map((value) => ({
    value,
    label: t(`pr.tab.${value}`),
    content: <p>{t(`pr.tab.${value}`)}</p>,
  }));
  const steps = (["config", "preview", "dryrun", "queue"] as const).map((key, index) => ({
    label: t(`wl.batch.step.${key}`),
    state: index === 0 ? ("done" as const) : index === 1 ? ("current" as const) : ("todo" as const),
  }));
  return (
    <KitCard title="Layout">
      <PageTitle title="Farm 014" parent={{ label: t("pr.back"), onClick: () => undefined }} />
      <Tabs label={t("pr.tab.overview")} tabs={tabs} defaultValue="accounts" />
      <Steps label={t("wl.batch.title")} steps={steps} />
      <Section title={t("pr.total")}>
        <KeyValue rows={[{ key: t("pr.col.group"), value: t("kit.groups.main") }]} />
      </Section>
    </KitCard>
  );
}
