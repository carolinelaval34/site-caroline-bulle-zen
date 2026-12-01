// Lecture et écriture des fichiers du site dans GitHub.
import { Erreur } from './outils.js';

async function api(env, chemin, options = {}) {
  const r = await fetch(`${env.GITHUB_API || 'https://api.github.com'}/repos/${env.GITHUB_REPO}${chemin}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'espace-admin',
      ...options.headers,
    },
  });
  if (!r.ok) {
    console.error('GitHub', r.status, chemin, await r.text());
    const erreur = new Erreur(502, "L'enregistrement est momentanément impossible. Réessayez dans quelques minutes.");
    erreur.github = r.status;
    throw erreur;
  }
  return r;
}

const envoyer = (env, chemin, corps, method = 'POST') =>
  api(env, chemin, { method, body: JSON.stringify(corps) }).then((r) => r.json());

const encoder = (chemin) => chemin.split('/').map(encodeURIComponent).join('/');

export async function lire(env, chemin) {
  const r = await api(env, `/contents/${encoder(chemin)}?ref=${env.GITHUB_BRANCH}`, {
    headers: { Accept: 'application/vnd.github.raw+json' },
  });
  return r;
}

export async function lister(env, dossier) {
  try {
    const r = await api(env, `/contents/${encoder(dossier)}?ref=${env.GITHUB_BRANCH}`);
    return await r.json();
  } catch (e) {
    if (e.github === 404) return [];
    throw e;
  }
}

/**
 * Enregistre plusieurs fichiers en un seul commit (donc une seule mise à jour du site).
 * Chaque fichier : { chemin, texte } | { chemin, base64 } | { chemin, supprimer: true }
 */
export async function enregistrer(env, message, fichiers) {
  const arbre = await Promise.all(
    fichiers.map(async (f) => {
      const entree = { path: f.chemin, mode: '100644', type: 'blob' };
      if (f.supprimer) return { ...entree, sha: null };
      if (f.base64) {
        const blob = await envoyer(env, '/git/blobs', { content: f.base64, encoding: 'base64' });
        return { ...entree, sha: blob.sha };
      }
      return { ...entree, content: f.texte };
    }),
  );

  // Nouvel essai si un autre commit est arrivé entre-temps (publication planifiée).
  for (let essai = 1; ; essai++) {
    const ref = await api(env, `/git/ref/heads/${env.GITHUB_BRANCH}`).then((r) => r.json());
    const parent = await api(env, `/git/commits/${ref.object.sha}`).then((r) => r.json());
    const tree = await envoyer(env, '/git/trees', { base_tree: parent.tree.sha, tree: arbre });
    const commit = await envoyer(env, '/git/commits', { message, tree: tree.sha, parents: [ref.object.sha] });
    try {
      await envoyer(env, `/git/refs/heads/${env.GITHUB_BRANCH}`, { sha: commit.sha }, 'PATCH');
      return;
    } catch (e) {
      if (e.github !== 422 || essai >= 3) throw e;
    }
  }
}
