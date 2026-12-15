import type { SupabaseClient } from "@supabase/supabase-js";
import type { ArmazemDeImagens } from "@/casos-de-uso/imagens";
import { reduzirFlyer } from "./reduzir-flyer";

const POSTS = "posts";
const FLYERS = "flyers";

/** Storage do Supabase com a chave secreta: quem chama já passou pelo RLS do Post/Rascunho. */
export function armazemSupabase(supabase: SupabaseClient): ArmazemDeImagens {
  const posts = () => supabase.storage.from(POSTS);
  return {
    async guardarDoPost(nome, imagem) {
      const reduzida = await reduzirFlyer(imagem);
      const { data, error } = await posts().upload(nome.replace(/\.\w+$/, ".webp"), reduzida.bytes, {
        contentType: reduzida.tipo,
      });
      if (error) throw error;
      return data.path;
    },
    async lerDoPost(caminho) {
      const { data, error } = await posts().download(caminho);
      if (error) throw error;
      return { bytes: new Uint8Array(await data.arrayBuffer()), tipo: data.type };
    },
    async enderecoDoPost(caminho) {
      const { data, error } = await posts().createSignedUrl(caminho, 60 * 60);
      if (error) throw error;
      return data.signedUrl;
    },
    async apagarDoPost(caminho) {
      const { error } = await posts().remove([caminho]);
      if (error) throw error;
    },
    async publicarFlyer(caminho) {
      const { error } = await posts().copy(caminho, caminho, { destinationBucket: FLYERS });
      if (error && !("statusCode" in error && error.statusCode === "409")) throw error;
      return supabase.storage.from(FLYERS).getPublicUrl(caminho).data.publicUrl;
    },
  };
}
