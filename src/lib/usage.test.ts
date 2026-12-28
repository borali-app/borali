import { expect, it } from "vitest";
import { isCounted, usagePayload } from "./usage";

it("counts only the public pages", () => {
  for (const path of ["/natal", "/natal/eventos/1", "/privacidade", "/curadoria-de-arte"]) expect(isCounted(path), path).toBe(true);
  for (const path of ["/curadoria", "/curadoria/eventos/1", "/entrar", "/auth/confirmar", "/~offline"]) {
    expect(isCounted(path), path).toBe(false);
  }
});

it("tells only the site the person came from, and nothing when it is Borali itself", () => {
  const visit = { website: "id", hostname: "borali.app", pathname: "/natal", language: "pt-BR" };
  expect(usagePayload({ ...visit, referrer: "https://www.google.com/search?q=segredo" })).toEqual({
    type: "event",
    payload: { website: "id", hostname: "borali.app", url: "/natal", referrer: "https://www.google.com", language: "pt-BR" },
  });
  expect(usagePayload({ ...visit, referrer: "https://borali.app/natal?preco=gratuito" }).payload.referrer).toBe("");
  expect(usagePayload({ ...visit, referrer: "", name: "install" }).payload).toMatchObject({ name: "install", referrer: "" });
});
