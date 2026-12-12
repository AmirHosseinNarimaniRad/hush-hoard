/** URL of a sprite in public/sprites, respecting Vite's base path (GitHub Pages serves under /hush-hoard/). */
export function sprite(name: string): string {
  return `${import.meta.env.BASE_URL}sprites/${name}.webp`;
}
