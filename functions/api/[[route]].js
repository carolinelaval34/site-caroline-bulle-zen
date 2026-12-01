import { Erreur, reponse } from '../../server/outils.js';
import * as auth from '../../server/auth.js';
import * as contenu from '../../server/contenu.js';

const REGLAGES = [
  'ADMIN_KV', 'ADMIN_EMAILS', 'SITE_URL', 'GITHUB_REPO', 'GITHUB_BRANCH',
  'AUTH_SECRET', 'GITHUB_TOKEN', 'KLAVIYO_API_KEY',
];

export async function onRequest({ request, env }) {
  try {
    const manquants = REGLAGES.filter((nom) => !env[nom]);
    if (manquants.length) {
      console.error('Réglages manquants :', manquants.join(', '));
      throw new Erreur(503, "L'espace admin n'est pas encore configuré.");
    }

    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname.replace(/^\/api\//, '').replace(/\/$/, '')}`;

    let corps = {};
    if (request.method !== 'GET') {
      // Protection contre les requêtes envoyées depuis un autre site.
      if (request.headers.get('Origin') !== url.origin) throw new Erreur(403, 'Demande refusée.');
      if (request.method === 'POST') {
        corps = await request.json().catch(() => null);
        if (!corps || typeof corps !== 'object') throw new Erreur(400, 'Demande invalide.');
      }
    }

    // Routes accessibles sans être connecté.
    if (route === 'POST lien') return await auth.demanderLien(env, request, corps);
    if (route === 'POST activer') return await auth.activer(env, request, corps);
    if (route === 'POST connexion') return await auth.connecter(env, request, corps);
    if (route === 'POST deconnexion') return await auth.deconnecter(env, request);

    const session = await auth.session(env, request);
    if (!session) throw new Erreur(401, 'Veuillez vous connecter.');

    if (route === 'GET session') return reponse({ email: session.email });
    if (route === 'GET contenu') return await contenu.toutLire(env);
    if (route === 'GET image') return await contenu.lireImage(env, url.searchParams.get('chemin') ?? '');
    if (route === 'POST photo') return await contenu.changerPhoto(env, corps);
    if (route === 'POST actualite') return await contenu.enregistrerActualite(env, corps);
    if (route === 'DELETE actualite') {
      return await contenu.supprimerActualite(env, url.searchParams.get('id') ?? '');
    }
    throw new Erreur(404, 'Introuvable.');
  } catch (e) {
    if (e instanceof Erreur) return reponse({ erreur: e.message }, e.statut);
    console.error(e);
    return reponse({ erreur: 'Une erreur est survenue. Réessayez.' }, 500);
  }
}
