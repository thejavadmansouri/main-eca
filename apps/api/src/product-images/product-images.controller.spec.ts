import { NotFoundException, StreamableFile } from '@nestjs/common';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { ProductImagesController } from './product-images.controller';
import { ProductImagesService } from './product-images.service';

describe('ProductImagesController & Service (#67, #76, #77)', () => {
  it('uses req.user.userId for audit attribution (#76)', async () => {
    const mockService = {
      bulkApprove: jest.fn().mockResolvedValue({ approved: 1 }),
      bulkReject: jest.fn().mockResolvedValue({ rejected: 1 }),
      approveCandidate: jest.fn().mockResolvedValue({ ok: true }),
      rejectCandidate: jest.fn().mockResolvedValue(undefined),
    } as unknown as ProductImagesService;

    const controller = new ProductImagesController(mockService);
    const req = { user: { userId: 'u-jwt-123' } } as any;

    await controller.bulkApprove({ candidateIds: ['c1'] }, req);
    expect(mockService.bulkApprove).toHaveBeenCalledWith(['c1'], 'u-jwt-123');

    await controller.bulkReject({ candidateIds: ['c1'], reason: 'bad' }, req);
    expect(mockService.bulkReject).toHaveBeenCalledWith(
      ['c1'],
      'u-jwt-123',
      'bad',
    );

    await controller.approve('c1', req);
    expect(mockService.approveCandidate).toHaveBeenCalledWith('c1', 'u-jwt-123');

    await controller.reject('c1', { reason: 'no' }, req);
    expect(mockService.rejectCandidate).toHaveBeenCalledWith(
      'c1',
      'u-jwt-123',
      'no',
    );
  });

  it('serveFile validates storage root OS-agnostically and returns StreamableFile (#67)', async () => {
    const dir = resolve(process.cwd(), 'storage', 'staging', '__test__');
    const file = resolve(dir, 'sample.png');
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, Buffer.from([137, 80, 78, 71]));

    try {
      const controller = new ProductImagesController({} as any);
      const res = { setHeader: jest.fn() } as any;

      const streamable = await controller.serveFile(res, {
        params: { 0: 'storage/staging/__test__/sample.png' },
      } as any);
      expect(streamable).toBeInstanceOf(StreamableFile);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/png');

      // Drain/close the ReadStream before deleting the temp file
      const stream = streamable.getStream();
      await new Promise<void>((resolveStream, rejectStream) => {
        stream.on('data', () => undefined);
        stream.on('end', () => resolveStream());
        stream.on('error', rejectStream);
      });

      await expect(
        controller.serveFile(res, {
          params: { 0: '../../package.json' },
        } as any),
      ).rejects.toBeInstanceOf(NotFoundException);
    } finally {
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('listCandidates with filter=NO_IMAGE_FOUND uses valid product.assets relation (#77)', async () => {
    const prisma = {
      productImageCandidate: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const svc = new ProductImagesService(
      prisma as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await svc.listCandidates({ filter: 'NO_IMAGE_FOUND', brandId: 'b-1' });
    expect(prisma.productImageCandidate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          product: {
            assets: { none: { type: 'PRODUCT_IMAGE' } },
            brandId: 'b-1',
          },
        },
      }),
    );
  });
});
