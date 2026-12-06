import { describe, it, expect, vi, afterEach } from 'vitest';
import sharp from 'sharp';
import { createApp } from '../server/app';
import { OpenRouterPlanner } from '../server/planner';
import { proposal } from './fixture';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('local preparation API', () => {
  it('reports missing configuration and never substitutes fake AI', async () => {
    const app = createApp({ apiKey: '' });
    expect((await app.inject({ method: 'GET', url: '/api/health' })).json().ready).toBe(false);
    expect(
      (await app.inject({ method: 'POST', url: '/api/prepare', payload: {} })).statusCode,
    ).toBe(503);
    await app.close();
  });
  it('decodes a real image, completes a validated job, and cancels/deletes it', async () => {
    const planner = { plan: vi.fn(async () => proposal) },
      app = createApp({ planner });
    const png = await sharp({
      create: { width: 16, height: 16, channels: 3, background: '#556644' },
    })
      .png()
      .toBuffer();
    const response = await app.inject({
      method: 'POST',
      url: '/api/prepare',
      payload: { image: `data:image/png;base64,${png.toString('base64')}`, mode: 'matter' },
    });
    expect(response.statusCode).toBe(202);
    const { id } = response.json();
    await vi.waitFor(async () =>
      expect((await app.inject({ method: 'GET', url: `/api/jobs/${id}` })).json().status).toBe(
        'complete',
      ),
    );
    const result = (await app.inject({ method: 'GET', url: `/api/jobs/${id}` })).json();
    expect(result.scene.source).toBe('ai');
    expect(result.scene.width).toBe(16);
    expect(result.scene.mode).toBe('matter');
    expect(planner.plan).toHaveBeenCalledWith(
      expect.any(String),
      '',
      expect.any(AbortSignal),
      'matter',
    );
    expect(planner.plan).toHaveBeenCalledOnce();
    await app.inject({ method: 'DELETE', url: `/api/jobs/${id}` });
    expect((await app.inject({ method: 'GET', url: `/api/jobs/${id}` })).statusCode).toBe(404);
    await app.close();
  });
  it('rejects invalid uploads and external browser origins before contacting AI', async () => {
    const planner = { plan: vi.fn(async () => proposal) },
      app = createApp({ planner });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/prepare',
          payload: { image: 'data:image/png;base64,bm90YW5pbWFnZQ==' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/prepare',
          headers: { origin: 'https://untrusted.example' },
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
    expect(planner.plan).not.toHaveBeenCalled();
    await app.close();
  });
});
describe('OpenRouter adapter', () => {
  const completion = (content: unknown, finish_reason = 'stop') =>
    new Response(JSON.stringify({ choices: [{ finish_reason, message: { content } }] }));
  it('sends the OpenRouter image/schema contract and repairs malformed output once', async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(completion('{}'))
      .mockResolvedValueOnce(completion(JSON.stringify(proposal)));
    vi.stubGlobal('fetch', mock);
    const signal = new AbortController().signal;
    const planner = new OpenRouterPlanner('test-key', 'openai/gpt-4.1');
    expect(await planner.plan('data:image/png;base64,AA==', 'Gentle wind', signal)).toEqual(
      proposal,
    );
    expect(mock).toHaveBeenCalledTimes(2);
    expect(mock.mock.calls[0][0]).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(mock.mock.calls[0][1].headers.Authorization).toBe('Bearer test-key');
    expect(mock.mock.calls[0][1].signal).toBe(signal);
    const request = JSON.parse(mock.mock.calls[0][1].body);
    expect(request.model).toBe('openai/gpt-4.1');
    expect(request.max_tokens).toBe(6000);
    expect(request.provider.require_parameters).toBe(true);
    expect(request.response_format.json_schema.strict).toBe(true);
    expect(request.response_format.json_schema.schema.properties.regions.items.required).toEqual(
      expect.arrayContaining(['material', 'flowAngle', 'damping']),
    );
    expect(request.messages[0].role).toBe('system');
    expect(request.messages[1].content).toEqual([
      { type: 'text', text: 'Gentle wind' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==', detail: 'high' } },
    ]);
    expect(request).not.toHaveProperty('input');
    expect(request).not.toHaveProperty('store');
    expect(JSON.parse(mock.mock.calls[1][1].body).messages[0].content).toContain(
      'previous response failed validation',
    );
  });
  it.each([
    [401, 'OPENROUTER_API_KEY'],
    [402, 'insufficient credits'],
    [429, 'rate limit'],
    [400, 'supports image inputs'],
  ])('reports HTTP %i without leaking provider details', async (status, message) => {
    const mock = vi.fn(async () => new Response('private provider details', { status }));
    vi.stubGlobal('fetch', mock);
    await expect(
      new OpenRouterPlanner('test-key', 'openai/gpt-4.1').plan(
        'image',
        '',
        new AbortController().signal,
      ),
    ).rejects.toThrow(message);
    expect(mock).toHaveBeenCalledOnce();
  });
  it('rejects provider errors inside HTTP 200 responses without a paid repair retry', async () => {
    const mock = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: 502, message: 'private provider details' } })),
    );
    vi.stubGlobal('fetch', mock);
    await expect(
      new OpenRouterPlanner('test-key', 'model').plan('image', '', new AbortController().signal),
    ).rejects.toThrow('OpenRouter could not complete');
    expect(mock).toHaveBeenCalledOnce();
  });
  it.each(['content_filter', 'length'])(
    'surfaces %s rather than retrying an incomplete response',
    async (finish) => {
      const mock = vi.fn(async () => completion('', finish));
      vi.stubGlobal('fetch', mock);
      await expect(
        new OpenRouterPlanner('key', 'model').plan('image', '', new AbortController().signal),
      ).rejects.toThrow(finish === 'length' ? 'output limit' : 'could not prepare');
      expect(mock).toHaveBeenCalledOnce();
    },
  );
  it('stops after two invalid scene proposals', async () => {
    const mock = vi.fn(async () => completion('{}'));
    vi.stubGlobal('fetch', mock);
    await expect(
      new OpenRouterPlanner('key', 'model').plan('image', '', new AbortController().signal),
    ).rejects.toThrow('invalid scene twice');
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it('accepts normalized text content parts and a different routed model', async () => {
    const mock = vi.fn<typeof fetch>(async () =>
      completion([{ type: 'text', text: JSON.stringify(proposal) }]),
    );
    vi.stubGlobal('fetch', mock);
    expect(
      await new OpenRouterPlanner('key', 'vendor/vision-model').plan(
        'image',
        '',
        new AbortController().signal,
      ),
    ).toEqual(proposal);
    expect(JSON.parse(String(mock.mock.calls[0][1]?.body)).model).toBe('vendor/vision-model');
  });
  it('propagates cancellation without retrying', async () => {
    const error = new DOMException('Cancelled', 'AbortError');
    const mock = vi.fn(async () => {
      throw error;
    });
    vi.stubGlobal('fetch', mock);
    await expect(
      new OpenRouterPlanner('key', 'model').plan('image', '', new AbortController().signal),
    ).rejects.toBe(error);
    expect(mock).toHaveBeenCalledOnce();
  });
});
describe('OpenRouter server configuration', () => {
  it('reads OpenRouter settings without exposing the key in health output', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', `sk-or-v1-${'a'.repeat(64)}`);
    vi.stubEnv('OPENROUTER_MODEL', 'vendor/custom-vision');
    const app = createApp();
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.json()).toMatchObject({
      ready: true,
      provider: 'OpenRouter',
      model: 'vendor/custom-vision',
    });
    expect(response.body).not.toContain(`sk-or-v1-${'a'.repeat(64)}`);
    await app.close();
  });
  it('does not send legacy OpenAI credentials to OpenRouter', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'legacy-secret');
    vi.stubEnv('OPENROUTER_API_KEY', '');
    vi.stubEnv('OPENROUTER_MODEL', '');
    const app = createApp();
    const response = await app.inject({ method: 'POST', url: '/api/prepare', payload: {} });
    expect(response.statusCode).toBe(503);
    expect(response.body).toContain('OPENROUTER_API_KEY');
    await app.close();
  });
});
