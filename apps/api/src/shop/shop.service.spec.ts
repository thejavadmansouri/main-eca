import { ShopService } from './shop.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ShopService', () => {
  it('omits shortageNotificationUserIds from getPublic while keeping it in get admin view', async () => {
    const fullRow = {
      id: 'singleton',
      name: 'کارگاه نمونه',
      phone: '02112345678',
      storedUnit: 'RIAL',
      panelUnit: 'TOMAN',
      siteUnit: 'TOMAN',
      shortageNotificationUserIds: ['u-admin-1', 'u-mgr-2'],
    };

    const prisma = {
      shopSettings: {
        upsert: jest.fn().mockResolvedValue(fullRow),
      },
    } as unknown as PrismaService;

    const svc = new ShopService(prisma);

    const pub = await svc.getPublic();
    expect(pub.name).toBe('کارگاه نمونه');
    expect(pub.shortageNotificationUserIds).toBeUndefined();

    const admin = await svc.get();
    expect(admin.shortageNotificationUserIds).toEqual(['u-admin-1', 'u-mgr-2']);
  });
});
