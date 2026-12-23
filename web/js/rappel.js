// Le rappel d'un passage : un événement de calendrier (fichier .ics) fabriqué ici, dans le navigateur.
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

export function evenement(p, titre, texte, ms) {
  const debut = Math.floor(p.debut.t / MINUTE) * MINUTE, fin = Math.max(Math.ceil(p.fin.t / MINUTE) * MINUTE, debut + MINUTE);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orbitarium//Passages//FR', 'BEGIN:VEVENT',
    `UID:passage-${p.id}-${Math.round(p.haut.t / (30 * MINUTE))}@orbitarium`, // le même passage recalculé plus tard garde en général le même nom
    `DTSTAMP:${heureUtc(ms)}`, `DTSTART:${heureUtc(debut)}`, `DTEND:${heureUtc(fin)}`,
    `SUMMARY:${proteger(titre)}`, `DESCRIPTION:${proteger(texte)}`, 'TRANSP:TRANSPARENT', // n'affiche pas « occupé »
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${proteger(titre)}`, `TRIGGER:-PT${AVANCE}M`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(plier).join('\r\n');
}

// Donne l'événement au navigateur : l'iPhone ouvre sa fiche de calendrier, un ordinateur télécharge le fichier.
export function ajouterAuCalendrier(p, titre, texte) {
  const adresse = URL.createObjectURL(new Blob([evenement(p, titre, texte, Date.now())], { type: 'text/calendar;charset=utf-8' }));
  const lien = document.createElement('a');
  lien.href = adresse; lien.download = 'passage.ics';
  lien.click();
  setTimeout(() => URL.revokeObjectURL(adresse), 60000);
}
