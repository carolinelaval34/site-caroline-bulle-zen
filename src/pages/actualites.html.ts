import modele from '../templates/actualites.html?raw';
import carte from '../data/carte-occitanie.json';
import { image, echapper, pageHtml } from '../lib/medias';

interface Bouton { texte: string; type: 'telephone' | 'lien' | 'email'; destination: string }
interface Ville { nom: string; departement: string; lat: number; lon: number }
interface Actualite {
  titre: string;
  etiquette?: string;
  date: string;
  quand_ou?: string;
  description?: string;
  ville?: Ville | null;
  visible?: boolean;
  photos?: string[];
  boutons?: Bouton[];
}
interface Point { cle: string; numero: number; nom: string; x: number; y: number; aVenir: boolean }

const statut = (aVenir: boolean) => (aVenir ? '(à venir)' : '(passé)');

const fichiers = import.meta.glob<{ default: Actualite }>('/src/data/actualites/*.json', { eager: true });
const DEPARTEMENTS = new Set(carte.departements.map((d) => d.code));
// Cabinet de Caroline, affiché comme repère.
const JACOU = { lat: 43.6648, lon: 3.9138 };

function projeter({ lat, lon }: { lat: number; lon: number }) {
  const p = carte.projection;
  return {
    x: p.marge + (lon - p.lonMin) * p.cos * p.echelle,
    y: p.marge + (p.latMax - lat) * p.echelle,
  };
}

/** Un point numéroté par ville, écarté de ses voisins pour rester lisible. */
function placerPoints(evenements: Actualite[], aujourdhui: string) {
  const points: Point[] = [];
  // Les événements à venir sont en tête : une ville qui en a un est marquée « à venir ».
  for (const { ville, date } of evenements) {
    if (!ville || !DEPARTEMENTS.has(ville.departement)) continue;
    const cle = cleVille(ville);
    if (points.some((p) => p.cle === cle)) continue;
    let { x, y } = projeter(ville);
    for (let essai = 0; essai < 8 && points.some((p) => Math.hypot(p.x - x, p.y - y) < 46); essai++) {
      x += 34;
      y -= 22;
    }
    points.push({ cle, numero: points.length + 1, nom: ville.nom, x, y, aVenir: date >= aujourdhui });
  }
  return points;
}

const cleVille = (v: Ville) => `${v.departement}-${v.nom}`;

function dessinerCarte(points: Point[]) {
  const maison = projeter(JACOU);
  const departements = carte.departements
    .map((d) => `<path d="${d.trace}"><title>${echapper(d.nom)}</title></path>`)
    .join('');
  const reperes = points
    .map((p) => `
          <g class="point${p.aVenir ? '' : ' est-passe'}" data-ville="${echapper(p.cle)}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})" tabindex="0" role="button" aria-label="Voir les événements à ${echapper(p.nom)}">
            <circle class="point__halo" r="36" />
            <circle class="point__rond" r="22" />
            <text class="point__numero" dy="8">${p.numero}</text>
            <text class="point__nom" y="-34">${echapper(p.nom)} <tspan class="statut">${statut(p.aVenir)}</tspan></text>
          </g>`)
    .join('');

  return `
        <svg viewBox="0 0 ${carte.largeur} ${carte.hauteur}" role="group" aria-label="Carte de l'Occitanie avec le lieu des événements">
          <g class="departements">${departements}</g>
          <g class="maison" transform="translate(${maison.x.toFixed(1)} ${maison.y.toFixed(1)})">
            <circle r="9" />
            <text x="52" y="58">Jacou</text>
          </g>${reperes}
        </svg>`;
}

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

