import { formatCount } from '@/lib/plan-limits-copy'
import { PLAN_LIMITS } from '@/types'
import { escapeHtml, plainText } from './escape'

// ─── Base layout ────────────────────────────────────────────────────────────

function layout(content: string) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KONVERT</title>
</head>
<body style="margin:0;padding:0;background:#0d0d1a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0d0d1a;padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:560px;">

        <!-- Logo -->
        <tr><td style="padding-bottom:32px;text-align:center;">
          <span style="font-size:24px;font-weight:900;letter-spacing:-0.03em;">
            <span style="color:#fff;">KON</span><span style="color:#a78bfa;">VERT</span>
          </span>
        </td></tr>

        <!-- Card -->
        <tr><td style="background:rgba(255,255,255,0.04);border:1px solid rgba(139,92,246,0.25);border-radius:24px;padding:40px 36px;">
          ${content}
        </td></tr>

        <!-- Footer -->
        <tr><td style="padding-top:24px;text-align:center;">
          <p style="margin:0;font-size:12px;color:rgba(167,139,250,0.4);">
            Tu reçois cet email car tu as créé un compte KONVERT.<br/>
            <a href="https://konvertpilot.com/dashboard/settings" style="color:rgba(167,139,250,0.6);">Se désabonner</a>
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`
}

function btn(text: string, url: string) {
  return `<a href="${url}" style="display:inline-block;background:linear-gradient(135deg,#7c3aed,#6d28d9);color:#fff;font-weight:700;font-size:15px;padding:14px 32px;border-radius:14px;text-decoration:none;box-shadow:0 4px 20px rgba(124,58,237,0.4);">${text}</a>`
}

function h1(text: string) {
  return `<h1 style="margin:0 0 16px;font-size:26px;font-weight:900;color:#fff;line-height:1.2;">${text}</h1>`
}

function p(text: string) {
  return `<p style="margin:0 0 16px;font-size:15px;color:rgba(196,181,253,0.8);line-height:1.6;">${text}</p>`
}

// ─── Templates (utilisateurs avec compte) ────────────────────────────────────

export function emailWelcome(rawName: string) {
  const name = escapeHtml(rawName)
  const subjectName = plainText(rawName)
  return {
    subject: `Bienvenue sur KONVERT, ${subjectName} 🎉`,
    html: layout(`
      ${h1(`Bienvenue ${name}, t'es dans la place.`)}
      ${p(`Ton compte est actif. Voilà comment démarrer :`)}

      <table style="width:100%;margin:24px 0;">
        ${['Colle un lien AliExpress/Amazon → KONVERT scrape le produit', 'L\'IA génère le copy de ta landing page en moins d’une minute', 'Connecte ton Shopify et publie en 1 clic'].map((step, i) => `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid rgba(139,92,246,0.1);">
            <span style="display:inline-flex;align-items:center;gap:12px;">
              <span style="display:inline-block;width:28px;height:28px;background:rgba(124,58,237,0.2);border:1px solid rgba(139,92,246,0.4);border-radius:8px;text-align:center;line-height:28px;font-size:13px;font-weight:700;color:#a78bfa;">${i + 1}</span>
              <span style="font-size:14px;color:rgba(196,181,253,0.9);">${step}</span>
            </span>
          </td>
        </tr>`).join('')}
      </table>

      <div style="text-align:center;margin-top:28px;">
        ${btn('Créer ma première page →', 'https://konvertpilot.com/dashboard/new')}
      </div>
    `),
  }
}

export function emailDay1(rawName: string) {
  const subjectName = plainText(rawName)
  return {
    subject: `${subjectName}, comment créer ta première page en 60 secondes`,
    html: layout(`
      ${h1(`T'as pas encore créé ta première page.`)}
      ${p(`Pas de pression — voilà exactement comment faire en moins de 60 secondes :`)}

      <table style="width:100%;margin:24px 0;">
        ${[
          ['1', 'Va sur <strong style="color:#a78bfa;">dashboard → Nouvelle page</strong>'],
          ['2', 'Colle un lien produit AliExpress, Amazon ou Shopify'],
          ['3', 'Choisis ta langue et ton style — l\'IA génère tout'],
        ].map(([num, step]) => `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid rgba(139,92,246,0.1);">
            <span style="display:inline-flex;align-items:center;gap:12px;">
              <span style="display:inline-block;width:28px;height:28px;background:rgba(124,58,237,0.2);border:1px solid rgba(139,92,246,0.4);border-radius:8px;text-align:center;line-height:28px;font-size:13px;font-weight:700;color:#a78bfa;">${num}</span>
              <span style="font-size:14px;color:rgba(196,181,253,0.9);">${step}</span>
            </span>
          </td>
        </tr>`).join('')}
      </table>

      ${p(`La page est générée en moins d'une minute. Teste sur n'importe quel produit.`)}
      <div style="text-align:center;margin-top:28px;">
        ${btn('Créer ma première page →', 'https://konvertpilot.com/dashboard/new')}
      </div>
    `),
  }
}

export function emailDay3(rawName: string) {
  const subjectName = plainText(rawName)
  return {
    subject: `${subjectName}, t'as essayé le scraper ? ⚡`,
    html: layout(`
      ${h1(`Le scraper, t'as testé ?`)}
      ${p(`La fonctionnalité que nos utilisateurs adorent le plus : <strong style="color:#a78bfa;">le scraper automatique</strong>.`)}
      ${p(`Colle un lien produit AliExpress ou Amazon → KONVERT récupère le titre, les images, le prix et génère une landing page complète en moins de 60 secondes.`)}
      ${p(`Teste-le maintenant sur n'importe quel produit de ton catalogue.`)}
      <div style="text-align:center;margin-top:28px;">
        ${btn('Essayer le scraper →', 'https://konvertpilot.com/dashboard/new')}
      </div>
    `),
  }
}

export function emailDay7(rawName: string) {
  const subjectName = plainText(rawName)
  return {
    subject: `${subjectName}, comment ça se passe avec KONVERT ?`,
    html: layout(`
      ${h1(`Ça fait une semaine. Ton retour ?`)}
      ${p(`Tu utilises KONVERT depuis 7 jours. On veut savoir ce qui marche et ce qui peut être amélioré pour toi.`)}

      <div style="background:rgba(124,58,237,0.08);border:1px solid rgba(139,92,246,0.2);border-radius:16px;padding:20px;margin:20px 0;">
        <p style="margin:0;font-size:14px;color:rgba(196,181,253,0.9);font-style:italic;">
          "Les landing pages KONVERT convertissent mieux que tout ce qu'on avait fait avant. Le scraper fait gagner 2h par produit."
        </p>
        <p style="margin:8px 0 0;font-size:12px;color:rgba(167,139,250,0.6);">— E-commerçant dropshipping</p>
      </div>

      ${p(`Si t'as des questions ou des blocages, réponds directement à cet email — je réponds personnellement.`)}
      <div style="text-align:center;margin-top:28px;">
        ${btn('Voir mon dashboard →', 'https://konvertpilot.com/dashboard')}
      </div>
    `),
  }
}

export function emailDay10(rawName: string) {
  const subjectName = plainText(rawName)
  return {
    subject: `${subjectName}, tu utilises tout le potentiel de KONVERT ?`,
    html: layout(`
      ${h1(`Tu profites de tout ?`)}
      ${p(`Beaucoup d'utilisateurs ne connaissent pas encore toutes les fonctionnalités. Voilà ce que tu peux faire :`)}

      <table style="width:100%;margin:20px 0;border-collapse:collapse;">
        ${[
          ['Starter — 39€/mois', `${PLAN_LIMITS.starter.pages} pages / mois, scraper inclus`],
          ['Pro — 79€/mois', `${PLAN_LIMITS.pro.pages} pages / mois, multi-boutiques, analytics avancés`],
          ['Agency — 199€/mois', `${formatCount(PLAN_LIMITS.agency.pages)} pages / mois, ${PLAN_LIMITS.agency.stores} boutiques, mode agence`],
        ].map(([plan, desc]) => `
        <tr>
          <td style="padding:12px;border-bottom:1px solid rgba(139,92,246,0.1);">
            <strong style="color:#a78bfa;font-size:14px;">${plan}</strong><br/>
            <span style="font-size:13px;color:rgba(196,181,253,0.7);">${desc}</span>
          </td>
        </tr>`).join('')}
      </table>

      <div style="text-align:center;margin-top:28px;">
        ${btn('Voir les plans →', 'https://konvertpilot.com/pricing')}
      </div>
    `),
  }
}

export function emailDay12(rawName: string) {
  const subjectName = plainText(rawName)
  return {
    subject: `${subjectName}, besoin d'aide avec KONVERT ?`,
    html: layout(`
      ${h1(`On peut t'aider.`)}
      ${p(`Si tu n'as pas encore trouvé ton rythme avec KONVERT, on est là. Voilà ce que tu gardes avec ton plan :`)}

      <div style="background:rgba(124,58,237,0.08);border:1px solid rgba(139,92,246,0.2);border-radius:16px;padding:20px;margin:20px 0;">
        <p style="margin:0 0 12px;font-size:13px;font-weight:700;color:rgba(167,139,250,0.9);">CE QUE TU AS</p>
        ${['Toutes tes pages créées restent actives', 'Accès au scraper IA 24h/7j', 'Push direct vers Shopify &amp; WooCommerce'].map(item => `
        <p style="margin:0 0 8px;font-size:14px;color:rgba(196,181,253,0.85);">✓ ${item}</p>
        `).join('')}
      </div>

      <div style="text-align:center;margin-top:24px;">
        ${btn('Voir mon dashboard →', 'https://konvertpilot.com/dashboard')}
      </div>
      ${p(`<small style="color:rgba(167,139,250,0.5);">Questions ? Réponds directement à cet email.</small>`)}
    `),
  }
}

export function emailDay13(rawName: string) {
  const subjectName = plainText(rawName)
  return {
    subject: `${subjectName}, une offre spéciale pour toi`,
    html: layout(`
      ${h1(`On a quelque chose pour toi.`)}
      ${p(`Pour te remercier d'utiliser KONVERT, voilà une offre exclusive :`)}

      <div style="background:rgba(74,222,128,0.08);border:1px solid rgba(74,222,128,0.25);border-radius:16px;padding:20px;margin:20px 0;text-align:center;">
        <p style="margin:0 0 4px;font-size:13px;color:rgba(74,222,128,0.8);font-weight:700;">OFFRE DE LANCEMENT</p>
        <p style="margin:0;font-size:26px;font-weight:900;color:#fff;">1er mois à -30%</p>
        <p style="margin:4px 0 0;font-size:13px;color:rgba(196,181,253,0.6);">Code automatique à la checkout</p>
      </div>

      <div style="text-align:center;margin-top:20px;">
        ${btn('Profiter de l\'offre →', 'https://konvertpilot.com/pricing')}
      </div>
    `),
  }
}

export function emailDay14(rawName: string) {
  const subjectName = plainText(rawName)
  return {
    subject: `${subjectName}, ton avis compte pour nous`,
    html: layout(`
      ${h1(`Comment s'est passée ton expérience ?`)}
      ${p(`Tu utilises KONVERT depuis deux semaines. On aimerait avoir ton retour pour continuer à améliorer le produit.`)}
      ${p(`Si l'expérience a été positive, continue à convertir. Si quelque chose peut être amélioré, réponds à cet email — je lis tout personnellement.`)}
      <div style="text-align:center;margin-top:28px;">
        ${btn('Voir mon dashboard →', 'https://konvertpilot.com/dashboard')}
      </div>
      ${p(`<small style="color:rgba(167,139,250,0.5);">P.S. Si tu veux en discuter, réponds directement.</small>`)}
    `),
  }
}

// ─── Store Builder for Shopify — Re-audit CRO J+7/J+30 (Sprint 8) ─────────
// cf. spec KAKASHI §B.5 : score + bande couleur, TOP 3 recos uniquement
// (jamais les 18 critères — trop dense pour un marchand non-tech), trend
// J+7→J+30 au 2e checkpoint seulement, ton "niveau collège" (jamais de
// jargon non défini, ex: jamais "LCP" seul, toujours accompagné de
// "temps de chargement mobile").

export interface StoreBuilderAuditEmailRecommendation {
  label: string
  recommendation: string
}

function bandColor(band: 'red' | 'orange' | 'green'): string {
  return band === 'green' ? '#4ade80' : band === 'orange' ? '#facc15' : '#f87171'
}

export function emailStoreBuilderAudit(params: {
  name: string
  shopDomain: string
  checkpoint: 'j7' | 'j30'
  score: number
  band: 'red' | 'orange' | 'green'
  topRecommendations: StoreBuilderAuditEmailRecommendation[]
  /** Fourni uniquement au checkpoint J+30 — score du checkpoint J+7 précédent. */
  previousScore?: number
}) {
  const { checkpoint, band, topRecommendations } = params
  const name = escapeHtml(params.name)
  const subjectName = plainText(params.name)
  const shopDomain = escapeHtml(params.shopDomain)
  const score = Number(params.score)
  const previousScore = typeof params.previousScore === 'number' ? Number(params.previousScore) : undefined
  const checkpointLabel = checkpoint === 'j7' ? 'J+7' : 'J+30'

  const recosList = topRecommendations.length
    ? topRecommendations
        .map(
          (r) => `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid rgba(139,92,246,0.1);font-size:14px;color:rgba(196,181,253,0.9);">
            <strong style="color:#fff;">${escapeHtml(r.label)}</strong><br/>${escapeHtml(r.recommendation)}
          </td>
        </tr>`
        )
        .join('')
    : `<tr><td style="padding:10px 0;font-size:14px;color:rgba(196,181,253,0.9);">Rien à signaler — ta boutique est complètement personnalisée. 🎉</td></tr>`

  const trendBlock =
    checkpoint === 'j30' && typeof previousScore === 'number'
      ? p(
          `Score J+7&nbsp;: <strong style="color:#fff;">${previousScore}/100</strong> → Score J+30&nbsp;: <strong style="color:#fff;">${score}/100</strong> (${
            score >= previousScore ? '+' : ''
          }${Math.round((score - previousScore) * 100) / 100} points)`
        )
      : ''

  return {
    subject: `${subjectName}, ton audit boutique — Score ${score}/100 [${checkpointLabel}]`,
    html: layout(`
      ${h1(`Bilan de ta boutique ${checkpointLabel} après l'installation`)}
      ${p(`Salut ${name}, voici où en est <strong style="color:#a78bfa;">${shopDomain}</strong> :`)}

      <div style="text-align:center;margin:20px 0;">
        <span style="display:inline-block;font-size:40px;font-weight:900;color:${bandColor(band)};">${score}</span>
        <span style="font-size:16px;color:rgba(196,181,253,0.6);">/100</span>
      </div>

      ${trendBlock}

      <table style="width:100%;margin:16px 0;">
        ${recosList}
      </table>

      <div style="text-align:center;margin-top:28px;">
        ${btn('Voir mon audit complet →', 'https://konvertpilot.com/dashboard/stores')}
      </div>
    `),
  }
}
