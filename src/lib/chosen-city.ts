const KEY = "borali:city";

/** The slug of the City chosen on this device. */
export function readChosenCity(): string | null {
  try {
    const slug = localStorage.getItem(KEY);
    // It goes into addresses.
    return slug && /^[a-z0-9-]+$/.test(slug) ? slug : null;
  } catch {
    return null;
  }
}

export function rememberCity(slug: string): void {
  try {
    localStorage.setItem(KEY, slug);
  } catch {
    // With storage blocked, the City is asked for every time.
  }
}
