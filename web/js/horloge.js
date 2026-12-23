// L'heure affichée par le globe. À ×1, c'est toujours l'heure réelle.
export const horloge = {
  vitesse: 1,
  depart: 0,
  repere: 0,
  maintenant() {
    return this.vitesse === 1 ? Date.now() : this.depart + (performance.now() - this.repere) * this.vitesse;
  },
  regler(v) {
    this.depart = v === 1 ? Date.now() : this.maintenant();
    this.repere = performance.now();
    this.vitesse = v;
  },
};
