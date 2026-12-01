const $ = (selecteur, racine = document) => racine.querySelector(selecteur);
const $$ = (selecteur, racine = document) => [...racine.querySelectorAll(selecteur)];

let donnees = { parametres: {}, actualites: [] };
let photos = []; // photos de l'événement en cours : { chemin } ou { donnees }
let idEnCours = null;
let jetonActivation = null;
const apercusLocaux = new Map(); // images envoyées pendant cette visite

// ---------- Outils ----------

let minuterie;
function message(texte, erreur = false) {
  const zone = $('#message');
  clearTimeout(minuterie);
  zone.textContent = texte;
  zone.classList.toggle('erreur', erreur);
  zone.hidden = !texte;
  if (texte) minuterie = setTimeout(() => (zone.hidden = true), 8000);
}

async function api(route, corps, methode = corps ? 'POST' : 'GET') {
  const r = await fetch(`/api/${route}`, {
    method: methode,
    headers: corps ? { 'Content-Type': 'application/json' } : {},
    body: corps ? JSON.stringify(corps) : undefined,
  }).catch(() => {
    throw new Error('Connexion internet impossible.');
  });
  const resultat = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !$('#admin').hidden) montrerPorte('form-connexion');
    throw new Error(resultat.erreur || 'Une erreur est survenue.');
  }
  return resultat;
}

/** Exécute une action en bloquant le bouton et en affichant les erreurs. */
async function occuper(bouton, action) {
  const libelle = bouton.textContent;
  bouton.disabled = true;
  bouton.textContent = 'Un instant…';
  message('');
  try {
    await action();
  } catch (e) {
    message(e.message, true);
  } finally {
    bouton.disabled = false;
    bouton.textContent = libelle;
  }
}

/** Le mot de passe est transformé ici : il n'est jamais envoyé au serveur. */
async function deriver(email, motDePasse) {
  const encodeur = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', encodeur.encode(motDePasse.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encodeur.encode(`bulle-zen:${email.trim().toLowerCase()}`) },
    base,
    256,
  );
  return [...new Uint8Array(bits)].map((o) => o.toString(16).padStart(2, '0')).join('');
}

/** Redimensionne et compresse une photo avant l'envoi. */
async function preparerImage(fichier) {
  const url = URL.createObjectURL(fichier);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error(`« ${fichier.name} » ne peut pas être lue. Utilisez une photo JPG ou PNG.`);
    });
    const echelle = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const toile = document.createElement('canvas');
    toile.width = Math.round(image.naturalWidth * echelle);
    toile.height = Math.round(image.naturalHeight * echelle);
    const dessin = toile.getContext('2d');
    dessin.fillStyle = '#fff';
    dessin.fillRect(0, 0, toile.width, toile.height);
    dessin.drawImage(image, 0, 0, toile.width, toile.height);
    const blob = await new Promise((ok) => toile.toBlob(ok, 'image/jpeg', 0.85));
    const base64 = await new Promise((ok) => {
      const lecteur = new FileReader();
      lecteur.onload = () => ok(lecteur.result.split(',')[1]);
      lecteur.readAsDataURL(blob);
    });
    return { donnees: base64, apercu: URL.createObjectURL(blob) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const source = (chemin) => apercusLocaux.get(chemin) ?? `/api/image?chemin=${encodeURIComponent(chemin)}`;

// ---------- Connexion ----------

function montrerPorte(formulaire) {
  $('#admin').hidden = true;
  $('#connexion').hidden = false;
  $$('#connexion form').forEach((f) => (f.hidden = f.id !== formulaire));
}

async function ouvrirAdmin() {
  donnees = await api('contenu');
  $('#connexion').hidden = true;
  $('#admin').hidden = false;
  afficherParametres();
  afficherListe();
  choisirOnglet('parametres');
}

$$('[data-vers]').forEach((b) => b.addEventListener('click', () => {
  message('');
  montrerPorte(b.dataset.vers);
}));

function surEnvoi(formulaire, action) {
  $(formulaire).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    occuper(e.submitter ?? $('.principal', f), () => action(f.elements, f));
  });
}

surEnvoi('#form-connexion', async (champs, f) => {
  const email = champs.email.value;
  await api('connexion', { email, cle: await deriver(email, champs.motdepasse.value) });
  f.reset();
  await ouvrirAdmin();
});

