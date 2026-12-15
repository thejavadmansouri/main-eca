import { JwtService } from '@nestjs/jwt';
import { WebSocket } from 'ws';
import { WorkTasksGateway } from './work-tasks.gateway';
import { SessionRevocationRegistry } from '../realtime/session-revocation.service';

function makeMockSocket(readyState: number = WebSocket.OPEN) {
  const listeners = new Map<string, (...args: any[]) => void>();
  return {
    readyState,
    close: jest.fn(),
    send: jest.fn(),
    once: jest.fn((event: string, cb: (...args: any[]) => void) => {
      listeners.set(event, cb);
    }),
    emitError: () => listeners.get('error')?.(),
  };
}

describe('WorkTasksGateway (Phase 1 WebSocket Auth, Error Cleanup & Revocation)', () => {
  let jwtService: { verify: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };
  let registry: SessionRevocationRegistry;
  let gateway: WorkTasksGateway;

  beforeEach(() => {
    jwtService = { verify: jest.fn() };
    prisma = { user: { findUnique: jest.fn() } };
    registry = new SessionRevocationRegistry();
    gateway = new WorkTasksGateway(
      jwtService as unknown as JwtService,
      prisma as any,
      registry,
    );
  });

  it('rejects missing token (4001) and inactive/replaced users (4003)', async () => {
    const wsMissing = makeMockSocket();
    await gateway.handleConnection(wsMissing as any, { url: '/work-tasks/ws' } as any);
    expect(wsMissing.close).toHaveBeenCalledWith(4001, 'missing token');

    const wsInactive = makeMockSocket();
    jwtService.verify.mockReturnValueOnce({ sub: 'w1', sid: 's1' });
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'w1',
      isActive: false,
      activeSessionId: 's1',
    });
    await gateway.handleConnection(
      wsInactive as any,
      { url: '/work-tasks/ws?token=t1' } as any,
    );
    expect(wsInactive.close).toHaveBeenCalledWith(4003, 'user inactive');
    expect(gateway.isConnected('w1')).toBe(false);
  });

  it('cleans up on socket error and disconnects on session revocation', async () => {
    const ws1 = makeMockSocket();
    jwtService.verify.mockReturnValueOnce({ sub: 'w1', sid: 's1' });
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'w1',
      isActive: true,
      activeSessionId: 's1',
    });
    await gateway.handleConnection(
      ws1 as any,
      { url: '/work-tasks/ws?token=t1' } as any,
    );
    expect(gateway.isConnected('w1')).toBe(true);

    // رویداد خطای سوکت نباید لیک ایجاد کند
    ws1.emitError();
    expect(gateway.isConnected('w1')).toBe(false);

    // اتصال مجدد و قطع هنگام خروج/غیرفعال‌سازی
    const ws2 = makeMockSocket();
    jwtService.verify.mockReturnValueOnce({ sub: 'w1', sid: 's2' });
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'w1',
      isActive: true,
      activeSessionId: 's2',
    });
    await gateway.handleConnection(
      ws2 as any,
      { url: '/work-tasks/ws?token=t2' } as any,
    );
    expect(gateway.isConnected('w1')).toBe(true);

    registry.revokeUser('w1', { reason: 'LOGOUT' });
    expect(ws2.close).toHaveBeenCalledWith(4003, 'LOGOUT');
    expect(gateway.isConnected('w1')).toBe(false);
  });
});
