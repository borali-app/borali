"use client";

import { useState } from "react";

export function ShareButton({ title, path }: { title: string; path: string }) {
  const [message, setMessage] = useState("");

  const share = async () => {
    const url = new URL(path, location.origin).href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // The person closed the share sheet; any other failure falls back to copying.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    setMessage((await copy(url)) ? "Link copiado." : url);
  };

  return (
    <>
      <button type="button" onClick={share}>
        Compartilhar
      </button>{" "}
      <span role="status">{message}</span>
    </>
  );
}

/** 99 has no public link that takes a destination: copies the address and opens the app to paste it. */
export function Open99Button({ destination }: { destination: string }) {
  const [message, setMessage] = useState("");

  const open = async () => {
    setMessage(
      (await copy(destination)) ? "Endereço copiado. Cole como destino na 99." : `Destino para a 99: ${destination}`,
    );
    if (/Android/i.test(navigator.userAgent)) {
      // Without the app, Android opens its page in the store.
      location.href = "intent://call#Intent;scheme=taxis99;package=com.taxis99;end";
    } else if (/iPhone|iPad/i.test(navigator.userAgent)) {
      location.href = "taxis99://call";
    }
  };

  return (
    <>
      <button type="button" onClick={open}>
        99
      </button>{" "}
      <span role="status">{message}</span>
    </>
  );
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
