# Installing SANIX

## Before you start

- A computer running **Windows 10/11**, **macOS 11 or later**, or a recent **Linux** distribution.
- About 100 MB of free disk space.
- No administrator account is required to *use* SANIX (some optional readings are richer with administrator rights, see the [user guide](USER_GUIDE.md)).

Download the installer that matches your system from the [Releases page](https://github.com/System-Protocol/sanix/releases). Always download from this official page.

---

## Windows

1. Download the **`.msi`** file (recommended) or the **`.exe`** installer.
2. Double-click it and follow the wizard.
3. SANIX appears in the Start menu.

**First-launch warning ("Windows protected your PC").** SANIX installers are not yet digitally signed, so Windows SmartScreen may show a warning. If you downloaded the file from the official Releases page, click **More info**, then **Run anyway**.

**Uninstall:** Settings → Apps → Installed apps → SANIX → Uninstall.

---

## macOS

1. Download the **`.dmg`** file.
2. Open it and drag **SANIX** into the **Applications** folder.
3. Launch SANIX from Applications.

**First-launch warning ("cannot be opened because the developer cannot be verified").** The app is not yet notarised by Apple. Right-click (or Control-click) the SANIX icon, choose **Open**, then confirm **Open**. You only need to do this once.

**Uninstall:** drag SANIX from Applications to the Trash.

---

## Linux

Choose the format that fits your distribution:

| Format | How to install |
|---|---|
| **AppImage** (any distribution) | Make it executable (`chmod +x SANIX*.AppImage`) and run it. |
| **`.deb`** (Debian, Ubuntu, Mint) | `sudo apt install ./SANIX*.deb` |
| **`.rpm`** (Fedora, openSUSE) | `sudo dnf install ./SANIX*.rpm` |

SANIX needs GTK 3 and WebKitGTK 4.1, which the `.deb` and `.rpm` packages install automatically.

For drive health (SMART) on Linux, install **smartmontools** (`sudo apt install smartmontools`) and run SANIX with the necessary permissions.

**Uninstall:** use your package manager (`sudo apt remove sanix`), or delete the AppImage.

---

## Where SANIX stores its data

The history is a single small file, `history.db`, in your user application-data folder:

| System | Location |
|---|---|
| Windows | `%APPDATA%\dev.sanix.app\` |
| macOS | `~/Library/Application Support/dev.sanix.app/` |
| Linux | `~/.local/share/dev.sanix.app/` |

Deleting the file simply resets the history. Your language, theme and notification preferences are stored separately by the application itself.

## Troubleshooting

**The window stays on "Analysing your device…".** Wait a few seconds; the first measurement takes about a second. If it persists, restart the application.

**A reading shows "N/A".** The hardware or the operating system does not provide that value, or it needs administrator rights. Hover over the value to see the reason.

**I do not receive notifications.** Open **Settings** and check that notifications are on, then press **Send a test notification**. Also make sure your operating system allows notifications for SANIX (for example, Focus Assist / Do Not Disturb must be off).

**The online demo shows data I do not recognise.** The demo runs in your browser with simulated data. Install the application to see your own computer.