surEnvoi('#form-lien', async (champs, f) => {
  await api('lien', { email: champs.email.value });
  f.reset();
  montrerPorte('form-connexion');
  message('Si cette adresse est autorisée, un e-mail vient de partir. Le lien reste valable 30 minutes.');
});

surEnvoi('#form-activation', async (champs, f) => {
  const email = champs.email.value;
  if (champs.motdepasse.value !== champs.confirmation.value) {
    throw new Error('Les deux mots de passe sont différents.');
  }
  await api('activer', { jeton: jetonActivation, cle: await deriver(email, champs.motdepasse.value) });
  f.reset();
  await ouvrirAdmin();
  message('Votre mot de passe est créé.');
});

$('#deconnexion').addEventListener('click', (e) => occuper(e.target, async () => {
  await api('deconnexion', {});
  location.reload();
}));

// ---------- Onglets ----------

function choisirOnglet(nom) {
  $$('[data-onglet]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.onglet === nom));
  $$('#admin main > section').forEach((s) => (s.hidden = s.id !== nom));
  montrerListe();
}
$$('[data-onglet]').forEach((b) => b.addEventListener('click', () => choisirOnglet(b.dataset.onglet)));

// ---------- Paramètres ----------

function afficherParametres() {
  $$('[data-champ]').forEach((carte) => {
    $('img', carte).src = source(donnees.parametres[carte.dataset.champ]);
    $('.principal', carte).hidden = true;
    $('input', carte).value = '';
  });
}

$$('[data-champ]').forEach((carte) => {
  let choisie = null;
  const valider = $('.principal', carte);

  $('input', carte).addEventListener('change', async (e) => {
    const fichier = e.target.files[0];
    if (!fichier) return;
    try {
      choisie = await preparerImage(fichier);
      $('img', carte).src = choisie.apercu;
      valider.hidden = false;
      message('Vérifiez l’aperçu puis mettez la photo en ligne.');
    } catch (erreur) {
      message(erreur.message, true);
    }
  });

  valider.addEventListener('click', () => occuper(valider, async () => {
    const champ = carte.dataset.champ;
    const { parametres } = await api('photo', { champ, image: choisie.donnees });
    apercusLocaux.set(parametres[champ], choisie.apercu);
    donnees.parametres = parametres;
    valider.hidden = true;
    $('input', carte).value = '';
    message('Photo enregistrée. Votre site se met à jour dans quelques minutes.');
  }));
});

// ---------- Actualités ----------

function element(balise, proprietes = {}, ...enfants) {
  const e = Object.assign(document.createElement(balise), proprietes);
  e.append(...enfants);
  return e;
}

function montrerListe() {
  $('#vue-liste').hidden = false;
  $('#form-actualite').hidden = true;
}

function afficherListe() {
  const lignes = donnees.actualites.map((a) => {
    const date = new Date(`${a.date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const passe = a.date < new Date().toISOString().slice(0, 10);
    const etat = [date, passe ? 'passé' : 'à venir', a.visible === false ? 'masqué' : 'visible'].join(' · ');
    const modifier = element('button', { type: 'button', textContent: 'Modifier' });
    modifier.addEventListener('click', () => ouvrirFormulaire(a));
    const supprimer = element('button', { type: 'button', className: 'discret', textContent: 'Supprimer' });
    supprimer.addEventListener('click', () => {
      if (!confirm(`Supprimer « ${a.titre} » ?`)) return;
      occuper(supprimer, async () => {
        await api(`actualite?id=${encodeURIComponent(a.id)}`, undefined, 'DELETE');
        donnees.actualites = donnees.actualites.filter((x) => x.id !== a.id);
        afficherListe();
        message('Événement supprimé. Votre site se met à jour dans quelques minutes.');
      });
    });
    return element('li', {},
      element('img', { src: a.photos?.[0] ? source(a.photos[0]) : '', alt: '' }),
      element('div', { className: 'infos' },
        element('h2', { textContent: a.titre }),
        element('p', { className: 'aide', textContent: etat })),
      modifier, supprimer);
  });
  $('#liste').replaceChildren(...(lignes.length ? lignes : [element('li', { className: 'vide', textContent: 'Aucun événement pour le moment.' })]));
}

function afficherVignettes() {
  $('#vignettes').replaceChildren(...photos.map((p, i) => {
    const retirer = element('button', { type: 'button', className: 'discret', textContent: 'Retirer' });
    retirer.addEventListener('click', () => { photos.splice(i, 1); afficherVignettes(); });
    const li = element('li', {}, element('img', { src: p.apercu ?? source(p.chemin), alt: `Photo ${i + 1}` }));
    if (i === 0) {
      li.append(element('span', { className: 'aide', textContent: 'Principale' }));
    } else {
      const premiere = element('button', { type: 'button', className: 'discret', textContent: 'Mettre en premier' });
      premiere.addEventListener('click', () => { photos.unshift(...photos.splice(i, 1)); afficherVignettes(); });
      li.append(premiere);
    }
    li.append(retirer);
    return li;
  }));
}

const LIBELLES = {
  telephone: ['Numéro de téléphone', '06 12 34 56 78'],
  lien: ['Adresse de la page', 'https://…'],
  email: ['Adresse e-mail', 'contact@exemple.fr'],
};

function ajouterBouton(valeurs = { texte: '', type: 'telephone', destination: '' }) {
  const ligne = $('#modele-bouton').content.firstElementChild.cloneNode(true);
  const champ = (role) => $(`[data-role="${role}"]`, ligne);
  champ('texte').value = valeurs.texte;
  champ('type').value = valeurs.type;
  champ('destination').value = valeurs.destination;
  const adapter = () => {
    [champ('libelle').textContent, champ('destination').placeholder] = LIBELLES[champ('type').value];
  };
  champ('type').addEventListener('change', adapter);
  champ('retirer').addEventListener('click', () => {
    ligne.remove();
    $('#ajouter-bouton').hidden = false;
  });
  adapter();
  $('#boutons').append(ligne);
  $('#ajouter-bouton').hidden = $('#boutons').children.length >= 2;
}

// ---------- Ville (annuaire officiel des communes) ----------

let villeChoisie = null;
let attente;
const champVille = $('#form-actualite').elements.ville;
const suggestions = $('#suggestions');
const caseEnLigne = $('#form-actualite').elements.en_ligne;
const AIDE_VILLE = "Écrivez la ville ou le code postal, puis choisissez dans la liste. La carte couvre l'Occitanie.";

function adapterVille() {
  champVille.disabled = caseEnLigne.checked;
  if (caseEnLigne.checked) choisirVille(null);
}
caseEnLigne.addEventListener('change', adapterVille);

function choisirVille(ville, codePostal) {
  villeChoisie = ville;
  champVille.value = ville?.nom ?? '';
  suggestions.hidden = true;
  $('#aide-ville').textContent = ville
    ? `Ville choisie : ${ville.nom} (${codePostal || `département ${ville.departement}`})`
    : AIDE_VILLE;
}

champVille.addEventListener('input', () => {
  villeChoisie = null;
  suggestions.hidden = true;
  clearTimeout(attente);
  const saisie = champVille.value.trim();
  $('#aide-ville').textContent = AIDE_VILLE;
  const chiffres = /^\d+$/.test(saisie);
  // Un code postal est recherché une fois ses 5 chiffres saisis.
  if (chiffres ? saisie.length !== 5 : saisie.length < 2) return;
  attente = setTimeout(async () => {
    try {
      const critere = chiffres ? `codePostal=${saisie}` : `nom=${encodeURIComponent(saisie)}&boost=population&limit=6`;
      const adresse = `https://geo.api.gouv.fr/communes?${critere}&fields=nom,centre,codeDepartement,codesPostaux`;
      const communes = await (await fetch(adresse)).json();
      if (champVille.value.trim() !== saisie) return; // réponse périmée
      suggestions.replaceChildren(...communes.map((c) => {
        // Une grande ville a plusieurs codes postaux : on montre alors son département.
        const codePostal = chiffres ? saisie : c.codesPostaux.length === 1 ? c.codesPostaux[0] : '';
        const detail = codePostal || `département ${c.codeDepartement}`;
        const bouton = element('button', { type: 'button', textContent: `${c.nom} (${detail})` });
        bouton.addEventListener('click', () => choisirVille({
          nom: c.nom,
          departement: c.codeDepartement,
          lon: c.centre.coordinates[0],
          lat: c.centre.coordinates[1],
        }, codePostal));
        return element('li', {}, bouton);
      }));
      suggestions.hidden = !communes.length;
      if (!communes.length) $('#aide-ville').textContent = 'Aucune commune trouvée. Vérifiez la saisie.';
    } catch {
      $('#aide-ville').textContent = 'La recherche de ville est indisponible. Réessayez dans un instant.';
    }
  }, 250);
});

