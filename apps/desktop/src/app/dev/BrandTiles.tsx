import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { BrandLockup } from "../../ui/brand/BrandLockup";
import { BrandSymbol } from "../../ui/brand/BrandSymbol";
import { Wordmark } from "../../ui/brand/Wordmark";
import type { WordmarkWeight } from "../../ui/brand/wordmark-geometry";
import { cls } from "../../ui/cls";
import styles from "./BrandPage.module.css";

// The specimens of prototype/screens/brand.js. Their sizes are what the page shows (the ladder prints them), so
// they are drawn sizes of the marks, as in the prototype, not layout; a ground shrinks a mark to fit (max-width).
const LADDER = [16, 24, 32, 48, 64];

const dark = cls(styles.ground);
const light = cls(styles.ground, styles.light, styles.inkOnLight);

/** The Hex symbol: steel on dark, mono ink on light, and the size ladder. */
export function SymbolTile() {
  const { t, lang } = useT();
  const name = t("brand.name");
  return (
    <article className={cls(styles.tile)}>
      <header className={cls(styles.thead)}>
        <h3 className={cls(styles.title)}>{t("brand.hex")}</h3>
      </header>
      <div className={cls(styles.pair)}>
        <div className={dark}>
          <BrandSymbol size={160} label={name} />
        </div>
        <div className={light}>
          <BrandSymbol size={160} variant="mono" label={name} />
        </div>
      </div>
      <div className={dark}>
        <div className={cls(styles.ladder)}>
          {LADDER.map((size) => (
            <span key={size} className={cls(styles.size)}>
              <BrandSymbol size={size} />
              <small>{formatNumber(lang, size)}</small>
            </span>
          ))}
        </div>
      </div>
    </article>
  );
}

/** A wordmark cut: steel on dark, mono on light, then mono and steel at small widths. */
export function WordTile(props: { weight: WordmarkWeight }) {
  const { t } = useT();
  const { weight } = props;
  const name = t("brand.name");
  return (
    <article className={cls(styles.tile)}>
      <header className={cls(styles.thead)}>
        <h3 className={cls(styles.title)}>{t(`brand.word.${weight}`)}</h3>
        <span className={cls(styles.muted)}>{t(`brand.word.${weight}.use`)}</span>
      </header>
      <div className={dark}>
        <Wordmark weight={weight} width={420} label={name} />
      </div>
      <div className={light}>
        <Wordmark weight={weight} width={420} variant="mono" label={name} />
      </div>
      <div className={cls(styles.pair)}>
        <div className={cls(styles.ground, styles.inkOnDark)}>
          <Wordmark weight={weight} width={170} variant="mono" />
        </div>
        <div className={dark}>
          <Wordmark weight={weight} width={110} />
        </div>
      </div>
    </article>
  );
}

const WEIGHTS: WordmarkWeight[] = ["thin", "bold"];

/** Horizontal lockups on dark, vertical ones on tall dark grounds, mono horizontal ones on light. */
export function Lockups() {
  const { t } = useT();
  const name = t("brand.name");
  const tallLight = cls(styles.ground, styles.tall, styles.light, styles.inkOnLight);
  return (
    <div className={cls(styles.grid2)}>
      {WEIGHTS.map((w) => (
        <div key={`h-${w}`} className={dark}>
          <BrandLockup
            label={name}
            layout="horizontal"
            weight={w}
            symbolSize={56}
            wordWidth={220}
          />
        </div>
      ))}
      {WEIGHTS.map((w) => (
        <div key={`v-${w}`} className={cls(styles.ground, styles.tall)}>
          <BrandLockup label={name} layout="vertical" weight={w} symbolSize={84} wordWidth={200} />
        </div>
      ))}
      {WEIGHTS.map((w) => (
        <div key={`l-${w}`} className={tallLight}>
          <BrandLockup
            label={name}
            layout="horizontal"
            weight={w}
            symbolSize={56}
            wordWidth={220}
            variant="mono"
          />
        </div>
      ))}
    </div>
  );
}
