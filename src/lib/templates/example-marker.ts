// Contenu d'exemple d'un template (avis, compteurs, stock, compte à rebours,
// prix barré par défaut) : conservé sur la page (décision founder), mais
// marqué pour que l'éditeur l'affiche comme « Exemple — à remplacer ».
//
// L'attribut est inerte : sans la feuille de style injectée par l'éditeur
// (withExampleBadges), la page publiée/exportée n'affiche aucun badge.

export const EXAMPLE_ATTR_NAME = 'data-kvt-example'
export const EXAMPLE_ATTR = `${EXAMPLE_ATTR_NAME}="true"`
export const EXAMPLE_BADGE_LABEL = 'Exemple — à remplacer'

/** ` data-kvt-example="true"` si le bloc vient des valeurs par défaut, sinon "". */
export function exampleAttr(isExample: boolean): string {
  return isExample ? ` ${EXAMPLE_ATTR}` : ''
}

export const EDITOR_STYLE_ID = 'kvt-example-badges'

// Badge en pseudo-élément ABSOLU dans le coin du bloc : hors du flux, il ne
// crée ni cellule de grille (compte à rebours décalé) ni décalage de texte
// (prix/étoiles chevauchés) — QA éditeur 05/12. Le bloc d'exemple sert de
// repère : le script passe en position:relative ceux qui sont statiques
// (ceux déjà positionnés par le template gardent leur position). Éditeur uniquement.
const EDITOR_STYLE = `<style id="${EDITOR_STYLE_ID}">
[${EXAMPLE_ATTR_NAME}]{outline:1px dashed #d97706!important;outline-offset:2px}
[${EXAMPLE_ATTR_NAME}]::before{content:"${EXAMPLE_BADGE_LABEL}";position:absolute;top:0;left:0;z-index:20;margin:0;padding:1px 6px;border-radius:0 0 4px 0;background:#fef3c7;color:#92400e;font:600 10px/1.5 system-ui,sans-serif;letter-spacing:0;text-transform:none;text-decoration:none;white-space:nowrap;pointer-events:none}
</style>
<script id="${EDITOR_STYLE_ID}-anchor">
document.addEventListener('DOMContentLoaded',function(){document.querySelectorAll('[${EXAMPLE_ATTR_NAME}]').forEach(function(el){if(getComputedStyle(el).position==='static')el.style.position='relative'})});
</script>`

/** Injecte (une seule fois) la feuille de style des badges — aperçu éditeur uniquement. */
export function withExampleBadges(html: string): string {
  if (html.includes(`id="${EDITOR_STYLE_ID}"`)) return html
  if (html.includes('</head>')) return html.replace('</head>', `${EDITOR_STYLE}\n</head>`)
  return EDITOR_STYLE + html
}
