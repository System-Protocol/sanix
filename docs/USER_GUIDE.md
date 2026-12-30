# SANIX user guide

This guide explains every screen of SANIX and how to read what it shows. Throughout the application, hover over an **ⓘ** icon for a short explanation of that item.

## Contents

1. [The main window](#1-the-main-window)
2. [Overview](#2-overview)
3. [Components](#3-components)
4. [History](#4-history)
5. [Diagnostic](#5-diagnostic)
6. [Settings](#6-settings)
7. [Notifications](#7-notifications)
8. [Reading the colours and the score](#8-reading-the-colours-and-the-score)
9. [Frequently asked questions](#9-frequently-asked-questions)

---

## 1. The main window

- **Top bar** — the SANIX logo, a **Live** indicator (data refreshes every second), and three quick buttons: notifications on/off, light/dark theme, and language (EN/FR).
- **Navigation bar** at the bottom — switch between the five screens.
- **Corner messages** — when a notification is sent, a message also appears in the top-right corner of the window.

---

## 2. Overview

The Overview answers one question: **is my computer healthy right now?**

**Verdict and score.** The large ring shows a score out of 100 and the headline gives the verdict in words: *All good*, *Keep an eye on it* or *Action required*.

**Needs attention.** Each problem found is listed with:
- what is happening,
- why it matters,
- **what you can do about it** (the lightbulb line).

**Vital signs.** Six cards summarise the state of the machine:

| Card | What it tells you |
|---|---|
| **Processor** | How busy the processor is. A high, sustained load makes the computer slow and hot. |
| **Memory** | How much of the memory (RAM) is in use. When it is full, the computer slows down noticeably. |
| **Storage** | How full your fullest drive is. Below about 10–15 % free space, the system slows down. |
| **Temperature** | The processor temperature, when your device provides it. |
| **Network** | Data received (↓) and sent (↑) per second. Informational only. |
| **Graphics** | The graphics processor load and temperature, when available. |

Each card has a coloured status label and one sentence explaining what the number means. The small curve shows the last minute.

**Top resource users.** The three programs using the most processor and the most memory. Programs that start many processes (such as web browsers) are grouped, with the number of instances shown as *×N*. Closing a heavy program is often the fastest way to speed things up.

---

## 3. Components

A detailed view of every part of your computer:

- **Processor** — model, cores, frequency, temperature and the load of **each core**.
- **Memory** — RAM and *swap* (disk space used as emergency memory; lots of swap in use means you lack memory).
- **Volumes** — each drive with its used and free space.
- **Disk health (SMART)** — the status reported by the drive itself: *Healthy*, *Watch*, *Failing*. When available it also shows temperature, **wear** (how much of an SSD's life is used) and power-on hours.
- **Graphics** — each graphics card. Integrated graphics share the computer's memory, and SANIX tells you so.
- **Network and system** — transfer speeds, device name, operating system and **uptime**.
- **Programs** — search and sort all running programs by processor or memory use.

---

## 4. History

Choose a period — **15 minutes, 1 hour, 6 hours, 24 hours, 7 days or 30 days** — to see charts of processor, memory, network, temperature and the fullest disk. Look for peaks: they show when your computer was under stress.

The history builds up while SANIX is running. Recent data is detailed to the second; older data is automatically condensed so the history file stays small.

---

## 5. Diagnostic

Press **Run the diagnostic** for a complete check-up. SANIX runs nine tests and explains each result:

1. Processor load
2. Memory
3. Storage space
4. Drive health (SMART)
5. Temperature
6. Graphics
7. Network
8. Uptime (a restart is advised after two weeks)
9. **Disk-space trend** — based on your history, SANIX estimates how many days remain before a disk is full. This needs at least a few hours of history.

Every test shows a status (**OK**, **Watch**, **Critical** or **Not assessed**) and, when something needs attention, a **recommendation**.

**Exporting.** When the diagnostic is finished you can:
- **Export the report** as **Markdown** (easy to read) or **JSON** (for other tools). Untick *Include processes* if you prefer not to share the list of programs.
- **Copy the summary** to the clipboard, for example to paste into a support request.

---

## 6. Settings

- **Language** — English or Français.
- **Theme** — Automatic (follows your system), Light or Dark.
- **Notifications** — switch them on or off, choose **All** alerts or **Critical only**, and send a test notification.
- **About** — version and privacy statement.

---

## 7. Notifications

SANIX notifies you when a problem **lasts**, not on every short spike:

- Heavy processor load must persist for about 20 seconds, memory for 15 seconds, high temperature for 10 seconds.
- Disk-space and drive-health alerts are reported quickly, because they do not fluctuate.
- The same alert is not repeated more than once every 15 minutes.

Notifications are sent **while SANIX is open**, even if its window is minimised. If you close SANIX completely, it stops monitoring.

---

## 8. Reading the colours and the score

Colours are intentionally calm and always mean the same thing:

| Colour | Meaning |
|---|---|
| **Green** | Normal. Nothing to do. |
| **Amber** | Worth watching. Consider following the advice. |
| **Red** | Act soon. |
| **Grey** | Not available on this device. |

**Health score.** It starts at 100. Each warning removes 8 points and each critical problem removes 20. A score of 100 means no problem was detected; the score reacts in real time, so a brief spike can lower it for a moment.

---

## 9. Frequently asked questions

**Does SANIX slow down my computer?**
No. It is lightweight and measures the system only about once per second.

**Why do some values show "N/A"?**
Not every computer exposes every sensor. Hover over the value to see why. Typical cases: a desktop without a temperature sensor, or drive details that need administrator rights.

**How can I see my drive temperature and wear on Windows?**
Run SANIX as administrator (right-click the application → *Run as administrator*). Windows only shares these details with elevated programs.

**Is my data sent anywhere?**
No. Everything stays on your computer.

**How do I reset the history?**
Close SANIX and delete the `history.db` file (see the [installation guide](INSTALL.md#where-sanix-stores-its-data) for its location).

**Can I use SANIX on several computers?**
Yes, install it on each one. They work independently.
