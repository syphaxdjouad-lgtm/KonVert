import type { Editor } from 'grapesjs'

/**
 * Dans un <button> en cours d'écriture, le navigateur prend la barre d'espace
 * pour un clic : « Je fonce » devenait « Jefonce ». On écrit l'espace à sa place.
 */
export function typeSpacesInButtons(doc: Document): void {
  const onSpace = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null
    if (e.key !== ' ' || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    if (el?.tagName !== 'BUTTON' || !/^(?:true|plaintext-only|)$/.test(el.getAttribute('contenteditable') ?? 'false')) return
    e.preventDefault()
    if (e.type === 'keydown') doc.execCommand('insertText', false, ' ')
  }
  doc.addEventListener('keydown', onSpace)
  doc.addEventListener('keyup', onSpace) // Firefox clique au relâchement
}

/** À chaque chargement du cadre de la page (un par ouverture de l'éditeur). */
export function enableButtonSpaces(editor: Editor): void {
  editor.on('canvas:frame:load', ({ window: frame }: { window?: Window }) => {
    if (frame?.document) typeSpacesInButtons(frame.document)
  })
}
