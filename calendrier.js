/*
 * Saint du jour, anniversaires de la famille + panneau de réglages (roue ⚙︎).
 * Tout est enregistré sur l'iPad (localStorage de Safari), jamais envoyé ailleurs.
 * JavaScript ES5 pour Safari iOS 12.
 */
(function () {
  'use strict';

  var CLE_ANNIVS = 'meteo-annivs';
  var CLE_VILLE = 'meteo-ville';
  var CLE_SAINTS = 'meteo-saints'; // 'tous' (défaut), 'famille' ou 'aucun'
  var HORIZON_JOURS = 30;
  var MAX_AFFICHES = 3;
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet',
              'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.',
                     'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  function $(id) { return document.getElementById(id); }

  function lire(cle, defaut) {
    try { var v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; }
    catch (e) { return defaut; }
  }
  function ecrire(cle, valeur) {
    try {
      if (valeur === null) { localStorage.removeItem(cle); }
      else { localStorage.setItem(cle, JSON.stringify(valeur)); }
    } catch (e) { /* ignoré */ }
  }

  function echapper(t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function annivs() { return lire(CLE_ANNIVS, []); }

  // ---------- Calcul des prochains anniversaires ----------

  function estBissextile(a) { return (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0; }

  // Date de l'anniversaire pour une année donnée (29 février -> 28 les autres années)
  function dateAnniv(p, annee) {
    var j = p.j;
    if (p.m === 2 && j === 29 && !estBissextile(annee)) { j = 28; }
    return new Date(annee, p.m - 1, j);
  }

  function prochains() {
    var maintenant = new Date(window.instantMeteo ? window.instantMeteo() : Date.now());
    var aujourdHui = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
    var liste = annivs().map(function (p) {
      var d = dateAnniv(p, aujourdHui.getFullYear());
      if (d < aujourdHui) { d = dateAnniv(p, aujourdHui.getFullYear() + 1); }
      var dans = Math.round((d - aujourdHui) / 86400000);
      var age = p.a ? d.getFullYear() - p.a : null;
      return { nom: p.nom, date: d, dans: dans, age: age };
    });
    liste.sort(function (x, y) { return x.dans - y.dans; });
    return liste;
  }

  function quand(x) {
    if (x.dans === 1) { return 'demain'; }
    if (x.dans < 7) { return 'dans ' + x.dans + ' jours'; }
    return 'le ' + x.date.getDate() + ' ' + MOIS_COURTS[x.date.getMonth()];
  }

  // ---------- Saint du jour ----------

  function sansAccents(t) {
    return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  // "Sts Pierre et Paul" -> ["pierre", "paul"] ; "Noël" -> []
  function prenomsDuSaint(saint) {
    var m = /^Ste?s? (.*)$/.exec(saint);
    if (!m) { return []; }
    return m[1].split(/, | et /).map(function (n) { return sansAccents(n.split(' ')[0]); });
  }

  function saintDuJour() {
    var d = new Date(window.instantMeteo ? window.instantMeteo() : Date.now());
    return (typeof SAINTS !== 'undefined') ? SAINTS[d.getMonth()][d.getDate() - 1] : '';
  }

  function modeSaints() {
    var v = lire(CLE_SAINTS, 'tous');
    return (v === 'famille' || v === 'aucun') ? v : 'tous';
  }

  // Membres de la famille dont c'est la fête aujourd'hui
  function fetesDuJour(saint) {
    var prenoms = prenomsDuSaint(saint);
    var vus = {};
    return annivs().filter(function (p) {
      var cle = sansAccents(p.nom.split(' ')[0]);
      if (vus[cle] || prenoms.indexOf(cle) < 0) { return false; }
      vus[cle] = true;
      return true;
    }).map(function (p) { return p.nom.split(' ')[0]; });
  }

  function afficherBandeau() {
    var el = $('annivs');
    var morceaux = [];
    var classe = '';

    var mode = modeSaints();
    if (mode !== 'aucun') {
      var saint = saintDuJour();
      var fetes = fetesDuJour(saint);
      if (fetes.length) {
        classe = 'fete';
        morceaux.push('🎉 Bonne fête ' + fetes.map(echapper).join(' et ') + ' !');
      } else if (saint && mode === 'tous') {
        morceaux.push('<span class="saint">' + echapper(saint) + '</span>');
      }
    }

    var liste = prochains();
    var duJour = liste.filter(function (x) { return x.dans === 0; });
    if (duJour.length) {
      classe = 'fete';
      morceaux.unshift('🎂 Joyeux anniversaire ' + duJour.map(function (x) {
        return echapper(x.nom) + (x.age ? ' (' + x.age + ' ans)' : '');
      }).join(' et ') + ' !');
    } else {
      var bientot = liste.filter(function (x) { return x.dans <= HORIZON_JOURS; }).slice(0, MAX_AFFICHES);
      if (bientot.length) {
        morceaux.push('🎂 ' + bientot.map(function (x) {
          return '<b>' + echapper(x.nom) + '</b> ' + quand(x) + (x.age ? ' (' + x.age + ' ans)' : '');
        }).join(' · '));
      }
    }

    el.className = classe;
    el.innerHTML = morceaux.join(' &nbsp;·&nbsp; ');
    afficherConfettis(duJour.length > 0);
  }

  // Confettis figés le jour d'un anniversaire
  function afficherConfettis(oui) {
    var el = $('confettis');
    if (!el) {
      el = document.createElement('div');
      el.id = 'confettis';
      document.body.appendChild(el);
    }
    if (!oui) { el.innerHTML = ''; return; }
    var couleurs = ['#ffcf6b', '#ff6b8b', '#6bd3ff', '#9bff8a', '#c58bff', '#ff9f5a'], html = '';
    for (var i = 0; i < 55; i++) {
      var x = Math.random() * 100, y = Math.pow(Math.random(), 3.2) * 100;   // surtout en haut, autour du bandeau
      var rond = Math.random() < 0.3, l = 5 + Math.random() * 6;
      html += '<i style="left:' + x.toFixed(1) + '%;top:' + y.toFixed(1) + '%;width:' + (rond ? l * 0.8 : l).toFixed(1) +
              'px;height:' + (rond ? l * 0.8 : l * 0.45).toFixed(1) + 'px;background:' + couleurs[i % couleurs.length] +
              ';border-radius:' + (rond ? '50%' : '1px') + ';-webkit-transform:rotate(' + Math.floor(Math.random() * 180) +
              'deg);transform:rotate(' + Math.floor(Math.random() * 180) + 'deg);opacity:' + (0.55 + Math.random() * 0.4).toFixed(2) +
              '"></i>';
    }
    el.innerHTML = html;
  }

  // ---------- Copier / coller la liste des anniversaires ----------
  // Format texte, une ligne par personne : « Prénom JJ/MM » ou « Prénom JJ/MM/AAAA »

  function deux(n) { return (n < 10 ? '0' : '') + n; }

  function listeEnTexte() {
    return annivs().slice().sort(function (x, y) { return (x.m - y.m) || (x.j - y.j); }).map(function (p) {
      return p.nom + ' ' + deux(p.j) + '/' + deux(p.m) + (p.a ? '/' + p.a : '');
    }).join('\n');
  }

  function copierListe() {
    var texte = listeEnTexte(), msg = $('r-transfert-message');
    if (!texte) { msg.textContent = 'Aucun anniversaire à copier.'; return; }
    // Safari iOS 12 n'a pas navigator.clipboard : on passe par une zone de texte sélectionnée
    var zone = document.createElement('textarea');
    zone.value = texte;
    zone.setAttribute('readonly', '');
    zone.style.position = 'fixed'; zone.style.top = '0'; zone.style.opacity = '0'; zone.style.fontSize = '16px';
    document.body.appendChild(zone);
    zone.focus();
    zone.setSelectionRange(0, texte.length);   // nécessaire sur iOS (select() ne suffit pas)
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(zone);
    var n = texte.split('\n').length;
    if (ok) {
      msg.textContent = n + ' anniversaire' + (n > 1 ? 's' : '') + ' copié' + (n > 1 ? 's' : '') + '. À coller dans un message, une note…';
    } else {   // repli : on affiche la liste pour une copie à la main
      $('r-zone-coller').className = '';
      $('r-texte').value = texte;
      $('r-texte').focus();
      $('r-texte').setSelectionRange(0, texte.length);
      msg.textContent = 'Copie automatique impossible : la liste est sélectionnée ci-dessus, copiez-la à la main.';
    }
  }

  function importerListe() {
    var lignes = $('r-texte').value.split(/\r?\n/), liste = annivs(), ajoutes = 0, ignorees = 0;
    for (var i = 0; i < lignes.length; i++) {
      var l = lignes[i].replace(/^\s+|\s+$/g, '');
      if (!l) { continue; }
      var m = /^(.+?)[\s,;:-]+(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{4}))?$/.exec(l);
      if (!m) { ignorees++; continue; }
      var nom = m[1].replace(/[\s,;:-]+$/, ''), j = +m[2], mo = +m[3], a = m[4] ? +m[4] : null;
      if (mo < 1 || mo > 12 || j < 1 || j > new Date(2024, mo, 0).getDate()) { ignorees++; continue; }
      var existe = liste.some(function (p) { return p.nom.toLowerCase() === nom.toLowerCase() && p.j === j && p.m === mo; });
      if (existe) { continue; }
      liste.push({ id: Date.now() + i, nom: nom, j: j, m: mo, a: a });
      ajoutes++;
    }
    ecrire(CLE_ANNIVS, liste);
    afficherListe();
    afficherBandeau();
    $('r-transfert-message').textContent = ajoutes + ' anniversaire' + (ajoutes > 1 ? 's' : '') + ' ajouté' + (ajoutes > 1 ? 's' : '') +
      (ignorees ? ' · ' + ignorees + ' ligne' + (ignorees > 1 ? 's' : '') + ' non comprise' + (ignorees > 1 ? 's' : '') + ' (format : Prénom JJ/MM/AAAA)' : '') + '.';
    if (ajoutes && !ignorees) { $('r-texte').value = ''; $('r-zone-coller').className = 'cache'; }
  }

  // ---------- Panneau de réglages ----------

  // ---------- Formulaire ----------

  function remplirSelects() {
    var j = '', m = '', i;
    for (i = 1; i <= 31; i++) { j += '<option value="' + i + '">' + i + '</option>'; }
    for (i = 0; i < 12; i++) { m += '<option value="' + (i + 1) + '">' + MOIS[i] + '</option>'; }
    $('r-jour').innerHTML = j;
    $('r-mois').innerHTML = m;
  }

  function marquerActif(conteneur, valeur) {
    var boutons = conteneur.getElementsByTagName('button');
    for (var i = 0; i < boutons.length; i++) {
      boutons[i].className = boutons[i].getAttribute('data-val') === String(valeur) ? 'actif' : '';
    }
  }

  // Renvoie la valeur du bouton touché dans un conteneur, ou null
  function valeurTouchee(e) {
    var el = e.target;
    while (el && el.tagName !== 'BUTTON') { el = el.parentNode; }
    return (el && !el.disabled) ? el.getAttribute('data-val') : null;
  }

  function afficherListe() {
    var liste = annivs().slice().sort(function (x, y) { return (x.m - y.m) || (x.j - y.j); });
    $('r-liste').innerHTML = liste.length ? liste.map(function (p) {
      return '<li><span>' + echapper(p.nom) + ' — ' + p.j + ' ' + MOIS[p.m - 1] + (p.a ? ' ' + p.a : '') +
             '</span><button class="suppr" data-id="' + p.id + '">Supprimer</button></li>';
    }).join('') : '<li class="vide">Aucun anniversaire pour l’instant.</li>';
  }

  function ouvrir() {
    $('r-ville').value = lire(CLE_VILLE, '') || '';
    marquerActif($('r-saints'), modeSaints());
    marquerActif($('r-animations'), lire('meteo-animations', 'oui') === 'non' ? 'non' : 'oui');
    marquerActif($('r-effets'), lire('meteo-effets', 'auto'));
    var verdict = lire('meteo-perf', '');
    $('r-effets-note').textContent = verdict === 'leger' ? 'Mesure automatique : cet iPad est un peu juste, version allégée.'
      : (verdict === 'complet' ? 'Mesure automatique : l’iPad est assez rapide, version complète.' : 'La fluidité sera mesurée à la première bourrasque de vent.');
    afficherListe();
    $('reglages').className = '';
  }
  function fermer() {
    $('reglages').className = 'cache';
    if (document.activeElement) { document.activeElement.blur(); } // ferme le clavier
  }

  function ajouter() {
    var nom = $('r-nom').value.replace(/^\s+|\s+$/g, '');
    var j = +$('r-jour').value, m = +$('r-mois').value;
    var a = parseInt($('r-annee').value, 10);
    if (!nom) { alerteForm('Indiquez un prénom.'); return; }
    if (j > new Date(2024, m, 0).getDate()) { alerteForm('Cette date n’existe pas.'); return; }
    if (isNaN(a) || a < 1900 || a > new Date().getFullYear()) { a = null; }
    var liste = annivs();
    liste.push({ id: Date.now(), nom: nom, j: j, m: m, a: a });
    ecrire(CLE_ANNIVS, liste);
    $('r-nom').value = '';
    $('r-annee').value = '';
    alerteForm('Anniversaire de ' + nom + ' ajouté.');
    afficherListe();
    afficherBandeau();
  }

  function alerteForm(t) { $('r-message').textContent = t; }

  function supprimer(id) {
    ecrire(CLE_ANNIVS, annivs().filter(function (p) { return String(p.id) !== String(id); }));
    afficherListe();
    afficherBandeau();
  }

  function enregistrerVille() {
    var v = $('r-ville').value.replace(/^\s+|\s+$/g, '');
    ecrire(CLE_VILLE, v || null);
    var ev = document.createEvent('Event'); // compatible iOS 12
    ev.initEvent('meteo:ville', false, false);
    document.dispatchEvent(ev);
    alerteVille(v ? 'Ville enregistrée : ' + v : 'Ville par défaut rétablie.');
  }
  function alerteVille(t) { $('r-ville-message').textContent = t; }

  // ---------- Démarrage ----------

  remplirSelects();
  afficherBandeau();
  setInterval(afficherBandeau, 10 * 60 * 1000); // passe au bon jour après minuit

  $('reglages-btn').addEventListener('click', ouvrir);
  $('r-fermer').addEventListener('click', fermer);
  $('r-recharger').addEventListener('click', function () { window.location.reload(); });
  $('r-ajouter').addEventListener('click', ajouter);
  $('r-copier').addEventListener('click', copierListe);
  $('r-coller').addEventListener('click', function () {
    var z = $('r-zone-coller');
    z.className = z.className ? '' : 'cache';
    if (!z.className) { $('r-texte').focus(); }
  });
  $('r-importer').addEventListener('click', importerListe);
  $('r-ville-ok').addEventListener('click', enregistrerVille);
  $('r-effets').addEventListener('click', function (e) {
    var v = valeurTouchee(e);
    if (!v) { return; }
    ecrire('meteo-effets', v);
    if (v === 'auto') { ecrire('meteo-perf', null); $('r-effets-note').textContent = 'La fluidité sera mesurée à la prochaine bourrasque de vent.'; }
    marquerActif($('r-effets'), v);
    var ev = document.createEvent('Event');
    ev.initEvent('meteo:effets', false, false);
    document.dispatchEvent(ev);
  });
  $('r-animations').addEventListener('click', function (e) {
    var v = valeurTouchee(e);
    if (!v) { return; }
    ecrire('meteo-animations', v);
    marquerActif($('r-animations'), v);
  });
  $('r-saints').addEventListener('click', function (e) {
    var v = valeurTouchee(e);
    if (!v) { return; }
    ecrire(CLE_SAINTS, v);
    marquerActif($('r-saints'), v);
    afficherBandeau();
  });
  $('r-liste').addEventListener('click', function (e) {
    var id = e.target.getAttribute('data-id');
    if (id) { supprimer(id); }
  });
})();
