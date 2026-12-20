import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WoodIndustryService } from './wood-industry.service';
import { PostingService } from '../vouchers/posting.service';
import { EventsGateway } from '../realtime/events.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { SaveWoodOrderDraftDto } from './dto/wood-industry.dto';

describe('WoodIndustryService — Multi-Draft Order Wizard', () => {
  let service: WoodIndustryService;

  const mockPrisma: any = {
    $transaction: jest.fn(async (cb: any) => cb(mockPrisma)),
    woodOrderDraft: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      delete: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: any) => cb(mockPrisma));
    mockPrisma.woodOrderDraft.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.woodOrderDraft.deleteMany.mockResolvedValue({ count: 0 });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WoodIndustryService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PostingService, useValue: { post: jest.fn() } },
        { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
        { provide: InventoryOperationService, useValue: { execute: jest.fn() } },
      ],
    }).compile();

    service = module.get<WoodIndustryService>(WoodIndustryService);
  });

  it('accepts arbitrary partial wizard payloads via SaveWoodOrderDraftDto with global ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });
    const result = await pipe.transform(
      {
        currentStep: 1,
        customerName: 'علی رضایی',
        payload: {
          currentStep: 1,
          customerName: 'علی رضایی',
          customUnits: [{ id: 'u1', name: 'بدنه', lengthMm: 720 }],
          arbitraryWizardKey: { nested: true },
        },
      },
      { type: 'body', metatype: SaveWoodOrderDraftDto },
    );

    expect(result.currentStep).toBe(1);
    expect(result.payload.arbitraryWizardKey).toEqual({ nested: true });
  });

  it('creates partial drafts at Steps 1, 2, 3 with smart fallback title and creator attribution', async () => {
    mockPrisma.woodOrderDraft.create.mockResolvedValue({
      id: 'draft-1',
      title: 'پیش‌نویس سفارش (مرحله 2)',
      currentStep: 2,
      isAutoSave: false,
      createdById: 'user-1',
      updatedById: 'user-1',
    });

    await service.createOrderDraft('user-1', {
      currentStep: 2,
      partsCount: 3,
      payload: { currentStep: 2, customUnits: [1, 2, 3] },
    });

    expect(mockPrisma.woodOrderDraft.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'پیش‌نویس سفارش (مرحله 2)',
          currentStep: 2,
          partsCount: 3,
          isAutoSave: false,
          createdById: 'user-1',
          updatedById: 'user-1',
        }),
      }),
    );

    mockPrisma.woodOrderDraft.create.mockResolvedValueOnce({
      id: 'draft-2',
      title: 'کابینت آشپزخانه — سارا محمدی',
      currentStep: 3,
    });
    await service.createOrderDraft('user-2', {
      currentStep: 3,
      projectTitle: 'کابینت آشپزخانه',
      customerName: 'سارا محمدی',
      payload: { currentStep: 3 },
    });

    expect(mockPrisma.woodOrderDraft.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'کابینت آشپزخانه — سارا محمدی',
          currentStep: 3,
          createdById: 'user-2',
          updatedById: 'user-2',
        }),
      }),
    );
  });

  it('updates an existing manual draft while preserving createdById and updating updatedById', async () => {
    mockPrisma.woodOrderDraft.findUnique
      .mockResolvedValueOnce({
        id: 'draft-1',
        isAutoSave: false,
        createdById: 'user-creator',
        title: 'پروژه اولیه',
        revision: 1,
      })
      .mockResolvedValueOnce({
        id: 'draft-1',
        title: 'پروژه اولیه',
        createdById: 'user-creator',
        updatedById: 'user-editor',
        revision: 2,
      });

    await service.updateOrderDraft(
      'draft-1',
      'user-editor',
      {
        currentStep: 3,
        expectedRevision: 1,
        payload: { currentStep: 3, orderNotes: 'توضیح ویرایش‌شده' },
      },
      { userId: 'user-editor', role: 'MANAGER' },
    );

    const updateCall = mockPrisma.woodOrderDraft.updateMany.mock.calls[0][0];
    expect(updateCall.where.revision).toBe(1);
    expect(updateCall.data.updatedById).toBe('user-editor');
    expect(updateCall.data.createdById).toBeUndefined();
    expect(updateCall.data.title).toBe('پروژه اولیه');
    expect(updateCall.data.revision).toEqual({ increment: 1 });
  });

  it('isolates emergency auto-save drafts per user and omits payload from list summaries', async () => {
    mockPrisma.woodOrderDraft.findMany
      .mockResolvedValueOnce([{ id: 'auto-u1', isAutoSave: true, createdById: 'user-1' }])
      .mockResolvedValueOnce([{ id: 'manual-1', isAutoSave: false, createdById: 'user-2' }]);

    const list = await service.listOrderDrafts('user-1', { scopeKey: 'new' }, { userId: 'user-1', role: 'MANAGER' });
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe('auto-u1');
    expect(list[1].id).toBe('manual-1');

    const autoQuery = mockPrisma.woodOrderDraft.findMany.mock.calls[0][0];
    expect(autoQuery.where).toEqual({
      isAutoSave: true,
      deletedAt: null,
      createdById: 'user-1',
      scopeKey: 'new',
    });
    expect(autoQuery.select.payload).toBeUndefined();

    // Another user's auto-save must not be accessible via getOrderDraftById or deleteOrderDraft
    mockPrisma.woodOrderDraft.findUnique.mockResolvedValue({
      id: 'auto-other',
      isAutoSave: true,
      deletedAt: null,
      createdById: 'user-2',
      payload: {},
    });
    await expect(service.getOrderDraftById('auto-other', 'user-1')).rejects.toThrow(NotFoundException);
    await expect(service.deleteOrderDraft('auto-other', 'user-1')).rejects.toThrow(NotFoundException);
  });

  it('soft-deletes manual draft for Undo and restores it cleanly', async () => {
    mockPrisma.woodOrderDraft.findUnique.mockResolvedValue({
      id: 'draft-99',
      isAutoSave: false,
      deletedAt: null,
      createdById: 'user-2',
    });
    mockPrisma.woodOrderDraft.update.mockResolvedValue({
      id: 'draft-99',
      title: 'پیش‌نویس ۹۹',
      deletedAt: null,
    });

    const res = await service.deleteOrderDraft('draft-99', 'user-1', { userId: 'user-1', role: 'MANAGER' });
    expect(res).toEqual({ deleted: true, id: 'draft-99' });
    expect(mockPrisma.woodOrderDraft.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'draft-99' },
        data: expect.objectContaining({ deletedAt: expect.any(Date), editingById: null, editingAt: null }),
      }),
    );

    const restored = await service.restoreOrderDraft('draft-99', 'user-1', { userId: 'user-1', role: 'MANAGER' });
    expect(restored.id).toBe('draft-99');
  });

  it('updates title and handoverNote via updateOrderDraftMeta without touching payload', async () => {
    mockPrisma.woodOrderDraft.findUnique
      .mockResolvedValueOnce({
        id: 'draft-meta',
        isAutoSave: false,
        deletedAt: null,
        createdById: 'user-1',
        title: 'نام قدیم',
        revision: 1,
      })
      .mockResolvedValueOnce({
        id: 'draft-meta',
        title: 'نام جدید پروژه',
        handoverNote: 'منتظر تایید رنگ توسط مشتری',
        revision: 2,
      });

    const updated = await service.updateOrderDraftMeta(
      'draft-meta',
      'user-2',
      {
        title: 'نام جدید پروژه',
        handoverNote: 'منتظر تایید رنگ توسط مشتری',
        expectedRevision: 1,
      },
      { userId: 'user-2', role: 'MANAGER' },
    );
    expect(updated.title).toBe('نام جدید پروژه');
    const updateArg = mockPrisma.woodOrderDraft.updateMany.mock.calls[0][0];
    expect(updateArg.where.revision).toBe(1);
    expect(updateArg.data.payload).toBeUndefined();
    expect(updateArg.data.updatedById).toBe('user-2');
    expect(updateArg.data.revision).toEqual({ increment: 1 });
  });

  it('duplicates a manual draft server-side with checklist and estimatedTotal preserved', async () => {
    mockPrisma.woodOrderDraft.findUnique.mockResolvedValue({
      id: 'draft-src',
      title: 'واحد ۱ برج',
      currentStep: 3,
      customerName: 'شرکت سازنده',
      customerPhone: '09120001122',
      projectTitle: 'پروژه برج',
      productType: 'CABINET',
      partsCount: 12,
      handoverNote: 'ارسال نقشه تاییدشده',
      estimatedTotal: 45000000,
      hasCustomerInfo: true,
      hasSpecsInfo: true,
      hasPricingInfo: true,
      isAutoSave: false,
      scopeKey: 'new',
      deletedAt: null,
      createdById: 'user-2',
      payload: { currentStep: 3, customUnits: [{ id: '1' }] },
    });
    mockPrisma.woodOrderDraft.create.mockResolvedValue({
      id: 'draft-copy',
      title: 'کپی از واحد ۱ برج',
      estimatedTotal: 45000000,
    });

    const copy = await service.duplicateOrderDraft('draft-src', 'user-2');
    expect(copy.title).toBe('کپی از واحد ۱ برج');
    expect(mockPrisma.woodOrderDraft.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'کپی از واحد ۱ برج',
          estimatedTotal: 45000000,
          hasCustomerInfo: true,
          hasSpecsInfo: true,
          hasPricingInfo: true,
          createdById: 'user-2',
        }),
      }),
    );
  });

  it('supports bulk delete & restore and enforces concurrent edit locks with 2-minute TTL and manager force override', async () => {
    mockPrisma.woodOrderDraft.findMany.mockResolvedValue([
      { id: 'd1', createdById: 'user-1' },
      { id: 'd2', createdById: 'user-1' },
    ]);
    mockPrisma.woodOrderDraft.updateMany.mockResolvedValue({ count: 2 });

    const bulkDel = await service.bulkDeleteOrderDrafts(['d1', 'd2'], 'user-1');
    expect(bulkDel).toEqual({ deletedIds: ['d1', 'd2'], deletedCount: 2 });

    const bulkRest = await service.bulkRestoreOrderDrafts(['d1', 'd2'], 'user-1');
    expect(bulkRest).toEqual({ restoredCount: 2 });

    // Fresh lock held by another user blocks non-forced lock (409) and allows manager force: true
    const freshDate = new Date(Date.now() - 30_000);
    const freshLockedRow = {
      id: 'd1',
      isAutoSave: false,
      createdById: 'user-other',
      deletedAt: null,
      editingById: 'user-other',
      editingAt: freshDate,
      editingBy: { id: 'user-other', username: 'sara', fullName: 'سارا کریمی', role: 'SALES' },
    };
    mockPrisma.woodOrderDraft.findUnique.mockResolvedValueOnce(freshLockedRow);
    await expect(
      service.lockOrderDraft('d1', 'user-me', { userId: 'user-me', role: 'ADMIN' }),
    ).rejects.toThrow(ConflictException);

    mockPrisma.woodOrderDraft.findUnique.mockResolvedValueOnce(freshLockedRow);
    mockPrisma.woodOrderDraft.update.mockResolvedValue({
      id: 'd1',
      editingById: 'user-me',
      editingAt: new Date(),
      editingBy: { id: 'user-me', username: 'ali', fullName: 'علی', role: 'ADMIN' },
    });
    const lockRes1 = await service.lockOrderDraft(
      'd1',
      'user-me',
      { userId: 'user-me', role: 'ADMIN' },
      { force: true },
    );
    expect(lockRes1.conflictEditor?.fullName).toBe('سارا کریمی');

    // Expired lock (> 2 minutes) can be acquired cleanly without conflict
    const staleDate = new Date(Date.now() - 5 * 60_000);
    mockPrisma.woodOrderDraft.findUnique
      .mockResolvedValueOnce({
        id: 'd1',
        isAutoSave: false,
        createdById: 'user-me',
        deletedAt: null,
        editingById: 'user-other',
        editingAt: staleDate,
        editingBy: { id: 'user-other', username: 'sara', fullName: 'سارا کریمی', role: 'SALES' },
      })
      .mockResolvedValueOnce({
        id: 'd1',
        isAutoSave: false,
        createdById: 'user-me',
        deletedAt: null,
        editingById: 'user-me',
        editingAt: new Date(),
        editingBy: { id: 'user-me', username: 'ali', fullName: 'علی', role: 'ADMIN' },
      });
    mockPrisma.woodOrderDraft.updateMany.mockResolvedValueOnce({ count: 1 });
    const lockRes2 = await service.lockOrderDraft('d1', 'user-me');
    expect(lockRes2.conflictEditor).toBeNull();
  });
});
