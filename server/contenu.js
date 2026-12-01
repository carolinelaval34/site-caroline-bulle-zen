// Paramètres (photos) et actualités.
import { Erreur, reponse, aleatoire } from './outils.js';
import { lire, lister, enregistrer } from './github.js';

const PARAMETRES = 'src/data/parametres.json';
const ACTUALITES = 'src/data/actualites';
const MEDIAS = 'src/assets/medias';

const CHAMPS_PHOTO = {
  photo_accueil: "photo du haut de l'accueil",
  photo_a_propos: 'photo de la section À propos',
};

const CHEMIN_IMAGE = /^(photos|actualites)\/[\w-]+\.(jpg|jpeg|png|webp)$/;
const IDENTIFIANT = /^[a-z0-9-]{1,80}$/;

const enJson = (objet) => JSON.stringify(objet, null, 2) + '\n';

/** Prépare une image JPEG reçue du navigateur (déjà redimensionnée). */
function nouvelleImage(dossier, base64) {
  if (typeof base64 !== 'string' || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new Erreur(400, "Cette image n'est pas valide.");
  }
  if (base64.length > 4_000_000) throw new Erreur(400, 'Cette image est trop lourde.');
  const chemin = `${dossier}/${new Date().toISOString().slice(0, 10)}-${aleatoire(4)}.jpg`;
  return { chemin, fichier: { chemin: `${MEDIAS}/${chemin}`, base64 } };
}

export async function toutLire(env) {
  const [parametres, liste] = await Promise.all([
    lire(env, PARAMETRES).then((r) => r.json()),
    lister(env, ACTUALITES),
  ]);
  const actualites = await Promise.all(
    liste
      .filter((f) => f.name.endsWith('.json'))
      .map(async (f) => ({
        ...(await lire(env, f.path).then((r) => r.json())),
        id: f.name.slice(0, -5),
      })),
  );
  actualites.sort((a, b) => b.date.localeCompare(a.date));
  return reponse({ parametres, actualites });
}

export async function lireImage(env, chemin) {
  if (!CHEMIN_IMAGE.test(chemin)) throw new Erreur(400, 'Image inconnue.');
  const r = await lire(env, `${MEDIAS}/${chemin}`);
  const type = chemin.endsWith('.png') ? 'png' : chemin.endsWith('.webp') ? 'webp' : 'jpeg';
  return new Response(r.body, {
    headers: {
      'Content-Type': `image/${type}`,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function changerPhoto(env, { champ, image }) {
  if (!Object.hasOwn(CHAMPS_PHOTO, champ)) throw new Erreur(400, 'Demande invalide.');
  const parametres = await lire(env, PARAMETRES).then((r) => r.json());
  const { chemin, fichier } = nouvelleImage('photos', image);
  parametres[champ] = chemin;
  await enregistrer(env, `admin : nouvelle ${CHAMPS_PHOTO[champ]}`, [
    fichier,
    { chemin: PARAMETRES, texte: enJson(parametres) },
  ]);
  return reponse({ parametres });
}

const texte = (valeur, maximum) => String(valeur ?? '').trim().slice(0, maximum);

function verifierBouton(b) {
  const bouton = { texte: texte(b?.texte, 60), type: b?.type, destination: texte(b?.destination, 500) };
  const { type, destination } = bouton;
  if (!bouton.texte || !destination) throw new Erreur(400, 'Chaque bouton doit avoir un texte et une destination.');
  const valide =
    (type === 'telephone' && /^\+?[\d .()-]{6,20}$/.test(destination)) ||
    (type === 'email' && /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(destination)) ||
    (type === 'lien' && /^(https?:\/\/)?[^\s/:]+\.[a-z]{2,}([/?#]\S*)?$/i.test(destination));
  if (!valide) throw new Erreur(400, `La destination du bouton « ${bouton.texte} » n'est pas valide.`);
  return bouton;
}

function verifierVille(v) {
  if (!v) return null;
  const ville = {
    nom: texte(v.nom, 80),
    departement: texte(v.departement, 3),
    lat: v.lat,
    lon: v.lon,
  };
  const valide =
    ville.nom &&
    /^(\d{2,3}|2[AB])$/.test(ville.departement) &&
    Number.isFinite(ville.lat) && Math.abs(ville.lat) <= 90 &&
    Number.isFinite(ville.lon) && Math.abs(ville.lon) <= 180;
  if (!valide) throw new Erreur(400, 'Choisissez la ville dans la liste proposée.');
  return ville;
}

function identifiant(titre) {
  const base = titre
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'evenement'}-${aleatoire(3)}`;
}

export async function enregistrerActualite(env, corps) {
  const titre = texte(corps.titre, 120);
  const date = texte(corps.date, 10);
  if (!titre) throw new Erreur(400, 'Le titre est obligatoire.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    throw new Erreur(400, 'La date est obligatoire.');
  }
  if (corps.id && !IDENTIFIANT.test(corps.id)) throw new Erreur(400, 'Demande invalide.');

  const recues = Array.isArray(corps.photos) ? corps.photos : [];
  if (!recues.length) throw new Erreur(400, 'Ajoutez au moins une photo.');
  if (recues.length > 6) throw new Erreur(400, '6 photos maximum par événement.');

  const fichiers = [];
  const photos = recues.map((p) => {
    if (p?.chemin) {
      if (!CHEMIN_IMAGE.test(p.chemin)) throw new Erreur(400, 'Photo inconnue.');
      return p.chemin;
    }
    const { chemin, fichier } = nouvelleImage('actualites', p?.donnees);
    fichiers.push(fichier);
    return chemin;
  });

  const boutons = Array.isArray(corps.boutons) ? corps.boutons : [];
  if (boutons.length > 2) throw new Erreur(400, '2 boutons maximum par événement.');

  const actualite = {
    titre,
    etiquette: texte(corps.etiquette, 30) || 'Événement',
    date,
    quand_ou: texte(corps.quand_ou, 120),
    description: texte(corps.description, 1500),
    ville: verifierVille(corps.ville),
    visible: corps.visible !== false,
    photos,
    boutons: boutons.map(verifierBouton),
  };

  const id = corps.id || identifiant(titre);
  fichiers.push({ chemin: `${ACTUALITES}/${id}.json`, texte: enJson(actualite) });
  await enregistrer(env, `admin : événement « ${titre} »`, fichiers);
  return reponse({ actualite: { ...actualite, id } });
}

export async function supprimerActualite(env, id) {
  if (!IDENTIFIANT.test(id)) throw new Erreur(400, 'Demande invalide.');
  await enregistrer(env, `admin : suppression de l'événement ${id}`, [
    { chemin: `${ACTUALITES}/${id}.json`, supprimer: true },
  ]);
  return reponse({ ok: true });
}
