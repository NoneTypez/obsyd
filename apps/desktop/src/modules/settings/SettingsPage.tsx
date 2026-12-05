import { Navigate, useParams } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { AboutTab } from "./AboutTab";
import { DataTab } from "./data/DataTab";
import { ExchangesTab } from "./exchanges/ExchangesTab";
import { GeneralTab } from "./GeneralTab";
import { NetworksTab } from "./networks/NetworksTab";
import { ProxiesTab } from "./proxies/ProxiesTab";
import styles from "./Settings.module.css";
import { SettingsCard } from "./SettingsCard";
import { SettingsNav } from "./SettingsNav";
import { type SectionId, sectionOf, sectionPath } from "./sections";
import { SecurityTab } from "./security/SecurityTab";
import { SourcesTab } from "./sources/SourcesTab";

/** The card of the open section; a section of a later task is never open (`sectionOf`). */
function Section(props: { id: SectionId; title: string }) {
  if (props.id === "networks") return <NetworksTab title={props.title} />;
  if (props.id === "sources") return <SourcesTab title={props.title} />;
  if (props.id === "exchanges") return <ExchangesTab title={props.title} />;
  if (props.id === "proxies") return <ProxiesTab title={props.title} />;
  if (props.id === "data") return <DataTab title={props.title} />;
  if (props.id === "security") return <SecurityTab title={props.title} />;
  return (
    <SettingsCard title={props.title}>
      {props.id === "about" ? <AboutTab /> : <GeneralTab />}
    </SettingsCard>
  );
}

/**
 * The settings (S01): the panel of sections and the card of the open one (prototype `O.screens.settings`). The tab
 * is in the path (`/settings/:tab?`); a tab of a later task or an unknown one goes to the general tab.
 */
export function SettingsPage() {
  const { t } = useT();
  const { tab } = useParams();
  const section = sectionOf(tab);
  if (tab !== undefined && sectionPath(section) !== `/settings/${tab}`) {
    return <Navigate to={sectionPath(section)} replace />;
  }
  return (
    <div className={cls(styles.layout)}>
      <SettingsNav current={section} />
      <Section id={section} title={t(`st.sec.${section}`)} />
    </div>
  );
}
