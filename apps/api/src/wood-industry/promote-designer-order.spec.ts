import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WoodIndustryService } from './wood-industry.service';

/**
 * تست تبدیل سفارش طراحی آنلاین (CrmLead) به سفارش تولید (ProductionOrder)
 * پوشش: نگاشت قطعات، idempotency، کد نامعتبر، طراحی بدون قطعه
 */
describe('promoteDesignerOrderToProduction', () => {
  const makeService = () => {
    const prisma = {
      crmLead: { findFirst: jest.fn(), update: jest.fn() },
      productionOrder: { findFirst: jest.fn() },
    };
    const service = new WoodIndustryService(prisma as any, {} as any, {} as any, {} as any);
    return { prisma, service };
  };

  const leadWithUnits = (units: any[]) => ({
    id: 'lead-1',
    title: 'آشپزخانه نمونه',
    contactName: 'آقای رضایی',
    contactPhone: '09120000000',
    stage: 'DESIGN_3D',
    estimatedValue: 120000000,
    notes: JSON.stringify({ units, address: 'تهران، سعادت‌آباد', specialNotes: '' }),
  });

  const leadWithParts = (parts: any[], units: any[] = []) => ({
    id: 'lead-1',
    title: 'آشپزخانه نمونه',
    contactName: 'آقای رضایی',
    contactPhone: '09120000000',
    stage: 'DESIGN_3D',
    estimatedValue: 120000000,
    notes: JSON.stringify({ units, parts, address: 'تهران، سعادت‌آباد', specialNotes: '' }),
  });

  it('قطعات طراحی را به لیست برش تبدیل و لید را WON می‌کند', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.findFirst.mockResolvedValue(
      leadWithUnits([
        { name: 'بدنه کابینت', lengthMm: 1800, widthMm: 560, count: 2 },
        { name: 'درب یونیت', lengthMm: 716, widthMm: 396, count: 4 },
      ]),
    );
    prisma.productionOrder.findFirst.mockResolvedValue(null);
    prisma.crmLead.update.mockResolvedValue({});

    const spy = jest
      .spyOn(service, 'createWoodProductionOrder')
      .mockResolvedValue({ id: 'po-1', code: 'WOOD-1405-0001' } as any);

    const result = await service.promoteDesignerOrderToProduction('DSGN-1405-1234', {
      materialType: 'MDF سفید',
      thicknessMm: 16,
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const dto: any = spy.mock.calls[0][0];
    expect(dto.crmLeadId).toBe('lead-1');
    expect(dto.cuttingRows).toHaveLength(2);
    expect(dto.cuttingRows[0]).toMatchObject({
      partName: 'بدنه کابینت',
      materialType: 'MDF سفید',
      thicknessMm: 16,
      lengthMm: 1800,
      widthMm: 560,
      quantity: 2,
    });
    expect(dto.cuttingRows[1].quantity).toBe(4);
    expect(dto.initialMaterials.technicalReadinessStatus).toBe('READY_DESIGN');
    expect(dto.customerName).toBe('آقای رضایی');
    expect(dto.projectAddress).toBe('تهران، سعادت‌آباد');

    expect(result.success).toBe(true);
    expect(result.alreadyPromoted).toBe(false);
    expect(result.orderId).toBe('po-1');
    expect(result.totalPieces).toBe(6);
    expect(prisma.crmLead.update).toHaveBeenCalledWith({
      where: { id: 'lead-1' },
      data: { stage: 'WON' },
    });
  });

  it('idempotent — سفارش تولید موجود دوباره ساخته نمی‌شود', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.findFirst.mockResolvedValue(leadWithUnits([{ name: 'A', lengthMm: 100, widthMm: 100, count: 1 }]));
    prisma.productionOrder.findFirst.mockResolvedValue({ id: 'po-existing', code: 'WOOD-1405-0007' });

    const spy = jest.spyOn(service, 'createWoodProductionOrder');

    const result = await service.promoteDesignerOrderToProduction('DSGN-1405-1234');

    expect(spy).not.toHaveBeenCalled();
    expect(result.alreadyPromoted).toBe(true);
    expect(result.orderId).toBe('po-existing');
    expect(result.orderCode).toBe('WOOD-1405-0007');
    expect(prisma.crmLead.update).not.toHaveBeenCalled();
  });

  it('کد نامعتبر → NotFoundException', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.findFirst.mockResolvedValue(null);

    await expect(service.promoteDesignerOrderToProduction('DSGN-9999-0000')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('طراحی بدون قطعهٔ با ابعاد معتبر → BadRequestException', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.findFirst.mockResolvedValue(
      leadWithUnits([{ name: 'قطعه بدون بعد', lengthMm: 0, widthMm: 0, count: 1 }]),
    );
    prisma.productionOrder.findFirst.mockResolvedValue(null);

    await expect(service.promoteDesignerOrderToProduction('DSGN-1405-1234')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('قطعات کامل — نوار لبه، رگه، ضخامت، یراق و مسیر تولید منتقل می‌شوند', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.findFirst.mockResolvedValue(
      leadWithParts(
        [
          {
            name: 'دیواره راست',
            unitName: 'کابینت زمینی ۸۰۰',
            lengthMm: 720,
            widthMm: 560,
            thicknessMm: 16,
            quantity: 2,
            materialType: 'MDF سفید ۱۶ میل',
            grainDirection: 'vertical',
            edgeL1: 'PVC ۱میل',
            edgeL2: 'PVC ۱میل',
            edgeW1: 'PVC ۱میل',
            edgeW2: '',
            notes: 'یونیت: کابینت زمینی ۸۰۰',
            hardware: { hingeCount: 0, holes: 8, grooves: 1, barcode: 'P-1001', isCnc: false },
            productionRoute: ['برش', 'نوار لبه', 'CNC'],
          },
          {
            name: 'درب یونیت',
            unitName: 'کابینت زمینی ۸۰۰',
            lengthMm: 716,
            widthMm: 396,
            thicknessMm: 18,
            quantity: 1,
            materialType: 'بلوط طبیعی',
            grainDirection: 'horizontal',
            edgeL1: 'PVC ۲میل',
            edgeL2: 'PVC ۲میل',
            edgeW1: 'PVC ۲میل',
            edgeW2: 'PVC ۲میل',
            hardware: { hingeCount: 2, holes: 4, grooves: 0, barcode: 'P-1002', isCnc: true },
            productionRoute: ['برش', 'نوار لبه', 'CNC', 'مونتاژ'],
          },
        ],
        // units باید نادیده گرفته شود چون parts موجود است
        [{ name: 'یونیت کلی', lengthMm: 800, widthMm: 560, count: 1 }],
      ),
    );
    prisma.productionOrder.findFirst.mockResolvedValue(null);
    prisma.crmLead.update.mockResolvedValue({});

    const spy = jest
      .spyOn(service, 'createWoodProductionOrder')
      .mockResolvedValue({ id: 'po-2', code: 'WOOD-1405-0002' } as any);

    const result = await service.promoteDesignerOrderToProduction('DSGN-1405-5678');

    const dto: any = spy.mock.calls[0][0];
    expect(dto.cuttingRows).toHaveLength(2);
    expect(dto.cuttingRows[0]).toMatchObject({
      partName: 'دیواره راست',
      materialType: 'MDF سفید ۱۶ میل',
      thicknessMm: 16,
      quantity: 2,
      grainDirection: 'vertical',
      edgeL1: 'PVC ۱میل',
      edgeW1: 'PVC ۱میل',
    });
    expect(dto.cuttingRows[0].edgeW2).toBeUndefined();
    expect(dto.cuttingRows[1]).toMatchObject({
      partName: 'درب یونیت',
      materialType: 'بلوط طبیعی',
      thicknessMm: 18,
      grainDirection: 'horizontal',
    });
    // یادداشت کارگاهی شامل یونیت، یراق و مسیر تولید (بدون designSnapshot که گیت CNC را فعال نکند)
    expect(dto.cuttingRows[1].notes).toContain('یونیت: کابینت زمینی ۸۰۰');
    expect(dto.cuttingRows[1].notes).toContain('یراق: 2 لولا، 4 سوراخ');
    expect(dto.cuttingRows[1].notes).toContain('مسیر: برش ← نوار لبه ← CNC ← مونتاژ');
    expect(dto.cuttingRows[1].notes).toContain('بارکد طراحی: P-1002');
    expect(dto.cuttingRows[1].designSnapshot).toBeUndefined();
    expect(result.cuttingRowsSource).toBe('parts');
    expect(result.totalPieces).toBe(3);
  });

  it('بدون parts → fallback به units بدون شناسنامهٔ جعلی', async () => {
    const { prisma, service } = makeService();
    prisma.crmLead.findFirst.mockResolvedValue(
      leadWithUnits([{ name: 'بدنه کابینت', lengthMm: 1800, widthMm: 560, count: 2 }]),
    );
    prisma.productionOrder.findFirst.mockResolvedValue(null);
    prisma.crmLead.update.mockResolvedValue({});

    const spy = jest
      .spyOn(service, 'createWoodProductionOrder')
      .mockResolvedValue({ id: 'po-3', code: 'WOOD-1405-0003' } as any);

    const result = await service.promoteDesignerOrderToProduction('DSGN-1405-0001');

    const dto: any = spy.mock.calls[0][0];
    expect(dto.cuttingRows).toHaveLength(1);
    expect(dto.cuttingRows[0].designSnapshot).toBeUndefined();
    expect(dto.cuttingRows[0].notes).toContain('یونیت طراحی');
    expect(result.cuttingRowsSource).toBe('units');
  });
});
