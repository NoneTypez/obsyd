import { useT } from "../../core/i18n/I18nProvider";
import { BrandSymbol } from "../../ui/brand/BrandSymbol";
import { Card } from "../../ui/Card";
import { cls } from "../../ui/cls";
import { Icon, type IconName } from "../../ui/Icon";
import styles from "./BrandPage.module.css";
import { Lockups, SymbolTile, WordTile } from "./BrandTiles";

const RAIL_MOCK: IconName[] = ["dashboard", "profiles", "wallets", "exchanges"];

/** A mock of the side rail: the symbol at the rail size over four sections, the first one current. */
function RailMock() {
  return (
    <div className={cls(styles.rail)}>
      <div className={cls(styles.cell)}>
        <BrandSymbol size={32} />
      </div>
      {RAIL_MOCK.map((name, i) => (
        <div key={name} className={cls(styles.item, i === 0 && styles.current)}>
          <Icon name={name} />
        </div>
      ))}
    </div>
  );
}

/** The reference `brand` screen (dev build only, Q06): the OBSYD marks on dark and light grounds. */
export function BrandPage() {
  const { t } = useT();
  return (
    <Card scrollClassName={cls(styles.scroll)}>
      <h2 className={cls(styles.title)}>{t("brand.symbol")}</h2>
      <p className={cls(styles.muted)}>{t("brand.symbol.note")}</p>
      <div className={cls(styles.grid3)}>
        <SymbolTile />
        <WordTile weight="thin" />
        <WordTile weight="bold" />
      </div>
      <h2 className={cls(styles.title)}>{t("brand.lockups")}</h2>
      <Lockups />
      <h2 className={cls(styles.title)}>{t("brand.rail")}</h2>
      <div className={cls(styles.rails)}>
        <RailMock />
      </div>
    </Card>
  );
}
