import { expect, it } from 'vitest';
import { configurationError } from '../server/config';
import { createApp } from '../server/app';
const key = `sk-or-v1-${'a'.repeat(64)}`;
it('accepts complete OpenRouter keys and namespaced models', () => {
  expect(configurationError(key, 'openai/gpt-4.1')).toBeUndefined();
  expect(
    configurationError(
      'eyJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJvcGVucm91dGVyIn0.signature',
      'vendor/model',
    ),
  ).toBeUndefined();
});
it('reports missing or malformed credentials without exposing them', () => {
  for (const invalid of [
    undefined,
    '',
    'your-key-here',
    'sk-proj-private',
    `Bearer ${key}`,
    key.slice(0, -1),
  ]) {
    const error = configurationError(invalid, 'openai/gpt-4.1');
    expect(error).toContain('OPENROUTER_API_KEY');
    if (invalid) expect(error).not.toContain(invalid);
  }
});
it('reports the full model ID requirement before calling the provider', () => {
  expect(configurationError(key, 'gpt-4.1')).toContain('full OpenRouter model ID');
});
it('marks invalid configuration unavailable and returns the same safe explanation on prepare', async () => {
  const app = createApp({ apiKey: 'not-a-router-key', model: 'openai/gpt-4.1' });
  try {
    const health = (await app.inject({ method: 'GET', url: '/api/health' })).json();
    expect(health.ready).toBe(false);
    expect(health.error).toContain('credential format');
    expect(JSON.stringify(health)).not.toContain('not-a-router-key');
    const response = await app.inject({ method: 'POST', url: '/api/prepare', payload: {} });
    expect(response.statusCode).toBe(503);
    expect(response.json().error).toBe(health.error);
  } finally {
    await app.close();
  }
});
