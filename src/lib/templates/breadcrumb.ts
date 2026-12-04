// Fil d'Ariane des templates : toujours sur une seule ligne. Le titre produit
// (souvent 60-120 caractères quand il vient d'AliExpress) est tronqué avec
// « … » quand la place manque, au lieu de s'étaler sur 2-3 lignes à 390 px.
// Sur desktop, rien ne change tant que le fil tient sur la ligne.

/** Conteneur flex du fil d'Ariane (les liens et séparateurs gardent leur largeur). */
export const CRUMB_ROW = 'white-space:nowrap;overflow:hidden;min-width:0;'

/** Élément courant (titre produit) dans un conteneur flex : seul à rétrécir. */
export const CRUMB_CURRENT = 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'

/** Conteneur bloc (liens et séparateurs en ligne) : l'ellipsis se pose sur le bloc. */
export const CRUMB_BLOCK = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'
