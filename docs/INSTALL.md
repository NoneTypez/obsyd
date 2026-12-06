# Installing OBSYD 0.1.0

Version 0.1.0 is a private build for the owner and people close to him. **It is not code-signed or notarized**
(decision Q101). macOS and Windows will warn the first time you open it. This page shows how to get past that
warning, where OBSYD keeps your data and how to remove it. Signing and notarization come with the public release.

Only install a copy you got directly from the owner. A build without a signature cannot prove where it came from.

## macOS

Requirements: a Mac with Apple silicon (M1 or later). There is no build for Intel Macs yet. Google Chrome is needed
only by plugins that open a browser.

1. Open `OBSYD_0.1.0_aarch64.dmg` and drag **OBSYD** onto **Applications**.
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

## Windows

Requirements: Windows 10 or 11, 64-bit. The installer adds Microsoft Edge WebView2 if the computer lacks it.

1. Run `OBSYD_0.1.0_x64-setup.exe`. Microsoft Defender SmartScreen shows *Windows protected your PC*.
2. Click **More info**, check that the app is `OBSYD_0.1.0_x64-setup.exe`, then click **Run anyway**.
3. Finish the installer. OBSYD appears in the Start menu.

## Where your data lives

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

## Uninstalling

Removing the app does not remove your data. Delete the data folder as well only if you mean to erase everything
for good.

- **macOS:** quit OBSYD, drag `/Applications/OBSYD.app` to the Trash, then delete
  `~/Library/Application Support/app.obsyd.desktop` (in Finder use **Go → Go to Folder…**).
- **Windows:** **Settings → Apps → Installed apps → OBSYD → Uninstall**, then delete `%APPDATA%\app.obsyd.desktop`.

## Checking a build (for the owner)

`pnpm release:verify-mac <OBSYD.dmg>` opens the DMG, copies the app into a temporary folder and then checks it:

- the whole bundle is sealed by an ad-hoc signature;
- the app and the bundled Node run under the hardened runtime;
- Node has only the JIT entitlements;
- the sidecar, the plugin loader and the browser library are present;
- the app passes `--sidecar-self-test` in an empty environment.

CI runs the same check on every build of `main`.
