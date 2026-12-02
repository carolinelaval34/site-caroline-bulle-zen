// Page « Mes actualités » : lien entre les affiches et la carte, fenêtres de détail.
(() => {
  const plan = document.querySelector('.plan');
  if (!plan) return;
  const trait = plan.querySelector('.plan__trait path');
  const grandEcran = window.matchMedia('(min-width: 961px)');
  const tous = (selecteur) => [...document.querySelectorAll(selecteur)];

  // La mention « à venir » ou « passé » suit la date du jour, même sans mise à jour du site.
  const maintenant = new Date();
  const aujourdhui = [maintenant.getFullYear(), maintenant.getMonth() + 1, maintenant.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
  function marquer(element, passe) {
    element.classList.toggle('est-passe', passe);
    const mention = element.querySelector('.statut');
    if (mention) mention.textContent = passe ? '(passé)' : '(à venir)';
  }
  tous('.vignette, .fiche').forEach((e) => marquer(e, e.dataset.date < aujourdhui));
  plan.querySelectorAll('.point').forEach((p) => {
    marquer(p, vignettesDe(p.dataset.ville).every((v) => v.classList.contains('est-passe')));
  });

  function vignettesDe(ville) {
    return [...plan.querySelectorAll('.vignette')].filter((v) => v.dataset.ville === ville);
  }
  const pointDe = (ville) =>
    [...plan.querySelectorAll('.point')].find((p) => p.dataset.ville === ville);

  // ---------- Surbrillance ----------

  function eteindre() {
    plan.classList.remove('survol');
    tous('.actif').forEach((e) => e.classList.remove('actif'));
    trait.removeAttribute('d');
  }

  function relier(vignette, point) {
    if (!grandEcran.matches) return;
    const cadre = plan.getBoundingClientRect();
    const a = vignette.getBoundingClientRect();
    const b = point.querySelector('.point__rond').getBoundingClientRect();
    const aGauche = a.left < b.left;
    const x1 = (aGauche ? a.right : a.left) - cadre.left;
    const y1 = Math.min(Math.max(b.top + b.height / 2, a.top + 40), a.bottom - 40) - cadre.top;
    const x2 = (aGauche ? b.left : b.right) - cadre.left;
    const y2 = b.top + b.height / 2 - cadre.top;
    const milieu = (x1 + x2) / 2;
    trait.setAttribute('d', `M${x1} ${y1}C${milieu} ${y1} ${milieu} ${y2} ${x2} ${y2}`);
  }

  const survolSouris = (e) => e.pointerType === 'mouse' && grandEcran.matches;

  function allumer(vignettes, point) {
    eteindre();
    if (!vignettes.length) return;
    plan.classList.add('survol');
    vignettes.forEach((v) => v.classList.add('actif'));
    if (!point) return;
    point.classList.add('actif');
    relier(vignettes[0], point);
  }

  plan.querySelectorAll('.vignette').forEach((v) => {
    const activer = () => allumer([v], pointDe(v.dataset.ville));
    v.addEventListener('pointerenter', (e) => survolSouris(e) && activer());
    v.addEventListener('pointerleave', (e) => survolSouris(e) && eteindre());
    v.addEventListener('focusin', activer);
    v.addEventListener('focusout', eteindre);
  });

  plan.querySelectorAll('.point').forEach((p) => {
    const activer = () => allumer(vignettesDe(p.dataset.ville), p);
    const choisir = () => {
      const vignettes = vignettesDe(p.dataset.ville);
      activer();
      // Sur ordinateur, un seul événement : on ouvre directement sa fiche.
      if (grandEcran.matches && vignettes.length === 1) {
        vignettes[0].querySelector('button').click();
      } else {
        vignettes[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
    p.addEventListener('pointerenter', (e) => survolSouris(e) && activer());
    p.addEventListener('pointerleave', (e) => survolSouris(e) && eteindre());
    p.addEventListener('focus', activer);
    p.addEventListener('blur', eteindre);
    p.addEventListener('click', choisir);
    p.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      choisir();
    });
  });

  addEventListener('scroll', () => {
    const v = plan.querySelector('.vignette.actif');
    const p = plan.querySelector('.point.actif');
    if (v && p) relier(v, p);
  }, { passive: true });
  addEventListener('resize', eteindre);

  // ---------- Fenêtres de détail ----------

  tous('[data-ouvrir]').forEach((b) => b.addEventListener('click', () => {
    const fiche = document.getElementById(b.dataset.ouvrir);
    fiche.showModal();
    fiche.scrollTop = 0;
  }));
  tous('.fiche').forEach((fiche) => {
    fiche.querySelector('.fiche__fermer').addEventListener('click', () => fiche.close());
    // Un clic sur le fond sombre ferme la fenêtre.
    fiche.addEventListener('click', (e) => e.target === fiche && fiche.close());
    fiche.addEventListener('close', eteindre);
  });
})();
