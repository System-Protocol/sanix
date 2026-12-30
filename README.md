<p align="center"><img src="docs/images/logo.png" width="112" alt="SANIX logo"></p>

<h1 align="center">SANIX</h1>

<p align="center"><b>The health check of your computer, in real time, explained in plain language.</b></p>

<p align="center">
  <a href="https://github.com/System-Protocol/sanix/releases">Download</a> ·
  <a href="docs/INSTALL.md">Installation</a> ·
  <a href="docs/USER_GUIDE.md">User guide</a> ·
</p>

---

## What is SANIX?

SANIX is a free desktop application for Windows, macOS and Linux that tells you **how healthy your computer is, right now**.

Most monitoring tools show raw numbers and leave you to interpret them. SANIX tells you what the numbers *mean*: a clear verdict (**All good**, **Keep an eye on it**, **Action required**), a **health score out of 100**, and for every problem a short **explanation and a concrete piece of advice**.

## What is it for?

- **Understand why your computer is slow** — see which programs use the most processor and memory.
- **Catch problems early** — a nearly full disk, overheating, a drive that is starting to fail.
- **Get warned automatically** — SANIX notifies you when a problem persists.
- **Keep a history** — see how your computer behaved over the last minutes, days or weeks.
- **Produce a report** — run a full diagnostic and export it, for yourself or for a technician.

## Main features

| | |
|---|---|
| **Overview** | Verdict, health score, problems to fix with advice, and the vital signs: processor, memory, storage, temperature, network, graphics. |
| **Components** | Detailed view of every part: each processor core, memory and swap, drives and their SMART health, graphics card, network, running programs. |
| **History** | Charts from the last 15 minutes up to 30 days. |
| **Diagnostic** | A full check-up with nine tests and recommendations, exportable as Markdown or JSON. It even estimates *when your disk will be full*. |
| **Notifications** | Alerts only when a problem lasts, so you are not bothered by short spikes. |
| **Your preferences** | English or French, light or dark theme. |

Every figure comes with an **ⓘ information bubble** explaining what it measures and why it matters.

## Privacy

Your data **never leaves your computer**. SANIX has no account, no telemetry and sends nothing over the Internet. The history is stored in a small file on your machine.

## Installation

1. Download the installer for your system from the [Releases page](https://github.com/System-Protocol/sanix/releases).
2. Run it and follow the steps.

Full instructions, including the security prompts you may see on first launch, are in the [installation guide](docs/INSTALL.md).

## Using SANIX

Launch the application and the **Overview** appears immediately. Use the navigation bar at the bottom of the window to switch between Overview, Components, History, Diagnostic and Settings. The [user guide](docs/USER_GUIDE.md) explains every screen.

## Supported systems

| System | Version |
|---|---|
| Windows | 10 and 11 |
| macOS | 11 (Big Sur) or later |
| Linux | A recent distribution with GTK 3 and WebKitGTK 4.1 (Ubuntu 22.04 or later, Fedora, Debian 12...) |

Some readings depend on your hardware and permissions (for example drive temperature on Windows requires administrator rights). When a value is not available, SANIX shows **N/A** and tells you why, instead of showing a wrong number.

## Support

Found a problem or have an idea? [Open an issue](https://github.com/System-Protocol/sanix/issues/new/choose). Please remove any private information from screenshots or reports. To report a security vulnerability, see [SECURITY.md](SECURITY.md).

## License

SANIX is released under the [MIT License](LICENSE).

Published by [System Protocol](https://github.com/System-Protocol).
