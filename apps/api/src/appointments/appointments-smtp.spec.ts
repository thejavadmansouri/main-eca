import { EventEmitter } from 'events';
import { Socket } from 'net';
import { smtpSession } from './appointments-email.service';

it('consumes multiline replies and writes only to the upgraded socket after STARTTLS', async () => {
  const fake = () => Object.assign(new EventEmitter(), {
    write: jest.fn((_data: string, cb: () => void) => cb()),
  });
  const plain = fake();
  const secure = fake();
  const session = smtpSession(plain as unknown as Socket);
  plain.emit('data', Buffer.from('250-example\r\n250 STARTTLS\r\n'));
  await session.command('EHLO test\r\n', 250);
  plain.emit('data', Buffer.from('220 ready\r\n'));
  await session.command('STARTTLS\r\n', 220);
  session.attach(secure as unknown as Socket);
  secure.emit('data', Buffer.from('250 ready\r\n'));
  await session.command('EHLO test\r\n', 250);
  expect(plain.write).toHaveBeenCalledTimes(2);
  expect(plain.listenerCount('data')).toBe(0);
  expect(secure.write).toHaveBeenCalledTimes(1);
});
