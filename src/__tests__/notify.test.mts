/** Telegram delivery, the OAuth state signer and the yt-sub-digest import mappings. */
import { describe, it, expect } from 'bun:test';
import { TelegramNotifier, splitMessage } from '../notify/telegram.notifier.mjs';
import { OAuthStateSigner } from '../auth/oauth-state-signer.mjs';
import { ratingToScore, splitCategory, parseLegacyDate } from '../scripts/yt-sub-digest-mapping.mjs';

describe('splitMessage', () => {
  it('keeps short text whole and splits long text at line ends under 4000 characters', () => {
    expect(splitMessage('hello')).toEqual(['hello']);
    const line = 'x'.repeat(999);
    const chunks = splitMessage(Array.from({ length: 10 }, () => line).join('\n'));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 4000)).toBe(true);
    expect(chunks.join('\n')).toBe(Array.from({ length: 10 }, () => line).join('\n'));
  });

  it('hard-splits a single line longer than the limit', () => {
    expect(splitMessage('y'.repeat(9000)).map((c) => c.length)).toEqual([4000, 4000, 1000]);
  });
});

describe('TelegramNotifier', () => {
  it('posts each chunk to sendMessage as plain text', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const fake = (async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    const n = new TelegramNotifier('TOKEN', '42', fake);
    await n.send('Subject', '<p>html</p>', `${'z'.repeat(3000)}\n${'w'.repeat(3000)}`);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toBe('https://api.telegram.org/botTOKEN/sendMessage');
    expect(calls[0]?.body).toMatchObject({ chat_id: '42' });
    expect(calls[0]?.body['parse_mode']).toBeUndefined();
    expect(String(calls[0]?.body['text']).startsWith('Subject')).toBe(true);
  });

  it('throws without leaking the token when Telegram rejects or the network fails', async () => {
    const rejected = new TelegramNotifier('SECRET', '1', (async () => new Response('no', { status: 401 })) as unknown as typeof fetch);
    await expect(rejected.send('s', '', 't')).rejects.toThrow('HTTP 401');
    const down = new TelegramNotifier('SECRET', '1', (async () => { throw new Error('connect to https://api.telegram.org/botSECRET failed'); }) as unknown as typeof fetch);
    await expect(down.send('s', '', 't')).rejects.toThrow(/^Telegram request failed \(network\)$/);
  });
});

describe('OAuthStateSigner', () => {
  it('accepts its own state, rejects tampering, other secrets and expiry', () => {
    let now = 1_000_000;
    const signer = new OAuthStateSigner('secret-one', () => now);
    const state = signer.create('google-oauth2|123');
    expect(signer.verify(state)).toBe('google-oauth2|123');
    expect(signer.verify(`${state}x`)).toBeNull();
    expect(signer.verify('a.b')).toBeNull();
    expect(new OAuthStateSigner('secret-two', () => now).verify(state)).toBeNull();
    now += 11 * 60 * 1000;
    expect(signer.verify(state)).toBeNull();
  });

  it('refuses a state whose user was swapped (the signature covers the user)', () => {
    const signer = new OAuthStateSigner('secret-one');
    const [expires, nonce, , sig] = signer.create('auth0|alice').split('.');
    const swapped = `${expires}.${nonce}.${Buffer.from('auth0|mallory').toString('base64url')}.${sig}`;
    expect(signer.verify(swapped)).toBeNull();
  });
});

describe('import mappings', () => {
  it('maps a 1-4 average rating onto a -1..1 preference score', () => {
    expect(ratingToScore(2.5)).toBe(0);
    expect(ratingToScore(4)).toBe(1);
    expect(ratingToScore(1)).toBe(-1);
    expect(ratingToScore(5)).toBe(1);
  });

  it('splits "Parent > Sub" categories', () => {
    expect(splitCategory('Sports > MMA/Boxing')).toEqual({ parentCategory: 'Sports', subCategory: 'MMA/Boxing' });
    expect(splitCategory('Gaming')).toEqual({ parentCategory: 'Gaming', subCategory: null });
  });

  it('parses SQLite timestamps as UTC and falls back on junk', () => {
    const fallback = new Date('2020-01-01T00:00:00.000Z');
    expect(parseLegacyDate('2026-04-02 03:33:41', fallback).toISOString()).toBe('2026-04-02T03:33:41.000Z');
    expect(parseLegacyDate('2026-04-02T03:33:41.856Z', fallback).toISOString()).toBe('2026-04-02T03:33:41.856Z');
    expect(parseLegacyDate('nonsense', fallback)).toBe(fallback);
  });
});
