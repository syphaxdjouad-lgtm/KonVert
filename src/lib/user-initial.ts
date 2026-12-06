// Initiale affichée dans les avatars du dashboard (en-tête, Paramètres).
// Source unique : le nom du profil (table users), sinon l'email.
// Array.from découpe par point de code : un nom qui commence par un
// caractère hors BMP n'est pas coupé en deux.
export function getUserInitial(name?: string | null, email?: string | null): string {
  for (const candidate of [name, email]) {
    const first = Array.from(candidate?.trim() ?? '')[0]
    if (first) return first.toLocaleUpperCase('fr-FR')
  }
  return '?'
}
