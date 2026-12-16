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
      '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,is_day,wind_speed_10m,wind_gusts_10m' +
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

  // Verglas à l'heure i : pluie verglaçante, ou pluie/bruine (en cours ou des 3 dernières heures) par gel
  function verglasA(h, i) {
    var c = h.weather_code[i], t = h.temperature_2m[i];
    if (c === 56 || c === 57 || c === 66 || c === 67) { return true; }
    if (t > 0.5) { return false; }
    var eau = 0;
    for (var k = Math.max(0, i - 3); k <= i; k++) {
      var ck = h.weather_code[k];
      var liquide = (ck >= 51 && ck <= 67) || (ck >= 80 && ck <= 82);
      if (liquide || (k === i && (h.precipitation[k] || 0) > 0 && !(ck >= 71 && ck <= 77) && ck !== 85 && ck !== 86)) {
        eau += h.precipitation[k] || 0.1;
      }
    }
    return eau >= 0.1;
  }

  function orageDuJour(donnees, dateStr, depuis) {
    var h = donnees.hourly;
    for (var i = depuis; i < h.time.length; i++) {
      if (h.time[i].slice(0, 10) === dateStr && h.weather_code[i] >= 95) { return true; }
    }
    return false;
  }

  // Risque de verglas sur une journée (pour aujourd'hui : à partir de maintenant)
  function verglasDuJour(donnees, dateStr, depuis) {
    var h = donnees.hourly;
    for (var i = depuis; i < h.time.length; i++) {
      if (h.time[i].slice(0, 10) === dateStr && verglasA(h, i)) { return true; }
    }
    return false;
  }

  function afficherCarte(numCarte, index, donnees) {
    var j = donnees.daily;
    var desc = decrire(j.weather_code[index], 1);
    var depuis = numCarte === 0 ? indexHeureCourante(donnees) : 0;
    var pluie = resumePluie(donnees, j.time[index], depuis);
    var pluieProba = j.precipitation_probability_max[index];
    var details = '💧 ' + (pluieProba == null ? '–' : pluieProba + ' %') +
                  ' &nbsp; ' + iconeVent() + Math.round(j.wind_speed_10m_max[index]) + ' km/h'
    if (verglasDuJour(donnees, j.time[index], depuis)) { details += ' &nbsp; <span class="verglas">🧊 Risque de verglas</span>'; }
    if (orageDuJour(donnees, j.time[index], depuis)) { details += ' &nbsp; <span class="orage">⚡ Orages</span>'; }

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

  // ----- Verglas : fleurs de givre en fougère qui poussent depuis les coins de l'écran -----
  // Une plume = une tige qui s'incurve, garnie de barbes fines et serrées qui raccourcissent vers la pointe.
  function givreEnFougere() {
    var W = window.innerWidth, H = window.innerHeight, traits = ['', '', ''];
    function trait(n, x1, y1, x2, y2) {
      traits[n] += 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'L' + x2.toFixed(1) + ' ' + y2.toFixed(1);
    }
    function plume(x, y, angle, longueur, courbure, niveau) {
      var pas = 3, n = Math.floor(longueur / pas), barbeMax = longueur * (niveau ? 0.22 : 0.18);
      var cote = Math.random() < 0.35 ? (Math.random() < 0.5 ? 1 : -1) : 0;   // parfois d'un seul côté
      for (var k = 0; k < n; k++) {
        var t = k / n;
        angle += courbure * hasard(0.6, 1.4);
        var x2 = x + pas * Math.cos(angle), y2 = y + pas * Math.sin(angle);
        trait(Math.min(niveau, 2), x, y, x2, y2);
        var lb = barbeMax * Math.pow(1 - t, 0.9) * hasard(0.55, 1);
        if (k > 1 && lb > 2) {
          for (var sgn = -1; sgn <= 1; sgn += 2) {
            if (cote && sgn !== cote && Math.random() < 0.8) { continue; }
            var ab = angle + sgn * hasard(0.75, 1.0);
            if (niveau < 1 && lb > 14 && Math.random() < 0.12) {
              plume(x2, y2, ab, lb * 1.4, courbure * hasard(-1.5, 1.5), niveau + 1);   // sous-plume
            } else {
              trait(Math.min(niveau + 1, 2), x2, y2, x2 + lb * Math.cos(ab), y2 + lb * Math.sin(ab));
            }
          }
        }
        x = x2; y = y2;
      }
    }
    // bouquets de plumes depuis les quatre coins, éventail vers l'intérieur
    var coins = [[0, 0, Math.PI / 4], [W, 0, 3 * Math.PI / 4], [0, H, -Math.PI / 4], [W, H, -3 * Math.PI / 4]];
    for (var i = 0; i < coins.length; i++) {
      var nb = Math.floor(hasard(3, 5));
      for (var r = 0; r < nb; r++) {
        plume(coins[i][0] + hasard(-10, 10), coins[i][1] + hasard(-10, 10), coins[i][2] + hasard(-0.75, 0.75),
              hasard(70, 150), hasard(-0.025, 0.025), 0);
      }
    }
    // quelques petites plumes isolées le long des bords
    for (i = 0; i < 3; i++) { plume(hasard(0.15, 0.85) * W, 0, Math.PI / 2 + hasard(-0.5, 0.5), hasard(30, 60), hasard(-0.03, 0.03), 0); }
    for (i = 0; i < 3; i++) { plume(hasard(0.15, 0.85) * W, H, -Math.PI / 2 + hasard(-0.5, 0.5), hasard(30, 55), hasard(-0.03, 0.03), 0); }
    return '<svg class="givre-fougere" width="' + W + '" height="' + H + '">' +
      '<path d="' + traits[0] + '" stroke-width="1.1" stroke-opacity="0.42"/>' +
      '<path d="' + traits[1] + '" stroke-width="0.7" stroke-opacity="0.30"/>' +
      '<path d="' + traits[2] + '" stroke-width="0.5" stroke-opacity="0.22"/></svg>' +
      '<div class="givre givre-verglas"></div>';
  }

  // ----- Nuit étoilée : étoiles + lune dans sa phase réelle -----
  // Cratères de la face visible : quelques grands cratères nommés + une quarantaine de petits, toujours aux mêmes places
  var CRATERES_LUNE = (function () {
    var liste = [
      [0.30, 0.38, 0.075],   // Théophile
      [0.36, 0.48, 0.06],    // Catherine
      [0.82, 0.05, 0.06],    // Langrenus
      [0.74, 0.42, 0.07],    // Pétau
      [-0.05, 0.18, 0.085],  // Ptolémée
      [-0.02, 0.30, 0.06],   // Alphonse
      [-0.15, 0.86, 0.09],   // Clavius
      [0.12, 0.62, 0.06],    // Maurolycus
      [0.55, -0.55, 0.05],   // Posidonius
      [-0.30, -0.04, 0.05]   // Copernic
    ];
    var graine = 42;
    function alea() { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; }
    while (liste.length < 42) {
      var x = alea() * 2 - 1, y = alea() * 2 - 1;
      if (x * x + y * y > 0.88) { continue; }
      var dansMer = (y < 0.25 && x < 0.45 && x > -0.75 && alea() < 0.75);   // moins de cratères dans les mers
      if (dansMer) { continue; }
      liste.push([x, y, 0.018 + Math.pow(alea(), 2.5) * 0.04]);
    }
    return liste;
  })();

  function phaseLune() {   // 0 = nouvelle lune, 0.5 = pleine lune
    // essai : &lune=0.25 (fraction du cycle) ou &lune=7 (âge en jours)
    var essai = /[?&]lune=([\d.]+)/.exec(location.search);
    if (essai) { var v = parseFloat(essai[1]); return v > 1 ? (v % 29.530588853) / 29.530588853 : v; }
    var ref = Date.UTC(2000, 0, 6, 18, 14), synodique = 29.530588853 * 86400000;
    var p = ((Date.now() - ref) % synodique) / synodique;
    return p < 0 ? p + 1 : p;
  }
  function lune(cx, cy, r) {
    var p = phaseLune(), k = Math.cos(2 * Math.PI * p), rx = Math.abs(k) * r;
    var croissante = p < 0.5;                     // éclairée à droite (hémisphère nord)
    var ext = croissante ? 1 : 0;                 // arc extérieur côté éclairé
    var term = (k > 0) === croissante ? 0 : 1;    // le terminateur bombe vers le côté éclairé (croissant) ou opposé (gibbeuse)
    var eclairee = 'M' + cx + ' ' + (cy - r) + ' A' + r + ' ' + r + ' 0 0 ' + ext + ' ' + cx + ' ' + (cy + r) +
                   ' A' + rx.toFixed(1) + ' ' + r + ' 0 0 ' + term + ' ' + cx + ' ' + (cy - r) + ' Z';
    // Face visible de la lune (vue de l'hémisphère nord), coordonnées relatives au rayon : x vers la droite, y vers le bas.
    // Chaque mer est une union de quelques ellipses : [cx, cy, rx, ry, rotation°]
    var mers = [
      [[-0.56, -0.10, 0.22, 0.42, 12], [-0.68, 0.18, 0.14, 0.22, -10], [-0.45, 0.10, 0.12, 0.20, 0]],   // Océan des Tempêtes
      [[-0.30, -0.42, 0.28, 0.22, -8], [-0.16, -0.30, 0.12, 0.10, 0]],                                    // mer des Pluies
      [[0.17, -0.38, 0.15, 0.15, 0]],                                                                     // mer de la Sérénité
      [[0.32, -0.08, 0.20, 0.15, 20], [0.22, 0.02, 0.10, 0.08, 0]],                                       // mer de la Tranquillité
      [[0.70, -0.30, 0.11, 0.085, 0]],                                                                    // mer des Crises
      [[0.56, 0.16, 0.10, 0.17, 15]],                                                                     // mer de la Fécondité
      [[0.34, 0.30, 0.08, 0.09, 0]],                                                                      // mer du Nectar
      [[-0.17, 0.36, 0.17, 0.12, 10], [-0.05, 0.30, 0.08, 0.06, 0]],                                      // mer des Nuées
      [[-0.50, 0.40, 0.09, 0.085, 0]],                                                                    // mer des Humeurs
      [[-0.05, -0.70, 0.42, 0.065, -4]],                                                                  // mer du Froid
      [[0.04, -0.14, 0.08, 0.06, 0]],                                                                     // mer des Vapeurs / golfe du Centre
      [[-0.05, -0.36, 0.14, 0.07, 0], [0.24, -0.24, 0.07, 0.12, 0], [-0.25, 0.18, 0.12, 0.10, 0], [0.46, 0.05, 0.08, 0.10, 0]]   // jonctions entre mers
    ];
    var detail = '', i, j;
    function X(v) { return (cx + v * r).toFixed(2); }
    function Y(v) { return (cy + v * r).toFixed(2); }
    for (i = 0; i < mers.length; i++) {
      for (j = 0; j < mers[i].length; j++) {
        var m = mers[i][j];
        detail += '<ellipse cx="' + X(m[0]) + '" cy="' + Y(m[1]) + '" rx="' + (m[2] * r * 1.2).toFixed(2) + '" ry="' + (m[3] * r * 1.2).toFixed(2) +
                  '" transform="rotate(' + m[4] + ' ' + X(m[0]) + ' ' + Y(m[1]) + ')"/>';
      }
    }
    detail = '<g fill="#8f8a7e" fill-opacity="0.45" filter="url(#mers-lune)">' + detail + '</g>';
    // cratères brillants avec leurs rayons : [cx, cy, rayon, nombre de rayons, longueur des rayons]
    // cratères brillants : taches claires diffuses (Tycho, Copernic, Kepler, Aristarque) — [cx, cy, rayon du halo]
    var cratères = [[-0.12, 0.72, 0.16], [-0.30, -0.04, 0.09], [-0.53, -0.08, 0.06], [-0.70, -0.36, 0.05]];
    var points = '';
    for (i = 0; i < cratères.length; i++) {
      var c = cratères[i];
      points += '<circle cx="' + X(c[0]) + '" cy="' + Y(c[1]) + '" r="' + (c[2] * r).toFixed(2) + '" fill="url(#eclat-lune)"/>';
    }
    // cratères en relief : côté éclairé / côté dans l'ombre selon la direction du soleil,
    // très marqués près du terminateur (soleil rasant), presque invisibles là où le soleil tombe de face
    var relief = '', kSigne = croissante ? k : -k;
    for (i = 0; i < CRATERES_LUNE.length; i++) {
      var cr = CRATERES_LUNE[i], cxr = cr[0], cyr = cr[1];
      var bord = Math.sqrt(Math.max(0, 1 - cyr * cyr));
      var xt = (croissante ? 1 : -1) * kSigne * bord;              // abscisse du terminateur à cette latitude
      var eclaire = croissante ? cxr > xt : cxr < xt;
      if (!eclaire) { continue; }
      var proximite = Math.max(0, 1 - Math.abs(cxr - xt) / 0.75);
      var rx = 0.8 * cr[2] * r * Math.max(0.35, Math.sqrt(Math.max(0, 1 - cxr * cxr - cyr * cyr * 0.3)));
      relief += '<ellipse cx="' + X(cxr) + '" cy="' + Y(cyr) + '" rx="' + rx.toFixed(2) + '" ry="' + (0.8 * cr[2] * r).toFixed(2) +
                '" fill="url(#' + (croissante ? 'cratere-d' : 'cratere-g') + ')" opacity="' + (0.03 + 0.28 * proximite).toFixed(2) + '"/>';
    }
    detail += '<g filter="url(#fondu-lune)">' + relief + '</g>';
    detail += points + '<rect x="' + (cx - r) + '" y="' + (cy - r) + '" width="' + (2 * r) + '" height="' + (2 * r) +
              '" filter="url(#relief-lune)" opacity="0.18"/>';
    var t = 4 * r;
    return '<svg class="lune" width="' + (2 * t) + '" height="' + (2 * t) + '" style="left:' + (cx - t) + 'px;top:' + (cy - t) +
      'px" viewBox="' + (cx - t) + ' ' + (cy - t) + ' ' + (2 * t) + ' ' + (2 * t) + '"><defs>' +
      '<radialGradient id="halo-lune"><stop offset="0.25" stop-color="#eef2ff" stop-opacity="0.4"/>' +
      '<stop offset="0.5" stop-color="#c9d6ff" stop-opacity="0.08"/><stop offset="1" stop-color="#c9d6ff" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="sol-lune" cx="0.45" cy="0.42" r="0.62"><stop offset="0" stop-color="#ffffff"/>' +
      '<stop offset="0.75" stop-color="#f6f2e6"/><stop offset="1" stop-color="#d6d0bf"/></radialGradient>' +
      '<clipPath id="part-eclairee"><path d="' + eclairee + '"/></clipPath>' +
      // mers : contours déchiquetés (déformation par un bruit) puis légèrement fondus
      '<filter id="mers-lune" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="' + (2.2 / r).toFixed(3) +
      '" numOctaves="3" seed="5" result="bruit"/><feDisplacementMap in="SourceGraphic" in2="bruit" scale="' + (r * 0.22).toFixed(1) +
      '" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="' + (r * 0.018).toFixed(2) + '"/></filter>' +
      '<linearGradient id="cratere-d" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fffdf2" stop-opacity="0.5"/>' +
      '<stop offset="0.4" stop-color="#c2bcac" stop-opacity="0.15"/><stop offset="0.75" stop-color="#6f6a60" stop-opacity="0.45"/>' +
      '<stop offset="1" stop-color="#5a564d" stop-opacity="0.55"/></linearGradient>' +
      '<linearGradient id="cratere-g" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fffdf2" stop-opacity="0.5"/>' +
      '<stop offset="0.4" stop-color="#c2bcac" stop-opacity="0.15"/><stop offset="0.75" stop-color="#6f6a60" stop-opacity="0.45"/>' +
      '<stop offset="1" stop-color="#5a564d" stop-opacity="0.55"/></linearGradient>' +
      '<filter id="fondu-lune"><feGaussianBlur stdDeviation="' + (r * 0.012).toFixed(2) + '"/></filter>' +
      '<radialGradient id="eclat-lune"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="0.3" stop-color="#fffdf5" stop-opacity="0.45"/>' +
      '<stop offset="1" stop-color="#fffdf5" stop-opacity="0"/></radialGradient>' +
      '<filter id="relief-lune" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="' + (12 / r).toFixed(3) +
      '" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.44  0 0 0 0 0.40  0 0 0 2 -0.9"/></filter></defs>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + t + '" fill="url(#halo-lune)"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#3a4666" fill-opacity="0.2"/>' +       // lumière cendrée, très discrète
      '<g clip-path="url(#part-eclairee)"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="url(#sol-lune)"/>' +
      detail + '</g></svg>';
  }
  function cielEtoile() {
    var W = window.innerWidth, html = '';
    for (var i = 0; i < 90; i++) {
      var t = Math.random() < 0.85 ? hasard(1, 2.2) : hasard(2.5, 3.5);
      html += '<i class="etoile' + (t > 2.4 ? ' brillante' : '') + '" style="left:' + hasard(0, 100).toFixed(1) + '%;top:' +
              hasard(0, 100).toFixed(1) + '%;width:' + t.toFixed(1) + 'px;height:' + t.toFixed(1) + 'px;opacity:' +
              hasard(0.35, 0.95).toFixed(2) + '"></i>';
    }
    return html;   // la lune est dessinée devant les blocs (voir effetsMeteo)
  }

  // ----- Brouillard : brume laiteuse qui monte du bas -----
  function brume() { return '<div class="brume"></div><div class="brume brume2"></div>'; }

  // ----- Orage : éclair figé (tracé fractal), halos, nuages éclairés de l'intérieur -----
  function zigzag(x1, y1, x2, y2, deplacement, finesse) {
    // déplacement du point milieu, récursif : donne le tracé irrégulier d'un éclair
    if (deplacement < finesse) { return [[x2, y2]]; }
    var mx = (x1 + x2) / 2 + hasard(-1, 1) * deplacement, my = (y1 + y2) / 2 + hasard(-0.3, 0.3) * deplacement;
    return zigzag(x1, y1, mx, my, deplacement / 2, finesse).concat(zigzag(mx, my, x2, y2, deplacement / 2, finesse));
  }
  function chemin(pts) {
    return 'M' + pts.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join('L');
  }
  function eclair() {
    var W = window.innerWidth, H = window.innerHeight;
    var x0 = W * 0.9, y0 = 0, x1 = W * 0.84, y1 = H * 0.66;
    var tronc = [[x0, y0]].concat(zigzag(x0, y0, x1, y1, 90, 3));
    var branches = '';
    for (var i = 8; i < tronc.length - 10; i += Math.floor(hasard(12, 26))) {
      var dep = tronc[i], dir = Math.random() < 0.6 ? -1 : 1, lg = hasard(60, 160) * (1 - i / tronc.length);
      var fin = [dep[0] + dir * lg * hasard(0.5, 0.9), dep[1] + lg];
      var br = [dep].concat(zigzag(dep[0], dep[1], fin[0], fin[1], lg * 0.35, 3));
      branches += '<path d="' + chemin(br) + '" stroke-width="' + hasard(0.8, 1.4).toFixed(1) + '" stroke-opacity="' +
                  hasard(0.45, 0.75).toFixed(2) + '"/>';
    }
    var d = chemin(tronc);
    return '<div class="nuages-orage"></div><div class="lueur-orage"></div>' +
      '<svg class="eclair" width="' + W + '" height="' + H + '">' +
      '<g class="halo-large"><path d="' + d + '" stroke-width="22"/></g>' +
      '<g class="halo-moyen"><path d="' + d + '" stroke-width="7"/>' + branches + '</g>' +
      '<g class="coeur"><path d="' + d + '" stroke-width="2.6"/>' + branches + '</g></svg>';
  }

  // ----- Grand vent : feuilles de chêne emportées le long d'une rafale, fines lignes de vent effilées -----
  function feuilleChene(id, c1, c2) {
    // contour lobé : une ellipse allongée dont le bord ondule (lobes du chêne)
    var pts = [], n = 64;
    for (var i = 0; i < n; i++) {
      var a = i / n * 2 * Math.PI, lobe = 1 + 0.16 * Math.abs(Math.sin(3.5 * a));
      var rx = 7.6 * lobe * (0.8 + 0.2 * Math.cos(a) * Math.cos(a)), ry = 11 * lobe;
      pts.push([12 + rx * Math.sin(a), 12 - ry * Math.cos(a) * (Math.cos(a) > 0 ? 0.95 : 1)]);
    }
    return '<svg width="100%" height="100%" viewBox="0 0 24 26"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
      '<path d="' + chemin(pts) + 'Z" fill="url(#' + id + ')"/>' +
      '<path d="M12 1.5V25M12 7l-3.5-2.5M12 11l4-2.5M12 15l-4-2.5M12 19l3.5-2.5" stroke="rgba(60,30,10,0.45)" stroke-width="0.7" fill="none"/></svg>';
  }
  var TEINTES_FEUILLES = [['#e0a03a', '#a8481e'], ['#d9772d', '#7c2f16'], ['#e8c25a', '#b46a22'], ['#b85a2a', '#5e2a12'], ['#cf8a3a', '#8a3a18']];

  function feuilleErable(id, c1, c2) {
    return '<svg width="100%" height="100%" viewBox="0 0 24 24"><defs><radialGradient id="' + id + '" cx="0.5" cy="0.55" r="0.6">' +
      '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></radialGradient></defs>' +
      '<path d="M12 1l1.6 3.6 2.6-1.2-.6 3.8 3.4-.6-1.4 2.8 3.4 1.8-3.6 1.4 1 2.4-3.6-.6-.6 2.6-2.6-2.2V23h-1v-5.2l-2.6 2.2' +
      '-.6-2.6-3.6.6 1-2.4-3.6-1.4 3.4-1.8-1.4-2.8 3.4.6-.6-3.8 2.6 1.2z" fill="url(#' + id + ')"/>' +
      '<path d="M12 4v15M12 12l-5-4M12 12l5-4M12 14l-4 1.5M12 14l4 1.5" stroke="rgba(70,25,10,0.4)" stroke-width="0.6" fill="none"/></svg>';
  }

  // Une rafale = une courbe de Bézier qui traverse l'écran en montant légèrement
  function creerRafale(W, H, y) {
    var p = [[-0.05 * W, y], [0.3 * W, y - hasard(40, 90)], [0.65 * W, y + hasard(-30, 50)], [1.05 * W, y - hasard(60, 120)]];
    return function (t) {   // point et angle sur la courbe
      var u = 1 - t, x = u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0];
      var yy = u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1];
      var dx = 3 * u * u * (p[1][0] - p[0][0]) + 6 * u * t * (p[2][0] - p[1][0]) + 3 * t * t * (p[3][0] - p[2][0]);
      var dy = 3 * u * u * (p[1][1] - p[0][1]) + 6 * u * t * (p[2][1] - p[1][1]) + 3 * t * t * (p[3][1] - p[2][1]);
      return [x, yy, Math.atan2(dy, dx)];
    };
  }

  // Disposition du décor de vent : deux rafales et les feuilles posées le long de celles-ci
  function nouvelleDispositionVent() {
    var W = window.innerWidth, H = window.innerHeight, feuilles = [], n = 0;
    var rafales = [creerRafale(W, H, H * hasard(0.35, 0.45)), creerRafale(W, H, H * hasard(0.75, 0.85))];
    for (var k = 0; k < rafales.length; k++) {
      for (var i = 0; i < (k === 0 ? 4 : 3); i++, n++) {
        var pos = rafales[k](hasard(0.08, 0.95)), taille = hasard(30, 46);
        feuilles.push({
          x: pos[0] - taille / 2, y: pos[1] + hasard(-30, 30) - taille / 2, taille: taille,
          tilt: pos[2] * 180 / Math.PI + hasard(-70, 70), teinte: TEINTES_FEUILLES[n % TEINTES_FEUILLES.length], erable: n % 2 === 0
        });
      }
    }
    return { rafales: rafales, feuilles: feuilles };
  }

  function dessinFeuille(f, id) {
    return f.erable ? feuilleErable(id, f.teinte[0], f.teinte[1]) : feuilleChene(id, f.teinte[0], f.teinte[1]);
  }

  var dispositionVent = null;
  function grandVent(disposition) {
    var W = window.innerWidth, H = window.innerHeight, html = '', i, k;
    dispositionVent = disposition || nouvelleDispositionVent();
    var rafales = dispositionVent.rafales;
    // lignes de vent : segments effilés le long des rafales
    var defs = '', lignes = '';
    for (k = 0; k < rafales.length; k++) {
      for (i = 0; i < 5; i++) {
        var t0 = hasard(0, 0.7), t1 = t0 + hasard(0.12, 0.3), dec = hasard(-26, 26), pts = [];
        for (var t = t0; t <= t1; t += 0.02) { var q = rafales[k](t); pts.push([q[0], q[1] + dec]); }
        var id = 'lv' + k + '_' + i;
        defs += '<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + pts[0][0].toFixed(0) + '" y1="0" x2="' +
                pts[pts.length - 1][0].toFixed(0) + '" y2="0"><stop offset="0" stop-color="#e6f0ff" stop-opacity="0"/>' +
                '<stop offset="0.6" stop-color="#e6f0ff" stop-opacity="0.35"/><stop offset="1" stop-color="#e6f0ff" stop-opacity="0"/></linearGradient>';
        lignes += '<path d="' + chemin(pts) + '" stroke="url(#' + id + ')" stroke-width="' + hasard(1, 2.2).toFixed(1) + '"/>';
      }
    }
    html += '<svg class="traits-vent" width="' + W + '" height="' + H + '"><defs>' + defs + '</defs>' + lignes + '</svg>';
    // feuilles posées, orientées à peu près dans le sens du vent
    var fs = dispositionVent.feuilles;
    for (i = 0; i < fs.length; i++) {
      var f = fs[i];
      html += '<i class="feuille" style="left:' + f.x.toFixed(0) + 'px;top:' + f.y.toFixed(0) + 'px;width:' + f.taille.toFixed(0) +
              'px;height:' + (f.taille * 1.08).toFixed(0) + 'px;-webkit-transform:rotate(' + f.tilt.toFixed(0) + 'deg);transform:rotate(' +
              f.tilt.toFixed(0) + 'deg)">' + dessinFeuille(f, 'fe' + i + '_' + Math.floor(Math.random() * 1e6)) + '</i>';
    }
    html += '<div class="bourrasque"></div><style id="style-bourrasque"></style>';
    return html;
  }

  // ----- Arc-en-ciel (soleil juste après une averse), à l'opposé du soleil -----
  function arcEnCiel() {
    var W = window.innerWidth, H = window.innerHeight, R = H * 0.95, cx = W * 0.18, cy = H * 1.12, bandes = '';
    var couleurs = ['#ff4d4d', '#ff9f3a', '#ffe14d', '#59d46a', '#4dabff', '#5b5bff', '#a060ff'];
    for (var i = 0; i < couleurs.length; i++) {
      bandes += '<circle cx="' + cx.toFixed(0) + '" cy="' + cy.toFixed(0) + '" r="' + (R - i * 9).toFixed(0) + '" stroke="' + couleurs[i] + '"/>';
    }
    return '<svg class="arc-en-ciel" width="' + W + '" height="' + H + '">' + bandes + '</svg>';
  }

  // ----- Heure dorée : soleil bas sur l'horizon -----
  function soleilBas() { return '<div class="soleil-bas"></div>'; }

  // ----- Grand ciel bleu : soleil dans le coin (halo + disque) ; le reste est dans le lens flare -----
  function soleilDuCoin() {
    return '<div class="soleil-halo"></div><div class="soleil-disque"></div>';
  }

  // ----- Lens flare façon photo d'iPhone -----
  // Étoile de fines aigrettes courtes autour de la source
  function aigrettes(sx, sy) {
    var R = 220, defs = '', traits = '', n = 24;
    for (var i = 0; i < n; i++) {
      var a = (i * 360 / n + hasard(-3, 3)) * Math.PI / 180;
      var long = i % 2 ? hasard(70, 120) : hasard(130, 200), op = i % 2 ? 0.55 : 0.85;
      var x2 = R + long * Math.cos(a), y2 = R + long * Math.sin(a);
      defs += '<linearGradient id="aig' + i + '" gradientUnits="userSpaceOnUse" x1="' + R + '" y1="' + R + '" x2="' +
              x2.toFixed(0) + '" y2="' + y2.toFixed(0) + '"><stop offset="0" stop-color="#fffaf0" stop-opacity="' + op +
              '"/><stop offset="1" stop-color="#ffe6c0" stop-opacity="0"/></linearGradient>';
      traits += '<line x1="' + R + '" y1="' + R + '" x2="' + x2.toFixed(0) + '" y2="' + y2.toFixed(0) +
                '" stroke="url(#aig' + i + ')" stroke-width="' + (i % 2 ? 1 : 1.6) + '" stroke-linecap="round"/>';
    }
    return '<svg class="aigrettes" width="' + (2 * R) + '" height="' + (2 * R) + '" style="left:' + (sx - R) + 'px;top:' +
           (sy - R) + 'px"><defs>' + defs + '</defs>' + traits + '</svg>';
  }

  function tache(x, y, d, fond, classe) {
    return '<i class="flare ' + (classe || '') + '" style="left:' + (x - d / 2).toFixed(0) + 'px;top:' + (y - d / 2).toFixed(0) +
           'px;width:' + d.toFixed(0) + 'px;height:' + d.toFixed(0) + 'px;background:' + fond + '"></i>';
  }

  function lensFlare() {
    var W = window.innerWidth, H = window.innerHeight;
    var sx = W - 30, sy = 30;                          // la source (le soleil, dans le coin)
    var ex = W * 0.04, ey = H * 0.80;                  // le reflet opposé (petit point vert), à gauche
    var dx = ex - sx, dy = ey - sy, L = Math.sqrt(dx * dx + dy * dy), ux = dx / L, uy = dy / L;
    function surAxe(t) { return [sx + dx * t, sy + dy * t]; }

    // voile diffus et chaud autour de la source
    var html = '<i class="flare-voile" style="left:' + (sx - 900) + 'px;top:' + (sy - 900) + 'px"></i>';
    // deux très grands disques à peine visibles, entre la source et le centre
    var p1 = surAxe(0.30), p2 = surAxe(0.36);
    html += tache(p1[0], p1[1], H * 0.62, 'radial-gradient(circle, rgba(255,255,255,0.06) 0, rgba(255,255,255,0.06) 66%, rgba(255,255,255,0) 71%)', 'disque');
    html += tache(p2[0], p2[1], H * 0.50, 'radial-gradient(circle, rgba(215,235,255,0.05) 0, rgba(215,235,255,0.05) 66%, rgba(215,235,255,0) 71%)', 'disque');
    // franges colorées tout près de la source, décalées vers le centre
    var franges = [[80, 60, '90,200,255', 0.55], [125, 80, '100,255,180', 0.40], [170, 66, '255,110,210', 0.32], [215, 44, '120,160,255', 0.40]];
    for (var i = 0; i < franges.length; i++) {
      var f = franges[i];
      html += tache(sx + ux * f[0] + hasard(-6, 6), sy + uy * f[0] + hasard(-6, 6), f[1],
                    'radial-gradient(circle, rgba(' + f[2] + ',' + f[3] + ') 0, rgba(' + f[2] + ',0) 70%)', 'frange');
    }
    // le petit point vert, symétrique de la source
    html += tache(ex, ey, 40, 'radial-gradient(circle, rgba(160,255,170,0.95) 0, rgba(110,240,140,0.55) 16%, rgba(90,220,120,0.12) 42%, rgba(90,220,120,0) 70%)');
    // l'étoile d'aigrettes
    html += aigrettes(sx, sy);
    return html;
  }

  // ----- Animations ponctuelles : une bourrasque de ~8 s toutes les 1 à 2 minutes, puis plus rien -----
  function animationsActives() {
    var reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var choix = null;
    try { choix = JSON.parse(localStorage.getItem('meteo-animations')); } catch (e) { /* ignoré */ }
    return choix !== 'non' && !reduit;
  }
  // ----- Mode allégé automatique -----
  // Réglage « Effets » : auto (par défaut), complet ou leger. En auto, la première bourrasque mesure la fluidité.
  function lireRéglage(cle, defaut) {
    try { var v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; } catch (e) { return defaut; }
  }
  function modeLeger() {
    var choix = lireRéglage('meteo-effets', 'auto');
    if (choix === 'leger') { return true; }
    if (choix === 'complet') { return false; }
    return lireRéglage('meteo-perf', '') === 'leger';
  }
  function mesurerFluidite(duree, rappel) {
    var debut = null, precedent = 0, images = 0, acoups = 0;
    function image(t) {
      if (debut === null) { debut = t; precedent = t; }
      else { images++; if (t - precedent > 50) { acoups++; } precedent = t; }
      if (t - debut < duree) { window.requestAnimationFrame(image); }
      else { rappel(images / ((t - debut) / 1000), acoups); }
    }
    window.requestAnimationFrame(image);
  }
  function verdictFluidite() {
    if (lireRéglage('meteo-effets', 'auto') !== 'auto' || lireRéglage('meteo-perf', '')) { return; }   // déjà décidé
    setTimeout(function () {
      mesurerFluidite(3000, function (ips, acoups) {
        var leger = ips < 40 || acoups >= 4;
        try { localStorage.setItem('meteo-perf', JSON.stringify(leger ? 'leger' : 'complet')); } catch (e) { /* ignoré */ }
        if (leger && document.body.className.indexOf('leger') < 0) { document.body.className += ' leger'; }
      });
    }, 300);
  }

  var minuterieBourrasque = null, finBourrasque = null, numeroBourrasque = 0;

  // @keyframes avec et sans préfixe -webkit- (Safari iOS 12)
  function keyframes(nom, etapes) {
    var corps = '', corpsW = '';
    for (var i = 0; i < etapes.length; i++) {
      var e = etapes[i], op = e[2] === undefined ? '' : 'opacity:' + e[2] + ';';
      corps += e[0] + '%{transform:' + e[1] + ';' + op + '}';
      corpsW += e[0] + '%{-webkit-transform:' + e[1] + ';' + op + '}';
    }
    return '@-webkit-keyframes ' + nom + '{' + corpsW + '}@keyframes ' + nom + '{' + corps + '}';
  }
  function anim(nom, duree, retard, courbe) {
    var v = nom + ' ' + duree.toFixed(2) + 's ' + (courbe || 'linear') + ' ' + retard.toFixed(2) + 's 1 both';
    return '-webkit-animation:' + v + ';animation:' + v + ';';
  }

  // Trajet aléatoire d'une feuille de gauche à droite : accélérations, trous d'air, parfois une virevolte
  function trajet(nom, W, H) {
    var x = -0.12 * W, y = hasard(0.05, 0.85) * H, etapes = [[0, 'translate3d(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px,0)', 0]];
    var n = Math.floor(hasard(4, 7)), poids = [], total = 0, i;
    for (i = 0; i < n; i++) { poids.push(hasard(0.5, 1.6)); total += poids[i]; }
    var pct = 0, virevolte = Math.floor(hasard(1, n - 1));
    for (i = 0; i < n; i++) {
      var pas = poids[i] / total;
      x += (1.24 * W) * (i === n - 1 ? 1 : hasard(0.7, 1.3)) / n;
      y = Math.max(0.02 * H, Math.min(0.95 * H, y + hasard(-110, 90)));
      if (i === virevolte && Math.random() < 0.6) {          // petite boucle
        var p1 = pct + pas * 33, p2 = pct + pas * 66;
        etapes.push([p1.toFixed(1), 'translate3d(' + (x + 40).toFixed(0) + 'px,' + (y - 70).toFixed(0) + 'px,0)']);
        etapes.push([p2.toFixed(1), 'translate3d(' + (x - 15).toFixed(0) + 'px,' + (y - 30).toFixed(0) + 'px,0)']);
      }
      pct += pas * 100;
      etapes.push([Math.min(100, pct).toFixed(1), 'translate3d(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px,0)', i === 0 ? 1 : undefined]);
    }
    etapes[etapes.length - 1][0] = '100';
    return keyframes(nom, etapes);
  }
  // Façon de tournoyer propre à chaque feuille (rotation + basculement 3D)
  function tournoiement(nom) {
    var sens = Math.random() < 0.5 ? -1 : 1, r0 = hasard(0, 360), tours = hasard(360, 900) * sens;
    var rx = hasard(180, 720), ry = hasard(0, 360);
    return keyframes(nom, [[0, 'rotate(' + r0.toFixed(0) + 'deg) rotateX(0deg) rotateY(0deg)'],
      [50, 'rotate(' + (r0 + tours * 0.45).toFixed(0) + 'deg) rotateX(' + (rx * 0.5).toFixed(0) + 'deg) rotateY(' + (ry * 0.6).toFixed(0) + 'deg)'],
      [100, 'rotate(' + (r0 + tours).toFixed(0) + 'deg) rotateX(' + rx.toFixed(0) + 'deg) rotateY(' + ry.toFixed(0) + 'deg)']]);
  }

  function lancerBourrasque() {
    var el = $('decor-vent'), zone = el && el.querySelector('.bourrasque'), style = el && el.querySelector('#style-bourrasque');
    if (!zone || !style || !animationsActives()) { return; }
    var W = window.innerWidth, H = window.innerHeight, css = '', html = '', fin = 0, n = numeroBourrasque++, i;

    // a) les feuilles posées s'envolent
    var posees = el.querySelectorAll('.feuille');
    for (i = 0; i < posees.length; i++) {
      var f = posees[i], tilt = parseFloat((/rotate\(([-\d.]+)deg\)/.exec(f.getAttribute('style')) || [0, 0])[1]);
      var nomE = 'envol' + n + '_' + i, dx = W * hasard(0.6, 1.1), dy = hasard(-160, 60), dureeE = hasard(2.5, 4.5), retardE = hasard(0, 1.5);
      css += keyframes(nomE, [[0, 'translate3d(0,0,0) rotate(' + tilt + 'deg)', 1],
        [35, 'translate3d(' + (dx * 0.25).toFixed(0) + 'px,' + (dy * 0.6 - 40).toFixed(0) + 'px,0) rotate(' + (tilt + 200) + 'deg)'],
        [100, 'translate3d(' + dx.toFixed(0) + 'px,' + dy.toFixed(0) + 'px,0) rotate(' + (tilt + 620) + 'deg)', 0]]);
      f.setAttribute('style', f.getAttribute('style').replace(/-webkit-animation:[^;]*;animation:[^;]*;/, '') + anim(nomE, dureeE, retardE, 'ease-in'));
      f.className = 'feuille senvole';
      fin = Math.max(fin, dureeE + retardE);
    }

    // b) feuilles qui traversent l'écran, sur trois plans (fond, milieu, premier plan)
    var leger = modeLeger();
    var plans = leger ? [['milieu', 3, 26, 40, 4.5, 7]]
                      : [['loin', 4, 14, 20, 7, 9.5], ['milieu', 5, 26, 40, 4.5, 7], ['proche', 2, 62, 84, 2.4, 3.4]];
    var k = 0;
    for (var p = 0; p < plans.length; p++) {
      var pl = plans[p];
      for (i = 0; i < pl[1]; i++, k++) {
        var taille = hasard(pl[2], pl[3]), duree = hasard(pl[4], pl[5]), retard = hasard(0, 3);
        var nomT = 'traj' + n + '_' + k, nomR = 'rot' + n + '_' + k, c = TEINTES_FEUILLES[k % TEINTES_FEUILLES.length];
        css += trajet(nomT, W, H) + tournoiement(nomR);
        var dessin = k % 2 ? feuilleChene('fv' + n + '_' + k, c[0], c[1]) : feuilleErable('fv' + n + '_' + k, c[0], c[1]);
        var tour = anim(nomR, duree, retard);
        html += '<i class="volante ' + pl[0] + '" style="' + anim(nomT, duree, retard, 'ease-in-out') + '">' +
                '<b class="ombre" style="width:' + taille.toFixed(0) + 'px;height:' + (taille * 1.08).toFixed(0) + 'px;' + tour + '">' + dessin + '</b>' +
                '<b class="corps" style="width:' + taille.toFixed(0) + 'px;height:' + (taille * 1.08).toFixed(0) + 'px;' + tour + '">' + dessin + '</b></i>';
        fin = Math.max(fin, duree + retard);
      }
    }

    // c) les nouvelles feuilles arrivent avec la rafale et se posent là où elles resteront
    var suivante = nouvelleDispositionVent(), nf = suivante.feuilles;
    for (i = 0; i < nf.length; i++) {
      var g = nf[i], nomA = 'arr' + n + '_' + i, nomAR = 'arrot' + n + '_' + i;
      var dureeA = hasard(3, 4.5), retardA = hasard(2, 5), xs = -0.12 * W, ys = g.y + hasard(-160, 120);
      // trajet : entrée à gauche, ondulation, puis ralentissement et dépôt (petit rebond d'air juste avant)
      css += keyframes(nomA, [[0, 'translate3d(' + xs.toFixed(0) + 'px,' + ys.toFixed(0) + 'px,0)', 0], [8, 'translate3d(' + (xs + 0.08 * W).toFixed(0) +
        'px,' + (ys - 20).toFixed(0) + 'px,0)', 1], [55, 'translate3d(' + ((xs + g.x) * 0.5 + hasard(-40, 40)).toFixed(0) + 'px,' +
        ((ys + g.y) * 0.5 + hasard(-70, 30)).toFixed(0) + 'px,0)'], [85, 'translate3d(' + (g.x - 18).toFixed(0) + 'px,' + (g.y - 22).toFixed(0) + 'px,0)'],
        [100, 'translate3d(' + g.x.toFixed(0) + 'px,' + g.y.toFixed(0) + 'px,0)', 1]]);
      var tours = (Math.floor(hasard(1, 3)) * 360) * (Math.random() < 0.5 ? -1 : 1);
      css += keyframes(nomAR, [[0, 'rotate(' + (g.tilt - tours).toFixed(0) + 'deg) rotateX(' + hasard(200, 500).toFixed(0) + 'deg)'],
        [70, 'rotate(' + (g.tilt - tours * 0.15).toFixed(0) + 'deg) rotateX(60deg)'], [100, 'rotate(' + g.tilt.toFixed(0) + 'deg) rotateX(0deg)']]);
      var dessinA = dessinFeuille(g, 'fa' + n + '_' + i), tourA = anim(nomAR, dureeA, retardA, 'ease-out');
      var taille2 = 'width:' + g.taille.toFixed(0) + 'px;height:' + (g.taille * 1.08).toFixed(0) + 'px;';
      html += '<i class="volante arrivee" style="' + anim(nomA, dureeA, retardA, 'ease-out') + '">' +
              '<b class="ombre" style="' + taille2 + tourA + '">' + dessinA + '</b><b class="corps" style="' + taille2 + tourA + '">' + dessinA + '</b></i>';
      fin = Math.max(fin, dureeA + retardA);
    }

    // d) filets de vent qui filent à travers l'écran
    for (i = 0; i < 12; i++) {
      var nomF = 'filet' + n + '_' + i, yF = hasard(0.05, 0.95) * H, lg = hasard(0.18, 0.4) * W, dF = hasard(0.9, 1.6), rF = hasard(0, 5);
      css += keyframes(nomF, [[0, 'translate3d(' + (-lg).toFixed(0) + 'px,' + yF.toFixed(0) + 'px,0) rotate(-4deg)', 0], [15, 'translate3d(' + (0.1 * W).toFixed(0) +
        'px,' + (yF - 6).toFixed(0) + 'px,0) rotate(-4deg)', 1], [100, 'translate3d(' + (1.1 * W).toFixed(0) + 'px,' + (yF - 30).toFixed(0) + 'px,0) rotate(-4deg)', 0]]);
      html += '<i class="filet" style="width:' + lg.toFixed(0) + 'px;' + anim(nomF, dF, rF, 'ease-out') + '"></i>';
      fin = Math.max(fin, dF + rF);
    }

    style.textContent = css;
    zone.innerHTML = html;
    el.className = 'en-cours';
    verdictFluidite();
    clearTimeout(finBourrasque);
    finBourrasque = setTimeout(function () {   // fin : plus aucune animation ; les feuilles arrivées restent posées
      el.className = '';
      el.innerHTML = grandVent(suivante);   // le décor reprend exactement là où les feuilles se sont posées
    }, (fin + 0.5) * 1000);
  }

  // ----- Autres animations ponctuelles (même principe : quelques secondes, puis plus rien) -----
  var numeroAnim = 0, finAnim = null;
  function calqueAnim() {
    var el = $('decor-anim');
    if (!el) { el = document.createElement('div'); el.id = 'decor-anim'; document.body.appendChild(el); }
    return el;
  }
  // Joue un lot d'animations (css + html) dans le calque dédié, puis le vide
  function jouer(css, html, fin) {
    var el = calqueAnim();
    el.innerHTML = '<style>' + css + '</style>' + html;
    verdictFluidite();
    clearTimeout(finAnim);
    finAnim = setTimeout(function () { el.innerHTML = ''; }, (fin + 0.5) * 1000);
  }

  // Neige : chute de flocons qui se balancent, sur trois plans
  function chuteDeNeige() {
    var W = window.innerWidth, H = window.innerHeight, css = '', html = '', fin = 0, n = numeroAnim++;
    var plans = modeLeger() ? [['loin', 10, 2, 4, 9, 12]] :
      [['loin', 14, 2, 4, 9, 12], ['milieu', 10, 8, 14, 6, 8], ['proche', 3, 26, 38, 3.5, 4.5]];
    var k = 0;
    for (var p = 0; p < plans.length; p++) {
      for (var i = 0; i < plans[p][1]; i++, k++) {
        var pl = plans[p], t = hasard(pl[2], pl[3]), d = hasard(pl[4], pl[5]), r = hasard(0, 4), x = hasard(0, W);
        var amp = hasard(20, 60), etapes = [], nom = 'chute' + n + '_' + k;
        for (var e = 0; e <= 4; e++) {
          etapes.push([e * 25, 'translate3d(' + (x + (e % 2 ? amp : -amp) * (e ? 1 : 0)).toFixed(0) + 'px,' + (-0.08 * H + e * 0.29 * H).toFixed(0) +
                       'px,0) rotate(' + (e * hasard(30, 70)).toFixed(0) + 'deg)', e === 0 ? 0 : (e === 4 ? 0 : 1)]);
        }
        css += keyframes(nom, etapes);
        html += '<i class="flocon-anim ' + pl[0] + '" style="' + anim(nom, d, r, 'linear') + '">' +
                (pl[0] === 'loin' ? '<b style="width:' + t.toFixed(1) + 'px;height:' + t.toFixed(1) + 'px"></b>' : flocon(t)) + '</i>';
        fin = Math.max(fin, d + r);
      }
    }
    jouer(css, html, fin);
  }

  // Pluie : une ou deux grosses gouttes glissent sur la vitre par à-coups et laissent une traînée
  function gouttesQuiGlissent() {
    var W = window.innerWidth, H = window.innerHeight, css = '', html = '', fin = 0, n = numeroAnim++;
    var nb = Math.random() < 0.5 ? 1 : 2;
    for (var i = 0; i < nb; i++) {
      var x = hasard(0.05, 0.95) * W, y0 = hasard(0.02, 0.3) * H, t = hasard(16, 24), course = hasard(0.45, 0.75) * H;
      var d = hasard(5, 8), r = i * hasard(1, 3), nomG = 'glisse' + n + '_' + i, nomT = 'trace' + n + '_' + i;
      // descente par à-coups : arrêts, reprises, léger zigzag
      var etapes = [[0, 'translate3d(' + x.toFixed(0) + 'px,' + y0.toFixed(0) + 'px,0)', 0], [4, 'translate3d(' + x.toFixed(0) + 'px,' + y0.toFixed(0) + 'px,0)', 1]];
      var pcts = [18, 30, 46, 58, 76, 90, 100], yy = y0, xx = x;
      for (var k = 0; k < pcts.length; k++) {
        var arret = k % 2 === 1;
        if (!arret) { yy += course / 4 * hasard(0.7, 1.3); xx += hasard(-6, 6); }
        etapes.push([pcts[k], 'translate3d(' + xx.toFixed(0) + 'px,' + yy.toFixed(0) + 'px,0)', k === pcts.length - 1 ? 0 : undefined]);
      }
      css += keyframes(nomG, etapes);
      // la traînée s'allonge derrière la goutte puis s'estompe lentement
      css += keyframes(nomT, [[0, 'scaleY(0)', 0.9], [90, 'scaleY(1)', 0.9], [100, 'scaleY(1)', 0]]);
      html += '<i class="trace-goutte" style="left:' + (x + t * 0.3).toFixed(0) + 'px;top:' + (y0 + t * 0.4).toFixed(0) + 'px;width:' + (t * 0.4).toFixed(0) +
              'px;height:' + (course).toFixed(0) + 'px;' + anim(nomT, d + 6, r, 'linear') + '"></i>';
      html += '<i class="goutte glissante" style="font-size:' + t.toFixed(0) + 'px;width:1em;height:1.15em;border-radius:' + formeGoutte() + ';' +
              anim(nomG, d, r, 'ease-in') + '"></i>';
      fin = Math.max(fin, d + 6 + r);
    }
    jouer(css, html, fin);
  }

  // Orage : nouvel éclair et flash qui scintille
  function flashOrage() {
    var decor = $('decor');
    if (decor && document.body.className.indexOf('orage') >= 0) { decor.innerHTML = eclair(); }
    var css = keyframes('flash' + numeroAnim, [[0, 'translateZ(0)', 0], [4, 'translateZ(0)', 0.55], [10, 'translateZ(0)', 0.08],
      [16, 'translateZ(0)', 0.4], [30, 'translateZ(0)', 0], [100, 'translateZ(0)', 0]]);
    var nom = 'flash' + (numeroAnim++);
    var html = '<i class="flash-orage" style="' + anim(nom, 1.6, 0, 'ease-out') + '"></i>';
    if (decor) {   // l'éclair lui-même brille fort pendant le flash
      decor.className = 'eclair-flash';
      setTimeout(function () { decor.className = ''; }, 1600);
    }
    jouer(css, html, 1.6);
  }

  // Nuit : une étoile filante traverse le haut du ciel
  function etoileFilante() {
    var W = window.innerWidth, H = window.innerHeight, n = numeroAnim++;
    var x0 = hasard(0.15, 0.7) * W, y0 = hasard(0.02, 0.25) * H, angle = hasard(18, 35), lg = hasard(260, 420);
    var dx = lg * Math.cos(angle * Math.PI / 180), dy = lg * Math.sin(angle * Math.PI / 180), d = hasard(0.8, 1.3);
    var css = keyframes('filante' + n, [[0, 'translate3d(' + x0.toFixed(0) + 'px,' + y0.toFixed(0) + 'px,0) rotate(' + angle.toFixed(0) + 'deg) scaleX(0.3)', 0],
      [20, 'translate3d(' + (x0 + dx * 0.2).toFixed(0) + 'px,' + (y0 + dy * 0.2).toFixed(0) + 'px,0) rotate(' + angle.toFixed(0) + 'deg) scaleX(1)', 1],
      [100, 'translate3d(' + (x0 + dx).toFixed(0) + 'px,' + (y0 + dy).toFixed(0) + 'px,0) rotate(' + angle.toFixed(0) + 'deg) scaleX(0.6)', 0]]);
    // dans le ciel, derrière les blocs (calque du décor)
    var ciel = $('decor');
    if (!ciel) { return; }
    var el = document.createElement('div');
    el.className = 'ciel-anim';
    el.innerHTML = '<style>' + css + '</style><i class="etoile-filante" style="' + anim('filante' + n, d, 0, 'ease-in') + '"></i>';
    ciel.appendChild(el);
    verdictFluidite();
    setTimeout(function () { if (el.parentNode) { el.parentNode.removeChild(el); } }, (d + 0.5) * 1000);
  }

  // Planification : une animation selon le décor, de temps en temps (le vent a la priorité)
  function programmerAnimations(fond, vent) {
    clearTimeout(minuterieBourrasque);
    var jeu = vent ? lancerBourrasque : { neige: chuteDeNeige, pluie: gouttesQuiGlissent, orage: flashOrage, nuit: etoileFilante }[fond];
    if (!jeu) { return; }
    var intervalle = vent ? [60, 120] : { neige: [50, 90], pluie: [35, 70], orage: [20, 45], nuit: [45, 100] }[fond];
    minuterieBourrasque = setTimeout(function suivante() {
      if (animationsActives()) { jeu(); }
      minuterieBourrasque = setTimeout(suivante, hasard(intervalle[0], intervalle[1]) * 1000);
    }, 2500);
  }
  window.essaiAnimation = function (nom) {   // pour les essais : essaiAnimation('neige'|'pluie'|'orage'|'nuit')
    ({ neige: chuteDeNeige, pluie: gouttesQuiGlissent, orage: flashOrage, nuit: etoileFilante })[nom]();
  };
  window.lancerBourrasque = lancerBourrasque;   // pour les essais
  document.addEventListener('meteo:effets', function () { if (dernieresDonnees) { afficher(dernieresDonnees, dernierLieu); } });

  // Choisit le décor selon le temps de l'heure en cours. ?effet=… force un décor (pour les essais).
  function effetsMeteo(donnees) {
    var force = (location.search.match(/effet=([a-z]+)/) || [])[1];
    var h = donnees.hourly, d = donnees.daily, i = indexHeureCourante(donnees);
    var c = h.weather_code[i], jour = h.is_day[i] === 1;

    var maintenant = new Date(Date.now() + donnees.utc_offset_seconds * 1000).toISOString().slice(0, 16);
    var aujourdHui = maintenant.slice(0, 10), kj = d.time.indexOf(aujourdHui), doree = false;
    if (kj >= 0 && d.sunrise && d.sunset) {
      var apresLever = minutesEntre(d.sunrise[kj], maintenant), avantCoucher = minutesEntre(maintenant, d.sunset[kj]);
      doree = (apresLever >= -10 && apresLever <= 60) || (avantCoucher >= -10 && avantCoucher <= 60);
    }
    var pluieAvant = 0;
    for (var k = Math.max(0, i - 2); k < i; k++) { pluieAvant += h.precipitation[k] || 0; }
    var ventFort = (h.wind_speed_10m && (h.wind_speed_10m[i] >= 40 || h.wind_gusts_10m[i] >= 65));

    var fond = '';
    if (force && force !== 'vent') { fond = force; }
    else if ((c >= 71 && c <= 77) || c === 85 || c === 86) { fond = 'neige'; }
    else if (verglasA(h, i) || (i + 1 < h.time.length && verglasA(h, i + 1))) { fond = 'verglas'; }
    else if (c >= 95 || (i + 1 < h.time.length && h.weather_code[i + 1] >= 95)) { fond = 'orage'; }
    else if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || (h.precipitation[i] || 0) >= 0.3) { fond = 'pluie'; }
    else if (c === 45 || c === 48) { fond = 'brouillard'; }
    else if (jour && c <= 2 && pluieAvant >= 0.2) { fond = 'arc'; }
    else if (doree && c <= 2) { fond = 'dore'; }
    else if (jour && c <= 1) { fond = 'soleil'; }
    else if (!jour && c <= 1) { fond = 'nuit'; }
    var vent = force ? force === 'vent' : ventFort;
    document.body.className = fond + (vent ? ' vent' : '') + (modeLeger() ? ' leger' : '');

    var blocs = document.querySelectorAll('.carte, #bloc-horaire, #semaine');
    for (var b = 0; b < blocs.length; b++) {
      var anciens = blocs[b].querySelectorAll('.chapeau');
      for (var m = 0; m < anciens.length; m++) { blocs[b].removeChild(anciens[m]); }
      if (fond === 'neige') { blocs[b].insertAdjacentHTML('beforeend', chapeauNeige()); }   // neige posée sur le dessus
    }
    function calque(id) {
      var el = $(id);
      if (!el) { el = document.createElement('div'); el.id = id; document.body.appendChild(el); }
      return el;
    }
    var decors = {
      neige: flocons, verglas: givreEnFougere, orage: eclair, pluie: gouttesSurVitre, brouillard: brume,
      arc: function () { return arcEnCiel() + soleilDuCoin(); }, dore: soleilBas, soleil: soleilDuCoin, nuit: cielEtoile
    };
    calque('decor').innerHTML = decors[fond] ? decors[fond]() : '';
    // devant les blocs : le lens flare (soleil) ou la lune (nuit), dans la zone vide à droite de la carte « Demain »
    calque('reflets').innerHTML = fond === 'soleil' ? lensFlare() : (fond === 'nuit' ? lune(window.innerWidth - 100, 168, 40) : '');
    calque('decor-vent').innerHTML = vent ? grandVent() : '';
    programmerAnimations(fond, vent);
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

  // Nouvelle version publiée ? On compare le numéro de version (?v=…) d'index.html en ligne avec le nôtre.
  var maVersion = ((document.querySelector('script[src*="app.js"]') || {}).src || '').replace(/.*[?&]v=(\d+).*/, '$1');
  function verifierVersion() {
    fetch('index.html?verif=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (html) {
        var m = /app\.js\?v=(\d+)/.exec(html);
        if (m && maVersion && m[1] !== maVersion) { window.location.reload(); }
      })
      .catch(function () { /* hors ligne : on réessaiera */ });
  }
  setInterval(verifierVersion, 20 * 60 * 1000);

  // Rechargement complet périodique
  setTimeout(function () { window.location.reload(); }, RECHARGER_PAGE_MS);
})();
