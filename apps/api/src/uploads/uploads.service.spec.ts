import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Express } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import { ImagePipeline } from '../common/image-pipeline';
import { ProductImagesService } from '../product-images/product-images.service';
import { UploadsService } from './uploads.service';

/** Minimal valid JPEG header (FF D8 FF) padded to the 12-byte sniff minimum. */
const jpegMagic = Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

/** یک JPEG واقعی — برای مسیرهایی که باید از مرحله‌ی sharp هم رد شوند. */
let realJpeg: Buffer;

function makeFile(
  over: Partial<Express.Multer.File> = {},
): Express.Multer.File {
  return {
    buffer: realJpeg ?? jpegMagic,
    size: (realJpeg ?? jpegMagic).length,
    mimetype: 'image/jpeg',
    ...over,
  } as unknown as Express.Multer.File;
}

describe('UploadsService', () => {
  let service: UploadsService;
  const createdPaths: string[] = [];
  const prisma: any = {
    pendingOperation: { findUnique: jest.fn() },
    product: { findUnique: jest.fn() },
    inventoryLog: { findUnique: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn(), count: jest.fn() },
    employee: { findUnique: jest.fn(), update: jest.fn(), count: jest.fn() },
    employeeLeave: { findFirst: jest.fn() },
    asset: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(async (fn: (tx: any) => Promise<any>) => fn(prisma)),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      // ImagePipeline is provided for real, not mocked: the size/MIME/magic-byte
      // rules these tests assert now live inside it, so a stub would make them
      // pass without exercising any validation.
      providers: [
        UploadsService,
        ImagePipeline,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ProductImagesService,
          useValue: { promoteInventoryPhotos: jest.fn().mockResolvedValue({ promoted: 0, assetIds: [], published: false }) },
        },
      ],
    }).compile();
    service = module.get<UploadsService>(UploadsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('uploadPendingOperationPhoto validation', () => {
    const id = '11111111-1111-4111-8111-111111111111';

    beforeAll(async () => {
      // از آنجا که اعتبارسنجیِ sharp حالا قبل از جستجوی عملیات اجرا می‌شود،
      // تستِ «عملیات پیدا نشد» به یک تصویرِ واقعاً قابل‌پردازش نیاز دارد.
      realJpeg = await sharp({
        create: {
          width: 4,
          height: 4,
          channels: 3,
          background: { r: 255, g: 0, b: 0 },
        },
      })
        .jpeg()
        .toBuffer();
    });

    it('rejects a missing file', async () => {
      await expect(
        service.uploadPendingOperationPhoto(id, undefined as never),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an oversized file', async () => {
      await expect(
        service.uploadPendingOperationPhoto(
          id,
          makeFile({ size: 99 * 1024 * 1024 }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a disallowed MIME type', async () => {
      await expect(
        service.uploadPendingOperationPhoto(
          id,
          makeFile({ mimetype: 'image/gif' }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a JPEG MIME whose magic bytes are not an image', async () => {
      await expect(
        service.uploadPendingOperationPhoto(
          id,
          makeFile({ buffer: Buffer.alloc(12) }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects when the pending operation does not exist (not yet synced)', async () => {
      prisma.pendingOperation.findUnique.mockResolvedValue(null);
      await expect(
        service.uploadPendingOperationPhoto(id, makeFile()),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.asset.create).not.toHaveBeenCalled();
    });
  });

  describe('DB existence check & path traversal protection (#80)', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('uploadProductImage پیش از پردازش تصویر و نوشتن روی دیسک، وجود کالا در DB را بررسی می‌کند (#80)', async () => {
      const processSpy = jest.spyOn(ImagePipeline.prototype, 'process');
      prisma.product.findUnique.mockResolvedValue(null);

      await expect(
        service.uploadProductImage('11111111-1111-4111-8111-111111111111', makeFile()),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(processSpy).not.toHaveBeenCalled();
      expect(prisma.asset.create).not.toHaveBeenCalled();
    });

    it('uploadInventoryLogImage پیش از پردازش تصویر و نوشتن روی دیسک، وجود رکورد کاردکس را بررسی می‌کند (#80)', async () => {
      const processSpy = jest.spyOn(ImagePipeline.prototype, 'process');
      prisma.inventoryLog.findUnique.mockResolvedValue(null);

      await expect(
        service.uploadInventoryLogImage('11111111-1111-4111-8111-111111111111', makeFile()),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(processSpy).not.toHaveBeenCalled();
      expect(prisma.asset.create).not.toHaveBeenCalled();
    });

    it('getAssetFile مسیرهای خروج از پوشه storage (path traversal) را با BadRequestException رد می‌کند (#80)', async () => {
      prisma.asset.findUnique.mockResolvedValue({
        path: '/storage/../../etc/passwd',
        thumbnailPath: null,
        mimeType: 'image/jpeg',
      });

      await expect(
        service.getAssetFile('11111111-1111-4111-8111-111111111111', 'full'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('Profile avatar upload & delete', () => {
    let realPng: Buffer;

    beforeAll(async () => {
      realPng = await sharp({
        create: {
          width: 16,
          height: 16,
          channels: 4,
          background: { r: 10, g: 120, b: 220, alpha: 0.5 },
        },
      })
        .png()
        .toBuffer();
    });

    afterEach(() => {
      for (const p of createdPaths.splice(0)) {
        try {
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {}
      }
    });

    it('uploadUserAvatar تصویر PNG را پردازش کرده و هر دو رکورد User و Employee را همگام می‌کند', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-1',
        avatarAssetId: null,
        employee: { id: 'e-1', avatarAssetId: null },
      });
      prisma.asset.create.mockImplementation(async ({ data }: any) => {
        createdPaths.push(
          path.join(process.cwd(), data.path.replace(/^\//, '')),
          path.join(process.cwd(), data.thumbnailPath.replace(/^\//, '')),
        );
        return { id: 'asset-avatar-1', ...data };
      });

      const res = await service.uploadUserAvatar(
        'u-1',
        makeFile({ buffer: realPng, size: realPng.length, mimetype: 'image/png' }),
      );

      expect(res).toEqual({ avatarAssetId: 'asset-avatar-1' });
      expect(prisma.asset.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            mimeType: 'image/jpeg',
            path: expect.stringMatching(/^\/storage\/avatars\/user-u-1-/),
          }),
        }),
      );
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u-1' },
        data: { avatarAssetId: 'asset-avatar-1' },
      });
      expect(prisma.employee.update).toHaveBeenCalledWith({
        where: { id: 'e-1' },
        data: { avatarAssetId: 'asset-avatar-1' },
      });
    });

    it('uploadUserAvatar فایل نامعتبر (SVG/متن) و فایل حجیم را رد می‌کند', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-1',
        avatarAssetId: null,
        employee: null,
      });

      const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
      await expect(
        service.uploadUserAvatar(
          'u-1',
          makeFile({ buffer: svgBuf, size: svgBuf.length, mimetype: 'image/svg+xml' }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.uploadUserAvatar(
          'u-1',
          makeFile({ buffer: realPng, size: 6 * 1024 * 1024, mimetype: 'image/png' }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('uploadEmployeeAvatar و deleteEmployeeAvatar هر دو رکورد Employee و User را به‌روز کرده و Asset قدیمی بی‌استفاده را پاک می‌کنند', async () => {
      prisma.employee.findUnique
        .mockResolvedValueOnce({
          id: 'e-1',
          userId: 'u-1',
          avatarAssetId: 'old-asset',
          user: { avatarAssetId: 'old-asset' },
        })
        .mockResolvedValueOnce({
          id: 'e-1',
          userId: 'u-1',
          avatarAssetId: 'new-asset',
          user: { avatarAssetId: 'new-asset' },
        });
      prisma.asset.create.mockImplementation(async ({ data }: any) => {
        createdPaths.push(
          path.join(process.cwd(), data.path.replace(/^\//, '')),
          path.join(process.cwd(), data.thumbnailPath.replace(/^\//, '')),
        );
        return { id: 'new-asset', ...data };
      });
      prisma.user.count.mockResolvedValue(0);
      prisma.employee.count.mockResolvedValue(0);
      prisma.asset.findUnique.mockResolvedValue({
        id: 'old-asset',
        path: '/storage/avatars/nonexistent-old.jpg',
        thumbnailPath: '/storage/avatars/nonexistent-old.thumb.jpg',
      });

      const uploaded = await service.uploadEmployeeAvatar('e-1', makeFile());
      expect(uploaded).toEqual({ id: 'e-1', avatarAssetId: 'new-asset' });
      expect(prisma.asset.deleteMany).toHaveBeenCalledWith({ where: { id: 'old-asset' } });

      const deleted = await service.deleteEmployeeAvatar('e-1');
      expect(deleted).toEqual({ id: 'e-1', avatarAssetId: null });
      expect(prisma.employee.update).toHaveBeenCalledWith({
        where: { id: 'e-1' },
        data: { avatarAssetId: null },
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u-1' },
        data: { avatarAssetId: null },
      });
      expect(prisma.asset.deleteMany).toHaveBeenCalledWith({ where: { id: 'new-asset' } });
    });
  });

  describe('Phase 1 Horizontal ACL on getAssetFile (medical certs & workshop QC)', () => {
    const assetId = '22222222-2222-4222-8222-222222222222';
    const leaveCertFile = path.join(
      process.cwd(),
      'storage',
      'hr-leave-certs',
      'test-acl-leave.jpg',
    );
    const qcFile = path.join(
      process.cwd(),
      'storage',
      'workshop-qc',
      'test-acl-qc.jpg',
    );

    beforeEach(() => {
      fs.writeFileSync(leaveCertFile, Buffer.from('jpeg-stub'));
      fs.writeFileSync(qcFile, Buffer.from('jpeg-stub'));
    });

    afterEach(() => {
      for (const f of [leaveCertFile, qcFile]) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {}
      }
    });

    it('blocks unrelated STAFF and SALES from reading another employee leave medical cert (403)', async () => {
      prisma.asset.findUnique.mockResolvedValue({
        id: assetId,
        path: '/storage/hr-leave-certs/test-acl-leave.jpg',
        thumbnailPath: null,
        mimeType: 'image/jpeg',
        type: 'OTHER',
        uploadedByUserId: 'u-owner',
      });
      prisma.employeeLeave.findFirst.mockResolvedValue(null);

      await expect(
        service.getAssetFile(assetId, 'full', {
          userId: 'u-other-staff',
          role: 'STAFF',
          permissions: [],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        service.getAssetFile(assetId, 'full', {
          userId: 'u-sales',
          role: 'SALES',
          permissions: [],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows uploader, leave owner, hr:view, and ADMIN to read leave medical cert with isSensitive=true', async () => {
      prisma.asset.findUnique.mockResolvedValue({
        id: assetId,
        path: '/storage/hr-leave-certs/test-acl-leave.jpg',
        thumbnailPath: null,
        mimeType: 'image/jpeg',
        type: 'OTHER',
        uploadedByUserId: 'u-owner',
      });

      const byOwner = await service.getAssetFile(assetId, 'full', {
        userId: 'u-owner',
        role: 'STAFF',
        permissions: [],
      });
      expect(byOwner.isSensitive).toBe(true);

      const byHr = await service.getAssetFile(assetId, 'full', {
        userId: 'u-hr',
        role: 'STAFF',
        permissions: ['hr:view'],
      });
      expect(byHr.isSensitive).toBe(true);

      const byAdmin = await service.getAssetFile(assetId, 'full', {
        userId: 'u-admin',
        role: 'ADMIN',
        permissions: [],
      });
      expect(byAdmin.isSensitive).toBe(true);

      // مالک قدیمی بدون uploadedByUserId از طریق EmployeeLeave مجاز است
      prisma.asset.findUnique.mockResolvedValueOnce({
        id: assetId,
        path: '/storage/hr-leave-certs/test-acl-leave.jpg',
        thumbnailPath: null,
        mimeType: 'image/jpeg',
        type: 'OTHER',
        uploadedByUserId: null,
      });
      prisma.employeeLeave.findFirst.mockResolvedValueOnce({ id: 'leave-1' });
      const byLegacyOwner = await service.getAssetFile(assetId, 'full', {
        userId: 'u-legacy',
        role: 'STAFF',
        permissions: [],
      });
      expect(byLegacyOwner.isSensitive).toBe(true);
    });

    it('blocks SALES without workshop permission from workshop QC images, but allows STAFF/MANAGER', async () => {
      prisma.asset.findUnique.mockResolvedValue({
        id: assetId,
        path: '/storage/workshop-qc/test-acl-qc.jpg',
        thumbnailPath: null,
        mimeType: 'image/jpeg',
        type: 'DAMAGE_IMAGE',
        uploadedByUserId: 'u-worker',
      });

      await expect(
        service.getAssetFile(assetId, 'full', {
          userId: 'u-sales',
          role: 'SALES',
          permissions: [],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const byStaff = await service.getAssetFile(assetId, 'full', {
        userId: 'u-worker-2',
        role: 'STAFF',
        permissions: [],
      });
      expect(byStaff.isSensitive).toBe(false);
    });
  });

  describe('STAB-05: setProductImageFromAsset blocks confidential HR_LEAVE_CERT and WORKSHOP_QC assets', () => {
    const productId = '33333333-3333-4333-8333-333333333333';
    const assetId = '44444444-4444-4444-8444-444444444444';
    const leaveCertFile = path.join(
      process.cwd(),
      'storage',
      'hr-leave-certs',
      'stab05-leave.jpg',
    );
    const qcFile = path.join(
      process.cwd(),
      'storage',
      'workshop-qc',
      'stab05-qc.jpg',
    );
    const invPhotoFile = path.join(
      process.cwd(),
      'storage',
      'inventory-photos',
      'stab05-inv.jpg',
    );

    beforeEach(() => {
      fs.writeFileSync(leaveCertFile, Buffer.from('hr-secret'));
      fs.writeFileSync(qcFile, Buffer.from('qc-secret'));
      fs.writeFileSync(invPhotoFile, realJpeg ?? jpegMagic);
    });

    afterEach(() => {
      for (const f of [leaveCertFile, qcFile, invPhotoFile, ...createdPaths.splice(0)]) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {}
      }
    });

    it('rejects HR_LEAVE_CERT, WORKSHOP_QC, OTHER, DAMAGE_IMAGE, and path-traversal attempts without writing to storage/products/', async () => {
      const productsDir = path.join(process.cwd(), 'storage', 'products');
      const beforeFiles = new Set(fs.readdirSync(productsDir));

      prisma.product.findUnique.mockResolvedValue({ id: productId });

      const blockedAssets = [
        {
          id: assetId,
          type: 'HR_LEAVE_CERT',
          path: '/storage/hr-leave-certs/stab05-leave.jpg',
          thumbnailPath: null,
        },
        {
          id: assetId,
          type: 'WORKSHOP_QC',
          path: '/storage/workshop-qc/stab05-qc.jpg',
          thumbnailPath: null,
        },
        {
          id: assetId,
          type: 'OTHER',
          path: '/storage/hr-leave-certs/stab05-leave.jpg',
          thumbnailPath: null,
        },
        {
          id: assetId,
          type: 'DAMAGE_IMAGE',
          path: '/storage/workshop-qc/stab05-qc.jpg',
          thumbnailPath: null,
        },
        // Path traversal disguised under /storage/inventory-photos/
        {
          id: assetId,
          type: 'INVENTORY_IMAGE',
          path: '/storage/inventory-photos/../hr-leave-certs/stab05-leave.jpg',
          thumbnailPath: null,
        },
        // Thumbnail pointing outside allowed public-source directories
        {
          id: assetId,
          type: 'INVENTORY_IMAGE',
          path: '/storage/inventory-photos/stab05-inv.jpg',
          thumbnailPath: '/storage/hr-leave-certs/stab05-leave.jpg',
        },
      ];

      for (const asset of blockedAssets) {
        prisma.asset.findUnique.mockResolvedValueOnce(asset);
        await expect(
          service.setProductImageFromAsset(productId, assetId),
        ).rejects.toThrow(/Forbidden|BadRequest|غیرمجاز|نامعتبر|فقط تصاویر مجاز/);
      }

      const afterFiles = fs.readdirSync(productsDir);
      expect(afterFiles.filter((f) => !beforeFiles.has(f))).toEqual([]);
      expect(prisma.asset.create).not.toHaveBeenCalled();
    });

    it('still allows legitimate INVENTORY_IMAGE promotion into storage/products/', async () => {
      prisma.product.findUnique.mockResolvedValueOnce({ id: productId });
      prisma.asset.findUnique.mockResolvedValueOnce({
        id: assetId,
        type: 'INVENTORY_IMAGE',
        path: '/storage/inventory-photos/stab05-inv.jpg',
        thumbnailPath: null,
        mimeType: 'image/jpeg',
        width: 4,
        height: 4,
      });
      prisma.asset.updateMany = jest.fn().mockResolvedValueOnce({ count: 0 });
      prisma.asset.create.mockImplementationOnce(async ({ data }: any) => {
        createdPaths.push(
          path.join(process.cwd(), data.path.replace(/^\//, '')),
          path.join(process.cwd(), data.thumbnailPath.replace(/^\//, '')),
        );
        return { id: 'promoted-1', ...data };
      });

      const created = await service.setProductImageFromAsset(productId, assetId);
      expect(created.id).toBe('promoted-1');
      expect(created.type).toBe('PRODUCT_IMAGE');
      expect(created.path).toMatch(/^\/storage\/products\//);
    });
  });
});
