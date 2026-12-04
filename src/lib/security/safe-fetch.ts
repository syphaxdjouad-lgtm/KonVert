// Fetch serveur anti-SSRF pour les URLs d'origine utilisateur.
//
// - isPublicIp : n'accepte que des adresses unicast publiques, y compris pour
//   les formes IPv6 qui embarquent une IPv4 (::ffff:a9fe:a9fe, ::7f00:1,
//   64:ff9b::/96, 6to4, Teredo) — audit MADARA PR #65.
// - safeFetch : undici avec un `connect.lookup` qui valide CHAQUE IP résolue
//   au moment de la connexion TCP → ferme le TOCTOU / DNS rebinding entre la
//   validation et la requête (y compris à chaque saut de redirection).
// - readTextCapped : lit un corps de réponse avec un plafond (anti-DoS).

import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import { isIP } from 'node:net'
import { Agent, fetch as undiciFetch } from 'undici'
import { isPrivateHost } from './private-host'

export const MAX_BODY_BYTES = 2 * 1024 * 1024

function ipv4FromInt(n: number): string {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

// Développe une IPv6 en 8 groupes de 16 bits (gère "::" et le suffixe IPv4 pointé).
function expandIpv6(addr: string): number[] | null {
  let a = addr.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0] ?? ''
  const dotted = a.match(/(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (dotted?.[1]) {
    const p = dotted[1].split('.').map(Number)
    if (p.some(x => x > 255)) return null
    a = a.slice(0, -dotted[1].length) + `${((p[0]! << 8) | p[1]!).toString(16)}:${((p[2]! << 8) | p[3]!).toString(16)}`
  }
  const halves = a.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0
  const groups = [...head, ...Array(fill).fill('0'), ...tail]
  if (groups.length !== 8) return null
  const nums = groups.map(g => parseInt(g, 16))
  return nums.every(n => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? nums : null
}

function isPublicIpv4(addr: string): boolean {
  if (isPrivateHost(addr)) return false
  return !/^255\.255\.255\.255$/.test(addr)
}

export function isPublicIp(address: string): boolean {
  const kind = isIP(address.replace(/^\[|\]$/g, ''))
  if (kind === 4) return isPublicIpv4(address)
  if (kind !== 6) return false
  const g = expandIpv6(address)
  if (!g) return false
  const embedded = (hi: number, lo: number) => ipv4FromInt(((hi << 16) | lo) >>> 0)
  const first80Zero = g.slice(0, 5).every(x => x === 0)
  // IPv4-mapped (::ffff:x) et IPv4-compatible (::x) → on juge l'IPv4
  if (first80Zero && (g[5] === 0xffff || g[5] === 0)) {
    if (g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return false // :: et ::1
    return isPublicIpv4(embedded(g[6]!, g[7]!))
  }
  if (g[0] === 0x64 && g[1] === 0xff9b) return isPublicIpv4(embedded(g[6]!, g[7]!)) // NAT64
  if (g[0] === 0x2002) return isPublicIpv4(embedded(g[1]!, g[2]!))                  // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return false                                    // Teredo
  if (g[0] === 0x2001 && g[1] === 0xdb8) return false                                // documentation
  // Seul l'unicast global 2000::/3 est accepté (exclut fc00::/7, fe80::/10, ff00::/8…)
  return (g[0]! & 0xe000) === 0x2000
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void

// Validation au moment de la connexion : undici appelle ce lookup pour chaque
// socket, donc une IP rebindée vers le réseau interne est refusée même si la
// validation amont a vu une IP publique.
function guardedLookup(hostname: string, options: { all?: boolean; family?: number }, cb: LookupCb): void {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err, [])
    const list = addresses as LookupAddress[]
    const blocked = list.length === 0 || list.some(a => !isPublicIp(a.address))
    if (blocked) {
      const e: NodeJS.ErrnoException = new Error(`SSRF: ${hostname} résout vers une adresse non publique`)
      e.code = 'ESSRFBLOCKED'
      return cb(e, [])
    }
    if (options.all) return cb(null, list)
    const first = list[0]!
    cb(null, first.address, first.family)
  })
}

const safeAgent = new Agent({ connect: { lookup: guardedLookup as never } })

export function safeFetch(url: string | URL, init: Parameters<typeof undiciFetch>[1] = {}): Promise<Response> {
  return undiciFetch(url, { ...init, dispatcher: safeAgent }) as unknown as Promise<Response>
}

/** Lit le corps en texte, abort au-delà de `maxBytes`. */
export async function readTextCapped(res: Response, maxBytes = MAX_BODY_BYTES): Promise<string> {
  const declared = Number(res.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => {})
    throw new Error('Réponse trop volumineuse')
  }
  if (!res.body) return ''
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => {})
      throw new Error('Réponse trop volumineuse')
    }
    chunks.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}
