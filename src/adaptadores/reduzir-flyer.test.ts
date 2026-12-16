import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { reduzirFlyer } from "./reduzir-flyer";

async function jpeg(width: number, height: number) {
  const bytes = await sharp({ create: { width, height, channels: 3, background: "#c33" } }).jpeg().toBuffer();
  return { bytes: new Uint8Array(bytes), tipo: "image/jpeg" };
}

describe("reduzir flyer", () => {
  it("converte para WebP de até 1080 px de largura, mantendo a proporção", async () => {
    const reduzida = await reduzirFlyer(await jpeg(2160, 2700));

    expect(reduzida.tipo).toBe("image/webp");
    expect(await sharp(reduzida.bytes).metadata()).toMatchObject({ format: "webp", width: 1080, height: 1350 });
  });

  it("não amplia imagem menor", async () => {
    const reduzida = await reduzirFlyer(await jpeg(640, 800));

    expect(await sharp(reduzida.bytes).metadata()).toMatchObject({ width: 640, height: 800 });
  });
});
