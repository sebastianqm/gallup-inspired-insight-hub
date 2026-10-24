// Reports client-side errors to the server so published-app crashes are visible
// in the worker logs. Same-origin POST; no auth needed on the receiving route.
const SENT_KEY = "hu_client_error_sends";
const MAX_SENDS_PER_SESSION = 5;

function sentCount(): number {
  try {
    return Number(sessionStorage.getItem(SENT_KEY) ?? "0");
  } catch {
    return 0;
  }
}

export function reportClientError(error: unknown, source: string) {
  if (typeof window === "undefined") return;
  if (sentCount() >= MAX_SENDS_PER_SESSION) return;
  try {
    sessionStorage.setItem(SENT_KEY, String(sentCount() + 1));
  } catch {
    // sessionStorage unavailable — still attempt one send per page load
  }
  const describe = (e: unknown): string => {
    if (e instanceof Error) return e.message || String(e);
    if (typeof e === "string") return e;
    try {
      return JSON.stringify(e)?.slice(0, 2000) ?? String(e);
    } catch {
      return String(e);
    }
  };
  const body = JSON.stringify({
    source,
    message: describe(error).slice(0, 2000),
    stack: error instanceof Error ? error.stack?.slice(0, 6000) : undefined,
    path: window.location.pathname + window.location.search,
    userAgent: navigator.userAgent.slice(0, 400),
  });
  try {
    fetch("/api/public/client-errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // reporting must never throw
  }
}
