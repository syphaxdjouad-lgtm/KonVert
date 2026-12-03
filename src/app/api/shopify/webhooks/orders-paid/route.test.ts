/**
 * Webhook orders/paid — doit répondre 200 même flag OFF (sinon Shopify
 * retente puis désactive l'abonnement), après vérification HMAC, et
 * n'enregistrer l'achat que pour une boutique déjà connectée.
 *
 * Seul supabaseAdmin est mocké (requêtes enregistrées) ; HMAC, parsing et
 * extraction d'attribution tournent pour de vrai.
 */

import crypto from 'crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { AB_CART_ATTR_TEST_ID, AB_CART_ATTR_VARIANT, AB_CART_ATTR_VISITOR_ID } from '@/lib/store-builder/ab-testing/types'

const db: {
  connectedShops: string[]
  test: { id: string; status: string; connection_id: string; shopify_store_connections: { shop_domain: string } } | null
  inserts: Record<string, unknown>[]
  tablesRead: string[]
} = { connectedShops: [], test: null, inserts: [], tablesRead: [] }

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      db.tablesRead.push(table)
      if (table === 'shopify_store_connections') {
        return {
          select: () => ({
            eq: (_col: string, shop: string) => ({
              limit: async () => ({
                data: db.connectedShops.includes(shop) ? [{ id: 'conn-1' }] : [],
                error: null,
              }),
            }),
          }),
        }
      }
      if (table === 'store_builder_ab_tests') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.test }) }) }) }
      }
      if (table === 'store_builder_ab_events') {
        return {
          insert: async (row: Record<string, unknown>) => {
            db.inserts.push(row)
            return { error: null }
          },
        }
      }
      throw new Error(`table inattendue: ${table}`)
    },
  },
}))

const { POST } = await import('./route')

const SECRET = 'shpss_webhook_test_secret'
const SHOP = 'shop-a.myshopify.com'
const URL_ = 'https://konvertpilot.com/api/shopify/webhooks/orders-paid'

function sign(body: string, secret = SECRET) {
  return crypto.createHmac('sha256', secret).update(body, 'utf8').digest('base64')
}

function orderBody(withAttribution = true) {
  return JSON.stringify({
    id: 4242,
    total_price: '39.90',
    note_attributes: withAttribution
      ? [
          { name: AB_CART_ATTR_TEST_ID, value: 'test-1' },
          { name: AB_CART_ATTR_VARIANT, value: 'b' },
          { name: AB_CART_ATTR_VISITOR_ID, value: 'visitor-1' },
        ]
      : [],
  })
}

function webhook(body: string, hmac: string | null, shop: string | null = SHOP) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (hmac) headers['x-shopify-hmac-sha256'] = hmac
  if (shop) headers['x-shopify-shop-domain'] = shop
  return new NextRequest(URL_, { method: 'POST', body, headers })
}

beforeEach(() => {
  db.connectedShops = [SHOP]
  db.test = { id: 'test-1', status: 'running', connection_id: 'conn-1', shopify_store_connections: { shop_domain: SHOP } }
  db.inserts = []
  db.tablesRead = []
  vi.stubEnv('SHOPIFY_STORE_BUILDER_API_SECRET', SECRET)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe.each(['false', 'true'])('webhook orders-paid (STORE_BUILDER_ENABLED=%s)', (flag) => {
  beforeEach(() => {
    vi.stubEnv('STORE_BUILDER_ENABLED', flag)
  })

  it('HMAC absent ou invalide → 401 sans toucher la base', async () => {
    const body = orderBody()
    expect((await POST(webhook(body, null))).status).toBe(401)
    expect((await POST(webhook(body, sign(body, 'autre-secret')))).status).toBe(401)
    expect(db.tablesRead).toEqual([])
  })

  it('boutique connectée + attribution → 200 et achat enregistré', async () => {
    const body = orderBody()
    const res = await POST(webhook(body, sign(body)))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, attributed: true })
    expect(db.inserts).toEqual([
      {
        ab_test_id: 'test-1',
        variant: 'b',
        event_type: 'purchase',
        visitor_id: 'visitor-1',
        order_id: 4242,
        value_cents: 3990,
      },
    ])
  })

  it('boutique sans connexion → 200 ignoré, rien enregistré', async () => {
    db.connectedShops = []
    const body = orderBody()
    const res = await POST(webhook(body, sign(body)))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, attributed: false })
    expect(db.inserts).toEqual([])
    expect(db.tablesRead).toEqual(['shopify_store_connections'])
  })

  it('commande hors test A/B → 200 sans insert', async () => {
    const body = orderBody(false)
    const res = await POST(webhook(body, sign(body)))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, attributed: false })
    expect(db.inserts).toEqual([])
  })

  it('test A/B appartenant à une autre boutique → 200 sans insert', async () => {
    db.test = { ...db.test!, shopify_store_connections: { shop_domain: 'shop-b.myshopify.com' } }
    const body = orderBody()
    const res = await POST(webhook(body, sign(body)))
    expect(res.status).toBe(200)
    expect(db.inserts).toEqual([])
  })
})