/** Vignette cliquable et fenêtre de détail d'un événement. */
async function evenement(a: Actualite, id: string, points: Point[], aVenir: boolean) {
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
  const point = a.ville ? points.find((p) => p.cle === cleVille(a.ville!)) : undefined;
  const boutons = (a.boutons ?? []).map(bouton).join('');
  const galerie = autres
    .map((p) => `<a href="${echapper(p.grande)}" target="_blank" rel="noopener"><img src="${echapper(p.petite)}" alt="${echapper(a.titre)}" loading="lazy" /></a>`)
    .join('');

  const vignette = `
        <li class="vignette${aVenir ? '' : ' est-passe'}" data-date="${echapper(a.date)}"${point ? ` data-ville="${echapper(point.cle)}"` : ''}>
          <button type="button" data-ouvrir="${id}" aria-haspopup="dialog">
            ${principale ? `<img src="${echapper(principale.petite)}" alt="" loading="lazy" />` : ''}
            <span class="vignette__texte">
              ${point ? `<span class="vignette__numero" aria-hidden="true">${point.numero}</span>` : ''}
              <span class="vignette__titre">${echapper(a.titre)}</span>
              <span class="statut">${statut(aVenir)}</span>
              <span class="vignette__date">${echapper(dateLisible)}${a.ville ? ` · ${echapper(a.ville.nom)}` : ''}</span>
              <span class="vignette__plus">Voir les infos</span>
            </span>
          </button>
        </li>`;

  const fenetre = `
    <dialog class="fiche${aVenir ? '' : ' est-passe'}" data-date="${echapper(a.date)}" id="${id}" aria-labelledby="${id}-titre">
      <button type="button" class="fiche__fermer" aria-label="Fermer">×</button>
      <div class="fiche__corps">
        ${principale ? `<a class="fiche__affiche" href="${echapper(principale.grande)}" target="_blank" rel="noopener"><img src="${echapper(principale.petite)}" alt="Affiche : ${echapper(a.titre)}" loading="lazy" /></a>` : ''}
        <div class="fiche__infos">
          <span class="fiche__etiquette">${echapper(a.etiquette || 'Événement')}</span>
          <h2 id="${id}-titre">${echapper(a.titre)} <span class="statut">${statut(aVenir)}</span></h2>
          <p class="fiche__date">${echapper(a.quand_ou || [dateLisible, a.ville?.nom].filter(Boolean).join(' · '))}</p>
          ${a.description ? `<p class="fiche__texte">${echapper(a.description).replace(/\r?\n/g, '<br>')}</p>` : ''}
          ${galerie ? `<div class="fiche__galerie">${galerie}</div>` : ''}
          ${boutons ? `<div class="fiche__boutons">${boutons}</div>` : ''}
        </div>
      </div>
    </dialog>`;

  return { vignette, fenetre };
}

export async function GET() {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const visibles = Object.values(fichiers)
    .map((f) => f.default)
    .filter((a) => a.visible !== false);

  // À venir : du plus proche au plus lointain. Passés : du plus récent au plus ancien.
  const aVenir = visibles.filter((a) => a.date >= aujourdhui).sort((a, b) => a.date.localeCompare(b.date));
  const passes = visibles.filter((a) => a.date < aujourdhui).sort((a, b) => b.date.localeCompare(a.date));
  // Tous les événements sont sur la carte : à venir d'abord, puis passés.
  const tous = [...aVenir, ...passes];
  const points = placerPoints(tous, aujourdhui);
  const evenements = await Promise.all(
    tous.map((a, i) => evenement(a, `evenement-${i}`, points, a.date >= aujourdhui)),
  );

  // Les villes de l'ouest vont à gauche de la carte, celles de l'est à droite,
  // pour que les traits ne la traversent pas. Sur mobile, l'ordre reste celui ci-dessus.
  const lieux = tous
    .map((a, rang) => ({ rang, ville: a.ville }))
    .sort((a, b) => (a.ville?.lon ?? Infinity) - (b.ville?.lon ?? Infinity));
  // Un événement seul se place du côté de sa ville.
  const moitie = lieux.length === 1
    ? Number((lieux[0].ville?.lon ?? 0) < 2.5)
    : Math.ceil(lieux.length / 2);
  const colonne = (cote: typeof lieux) =>
    cote
      .sort((a, b) => (b.ville?.lat ?? -Infinity) - (a.ville?.lat ?? -Infinity))
      .map(({ rang }) => evenements[rang].vignette.replace('<li ', `<li style="--rang:${rang}" `))
      .join('');

  const contenu = `
    <div class="plan">
      <ul class="plan__colonne plan__colonne--gauche">${colonne(lieux.slice(0, moitie))}</ul>
      <div class="plan__carte">${dessinerCarte(points)}
        <p class="plan__vide"${aVenir.length ? ' hidden' : ''}>De nouveaux événements arrivent bientôt.</p>
      </div>
      <ul class="plan__colonne plan__colonne--droite">${colonne(lieux.slice(moitie))}</ul>
      <svg class="plan__trait" aria-hidden="true"><path /></svg>
    </div>
    ${evenements.map((e) => e.fenetre).join('')}`;

  return pageHtml(modele.replace('<!--ACTUALITES-->', () => contenu));
}
