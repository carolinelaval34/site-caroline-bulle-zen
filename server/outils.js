// Fonctions communes de l'espace admin (Cloudflare Pages Functions).

export class Erreur extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

export function reponse(donnees, statut = 200, entetes = {}) {
  return new Response(JSON.stringify(donnees), {
    status: statut,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...entetes,
    },
  });
}

const encodeur = new TextEncoder();

export const hex = (octets) =>
  [...new Uint8Array(octets)].map((o) => o.toString(16).padStart(2, '0')).join('');

export const aleatoire = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));

export const empreinte = async (texte) =>
  hex(await crypto.subtle.digest('SHA-256', encodeur.encode(texte)));

export async function signer(secret, texte) {
  const cle = await crypto.subtle.importKey(
    'raw', encodeur.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', cle, encodeur.encode(texte)));
}

/** Comparaison à durée constante. */
export function egal(a, b) {
  if (a.length !== b.length) return false;
  let ecart = 0;
  for (let i = 0; i < a.length; i++) ecart |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return ecart === 0;
}
