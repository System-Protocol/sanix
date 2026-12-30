/** Settings screen: language, theme, notifications and information about the app. */
import { useApp, type Lang, type Theme } from "./context";
import type { Key } from "./lang";
import { sendSystemNotification, type Toast } from "./notify";
import { Card, Icon, Logo } from "./ui";
import { APP_VERSION } from "./version";

export default function Settings({ pushToast }: { pushToast: (toast: Omit<Toast, "id">) => void }) {
  const { s, set, t } = useApp();

  /** Sends a test notification (both inside the app and through the operating system). */
  const sendTest = async () => {
    const title = t("notif.test.title");
    const body = t("notif.test.body");
    pushToast({ level: "good", title, body });
    await sendSystemNotification(title, body);
  };

  return (
    <div className="grid two">
      <Card title={t("set.language")}>
        <div className="seg">
          {(["fr", "en"] as Lang[]).map((lang) => (
            <button key={lang} className={s.lang === lang ? "on" : ""} onClick={() => set({ lang })}>
              {lang === "fr" ? "Français" : "English"}
            </button>
          ))}
        </div>
        <h2 className="mt">{t("set.theme")}</h2>
        <div className="seg">
          {(["system", "light", "dark"] as Theme[]).map((theme) => (
            <button key={theme} className={s.theme === theme ? "on" : ""} onClick={() => set({ theme })}>
              {theme === "light" && <Icon name="sun" size={15} />}
              {theme === "dark" && <Icon name="moon" size={15} />} {t(`theme.${theme}` as Key)}
            </button>
          ))}
        </div>
      </Card>

      <Card title={t("set.notif")}>
        <label className="switch-row">
          <span className="muted">{t("set.notif.desc")}</span>
          <span className="switch">
            <input type="checkbox" checked={s.notifications} onChange={(e) => set({ notifications: e.target.checked })} />
            <i />
          </span>
        </label>
        <h2 className="mt">{t("set.notif.level")}</h2>
        <div className="seg">
          {(["all", "critical"] as const).map((level) => (
            <button key={level} className={s.notifyLevel === level ? "on" : ""} onClick={() => set({ notifyLevel: level })}>
              {t(`nl.${level}` as Key)}
            </button>
          ))}
        </div>
        <div className="mt">
          <button className="btn" onClick={sendTest}>
            <Icon name="bell" size={16} /> {t("set.notif.test")}
          </button>
        </div>
        <p className="muted small">{t("set.notif.bg")}</p>
      </Card>

      <Card title={t("set.about")} className="about">
        <div className="about-row">
          <Logo size={56} />
          <div>
            <b className="wordmark">SANIX</b>
            <p className="muted small">
              {t("set.version")} {APP_VERSION}
            </p>
          </div>
        </div>
        <p className="muted">{t("set.privacy")}</p>
      </Card>
    </div>
  );
}
