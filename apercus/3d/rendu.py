"""
Rendus 3D réalistes de l'écran météo au mur (Blender 4.x, Cycles).

  /Applications/Blender.app/Contents/MacOS/Blender -b -P apercus/3d/rendu.py -- jour
  (plans : jour, detail, soir, entree, neige, pluie)

Toutes les cotes sont en mètres et reprennent cadre/cadre-ipad-mini-2.scad.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

PLAN = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "jour"
ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, "rendu-%s.png" % PLAN)
ECHANTILLONS = int(os.environ.get("ECHANTILLONS", "256"))
random.seed(7)

# ---------------------------------------------------------------- cotes
IPAD_L, IPAD_H, IPAD_E, IPAD_R = 0.200, 0.1347, 0.0075, 0.010
ECRAN_L, ECRAN_H = 0.1605, 0.1204          # zone active 4:3
OUV_L, OUV_H = 0.162, 0.122                # ouverture du cadre
JEU, PAROI, FACE, DOS = 0.0006, 0.007, 0.0022, 0.003
POCHE_L, POCHE_H, POCHE_E = IPAD_L + 2 * JEU, IPAD_H + 2 * JEU, IPAD_E + 0.0004
EXT_L, EXT_H = POCHE_L + 2 * PAROI, POCHE_H + 2 * PAROI   # 215,2 x 149,9 mm
EPAIS = DOS + POCHE_E + FACE                               # 13,1 mm
HOME_X = POCHE_L / 2 - JEU - 0.010                         # centre du bouton home
CENTRE_Z = 1.45                                            # hauteur du centre au mur

BLANC_CASSE = (0.80, 0.77, 0.71)
VARIANTES = {
    "jour":   dict(mur=BLANC_CASSE, cadre=(0.86, 0.85, 0.82), ecran="normal", soleil=True, nuit=False),
    "detail": dict(mur=BLANC_CASSE, cadre=(0.86, 0.85, 0.82), ecran="normal", soleil=True, nuit=False),
    "soir":   dict(mur=BLANC_CASSE, cadre=(0.86, 0.85, 0.82), ecran="normal", soleil=False, nuit=True),
    "entree": dict(mur=(0.10, 0.17, 0.14), cadre=(0.025, 0.025, 0.027), ecran="anniversaire", soleil=True, nuit=False),
    # jours gris : lumière de ciel couvert, pas de soleil
    "neige":  dict(mur=BLANC_CASSE, cadre=(0.86, 0.85, 0.82), ecran="neige", soleil=False, nuit=False),
    "pluie":  dict(mur=(0.10, 0.17, 0.14), cadre=(0.025, 0.025, 0.027), ecran="pluie", soleil=False, nuit=False),
}
V = VARIANTES[PLAN]

# ---------------------------------------------------------------- outils
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def coins_arrondis(l, h, r, seg=16):
    pts = []
    for cx, cy, a0 in ((l / 2 - r, h / 2 - r, 0), (-l / 2 + r, h / 2 - r, 90),
                       (-l / 2 + r, -h / 2 + r, 180), (l / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def rectangle(l, h):
    return [(l / 2, h / 2), (-l / 2, h / 2), (-l / 2, -h / 2), (l / 2, -h / 2)]


def objet(nom, bm, parent=None, materiau=None):
    me = bpy.data.meshes.new(nom)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nom, me)
    scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    if materiau:
        me.materials.append(materiau)
    return ob


def prisme(nom, pts_bas, z0, z1, pts_haut=None, parent=None, materiau=None):
    pts_haut = pts_haut or pts_bas
    bm = bmesh.new()
    bas = [bm.verts.new((x, y, z0)) for x, y in pts_bas]
    haut = [bm.verts.new((x, y, z1)) for x, y in pts_haut]
    bm.faces.new(list(reversed(bas)))
    bm.faces.new(haut)
    n = len(bas)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bas[i], bas[j], haut[j], haut[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return objet(nom, bm, parent, materiau)


def boite(nom, l, p, h, loc, materiau=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = nom
    ob.scale = (l, p, h)
    if materiau:
        ob.data.materials.append(materiau)
    return ob


def appliquer(ob):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def lisser(ob, angle=35):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))


def invisible_camera(ob):
    ob.visible_camera = False
    ob.visible_glossy = False


# ---------------------------------------------------------------- matériaux
def principled(nom, couleur, rugosite=0.5, metal=0.0, **extra):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*couleur, 1)
    b.inputs["Roughness"].default_value = rugosite
    b.inputs["Metallic"].default_value = metal
    for k, v in extra.items():
        b.inputs[k].default_value = v
    return m


def ajouter_relief(m, echelle, force, distance=0.0005, coord="Object", type_="noise", details=8.0):
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    if type_ == "noise":
        tx = nt.nodes.new("ShaderNodeTexNoise")
        tx.inputs["Scale"].default_value = echelle
        tx.inputs["Detail"].default_value = details
        sortie = tx.outputs["Fac"]
    else:  # lignes de couches d'impression (le long de Z local)
        tx = nt.nodes.new("ShaderNodeTexWave")
        tx.bands_direction = "Z"
        tx.inputs["Scale"].default_value = echelle
        tx.inputs["Distortion"].default_value = 0.4
        sortie = tx.outputs["Fac"]
    nt.links.new(tc.outputs[coord], tx.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = force
    bump.inputs["Distance"].default_value = distance
    nt.links.new(sortie, bump.inputs["Height"])
    if b.inputs["Normal"].is_linked:  # chaîner avec un relief existant
        nt.links.new(b.inputs["Normal"].links[0].from_socket, bump.inputs["Normal"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def bois(nom, clair, fonce, echelle=6.0, rugosite=0.42):
    m = principled(nom, clair, rugosite)
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1, 14, 14)   # veines étirées le long de X
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    bruit = nt.nodes.new("ShaderNodeTexNoise")
    bruit.inputs["Scale"].default_value = 3
    bruit.inputs["Detail"].default_value = 6
    vague = nt.nodes.new("ShaderNodeTexWave")
    vague.wave_type = "RINGS"
    vague.inputs["Scale"].default_value = echelle
    vague.inputs["Distortion"].default_value = 9
    vague.inputs["Detail"].default_value = 4
    nt.links.new(mp.outputs["Vector"], vague.inputs["Vector"])
    rampe = nt.nodes.new("ShaderNodeValToRGB")
    rampe.color_ramp.elements[0].color = (*fonce, 1)
    rampe.color_ramp.elements[1].color = (*clair, 1)
    nt.links.new(vague.outputs["Fac"], rampe.inputs["Fac"])
    nt.links.new(rampe.outputs["Color"], b.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    nt.links.new(vague.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


mat_mur = principled("enduit", V["mur"], 0.92)
ajouter_relief(mat_mur, 90, 0.18, 0.002)
ajouter_relief(mat_mur, 900, 0.10, 0.0004)

mat_cadre = principled("PLA", V["cadre"], 0.55, **{"Specular IOR Level": 0.35})
ajouter_relief(mat_cadre, 1500, 0.06, 0.0001, type_="wave")   # couches de 0,2 mm
ajouter_relief(mat_cadre, 2500, 0.05, 0.0001)

mat_vitre = principled("vitre noire", (0.004, 0.004, 0.005), 0.04,
                       **{"Coat Weight": 1.0, "Coat Roughness": 0.02})
mat_bouton = principled("bouton home", (0.01, 0.01, 0.012), 0.18,
                        **{"Coat Weight": 0.6, "Coat Roughness": 0.08})
mat_cable = principled("câble", (0.88, 0.88, 0.87), 0.42)

# écran : image émissive sous une vitre brillante
mat_ecran = principled("écran", (0, 0, 0), 0.05, **{"Coat Weight": 1.0, "Coat Roughness": 0.015})
nt = mat_ecran.node_tree
img = nt.nodes.new("ShaderNodeTexImage")
img.image = bpy.data.images.load(os.path.join(ICI, "ecran-%s.png" % V["ecran"]))
img.interpolation = "Cubic"
nt.links.new(img.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Emission Color"])
nt.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.5 if V["nuit"] else 2.2

# ---------------------------------------------------------------- pièce
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 1.5), rotation=(math.radians(90), 0, 0))
mur = bpy.context.active_object
mur.name = "mur"
mur.scale = (8, 5, 1)
mur.data.materials.append(mat_mur)

bpy.ops.mesh.primitive_plane_add(size=10, location=(0, -3, 0))
sol = bpy.context.active_object
sol.data.materials.append(bois("parquet", (0.45, 0.32, 0.21), (0.33, 0.22, 0.13), 3))

# ---------------------------------------------------------------- support au mur
support = bpy.data.objects.new("support", None)
scene.collection.objects.link(support)
support.location = (0, 0, CENTRE_Z)
support.rotation_euler = (math.radians(90), 0, 0)   # Z local -> vers la caméra (-Y)

# Cadre : bloc arrondi moins la poche, l'ouverture chanfreinée, le trou home et la fente du câble
cadre = prisme("cadre", coins_arrondis(EXT_L, EXT_H, 0.006), 0, EPAIS, parent=support, materiau=mat_cadre)
decoupes = bpy.data.collections.new("découpes")
scene.collection.children.link(decoupes)


def decoupe(ob):
    for c in ob.users_collection:
        c.objects.unlink(ob)
    decoupes.objects.link(ob)
    ob.hide_render = True
    ob.hide_viewport = True


z_poche = DOS + POCHE_E
decoupe(prisme("poche", coins_arrondis(POCHE_L, POCHE_H, IPAD_R), DOS, z_poche, parent=support))
pente = 1.0  # chanfrein à 45°
z0, z1 = z_poche - 0.0004, EPAIS + 0.001
decoupe(prisme("ouverture", rectangle(OUV_L - 2 * 0.0004 * pente, OUV_H - 2 * 0.0004 * pente), z0, z1,
               rectangle(OUV_L + 2 * (z1 - z_poche), OUV_H + 2 * (z1 - z_poche)), parent=support))
cercle = [(HOME_X + 0.0065 * math.cos(a), 0.0065 * math.sin(a))
          for a in [2 * math.pi * i / 48 for i in range(48)]]
decoupe(prisme("trou home", cercle, z_poche - 0.0004, EPAIS + 0.001, parent=support))
fente = [(EXT_L / 2 + 0.002, 0.007), (POCHE_L / 2 - 0.001, 0.007), (POCHE_L / 2 - 0.001, -0.007), (EXT_L / 2 + 0.002, -0.007)]
decoupe(prisme("fente", fente, DOS, z_poche, parent=support))

mod = cadre.modifiers.new("découpes", "BOOLEAN")
mod.operation = "DIFFERENCE"
mod.operand_type = "COLLECTION"
mod.collection = decoupes
mod.solver = "EXACT"
appliquer(cadre)
bev = cadre.modifiers.new("arrondi", "BEVEL")
bev.limit_method = "ANGLE"
bev.angle_limit = math.radians(40)
bev.width = 0.0007
bev.segments = 3
bev.use_clamp_overlap = True
appliquer(cadre)
lisser(cadre)

# iPad : corps + vitre + écran + bouton home
ipad = prisme("iPad", coins_arrondis(IPAD_L, IPAD_H, IPAD_R), DOS + 0.0002, DOS + 0.0002 + IPAD_E,
              parent=support, materiau=mat_vitre)
z_vitre = DOS + 0.0002 + IPAD_E
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
for v in bm.verts:
    v.co.x *= ECRAN_L
    v.co.y *= ECRAN_H
    v.co.z = z_vitre + 0.00005
uv = bm.loops.layers.uv.new()
for f in bm.faces:
    for l in f.loops:
        l[uv].uv = (l.vert.co.x / ECRAN_L + 0.5, l.vert.co.y / ECRAN_H + 0.5)
ecran = objet("écran", bm, support, mat_ecran)
bouton = prisme("bouton", [(HOME_X + 0.0055 * math.cos(a), 0.0055 * math.sin(a))
                           for a in [2 * math.pi * i / 48 for i in range(48)]],
                z_vitre - 0.0003, z_vitre + 0.00002, parent=support, materiau=mat_bouton)
carre = prisme("carré", coins_arrondis(0.0034, 0.0034, 0.0007, 4), z_vitre + 0.00002, z_vitre + 0.00004,
               parent=support, materiau=principled("trait", (0.12, 0.12, 0.13), 0.3))
carre.location.x = HOME_X
trou_carre = prisme("carré creux", coins_arrondis(0.0028, 0.0028, 0.0005, 4), z_vitre, z_vitre + 0.0001, parent=support)
trou_carre.location.x = HOME_X
m = carre.modifiers.new("creux", "BOOLEAN")
m.object = trou_carre
m.solver = "EXACT"
appliquer(carre)
bpy.data.objects.remove(trou_carre)

# Câble Lightning : sort de la fente à droite et descend le long du mur
cx = EXT_L / 2
yc = -(DOS + POCHE_E / 2)
courbe = bpy.data.curves.new("câble", "CURVE")
courbe.dimensions = "3D"
courbe.bevel_depth = 0.0017
courbe.bevel_resolution = 6
spl = courbe.splines.new("BEZIER")
points = [(cx - 0.004, yc, CENTRE_Z), (cx + 0.022, yc, CENTRE_Z), (cx + 0.040, -0.0018, CENTRE_Z - 0.035),
          (cx + 0.042, -0.0018, CENTRE_Z - 0.20), (cx + 0.046, -0.0018, 0.60)]
spl.bezier_points.add(len(points) - 1)
for bp, p in zip(spl.bezier_points, points):
    bp.co = p
    bp.handle_left_type = bp.handle_right_type = "AUTO"
cable = bpy.data.objects.new("câble", courbe)
scene.collection.objects.link(cable)
courbe.materials.append(mat_cable)
# embout du connecteur, juste à la sortie de la fente
boite("embout", 0.016, 0.0055, 0.008, (cx + 0.004, yc, CENTRE_Z), mat_cable)

# ---------------------------------------------------------------- mobilier et objets
HAUT_CONSOLE = 0.85
mat_chene = bois("chêne", (0.62, 0.45, 0.29), (0.47, 0.32, 0.19), 5)
mat_noyer = bois("noyer", (0.30, 0.19, 0.12), (0.20, 0.12, 0.07), 5, 0.5)
if PLAN != "entree":
    boite("plateau", 1.30, 0.36, 0.032, (0.05, -0.18, HAUT_CONSOLE - 0.016), mat_chene)
    boite("caisson", 1.26, 0.33, 0.70, (0.05, -0.17, HAUT_CONSOLE - 0.032 - 0.35), mat_noyer)
    # façade cannelée
    bpy.ops.mesh.primitive_cylinder_add(radius=0.011, depth=0.66, vertices=24,
                                        location=(0.05 - 0.61, -0.336, HAUT_CONSOLE - 0.032 - 0.35))
    cannelure = bpy.context.active_object
    cannelure.data.materials.append(mat_noyer)
    arr = cannelure.modifiers.new("rangée", "ARRAY")
    arr.count = 56
    arr.use_relative_offset = False
    arr.use_constant_offset = True
    arr.constant_offset_displace = (0.022, 0, 0)
    lisser(cannelure, 60)
else:
    # entrée : étagère flottante en noyer
    HAUT_CONSOLE = 1.02
    boite("étagère", 0.70, 0.20, 0.035, (0.0, -0.10, HAUT_CONSOLE - 0.0175), mat_noyer)

# Vase en céramique (révolution d'un profil)
profil = [(0.0, 0.0), (0.050, 0.0), (0.070, 0.035), (0.080, 0.095), (0.068, 0.165), (0.038, 0.215),
          (0.030, 0.250), (0.036, 0.272), (0.034, 0.278), (0.026, 0.270)]
# profil lissé (Catmull-Rom) pour éviter les facettes
lisse = []
for i in range(len(profil) - 1):
    p0, p1 = Vector(profil[max(i - 1, 0)]), Vector(profil[i])
    p2, p3 = Vector(profil[i + 1]), Vector(profil[min(i + 2, len(profil) - 1)])
    for k in range(8):
        t = k / 8
        lisse.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                            (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
lisse.append(Vector(profil[-1]))
bm = bmesh.new()
vs = [bm.verts.new((max(v.x, 0.0), 0, v.y)) for v in lisse]
for a, b in zip(vs, vs[1:]):
    bm.edges.new((a, b))
bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], cent=(0, 0, 0), axis=(0, 0, 1),
               angle=2 * math.pi, steps=96, use_merge=True)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
mat_ceramique = principled("céramique", (0.80, 0.77, 0.70) if PLAN != "entree" else (0.72, 0.55, 0.40), 0.62)
ajouter_relief(mat_ceramique, 300, 0.15, 0.0004)
vase_x = 0.42 if PLAN != "entree" else 0.22
vase = objet("vase", bm, None, mat_ceramique)
vase.location = (vase_x, -0.14 if PLAN != "entree" else -0.09, HAUT_CONSOLE)
vase.scale = (1, 1, 1) if PLAN != "entree" else (0.75, 0.75, 0.75)
lisser(vase, 80)

# Branches d'eucalyptus
mat_tige = principled("tige", (0.30, 0.22, 0.17), 0.6)
mat_feuille = principled("feuille", (0.36, 0.45, 0.38), 0.55, **{"Subsurface Weight": 0.15})
bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=True, segments=20, radius=1)
feuille_me = bpy.data.meshes.new("feuille")
bm.to_mesh(feuille_me)
bm.free()
haut_vase = vase.location.z + 0.27 * vase.scale.z
for k in range(5):
    ang = math.radians(-35 + k * 17 + random.uniform(-5, 5))
    longueur = random.uniform(0.38, 0.55) * (1 if PLAN != "entree" else 0.7)
    pts = []
    for i in range(9):
        t = i / 8
        pts.append(Vector((vase.location.x + math.sin(ang) * longueur * t + 0.06 * math.sin(ang) * t * t,
                           vase.location.y + random.uniform(-0.01, 0.01) - 0.03 * t * (k % 2),
                           haut_vase - 0.04 + math.cos(ang) * longueur * t - 0.08 * t * t)))
    cu = bpy.data.curves.new("branche", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 0.0016
    s = cu.splines.new("POLY")
    s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts):
        p.co = (*q, 1)
    br = bpy.data.objects.new("branche", cu)
    scene.collection.objects.link(br)
    cu.materials.append(mat_tige)
    for i in range(2, 22):
        t = i / 22
        idx = min(int(t * 8), 7)
        p = pts[idx].lerp(pts[idx + 1], t * 8 - idx)
        for cote in (-1, 1):
            f = bpy.data.objects.new("feuille", feuille_me)
            scene.collection.objects.link(f)
            taille = 0.016 * (1.1 - 0.5 * t) * random.uniform(0.8, 1.15)
            f.scale = (taille, taille * 0.85, taille)
            f.location = p + Vector((cote * 0.012 * math.cos(ang), random.uniform(-0.006, 0.006),
                                     -cote * 0.012 * math.sin(ang)))
            f.rotation_euler = (math.radians(random.uniform(50, 110)), math.radians(random.uniform(-30, 30)),
                                math.radians(random.uniform(0, 360)))
            f.data.materials.append(mat_feuille) if not f.data.materials else None

# Livres et petit objet en laiton
if PLAN != "entree":
    lin1 = ajouter_relief(principled("lin terracotta", (0.42, 0.18, 0.11), 0.8), 600, 0.2, 0.0003)
    lin2 = ajouter_relief(principled("lin sable", (0.68, 0.61, 0.49), 0.8), 600, 0.2, 0.0003)
    boite("livre 1", 0.25, 0.18, 0.032, (-0.36, -0.16, HAUT_CONSOLE + 0.016), lin1, (0, 0, math.radians(-4)))
    boite("livre 2", 0.22, 0.155, 0.026, (-0.35, -0.16, HAUT_CONSOLE + 0.032 + 0.013), lin2, (0, 0, math.radians(7)))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.032, segments=48, ring_count=24,
                                         location=(-0.31, -0.15, HAUT_CONSOLE + 0.058 + 0.032))
    laiton = bpy.context.active_object
    laiton.data.materials.append(principled("laiton", (0.86, 0.66, 0.38), 0.22, 1.0))
    bpy.ops.object.shade_smooth()

# ---------------------------------------------------------------- lumière
monde = bpy.data.worlds.new("monde")
scene.world = monde
monde.use_nodes = True
fond = monde.node_tree.nodes["Background"]
fond.inputs["Color"].default_value = (0.55, 0.62, 0.75, 1) if not V["nuit"] else (0.02, 0.025, 0.04, 1)
fond.inputs["Strength"].default_value = 0.45 if not V["nuit"] else 0.05

if V["soleil"]:
    direction = Vector((0.55, 0.62, -0.50)).normalized()      # depuis l'avant gauche, en hauteur
    soleil_data = bpy.data.lights.new("soleil", "SUN")
    soleil_data.energy = 4.5 if PLAN != "entree" else 3.0
    soleil_data.angle = math.radians(1.2)
    soleil_data.color = (1.0, 0.93, 0.83)
    soleil = bpy.data.objects.new("soleil", soleil_data)
    scene.collection.objects.link(soleil)
    soleil.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    # Fenêtre + stores (invisibles à la caméra, ils ne font que de l'ombre)
    centre = Vector((0.15, 0, CENTRE_Z - 0.05)) - 2.6 * direction
    u = Vector((0, 0, 1)).cross(direction).normalized()   # horizontal
    v = direction.cross(u).normalized()
    rot = direction.to_track_quat("Z", "Y").to_euler()

    def panneau(offset_u, offset_v, lu, lv, epaisseur=0.01, tilt=0.0):
        bpy.ops.mesh.primitive_cube_add(size=1)
        p = bpy.context.active_object
        p.scale = (lu, lv, epaisseur)
        p.rotation_euler = rot
        p.location = centre + u * offset_u + v * offset_v
        if tilt:
            p.rotation_euler.rotate_axis("X", tilt)
        invisible_camera(p)
        return p

    lf, hf = 1.6, 1.3   # taille de la fenêtre
    panneau(-(lf / 2 + 2), 0, 4, 8)
    panneau(lf / 2 + 2, 0, 4, 8)
    panneau(0, hf / 2 + 2, lf, 4)
    panneau(0, -(hf / 2 + 2), lf, 4)
    n = 22
    for i in range(n):
        panneau(0, -hf / 2 + (i + 0.5) * hf / n, lf, 0.040, 0.002, math.radians(38))

    # lumière d'appoint douce côté caméra
    appoint = bpy.data.lights.new("appoint", "AREA")
    appoint.energy = 60
    appoint.size = 2.5
    appoint.color = (0.92, 0.95, 1.0)
    ob = bpy.data.objects.new("appoint", appoint)
    scene.collection.objects.link(ob)
    ob.location = (-0.8, -3.0, 1.8)
    ob.rotation_euler = (Vector((0, 0, CENTRE_Z)) - ob.location).to_track_quat("-Z", "Y").to_euler()

if not V["soleil"] and not V["nuit"]:
    # ciel couvert : grande fenêtre diffuse à gauche, lumière froide
    fond.inputs["Color"].default_value = (0.70, 0.76, 0.86, 1)
    fond.inputs["Strength"].default_value = 0.30
    fenetre = bpy.data.lights.new("fenêtre", "AREA")
    fenetre.shape = "RECTANGLE"
    fenetre.size, fenetre.size_y = 1.4, 1.8
    fenetre.energy = 85
    fenetre.color = (0.86, 0.91, 1.0)
    ob = bpy.data.objects.new("fenêtre", fenetre)
    scene.collection.objects.link(ob)
    ob.location = (-1.6, -1.2, 1.7)
    ob.rotation_euler = (Vector((0, 0, CENTRE_Z)) - ob.location).to_track_quat("-Z", "Y").to_euler()
    invisible_camera(ob)

if V["nuit"]:
    # lampe à poser hors champ, lumière chaude 2700 K
    lampe = bpy.data.lights.new("lampe", "POINT")
    lampe.energy = 22
    lampe.shadow_soft_size = 0.12
    lampe.color = (1.0, 0.68, 0.40)
    ob = bpy.data.objects.new("lampe", lampe)
    scene.collection.objects.link(ob)
    ob.location = (0.95, -0.40, HAUT_CONSOLE + 0.30)
    # lueur de l'écran sur le mur et le plateau
    lueur = bpy.data.lights.new("lueur écran", "AREA")
    lueur.energy = 3.0
    lueur.size = 0.16
    lueur.color = (0.55, 0.65, 1.0)
    ob = bpy.data.objects.new("lueur", lueur)
    scene.collection.objects.link(ob)
    ob.location = (0, -0.02, CENTRE_Z)
    ob.rotation_euler = (math.radians(-90), 0, 0)
    invisible_camera(ob)

# ---------------------------------------------------------------- caméra
PLANS = {
    #          position caméra              point visé                 focale  f/
    "jour":   ((-0.50, -1.12, 1.30), (0.10, 0, 1.22), 40, 3.5, (0.0, 0, CENTRE_Z)),
    "detail": ((0.36, -0.30, 1.53), (0.085, -0.006, CENTRE_Z - 0.005), 85, 2.2, (cx - 0.02, -0.012, CENTRE_Z)),
    "soir":   ((0.28, -1.30, 1.38), (0.04, 0, 1.30), 45, 2.8, (0.0, 0, CENTRE_Z)),
    "entree": ((-0.12, -1.25, 1.36), (0.0, 0, 1.30), 40, 3.2, (0.0, 0, CENTRE_Z)),
    "neige":  ((-0.34, -0.80, 1.40), (0.03, 0, 1.38), 50, 2.8, (0.0, 0, CENTRE_Z)),
    "pluie":  ((0.22, -0.78, 1.42), (0.0, 0, 1.40), 50, 2.8, (0.0, 0, CENTRE_Z)),
}
pos, vise, focale, ouverture, net = PLANS[PLAN]
cam_data = bpy.data.cameras.new("caméra")
cam_data.lens = focale
cam_data.dof.use_dof = True
cam_data.dof.aperture_fstop = ouverture
cam = bpy.data.objects.new("caméra", cam_data)
scene.collection.objects.link(cam)
cam.location = pos
cam.rotation_euler = (Vector(vise) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
cam_data.dof.focus_distance = (Vector(net) - Vector(pos)).length
scene.camera = cam

# ---------------------------------------------------------------- rendu
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:  # repli sur le processeur
    print("GPU indisponible :", e)
scene.cycles.samples = ECHANTILLONS
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.render.resolution_x = int(os.environ.get("LARGEUR", "1800"))
scene.render.resolution_y = int(scene.render.resolution_x * 2 / 3)
scene.render.film_transparent = False
scene.view_settings.view_transform = "AgX"
try:
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass
scene.view_settings.exposure = {"jour": 0.0, "detail": 0.1, "soir": 0.6, "entree": 0.3,
                                "neige": -0.2, "pluie": 0.2}[PLAN]
scene.render.filepath = SORTIE
scene.render.image_settings.file_format = "PNG"
bpy.ops.render.render(write_still=True)
print("RENDU OK", SORTIE)