function ouvrirFormulaire(a) {
  const f = $('#form-actualite');
  f.reset();
  idEnCours = a?.id ?? null;
  $('#titre-formulaire').textContent = a ? 'Modifier l’événement' : 'Nouvel événement';
  for (const nom of ['titre', 'date', 'quand_ou', 'etiquette', 'description']) {
    f.elements[nom].value = a?.[nom] ?? '';
  }
  f.elements.visible.checked = a?.visible !== false;
  clearTimeout(attente);
  choisirVille(a?.ville ?? null);
  caseEnLigne.checked = Boolean(a) && !a.ville;
  adapterVille();
  photos = (a?.photos ?? []).map((chemin) => ({ chemin }));
  afficherVignettes();
  $('#boutons').replaceChildren();
  $('#ajouter-bouton').hidden = false;
  (a?.boutons ?? []).forEach(ajouterBouton);
  $('#vue-liste').hidden = true;
  f.hidden = false;
  scrollTo(0, 0);
}

$('#ajouter').addEventListener('click', () => ouvrirFormulaire());
$('#annuler').addEventListener('click', montrerListe);
$('#ajouter-bouton').addEventListener('click', () => ajouterBouton());

$('#ajout-photos').addEventListener('change', async (e) => {
  const fichiers = [...e.target.files];
  e.target.value = '';
  try {
    for (const fichier of fichiers) {
      if (photos.length >= 6) throw new Error('6 photos maximum par événement.');
      photos.push(await preparerImage(fichier));
      afficherVignettes();
    }
  } catch (erreur) {
    message(erreur.message, true);
  }
});

