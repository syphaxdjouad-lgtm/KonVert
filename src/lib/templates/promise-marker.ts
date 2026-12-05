// Repère « Promesse à vérifier » — aperçu éditeur uniquement.
//
// Les anciennes pages (générées avant #75/#77 et le fact-guard du 06/12)
// peuvent contenir des promesses chiffrées (« expédié sous 24 h », « retour
// 30 jours », « garantie 2 ans », « livraison offerte dès 50 € ») ou des
// affirmations produit (« certifié bio », « neutre en carbone », « élu
// meilleur produit 2027 »). Décision founder : on ne réécrit pas leur texte,
// on le SIGNALE dans l'éditeur pour que le marchand le vérifie.
//
// Même mécanisme que le marqueur d'exemple (example-marker.ts) : un script
// injecté dans l'iframe d'aperçu pose l'attribut data-kvt-verify sur le bloc
// concerné, une feuille de style réservée à l'éditeur affiche le badge.
// L'export / la publication retirent attribut, style et script
// (stripEditorMarkup) : rien ne part chez le client.

import { POLICY_PROMISE_PATTERNS, PRODUCT_CLAIM_PATTERNS } from '@/lib/claims/detect-claims'

export const PROMISE_ATTR_NAME = 'data-kvt-verify'
export const PROMISE_BADGE_LABEL = 'Promesse à vérifier'
export const PROMISE_STYLE_ID = 'kvt-promise-flags'
export const PROMISE_SCRIPT_ID = `${PROMISE_STYLE_ID}-script`

// JSON sûr dans un <script> : aucun « < » littéral (pas de </script> possible).
function patternsJson(patterns: { re: RegExp }[]): string {
  return JSON.stringify(patterns.map(({ re }) => [re.source, re.flags])).replace(/</g, '\\u003c')
}

// Badge en pseudo-élément ::after, coin haut-droit (le badge « Exemple » est en
// haut-gauche via ::before) : hors du flux, il ne décale pas la mise en page.
const STYLE = `<style id="${PROMISE_STYLE_ID}">
[${PROMISE_ATTR_NAME}]{outline:2px dashed #dc2626!important;outline-offset:2px}
[${PROMISE_ATTR_NAME}]::after{content:"${PROMISE_BADGE_LABEL}";position:absolute;top:0;right:0;z-index:21;margin:0;padding:1px 6px;border-radius:0 0 0 4px;background:#fee2e2;color:#991b1b;font:600 10px/1.5 system-ui,sans-serif;letter-spacing:0;text-transform:none;text-decoration:none;white-space:nowrap;pointer-events:none}
</style>`

// Script autonome (ES5) exécuté dans l'iframe : parcourt les nœuds texte,
// remonte au premier bloc non inline et teste son texte. Les blocs d'exemple
// (data-kvt-example) ont déjà leur badge : ignorés.
const SCRIPT = `<script id="${PROMISE_SCRIPT_ID}">
(function(){
var P=${patternsJson(POLICY_PROMISE_PATTERNS)},C=${patternsJson(PRODUCT_CLAIM_PATTERNS)};
function rx(a){return a.map(function(p){return new RegExp(p[0],p[1])})}
var policy=rx(P),claims=rx(C);
function fold(s){return s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase()}
function hit(t){if(!t)return false;var i;for(i=0;i<policy.length;i++)if(policy[i].test(t))return true;var f=fold(t);for(i=0;i<claims.length;i++)if(claims[i].test(f))return true;return false}
var INLINE=/^(A|B|STRONG|EM|I|SPAN|SMALL|BR|SUP|SUB|U|MARK|LABEL|S|DEL|INS|CODE)$/;
function run(){
if(!document.body)return;
var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,null),n,found=[];
while((n=w.nextNode())){
var el=n.parentElement;if(!el||!n.nodeValue||!n.nodeValue.trim())continue;
if(el.closest('script,style,noscript,template,[data-kvt-example]'))continue;
while(INLINE.test(el.tagName)&&el.parentElement&&el.parentElement!==document.body)el=el.parentElement;
if(found.indexOf(el)!==-1)continue;
var t=(el.textContent||'').replace(/\\s+/g,' ').trim();
if(t.length>600){t=n.nodeValue.trim();el=n.parentElement}
if(hit(t))found.push(el);
}
for(var i=0;i<found.length;i++){var e=found[i];if(e.closest('[${PROMISE_ATTR_NAME}]'))continue;e.setAttribute('${PROMISE_ATTR_NAME}','true');if(getComputedStyle(e).position==='static')e.style.position='relative'}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
})();
</script>`

/** Injecte (une seule fois) le repérage « Promesse à vérifier » — aperçu éditeur uniquement. */
export function withPromiseFlags(html: string): string {
  if (html.includes(`id="${PROMISE_STYLE_ID}"`)) return html
  const block = `${STYLE}\n${SCRIPT}`
  // Remplacement par fonction : les motifs contiennent « $ » (motifs spéciaux de replace).
  if (html.includes('</head>')) return html.replace('</head>', () => `${block}\n</head>`)
  return block + html
}
