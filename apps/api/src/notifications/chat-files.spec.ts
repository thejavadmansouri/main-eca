import { chatAttachmentKind, safeDisplayName, sniffChatMime } from './chat-files';

describe('messenger attachments', () => {
  it.each(['job.nc', 'part.skp', 'photo.svg', 'no-extension', 'fake.png', 'fake.mp3'])(
    'treats %s as a download even with an untrusted media declaration',
    (name) => {
      const mime = sniffChatMime(Buffer.from('<html>'), name, 'image/png');
      expect(mime).toBe('application/octet-stream');
      expect(chatAttachmentKind(mime)).toBe('file');
    },
  );

  it('keeps audio notes playable and video files downloadable', () => {
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
    expect(sniffChatMime(webm, 'clip.webm', 'video/webm')).toBe('application/octet-stream');
    expect(sniffChatMime(webm, 'note.webm', 'audio/webm')).toBe('audio/webm');
    expect(sniffChatMime(Buffer.from('0000ftypM4A '), 'note.m4a', 'audio/mp4')).toBe('audio/mp4');
  });

  it('preserves Persian names and extensions while removing control characters', () => {
    const name = 'نقشه کارگاه.skp';
    expect(safeDisplayName(Buffer.from(name).toString('latin1'), '')).toBe(name);
    expect(safeDisplayName('a\u202eb.step', '')).toBe('ab.step');
    expect(safeDisplayName('a'.repeat(250) + '.step', '')).toBe('a'.repeat(195) + '.step');
  });
});