surEnvoi('#form-actualite', async (champs) => {
  if (!photos.length) throw new Error('Ajoutez au moins une photo.');
  if (!champs.en_ligne.checked && !villeChoisie) {
    throw new Error('Indiquez la ville et choisissez-la dans la liste, ou cochez « Événement en ligne ».');
  }
  const envoyees = [...photos];
  const { actualite } = await api('actualite', {
    id: idEnCours,
    titre: champs.titre.value,
    date: champs.date.value,
    quand_ou: champs.quand_ou.value,
    etiquette: champs.etiquette.value,
    description: champs.description.value,
    ville: villeChoisie,
    visible: champs.visible.checked,
    photos: envoyees.map((p) => (p.chemin ? { chemin: p.chemin } : { donnees: p.donnees })),
    boutons: $$('.ligne-bouton').map((l) => Object.fromEntries(
      ['texte', 'type', 'destination'].map((r) => [r, $(`[data-role="${r}"]`, l).value]),
    )),
  });
  envoyees.forEach((p, i) => p.apercu && apercusLocaux.set(actualite.photos[i], p.apercu));
  donnees.actualites = [actualite, ...donnees.actualites.filter((a) => a.id !== actualite.id)]
    .sort((a, b) => b.date.localeCompare(a.date));
  afficherListe();
  montrerListe();
  message('Événement enregistré. Votre site se met à jour dans quelques minutes.');
});

// ---------- Démarrage ----------

async function demarrer() {
  const lien = new URLSearchParams(location.hash.slice(1));
  if (lien.get('jeton')) {
    jetonActivation = lien.get('jeton');
    history.replaceState(null, '', location.pathname);
    montrerPorte('form-activation');
    $('#form-activation').elements.email.value = lien.get('email') ?? '';
    return;
  }
  try {
    await api('session');
  } catch (e) {
    montrerPorte('form-connexion');
    if (e.message !== 'Veuillez vous connecter.') message(e.message, true);
    return;
  }
  await ouvrirAdmin().catch((e) => {
    montrerPorte('form-connexion');
    message(e.message, true);
  });
}

// Un lien reçu par e-mail peut s'ouvrir dans l'onglet déjà affiché.
addEventListener('hashchange', demarrer);
demarrer();
