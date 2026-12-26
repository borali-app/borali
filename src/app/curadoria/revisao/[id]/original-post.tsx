import type { Draft } from "@/use-cases/review";

export function OriginalPost({ post }: { post: Draft["post"] }) {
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
      {post.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- signed, temporary URL from private storage
        <img src={post.imageUrl} alt="Flyer do post" className="flyer" />
      )}
      <p className="description">{post.caption || "(sem legenda)"}</p>
    </section>
  );
}
