import modele from '../templates/accueil.html?raw';
import parametres from '../data/parametres.json';
import { image, echapper, pageHtml } from '../lib/medias';

// La page d'accueil reste en HTML : seules les deux photos sont remplacées.
export async function GET() {
  const accueil = (await image(parametres.photo_accueil, 1080)) ?? '/photocaroline.webp';
  const aPropos = (await image(parametres.photo_a_propos, 1080)) ?? '/photocaroline.webp';

  return pageHtml(
    modele
      .replace('{{PHOTO_ACCUEIL}}', () => echapper(accueil))
      .replace('{{PHOTO_A_PROPOS}}', () => echapper(aPropos)),
  );
}
