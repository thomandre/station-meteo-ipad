// Cadre mural pour iPad mini 2 (A1489/A1490, 200 x 134,7 x 7,5 mm), en paysage.
// Deux pièces vissées ensemble :
//   - "facade" : contour avant + parois, imprimé face contre le plateau (aucun support)
//   - "dos"    : plaque arrière avec trous en serrure pour l'accrocher au mur
// Ouvrir dans OpenSCAD (gratuit), choisir la pièce ci-dessous, F6, puis exporter en STL.
// Imprimer d'abord un essai et vérifier les cotes au pied à coulisse.

piece = "les_deux"; // "facade", "dos" ou "les_deux"

/* ---- iPad (mesurer le vôtre !) ---- */
ipad_l = 200.0;   // longueur
ipad_h = 134.7;   // hauteur (en paysage)
ipad_e = 7.5;     // épaisseur
ipad_r = 10;      // rayon des coins
ecran_l = 162;    // ouverture de l'écran (zone active ~160,5 x 120,4, + 0,8 mm par côté)
ecran_h = 122;

/* ---- Cadre ---- */
jeu      = 0.6;   // jeu autour de l'iPad (par côté)
paroi    = 7;     // épaisseur des parois latérales (on y met les vis)
face     = 2.2;   // épaisseur du contour avant
dos_e    = 3;     // épaisseur de la plaque arrière
rayon    = 6;     // arrondi extérieur

/* ---- Côté droit : bouton home et prise Lightning (même côté sur l'iPad) ---- */
trou_home    = true; // laisser le bouton home accessible
home_d       = 13;
home_dist    = 10;   // du bord de l'iPad au centre du bouton
fente_cable_l = 14;  // largeur de la fente pour le câble (prévoir un câble coudé à 90°)

/* ---- Vis ---- */
vis_avant_d = 2.6;   // avant-trou dans les parois (vis M3 autotaraudeuses, ~12 mm)
vis_dos_d   = 3.4;   // passage dans la plaque arrière
tete_vis_d  = 6.2;   // fraisage
serrure_tete = 8.5;  // trous en serrure pour les vis murales
serrure_tige = 4.5;
serrure_long = 9;

$fn = 64;

poche_l = ipad_l + 2*jeu;
poche_h = ipad_h + 2*jeu;
poche_e = ipad_e + 0.4;
ext_l = poche_l + 2*paroi;
ext_h = poche_h + 2*paroi;
haut_facade = face + poche_e;

module rect_arrondi(l, h, r, e) {
  hull() for (x = [r, l-r], y = [r, h-r]) translate([x, y, 0]) cylinder(r = r, h = e);
}

// Positions des vis : 6 points dans les parois
function pos_vis() = [
  for (x = [paroi/2, ext_l - paroi/2]) for (y = [ext_h*0.2, ext_h*0.8]) [x, y],
  [ext_l/2, paroi/2], [ext_l/2, ext_h - paroi/2]
];

module facade() {
  difference() {
    rect_arrondi(ext_l, ext_h, rayon, haut_facade);
    // poche de l'iPad (au-dessus du contour avant)
    translate([paroi, paroi, face]) rect_arrondi(poche_l, poche_h, ipad_r, poche_e + 1);
    // ouverture de l'écran, chanfreinée vers l'avant
    translate([ext_l/2, ext_h/2, -0.01])
      hull() {
        translate([0, 0, face]) cube([ecran_l, ecran_h, 0.02], center = true);
        cube([ecran_l + 2*face, ecran_h + 2*face, 0.02], center = true);
      }
    // bouton home (côté droit)
    if (trou_home)
      translate([ext_l - paroi - jeu - home_dist, ext_h/2, -1]) cylinder(d = home_d, h = face + 2);
    // fente du câble Lightning (côté droit), ouverte vers l'arrière
    translate([ext_l - paroi - 1, ext_h/2 - fente_cable_l/2, face])
      cube([paroi + 2, fente_cable_l, poche_e + 1]);
    // avant-trous des vis
    for (p = pos_vis()) translate([p[0], p[1], face + 1]) cylinder(d = vis_avant_d, h = poche_e + 1);
  }
}

module serrure() {
  cylinder(d = serrure_tete, h = dos_e + 2);
  hull() {
    cylinder(d = serrure_tige, h = dos_e + 2);
    translate([0, serrure_long, 0]) cylinder(d = serrure_tige, h = dos_e + 2);
  }
}

module dos() {
  difference() {
    rect_arrondi(ext_l, ext_h, rayon, dos_e);
    for (p = pos_vis()) translate([p[0], p[1], -1]) {
      cylinder(d = vis_dos_d, h = dos_e + 2);
      translate([0, 0, dos_e - 1.6]) cylinder(d1 = vis_dos_d, d2 = tete_vis_d, h = 1.61); // fraisage côté mur : têtes de vis affleurantes
    }
    // deux trous en serrure (entraxe 120 mm), le cadre descend sur les vis
    for (x = [ext_l/2 - 60, ext_l/2 + 60]) translate([x, ext_h*0.55, -1]) serrure();
    // encoche pour le câble, alignée sur la fente de la façade
    translate([ext_l - paroi - 1, ext_h/2 - fente_cable_l/2, -1]) cube([paroi + 2, fente_cable_l, dos_e + 2]);
    // allègement / aération au centre
    translate([ext_l/2, ext_h/2, -1]) linear_extrude(dos_e + 2)
      offset(r = 8) square([ecran_l - 60, ecran_h - 60], center = true);
  }
}

if (piece == "facade") facade();
else if (piece == "dos") dos();
else {
  facade();
  translate([0, ext_h + 10, 0]) dos();
}

echo(str("Encombrement : ", ext_l, " x ", ext_h, " mm, épaisseur totale ", haut_facade + dos_e, " mm"));
