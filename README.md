<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/obsyd-lockup-dark.svg">
    <img src="docs/assets/obsyd-lockup-light.svg" alt="OBSYD" width="420">
  </picture>
</p>

<p align="center">
  <b>A private desk for crypto wallets and airdrop farming.</b><br>
  Keys, balances, exchanges, profiles and plugin runs in one desktop app. Everything stays on your machine.
</p>

<p align="center">
  <a href="https://github.com/NoneTypez/obsyd-releases/releases/latest"><img alt="Version 0.1.1" src="https://img.shields.io/badge/version-0.1.1-7ea3ea?style=flat-square"></a>
  <img alt="macOS · Windows" src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows-1c1f24?style=flat-square">
  <img alt="Tauri 2 · Rust · React" src="https://img.shields.io/badge/Tauri%202%20%C2%B7%20Rust%20%C2%B7%20React-1c1f24?style=flat-square">
</p>

<p align="center">
  <a href="#english">English</a> · <a href="#русский">Русский</a>
</p>

---

## English

### What OBSYD does

- **Wallets in six networks:** EVM (Ethereum, BNB Chain, Arbitrum, Optimism, Base and your own networks), Bitcoin, Solana, Cosmos Hub, TON and Sui.
  - Generate wallets in batches or import keys from a file.
  - Balances, every token the wallet holds, history and USD value are refreshed on their own.
- **Eight exchanges:** Binance, Bybit, OKX, KuCoin, Gate, MEXC, BingX, HTX.
  - Balances, deposit addresses, spot orders, mass sale.
  - Withdrawals and deposits to your wallets.
  - Your own exchange through an adapter plugin.
- **Profiles:** each profile has its wallets, accounts, proxy and its own browser.
- **Projects and runs:** a checklist per project. Plugins run over hundreds of profiles, and every run has:
  - a permission with limits: dollars, actions, deadline;
  - a dry run first;
  - a live log; pause, stop and retry.
- **Batch transfers** of exact operations, with a typed confirmation, cancel and resume.
- **Journal and export:** every event and every sensitive action is recorded; any data set exports to CSV.
- **Dashboard:** portfolio, chart, top wallets, quotes and projects, laid out the way you like.
- **English and Russian** interface.

### Security

- Private keys, seed phrases and exchange secrets **never leave the Rust core.** The interface, the Node helper and plugins never see them. Exchange requests are signed inside the core.
- Data lives in an encrypted database (SQLCipher), opened by your master password or a recovery key.
- Showing a key or exporting secrets asks for the password again. Every such action is written to the audit log.
- Plugins run in an isolated Node process: they cannot read your keys or your files.
- No server, no account, no telemetry. OBSYD talks only to the networks, exchanges and price sources you use, and to GitHub to look for a new version (nothing about you is sent).
- An update is installed only under the signature of the OBSYD key; a package signed otherwise is refused.

### Install

