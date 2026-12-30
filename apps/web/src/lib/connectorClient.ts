export async function pingBrowserConnector(timeoutMs = 1200): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const requestId = `som-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return new Promise(resolve => {
    let settled = false;
    const finish = (connected: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      resolve(connected);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.source !== "SOM_EXTENSION" || event.data?.type !== "SOM_CONNECTOR_RESPONSE") return;
      if (event.data.requestId !== requestId) return;
      finish(event.data.ok === true);
    };
    const timeout = window.setTimeout(() => finish(false), timeoutMs);
    window.addEventListener("message", onMessage);
    window.postMessage({ source: "SOM_WEB_APP", type: "SOM_CONNECTOR_PING", requestId }, window.location.origin);
  });
}
