/** Shared by the service worker, which serves the copies, and the pages, which ask for some to be kept. */

/** Agendas seen in the last week. */
export const AGENDA_COPIES = "agenda-pages";
/** Pages of the saved Events and the list of them. Only the pages write here. */
export const SAVED_COPIES = "saved-pages";
/** Marks a request for a page to be kept, which must come from the network. */
export const COPY_HEADER = "x-offline-copy";

export const copiedAt = (copy: Response): Date => new Date(copy.headers.get("date") ?? 0);

/** Writes in the page when it was copied, for the offline notice. */
export async function stampCopy(copy: Response): Promise<Response> {
  const html = await copy.text();
  const headers = new Headers(copy.headers);
  // The body is no longer the one they describe.
  headers.delete("content-encoding");
  headers.delete("content-length");
  return new Response(html.replace("<html", `<html data-copied-at="${copiedAt(copy).toISOString()}"`), {
    status: copy.status,
    headers,
  });
}
