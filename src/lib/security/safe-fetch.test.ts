import { describe, it, expect } from 'vitest'
import { isPublicIp, readTextCapped } from './safe-fetch'
import { isPublicHttpUrl } from './url-allow'

const pub = async () => ['23.227.38.65']

describe('isPublicHttpUrl — formes d\'IP contournantes (audit MADARA PR #65)', () => {
  for (const u of [
    'http://[::ffff:a9fe:a9fe]/',
    'http://[::ffff:169.254.169.254]/',
    'http://[::ffff:7f00:1]:9001/',
    'http://[::1]/',
    'http://[fe80::1]/',
    'http://[fc00::1]/',
    'http://0.0.0.0/',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://127.1/',
    'http://8.8.8.8/', // IP littérale même publique : refusée
  ]) {
    it(`refuse ${u}`, async () => {
      expect(await isPublicHttpUrl(new URL(u), pub)).toBe(false)
    })
  }

  it('refuse un hostname qui résout vers une IPv6 mappée privée', async () => {
    expect(await isPublicHttpUrl(new URL('https://rebind.example.com/'), async () => ['::ffff:a9fe:a9fe'])).toBe(false)
  })

  it('accepte un hostname qui résout vers des IP publiques', async () => {
    expect(await isPublicHttpUrl(new URL('https://www.allbirds.com/'), async () => ['23.227.38.65', '2620:127:f00f:e::'])).toBe(true)
  })
})

describe('isPublicIp', () => {
  it.each([
    ['::ffff:a9fe:a9fe', false], ['::ffff:7f00:1', false], ['::ffff:127.0.0.1', false],
    ['::7f00:1', false], ['64:ff9b::a00:1', false], ['2002:7f00:1::', false], ['2001:0:1::', false],
    ['::', false], ['::1', false], ['fe80::1', false], ['fc00::1', false], ['ff02::1', false],
    ['0.0.0.0', false], ['10.1.2.3', false], ['100.64.0.1', false], ['255.255.255.255', false],
    ['23.227.38.65', true], ['::ffff:17e3:2641', true], ['2620:127:f00f:e::', true],
  ])('%s → %s', (ip, expected) => {
    expect(isPublicIp(ip)).toBe(expected)
  })
})

describe('readTextCapped', () => {
  it('lit un corps sous le plafond', async () => {
    expect(await readTextCapped(new Response('hello'), 10)).toBe('hello')
  })
  it('abort au-delà du plafond (flux sans content-length)', async () => {
    const stream = new ReadableStream({
      pull(c) { c.enqueue(new Uint8Array(1024)) },
    })
    await expect(readTextCapped(new Response(stream), 4096)).rejects.toThrow(/volumineuse/)
  })
  it('refuse d\'emblée un content-length trop grand', async () => {
    const res = new Response('x', { headers: { 'content-length': '99999999' } })
    await expect(readTextCapped(res, 1024)).rejects.toThrow(/volumineuse/)
  })
})
