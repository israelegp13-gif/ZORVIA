import { useEffect, useState } from "react";

type InstallChoice = { outcome: "accepted" | "dismissed"; platform: string };
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
};

export default function PwaInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const syncStandalone = () => setIsStandalone(standalone.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    syncStandalone();
    setIsIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent));
    standalone.addEventListener?.("change", syncStandalone);
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setShowHelp(false);
      setIsStandalone(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      standalone.removeEventListener?.("change", syncStandalone);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (isStandalone || (!installEvent && !isIos)) return null;

  async function install() {
    if (!installEvent) {
      setShowHelp((value) => !value);
      return;
    }
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") setInstallEvent(null);
  }

  return (
    <div className="pwa-install-wrap">
      <button type="button" className="pwa-install-button" onClick={() => void install()} aria-expanded={showHelp}>
        <span aria-hidden="true">＋</span> Instalar
      </button>
      {showHelp && (
        <div className="pwa-install-help" role="status">
          <strong>Adicione a ZORVIA à tela inicial</strong>
          <p>No Safari, toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>.</p>
          <button type="button" onClick={() => setShowHelp(false)}>Entendi</button>
        </div>
      )}
    </div>
  );
}
