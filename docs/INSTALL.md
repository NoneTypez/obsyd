# Installing OBSYD

[English](#english) · [Русский](#русский)

## English

OBSYD 0.1 is a private build for the owner and people they trust. **It is not code-signed or notarized**
(decision Q101). macOS and Windows will warn the first time you open it. This page shows how to get past that
warning, where OBSYD keeps your data and how to remove it. Signing and notarization come with the public release.

Download it only from the releases repository, [NoneTypez/obsyd-releases](https://github.com/NoneTypez/obsyd-releases/releases/latest), or get it directly from the owner. A build without a code signature cannot prove where it came from; check its SHA-256 against `SHA256SUMS.txt` of the release.

### macOS

Requirements: a Mac with Apple silicon (M1 or later). There is no build for Intel Macs yet. Google Chrome is needed
only by plugins that open a browser.

1. Open `OBSYD_0.1.1_aarch64.dmg` and drag **OBSYD** onto **Applications**.
2. Open **OBSYD** from Applications. macOS shows *"OBSYD" Not Opened: Apple could not verify "OBSYD" is free of
   malware…* Click **Done**. Do not click *Move to Trash*.
3. Open **System Settings → Privacy & Security** and scroll down to **Security**. Next to *"OBSYD" was blocked to
   protect your Mac* click **Open Anyway**, then enter your password.
4. Open **OBSYD** again and click **Open Anyway** in the dialog. From now on it opens like any other app.

Since macOS 15, right-click → *Open* no longer gets past this warning; use steps 2–4.

If you are comfortable with Terminal, this one command does the same as steps 2–4:

```sh
xattr -dr com.apple.quarantine /Applications/OBSYD.app
```

The warning comes back after you install a newer build.

**If macOS says "OBSYD is damaged and can't be opened",** the download is broken or the build is bad. There is no
*Open Anyway* for that warning. Do not use the `xattr` command to force it open. Ask the owner for a new copy.

### Windows

Requirements: Windows 10 or 11, 64-bit. The installer adds Microsoft Edge WebView2 if the computer lacks it.

1. Run `OBSYD_0.1.1_x64-setup.exe`. Microsoft Defender SmartScreen shows *Windows protected your PC*.
2. Click **More info**, check that the app is `OBSYD_0.1.1_x64-setup.exe`, then click **Run anyway**.
3. Finish the installer. OBSYD appears in the Start menu.

### Updates

From version 0.1.1 OBSYD updates itself. It asks the releases repository for a new version ten seconds after it
starts and then every six hours; nothing about you is sent. A new version shows a banner over the page and a line
under **Settings → General → Version**:

1. Click **Update**. OBSYD downloads the package and checks that it is signed by the OBSYD key and for that very
   version; a package signed otherwise is refused and nothing changes.
2. OBSYD restarts in the new version. Your data stays as it is.

**Later** hides the banner until the next start. While a run goes on or balances are being refreshed, the update
waits: a restart would cut them. **Check for updates** in the general settings asks at once.

Version 0.1.0 has no updates: install 0.1.1 by hand once, as above.

### Where your data lives

| | macOS | Windows |
|---|---|---|
| Folder | `~/Library/Application Support/app.obsyd.desktop` | `%APPDATA%\app.obsyd.desktop` |

Inside it:

- `obsyd.db` is the encrypted database (SQLCipher).
- `vault.keys` holds the key envelopes for your master password and recovery key.
- `prefs.json` holds the interface language.
- `plugins/` holds the installed plugins.
- `browser/` holds the browser profile of each OBSYD profile.

Without your master password or recovery key, nobody can read your data, and that includes you. Export a backup
first (**Settings → Security → Export backup**). Keep it and the recovery key somewhere apart from the computer.

### Uninstalling

Removing the app does not remove your data. Delete the data folder as well only if you mean to erase everything
for good.

- **macOS:** quit OBSYD, drag `/Applications/OBSYD.app` to the Trash, then delete
  `~/Library/Application Support/app.obsyd.desktop` (in Finder use **Go → Go to Folder…**).
- **Windows:** **Settings → Apps → Installed apps → OBSYD → Uninstall**, then delete `%APPDATA%\app.obsyd.desktop`.

### Checking a build (for the owner)

`pnpm release:verify-mac <OBSYD.dmg>` opens the DMG, copies the app into a temporary folder and then checks it:

- the whole bundle is sealed by an ad-hoc signature;
- the app and the bundled Node run under the hardened runtime;
- Node has only the JIT entitlements;
- the sidecar, the plugin loader and the browser library are present;
- the app passes `--sidecar-self-test` in an empty environment.

CI runs the same check on every build of `main`.

---

## Русский

Сборка 0.1 — для Владислава и близких, **без подписи кода и нотаризации**. При первом запуске система предупредит, ниже — как пройти.

Скачивать только из репозитория релизов [NoneTypez/obsyd-releases](https://github.com/NoneTypez/obsyd-releases/releases/latest) или получать напрямую от Владислава: у сборки без подписи кода нельзя проверить, откуда она. Сверьте SHA-256 с `SHA256SUMS.txt` релиза.

### macOS
Нужен Mac на Apple silicon (M1 и новее); сборки для Intel пока нет. Google Chrome нужен, только если плагин открывает браузер.

1. Открыть `OBSYD_0.1.1_aarch64.dmg`, перетащить **OBSYD** в **Программы**.
2. Запустить **OBSYD** из «Программ». macOS покажет: «Не удалось открыть „OBSYD“: Apple не может проверить, что в нём нет вредоносного ПО». Нажать **Готово**, не «Переместить в Корзину».
3. **Системные настройки → Конфиденциальность и безопасность**, внизу раздел **Безопасность**: рядом с «„OBSYD“ заблокировано…» нажать **Всё равно открыть**, ввести пароль.
4. Снова запустить **OBSYD** и в окне нажать **Всё равно открыть**. После этого приложение открывается как обычное.

С macOS 15 правый клик → «Открыть» это предупреждение больше не обходит, нужны шаги 2–4.

То же одной командой в Терминале: `xattr -dr com.apple.quarantine /Applications/OBSYD.app`.

После установки новой сборки предупреждение появится снова.

**Если macOS пишет «Приложение „OBSYD“ повреждено»**, значит, сломаны загрузка или сборка. Кнопки «Всё равно открыть» в этом случае нет, и обходить предупреждение командой не надо. Нужно попросить новую копию.

### Windows
Нужна Windows 10 или 11, 64-бит. WebView2 ставит установщик, если его нет.

1. Запустить `OBSYD_0.1.1_x64-setup.exe`. SmartScreen покажет: «Система Windows защитила ваш компьютер».
2. Нажать **Подробнее**, проверить, что в строке «Приложение» указан `OBSYD_0.1.1_x64-setup.exe`, затем нажать **Выполнить в любом случае**.
3. Пройти установщик. OBSYD появится в меню «Пуск».

### Обновления
С версии 0.1.1 OBSYD обновляется сам. Через десять секунд после запуска и затем каждые шесть часов он спрашивает репозиторий релизов о новой версии; о вас ничего не передаётся. Новая версия видна в баннере над страницей и в строке **Настройки → Основные → Версия**:
1. Нажать **Обновить**. OBSYD скачает пакет и проверит, что он подписан ключом OBSYD и именно для этой версии; пакет с другой подписью отвергается, ничего не меняется.
2. OBSYD перезапустится в новой версии. Данные останутся как есть.

**Позже** скрывает баннер до следующего запуска. Пока идёт запуск или обновляются балансы, обновление ждёт: перезапуск их бы прервал. **Проверить обновления** в «Основных» спрашивает сразу.

У версии 0.1.0 обновлений нет: 0.1.1 нужно один раз поставить вручную, как выше.

### Где данные
- macOS: `~/Library/Application Support/app.obsyd.desktop`.
- Windows: `%APPDATA%\app.obsyd.desktop`.

Что лежит в папке:
- `obsyd.db` — зашифрованная база;
- `vault.keys` — конверты ключа (мастер-пароль, ключ восстановления);
- `prefs.json` — язык;
- `plugins/` — плагины;
- `browser/` — браузерные профили.

Без мастер-пароля или ключа восстановления данные не прочитать никому, и вам тоже. Перед удалением стоит сохранить бэкап (**Настройки → Безопасность → Экспорт бэкапа**) и держать его и ключ восстановления отдельно от компьютера.

### Удаление
Удаление приложения данные не удаляет. Папку данных стереть отдельно и только если нужно удалить всё насовсем.
- **macOS:** закрыть OBSYD, перетащить `/Applications/OBSYD.app` в Корзину, затем удалить `~/Library/Application Support/app.obsyd.desktop` (в Finder: **Переход → Переход к папке…**).
- **Windows:** **Параметры → Приложения → Установленные приложения → OBSYD → Удалить**, затем удалить `%APPDATA%\app.obsyd.desktop`.

### Проверка сборки
`pnpm release:verify-mac <dmg>` открывает DMG, копирует приложение во временную папку и проверяет:
- весь бандл запечатан ad-hoc подписью;
- приложение и Node работают под hardened runtime;
- у Node только JIT-entitlements;
- на месте sidecar, загрузчик плагинов и библиотека браузера;
- самопроверка проходит в пустом окружении.

CI делает то же на каждой сборке `main`.
