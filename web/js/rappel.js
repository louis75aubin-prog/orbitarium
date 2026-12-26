// Le rappel d'un passage ou d'un décollage : un événement de calendrier (fichier .ics) fabriqué ici, dans le navigateur.
// La position de l'utilisateur n'y est pas écrite : un calendrier est souvent copié sur un serveur (iCloud, Google).
export const AVANCE = 10; // minutes entre l'alerte et le début du passage
const MINUTE = 60000;

const heureUtc = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, ''); // 2026-12-24T05:41:00.000Z devient 20261224T054100Z
const proteger = (t) => t.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
// Une ligne ne dépasse pas 75 octets : la suite va à la ligne, après une espace. Un « é » compte pour deux octets.
function plier(ligne) {
  const sortie = [];
  let morceau = '', taille = 0;
  for (const c of ligne) {
    const n = new TextEncoder().encode(c).length;
    if (taille + n > 74) { sortie.push(morceau); morceau = ''; taille = 0; }
    morceau += c; taille += n;
  }
  return [...sortie, morceau].join('\r\n ');
}

// Trop tard pour être prévenu à temps : le passage commence dans moins de 10 minutes.
export const tropTard = (p, ms) => p.debut.t - ms < AVANCE * MINUTE;

// uid : un nom unique, pour qu'un événement ajouté deux fois remplace le premier. jour : vrai si l'heure n'est pas connue.
export function fabriquer({ uid, debut, fin, jour, titre, texte, alerte }, ms) {
  const date = (t) => new Date(t).toISOString().slice(0, 10).replaceAll('-', '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orbitarium//Rappels//FR', 'BEGIN:VEVENT', `UID:${uid}@orbitarium`, `DTSTAMP:${heureUtc(ms)}`,
    ...(jour ? [`DTSTART;VALUE=DATE:${date(debut)}`, `DTEND;VALUE=DATE:${date(debut + 24 * 60 * MINUTE)}`] : [`DTSTART:${heureUtc(debut)}`, `DTEND:${heureUtc(fin)}`]),
    `SUMMARY:${proteger(titre)}`, `DESCRIPTION:${proteger(texte)}`, 'TRANSP:TRANSPARENT', // n'affiche pas « occupé »
    ...(alerte ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${proteger(titre)}`, `TRIGGER:-PT${alerte}M`, 'END:VALARM'] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(plier).join('\r\n');
}

export function evenement(p, titre, texte, ms) {
  const debut = Math.floor(p.debut.t / MINUTE) * MINUTE, fin = Math.max(Math.ceil(p.fin.t / MINUTE) * MINUTE, debut + MINUTE);
  const uid = `passage-${p.id}-${Math.round(p.haut.t / (30 * MINUTE))}`; // le même passage recalculé plus tard garde en général le même nom
  return fabriquer({ uid, debut, fin, titre, texte, alerte: AVANCE }, ms);
}

// Donne l'événement au navigateur : l'iPhone ouvre sa fiche de calendrier, un ordinateur télécharge le fichier.
export function donner(contenu, nom) {
  const adresse = URL.createObjectURL(new Blob([contenu], { type: 'text/calendar;charset=utf-8' }));
  const lien = document.createElement('a');
  lien.href = adresse; lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(adresse), 60000);
}
export const ajouterAuCalendrier = (p, titre, texte) => donner(evenement(p, titre, texte, Date.now()), 'passage.ics');
