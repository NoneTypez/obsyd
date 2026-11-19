import { useT } from "../../core/i18n/I18nProvider";
import { Checkbox } from "../../ui/Checkbox";
import { cls } from "../../ui/cls";
import { Radio, RadioGroup } from "../../ui/Radio";
import { SecretField } from "../../ui/SecretField";
import { Switch } from "../../ui/Switch";
import { Textarea } from "../../ui/Textarea";
import { TextField } from "../../ui/TextField";
import styles from "./Kit.module.css";
import { KitButtons } from "./KitButtons";
import { KitCard, KitRow } from "./KitCard";
import { LayoutPlayground } from "./LayoutPlayground";
import { LogosPlayground } from "./LogosPlayground";
import { MenusPlayground } from "./MenusPlayground";
import { OverlaysPlayground } from "./OverlaysPlayground";
import { StatesPlayground } from "./StatesPlayground";
import { TablePlayground } from "./TablePlayground";

// Dev-only page: every control and state in one place (for the eye and for the browser tests).
// Its headings are developer labels, not interface text of the product.
export function ComponentsPlayground() {
  const { t } = useT();
  return (
    <div className={cls(styles.kit)}>
      <KitCard title="Buttons">
        <KitButtons />
      </KitCard>
      <KitCard title="Fields">
        <TextField
          id="p-mono"
          label={t("kit.fields.name")}
          defaultValue="0xfa4e…"
          hint={t("kit.fields.nameValue")}
          mono
        />
        <SecretField id="p-secret" label={t("kit.fields.password")} defaultValue="not-a-real-key" />
        <Textarea id="p-area" label={t("pj.form.desc")} error={t("kit.fields.error")} />
      </KitCard>
      <KitCard title="Choices">
        <RadioGroup name="side" label={t("ex.ord.side")} defaultValue="buy">
          <Radio value="buy" label={t("ex.ord.buy")} />
          <Radio value="sell" label={t("ex.ord.sell")} />
          <Radio value="hold" label={t("ex.ord.limit")} disabled />
        </RadioGroup>
        <KitRow column>
          <Checkbox id="p-bare" aria-label={t("kit.fields.checkOn")} />
        </KitRow>
      </KitCard>
      <KitCard title="Switch">
        <Switch label={t("pl.status.on")} defaultChecked />
        <Switch label={t("pl.status.off")} disabled />
      </KitCard>
      <StatesPlayground />
      <OverlaysPlayground />
      <MenusPlayground />
      <LayoutPlayground />
      <TablePlayground />
      <LogosPlayground />
    </div>
  );
}
