import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';

// Toutes les images gérées depuis l'espace admin.
const fichiers = import.meta.glob<{ default: ImageMetadata }>(
  '/src/assets/medias/**/*.{jpg,jpeg,png,webp}',
  { eager: true },
);

/** Version allégée (WebP) d'une image de src/assets/medias, ou null si elle n'existe pas. */
export async function image(chemin: string, largeurMax: number) {
  const fichier = fichiers[`/src/assets/medias/${chemin}`];
  if (!fichier) {
    console.warn(`Image introuvable : ${chemin}`);
    return null;
  }
  const source = fichier.default;
  const resultat = await getImage({
    src: source,
    width: Math.min(largeurMax, source.width),
    format: 'webp',
  });
  return resultat.src;
}

export function echapper(texte: unknown) {
  return String(texte ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

export function pageHtml(html: string) {
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
