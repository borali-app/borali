import type { ImageStore, Image } from "@/use-cases/images";

export function fakeImageStore(): ImageStore & { published: string[]; storedCount(): number } {
  const posts = new Map<string, Image>();
  const published: string[] = [];
  const read = (path: string) => {
    const image = posts.get(path);
    if (!image) throw new Error(`Image ${path} does not exist`);
    return image;
  };
  return {
    published,
    storedCount: () => posts.size,
    async storePostImage(name, image) {
      posts.set(name, image);
      return name;
    },
    readPostImage: async (path) => read(path),
    postImageUrl: async (path) => (read(path), `https://posts.exemplo/${path}`),
    async deletePostImages(paths) {
      for (const path of paths) posts.delete(path);
    },
    async publishFlyer(path) {
      read(path);
      published.push(path);
      return `https://flyers.exemplo/${path}`;
    },
    async publishImage(name) {
      published.push(name);
      return `https://flyers.exemplo/${name}`;
    },
    publishedImageName: (url) => /^https:\/\/flyers\.exemplo\/(.+)$/.exec(url)?.[1] ?? null,
    async deletePublishedImage(name) {
      if (published.includes(name)) published.splice(published.indexOf(name), 1);
    },
  };
}

export const testFlyer: Image = { bytes: new Uint8Array([1, 2, 3]), type: "image/png" };