**[Download the latest release](https://github.com/NoneTypez/obsyd-releases/releases/latest)** (the public repository of the installers)

| System | File | First launch |
|---|---|---|
| macOS 11+ (Apple silicon) | `OBSYD_0.1.1_aarch64.dmg` | **System Settings → Privacy & Security → Open Anyway** |
| Windows 10/11 (64-bit) | `OBSYD_0.1.1_x64-setup.exe` (coming) | SmartScreen: **More info → Run anyway** |

OBSYD is not code-signed yet, so the system asks once before the first launch. After that it updates itself: it offers a new version and installs it when you press **Update**. The steps, where your data lives and how to uninstall are in **[docs/INSTALL.md](docs/INSTALL.md)**.

### For developers

Requirements: Node 26.13.1 (`.nvmrc`), pnpm 12.18.0, Rust 1.98, Google Chrome (screenshots and e2e).

```sh
pnpm install
pnpm dev                 # the interface in a browser with a stand-in core
pnpm tauri dev           # the real window: Rust core and Node sidecar
pnpm check               # lint, types, tokens, sizes, secrets, module boundaries, tests
pnpm tauri build         # the installer of this system
pnpm release:verify-mac target/release/bundle/dmg/OBSYD_0.1.1_aarch64.dmg
pnpm release:publish --notes notes.md   # build, sign the update, publish to obsyd-releases
```

Layout:

- `apps/desktop` holds the app: React in `src`, the Rust core in `src-tauri`.
- `packages/sidecar` is the Node helper; `packages/plugin-sdk` the plugin types.
- `templates/plugin` is a plugin template; `prototype/` the frozen interface reference.

More:
- [plugins](docs/PLUGINS.md)
- [brand](docs/BRAND.md)
- [design](DESIGN.md)
- [product](PRODUCT.md)
- [process](docs/PROCESS.md)
- [prototype](docs/PROTOTYPE.md)

---

## Русский

### Что умеет OBSYD

- **Кошельки шести сетей:** EVM (Ethereum, BNB Chain, Arbitrum, Optimism, Base и свои сети), Bitcoin, Solana, Cosmos Hub, TON и Sui.
  - Кошельки генерируются пачкой или импортируются из файла ключей.
  - Балансы, все токены кошелька, история и сумма в долларах обновляются сами.
- **Восемь бирж:** Binance, Bybit, OKX, KuCoin, Gate, MEXC, BingX, HTX.
  - Балансы, адреса депозита, спот-ордера, массовая продажа.
  - Вывод и депозит на свои кошельки.
  - Своя биржа через плагин-адаптер.
- **Профили:** у каждого свои кошельки, аккаунты, прокси и собственный браузер.
- **Проекты и запуски:** у каждого проекта чек-лист. Плагины работают по сотням профилей, и у каждого запуска есть:
  - разрешение с лимитами: доллары, действия, срок;
  - сначала пробный прогон;
  - живой журнал; пауза, остановка и повтор.
- **Пачки переводов** из точных операций, с подтверждением набранным числом, отменой и продолжением.
- **Журнал и экспорт:** записано каждое событие и каждое чувствительное действие; любой набор данных выгружается в CSV.
- **Дашборд:** портфель, график, топ кошельков, котировки и проекты, раскладка — как вам удобно.
- Интерфейс **на английском и русском**.

### Безопасность

- Приватные ключи, seed-фразы и секреты бирж **не покидают ядро на Rust.** Их не видят ни интерфейс, ни помощник на Node, ни плагины. Запросы к биржам подписываются внутри ядра.
- Данные лежат в зашифрованной базе (SQLCipher) и открываются мастер-паролем или ключом восстановления.
- Показ ключа и экспорт секретов снова спрашивают пароль. Каждое такое действие попадает в журнал аудита.
- Плагины работают в изолированном процессе Node: ни ваших ключей, ни ваших файлов они прочитать не могут.
- Нет сервера, аккаунта и телеметрии. OBSYD обращается только к сетям, биржам и источникам цен, которыми вы пользуетесь, и к GitHub за новой версией (о вас ничего не передаётся).
- Обновление ставится, только если оно подписано ключом OBSYD; пакет с другой подписью отвергается.

### Установка

**[Скачать последний релиз](https://github.com/NoneTypez/obsyd-releases/releases/latest)** (публичный репозиторий установщиков)

| Система | Файл | Первый запуск |
|---|---|---|
| macOS 11+ (Apple silicon) | `OBSYD_0.1.1_aarch64.dmg` | **Системные настройки → Конфиденциальность и безопасность → Всё равно открыть** |
| Windows 10/11 (64-бит) | `OBSYD_0.1.1_x64-setup.exe` (позже) | SmartScreen: **Подробнее → Выполнить в любом случае** |

OBSYD пока без подписи кода, поэтому перед первым запуском система один раз переспросит. Дальше программа обновляется сама: предлагает новую версию и ставит её, когда вы нажмёте **Обновить**. Шаги, где лежат данные и как удалить — в **[docs/INSTALL.md](docs/INSTALL.md#русский)**.

### Для разработчиков

Нужны Node 26.13.1 (`.nvmrc`), pnpm 12.18.0, Rust 1.98 и Google Chrome (снимки и e2e). Команды и устройство репозитория — в английском разделе выше.

---

<p align="center"><sub>Private project · all rights reserved · fonts Manrope and JetBrains Mono (SIL OFL), network and exchange logos from @web3icons/core (MIT)</sub></p>
