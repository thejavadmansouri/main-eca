import { WoodIndustryService } from './wood-industry.service';

/**
 * تست اطلاع‌رسانی سفارش طراحی آنلاین به مدیران/سرپرستان.
 * هدف: سفارش تازه‌رسیده در CRM گم نشود و شکست اعلان، ثبت سفارش را خراب نکند.
 */
describe('createDesignerOrder notifications', () => {
  const makeService = () => {
    const prisma = {
      crmLead: { create: jest.fn() },
      user: { findMany: jest.fn() },
      staffNotification: { createMany: jest.fn() },
    };
    const service = new WoodIndustryService(prisma as any, {} as any, {} as any, {} as any);
    return { prisma, service };
  };

  const baseDto = () => ({
    projectTitle: 'آشپزخانه ویلا نیاوران',
    designerName: 'استودیو مهر',
    clientName: 'آقای امینی',
    clientPhone: '09120000000',
    productType: 'CABINET',
    address: 'تهران، نیاوران',
    estimatedBudget: 250000000,
    units: [{ name: 'کابینت زمینی', lengthMm: 800, widthMm: 560, count: 3 }],
    parts: [
      { name: 'دیواره', lengthMm: 720, widthMm: 560, quantity: 2 },
      { name: 'درب', lengthMm: 716, widthMm: 396, quantity: 1 },
    ],
    notes: 'تحویل تا پایان ماه',
  });

  it('به همهٔ مدیران و سرپرستان فعال اعلان TASK با لینک CRM می‌فرستد', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.create.mockResolvedValue({
      id: 'lead-9',
      title: 'آشپزخانه ویلا نیاوران',
    });
    prisma.user.findMany.mockResolvedValue([{ id: 'admin-1' }, { id: 'manager-1' }]);
    prisma.staffNotification.createMany.mockResolvedValue({ count: 2 });

    const result = await service.createDesignerOrder(baseDto() as any);

    expect(result.success).toBe(true);
    expect(result.leadId).toBe('lead-9');
    expect(result.code).toMatch(/^DSGN-1405-\d{4}$/);

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { isActive: true, role: { in: ['ADMIN', 'MANAGER'] } },
      select: { id: true },
    });

    const args = prisma.staffNotification.createMany.mock.calls[0][0];
    expect(args.skipDuplicates).toBe(true);
    expect(args.data).toHaveLength(2);
    expect(args.data[0]).toMatchObject({
      id: 'designer-order:lead-9:admin-1',
      recipientId: 'admin-1',
      type: 'TASK',
      linkUrl: '/admin/crm',
      title: 'سفارش طراحی جدید · آشپزخانه ویلا نیاوران',
    });
    expect(args.data[0].message).toContain('طراح: استودیو مهر');
    expect(args.data[0].message).toContain('مشتری: آقای امینی');
    expect(args.data[0].message).toContain('2 قطعه');
    expect(args.data[1].id).toBe('designer-order:lead-9:manager-1');
  });

  it('اگر مدیر فعالی نباشد هیچ اعلانی ساخته نمی‌شود', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.create.mockResolvedValue({ id: 'lead-10', title: 'پروژه' });
    prisma.user.findMany.mockResolvedValue([]);

    const result = await service.createDesignerOrder(baseDto() as any);

    expect(result.success).toBe(true);
    expect(prisma.staffNotification.createMany).not.toHaveBeenCalled();
  });

  it('شکست اعلان، ثبت سفارش طراحی را خراب نمی‌کند', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.create.mockResolvedValue({ id: 'lead-11', title: 'پروژه' });
    prisma.user.findMany.mockResolvedValue([{ id: 'admin-1' }]);
    prisma.staffNotification.createMany.mockRejectedValue(new Error('db down'));

    const result = await service.createDesignerOrder(baseDto() as any);

    expect(result.success).toBe(true);
    expect(result.leadId).toBe('lead-11');
  });

  it('بدون parts، تعداد یونیت‌ها در پیام اعلان می‌آید', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.create.mockResolvedValue({ id: 'lead-12', title: 'پروژه' });
    prisma.user.findMany.mockResolvedValue([{ id: 'admin-1' }]);
    prisma.staffNotification.createMany.mockResolvedValue({ count: 1 });

    const dto = baseDto();
    delete (dto as any).parts;

    await service.createDesignerOrder(dto as any);

    const args = prisma.staffNotification.createMany.mock.calls[0][0];
    expect(args.data[0].message).toContain('1 یونیت');
  });
});
