/**
 * Phase 6 of AI-assisted search feedback: device registration, the FCM HTTP v1 sender (JWT exchange
 * and message send, with a fake fetch) and a push to the owner when a topic gets new suggestions.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { exportPKCS8, generateKeyPair, decodeJwt } from 'jose';
import { startHarness, foundVideo, FakeTuner, type TestHarness } from './helpers.mjs';
import { FcmPushSender, fcmErrorCode } from '../push/fcm-push-sender.mjs';
import type { IPushMessage, IPushSender } from '../interfaces/index.mjs';

const OWNER = 'auth0|push-owner';
const TOKEN_A = 'device-token-aaaaaaaaaaaaaaaaaaaaaaaa';
const TOKEN_DEAD = 'device-token-dddddddddddddddddddddddd';

class FakeSender implements IPushSender {

  public readonly enabled: boolean = true;
  public sent: { token: string; message: IPushMessage }[] = [];

  public async send(token: string, message: IPushMessage): Promise<'sent' | 'invalid' | 'failed'> {
    if (token === TOKEN_DEAD) return 'invalid';
    this.sent.push({ token, message });
    return 'sent';
  }
}

describe('FcmPushSender', () => {
  it('is off without a service account, and with a broken one', () => {
    expect(new FcmPushSender('').enabled).toBe(false);
    expect(new FcmPushSender('{nope').enabled).toBe(false);
    expect(new FcmPushSender('{"project_id":"p"}').enabled).toBe(false);
  });

  it('swaps a signed JWT for an access token (cached) and posts the message', async () => {
    const { privateKey } = await generateKeyPair('RS256', { extractable: true });
    const pem = await exportPKCS8(privateKey);
    const calls: { url: string; body: string; auth: string | null }[] = [];
    const fakeFetch = async (url: string, init: RequestInit): Promise<Response> => {
      calls.push({ url, body: String(init.body), auth: new Headers(init.headers).get('authorization') });
      if (url.includes('oauth2')) return Response.json({ access_token: 'at-1', expires_in: 3600 });
      const target = (JSON.parse(String(init.body)) as { message: { token: string } }).message.token;
      if (target === 'dead-token') {
        return new Response('{"error":{"status":"NOT_FOUND","details":[{"@type":"type.googleapis.com/google.firebase.fcm.v1.FcmError","errorCode":"UNREGISTERED"}]}}', { status: 404 });
      }
      if (target === 'bad-payload') return new Response('{"error":{"status":"INVALID_ARGUMENT","details":[{"errorCode":"INVALID_ARGUMENT"}]}}', { status: 400 });
      if (target === 'no-details') return new Response('Not Found', { status: 404 });
      return Response.json({ name: 'projects/p/messages/1' });
    };
    const sender = new FcmPushSender(JSON.stringify({ project_id: 'proj-1', client_email: 'svc@proj-1.iam.gserviceaccount.com', private_key: pem }), fakeFetch);
    const msg: IPushMessage = { title: 'T', body: 'B', data: { kind: 'suggestions', topicId: 't1' } };
    expect(await sender.send(TOKEN_A, msg)).toBe('sent');
    expect(await sender.send(TOKEN_A, msg)).toBe('sent');
    // Only an explicit UNREGISTERED marks a token dead; other errors are plain failures.
    expect(await sender.send('dead-token', msg)).toBe('invalid');
    expect(await sender.send('bad-payload', msg)).toBe('failed');
    expect(await sender.send('no-details', msg)).toBe('failed');

    const tokenCalls = calls.filter((c) => c.url.includes('oauth2'));
    expect(tokenCalls.length).toBe(1);
    const assertion = new URLSearchParams(tokenCalls[0]?.body ?? '').get('assertion') ?? '';
    expect(decodeJwt(assertion)).toMatchObject({ iss: 'svc@proj-1.iam.gserviceaccount.com', scope: 'https://www.googleapis.com/auth/firebase.messaging' });

    expect(fcmErrorCode('not json')).toBeNull();
    const send = calls.find((c) => c.url.includes('messages:send'));
    expect(send?.url).toBe('https://fcm.googleapis.com/v1/projects/proj-1/messages:send');
    expect(send?.auth).toBe('Bearer at-1');
    expect(JSON.parse(send?.body ?? '{}')).toMatchObject({ message: { token: TOKEN_A, notification: { title: 'T' }, data: { topicId: 't1' } } });
  });
});

let h: TestHarness;
const tuner = new FakeTuner();
const sender = new FakeSender();
beforeAll(async () => {
  h = await startHarness({ tuner, pushSender: sender, sleep: async (): Promise<void> => undefined }, { OWNER_SUB: OWNER });
}, 120000);
afterAll(async () => h.stop());

describe('devices and pushes', () => {
  it('registers and removes a device for the caller', async () => {
    expect(((await (await h.call('GET', '/v1/push/status')).json()) as { enabled: boolean }).enabled).toBe(true);
    expect((await h.call('POST', '/v1/devices', { token: TOKEN_A, platform: 'android' }, OWNER)).status).toBe(201);
    expect((await h.call('POST', '/v1/devices', { token: TOKEN_DEAD, platform: 'android' }, OWNER)).status).toBe(201);
    expect((await h.call('POST', '/v1/devices', { token: 'short', platform: 'android' }, OWNER)).status).toBe(400);
    expect(await h.container.repos.devices.tokensFor(OWNER)).toHaveLength(2);
    expect((await h.call('DELETE', `/v1/devices/${TOKEN_A}`, undefined, 'auth0|someone-else')).status).toBe(404);
  });

  it('new suggestions push to the topic owner, and dead tokens are dropped', async () => {
    const topic = (await (await h.call('POST', '/v1/topics', { name: 'Push topic' }, OWNER)).json()) as { id: string };
    tuner.result = { wants: [], avoids: [], refinedQuery: '', suggestions: [{ action: 'add', queryId: null, after: 'extrusion jig build', rationale: 'Liked jigs.' }] };
    await h.container.repos.videos.upsertFound(foundVideo('p1', 1, 'Extrusion jig'), 'topic');
    // Another user's verdict cannot tune a topic that is not theirs.
    await h.call('POST', '/v1/feedback', { videoId: 'p1', verdict: 'up', topicId: topic.id }, 'auth0|viewer');
    await Bun.sleep(300);
    expect(sender.sent).toHaveLength(0);

    await h.call('POST', '/v1/feedback', { videoId: 'p1', verdict: 'up', topicId: topic.id }, OWNER);
    await Bun.sleep(300);

    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({ token: TOKEN_A, message: { title: 'Push topic: 1 suggested change', data: { kind: 'suggestions', topicId: topic.id } } });
    expect(await h.container.repos.devices.tokensFor(OWNER)).toEqual([TOKEN_A]);

    // The same suggestion again is a duplicate: no new push.
    await h.call('POST', `/v1/topics/${topic.id}/tuning/run`, undefined, OWNER);
    expect(sender.sent).toHaveLength(1);
    expect((await h.call('POST', `/v1/topics/${topic.id}/tuning/run`, undefined, 'auth0|viewer')).status).toBe(404);
  });
});
