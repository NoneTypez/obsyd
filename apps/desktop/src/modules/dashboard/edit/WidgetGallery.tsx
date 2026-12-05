import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Drawer } from "../../../ui/Drawer";
import { Icon } from "../../../ui/Icon";
import { specOf } from "../layout/widget-specs";
import styles from "./Edit.module.css";

/**
 * «Add a widget» (prototype overlay `edit-add`): a drawer with every widget that is not on the grid, what it shows
 * and «Add»; the futures tile says it shows only with open positions.
 */
export function WidgetGallery(props: {
  open: boolean;
  missing: string[];
  onAdd: (id: string) => void;
  onOpenChange: (open: boolean) => void;
  autoFocus?: boolean;
}) {
  const { t } = useT();
  return (
    <Drawer
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t("dash.add.title")}
      subtitle={<p className={cls(styles.muted)}>{t("dash.add.lead")}</p>}
      autoFocus={props.autoFocus !== false}
    >
      {props.missing.length === 0 ? (
        <p className={cls(styles.muted)}>{t("dash.add.none")}</p>
      ) : (
        <div className={cls(styles.list)}>
          {props.missing.map((id) => (
            <div key={id} className={cls(styles.item)}>
              <div className={cls(styles.text)}>
                <p className={cls(styles.name)}>{t(`dash.w.${id}`)}</p>
                <p className={cls(styles.muted)}>{t(`dash.desc.${id}`)}</p>
                {specOf(id).onlyWithData ? (
                  <p className={cls(styles.note)}>
                    <Icon name="info" size="sm" />
                    {t("dash.add.futures")}
                  </p>
                ) : null}
              </div>
              <Button icon="plus" onClick={() => props.onAdd(id)}>
                {t("dash.add.action")}
              </Button>
            </div>
          ))}
        </div>
      )}
    </Drawer>
  );
}
