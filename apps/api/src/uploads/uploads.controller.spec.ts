import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

describe('UploadsController (#80)', () => {
  let app: INestApplication;
  let controller: UploadsController;
  const uploadsService = {
    uploadProductImage: jest.fn(),
    uploadInventoryLogImage: jest.fn(),
    setProductImageFromAsset: jest.fn(),
    getAssetFile: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UploadsController],
      providers: [{ provide: UploadsService, useValue: uploadsService }],
    }).compile();

    controller = module.get<UploadsController>(UploadsController);
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('ParseUUIDPipe مسیرهای traversal و شناسه غیر-UUID را روی product و inventory-log رد می‌کند (#80)', async () => {
    await request(app.getHttpServer())
      .post('/uploads/product/..%2F..%2Fetc%2Fpasswd/image')
      .attach('file', Buffer.from('x'), 'test.jpg')
      .expect(400);

    await request(app.getHttpServer())
      .post('/uploads/inventory-log/not-a-uuid/image')
      .attach('file', Buffer.from('x'), 'test.jpg')
      .expect(400);

    await request(app.getHttpServer())
      .post('/uploads/product/bad-id/from-asset/11111111-1111-4111-8111-111111111111')
      .expect(400);

    await request(app.getHttpServer())
      .get('/uploads/photo/..%2Fsecret')
      .expect(400);

    expect(uploadsService.uploadProductImage).not.toHaveBeenCalled();
    expect(uploadsService.uploadInventoryLogImage).not.toHaveBeenCalled();
    expect(uploadsService.setProductImageFromAsset).not.toHaveBeenCalled();
    expect(uploadsService.getAssetFile).not.toHaveBeenCalled();
  });
});
