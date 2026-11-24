import { formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilePage } from "../../../core/profiles-service";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { KeyValue } from "../../../ui/KeyValue";
import { Pill } from "../../../ui/Pill";
import { Section } from "../../../ui/Section";
import { ProxyStatus } from "../parts";
import styles from "./Profile.module.css";

type Proxy = NonNullable<ProfilePage["proxy"]>;
type Browser = NonNullable<ProfilePage["browser"]>;

/** The proxy and its last check; «Check», «Change» and «Choose proxy» come with P05. */
function ProxyPart(props: { proxy: Proxy | null }) {
  const { t } = useT();
  const { proxy } = props;
  if (!proxy) {
    const choose = <Button kind="primary">{t("pr.px.choose")}</Button>;
    return (
      <EmptyState
        icon="globe"
        title={t("pr.px.none.title")}
        text={t("pr.px.none.text")}
        action={choose}
      />
    );
  }
  const mono = (text: string) => <span className={cls(styles.monoValue)}>{text}</span>;
  const rows = [
    { key: "scheme", term: t("pr.px.scheme"), value: proxy.scheme },
    { key: "host", term: t("pr.px.host"), value: mono(`${proxy.host}:${proxy.port}`) },
    { key: "login", term: t("pr.px.login"), value: mono(proxy.login ?? t("lg.none")) },
    {
      key: "password",
      term: t("pr.px.password"),
      value: mono(proxy.stored ? "••••••••" : t("lg.none")),
    },
  ];
  return (
    <>
      <KeyValue rows={rows} />
      <div className={cls(styles.actions)}>
        <ProxyStatus state={proxy.state} />
        {proxy.replyMs === null ? null : (
          <span className={cls(styles.muted)}>{t("pr.px.reply", { ms: proxy.replyMs })}</span>
        )}
        <span className={cls(styles.spacer)} />
        <Button icon="refresh">{t("pr.px.check")}</Button>
        <Button>{t("pr.px.change")}</Button>
      </div>
    </>
  );
}

/** The persistent browser profile (B1), or the line that says when it is made. */
function BrowserPart(props: { browser: Browser | null }) {
  const { t, lang } = useT();
  const { browser } = props;
  if (!browser) return <p className={cls(styles.muted)}>{t("pr.br.none")}</p>;
  const rows = [
    {
      key: "state",
      term: t("pr.br.state"),
      value: (
        <Pill kind="done" icon="check">
          {t("pr.br.active")}
        </Pill>
      ),
    },
    { key: "size", term: t("pr.br.size"), value: t("pr.br.size.value", { mb: browser.sizeMb }) },
    { key: "used", term: t("pr.br.used"), value: formatTime(lang, browser.lastUsed) },
  ];
  return <KeyValue rows={rows} />;
}

/** «Proxy and browser»: the proxy on the left, the browser profile and its disk warning on the right. */
export function ProxyTab(props: { page: ProfilePage }) {
  const { t } = useT();
  return (
    <div className={cls(styles.split)}>
      <Section title={t("pr.px.title")}>
        <ProxyPart proxy={props.page.proxy} />
      </Section>
      <Section title={t("pr.br.title")}>
        <BrowserPart browser={props.page.browser} />
        <Banner>{t("pr.br.warning")}</Banner>
      </Section>
    </div>
  );
}
