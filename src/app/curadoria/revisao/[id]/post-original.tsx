import type { Rascunho } from "@/casos-de-uso/revisao";

export function PostOriginal({ post }: { post: Rascunho["post"] }) {
  return (
    <section aria-label="Post original">
      <p>
        @{post.perfil}
        {post.link && (
          <>
            {" · "}
            <a href={post.link}>ver post no Instagram</a>
          </>
        )}
      </p>
      {post.imagemUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- URL assinada e temporária do storage privado
        <img src={post.imagemUrl} alt="Flyer do post" className="flyer" />
      )}
      <p className="descricao">{post.legenda || "(sem legenda)"}</p>
    </section>
  );
}
