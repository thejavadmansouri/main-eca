import { randomUUID } from 'node:crypto';
import { CALIBRATION_KEYS, buildKardoSampleRow, initialWorkshopStandards } from '@warehouse-os/wood-engine';
import { PrismaService } from '../prisma/prisma.service';
import { StudioToolsService } from '../studio-agent/studio-tools.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { WoodIndustryService } from './wood-industry.service';

// Disposable PostgreSQL only. Run against a fresh cluster and discard it after the suite.
const enabled = process.env.KARDO_M1_ISOLATED === '1';
(enabled ? describe : describe.skip)('M1 PostgreSQL approval and order boundaries', () => {
  let db: PrismaService;
  let wood: WoodIndustryService;
  let tools: StudioToolsService;
  const actor = { userId: randomUUID(), role: 'ADMIN' };
  const key = randomUUID();
  const draft = {
    draftVersion: 2,
    workshopStandards: {
      ...initialWorkshopStandards(),
      sheetLimits: { default: { widthMm: 3660, heightMm: 1830, bendable: true,
        bendDirection: 'BOTH', allowedGrain: 'ANY', verificationStatus: 'WORKSHOP_VERIFIED' } },
      cncBedLimits: { cnc_main: { widthMm: 3000, heightMm: 1500, verificationStatus: 'WORKSHOP_VERIFIED' } },
      calibration: { standards: Object.fromEntries(CALIBRATION_KEYS.map(k => [k, {
        status: k === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
        verifiedBy: 'fixture', verifiedAt: '2026-12-15T21:00:00Z',
      }])) },
    },
    projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
    rows: [buildKardoSampleRow('KS10', 'm1-row')],
  };
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL!);
    if (url.hostname !== '127.0.0.1' || url.port !== '56284' || url.username !== 'kardo_m01' ||
        url.pathname !== '/postgres' || url.search) throw new Error('Expected isolated M1 cluster');
    db = new PrismaService();
    const events = { broadcast: jest.fn() } as any;
    wood = new WoodIndustryService(db, {} as any, events, new InventoryOperationService(db, events));
    tools = new StudioToolsService(db, wood, {} as any);
    await wood['ensureDefaultWorkstations']();
    await db.user.create({ data: {
      id: actor.userId, username: key, password: 'disabled', fullName: 'M1 test', role: 'ADMIN',
    } });
  }, 30000);
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { jest.restoreAllMocks(); });

  function makeDraft(createdByAgent = true) {
    return db.woodOrderDraft.create({ data: {
      title: 'M1', createdById: actor.userId, createdByAgent, isFreeEntry: true,
      customerName: 'M1 test', customerPhone: '09123456789',
      payload: JSON.parse(JSON.stringify({ studioDraft: draft })),
    } });
  }
  function convert(id: string, requestId = id) {
    return wood.convertOrderDraftToOrder(id, actor.userId, {
      expectedRevision: 1, idempotencyKey: requestId, allowExperimentalMaterials: true,
    } as any, actor);
  }
  it('rejects stale approval when another session saves after the read', async () => {
    const row = await makeDraft();
    const original = wood.computeDraftApprovalDigest.bind(wood);
    jest.spyOn(wood, 'computeDraftApprovalDigest').mockImplementationOnce(async (...args) => {
      const digest = await original(...args);
      await db.woodOrderDraft.update({ where: { id: row.id }, data: { revision: { increment: 1 } } });
      return digest;
    });
    await expect(tools.managerApproveDraft(row.id, actor, undefined, 1)).rejects.toMatchObject({ status: 409 });
    expect((await db.woodOrderDraft.findUniqueOrThrow({ where: { id: row.id } })).approvalStatus).toBe('DRAFT');
    await expect(tools.managerApproveDraft(row.id, actor, undefined, 1)).rejects.toMatchObject({ status: 409 });
  }, 30000);

  it('accepts one client response and revokes the link when reopened', async () => {
    const row = await makeDraft();
    const link = await tools.createApprovalLink(row.id, actor, { expectedRevision: 1 });
    const token = link.approvalUrl.split('/').pop()!;
    const answer = () => tools.respondPublicApproval(token, { name: 'tester', decision: 'approve' });
    const results = await Promise.allSettled([answer(), answer()]);
    expect(results.filter(x => x.status === 'fulfilled')).toHaveLength(1);
    await tools.reopenDraftApproval(row.id, actor, undefined, 1);
    await expect(answer()).rejects.toMatchObject({ status: 404 });
  }, 30000);

  it('invalidates a pending client token in the same edit that advances the revision', async () => {
    const row = await makeDraft();
    const link = await tools.createApprovalLink(row.id, actor, { expectedRevision: 1 });
    await wood.updateOrderDraft(row.id, actor.userId, {
      expectedRevision: 1, title: 'updated', isFreeEntry: true,
      payload: { studioDraft: { ...draft, projectTitle: 'updated' } },
    } as any, actor);
    const saved = await db.woodOrderDraft.findUniqueOrThrow({ where: { id: row.id } });
    expect(saved).toMatchObject({ revision: 2, approvalStatus: 'DRAFT', approvalTokenHash: null });
    await expect(tools.respondPublicApproval(link.approvalUrl.split('/').pop()!, {
      name: 'tester', decision: 'approve',
    })).rejects.toMatchObject({ status: 404 });
  }, 30000);

  it('rejects missing manager approval and an altered engineering plan', async () => {
    const row = await makeDraft();
    await expect(convert(row.id)).rejects.toMatchObject({ status: 409 });
    await tools.managerApproveDraft(row.id, actor, undefined, 1);
    const changed = { ...draft, rows: [{ ...draft.rows[0], quantity: 2 }] };
    await db.woodOrderDraft.update({ where: { id: row.id }, data: {
      payload: JSON.parse(JSON.stringify({ studioDraft: changed })),
    } });
    await expect(convert(row.id)).rejects.toMatchObject({ status: 409 });
    expect(await db.productionOrder.count({ where: { sourceDraftId: row.id } })).toBe(0);
  }, 30000);

  it('serializes simultaneous submits and refuses replay across drafts', async () => {
    const row = await makeDraft();
    await tools.managerApproveDraft(row.id, actor, undefined, 1);
    const both = await Promise.all([convert(row.id), convert(row.id)]);
    expect(both[0].orderId).toBe(both[1].orderId);
    expect(both.filter(r => r.idempotentReplay)).toHaveLength(1);
    expect(await db.productionOrder.count({ where: { sourceDraftId: row.id } })).toBe(1);
    const other = await makeDraft(false);
    await expect(convert(other.id, row.id)).rejects.toMatchObject({ status: 409 });
  }, 60000);

  it('rolls stock and its log back together, and records one log on success', async () => {
    const warehouse = await db.warehouse.create({ data: { name: key, code: key } });
    const type = await db.locationType.create({ data: { name: key, warehouseId: warehouse.id, depth: 1 } });
    const location = await db.location.create({ data: {
      code: key, name: key, barcode: key, typeId: type.id, depth: 1, path: key,
    } });
    const product = await db.product.create({ data: { name: key, sku: key } });
    const stock = new InventoryOperationService(db, { broadcast: jest.fn() } as any);
    const where = { productId: product.id, locationId: location.id };
    const receipt = { ...where, quantity: 2, userId: actor.userId, type: 'IN' };
    await expect(db.$transaction(async tx => {
      await stock.execute(receipt, tx);
      throw new Error('rollback receipt');
    })).rejects.toThrow('rollback receipt');
    expect(await db.inventoryLog.count({ where })).toBe(0);
    expect(await db.inventory.count({ where })).toBe(0);
    await db.$transaction(tx => stock.execute(receipt, tx));
    expect(await db.inventoryLog.count({ where })).toBe(1);
    expect((await db.inventory.findFirstOrThrow({ where })).quantity).toBe(2);
  }, 30000);

  it('rolls back an actual order insert if the final draft transition fails', async () => {
    const row = await makeDraft(false);
    const create = wood.createWoodProductionOrderInTx.bind(wood);
    jest.spyOn(wood, 'createWoodProductionOrderInTx').mockImplementationOnce(async (...args) => {
      await create(...args);
      throw new Error('M1 rollback probe');
    });
    await expect(convert(row.id)).rejects.toThrow('M1 rollback probe');
    expect(await db.productionOrder.count({ where: { sourceDraftId: row.id } })).toBe(0);
    expect((await db.woodOrderDraft.findUniqueOrThrow({ where: { id: row.id } })).convertedOrderId).toBeNull();
  }, 60000);
});
