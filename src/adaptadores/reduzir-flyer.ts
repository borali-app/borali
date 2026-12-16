import sharp from "sharp";
import type { Imagem } from "@/casos-de-uso/imagens";

/** Largura do flyer recomendada no Instagram; acima disso só ocupa a cota de Storage e tráfego. */
const LARGURA_MAXIMA = 1080;

export async function reduzirFlyer(imagem: Imagem): Promise<Imagem> {
  const bytes = await sharp(imagem.bytes)
    .rotate()
    .resize({ width: LARGURA_MAXIMA, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  return { bytes: new Uint8Array(bytes), tipo: "image/webp" };
}
