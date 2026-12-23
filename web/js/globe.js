// Le globe : tout ce qui est dessiné par la carte graphique.
// Axes : x vers le méridien de Greenwich, y vers le pôle nord, z vers 90° ouest. Unité : le rayon de la Terre.
import * as T from '../vendor/three.js';
import { moinsDeMouvement } from './outils.js';

const RAD = Math.PI / 180;
const styles = getComputedStyle(document.documentElement);
const rvb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
// Couleurs des 9 rôles, lues dans la feuille de style, puis le gris des débris et étages.
const COULEURS = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => rvb(styles.getPropertyValue(`--r${k}`).trim())).concat([[0.47, 0.47, 0.5]]);

// Angle de rotation de la Terre à un instant (temps sidéral de Greenwich), en radians.
export const sideral = (ms) => ((280.46061837 + 360.98564736629 * (ms / 86400000 - 10957.5)) % 360) * RAD;

// Direction du Soleil dans les axes du globe (formule simplifiée, précise à 0,01°).
export function soleil(ms) {
  const d = ms / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const o = (23.439 - 0.00000036 * d) * RAD;
  const x = Math.cos(l), y = Math.cos(o) * Math.sin(l), z = Math.sin(o) * Math.sin(l), s = sideral(ms);
  return new T.Vector3(x * Math.cos(s) + y * Math.sin(s), z, x * Math.sin(s) - y * Math.cos(s));
}

export const surTerre = (lat, lon, r = 1) => new T.Vector3(r * Math.cos(lat * RAD) * Math.cos(lon * RAD), r * Math.sin(lat * RAD), -r * Math.cos(lat * RAD) * Math.sin(lon * RAD));

// --- programmes exécutés par la carte graphique ---
const TERRE_V = `varying vec2 u; varying vec3 n; varying vec3 vue;
void main(){ u=vec2(uv.x,1.-uv.y); n=normalize(position); vec4 p=modelMatrix*vec4(position,1.); vue=normalize(cameraPosition-p.xyz); gl_Position=projectionMatrix*viewMatrix*p; }`;
const TERRE_F = `uniform sampler2D jour, nuit; uniform vec3 soleil; uniform float plein; varying vec2 u; varying vec3 n; varying vec3 vue;
void main(){
  vec3 m=normalize(n); float e=dot(m,soleil); float k=mix(smoothstep(-.1,.18,e),1.,plein);
  vec3 j=texture2D(jour,u).rgb; j=mix(vec3(dot(j,vec3(.3,.59,.11))),j,.8)*mix(.3+.42*clamp(e*1.6,0.,1.),.6,plein);
  vec3 v=texture2D(nuit,u).rgb; v=v*vec3(1.,.86,.62)*1.1+vec3(.012,.02,.04);
  float bord=pow(1.-max(dot(m,normalize(vue)),0.),3.5);
  gl_FragColor=vec4(mix(v,j,k)+vec3(.22,.46,.9)*bord*mix(.22,.7,k),1.);
}`;
const AIR_F = `uniform vec3 soleil; uniform float plein; varying vec3 n; varying vec3 vue;
void main(){ vec3 m=normalize(n); float d=max(-dot(m,normalize(vue)),0.); float k=mix(smoothstep(-.3,.4,dot(m,soleil)),.7,plein);
  gl_FragColor=vec4(vec3(.3,.55,1.),smoothstep(0.,.42,d)*.42*(.15+.85*k)); }`;

