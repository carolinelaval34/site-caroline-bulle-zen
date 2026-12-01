import modele from '../templates/actualites.html?raw';
import { image, echapper, pageHtml } from '../lib/medias';

interface Bouton { texte: string; type: 'telephone' | 'lien' | 'email'; destination: string }
interface Actualite {
  titre: string;
  etiquette?: string;
  date: string;
  quand_ou?: string;
  description?: string;
  visible?: boolean;
  photos?: string[];
  boutons?: Bouton[];
}

const fichiers = import.meta.glob<{ default: Actualite }>('/src/data/actualites/*.json', { eager: true });

function bouton({ texte, type, destination }: Bouton) {
  if (!texte || !destination) return '';
  let href: string;
  let externe = '';
  if (type === 'telephone') {
    href = 'tel:' + destination.replace(/[^\d+]/g, '');
  } else if (type === 'email') {
    href = 'mailto:' + destination.trim();
  } else {
    href = /^https?:\/\//i.test(destination) ? destination : 'https://' + destination;
    externe = ' target="_blank" rel="noopener"';
  }
  return `<a href="${echapper(href)}"${externe} class="btn btn--outline">${echapper(texte)}</a>`;
}

async function carte(a: Actualite) {
  const photos = (
    await Promise.all(
      (a.photos ?? []).map(async (p) => {
        const petite = await image(p, 800);
        return petite ? { petite, grande: (await image(p, 1600))! } : null;
      }),
    )
  ).filter((p) => p !== null);

  const [principale, ...autres] = photos;
  const dateLisible = new Date(`${a.date}T12:00:00Z`).toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  const boutons = (a.boutons ?? []).map(bouton).join('');
  const galerie = autres
    .map((p) => `<a href="${echapper(p.grande)}" target="_blank" rel="noopener"><img src="${echapper(p.petite)}" alt="${echapper(a.titre)}" loading="lazy" /></a>`)
    .join('');

  return `
      <div class="actu-card">
        ${principale ? `<img src="${echapper(principale.petite)}" alt="${echapper(a.titre)}" class="actu-card__img" loading="lazy" />` : ''}
        <div class="actu-card__body">
          <span class="actu-card__tag">${echapper(a.etiquette || 'Événement')}</span>
          <h2 class="actu-card__title">${echapper(a.titre)}</h2>
          <p class="actu-card__date">${echapper(a.quand_ou || dateLisible)}</p>
          ${a.description ? `<p class="actu-card__text">${echapper(a.description).replace(/\r?\n/g, '<br>')}</p>` : ''}
          ${galerie ? `<div class="actu-card__galerie">${galerie}</div>` : ''}
          ${boutons ? `<div class="actu-card__boutons">${boutons}</div>` : ''}
        </div>
      </div>`;
}

export async function GET() {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const visibles = Object.values(fichiers)
    .map((f) => f.default)
    .filter((a) => a.visible !== false);

  // À venir : du plus proche au plus lointain. Puis les passés, du plus récent au plus ancien.
  const aVenir = visibles.filter((a) => a.date >= aujourdhui).sort((a, b) => a.date.localeCompare(b.date));
  const passes = visibles.filter((a) => a.date < aujourdhui).sort((a, b) => b.date.localeCompare(a.date));
  const cartes = await Promise.all([...aVenir, ...passes].map(carte));

  const contenu = cartes.length
    ? `<div class="actu-grid">${cartes.join('')}\n    </div>`
    : '<p class="actu-empty">De nouveaux événements arrivent bientôt.</p>';

  return pageHtml(modele.replace('<!--ACTUALITES-->', () => contenu));
}
