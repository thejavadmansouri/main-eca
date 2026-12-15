import { JwtService } from '@nestjs/jwt';
import { WebSocket } from 'ws';
import { EventsGateway } from './events.gateway';
import { SessionRevocationRegistry } from './session-revocation.service';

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

describe('EventsGateway (Phase 1 WebSocket Auth & Revocation)', () => {
  let jwtService: { verify: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };
  let registry: SessionRevocationRegistry;
  let gateway: EventsGateway;

  beforeEach(() => {
    jwtService = { verify: jest.fn() };
    prisma = { user: { findUnique: jest.fn() } };
    registry = new SessionRevocationRegistry();
    gateway = new EventsGateway(
      jwtService as unknown as JwtService,
      prisma as any,
      registry,
    );
  });

  it('closes with 4001 when token is missing', async () => {
    const ws = makeMockSocket();
    await gateway.handleConnection(ws as any, { url: '/events/ws' } as any);
    expect(ws.close).toHaveBeenCalledWith(4001, 'missing token');
    expect(gateway.listenerCount).toBe(0);
  });

  it('rejects customer and kiosk_operator tokens with 4003', async () => {
    const ws1 = makeMockSocket();
    jwtService.verify.mockReturnValueOnce({
      typ: 'customer',
      sub: 'c1',
      sid: 's1',
    });
    await gateway.handleConnection(
      ws1 as any,
      { url: '/events/ws?token=cust' } as any,
    );
    expect(ws1.close).toHaveBeenCalledWith(4003, 'invalid token');

    const ws2 = makeMockSocket();
    jwtService.verify.mockReturnValueOnce({
      typ: 'kiosk_operator',
      sub: 'emp-1',
      sid: 's1',
    });
    await gateway.handleConnection(
      ws2 as any,
      { url: '/events/ws?token=kiosk' } as any,
    );
    expect(ws2.close).toHaveBeenCalledWith(4003, 'invalid token');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects inactive user with 4003', async () => {
    const ws = makeMockSocket();
    jwtService.verify.mockReturnValue({ sub: 'u1', sid: 'sid-1' });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      isActive: false,
      activeSessionId: 'sid-1',
    });

    await gateway.handleConnection(
      ws as any,
      { url: '/events/ws?token=tok' } as any,
    );
    expect(ws.close).toHaveBeenCalledWith(4003, 'user inactive');
    expect(gateway.listenerCount).toBe(0);
  });

  it('rejects replaced session (activeSessionId mismatch) with 4003', async () => {
    const ws = makeMockSocket();
    jwtService.verify.mockReturnValue({ sub: 'u1', sid: 'old-sid' });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      isActive: true,
      activeSessionId: 'new-sid',
    });

    await gateway.handleConnection(
      ws as any,
      { url: '/events/ws?token=tok' } as any,
    );
    expect(ws.close).toHaveBeenCalledWith(4003, 'session replaced');
    expect(gateway.listenerCount).toBe(0);
  });

  it('accepts active user with matching sid and immediately disconnects on revocation', async () => {
    const wsOld = makeMockSocket();
    jwtService.verify.mockReturnValueOnce({ sub: 'u1', sid: 'sid-1' });
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'u1',
      isActive: true,
      activeSessionId: 'sid-1',
    });
    await gateway.handleConnection(
      wsOld as any,
      { url: '/events/ws?token=t1' } as any,
    );
    expect(gateway.listenerCount).toBe(1);

    const wsNew = makeMockSocket();
    jwtService.verify.mockReturnValueOnce({ sub: 'u1', sid: 'sid-2' });
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'u1',
      isActive: true,
      activeSessionId: 'sid-2',
    });
    await gateway.handleConnection(
      wsNew as any,
      { url: '/events/ws?token=t2' } as any,
    );
    expect(gateway.listenerCount).toBe(2);

    // جایگزینی نشست فقط سوکت قدیمی را قطع می‌کند
    registry.revokeUser('u1', {
      exceptSessionId: 'sid-2',
      reason: 'SESSION_REPLACED',
    });
    expect(wsOld.close).toHaveBeenCalledWith(4003, 'SESSION_REPLACED');
    expect(wsNew.close).not.toHaveBeenCalled();
    expect(gateway.listenerCount).toBe(1);

    // غیرفعال‌سازی کاربر سوکت باقی‌مانده را هم قطع می‌کند
    registry.revokeUser('u1', { reason: 'USER_DEACTIVATED' });
    expect(wsNew.close).toHaveBeenCalledWith(4003, 'USER_DEACTIVATED');
    expect(gateway.listenerCount).toBe(0);
  });
});
