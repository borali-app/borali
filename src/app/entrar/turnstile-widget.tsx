"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      language: string;
      callback(token: string): void;
      "expired-callback"(): void;
      "error-callback"(): void;
    },
  ): string;
  remove(id: string): void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Gives a token when Cloudflare is convinced that there is a person here. Each one is good only once: remount to get another. */
export function TurnstileWidget({
  siteKey,
  action,
  onToken,
}: {
  siteKey: string;
  action: string;
  onToken: (token: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const api = window.turnstile;
    if (!ready || !api || !container.current) return;
    const id = api.render(container.current, {
      sitekey: siteKey,
      action,
      language: "pt-br",
      callback(token) {
        setFailed(false);
        onToken(token);
      },
      "expired-callback": () => onToken(""),
      "error-callback"() {
        setFailed(true);
        onToken("");
      },
    });
    return () => api.remove(id);
  }, [ready, siteKey, action, onToken]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
        onError={() => setFailed(true)}
      />
      {/* Its size from the start: arriving late, it would push the button away from under a finger. */}
      <div ref={container} className="captcha" />
      {failed && (
        <p role="alert">A verificação contra robôs não carregou. Recarregue a página ou desative bloqueadores.</p>
      )}
    </>
  );
}
