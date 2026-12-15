import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import type { Express } from 'express';
import type { Response } from 'express';
import { createReadStream } from 'fs';

import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';

import { UploadsService } from './uploads.service';

@Controller('uploads')
export class UploadsController {
  constructor(private uploadsService: UploadsService) {}

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('product/:id/image')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadProductImage(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.uploadsService.uploadProductImage(id, file);
  }

  /**
   * عکسِ گرفته‌شده در کاردکس را «تصویر محصول» می‌کند — بک‌اند یک کپیِ
   * مستقل زیر پوشه‌ی عمومی /storage/products می‌سازد و عکسِ قبلی را عزل می‌کند.
   */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('product/:productId/from-asset/:assetId')
  async setProductImageFromAsset(
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ) {
    return this.uploadsService.setProductImageFromAsset(productId, assetId);
  }

  /**
   * عکس پروندهٔ دستگاه/ماشین‌آلات (گالری + عکسِ لحظهٔ سرویس).
   * STAFF هم می‌تواند عکس بگیرد (اپ سرویس دستگاه).
   */
  @Roles(Role.STAFF, Role.MANAGER, Role.ADMIN)
  @Post('machine/:id/image')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadMachineImage(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.uploadsService.uploadMachineImage(id, file);
  }

  /**
   * عکس پروندهٔ ابزار/تجهیزات (گوشی کارگاه، فرم ثبت ابزار و…).
   * STAFF هم می‌تواند عکس بگیرد؛ حذف/ویرایش فقط در پرونده با نقش مدیر.
   */
  @Roles(Role.STAFF, Role.MANAGER, Role.ADMIN)
  @Post('tool/:id/image')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadToolImage(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.uploadsService.uploadToolImage(id, file);
  }

  @Roles(Role.STAFF, Role.MANAGER, Role.ADMIN)
  @Post('workshop-qc/image')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadWorkshopQcImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    return this.uploadsService.uploadWorkshopQcImage(file, req.user?.userId);
  }

  @Roles(Role.STAFF, Role.MANAGER, Role.ADMIN, Role.SALES)
  @Post('hr-leave-cert/image')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadHrLeaveCertImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    return this.uploadsService.uploadHrLeaveCertImage(file, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post('inventory-log/:id/image')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadInventoryLogImage(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.uploadsService.uploadInventoryLogImage(id, file);
  }

  /** Worker uploads the (compressed) photo for an offline-captured operation. */
  @Roles(Role.STAFF, Role.MANAGER, Role.ADMIN)
  @Post('pending-operation/:clientRequestId/photo')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadPendingOperationPhoto(
    @Param('clientRequestId', new ParseUUIDPipe()) clientRequestId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.uploadsService.uploadPendingOperationPhoto(
      clientRequestId,
      file,
    );
  }

  /**
   * عکس هنگام چیدن — کارگر موقع گذاشتن جنس روی قفسه می‌گیرد.
   * فشرده + واترمارک فروشگاه → PRODUCT_IMAGE برای سایت/ترب/دیجیکالا.
   */
  @Roles(Role.STAFF, Role.MANAGER, Role.ADMIN)
  @Post('work-task-item/:itemId/photo')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async uploadWorkTaskItemPhoto(
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.uploadsService.uploadWorkTaskItemPhoto(itemId, file);
  }

  /**
   * Authenticated photo retrieval (review + «کارهای من» روی اپ).
   * Role-gated (unlike the public /storage static mount); pass ?variant=thumb
   * for the list thumbnail. STAFF needs this to see photos they captured.
   */
  @Roles(Role.STAFF, Role.MANAGER, Role.ADMIN, Role.SALES)
  @Get('photo/:assetId')
  async getPhoto(
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Query('variant') variant: string | undefined,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const v = variant === 'thumb' ? 'thumb' : 'full';
    const { absolute, mimeType, isSensitive } =
      await this.uploadsService.getAssetFile(assetId, v, req.user);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Cache-Control',
      isSensitive ? 'private, no-store' : 'private, max-age=3600',
    );
    return new StreamableFile(createReadStream(absolute));
  }
}
