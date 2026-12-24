// La caméra derrière le ciel, en option. L'image va seulement à l'écran : elle n'est ni enregistrée ni envoyée.
const REFUS = 'Tu as refusé la caméra, aucun souci : le ciel marche sans.';
const ABSENTE = 'Aucune caméra trouvée sur cet appareil.';
const RATEE = 'La caméra n’a pas pu s’allumer. Ferme les autres applis qui s’en servent, puis réessaie.';

export function creerCamera(video) {
  let flux = null, demande = 0;
  video.muted = true;
  function eteindre() {
    demande++; // une demande encore en attente sera refermée dès son arrivée
    flux?.getTracks().forEach((p) => p.stop());
    flux = null; video.srcObject = null; video.hidden = true;
  }
  return {
    eteindre,
    get allumee() { return flux !== null; },
    // Renvoie null si l'image est là, sinon la phrase à afficher.
    async allumer(siCoupee) {
      eteindre();
      const moi = demande;
      if (!navigator.mediaDevices?.getUserMedia) return ABSENTE;
      let nouveau;
      try {
        nouveau = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      } catch (e) { return e.name === 'NotAllowedError' ? REFUS : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? ABSENTE : RATEE; }
      if (moi !== demande) { nouveau.getTracks().forEach((p) => p.stop()); return null; } // le mode a été quitté pendant la question
      flux = nouveau; video.srcObject = flux; video.hidden = false;
      flux.getVideoTracks()[0].addEventListener('ended', () => { if (flux === nouveau) { eteindre(); siCoupee(); } }); // un appel, par exemple
      try { await video.play(); } catch { if (flux === nouveau) { eteindre(); return RATEE; } }
      return null;
    },
    // Combien de pixels pour 45°, avec cet angle de vue, quand l'image remplit un écran de L sur H ?
    focale(champ, L, H) {
      const { videoWidth: l, videoHeight: h } = video;
      return l ? focaleImage(champ, l, h, L, H) : null;
    },
  };
}
// L'image est agrandie jusqu'à couvrir l'écran, et ce qui dépasse est coupé. champ : angle vu dans le grand côté de l'image entière.
export const focaleImage = (champ, l, h, L, H) => Math.max(L / l, H / h) * Math.max(l, h) / 2 / Math.tan(champ * Math.PI / 360);
