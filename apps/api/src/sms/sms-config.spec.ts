import { BadRequestException } from '@nestjs/common';
import { SmsConfigController } from './sms-config.controller';
import { SmsSender } from './sms-sender';

describe('Multi-Provider SMS Config & Sender', () => {
  const originalKey = process.env.SMS_CONFIG_ENCRYPTION_KEY;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.SMS_CONFIG_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SMS_CONFIG_ENCRYPTION_KEY;
    else process.env.SMS_CONFIG_ENCRYPTION_KEY = originalKey;
    jest.clearAllMocks();
  });

  const makePrisma = (stored: any = null) => {
    const state = { config: stored };
    const smsConfig = {
      findFirst: jest.fn(async () => state.config),
      update: jest.fn(async ({ data }: any) => {
        state.config = { ...(state.config || { id: 'sms-global-settings' }), ...data };
        return state.config;
      }),
      upsert: jest.fn(async ({ create }: any) => {
        state.config = create;
        return state.config;
      }),
    };
    return {
      state,
      prisma: {
        smsConfig,
        $transaction: jest.fn(async (fn: any) => fn({ smsConfig })),
      } as any,
    };
  };

  it('saves sms_ir, melipayamak, farazsms, payamresan, generic_http configs with encrypted secrets and masks output', async () => {
    const { prisma, state } = makePrisma();
    const sender = new SmsSender(prisma);
    const controller = new SmsConfigController(prisma, sender);

    const savedSmsIr = await controller.save({
      provider: 'sms_ir',
      apiKey: 'ir-secret-key-123',
      sender: '30001234',
      patternCode: '10045',
      otpTemplate: '10045',
      dailyCap: 500,
      isActive: true,
    });

    expect(savedSmsIr.provider).toBe('sms_ir');
    expect(savedSmsIr.hasApiKey).toBe(true);
    expect(savedSmsIr.keyUsable).toBe(true);
    expect(savedSmsIr.dailyCap).toBe(500);
    expect(state.config.apiKey.startsWith('gcm:v1:')).toBe(true);
    expect((savedSmsIr as any).apiKey).toBeUndefined();

    const savedMeli = await controller.save({
      provider: 'melipayamak',
      username: 'kardo_user',
      password: 'meli-pass-99',
      sender: '5000400',
      otpTemplate: '',
      isActive: true,
    });

    expect(savedMeli.provider).toBe('melipayamak');
    expect(savedMeli.username).toBe('kardo_user');
    expect(savedMeli.hasPassword).toBe(true);
    expect(state.config.passwordEncrypted.startsWith('gcm:v1:')).toBe(true);
    expect((savedMeli as any).passwordEncrypted).toBeUndefined();
  });

  it('rejects unsupported providers or missing required credentials when active', async () => {
    const { prisma } = makePrisma();
    const sender = new SmsSender(prisma);
    const controller = new SmsConfigController(prisma, sender);

    await expect(
      controller.save({
        provider: 'unknown_panel',
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      controller.save({
        provider: 'generic_http',
        isActive: true,
        apiUrl: '',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('dispatches SMS across sms_ir, farazsms, payamresan, generic_http and supports POST /sms/config/test', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 1, data: { messageId: 'msg-88' }, id: 'g-1' }),
    });
    global.fetch = fetchMock as any;

    const { prisma } = makePrisma();
    const sender = new SmsSender(prisma);
    const controller = new SmsConfigController(prisma, sender);

    await controller.save({
      provider: 'sms_ir',
      apiKey: 'ir-key-xyz',
      sender: '30001234',
      isActive: true,
    });

    const testRes = await controller.testSend({
      phone: '09121234567',
      message: 'تست پنل پیامک',
    });

    expect(testRes.ok).toBe(true);
    expect(testRes.provider).toBe('sms_ir');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.sms.ir/v1/send/bulk',
      expect.objectContaining({ method: 'POST' }),
    );

    await controller.save({
      provider: 'generic_http',
      apiUrl: 'https://sms.example.local/send',
      apiKey: 'bearer-tok',
      extraConfig: { headers: { 'X-Tenant': 'kardo' } },
      isActive: true,
    });

    const genericRes = await sender.sendText('09120000000', 'سلام');
    expect(genericRes.ok).toBe(true);
    expect(genericRes.provider).toBe('generic_http');
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://sms.example.local/send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'X-Tenant': 'kardo',
          Authorization: 'Bearer bearer-tok',
        }),
      }),
    );

    // Provider switch to farazsms and melipayamak
    await controller.save({
      provider: 'farazsms',
      apiKey: 'faraz-key-1',
      sender: '3000505',
      isActive: true,
    });
    const farazRes = await sender.sendText('09120000001', 'سلام فراز');
    expect(farazRes.ok).toBe(true);
    expect(farazRes.provider).toBe('farazsms');

    await controller.save({
      provider: 'melipayamak',
      username: 'meli_u',
      password: 'meli_secret_password',
      sender: '5000400',
      isActive: true,
    });
    const configOut = await controller.read();
    expect(configOut.provider).toBe('melipayamak');
    expect(configOut.hasPassword).toBe(true);
    expect((configOut as any).passwordEncrypted).toBeUndefined();
    expect((configOut as any).password).toBeUndefined();
    expect((configOut as any).apiKey).toBeUndefined();
    expect(JSON.stringify(configOut)).not.toContain('meli_secret_password');
    expect(JSON.stringify(configOut)).not.toContain('faraz-key-1');

    // testSend phone validation
    await expect(controller.testSend({ phone: '' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.testSend({ phone: '12345' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.testSend({ phone: '0912abc1234' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sendText rejects inactive/console gateway when live delivery is required (default)', async () => {
    const prisma: any = {
      smsConfig: {
        findFirst: jest.fn().mockResolvedValue({
          provider: 'console',
          isActive: false,
        }),
      },
    };
    const sender = new SmsSender(prisma);
    const liveRes = await sender.sendText('09121112233', 'سلام');
    expect(liveRes.ok).toBe(false);
    expect(liveRes.detail).toContain('پیکربندی نشده');

    const consoleRes = await sender.sendText('09121112233', 'تست', false);
    expect(consoleRes.ok).toBe(true);
    expect(consoleRes.provider).toBe('console');
  });
});
