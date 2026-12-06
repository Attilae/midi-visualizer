/** Check only local format. Authentication remains OpenRouter's responsibility. */
export function configurationError(key: string | undefined, model: string): string | undefined {
  if (!key)
    return 'Add OPENROUTER_API_KEY to visual/.env and restart the server. Examples and manual outlines work without a key.';
  const apiKey = /^sk-or-v1-[a-f0-9]{64}$/.test(key);
  // OpenRouter also accepts signed access tokens. Do not mistake an OAuth token
  // for an API key; signature, scope and expiry checks belong to the provider.
  const accessToken = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key);
  if (!apiKey && !accessToken)
    return 'OPENROUTER_API_KEY does not match an OpenRouter credential format. Copy the complete key from https://openrouter.ai/settings/keys into visual/.env, then restart the server. Do not use a key from another provider or include the word Bearer.';
  if (!/^[^\s/]+\/[^\s]+$/.test(model))
    return 'OPENROUTER_MODEL needs the full OpenRouter model ID, for example openai/gpt-4.1, rather than gpt-4.1. Update visual/.env and restart the server.';
  return undefined;
}
