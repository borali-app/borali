import type { Draft } from "@/use-cases/review";

export function OriginalPost({ post }: { post: Draft["post"] }) {
  const [flyer, ...others] = post.imageUrls;
  return (
    <section aria-label="Post original">
      <p>
        @{post.profile}
        {post.link && (
          <>
            {" · "}
            <a href={post.link}>ver post no Instagram</a>
          </>
        )}
      </p>
      {flyer && <PostImage url={flyer} alt="Flyer do post" />}
      {others.length > 0 && (
        <details>
          <summary>{others.length === 1 ? "Outra imagem do post" : `Outras ${others.length} imagens do post`}</summary>
          {others.map((url, index) => (
            <PostImage key={url} url={url} alt={`Outra imagem do post, ${index + 1} de ${others.length}`} />
          ))}
        </details>
      )}
      <p className="description">{post.caption || "(sem legenda)"}</p>
    </section>
  );
}

function PostImage({ url, alt }: { url: string; alt: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- signed, temporary URL from private storage
  return <img src={url} alt={alt} loading="lazy" className="flyer" />;
}
