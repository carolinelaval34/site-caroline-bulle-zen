// Connexion par e-mail et mot de passe.
//
// Le navigateur dérive une clé du mot de passe (PBKDF2, 600 000 itérations) :
// le mot de passe ne quitte jamais l'appareil. Le serveur ne conserve qu'une
// signature de cette clé, avec un sel aléatoire et le secret AUTH_SECRET.

import { Erreur, reponse, aleatoire, empreinte, signer, egal } from './outils.js';

const DUREE_LIEN = 30 * 60;
const DUREE_SESSION = 7 * 24 * 3600;
const FENETRE = 15 * 60;
const COOKIE = '__Host-session';

const normaliser = (email) => String(email ?? '').trim().toLowerCase();

const autorises = (env) => env.ADMIN_EMAILS.split(',').map(normaliser).filter(Boolean);

const cleValide = (cle) => typeof cle === 'string' && /^[0-9a-f]{64}$/.test(cle);

// Limite de tentatives par adresse IP (approximative : KV n'est pas transactionnel).
async function limiter(env, requete, action, maximum) {
  const ip = requete.headers.get('CF-Connecting-IP') ?? 'locale';
  const nom = `limite:${action}:${await empreinte(ip)}`;
  const nombre = Number(await env.ADMIN_KV.get(nom)) || 0;
  if (nombre >= maximum) {
    throw new Erreur(429, 'Trop de tentatives. Réessayez dans 15 minutes.');
  }
  await env.ADMIN_KV.put(nom, String(nombre + 1), { expirationTtl: FENETRE });
  return () => env.ADMIN_KV.delete(nom);
}

const cookie = (valeur, duree) =>
  `${COOKIE}=${valeur}; Path=/; Max-Age=${duree}; HttpOnly; Secure; SameSite=Strict`;

async function ouvrirSession(env, email, version) {
  const jeton = aleatoire();
  await env.ADMIN_KV.put(`session:${await empreinte(jeton)}`, JSON.stringify({ email, version }), {
    expirationTtl: DUREE_SESSION,
  });
  return reponse({ email }, 200, { 'Set-Cookie': cookie(jeton, DUREE_SESSION) });
}

const lireJeton = (requete) =>
  (requete.headers.get('Cookie') ?? '').match(new RegExp(`${COOKIE}=([0-9a-f]{64})`))?.[1];

export async function session(env, requete) {
  const jeton = lireJeton(requete);
  if (!jeton) return null;
  const s = await env.ADMIN_KV.get(`session:${await empreinte(jeton)}`, 'json');
  if (!s || !autorises(env).includes(s.email)) return null;
  // Un changement de mot de passe invalide les anciennes sessions.
  const compte = await env.ADMIN_KV.get(`compte:${s.email}`, 'json');
  return compte && compte.version === s.version ? s : null;
}

async function envoyerLien(env, email, lien) {
  const r = await fetch(`${env.KLAVIYO_API || 'https://a.klaviyo.com'}/api/events/`, {
    method: 'POST',
    headers: {
      Authorization: `Klaviyo-API-Key ${env.KLAVIYO_API_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      revision: '2024-10-15',
    },
    body: JSON.stringify({
      data: {
        type: 'event',
        attributes: {
          metric: { data: { type: 'metric', attributes: { name: 'Admin - Lien de connexion' } } },
          profile: { data: { type: 'profile', attributes: { email } } },
          properties: { lien },
          unique_id: aleatoire(16),
        },
      },
    }),
  });
  if (!r.ok) {
    console.error('Klaviyo', r.status, await r.text());
    throw new Erreur(502, "L'e-mail n'a pas pu être envoyé. Réessayez plus tard.");
  }
}

export async function demanderLien(env, requete, { email }) {
  await limiter(env, requete, 'lien', 5);
  const adresse = normaliser(email);
  // La réponse est identique, que l'adresse soit autorisée ou non.
  if (autorises(env).includes(adresse)) {
    const jeton = aleatoire();
    await env.ADMIN_KV.put(`lien:${await empreinte(jeton)}`, adresse, { expirationTtl: DUREE_LIEN });
    const parametres = new URLSearchParams({ jeton, email: adresse });
    await envoyerLien(env, adresse, `${env.SITE_URL}/admin/#${parametres}`);
  }
  return reponse({ ok: true });
}

export async function activer(env, requete, { jeton, cle }) {
  await limiter(env, requete, 'activation', 10);
  if (!cleValide(cle)) throw new Erreur(400, 'Demande invalide.');
  const nom = `lien:${await empreinte(String(jeton))}`;
  const email = await env.ADMIN_KV.get(nom);
  if (!email || !autorises(env).includes(email)) {
    throw new Erreur(400, 'Ce lien a expiré ou a déjà été utilisé. Demandez-en un nouveau.');
  }
  await env.ADMIN_KV.delete(nom);
  const sel = aleatoire(16);
  const version = aleatoire(8);
  await env.ADMIN_KV.put(
    `compte:${email}`,
    JSON.stringify({ sel, version, signature: await signer(env.AUTH_SECRET, `${sel}:${cle}`) }),
  );
  return ouvrirSession(env, email, version);
}

export async function connecter(env, requete, { email, cle }) {
  const reussite = await limiter(env, requete, 'connexion', 5);
  const adresse = normaliser(email);
  const compte = autorises(env).includes(adresse)
    ? await env.ADMIN_KV.get(`compte:${adresse}`, 'json')
    : null;
  const signature = await signer(env.AUTH_SECRET, `${compte?.sel}:${cle}`);
  if (!compte || !cleValide(cle) || !egal(signature, compte.signature)) {
    throw new Erreur(401, 'Adresse e-mail ou mot de passe incorrect.');
  }
  await reussite();
  return ouvrirSession(env, adresse, compte.version);
}

export async function deconnecter(env, requete) {
  const jeton = lireJeton(requete);
  if (jeton) await env.ADMIN_KV.delete(`session:${await empreinte(jeton)}`);
  return reponse({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
}
