import type { DraftOrigin } from "@/use-cases/review";

/** What the Curator compares the Draft with. */
export function Origin({ origin }: { origin: DraftOrigin }) {
  return origin.type === "post" ? <OriginalPost post={origin} /> : <OriginalSubmission submission={origin} />;
}

function OriginalSubmission({ submission }: { submission: Extract<DraftOrigin, { type: "submission" }> }) {
  return (
    <section aria-label="Envio de Produtor">
      <p>
        {submission.change ? "Mudança pedida" : "Enviado"} pelo Produtor cultural {submission.producer.name}.
      </p>
      {submission.imageUrls.map((url) => (
        <PostImage key={url} url={url} alt="Flyer enviado" />
      ))}
      {submission.imageUrls.length === 0 && !submission.change && <p>Sem flyer.</p>}
      {submission.layoutUrl && (
        <>
          <p>Layout do local enviado. Vai para o Evento se você não anexar outro:</p>
          <PostImage url={submission.layoutUrl} alt="Layout do local enviado" />
        </>
      )}
    </section>
  );
}

function OriginalPost({ post }: { post: Extract<DraftOrigin, { type: "post" }> }) {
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
