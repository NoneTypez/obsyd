import { useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { Checkbox } from "../../ui/Checkbox";
import { cls } from "../../ui/cls";
import { PasswordField } from "../../ui/PasswordField";
import { SelectMenu } from "../../ui/SelectMenu";
import { TextField } from "../../ui/TextField";
import styles from "./Kit.module.css";
import { KitRow } from "./KitCard";

// A demo value for the password field: invented, never a real secret.
const DEMO_PASSWORD = "harbor-lamp-42";

/** The fields and the two checkboxes of the reference Fields card. */
export function KitFields(props: { overlay?: string | undefined }) {
  const { t } = useT();
  const [group, setGroup] = useState("main");
  return (
    <>
      <div className={cls(styles.fields)}>
        <TextField
          id="k-name"
          label={t("kit.fields.name")}
          defaultValue={t("kit.fields.nameValue")}
        />
        <PasswordField id="k-pw" label={t("kit.fields.password")} defaultValue={DEMO_PASSWORD} />
        <SelectMenu
          id="k-select"
          label={t("kit.fields.group")}
          value={group}
          options={["main", "pool", "cold"].map((value) => ({
            value,
            label: t(`kit.groups.${value}`),
          }))}
          onChange={setGroup}
          defaultOpen={props.overlay === "menu-select"}
        />
        <TextField
          id="k-err"
          label={t("kit.fields.name")}
          defaultValue=""
          error={t("kit.fields.error")}
        />
      </div>
      <KitRow column>
        <Checkbox id="k-c1" label={t("kit.fields.checkOn")} defaultChecked />
        <Checkbox id="k-c2" label={t("kit.fields.checkOff")} />
      </KitRow>
    </>
  );
}
