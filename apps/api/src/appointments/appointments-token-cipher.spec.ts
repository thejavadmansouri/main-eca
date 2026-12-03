import { AppointmentsTokenCipher } from './appointments-token-cipher';

describe('AppointmentsTokenCipher', () => {
  it('round-trips a token and never stores plaintext', () => {
    const cipher = new AppointmentsTokenCipher();
    const plain = 'ya29.super-secret-access-token';
    const enc = cipher.encrypt(plain);
    expect(enc).not.toContain(plain);
    expect(cipher.decrypt(enc)).toBe(plain);
  });

  it('produces distinct ciphertext for the same plaintext (random IV)', () => {
    const cipher = new AppointmentsTokenCipher();
    expect(cipher.encrypt('same')).not.toBe(cipher.encrypt('same'));
  });

  it('returns null for a corrupted payload', () => {
    const cipher = new AppointmentsTokenCipher();
    expect(cipher.decrypt('not-a-valid-payload')).toBeNull();
    expect(cipher.decrypt('')).toBeNull();
  });
});
