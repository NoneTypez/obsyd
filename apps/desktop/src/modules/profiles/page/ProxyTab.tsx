import { useState } from "react";
import { formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilePage } from "../../../core/profiles-service";
import { useService } from "../../../core/services";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { KeyValue } from "../../../ui/KeyValue";
import { Pill } from "../../../ui/Pill";
import { Section } from "../../../ui/Section";
import { useAlive } from "../../../ui/useAlive";
import { ProxyStatus } from "../parts";
import { useReloadPage, useShowDialog } from "./dialogs/page-dialogs";
import styles from "./Profile.module.css";

type Proxy = NonNullable<ProfilePage["proxy"]>;
type Browser = NonNullable<ProfilePage["browser"]>;

/** «Check» (P05): the core checks the stored proxy through the sidecar; the page is read again with the result. */
function CheckButton(props: { proxyId: string }) {
  const { t } = useT();
  const service = useService("proxies");
  const reload = useReloadPage();
  const alive = useAlive();
  const [busy, setBusy] = useState(false);
  const check = () => {
    if (!service || busy) return;
    setBusy(true);
    const done = () => {
      if (!alive.current) return;
      setBusy(false);
      reload();
    };
    service.check(props.proxyId).then(done, done);
  };
  return (
    <Button icon="refresh" loading={busy} onClick={check}>
      {t("pr.px.check")}
    </Button>
  );
}

/** The proxy and its last check; «Choose proxy» and «Change» open the choice (P05). */
function ProxyPart(props: { proxy: Proxy | null }) {
  const { t } = useT();
  const show = useShowDialog();
  const { proxy } = props;
  const pick = () => show({ kind: "proxy-pick" });
  if (!proxy) {
    const choose = (
      <Button kind="primary" onClick={pick}>
        {t("pr.px.choose")}
      </Button>
    );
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
        <CheckButton proxyId={proxy.id} />
        <Button onClick={pick}>{t("pr.px.change")}</Button>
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
