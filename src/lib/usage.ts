/** Umami Cloud, without its script: nothing from outside runs in the pages, and only what is below leaves them. */
const ENDPOINT = "https://gateway.umami.is/api/send";
const INSTALL_COUNTED_KEY = "borali:install-counted";

/** Screens of Curators, Admins and Producers, and the offline page, are not counted. */
export const isCounted = (pathname: string): boolean => !/^\/(curadoria|produtor|entrar|auth|lembretes|~offline)(\/|$)/.test(pathname);

/** Without the filters used, nor the exact page the person came from. */
export function usagePayload({
  website,
  hostname,
  pathname,
  referrer,
  language,
  name,
}: {
  website: string;
  hostname: string;
  pathname: string;
  referrer: string;
  language: string;
  name?: string;
}) {
  const from = URL.canParse(referrer) ? new URL(referrer) : null;
  return {
    type: "event",
    payload: {
      website,
      hostname,
      url: pathname,
      referrer: from && from.hostname !== hostname ? from.origin : "",
      language,
      ...(name && { name }),
    },
  };
}

function send(website: string, pathname: string, name?: string): void {
  const { hostname } = location;
  const body = usagePayload({ website, hostname, pathname, referrer: document.referrer, language: navigator.language, name });
  // Counting never gets in the way: blocked or offline, it is just not counted.
  fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "omit",
    keepalive: true,
  }).catch(() => {});
}

const asksNotToBeTracked = () =>
  navigator.doNotTrack === "1" || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

export function countVisit(website: string, pathname: string): void {
  if (!navigator.onLine || !isCounted(pathname) || asksNotToBeTracked()) return;
  send(website, pathname);
  // iOS does not tell when the app is installed: what counts is the first time it opens as one.
  if (matchMedia("(display-mode: standalone)").matches && !localStorage.getItem(INSTALL_COUNTED_KEY)) {
    localStorage.setItem(INSTALL_COUNTED_KEY, "1");
    send(website, pathname, "install");
  }
}
