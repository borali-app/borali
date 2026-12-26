/** An Instagram @username or a link; anything else stays as text. */
export function Social({ text }: { text: string }) {
  const username = /^@([\w.]+)$/.exec(text)?.[1];
  const href = username ? `https://www.instagram.com/${username}/` : /^https?:\/\//i.test(text) ? text : null;
  return href ? (
    <a href={href} rel="noopener nofollow">
      {text}
    </a>
  ) : (
    text
  );
}
