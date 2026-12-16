/*
 * Météo maison : écran de prévisions pour un vieil iPad (Safari iOS 12).
 * Écrit en JavaScript "ES5" (var, function) pour rester compatible.
 * Données : Open-Meteo (gratuit, sans clé). https://open-meteo.com
 *
 * Réglage du lieu dans l'URL :
 *   index.html?ville=Lyon
 *   index.html?lat=45.76&lon=4.84&nom=Maison
 */
(function () {
  'use strict';

  var LIEU_PAR_DEFAUT = { nom: 'Paris', lat: 48.8566, lon: 2.3522 };
  var RAFRAICHIR_MS = 15 * 60 * 1000;      // nouvelles prévisions toutes les 15 min
  var REESSAYER_MS = 2 * 60 * 1000;        // en cas d'échec réseau
  var RECHARGER_PAGE_MS = 6 * 3600 * 1000; // rechargement complet (évite les fuites mémoire)
  var CLE_CACHE = 'meteo-cache-v1';
  var VENT_VENTEUX = 28;      // km/h de vent moyen (15 nœuds) : journée signalée en jaune
  var VENT_FORT = 46;         // km/h (25 nœuds) : en orange

  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var JOURS_COURTS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet',
              'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  // ---------- Petits utilitaires ----------

  function $(id) { return document.getElementById(id); }

  function lireStockage(cle) {
    try { var v = localStorage.getItem(cle); return v ? JSON.parse(v) : null; }
    catch (e) { return null; }
  }
  function ecrireStockage(cle, valeur) {
    try { localStorage.setItem(cle, JSON.stringify(valeur)); } catch (e) { /* ignoré */ }
  }

  function deuxChiffres(n) { return (n < 10 ? '0' : '') + n; }
  function heureMinute(d) { return deuxChiffres(d.getHours()) + 'h' + deuxChiffres(d.getMinutes()); }
  function arrondi(t) { var r = Math.round(t); return (r === 0 ? 0 : r) + '°'; } // évite "-0°"
  function decimal(x) { return x.toFixed(1).replace('.', ','); }

  // "2026-12-16" -> Date locale (on évite le parsing ISO qui passe en UTC)
  function dateDuJour(s) {
    var p = s.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  function obtenirJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) { throw new Error('HTTP ' + r.status); }
      return r.json();
    });
  }

  // ---------- Codes météo WMO -> icône + libellé ----------

  function decrire(code, estJour) {
    var nuit = estJour === 0;
    if (code === 0) { return { i: nuit ? '🌙' : '☀️', t: 'Ciel dégagé' }; }
    if (code === 1) { return { i: nuit ? '🌙' : '🌤️', t: 'Plutôt ensoleillé' }; }
    if (code === 2) { return { i: nuit ? '☁️' : '⛅', t: 'Éclaircies' }; }
    if (code === 3) { return { i: '☁️', t: 'Couvert' }; }
    // l'emoji 🌫️ d'Apple est un carré gris flou qui ressemble à une image cassée
    if (code === 45 || code === 48) { return { i: '☁️', t: 'Brouillard' }; }
    if (code >= 51 && code <= 55) { return { i: '🌦️', t: 'Bruine' }; }
    if (code === 56 || code === 57) { return { i: '🌧️', t: 'Bruine verglaçante' }; }
    if (code === 61) { return { i: '🌧️', t: 'Pluie faible' }; }
    if (code === 63) { return { i: '🌧️', t: 'Pluie' }; }
    if (code === 65) { return { i: '🌧️', t: 'Forte pluie' }; }
    if (code === 66 || code === 67) { return { i: '🌧️', t: 'Pluie verglaçante' }; }
    if (code === 71 || code === 73) { return { i: '🌨️', t: 'Neige' }; }
    if (code === 75) { return { i: '❄️', t: 'Fortes chutes de neige' }; }
    if (code === 77) { return { i: '🌨️', t: 'Grains de neige' }; }
    if (code >= 80 && code <= 82) { return { i: '🌦️', t: 'Averses' }; }
    if (code === 85 || code === 86) { return { i: '🌨️', t: 'Averses de neige' }; }
    if (code === 95) { return { i: '⛈️', t: 'Orages' }; }
    if (code === 96 || code === 99) { return { i: '⛈️', t: 'Orages avec grêle' }; }
    return { i: '❔', t: '' };
  }

  // ---------- Lieu ----------

  function trouverLieu() {
    var q = new URLSearchParams(window.location.search);
    // La ville réglée sur l'iPad (roue ⚙︎) passe avant celle de l'adresse
    var villeReglee = lireStockage('meteo-ville');
    if (villeReglee) { return lieuDepuisVille(villeReglee); }
    var lat = parseFloat(q.get('lat'));
    var lon = parseFloat(q.get('lon'));
    if (!isNaN(lat) && !isNaN(lon)) {
      return Promise.resolve({ nom: q.get('nom') || '', lat: lat, lon: lon });
    }
    var ville = q.get('ville');
    if (!ville) { return Promise.resolve(LIEU_PAR_DEFAUT); }
    return lieuDepuisVille(ville);
  }

  function lieuDepuisVille(ville) {
    var cle = 'meteo-lieu:' + ville.toLowerCase();
    var connu = lireStockage(cle);
    if (connu) { return Promise.resolve(connu); }

    var url = 'https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=' +
              encodeURIComponent(ville);
    return obtenirJSON(url).then(function (d) {
      if (!d.results || !d.results.length) { throw new Error('Ville introuvable : ' + ville); }
      var r = d.results[0];
      var lieu = { nom: r.name, lat: r.latitude, lon: r.longitude };
      ecrireStockage(cle, lieu);
      return lieu;
    });
  }

  function urlPrevisions(lieu) {
    return 'https://api.open-meteo.com/v1/forecast' +
      '?latitude=' + lieu.lat + '&longitude=' + lieu.lon +
      '&timezone=auto&forecast_days=9' +   // aujourd'hui, demain + 7 jours
      '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,' +
      'precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset';
  }

  // ---------- Affichage ----------

  function libelleCarte(decalage, dateStr) {
    var d = dateDuJour(dateStr);
    var nom = decalage === 0 ? 'Aujourd’hui' : (decalage === 1 ? 'Demain' : '');
    return '<b>' + nom + '</b> · ' + JOURS[d.getDay()] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()];
  }

  // Parapluie en SVG (l'emoji 🌂 est violet et ne se recolore pas) ; couleur via CSS
  function iconeParapluie(classe) {
    var dessin;
    if (classe === 'sec') {
      // parapluie fermé : pointe, toile repliée, sangle, poignée
      dessin = '<g transform="rotate(32 12 12)"><path d="M12 1v2.5"/>' +
               '<path d="M12 3.5Q15.6 10 14.6 15.5H9.4Q8.4 10 12 3.5z"/><path d="M10 12h4"/>' +
               '<path d="M12 15.5v4.5a2 2 0 0 1-4 0"/></g>';
    } else {
      dessin = '<path d="M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9z"/><path d="M12 12v7a2 2 0 0 1-4 0"/>' +
               (classe === 'pluie' ? '<path d="M5 15v2M19 15v2M16 18v2"/>' : '');
    }
    return '<svg class="parapluie ' + classe + '" width="22" height="22" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + dessin + '</svg>';
  }

  // Vent : trois traits qui s'enroulent (l'emoji 💨 ressemble à une bouffée de fumée)
  function iconeVent() {
    return '<svg class="vent" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M3 8h9.5a2.5 2.5 0 1 0-2.4-3.2"/>' +
      '<path d="M3 12h15a3 3 0 1 1-2.9 3.8"/>' +
      '<path d="M3 16h6"/></svg>';
  }

  // Résumé de la pluie pour un jour donné, à partir des prévisions horaires.
  // Pour aujourd'hui, on ne regarde que les heures à venir.
  function resumePluie(donnees, dateStr, depuisIndex) {
    var h = donnees.hourly;
    var heures = [], mm = 0, probaMax = 0, neige = 0;
    for (var i = depuisIndex; i < h.time.length; i++) {
      if (h.time[i].slice(0, 10) !== dateStr) { continue; }
      var p = h.precipitation_probability[i] || 0;
      var q = h.precipitation[i] || 0;
      mm += q;
      if (p > probaMax) { probaMax = p; }
      if (p >= 50 || q >= 0.3) {
        heures.push(+h.time[i].slice(11, 13));
        var c = h.weather_code[i];
        if ((c >= 71 && c <= 77) || c === 85 || c === 86) { neige++; }
      }
    }
    if (heures.length) {
      var de = heures[0], a = heures[heures.length - 1] + 1;
      var quand = heures.length >= 16 ? 'toute la journée' : 'de ' + de + 'h à ' + a + 'h';
      var quoi = neige * 2 >= heures.length ? '❄️ Neige probable ' : iconeParapluie('pluie') + 'Pluie probable ';
      return { pluie: true, texte: quoi + quand +
               (mm >= 0.1 ? ' · ' + decimal(mm) + ' mm' : '') };
    }
    if (probaMax >= 20) {
      return { pluie: false, texte: iconeParapluie('risque') + 'Faible risque d’averse (' + probaMax + ' %)' };
    }
    return { pluie: false, texte: iconeParapluie('sec') + 'Pas de pluie prévue' };
  }

  function afficherCarte(numCarte, index, donnees) {
    var j = donnees.daily;
    var desc = decrire(j.weather_code[index], 1);
    var depuis = numCarte === 0 ? indexHeureCourante(donnees) : 0;
    var pluie = resumePluie(donnees, j.time[index], depuis);
    var pluieProba = j.precipitation_probability_max[index];
    var details = '💧 ' + (pluieProba == null ? '–' : pluieProba + ' %') +
                  ' &nbsp; ' + iconeVent() + Math.round(j.wind_speed_10m_max[index]) + ' km/h';

    $('carte-' + numCarte).innerHTML =
      '<div class="icone">' + desc.i + '</div>' +
      '<div class="infos">' +
        '<div class="titre">' + libelleCarte(numCarte, j.time[index]) + '</div>' +
        '<div class="temps">' + desc.t + '</div>' +
        '<div class="minmax">' +
          '<span class="min">' + arrondi(j.temperature_2m_min[index]) + '</span>' +
          '<span class="sep">/</span>' +
          '<span class="max">' + arrondi(j.temperature_2m_max[index]) + '</span>' +
        '</div>' +
        '<div class="pluie-resume' + (pluie.pluie ? ' oui' : '') + '">' + pluie.texte + '</div>' +
        '<div class="details">' + details + '</div>' +
      '</div>';
  }

  // Journée venteuse : icône + vent moyen max, sinon rien (la ligne garde sa hauteur)
  function ventDuJour(j, k) {
    var vent = Math.round(j.wind_speed_10m_max[k]);
    if (vent < VENT_VENTEUX) { return '&nbsp;'; }
    var classe = vent >= VENT_FORT ? 'fort' : 'venteux';
    return '<span class="' + classe + '">' + iconeVent() + vent + ' km/h</span>';
  }

  // Les 7 jours qui suivent les deux cartes (à partir d'après-demain)
  function afficherSemaine(j, debut) {
    var html = '';
    for (var k = debut; k < Math.min(debut + 7, j.time.length); k++) {
      var d = dateDuJour(j.time[k]);
      var nom = JOURS_COURTS[d.getDay()] + ' ' + d.getDate();
      var proba = j.precipitation_probability_max[k] || 0;
      html += '<div class="jour">' +
        '<div class="nom">' + nom + '</div>' +
        '<div class="ico">' + decrire(j.weather_code[k], 1).i + '</div>' +
        '<div class="temps-jour"><span class="tmin">' + arrondi(j.temperature_2m_min[k]) + '</span>' +
          '<span class="sep">/</span><span class="tmax">' + arrondi(j.temperature_2m_max[k]) + '</span></div>' +
        '<div class="pluie' + (proba >= 50 ? ' oui' : '') + '">💧 ' + proba + ' %</div>' +
        '<div class="vent-jour">' + ventDuJour(j, k) + '</div>' +
      '</div>';
    }
    $('semaine').innerHTML = html;
  }

  // Index de l'heure en cours dans les données horaires (heure locale du lieu)
  function indexHeureCourante(donnees) {
    var local = new Date(Date.now() + donnees.utc_offset_seconds * 1000);
    var cle = local.toISOString().slice(0, 13); // "2026-12-16T14"
    var t = donnees.hourly.time;
    for (var i = 0; i < t.length; i++) {
      if (t[i].slice(0, 13) === cle) { return i; }
    }
    return 0;
  }

  // Minutes entre deux heures locales "AAAA-MM-JJTHH:MM" (calcul en UTC pour éviter les décalages)
  function minutesEntre(a, b) {
    function ms(t) { return Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10), +t.slice(11, 13), +t.slice(14, 16)); }
    return (ms(b) - ms(a)) / 60000;
  }

  // Fond sombre pour la nuit, d'après les vraies heures de lever et de coucher du soleil
  function dessinerNuits(donnees, debut, xMin, xMax, pas, yHaut, yBas) {
    var d = donnees.daily;
    if (!d.sunrise || !d.sunset) { return ''; }
    var t0 = donnees.hourly.time[debut];
    function xt(t) { return xMin + minutesEntre(t0, t) / 60 * pas; }
    function borne(v) { return Math.max(xMin, Math.min(xMax, v)); }

    // nuits : [coucher du jour j, lever du jour j+1], plus la nuit avant le premier lever
    var nuits = [[-1e9, xt(d.sunrise[0])]];
    for (var j = 0; j < d.sunset.length; j++) {
      nuits.push([xt(d.sunset[j]), j + 1 < d.sunrise.length ? xt(d.sunrise[j + 1]) : 1e9]);
    }
    var s = '';
    for (var k = 0; k < nuits.length; k++) {
      var a = borne(nuits[k][0]), b = borne(nuits[k][1]);
      if (b - a > 1) {
        s += '<rect x="' + a + '" y="' + yHaut + '" width="' + (b - a) + '" height="' + (yBas - yHaut) +
             '" fill="#070c18" fill-opacity="0.55"/>';
      }
    }
    // heures de lever / coucher, en petit, côté jour
    function hm(t) { return (+t.slice(11, 13)) + 'h' + t.slice(14, 16); }
    for (j = 0; j < d.sunrise.length; j++) {
      var xl = xt(d.sunrise[j]), xc = xt(d.sunset[j]);
      if (xl > xMin + 30 && xl < xMax - 60) {
        s += '<text x="' + (xl + 5) + '" y="' + (yHaut + 13) + '" font-size="12" fill="#e0b860">lever ' +
             hm(d.sunrise[j]) + '</text>';
      }
      if (xc > xMin + 60 && xc < xMax - 30) {
        s += '<text x="' + (xc - 5) + '" y="' + (yHaut + 13) + '" font-size="12" fill="#e0b860" text-anchor="end">coucher ' +
             hm(d.sunset[j]) + '</text>';
      }
    }
    return s;
  }

  // Courbe de température + barres de probabilité de pluie, en SVG fait main
  function afficherGraphique(donnees) {
    var conteneur = $('graphique');
    var W = conteneur.clientWidth;
    var H = conteneur.clientHeight;
    if (W < 50 || H < 80) { conteneur.innerHTML = ''; tailleDessinee = W + 'x' + H; return; }

    var h = donnees.hourly;
    var debut = indexHeureCourante(donnees);
    var n = Math.min(25, h.time.length - debut);
    if (n < 2) { return; }

    var gauche = 22, droite = 22;
    var hautIcones = 34;            // rangée d'icônes en haut
    var hautValeurs = 40;           // place pour les valeurs au-dessus de la courbe (et lever/coucher)
    var basHeures = 24;             // libellés des heures en bas
    var hautPluie = Math.max(30, Math.round(H * 0.2));
    var yHautCourbe = hautIcones + hautValeurs;
    var yBasCourbe = H - basHeures - hautPluie - 10;
    var yBasPluie = H - basHeures;
    var pas = (W - gauche - droite) / (n - 1);

    var temps = [], tMin = Infinity, tMax = -Infinity, i;
    for (i = 0; i < n; i++) {
      var t = h.temperature_2m[debut + i];
      temps.push(t);
      if (t < tMin) { tMin = t; }
      if (t > tMax) { tMax = t; }
    }
    if (tMax - tMin < 4) { var mil = (tMax + tMin) / 2; tMin = mil - 2; tMax = mil + 2; }

    function x(k) { return gauche + k * pas; }
    function y(t) { return yBasCourbe - (t - tMin) / (tMax - tMin) * (yBasCourbe - yHautCourbe); }

    var s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '">' +
      '<defs><linearGradient id="degrade" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffb86b" stop-opacity="0.35"/>' +
      '<stop offset="1" stop-color="#ffb86b" stop-opacity="0"/>' +
      '</linearGradient></defs>';

    s += dessinerNuits(donnees, debut, x(0), x(n - 1), pas, hautIcones, yBasPluie);

    // Séparateurs de minuit
    for (i = 1; i < n; i++) {
      var heure = h.time[debut + i].slice(11, 13);
      if (heure === '00') {
        s += '<line x1="' + x(i) + '" y1="' + hautIcones + '" x2="' + x(i) + '" y2="' + yBasPluie +
             '" stroke="#3b475c" stroke-dasharray="4 4"/>';   // le nom du jour est sur l'axe, à minuit
      }
    }

    // Barres de pluie (probabilité)
    var largeurBarre = Math.max(4, pas * 0.6);
    for (i = 0; i < n; i++) {
      var p = h.precipitation_probability[debut + i] || 0;
      if (p > 0) {
        var hb = p / 100 * hautPluie;
        s += '<rect x="' + (x(i) - largeurBarre / 2) + '" y="' + (yBasPluie - hb) + '" width="' + largeurBarre +
             '" height="' + hb + '" rx="2" fill="#4a90e2" fill-opacity="' + (0.35 + 0.5 * p / 100) + '"/>';
      }
    }
    s += '<line x1="' + gauche + '" y1="' + yBasPluie + '" x2="' + (W - droite) + '" y2="' + yBasPluie +
         '" stroke="#2a3550"/>';   // la légende est dans le titre du bloc (index.html)

    // Courbe de température
    var ligne = '';
    for (i = 0; i < n; i++) { ligne += (i ? ' L' : 'M') + x(i).toFixed(1) + ' ' + y(temps[i]).toFixed(1); }
    s += '<path d="' + ligne + ' L' + x(n - 1).toFixed(1) + ' ' + yBasCourbe + ' L' + x(0) + ' ' + yBasCourbe +
         ' Z" fill="url(#degrade)"/>';
    s += '<path d="' + ligne + '" fill="none" stroke="#ffb86b" stroke-width="3" stroke-linejoin="round"/>';

    // Libellés aux heures rondes (0h, 3h, 6h…) : minuit tombe toujours sur une graduation,
    // où l'on écrit le nom du jour. « Maint. » au début, sans collision avec la graduation suivante.
    for (i = 0; i < n; i++) {
      var hh = +h.time[debut + i].slice(11, 13);
      if (i !== 0 && (hh % 3 !== 0 || i < 2)) { continue; }
      var xi = x(i);
      var desc = decrire(h.weather_code[debut + i], h.is_day[debut + i]);
      s += '<text x="' + xi + '" y="' + (hautIcones - 6) + '" text-anchor="middle" font-size="24">' + desc.i + '</text>';
      s += '<circle cx="' + xi + '" cy="' + y(temps[i]) + '" r="4" fill="#ffb86b"/>';
      s += '<text x="' + xi + '" y="' + (y(temps[i]) - 10) + '" text-anchor="middle" font-size="18" fill="#e8eef7">' +
           arrondi(temps[i]) + '</text>';
      if (i > 0 && hh === 0) {
        s += '<text x="' + xi + '" y="' + (H - 5) + '" text-anchor="middle" font-size="15" font-weight="600" ' +
             'fill="#e8eef7">' + JOURS[dateDuJour(h.time[debut + i].slice(0, 10)).getDay()] + '</text>';
      } else {
        s += '<text x="' + xi + '" y="' + (H - 5) + '" text-anchor="middle" font-size="15" fill="#8a97ab">' +
             (i === 0 ? 'Maint.' : hh + 'h') + '</text>';
      }
    }

    s += '</svg>';
    conteneur.innerHTML = s;
    tailleDessinee = W + 'x' + H;
  }

  // Si la mise en page bouge après coup (polices, rotation…), on redessine le graphique
  var tailleDessinee = '';
  setInterval(function () {
    var c = $('graphique');
    if (dernieresDonnees && c.clientWidth + 'x' + c.clientHeight !== tailleDessinee) {
      afficherGraphique(dernieresDonnees);
    }
  }, 1000);

  // ---------- Décors fixes selon le temps qu'il fait (pas d'animation : l'iPad reste au frais) ----------

  function hasard(min, max) { return min + Math.random() * (max - min); }

  // ----- Neige -----

  // Chemin lissé (Catmull-Rom -> Bézier) passant par une liste de points [x, y]
  function cheminLisse(pts) {
    var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
      d += ' C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ' ' + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + ' ' +
           (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ' ' + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + ' ' +
           p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
    }
    return d;
  }

  // Épaisseur de neige le long d'un bord (repère 0..200) : plus épaisse dans les coins, quelques bosses
  function profilNeige(base, coins, nbBosses, ampBosses) {
    var bosses = [];
    for (var b = 0; b < nbBosses; b++) { bosses.push([hasard(15, 185), hasard(8, 22), hasard(0.4, 1) * ampBosses]); }
    var pts = [];
    for (var x = 0; x <= 200; x += 5) {
      var h = base + coins * (Math.exp(-Math.pow(x / 28, 2)) + Math.exp(-Math.pow((200 - x) / 28, 2)));
      for (b = 0; b < bosses.length; b++) { h += bosses[b][2] * Math.exp(-Math.pow((x - bosses[b][0]) / bosses[b][1], 2)); }
      pts.push([x, h + hasard(-0.6, 0.6)]);
    }
    return pts;
  }

  var numeroSvg = 0;

  // Couche de neige posée sur le dessus d'un bloc (repère 200 x 24, le bord du bloc est à y = 14).
  // Bosses irrégulières, bouts arrondis qui retombent sur les côtés.
  function chapeauNeige() {
    var id = 'nc' + (numeroSvg++);
    var prof = profilNeige(4.5, 0, 7, 5.5);
    var dessus = prof.map(function (p) {
      var bout = Math.min(1, p[0] / 7, (200 - p[0]) / 7);          // 0 aux extrémités -> bouts arrondis
      return [p[0], 14 - p[1] * Math.sqrt(Math.max(bout, 0))];
    });
    var dessous = [];
    for (var x = 200; x >= 0; x -= 8) { dessous.push([x, 14 + hasard(0.8, 3.5)]); }   // la neige déborde un peu
    return '<svg class="chapeau" viewBox="0 0 200 24" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffffff"/><stop offset="0.6" stop-color="#eef4fc"/>' +
      '<stop offset="1" stop-color="#b9cbe5"/></linearGradient></defs>' +
      '<path d="' + cheminLisse(dessus) + ' ' + cheminLisse(dessous).replace('M', 'L') + ' Z" fill="url(#' + id + ')"/>' +
      '<path d="' + cheminLisse(dessus) + '" fill="none" stroke="#fff" stroke-width="1.3" vector-effect="non-scaling-stroke"/>' +
      '</svg>';
  }

  // Flocon à six branches
  function flocon(taille) {
    var branche = '<path d="M12 12V2M12 5l-2.2-2.2M12 5l2.2-2.2M12 8.5l-3-3M12 8.5l3-3"/>', g = '';
    for (var r = 0; r < 360; r += 60) { g += '<g transform="rotate(' + r + ' 12 12)">' + branche + '</g>'; }
    return '<svg width="' + taille.toFixed(1) + '" height="' + taille.toFixed(1) + '" viewBox="0 0 24 24" fill="none" ' +
           'stroke="#fff" stroke-width="1.4" stroke-linecap="round">' + g + '</svg>';
  }

  function flocons() {
    var html = '';
    for (var i = 0; i < 34; i++) {
      var proche = Math.random() < 0.18;                       // quelques gros flocons flous, « près de l'œil »
      var t = proche ? hasard(18, 30) : hasard(6, 14);
      html += '<i class="flocon" style="left:' + hasard(0, 98).toFixed(1) + '%;top:' + hasard(0, 97).toFixed(1) +
              '%;opacity:' + (proche ? hasard(0.25, 0.45) : hasard(0.45, 0.9)).toFixed(2) +
              ';-webkit-transform:rotate(' + hasard(0, 60).toFixed(0) + 'deg);transform:rotate(' + hasard(0, 60).toFixed(0) + 'deg)' +
              (proche ? ';-webkit-filter:blur(1.5px);filter:blur(1.5px)' : '') + '">' + flocon(t) + '</i>';
    }
    return '<div class="givre"></div>' + html;
  }

  // Gouttes d'eau posées sur la vitre de l'iPad.
  // Chaque goutte a une forme irrégulière ; sa taille (font-size) règle aussi ses reflets et son ombre (en em).
  function formeGoutte() {
    function v() { return hasard(42, 58).toFixed(0) + '%'; }
    return v() + ' ' + v() + ' ' + v() + ' ' + v() + ' / ' + hasard(44, 54).toFixed(0) + '% ' +
           hasard(44, 54).toFixed(0) + '% ' + hasard(50, 58).toFixed(0) + '% ' + hasard(50, 58).toFixed(0) + '%';
  }

  function uneGoutte(x, y, t, classe) {
    return '<i class="' + classe + '" style="left:' + x.toFixed(2) + '%;top:' + y.toFixed(2) + '%;font-size:' + t.toFixed(1) +
           'px;width:1em;height:' + hasard(0.9, 1.12).toFixed(2) + 'em;border-radius:' + formeGoutte() + '"></i>';
  }

  function gouttesSurVitre() {
    var html = '', i;
    // bruine : une multitude de micro-gouttelettes
    for (i = 0; i < 30; i++) { html += uneGoutte(hasard(0, 100), hasard(0, 100), hasard(1.5, 3.5), 'goutte micro'); }
    // petites et moyennes gouttes
    for (i = 0; i < 20; i++) { html += uneGoutte(hasard(0, 100), hasard(0, 100), hasard(5, 11), 'goutte'); }
    for (i = 0; i < 6; i++) { html += uneGoutte(hasard(0, 100), hasard(0, 100), hasard(12, 19), 'goutte'); }
    // quelques grosses gouttes
    for (i = 0; i < 3; i++) { html += uneGoutte(hasard(3, 97), hasard(3, 95), hasard(18, 27), 'goutte grosse'); }
    return html;
  }

  // ----- Grand ciel bleu : soleil dans le coin, halo et rayons doux -----
  function soleilDuCoin() {
    var rayons = '';
    for (var a = 0; a < 360; a += 15) {
      var long = (a / 15) % 2 ? 230 : 300;
      rayons += '<path d="M300 300 L' + (300 + long * Math.cos((a - 2.5) * Math.PI / 180)).toFixed(0) + ' ' +
                (300 + long * Math.sin((a - 2.5) * Math.PI / 180)).toFixed(0) + ' L' +
                (300 + long * Math.cos((a + 2.5) * Math.PI / 180)).toFixed(0) + ' ' +
                (300 + long * Math.sin((a + 2.5) * Math.PI / 180)).toFixed(0) + ' Z"/>';
    }
    return '<div class="soleil-halo"></div>' +
      '<svg class="soleil-rayons" viewBox="0 0 600 600"><defs><radialGradient id="ray">' +
      '<stop offset="0.1" stop-color="#fff6d8" stop-opacity="0.35"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/>' +
      '</radialGradient></defs><g fill="url(#ray)">' + rayons + '</g></svg>' +
      '<div class="soleil-disque"></div>';
  }

  // Aigrettes : fines lignes droites qui rayonnent du soleil (diffraction par les lamelles du diaphragme)
  function aigrettes(sx, sy) {
    var R = 700, defs = '', traits = '';
    // [angle en degrés, longueur, épaisseur, opacité]
    var lignes = [[8, 640, 2.2, 0.85], [53, 420, 1.6, 0.6], [98, 560, 2, 0.75], [143, 680, 2.4, 0.9],
                  [188, 470, 1.6, 0.6], [233, 380, 1.4, 0.5], [278, 520, 1.8, 0.7], [323, 450, 1.6, 0.6],
                  [120, 300, 1, 0.45], [165, 340, 1, 0.45], [210, 260, 1, 0.4]];
    for (var i = 0; i < lignes.length; i++) {
      var l = lignes[i], a = l[0] * Math.PI / 180;
      var x2 = R + l[1] * Math.cos(a), y2 = R + l[1] * Math.sin(a);
      defs += '<linearGradient id="aig' + i + '" gradientUnits="userSpaceOnUse" x1="' + R + '" y1="' + R + '" x2="' +
              x2.toFixed(0) + '" y2="' + y2.toFixed(0) + '"><stop offset="0" stop-color="#fffaf0" stop-opacity="' + l[3] +
              '"/><stop offset="0.35" stop-color="#ffe9c4" stop-opacity="' + (l[3] * 0.45).toFixed(2) +
              '"/><stop offset="1" stop-color="#ffe0b0" stop-opacity="0"/></linearGradient>';
      traits += '<line x1="' + R + '" y1="' + R + '" x2="' + x2.toFixed(0) + '" y2="' + y2.toFixed(0) +
                '" stroke="url(#aig' + i + ')" stroke-width="' + l[2] + '" stroke-linecap="round"/>';
    }
    return '<svg class="aigrettes" width="' + (2 * R) + '" height="' + (2 * R) + '" style="left:' + (sx - R) + 'px;top:' +
           (sy - R) + 'px"><defs>' + defs + '</defs>' + traits + '</svg>';
  }

  // Lens flare : reflets alignés du soleil (coin haut droit) vers la gauche de l'écran, + traînée horizontale
  function lensFlare() {
    var W = window.innerWidth, H = window.innerHeight;
    var sx = W + 20, sy = 20;                  // centre du soleil
    // le dernier reflet (position 1.86) arrive à gauche, ~20 % au-dessus du coin bas gauche
    var ex = W * 0.04, ey = H * 0.80;
    var cx = sx + (ex - sx) / 1.86, cy = sy + (ey - sy) / 1.86;
    // [position le long de l'axe (0 = soleil, 1.86 = point d'arrivée à gauche), diamètre, couleur r,g,b, opacité du centre, du bord, forme]
    var reflets = [
      [0.20, 80, '255,225,160', 0.10, 0.28, 'rond'],
      [0.40, 24, '255,200,120', 0.35, 0.45, 'rond'],
      [0.60, 120, '90,230,200', 0.05, 0.22, 'hexa'],
      [0.80, 44, '200,140,255', 0.10, 0.30, 'rond'],
      [1.15, 16, '255,245,215', 0.45, 0.55, 'rond'],
      [1.38, 170, '110,240,190', 0.00, 0.16, 'anneau'],
      [1.62, 66, '255,170,110', 0.08, 0.26, 'hexa'],
      [1.86, 36, '130,190,255', 0.12, 0.32, 'rond']
    ];
    // voile : lumière diffuse et chaude qui délave l'image autour du soleil (baisse de contraste)
    var html = '<i class="flare-voile" style="left:' + (sx - 900) + 'px;top:' + (sy - 900) + 'px"></i>' +
               '<i class="flare-trainee" style="top:' + (sy - 3) + 'px"></i>' + aigrettes(sx, sy);
    for (var i = 0; i < reflets.length; i++) {
      var r = reflets[i], t = r[0], d = r[1], c = r[2];
      var x = sx + (cx - sx) * t - d / 2, y = sy + (cy - sy) * t - d / 2;
      var fond = r[5] === 'anneau'
        ? 'radial-gradient(circle, rgba(' + c + ',0) 52%, rgba(' + c + ',' + r[4] + ') 64%, rgba(' + c + ',0) 71%)'
        : 'radial-gradient(circle, rgba(' + c + ',' + r[3] + ') 0, rgba(' + c + ',' + r[3] + ') 50%, rgba(' + c + ',' + r[4] +
          ') 66%, rgba(' + c + ',0) 71%)';
      html += '<i class="flare ' + r[5] + '" style="left:' + x.toFixed(0) + 'px;top:' + y.toFixed(0) + 'px;width:' + d +
              'px;height:' + d + 'px;background:' + fond + '"></i>';
    }
    return html;
  }

  function effetsMeteo(donnees) {
    var force = (location.search.match(/effet=([a-z]+)/) || [])[1];   // ?effet=neige ou ?effet=pluie
    var h = donnees.hourly, i = indexHeureCourante(donnees);
    var c = h.weather_code[i];
    var neige = force ? force === 'neige' : ((c >= 71 && c <= 77) || c === 85 || c === 86);
    var pluie = force ? force === 'pluie' :
      (!neige && ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95 || (h.precipitation[i] || 0) >= 0.3));
    // grand ciel bleu : ciel dégagé ou peu nuageux, de jour
    var soleil = force ? force === 'soleil' : (!neige && !pluie && c <= 1 && h.is_day[i] === 1);
    document.body.className = neige ? 'neige' : (pluie ? 'pluie' : (soleil ? 'soleil' : ''));

    var blocs = document.querySelectorAll('.carte, #bloc-horaire, #semaine');
    for (var k = 0; k < blocs.length; k++) {
      var anciens = blocs[k].querySelectorAll('.chapeau');
      for (var m = 0; m < anciens.length; m++) { blocs[k].removeChild(anciens[m]); }
      if (neige) { blocs[k].insertAdjacentHTML('beforeend', chapeauNeige()); }   // neige posée sur le dessus
    }
    var calque = $('decor');
    if (!calque) {
      calque = document.createElement('div');
      calque.id = 'decor';
      document.body.appendChild(calque);
    }
    calque.innerHTML = neige ? flocons() : (pluie ? gouttesSurVitre() : (soleil ? soleilDuCoin() : ''));
    var reflets = $('reflets');
    if (!reflets) {
      reflets = document.createElement('div');
      reflets.id = 'reflets';
      document.body.appendChild(reflets);
    }
    reflets.innerHTML = soleil ? lensFlare() : '';
  }

  var dernieresDonnees = null;
  var dernierLieu = null;

  function afficher(donnees, lieu) {
    dernieresDonnees = donnees;
    dernierLieu = lieu;
    $('lieu').textContent = lieu.nom || 'Météo';
    // Si les données sont anciennes (iPad resté hors ligne), on se recale sur la date du jour
    var aujourdHui = new Date(Date.now() + donnees.utc_offset_seconds * 1000).toISOString().slice(0, 10);
    var k = donnees.daily.time.indexOf(aujourdHui);
    if (k < 0) { k = 0; }
    afficherCarte(0, Math.min(k, donnees.daily.time.length - 1), donnees);
    afficherCarte(1, Math.min(k + 1, donnees.daily.time.length - 1), donnees);
    afficherSemaine(donnees.daily, k + 2);
    effetsMeteo(donnees);
    afficherGraphique(donnees); // en dernier : sa taille dépend du reste de la page
  }

  function etat(texte, erreur) {
    var e = $('etat');
    e.textContent = texte;
    e.className = erreur ? 'erreur' : '';
  }

  // ---------- Boucle principale ----------

  var minuterie = null;
  function programmer(ms) {
    clearTimeout(minuterie);
    minuterie = setTimeout(actualiser, ms);
  }

  function actualiser() {
    trouverLieu()
      .then(function (lieu) {
        return obtenirJSON(urlPrevisions(lieu)).then(function (donnees) {
          var maintenant = new Date();
          ecrireStockage(CLE_CACHE, { lieu: lieu, donnees: donnees, quand: maintenant.getTime() });
          afficher(donnees, lieu);
          etat('Mis à jour à ' + heureMinute(maintenant));
          programmer(RAFRAICHIR_MS);
        });
      })
      .catch(function (err) {
        var cache = lireStockage(CLE_CACHE);
        if (cache && !dernieresDonnees) { afficher(cache.donnees, cache.lieu); }
        var quand = cache ? ' · données de ' + heureMinute(new Date(cache.quand)) : '';
        etat('Hors ligne' + quand + ' (' + err.message + ')', true);
        programmer(REESSAYER_MS);
      });
  }

  // Afficher tout de suite le cache (écran jamais vide), puis actualiser
  var cache = lireStockage(CLE_CACHE);
  if (cache) { afficher(cache.donnees, cache.lieu); }
  actualiser();

  // Toucher l'heure de mise à jour = actualiser
  $('etat').addEventListener('click', function () { etat('Actualisation…'); actualiser(); });

  // Ville changée dans les réglages (anniversaires.js)
  document.addEventListener('meteo:ville', function () { etat('Actualisation…'); actualiser(); });

  // Redessiner le graphique si l'iPad pivote
  var redim = null;
  window.addEventListener('resize', function () {
    clearTimeout(redim);
    redim = setTimeout(function () { if (dernieresDonnees) { afficher(dernieresDonnees, dernierLieu); } }, 300);
  });

  // Rechargement complet périodique
  setTimeout(function () { window.location.reload(); }, RECHARGER_PAGE_MS);
})();