const COMMUN = `uniform float taille, attenue; uniform vec3 couleurs[10]; attribute float role, vis; varying vec3 teinte; varying float opacite;
void cacher(){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; }
void poser(vec3 p, float gros){
  vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m;
  int r=int(role+.5); teinte=couleurs[r]; opacite=attenue*(r==9?.75:1.);
  if (r==7) gros*=1.7; if (r==9) gros*=.75;
  gl_PointSize=taille*gros*clamp(3.2/-m.z,.62,2.6);
}`;
// Entre deux positions calculées par SGP4, une courbe lisse (Hermite) donne la position à l'image près.
const DIRECT_V = `attribute vec3 vA, pB, vB; uniform float s, pas; ${COMMUN}
void main(){
  if (vis<.5||dot(position,position)<.5||dot(pB,pB)<.5){ cacher(); return; }
  float s2=s*s, s3=s2*s;
  poser((2.*s3-3.*s2+1.)*position+(s3-2.*s2+s)*pas*vA+(3.*s2-2.*s3)*pB+(s3-s2)*pas*vB, 1.);
}`;
// Pour le passé : ellipse de Kepler avec la vraie altitude et la vraie inclinaison, mais une place tirée au sort.
const PASSE_V = `attribute vec3 angles; attribute vec2 vie; uniform float jour, phase; ${COMMUN}
void main(){
  if (vis<.5||jour<vie.x||(vie.y>=0.&&jour>=vie.y)){ cacher(); return; }
  float a=(position.x+position.y)*.5, e=(position.y-position.x)/(position.y+position.x);
  float M=mod(angles.z+1.2394e-3/pow(a,1.5)*phase,6.2831853), E=e>.7?3.14159265:M;
  for(int k=0;k<6;k++) E-=(E-e*sin(E)-M)/(1.-e*cos(E));
  float x=a*(cos(E)-e), y=a*sqrt(max(1.-e*e,0.))*sin(E);
  float co=cos(angles.x),so=sin(angles.x),cw=cos(angles.y),sw=sin(angles.y),ci=cos(position.z),si=sin(position.z);
  float X=(co*cw-so*sw*ci)*x-(co*sw+so*cw*ci)*y, Y=(so*cw+co*sw*ci)*x+(co*cw*ci-so*sw)*y, Z=si*(sw*x+cw*y);
  poser(vec3(X,Z,-Y), 1.25+1.4*clamp(1.-(jour-vie.x)/45.,0.,1.));
}`;
const POINT_F = `varying vec3 teinte; varying float opacite;
void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.3,d); if(a<.02) discard; gl_FragColor=vec4(teinte*(1.+.25*smoothstep(.3,0.,d)),a*opacite); }`;
const BASE_V = `attribute float eclat, rate, choisi; uniform float taille; varying float e; varying float r; varying float c;
void main(){ e=eclat; r=rate; c=choisi; if(eclat<0.||dot(position,cameraPosition-position)<0.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; return; } vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=taille*(20.+26.*eclat)*(1.+.25*choisi)*clamp(3./-m.z,.75,1.35); }`;
const BASE_F = `varying float e; varying float r; varying float c;
void main(){ if(e<0.) discard; vec2 p=gl_PointCoord-.5; float k=(20.+26.*e)/46.; float d=(abs(p.x)+abs(p.y))*k*2.3; float halo=e*smoothstep(.5,.05,length(p))*.75;
  vec3 feu=mix(vec3(1.,.82,.38),vec3(1.,.36,.32),r); float plein=smoothstep(.42,.36,d), bord=smoothstep(.56,.5,d);
  vec3 co=mix(vec3(.03,.04,.07),mix(vec3(1.),feu,max(e,.0)),plein); if(c>.5) co=mix(vec3(.02,.03,.06),vec3(.25,.63,1.),plein);
  float a=max(bord,halo); if(a<.02) discard; gl_FragColor=vec4(mix(feu,co,bord),a); }`;
const ANNEAU_F = `uniform vec3 couleur; void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.46,d)*smoothstep(.36,.4,d); if(a<.02) discard; gl_FragColor=vec4(couleur,a); }`;
const ANNEAU_V = `uniform float taille; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=taille; }`;
// L'orbite est un ruban de 2 pixels de large : les lignes simples de la carte graphique sont trop fines sur un téléphone.
const LIGNE_V = `attribute vec3 suivant; attribute float cote; uniform vec2 ecran; uniform float large;
void main(){ mat4 m=projectionMatrix*modelViewMatrix; vec4 a=m*vec4(position,1.), b=m*vec4(suivant,1.);
  vec2 d=(b.xy/b.w-a.xy/a.w)*ecran; d=length(d)>1e-6?normalize(d):vec2(1.,0.);
  gl_Position=a+vec4(vec2(-d.y,d.x)*cote*large/ecran*a.w,0.,0.); }`;
const LIGNE_F = `uniform vec3 couleur; void main(){ gl_FragColor=vec4(couleur,.9); }`;

