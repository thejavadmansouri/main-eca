import {
  decryptAiSecret,
  encryptAiSecret,
  extractKeyLast4,
  safeDecryptAiSecret,
} from './ai-secret';

describe('ai-secret', () => {
  it('round-trips a secret key using AES-256-GCM', () => {
    const plain = 'AIzaSyDummySecretValue_123456';
    const enc = encryptAiSecret(plain);
    expect(enc.startsWith('gcm:v1:')).toBe(true);
    expect(enc).not.toContain(plain);
    expect(decryptAiSecret(enc)).toBe(plain);
    expect(extractKeyLast4(plain)).toBe('3456');
  });

  it('throws on tampered or malformed ciphertext', () => {
    const enc = encryptAiSecret('secret-token-value');
    const tampered = `${enc.slice(0, -2)}ff`;
    expect(() => decryptAiSecret(tampered)).toThrow();
    expect(() => decryptAiSecret('invalid-prefix')).toThrow();
    expect(safeDecryptAiSecret(tampered)).toBeUndefined();
  });
});
