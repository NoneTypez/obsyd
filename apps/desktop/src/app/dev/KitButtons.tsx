import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { KitRow } from "./KitCard";

/** The two rows of the reference Buttons card: the kinds, then disabled, loading and the icon-only ones. */
export function KitButtons() {
  const { t } = useT();
  return (
    <>
      <KitRow>
        <Button kind="primary" icon="runs">
          {t("kit.buttons.primary")}
        </Button>
        <Button icon="download">{t("kit.buttons.secondary")}</Button>
        <Button kind="ghost">{t("kit.buttons.ghost")}</Button>
        <Button kind="danger" icon="trash">
          {t("kit.buttons.danger")}
        </Button>
      </KitRow>
      <KitRow>
        <Button kind="primary" disabled>
          {t("kit.buttons.disabled")}
        </Button>
        <Button loading>{t("kit.buttons.loading")}</Button>
        <Button iconOnly icon="more" aria-label={t("common.button.more")} />
        <Button kind="ghost" iconOnly icon="settings" aria-label={t("shell.nav.settings")} />
      </KitRow>
    </>
  );
}