export function creerGlobe(canvas) {
  const rendu = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  rendu.setClearColor(0x05070c, 1);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(35, 1, 0.02, 200);
  const etoiles = new T.Group(); // tout ce qui ne tourne pas avec la Terre
  scene.add(etoiles);
  const V = new T.Vector3(), W = new T.Vector3();
  let ratio = Math.min(devicePixelRatio || 1, 2), largeur = 1, hauteur = 1, aDessiner = true;
  const u = { soleil: { value: new T.Vector3(1, 0, 0) }, plein: { value: 0 }, taille: { value: 3 }, attenue: { value: 1 }, couleurs: { value: COULEURS.map((c) => new T.Vector3(...c)) }, jour: { value: 0 }, phase: { value: 0 } };

  // --- Terre ---
  const boule = new T.SphereGeometry(1, 96, 64);
  const vide = { value: null };
  const terre = new T.Mesh(boule, new T.ShaderMaterial({ uniforms: { jour: vide, nuit: { value: null }, soleil: u.soleil, plein: u.plein }, vertexShader: TERRE_V, fragmentShader: TERRE_F }));
  const air = new T.Mesh(boule, new T.ShaderMaterial({ uniforms: { soleil: u.soleil, plein: u.plein }, vertexShader: TERRE_V, fragmentShader: AIR_F, transparent: true, side: T.BackSide, depthWrite: false }));
  air.scale.setScalar(1.045);
  terre.visible = false;
  scene.add(terre, air);
  // createImageBitmap décompresse l'image hors du fil principal : sans lui, la grande image de la Terre figeait l'écran.
  const lireImage = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} : ${r.status}`);
    const fichier = await r.blob();
    try { return await createImageBitmap(fichier, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { /* vieux navigateur */ }
    const i = new Image(); i.src = url; await i.decode(); return i;
  };
  const image = async (url) => {
    const t = new T.Texture(await lireImage(url));
    t.flipY = false; // l'image reste à l'endroit, c'est le shader de la Terre qui lit de haut en bas
    t.needsUpdate = true;
    t.colorSpace = T.NoColorSpace;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.anisotropy = Math.min(8, rendu.capabilities.getMaxAnisotropy());
    return t;
  };
  const texturer = (nom, t) => { const avant = terre.material.uniforms[nom].value; terre.material.uniforms[nom].value = t; avant?.dispose(); aDessiner = true; };
  const terrePrete = Promise.all([image('images/terre-jour-petit.webp'), image('images/terre-nuit.webp')]).then(([j, n]) => {
    texturer('jour', j); texturer('nuit', n); terre.visible = true;
    image('images/terre-jour.webp').then((t) => texturer('jour', t)).catch(() => {}); // la petite image suffit si la grande échoue
  });

  const points = (geo, vertexShader, fragmentShader, uniforms, parent, plus = {}) => {
    const p = new T.Points(geo, new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, ...plus }));
    p.frustumCulled = false;
    parent.add(p);
    return p;
  };

  // --- couches de satellites en direct ---
  const couches = {};
  function ajouterCouche(nom, d) {
    const N = d.id.length, geo = new T.BufferGeometry();
    const A = new T.InterleavedBuffer(new Float32Array(N * 6), 6), B = new T.InterleavedBuffer(new Float32Array(N * 6), 6);
    A.setUsage(T.DynamicDrawUsage); B.setUsage(T.DynamicDrawUsage);
    const attr = (buf, o) => new T.InterleavedBufferAttribute(buf, 3, o);
    geo.setAttribute('position', attr(A, 0)); geo.setAttribute('vA', attr(A, 3)); geo.setAttribute('pB', attr(B, 0)); geo.setAttribute('vB', attr(B, 3));
    geo.setAttribute('role', new T.BufferAttribute(Uint8Array.from(d.role, (r, k) => (d.type[k] ? 9 : r)), 1));
    geo.setAttribute('vis', new T.BufferAttribute(new Uint8Array(N), 1));
    const uni = { ...u, s: { value: 0 }, pas: { value: 1 } };
    const c = { nom, N, bufs: [A, B], temps: [NaN, NaN], uni, vis: geo.attributes.vis, rang: new Map(d.id.map((id, k) => [id, k])), dessin: points(geo, DIRECT_V, POINT_F, uni, etoiles), prochaine: null, attente: false };
    couches[nom] = c;
    return c;
  }
  function poserCle(c, j, ms, t) { c.bufs[j].array.set(t); c.bufs[j].needsUpdate = true; c.temps[j] = ms; aDessiner = true; }

  // --- couches du passé ---
  const passe = {};
  function ajouterPasse(nom, d) {
    const N = d.id.length, geo = new T.BufferGeometry(), orbites = new Float32Array(N * 3), angles = new Float32Array(N * 3), vie = new Float32Array(N * 2), vis = new Uint8Array(N);
    const sort = (x) => { x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d); x = Math.imul(x ^ (x >>> 12), 0x297a2d39); return ((x ^ (x >>> 15)) >>> 0) / 4294967296; };
    for (let k = 0; k < N; k++) {
      const connu = d.peri[k] >= 0 && d.apo[k] >= 0;
      orbites.set([1 + Math.max(d.peri[k], 80) / 6378.137, 1 + Math.max(d.apo[k], 80) / 6378.137, d.inc[k] * RAD], k * 3);
      angles.set([1, 2, 3].map((g) => sort(d.id[k] * 7919 + g * 104729) * 6.2831853), k * 3); // toujours le même tirage pour un même satellite
      vie.set([d.debut[k], d.fin[k]], k * 2);
      vis[k] = connu ? 1 : 0;
    }
    geo.setAttribute('position', new T.BufferAttribute(orbites, 3)); geo.setAttribute('angles', new T.BufferAttribute(angles, 3)); geo.setAttribute('vie', new T.BufferAttribute(vie, 2));
    geo.setAttribute('role', new T.BufferAttribute(Uint8Array.from(d.role, (r, k) => (d.type[k] ? 9 : r)), 1)); geo.setAttribute('vis', new T.BufferAttribute(vis, 1));
    passe[nom] = { nom, N, d, orbites, angles, vie, vis, rang: new Map(d.id.map((id, k) => [id, k])), dessin: points(geo, PASSE_V, POINT_F, u, etoiles) };
    passe[nom].dessin.visible = false;
    return passe[nom];
  }

  // --- bases, lieu de l'observateur, satellite choisi, orbite ---
  let bases = null;
  function ajouterBases(liste) {
    const geo = new T.BufferGeometry(), N = liste.length;
    geo.setAttribute('position', new T.BufferAttribute(Float32Array.from(liste.flatMap((b) => surTerre(b.lat, b.lon, 1.003).toArray())), 3));
    for (const nom of ['eclat', 'rate', 'choisi']) geo.setAttribute(nom, new T.BufferAttribute(new Float32Array(N), 1));
    bases = { N, dessin: points(geo, BASE_V, BASE_F, { taille: { value: 1 } }, scene, { depthTest: false }), geo };
    bases.dessin.renderOrder = 2;
    bases.dessin.visible = false;
  }
  const unPoint = () => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(3), 3)); return g; };
  const anneau = points(unPoint(), ANNEAU_V, ANNEAU_F, { taille: { value: 24 }, couleur: { value: new T.Vector3(1, 1, 1) } }, etoiles, { depthTest: false });
  const lieu = points(unPoint(), ANNEAU_V, ANNEAU_F, { taille: { value: 18 }, couleur: { value: new T.Vector3(0.25, 0.63, 1) } }, scene, { depthTest: false });
  let lieuVu = null;
  anneau.visible = lieu.visible = false;
  anneau.renderOrder = 3;
  const ligne = new T.Mesh(new T.BufferGeometry(), new T.ShaderMaterial({ uniforms: { couleur: { value: new T.Vector3(1, 1, 1) }, ecran: { value: { x: 1, y: 1 } }, large: { value: 2 } }, vertexShader: LIGNE_V, fragmentShader: LIGNE_F, transparent: true, depthWrite: false, side: 2 })); // side 2 : visible des deux côtés
  ligne.frustumCulled = false; ligne.visible = false;
  etoiles.add(ligne);
  function tracer(t, role) {
    ligne.visible = !!t;
    aDessiner = true;
    if (!t) return;
    const N = t.length / 3, pos = new Float32Array(N * 6), suiv = new Float32Array(N * 6), cote = new Float32Array(N * 2), index = [];
    for (let k = 0; k < N; k++) {
      const p = t.subarray(k * 3, k * 3 + 3), q = k < N - 1 ? t.subarray(k * 3 + 3, k * 3 + 6) : p.map((x, i) => 2 * x - t[k * 3 - 3 + i]);
      pos.set(p, k * 6); pos.set(p, k * 6 + 3); suiv.set(q, k * 6); suiv.set(q, k * 6 + 3); cote.set([1, -1], k * 2);
      if (k < N - 1) index.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2);
    }
    ligne.geometry.dispose();
    const g = ligne.geometry = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('suivant', new T.BufferAttribute(suiv, 3)); g.setAttribute('cote', new T.BufferAttribute(cote, 1));
    g.setIndex(index);
    ligne.material.uniforms.couleur.value.set(...COULEURS[role]);
  }

  // --- positions calculées côté processeur, pour le doigt et l'étiquette ---
  function place(c, k, sortie) {
    const o = k * 6, a = c.bufs[0].array, b = c.bufs[1].array, s = c.uni.s.value, p = c.uni.pas.value, s2 = s * s, s3 = s2 * s;
    if (!a[o] && !a[o + 1] && !a[o + 2]) return null;
    const f = (j) => (2 * s3 - 3 * s2 + 1) * a[o + j] + (s3 - 2 * s2 + s) * p * a[o + 3 + j] + (3 * s2 - 2 * s3) * b[o + j] + (s3 - s2) * p * b[o + 3 + j];
    return sortie.set(f(0), f(1), f(2));
  }
  function placePasse(c, k, sortie) {
    const [p, q, inc] = c.orbites.subarray(k * 3, k * 3 + 3), [om, w, m0] = c.angles.subarray(k * 3, k * 3 + 3), j = u.jour.value;
    if (!c.vis[k] || j < c.vie[k * 2] || (c.vie[k * 2 + 1] >= 0 && j >= c.vie[k * 2 + 1])) return null;
    const a = (p + q) / 2, e = (q - p) / (q + p), M = (m0 + 1.2394e-3 / a ** 1.5 * u.phase.value) % (2 * Math.PI);
    let E = e > 0.7 ? Math.PI : M;
    for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    return ellipse(a, e, E, om, w, inc, sortie);
  }
  function ellipse(a, e, E, om, w, inc, sortie) {
    const x = a * (Math.cos(E) - e), y = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);
    const co = Math.cos(om), so = Math.sin(om), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(inc), si = Math.sin(inc);
    return sortie.set((co * cw - so * sw * ci) * x - (co * sw + so * cw * ci) * y, si * (sw * x + cw * y), -((so * cw + co * sw * ci) * x + (co * cw * ci - so * sw) * y));
  }
  function orbitePasse(c, k) {
    const [p, q, inc] = c.orbites.subarray(k * 3, k * 3 + 3), [om, w] = c.angles.subarray(k * 3, k * 3 + 3), t = new Float32Array(181 * 3), v = new T.Vector3();
    for (let i = 0; i <= 180; i++) ellipse((p + q) / 2, (q - p) / (q + p), i / 90 * Math.PI, om, w, inc, v).toArray(t, i * 3);
    return t;
  }

  // --- caméra : on tourne autour du centre de la Terre ---
  const oeil = { lat: 25, lon: 5, dist: 5, vLat: 0, vLon: 0 };
  let but = null; // endroit où voler, ou satellite à suivre
  let marges = { haut: 0, bas: 0, gauche: 0 }, decal = [0, 0];
  const demiAngle = () => Math.atan(Math.tan(17.5 * RAD) * Math.min(1, (largeur - Math.abs(marges.gauche)) / hauteur, (hauteur - marges.haut - Math.min(marges.bas, hauteur * 0.5)) / hauteur));
  const distancePour = (r) => Math.min(60, Math.max(1.2, r / Math.sin(demiAngle() * 0.94)));
  const ecartLon = (a, b) => ((a - b + 540) % 360) - 180;
  function bougerCamera(dt) {
    let vivant = false;
    if (but) {
      const f = moinsDeMouvement.matches ? 1 : 1 - Math.exp(-dt * 4.5), dl = ecartLon(but.lon, oeil.lon), dla = but.lat - oeil.lat, dd = Math.log((but.dist ?? oeil.dist) / oeil.dist);
      oeil.lon += dl * f; oeil.lat += dla * f; oeil.dist *= Math.exp(dd * f);
      vivant = true;
      if (!but.suit && Math.abs(dl) + Math.abs(dla) < 0.05 && Math.abs(dd) < 0.002) but = null;
    } else if (oeil.vLat || oeil.vLon) {
      oeil.lon += oeil.vLon * dt; oeil.lat += oeil.vLat * dt;
      const f = Math.exp(-dt * 3.2);
      oeil.vLon *= f; oeil.vLat *= f; vivant = true;
      if (Math.abs(oeil.vLon) + Math.abs(oeil.vLat) < 0.3) oeil.vLon = oeil.vLat = 0;
    }
    oeil.lat = Math.max(-88, Math.min(88, oeil.lat));
    oeil.lon = ecartLon(oeil.lon, 0);
    const cible = [-marges.gauche / 2, (Math.min(marges.bas, hauteur * 0.5) - marges.haut) / 2];
    for (const k of [0, 1]) { const e = cible[k] - decal[k]; if (Math.abs(e) > 0.5) { decal[k] += e * (moinsDeMouvement.matches ? 1 : 1 - Math.exp(-dt * 10)); vivant = true; } else decal[k] = cible[k]; }
    camera.position.copy(surTerre(oeil.lat, oeil.lon, oeil.dist));
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.near = Math.max(0.005, (oeil.dist - 1) * 0.3);
    camera.far = oeil.dist + 70;
    camera.setViewOffset(largeur, hauteur, decal[0], decal[1], largeur, hauteur);
    camera.updateMatrixWorld();
    return vivant;
  }

  function tailler() {
    largeur = innerWidth; hauteur = innerHeight;
    rendu.setPixelRatio(ratio);
    rendu.setSize(largeur, hauteur, false);
    camera.aspect = largeur / hauteur;
    aDessiner = true;
  }
  const versEcran = (v) => { V.copy(v).project(camera); return { x: (V.x + 1) / 2 * largeur, y: (1 - V.y) / 2 * hauteur, devant: V.z < 1 }; };
  // Le point est-il caché derrière la Terre ?
  function cache(p) {
    W.copy(p).sub(camera.position);
    const a = W.lengthSq(), b = camera.position.dot(W), d = b * b - a * (camera.position.lengthSq() - 0.999);
    return d > 0 && (-b - Math.sqrt(d)) / a < 1 && -b > 0;
  }
  function sousDoigt(x, y) { // lieu de la Terre sous le doigt
    V.set(x / largeur * 2 - 1, 1 - y / hauteur * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const b = camera.position.dot(V), d = b * b - camera.position.lengthSq() + 1;
    if (d < 0) return null;
    V.multiplyScalar(-b - Math.sqrt(d)).add(camera.position);
    return { lat: Math.asin(V.y) / RAD, lon: Math.atan2(-V.z, V.x) / RAD };
  }
  // Satellite ou base le plus proche du doigt.
  function toucher(x, y, rayon = 24) {
    let mieux = null, dm = rayon * rayon;
    const p = new T.Vector3();
    const essai = (v, quoi, avantage) => {
      const e = versEcran(v), d = ((e.x - x) ** 2 + (e.y - y) ** 2) * avantage;
      if (e.devant && d < dm && !cache(v)) { dm = d; mieux = quoi; }
    };
    if (bases?.dessin.visible) for (let k = 0; k < bases.N; k++) if (bases.geo.attributes.eclat.array[k] >= 0) essai(p.fromBufferAttribute(bases.geo.attributes.position, k), { base: k }, 0.35);
    for (const c of Object.values(couches)) if (c.dessin.visible) for (let k = 0; k < c.N; k++) if (c.vis.array[k] && place(c, k, p)) essai(p.applyMatrix4(etoiles.matrixWorld), { couche: c.nom, k }, 1);
    for (const c of Object.values(passe)) if (c.dessin.visible) for (let k = 0; k < c.N; k++) if (placePasse(c, k, p)) essai(p.applyMatrix4(etoiles.matrixWorld), { passe: c.nom, k }, 1);
    return mieux;
  }

  // --- doigts, souris, clavier ---
  const doigts = new Map();
  let geste = null, surTap = () => {}, surPrise = () => {};
  const parPixel = () => Math.max(oeil.dist - 1, 0.04) * 2 * Math.tan(17.5 * RAD) / hauteur / RAD * Math.min(1, 1.6 / Math.sqrt(oeil.dist));
  const zoomer = (f) => {
    oeil.dist = Math.max(1.05, Math.min(60, 1 + (oeil.dist - 1) * f));
    if (but) { but.dist = oeil.dist; if (!but.suit) but = null; }
    aDessiner = true;
  };
  const ecart = () => { const [a, b] = [...doigts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    oeil.vLat = oeil.vLon = 0;
    geste = doigts.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), bouge: false, traces: [] } : { pince: ecart(), bouge: true, traces: [] };
  });
  canvas.addEventListener('pointermove', (e) => {
    const d = doigts.get(e.pointerId);
    if (!d || !geste) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    if (doigts.size === 2) { const n = ecart(); if (geste.pince > 10) zoomer(geste.pince / n); geste.pince = n; return; }
    if (!geste.bouge && Math.hypot(e.clientX - geste.x, e.clientY - geste.y) < 8) return;
    if (!geste.bouge) { geste.bouge = true; but = null; surPrise(); }
    const f = parPixel(), dLon = -dx * f / Math.max(0.35, Math.cos(oeil.lat * RAD)), dLat = dy * f, t = performance.now();
    oeil.lon += dLon; oeil.lat += dLat;
    geste.traces.push([t, dLon, dLat]);
    geste.traces = geste.traces.filter((q) => t - q[0] < 90);
    aDessiner = true;
  });
  const lever = (e) => {
    if (!doigts.delete(e.pointerId) || !geste) return;
    if (e.type === 'pointerup' && !geste.bouge && performance.now() - geste.t < 500) surTap(e.clientX, e.clientY, e.pointerType === 'mouse' ? 12 : 24);
    else if (!doigts.size && geste.traces.length > 1 && !moinsDeMouvement.matches) {
      const t = performance.now(), duree = Math.max(0.03, (t - geste.traces[0][0]) / 1000);
      if (t - geste.traces.at(-1)[0] < 60) { oeil.vLon = geste.traces.reduce((s, q) => s + q[1], 0) / duree; oeil.vLat = geste.traces.reduce((s, q) => s + q[2], 0) / duree; }
    }
    geste = doigts.size ? { bouge: true, traces: [] } : null;
  };
  canvas.addEventListener('pointerup', lever);
  canvas.addEventListener('pointercancel', lever);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomer(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0045)); }, { passive: false });
  canvas.addEventListener('gesturestart', (e) => e.preventDefault());
  canvas.addEventListener('keydown', (e) => {
    const p = Math.min(15, 6 * (oeil.dist - 1)), pas = { ArrowLeft: [-p, 0], ArrowRight: [p, 0], ArrowUp: [0, p], ArrowDown: [0, -p] }[e.key];
    if (pas) { but = null; surPrise(); oeil.lon += pas[0]; oeil.lat += pas[1]; } else if (e.key === '+' || e.key === '=') zoomer(0.8); else if (e.key === '-') zoomer(1.25); else return;
    e.preventDefault(); aDessiner = true;
  });

  // --- une image ---
  let dernier = 0, lentes = 0, images60 = [];
  const mesure = { ips: 0, points: 0 };
  function dessiner(ms, anime, choisi) {
    const t = performance.now(), dt = Math.min(0.1, (t - dernier) / 1000 || 0.016);
    const bouge = bougerCamera(dt) || doigts.size > 0;
    // Rien ne bouge vite : 20 images par seconde suffisent, la batterie dit merci.
    if (!anime && !bouge && !aDessiner && t - dernier < 48) return false;
    images60.push(t); while (images60.length && t - images60[0] > 1000) images60.shift();
    mesure.ips = images60.length;
    // Téléphone trop lent pendant une animation : on dessine un peu moins fin plutôt que de saccader.
    if ((anime || bouge) && document.visibilityState === 'visible') { lentes = t - dernier > 26 && t - dernier < 200 ? lentes + 1 : Math.max(0, lentes - 1); if (lentes > 45 && ratio > 1) { ratio = Math.max(1, ratio - 0.5); lentes = 0; tailler(); } }
    dernier = t; aDessiner = false;
    etoiles.rotation.y = -sideral(ms);
    etoiles.updateMatrixWorld();
    if (!u.plein.value) u.soleil.value.copy(soleil(ms));
    u.taille.value = ratio * Math.max(3.1, Math.min(4.4, Math.min(largeur, hauteur) / 190));
    if (bases) bases.dessin.material.uniforms.taille.value = ratio;
    ligne.material.uniforms.ecran.value = { x: largeur, y: hauteur };
    anneau.material.uniforms.taille.value = 26 * ratio; lieu.material.uniforms.taille.value = 18 * ratio;
    for (const c of Object.values(couches)) {
      const [a, b] = c.temps;
      c.uni.pas.value = (b - a) / 1000;
      c.uni.s.value = Math.max(-0.5, Math.min(1.5, (ms - a) / (b - a))) || 0;
    }
    let repere = null;
    const p = choisi && (choisi.passe ? placePasse(passe[choisi.passe], choisi.k, W.clone()) : couches[choisi.couche] && place(couches[choisi.couche], choisi.k, W.clone()));
    anneau.visible = !!p;
    if (p) {
      anneau.geometry.attributes.position.setXYZ(0, p.x, p.y, p.z); anneau.geometry.attributes.position.needsUpdate = true;
      const terrestre = p.clone().applyMatrix4(etoiles.matrixWorld), e = versEcran(terrestre), r = terrestre.length();
      repere = { x: e.x, y: e.y, cache: !e.devant || cache(terrestre), r, lat: Math.asin(terrestre.y / r) / RAD, lon: Math.atan2(-terrestre.z, terrestre.x) / RAD };
      anneau.visible = !repere.cache;
      if (but?.suit) { but.lat = repere.lat; but.lon = repere.lon; }
    }
    lieu.visible = !!lieuVu && V.fromBufferAttribute(lieu.geometry.attributes.position, 0).dot(W.copy(camera.position).sub(V)) > 0;
    rendu.render(scene, camera);
    mesure.points = rendu.info.render.points; mesure.ratio = ratio;
    return { repere };
  }

  // La carte graphique prépare chaque dessin la première fois qu'il apparaît, ce qui fige l'image.
  // On les dessine donc une fois d'avance, puis on redessine aussitôt sans eux : l'œil n'en voit rien.
  async function preparer() {
    await rendu.compileAsync(scene, camera).catch(() => {});
    if (!ligne.geometry.index) tracer(new Float32Array([2, 0, 0, 2, 0.01, 0]), 0);
    ligne.visible = false;
    const montres = [anneau, lieu, ligne, bases?.dessin, ...Object.values(passe).map((c) => c.dessin)].filter((x) => x && !x.visible);
    for (const x of montres) x.visible = true;
    rendu.render(scene, camera);
    for (const x of montres) x.visible = false;
    rendu.render(scene, camera);
  }

  addEventListener('resize', tailler);
  tailler();
  return {
    couches, passe, u, oeil, mesure, terrePrete, ajouterCouche, poserCle, ajouterPasse, ajouterBases, tracer, orbitePasse, dessiner, sousDoigt, toucher, distancePour,
    redessiner: () => { aDessiner = true; },
    preparer,
    get bases() { return bases; },
    marges: (m) => { marges = { ...marges, ...m }; aDessiner = true; },
    voler: (lat, lon, dist, suit) => { but = { lat, lon, dist, suit }; oeil.vLat = oeil.vLon = 0; },
    lacher: () => { but = null; },
    get suit() { return !!but?.suit; },
    surTap: (f) => { surTap = f; }, surPrise: (f) => { surPrise = f; },
    montrerLieu: (l) => { lieuVu = l; if (l) { surTerre(l.lat, l.lon, 1.004).toArray(lieu.geometry.attributes.position.array); lieu.geometry.attributes.position.needsUpdate = true; } aDessiner = true; },
  };
}
