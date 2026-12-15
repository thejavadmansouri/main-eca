import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

import { PrismaService } from '../prisma/prisma.service';
import { UpdateBackupConfigDto } from './dto/update-backup-config.dto';

const run = promisify(execFile);

const SINGLETON = 'singleton';

/**
 * پارامترهایی که libpq می‌فهمد. بقیه (مثل `schema` که مخصوص Prisma است)
 * باید حذف شوند، وگرنه pg_dump با «invalid URI query parameter» رد می‌کند.
 */
const LIBPQ_PARAMS = new Set([
  'sslmode',
  'sslcert',
  'sslkey',
  'sslrootcert',
  'connect_timeout',
  'application_name',
  'options',
]);

/**
 * Prisma برای ستون‌های BigInt مقدار BigInt جاوااسکریپت می‌دهد و JSON.stringify
 * آن را سریالایز نمی‌کند — پاسخ با «Do not know how to serialize a BigInt»
 * می‌ترکد در حالی که خود بک‌آپ موفق بوده. حجم‌ها به number تبدیل می‌شوند.
 */
function serializeRun<
  T extends { sizeBytes?: bigint | null; storageBytes?: bigint | null } | null,
>(row: T) {
  if (!row) return row;
  return {
    ...row,
    sizeBytes: row.sizeBytes == null ? null : Number(row.sizeBytes),
    storageBytes: row.storageBytes == null ? null : Number(row.storageBytes),
  };
}

/** حذف رمز از هر متنی پیش از رفتن به کلاینت یا لاگ. */
function redactSecrets(text: string): string {
  return text.replace(/(postgres(?:ql)?:\/\/[^:@\s]+:)[^@\s]+@/gi, '$1***@');
}

/**
 * مسیر pg_dump/pg_restore.
 *
 * روی ویندوز `pg_dump` تقریباً هیچ‌وقت روی PATH نیست — و وقتی نیست، هر بک‌آپ
 * (دستی، روی-بستن، زمان‌بندی‌شده) با `spawn pg_dump ENOENT` می‌میرد و هیچ سند
 * موفقی هرگز ثبت نمی‌شود؛ یعنی مشتری فکر می‌کند بک‌آپ می‌گیرد در حالی که هرگز
 * نگرفته. پس به‌جای اعتماد به PATH:
 *
 *   ۱. اگر env (مثل نصبِ بسته‌ای first-run.ps1) مسیر داده، همان.
 *   ۲. وگرنه نصب‌های استانداردِ ویندوزی PostgreSQL پیمایش می‌شود — بالاترین
 *      نسخهٔ یافت‌شده برنده است (psql و pg_dump از یک نسخه باید باشند).
 *   ۳. آخرین حرف همان 'pg_dump' است تا روی مک/لینوکس PATH کار کند.
 */
function findPgBinary(name: 'pg_dump' | 'pg_restore'): string {
  const envKey = name === 'pg_dump' ? 'PG_DUMP_PATH' : 'PG_RESTORE_PATH';
  if (process.env[envKey]) return process.env[envKey];
  if (process.platform !== 'win32') return name;

  const roots = [
    'C:\\Program Files\\PostgreSQL',
    'C:\\Program Files (x86)\\PostgreSQL',
  ];
  for (const root of roots) {
    let versions: string[] = [];
    try {
      versions = fsSync
        .readdirSync(root)
        .filter((d) => /^\d+(\.\d+)?$/.test(d))
        .sort()
        .reverse();
    } catch {
      continue; // پوشهٔ نصب نیست — مسیرِ بعدی
    }
    for (const v of versions) {
      const candidate = path.join(root, v, 'bin', name + '.exe');
      if (fsSync.existsSync(candidate)) return candidate;
    }
  }
  return name; // آخرین حرف: PATH — اگر نیست، خطای ENOENT صادق می‌آید
}

const PG_DUMP = findPgBinary('pg_dump');
const PG_RESTORE = findPgBinary('pg_restore');
const TAR_BIN =
  process.platform === 'win32' &&
  fsSync.existsSync('C:\\Windows\\System32\\tar.exe')
    ? 'C:\\Windows\\System32\\tar.exe'
    : 'tar';

const STORAGE_DIRS = ['storage', 'storage-private'] as const;
const STORAGE_DIR_SET = new Set<string>(STORAGE_DIRS);
const TAR_VERBOSE_RE = /^([\-dlhbcps])([rwxstST\-]{9}[+@.]?)\s+/;
const TAR_GNU_ENTRY_RE =
  /^[\-dlhbcps][rwxstST\-]{9}[+@.]?\s+.*?\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(?::\d{2})?\s+(.+)$/;
const TAR_BSD_ENTRY_RE =
  /^[\-dlhbcps][rwxstST\-]{9}[+@.]?\s+.*?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+(?:\d{2}:\d{2}|\d{4})\s+(.+)$/i;

export interface StorageArchiveCheck {
  ok: boolean;
  dirs: string[];
  entries: number;
  reason?: string;
}

export interface CreateBackupOptions {
  skipPrune?: boolean;
  forceIncludeStorage?: boolean;
  protectFiles?: string[];
}

/**
 * الگوی نامِ فایل بک‌آپ — همان چیزی که `createBackup` می‌سازد.
 *
 * عمداً سخت‌گیرانه: این تنها چیزی است که میان اندپوینتِ دانلود/بازیابی و
 * خواندنِ فایلِ دلخواه از سرور ایستاده. جداکننده‌ی مسیر و نقطه‌ی متوالی اصلاً
 * در این الگو جا نمی‌شوند.
 */
const BACKUP_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*\.dump$/;

@Injectable()
export class BackupsService {
  private readonly logger = new Logger(BackupsService.name);
  /** جلوی اجرای هم‌زمان دو بک‌آپ را می‌گیرد (زمان‌بندی + دستی با هم). */
  private running = false;
  /**
   * بازیابی در جریان است. بک‌آپِ زمان‌بندی‌شده نباید وسطِ جایگزینیِ جدول‌ها
   * دامپ بگیرد — فایلی که از یک دیتابیسِ نیمه‌بازیابی‌شده گرفته شود، بک‌آپ نیست.
   */
  private restoring = false;
  /** آخرین پیکربندی خوانده‌شده — برای پاسخ به status هنگام قطع موقت دیتابیس در بازیابی. */
  private lastKnownConfig: {
    id: string;
    enabled: boolean;
    destination: string;
    hour: number;
    minute: number;
    keepCount: number;
    remindAfterHours: number;
    mirrorPath: string;
    includeStorage: boolean;
  } | null = null;
  /** کش سبک بررسی آرشیو فایل‌ها تا لیست فایل‌ها هربار tar کامل اجرا نکند. */
  private storageVerifyCache = new Map<
    string,
    { mtimeMs: number; size: number; result: StorageArchiveCheck }
  >();

  constructor(private prisma: PrismaService) {
    // یک‌بار در لاگ، تا «چرا بک‌آپ نمی‌گیرد» بدون حدس پاسخ داشته باشد.
    this.logger.log(`pg_dump: ${PG_DUMP} · pg_restore: ${PG_RESTORE}`);
  }

  /** برای تست — بدون این، serializeRun و PG_DUMP فقط در پروسهٔ واقعی دیدنی‌اند. */
  static get testHooks() {
    return { serializeRun, pgDumpPath: PG_DUMP };
  }

  async getConfig() {
    const existing = await this.prisma.backupConfig.findUnique({
      where: { id: SINGLETON },
    });

    if (existing) {
      this.lastKnownConfig = existing as typeof this.lastKnownConfig;
      return existing;
    }

    const created = await this.prisma.backupConfig.create({
      data: { id: SINGLETON },
    });
    this.lastKnownConfig = created as typeof this.lastKnownConfig;
    return created;
  }

  async updateConfig(dto: UpdateBackupConfigDto, actorUserId?: string) {
    if (dto.hour !== undefined && (dto.hour < 0 || dto.hour > 23)) {
      throw new BadRequestException({
        error: 'INVALID_HOUR',
        message: 'ساعت باید بین ۰ تا ۲۳ باشد',
      });
    }
    if (dto.minute !== undefined && (dto.minute < 0 || dto.minute > 59)) {
      throw new BadRequestException({
        error: 'INVALID_MINUTE',
        message: 'دقیقه باید بین ۰ تا ۵۹ باشد',
      });
    }
    if (dto.keepCount !== undefined && dto.keepCount < 1) {
      throw new BadRequestException({
        error: 'INVALID_KEEP_COUNT',
        message: 'حداقل یک نسخه باید نگه داشته شود',
      });
    }

    // مقصد باید همین حالا بررسی شود، نه نیمه‌شب وقتی کسی نیست.
    if (dto.destination) {
      await this.assertWritable(dto.destination);
    }
    if (dto.mirrorPath) {
      await this.assertWritable(dto.mirrorPath);
    }

    const previous = await this.getConfig();

    const data: {
      enabled?: boolean;
      destination?: string;
      hour?: number;
      minute?: number;
      keepCount?: number;
      remindAfterHours?: number;
      mirrorPath?: string;
      includeStorage?: boolean;
    } = {};
    if (dto.enabled !== undefined) data.enabled = dto.enabled;
    if (dto.destination !== undefined) data.destination = dto.destination;
    if (dto.hour !== undefined) data.hour = dto.hour;
    if (dto.minute !== undefined) data.minute = dto.minute;
    if (dto.keepCount !== undefined) data.keepCount = dto.keepCount;
    if (dto.remindAfterHours !== undefined)
      data.remindAfterHours = dto.remindAfterHours;
    if (dto.mirrorPath !== undefined) data.mirrorPath = dto.mirrorPath.trim();
    if (dto.includeStorage !== undefined)
      data.includeStorage = dto.includeStorage;

    const updated = await this.prisma.backupConfig.update({
      where: { id: SINGLETON },
      data,
    });
    this.lastKnownConfig = updated as typeof this.lastKnownConfig;

    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog
        .create({
          data: {
            userId: actorUserId ?? null,
            action: 'BACKUP_CONFIG_UPDATED',
            entity: 'BackupConfig',
            entityId: SINGLETON,
            oldData: {
              enabled: previous?.enabled,
              includeStorage: previous?.includeStorage,
              destination: previous?.destination,
              mirrorPath: previous?.mirrorPath,
            },
            newData: {
              enabled: updated.enabled,
              includeStorage: updated.includeStorage,
              destination: updated.destination,
              mirrorPath: updated.mirrorPath,
            },
          },
        })
        .catch(() => undefined);
    }

    return {
      ...updated,
      storageBackupWarning: updated.includeStorage === false,
      storageBackupWarningMessage:
        updated.includeStorage === false
          ? 'هشدار: پشتیبان‌گیری از فایل‌های پیوست چت، مدارک HR و تصاویر QC غیرفعال است.'
          : null,
    };
  }

  /**
   * وضعیتی که کلاینت برای «یادآوری پیش از بستن» می‌پرسد.
   *
   * تصمیمِ «آیا باید یادآوری شود» سمت سرور گرفته می‌شود، نه کلاینت — وگرنه
   * هر کلاینت منطق خودش را پیاده می‌کند و با هم فرق می‌کنند.
   */
  async status() {
    if (this.restoring) {
      return {
        lastSuccessAt: null,
        lastFilePath: null,
        lastVerified: false,
        hoursSinceLastBackup: null,
        shouldRemind: false,
        isRunning: true,
        isRestoring: true,
        config: this.lastKnownConfig ?? {
          id: SINGLETON,
          enabled: false,
          destination: '',
          hour: 2,
          minute: 0,
          keepCount: 7,
          remindAfterHours: 24,
          mirrorPath: '',
          includeStorage: true,
        },
      };
    }

    const config = await this.getConfig();

    const last = await this.prisma.backupRun.findFirst({
      where: { status: 'SUCCESS' },
      orderBy: { startedAt: 'desc' },
    });

    const hoursSince = last
      ? (Date.now() - last.startedAt.getTime()) / 3_600_000
      : Infinity;

    return {
      lastSuccessAt: last?.startedAt ?? null,
      lastFilePath: last?.filePath ?? null,
      lastVerified: last?.verified ?? false,
      hoursSinceLastBackup: last ? Math.round(hoursSince * 10) / 10 : null,
      shouldRemind: config.enabled && hoursSince > config.remindAfterHours,
      isRunning: this.running,
      isRestoring: false,
      storageBackupWarning: config.includeStorage === false,
      storageBackupWarningMessage:
        config.includeStorage === false
          ? 'هشدار: پشتیبان‌گیری از فایل‌های پیوست چت، مدارک HR و تصاویر QC غیرفعال است.'
          : null,
      config,
    };
  }

  /**
   * زمان‌بند: هر دقیقه بیدار می‌شود و فقط اگر ساعت و دقیقه‌ی تنظیم‌شده رسیده
   * باشد اجرا می‌کند.
   *
   * چرا این‌طور و نه یک cron داینامیک: ساعت را مدیر از رابط کاربری عوض می‌کند
   * و ثبت دوباره‌ی cron در زمان اجرا منبع خطاست. یک بررسی سبک در دقیقه هزینه‌ای
   * ندارد و همیشه با تنظیمات فعلی هماهنگ است.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async scheduledTick() {
    try {
      if (this.running || this.restoring) return;
      const config = await this.getConfig();
      if (!config.enabled || this.running || this.restoring) return;

      const now = new Date();
      if (now.getHours() !== config.hour || now.getMinutes() !== config.minute)
        return;

      // اگر در همین دقیقه قبلاً اجرا شده، دوباره اجرا نکن.
      const already = await this.prisma.backupRun.findFirst({
        where: { startedAt: { gte: new Date(Date.now() - 90_000) } },
      });
      if (already) return;

      this.logger.log('اجرای بک‌آپ زمان‌بندی‌شده');
      await this.createBackup('SCHEDULED');
    } catch (e) {
      this.logger.error(
        `بک‌آپ زمان‌بندی‌شده شکست خورد: ${redactSecrets(String(e))}`,
      );
    }
  }

  /**
   * گرفتن بک‌آپ.
   *
   * فرمت custom (-Fc) است نه SQL متنی: فشرده‌تر است و با pg_restore هم
   * قابل بازیابی گزینشی است و هم قابل **بررسی سلامت** بدون بازیابی واقعی.
   */
  async createBackup(
    trigger: 'MANUAL' | 'SCHEDULED' | 'ON_CLOSE' | 'PRE_RESTORE',
    userId?: string,
    options: CreateBackupOptions = {},
  ) {
    if (this.running) {
      throw new BadRequestException({
        error: 'BACKUP_IN_PROGRESS',
        message: 'یک بک‌آپ در حال اجراست',
      });
    }

    // بک‌آپِ خودکارِ پیش از بازیابی خودش از داخل restore صدا زده می‌شود و باید
    // رد شود؛ بقیه‌ی بک‌آپ‌ها وسطِ بازیابی بی‌معنا هستند.
    if (this.restoring && trigger !== 'PRE_RESTORE') {
      throw new BadRequestException({
        error: 'RESTORE_IN_PROGRESS',
        message: 'بازیابی در جریان است — تا پایانش بک‌آپ گرفته نمی‌شود',
      });
    }

    this.running = true;
    let filePath: string | null = null;
    let record: { id: string } | null = null;

    try {
      const config = await this.getConfig();
      const dir = await this.resolveDestination(config.destination);

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      filePath = path.join(dir, `warehouse_os_${stamp}.dump`);
      if (await fs.stat(filePath).catch(() => null)) {
        filePath = path.join(
          dir,
          `warehouse_os_${stamp}_${crypto.randomBytes(2).toString('hex')}.dump`,
        );
      }

      record = await this.prisma.backupRun.create({
        data: {
          configId: config.id,
          trigger,
          status: 'RUNNING',
          startedById: userId ?? null,
        },
      });

      const url = this.connectionString();

      await this.exec(
        PG_DUMP,
        ['--format=custom', '--file', filePath, '--dbname', url],
        {
          maxBuffer: 1024 * 1024 * 64,
        },
      );

      const stat = await fs.stat(filePath);

      if (stat.size === 0) {
        throw new Error('فایل بک‌آپ خالی است');
      }

      // بک‌آپی که خوانده نشود، بک‌آپ نیست.
      const verified = await this.verify(filePath);

      if (!verified) {
        throw new Error('فایل بک‌آپ ساخته شد ولی قابل خواندن نیست');
      }

      // عکس‌ها و مدارک خصوصی: `pg_dump` نمی‌بیندشان. باید پیش از ثبت SUCCESS
      // آرشیو و تأیید شوند تا بک‌آپ ناقص به‌عنوان کامل گزارش نشود.
      const shouldArchiveStorage =
        Boolean(options.forceIncludeStorage) ||
        trigger === 'PRE_RESTORE' ||
        config.includeStorage;

      const storageBytes = shouldArchiveStorage
        ? await this.archiveStorage(filePath)
        : null;

      await this.prisma.backupRun.update({
        where: { id: record.id },
        data: {
          status: 'SUCCESS',
          filePath,
          sizeBytes: BigInt(stat.size),
          storageBytes: storageBytes != null ? BigInt(storageBytes) : null,
          verified: true,
          finishedAt: new Date(),
        },
      });

      // مقصد دوم — **بعد از** ثبتِ موفقیتِ کامل، و شکستش سند را ناموفق نمی‌کند.
      const mirror = await this.mirror(
        config.mirrorPath,
        filePath,
        storageBytes != null,
      );

      await this.prisma.backupRun.update({
        where: { id: record.id },
        data: {
          mirrored: mirror.attempted ? mirror.ok : null,
          mirrorError: mirror.error ?? null,
        },
      });

      if (!options.skipPrune && trigger !== 'PRE_RESTORE') {
        await this.prune(dir, config.keepCount, options.protectFiles);
        if (config.mirrorPath?.trim()) {
          await this.prune(
            config.mirrorPath.trim(),
            config.keepCount,
            options.protectFiles,
          ).catch(() => undefined);
        }
      }

      this.logger.log(`بک‌آپ موفق: ${filePath} (${stat.size} بایت)`);

      return serializeRun(
        await this.prisma.backupRun.findUnique({ where: { id: record.id } }),
      );
    } catch (e: unknown) {
      // پیام خطای pg_dump رشته‌ی اتصال کامل را تکرار می‌کند — یعنی رمز دیتابیس.
      // بدون پاک‌سازی، رمز مستقیم به مرورگر می‌رفت.
      const message = redactSecrets(e instanceof Error ? e.message : String(e));

      // فایل ناقص نباید بماند و بعداً با بک‌آپ سالم اشتباه گرفته شود.
      if (filePath) {
        await fs.rm(filePath, { force: true }).catch(() => undefined);
        await fs.rm(`${filePath}.storage.tar.gz`, { force: true }).catch(() => undefined);
      }

      if (record) {
        await this.prisma.backupRun
          .update({
            where: { id: record.id },
            data: {
              status: 'FAILED',
              error: message.slice(0, 1000),
              finishedAt: new Date(),
            },
          })
          .catch(() => undefined);
      }

      this.logger.error(`بک‌آپ شکست خورد: ${message}`);
      throw new BadRequestException({
        error: 'BACKUP_FAILED',
        message: `گرفتن بک‌آپ ناموفق بود: ${message}`,
      });
    } finally {
      this.running = false;
    }
  }

  async history(limit = 30) {
    const rows = await this.prisma.backupRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: Math.min(200, Math.max(1, limit)),
    });
    return rows.map(serializeRun);
  }

  // ---------- بازیابی ----------

  /**
   * فایل‌های بک‌آپِ موجود روی سرور.
   *
   * از خودِ پوشه خوانده می‌شود نه از جدول `BackupRun`: فایلی که دستی کپی شده یا
   * از نصبِ قبلی مانده هم باید دیده و بازیابی شود. جدول تاریخچه است، نه فهرستِ
   * واقعیتِ روی دیسک.
   */
  async listFiles() {
    const config = await this.getConfig();
    const dir = await this.resolveDestination(config.destination);

    const names = (await fs.readdir(dir)).filter((f) => BACKUP_FILE_RE.test(f));

    const files: Array<{
      name: string;
      sizeBytes: number;
      modifiedAt: Date;
      verified: boolean;
      hasStorageArchive: boolean;
      storageSizeBytes: number | null;
      storageVerified: boolean | null;
    }> = [];

    const batchSize = 3;
    for (let i = 0; i < names.length; i += batchSize) {
      const batch = names.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async (name) => {
          const full = path.join(dir, name);
          const stat = await this.statFile(full);
          if (!stat?.isFile()) return null;

          const storagePath = `${full}.storage.tar.gz`;
          const storageStat = await this.statFile(storagePath);
          const hasStorageArchive = Boolean(storageStat?.isFile());
          const storageCheck = hasStorageArchive
            ? await this.verifyStorageArchiveCached(
                storagePath,
                storageStat!.mtimeMs,
                Number(storageStat!.size),
              )
            : null;
          return {
            name,
            sizeBytes: Number(stat.size),
            modifiedAt: stat.mtime,
            /** آرشیوی که خوانده نشود بازیابی هم نمی‌شود — همان‌جا علامت می‌خورد. */
            verified: await this.verify(full),
            hasStorageArchive,
            storageSizeBytes: hasStorageArchive ? Number(storageStat!.size) : null,
            storageVerified: storageCheck ? storageCheck.ok : null,
          };
        }),
      );
      for (const item of batchResults) {
        if (item) files.push(item);
      }
    }

    // جدیدترین اول — همان چیزی که مدیر معمولاً می‌خواهد.
    files.sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime());

    return { directory: dir, files };
  }

  /**
   * مسیر کاملِ یک فایل بک‌آپ، با دو نگهبان.
   *
   * ⚠️ این تابع مرزِ امنیتیِ دو اندپوینت است (دانلود و بازیابی). دامپ شاملِ هشِ
   * رمزها و کلِ داده‌ی مالی است؛ بدون این بررسی‌ها، `..%2F..%2Fetc%2Fpasswd`
   * آن اندپوینت‌ها را به ابزارِ خواندنِ فایلِ دلخواه تبدیل می‌کرد.
   *
   * ۱. نام باید دقیقاً الگوی فایل بک‌آپ را داشته باشد.
   * ۲. مسیرِ resolve‌شده باید **داخل** پوشه‌ی مقصد بماند.
   */
  async resolveBackupPath(name: string): Promise<string> {
    const config = await this.getConfig();
    const dir = await this.resolveDestination(config.destination);

    if (!name || !BACKUP_FILE_RE.test(name)) {
      throw new BadRequestException({
        error: 'INVALID_BACKUP_NAME',
        message: 'نام فایل بک‌آپ معتبر نیست',
      });
    }

    const full = path.resolve(dir, name);

    if (!full.startsWith(path.resolve(dir) + path.sep)) {
      throw new BadRequestException({
        error: 'INVALID_BACKUP_NAME',
        message: 'نام فایل بک‌آپ معتبر نیست',
      });
    }

    try {
      await fs.access(full);
    } catch {
      throw new NotFoundException({
        error: 'BACKUP_NOT_FOUND',
        message: 'فایل بک‌آپ پیدا نشد',
      });
    }

    return full;
  }

  /**
   * بازیابیِ کلِ دیتابیس از یک فایل بک‌آپ.
   *
   * ⚠️ مخرب‌ترین کاری که از پنل ممکن است: همه‌ی داده‌ی فعلی با محتوای فایل
   * جایگزین می‌شود.
   *
   * دو محافظ که بدون آن‌ها این قابلیت نباید وجود داشته باشد:
   *
   * ۱. **بک‌آپِ خودکارِ پیش از بازیابی.** اگر مدیر فایل اشتباهی را انتخاب کند،
   *    راهِ برگشت باید همان لحظه ساخته شده باشد نه اینکه به آخرین بک‌آپِ شبانه
   *    تکیه کنیم.
   * ۲. **تأییدِ سلامتِ آرشیو پیش از شروع.** نصفه‌بازیابی از یک فایلِ خراب،
   *    بدترین حالتِ ممکن است: نه داده‌ی قبلی می‌ماند نه داده‌ی جدید کامل است.
   *
   * **چرا `--clean` استفاده نمی‌شود:** آن گزینه فقط آبجکت‌هایی را drop می‌کند که
   * داخل خودِ آرشیو هستند. اگر دیتابیسِ فعلی جدولی داشته باشد که بک‌آپ نمی‌شناسد
   * (یعنی هر بک‌آپی که پیش از آخرین مایگریشن گرفته شده)، FKهای آن جدولِ تازه روی
   * کلیدهای جدول‌های قدیمی نشسته‌اند و drop با
   * «cannot drop constraint … because other objects depend on it» شکست می‌خورد.
   * این حالتِ عادی است نه استثنا: بعد از هر به‌روزرسانی، همه‌ی بک‌آپ‌های قبلی
   * همین وضع را دارند.
   *
   * پس کلِ schema پاک و از نو ساخته می‌شود و آرشیو روی دیتابیسِ خالی می‌نشیند —
   * یعنی «بازیابی» دقیقاً همان معنایی را می‌دهد که کاربر انتظار دارد: دیتابیس
   * عیناً همان چیزی می‌شود که در فایل است.
   *
   * ⚠️ نتیجه‌اش این است که schema به نسخه‌ی همان بک‌آپ برمی‌گردد. اگر کدِ فعلی
   * جلوتر باشد، مایگریشن‌های معلق در پاسخ گزارش می‌شوند تا مدیر بداند باید
   * به‌روزرسانی را اجرا کند — بی‌صدا رهایش نمی‌کنیم.
   */
  async restore(fileName: string, userId?: string) {
    if (this.restoring) {
      throw new BadRequestException({
        error: 'RESTORE_IN_PROGRESS',
        message: 'یک بازیابی در حال اجراست',
      });
    }
    if (this.running) {
      throw new BadRequestException({
        error: 'BACKUP_IN_PROGRESS',
        message: 'یک بک‌آپ در حال اجراست — تا پایانش بازیابی ممکن نیست',
      });
    }

    this.restoring = true;
    const storageRoot = this.getStorageRoot();
    let stageDir: string | null = null;
    let rollbackDir: string | null = null;

    try {
      // ۱ و ۲. انتخاب و اعتبارسنجی فایل بک‌آپ و آرشیو فایل‌ها پیش از هر کار مخرب
      const filePath = await this.resolveBackupPath(fileName);
      const source = path.basename(filePath);
      const backupDir = path.dirname(filePath);
      const config = await this.getConfig();

      if (!(await this.verify(filePath))) {
        throw new BadRequestException({
          error: 'BACKUP_UNREADABLE',
          message: 'این فایل بک‌آپ خوانده نمی‌شود و برای بازیابی امن نیست',
        });
      }

      const storageArchivePath = `${filePath}.storage.tar.gz`;
      const storageArchiveStat = await fs.stat(storageArchivePath).catch(() => null);
      const hasStorageArchive = Boolean(storageArchiveStat?.isFile());
      let restoredStorageDirs: string[] = [];

      if (hasStorageArchive) {
        const archiveCheck = await this.verifyStorageArchive(storageArchivePath);
        if (!archiveCheck.ok) {
          throw new BadRequestException({
            error: 'STORAGE_ARCHIVE_INVALID',
            message:
              'آرشیو فایل‌های این پشتیبان معتبر نیست و بازیابی انجام نمی‌شود' +
              (archiveCheck.reason ? `: ${archiveCheck.reason}` : ''),
          });
        }
        restoredStorageDirs = archiveCheck.dirs;
      }

      // ۳. بررسی فضای خالی دیسک
      const dumpStat = await fs.stat(filePath);
      const archiveBytes = storageArchiveStat?.size ?? 0;
      await this.assertSufficientDiskSpace(
        backupDir,
        dumpStat.size * 2 + archiveBytes * 2,
      );
      if (hasStorageArchive) {
        await this.assertSufficientDiskSpace(
          storageRoot,
          Math.max(archiveBytes * 3, 1024 * 1024),
        );
      }

      // ۴. تهیه بک‌آپ ایمنی کامل (دیتابیس + تمام فایل‌ها) بدون حذف بکاپ انتخاب‌شده
      let preRestoreFile: string | null = null;
      try {
        const pre = await this.createBackup('PRE_RESTORE', userId, {
          skipPrune: true,
          forceIncludeStorage: true,
          protectFiles: [source],
        });
        preRestoreFile = pre?.filePath ?? null;
      } catch (e: unknown) {
        throw new BadRequestException({
          error: 'PRE_RESTORE_BACKUP_FAILED',
          message:
            'بک‌آپِ ایمنیِ پیش از بازیابی گرفته نشد، پس بازیابی شروع نمی‌شود: ' +
            redactSecrets(e instanceof Error ? e.message : String(e)),
        });
      }

      // اطمینان مضاعف از اینکه فایل انتخاب‌شده برای بازیابی همچنان سر جایش است
      try {
        await fs.access(filePath);
      } catch {
        throw new BadRequestException({
          error: 'BACKUP_MISSING_AFTER_PRE_RESTORE',
          message: 'فایل پشتیبان انتخاب‌شده پس از تهیه نسخه ایمنی در دسترس نیست.',
        });
      }

      // ۵. استخراج آزمایشی آرشیو فایل‌ها در مسیر موقت پیش از دست زدن به دیتابیس و فایل‌های فعلی
      if (hasStorageArchive) {
        stageDir = path.join(
          storageRoot,
          `.restore-stage-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        );
        await fs.mkdir(stageDir, { recursive: true });
        try {
          await this.exec(
            TAR_BIN,
            ['-xzf', storageArchivePath, '-C', stageDir],
            { maxBuffer: 1024 * 1024 * 64 },
          );
          for (const dirName of restoredStorageDirs) {
            const extracted = path.join(stageDir, dirName);
            const st = await fs.stat(extracted).catch(() => null);
            if (!st?.isDirectory()) {
              throw new Error(`پوشه ${dirName} در آرشیو بازیابی پیدا نشد`);
            }
          }
        } catch (e: unknown) {
          throw new BadRequestException({
            error: 'STORAGE_STAGE_EXTRACT_FAILED',
            message:
              'استخراج آزمایشی آرشیو فایل‌ها ناموفق بود؛ هیچ تغییری در دیتابیس یا فایل‌ها انجام نشد: ' +
              redactSecrets(e instanceof Error ? e.message : String(e)),
          });
        }
      }

      const pre = preRestoreFile ? path.basename(preRestoreFile) : null;
      const startedAt = new Date();

      /*
       * ردِ ممیزی **بیرون از دیتابیس** نوشته می‌شود.
       */
      await this.appendRestoreLog(
        {
          at: startedAt.toISOString(),
          event: 'started',
          sourceFile: source,
          preRestoreFile: pre,
          userId: userId ?? null,
          hasStorageArchive,
          restoredStorageDirs,
        },
        backupDir,
      );

      let dbReplaced = false;
      let storageRolledBack = false;
      let restoreSucceeded = false;
      const swappedDirs: Array<{ dirName: string; hadPrevious: boolean }> = [];

      try {
        // ۶. اجرای بازیابی دیتابیس (پیش از فراخوانی علامت‌گذاری می‌شود تا شکست وسط pg_restore هم رول‌بک شود)
        dbReplaced = true;
        await this.replaceDatabaseFromDump(filePath);

        // ۷. جایگزینی امن فایل‌های storage و storage-private (فقط اگر بکاپ آرشیو فایل داشته باشد)
        if (hasStorageArchive && stageDir) {
          rollbackDir = path.join(
            storageRoot,
            `.restore-rollback-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
          );
          await fs.mkdir(rollbackDir, { recursive: true });

          for (const dirName of restoredStorageDirs) {
            const livePath = path.join(storageRoot, dirName);
            const stagedPath = path.join(stageDir, dirName);
            const backupOldPath = path.join(rollbackDir, dirName);
            const hadPrevious = Boolean(
              await fs.stat(livePath).catch(() => null),
            );

            if (hadPrevious) {
              await this.moveDir(livePath, backupOldPath);
            }
            swappedDirs.push({ dirName, hadPrevious });
            await this.moveDir(stagedPath, livePath);

            const verifiedLive = await fs.stat(livePath).catch(() => null);
            if (!verifiedLive?.isDirectory()) {
              throw new Error(`پوشه بازیابی‌شده ${dirName} پس از انتقال قابل دسترسی نیست`);
            }
          }
        }

        // ۸. بررسی صحت دیتابیس پس از بازیابی
        const [products, users] = await Promise.all([
          this.prisma.product.count(),
          this.prisma.user.count(),
        ]);

        const pendingMigrations = await this.pendingMigrations();
        restoreSucceeded = true;

        await this.appendRestoreLog(
          {
            at: new Date().toISOString(),
            event: 'success',
            sourceFile: source,
            preRestoreFile: pre,
            userId: userId ?? null,
            counts: { products, users },
            storageRestored: hasStorageArchive,
            restoredStorageDirs,
            pendingMigrations,
          },
          backupDir,
        );

        await this.prisma.restoreRun
          .create({
            data: {
              sourceFile: source,
              preRestoreFile: pre,
              status: 'SUCCESS',
              startedAt,
              finishedAt: new Date(),
              startedById: userId ?? null,
            },
          })
          .catch(() => undefined);

        // ۹. پاک‌سازی بکاپ‌های قدیمی فقط پس از موفقیت کامل (با محافظت از فایل بازیابی‌شده و نسخه ایمنی)
        const protectedSet = [source, ...(pre ? [pre] : [])];
        await this.prune(backupDir, config.keepCount, protectedSet);
        if (config.mirrorPath?.trim()) {
          await this.prune(
            config.mirrorPath.trim(),
            config.keepCount,
            protectedSet,
          ).catch(() => undefined);
        }

        if (rollbackDir) {
          await fs.rm(rollbackDir, { recursive: true, force: true }).catch(() => undefined);
          rollbackDir = null;
        }

        this.logger.log(`بازیابی موفق از ${source}`);
        if (pendingMigrations.length) {
          this.logger.warn(
            `بک‌آپ از نسخه‌ی قدیمی‌تری است؛ ${pendingMigrations.length} مایگریشن معلق`,
          );
        }

        return {
          success: true,
          sourceFile: source,
          preRestoreFile: pre,
          counts: { products, users },
          storageRestored: hasStorageArchive,
          restoredStorageDirs,
          pendingMigrations,
          message: pendingMigrations.length
            ? 'بازیابی انجام شد، ولی این بک‌آپ از نسخه‌ی قدیمی‌تری از برنامه است. تا زمانی که به‌روزرسانیِ دیتابیس اجرا نشود، بخش‌هایی از برنامه کار نمی‌کنند.'
            : 'بازیابی کامل انجام شد.',
        };
      } catch (e: unknown) {
        const message = redactSecrets(e instanceof Error ? e.message : String(e));

        // بازگردانی فایل‌ها در صورت شکست پس از شروع تغییر فایل‌ها
        if (swappedDirs.length > 0 && rollbackDir) {
          try {
            for (const entry of [...swappedDirs].reverse()) {
              const livePath = path.join(storageRoot, entry.dirName);
              const backupOldPath = path.join(rollbackDir, entry.dirName);
              await fs.rm(livePath, { recursive: true, force: true }).catch(() => undefined);
              if (entry.hadPrevious) {
                const prevExists = await fs.stat(backupOldPath).catch(() => null);
                if (prevExists) {
                  await this.moveDir(backupOldPath, livePath);
                }
              }
            }
            storageRolledBack = true;
          } catch (rbErr: unknown) {
            this.logger.error(
              `بازگردانی فایل‌ها پس از شکست بازیابی ناموفق بود: ${redactSecrets(String(rbErr))}`,
            );
          }
        }

        // بازگردانی دیتابیس از نسخه ایمنی در صورت شکست پس از شروع تغییر دیتابیس
        let dbRolledBack = false;
        if (dbReplaced && preRestoreFile) {
          try {
            await this.replaceDatabaseFromDump(preRestoreFile);
            dbRolledBack = true;
          } catch (dbRbErr: unknown) {
            this.logger.error(
              `بازگردانی خودکار دیتابیس از نسخه ایمنی ناموفق بود: ${redactSecrets(String(dbRbErr))}`,
            );
          }
        }

        // اتصال باید هر طور شده برگردد، وگرنه کلِ برنامه از کار می‌افتد.
        await this.prisma.$connect().catch(() => undefined);

        await this.appendRestoreLog(
          {
            at: new Date().toISOString(),
            event: 'failed',
            sourceFile: source,
            preRestoreFile: pre,
            userId: userId ?? null,
            dbRolledBack,
            storageRolledBack,
            error: message.slice(0, 1000),
          },
          backupDir,
        );

        await this.prisma.restoreRun
          .create({
            data: {
              sourceFile: source,
              preRestoreFile: pre,
              status: 'FAILED',
              error: message.slice(0, 1000),
              startedAt,
              finishedAt: new Date(),
              startedById: userId ?? null,
            },
          })
          .catch(() => undefined);

        this.logger.error(`بازیابی شکست خورد: ${message}`);

        const rollbackNote =
          dbRolledBack || storageRolledBack
            ? ' (بازگردانی خودکار وضعیت قبلی انجام شد)'
            : pre
              ? ` — بک‌آپِ پیش از بازیابی «${pre}» سالم است.`
              : '';

        throw new BadRequestException({
          error: 'RESTORE_FAILED',
          preRestoreFile: pre,
          dbRolledBack,
          storageRolledBack,
          message: `بازیابی ناموفق بود: ${message}${rollbackNote}`,
        });
      } finally {
        if (rollbackDir) {
          if (restoreSucceeded || storageRolledBack || swappedDirs.length === 0) {
            await fs.rm(rollbackDir, { recursive: true, force: true }).catch(() => undefined);
          } else {
            this.logger.error(
              `پوشه پشتیبان رول‌بک فایل‌ها برای نجات دستی حفظ شد: ${rollbackDir}`,
            );
          }
          rollbackDir = null;
        }
      }
    } finally {
      if (stageDir) {
        await fs.rm(stageDir, { recursive: true, force: true }).catch(() => undefined);
      }
      if (rollbackDir) {
        await fs.rm(rollbackDir, { recursive: true, force: true }).catch(() => undefined);
      }
      this.restoring = false;
    }
  }

  private async replaceDatabaseFromDump(dumpFilePath: string) {
    const url = this.connectionString();

    await this.prisma.$connect().catch(() => undefined);

    await this.prisma.$executeRawUnsafe(`
      SELECT pg_terminate_backend(pid)
      FROM pg_stat_activity
      WHERE datname = current_database() AND pid <> pg_backend_pid()
    `);

    const schemas = await this.prisma.$queryRawUnsafe<{ nspname: string }[]>(`
      SELECT nspname FROM pg_namespace
      WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema'
    `);

    for (const { nspname } of schemas) {
      await this.prisma.$executeRawUnsafe(
        `DROP SCHEMA "${nspname.replace(/"/g, '""')}" CASCADE`,
      );
    }

    await this.prisma.$executeRawUnsafe('CREATE SCHEMA public');
    await this.prisma.$disconnect();

    await this.exec(
      PG_RESTORE,
      [
        '--exit-on-error',
        '--no-owner',
        '--no-privileges',
        '--dbname',
        url,
        dumpFilePath,
      ],
      { maxBuffer: 1024 * 1024 * 64 },
    );

    await this.prisma.$connect();
  }

  /**
   * ردِ ممیزیِ بازیابی، در فایلی کنارِ خودِ بک‌آپ‌ها.
   *
   * تنها جایی که یک بازیابی می‌تواند رد بگذارد و آن رد باقی بماند: دیتابیس
   * جایگزین می‌شود، این فایل نه. append-only و یک JSON در هر خط، تا اگر روزی
   * وسطِ نوشتن برق رفت، خطوطِ قبلی همچنان خوانا بمانند.
   */
  private async appendRestoreLog(
    entry: Record<string, unknown>,
    dirOverride?: string,
  ) {
    try {
      const dir =
        dirOverride ??
        (await this.resolveDestination((await this.getConfig()).destination));
      await fs.appendFile(
        path.join(dir, 'restore-log.jsonl'),
        JSON.stringify(entry) + '\n',
        'utf-8',
      );
    } catch (e) {
      // لاگ نباید علتِ شکستِ بازیابی شود.
      this.logger.warn(`نوشتن لاگ بازیابی ناموفق: ${e}`);
    }
  }

  /**
   * مایگریشن‌هایی که روی دیتابیس نیستند ولی در کد هستند.
   *
   * بعد از بازیابیِ یک بک‌آپِ قدیمی، schema به نسخه‌ی همان بک‌آپ برمی‌گردد. اگر
   * این را گزارش نکنیم، مدیر یک دیتابیسِ ظاهراً سالم دارد که نیمی از صفحه‌های
   * برنامه رویش خطا می‌دهند و هیچ سرنخی هم ندارد چرا.
   *
   * عمداً **خودکار اجرا نمی‌شوند**: اجرای بی‌صدای DDL بلافاصله بعد از یک عملیات
   * مخرب، همان جایی است که وضعیتِ قابل‌برگشت به غیرقابل‌برگشت تبدیل می‌شود.
   */
  private async pendingMigrations(): Promise<string[]> {
    const dir =
      process.env.PRISMA_MIGRATIONS_PATH ||
      path.resolve(process.cwd(), 'prisma', 'migrations');

    let onDisk: string[];
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      onDisk = entries
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort();
    } catch {
      // پوشه‌ی مایگریشن‌ها همراه نصب نیامده — چیزی برای مقایسه نیست.
      return [];
    }

    try {
      const rows = await this.prisma.$queryRawUnsafe<
        { migration_name: string }[]
      >(
        `SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`,
      );
      const applied = new Set(rows.map((r) => r.migration_name));
      return onDisk.filter((name) => !applied.has(name));
    } catch {
      // جدول تاریخچه نیست ⇒ هیچ مایگریشنی اعمال نشده.
      return onDisk;
    }
  }

  /** سابقه‌ی بازیابی‌ها — ردِ ممیزیِ یک عملیات مخرب. */
  async restoreHistory(limit = 20) {
    return this.prisma.restoreRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: Math.min(100, Math.max(1, limit)),
    });
  }

  // ---------- کمکی‌ها ----------

  /**
   * رشته‌ی اتصال قابل‌فهم برای pg_dump.
   *
   * DATABASE_URL پروژه `?schema=public` دارد که پارامتر Prisma است نه libpq؛
   * pg_dump با آن اصلاً وصل نمی‌شود.
   */
  private connectionString(): string {
    const raw = process.env.DATABASE_URL;
    if (!raw) throw new Error('DATABASE_URL تنظیم نشده است');

    const url = new URL(raw);
    for (const key of [...url.searchParams.keys()]) {
      if (!LIBPQ_PARAMS.has(key)) url.searchParams.delete(key);
    }
    return url.toString();
  }

  protected getStorageRoot(): string {
    return process.cwd();
  }

  protected async exec(
    cmd: string,
    args: string[],
    opts?: { maxBuffer?: number },
  ): Promise<{ stdout: string; stderr: string }> {
    const res = await run(cmd, args, opts);
    return {
      stdout: String(res.stdout ?? ''),
      stderr: String(res.stderr ?? ''),
    };
  }

  private async listNonEmptyStorageDirs(
    rootDir = this.getStorageRoot(),
  ): Promise<string[]> {
    const found: string[] = [];
    for (const dirName of STORAGE_DIRS) {
      const full = path.join(rootDir, dirName);
      const stat = await fs.stat(full).catch(() => null);
      if (!stat?.isDirectory()) continue;
      const entries = await fs.readdir(full).catch(() => []);
      if (entries.length > 0) {
        found.push(dirName);
      }
    }
    return found;
  }

  private async verifyStorageArchiveCached(
    archivePath: string,
    mtimeMs: number,
    size: number,
  ): Promise<StorageArchiveCheck> {
    const cached = this.storageVerifyCache.get(archivePath);
    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
      return cached.result;
    }
    const result = await this.verifyStorageArchive(archivePath);
    if (this.storageVerifyCache.size > 200) {
      this.storageVerifyCache.clear();
    }
    this.storageVerifyCache.set(archivePath, { mtimeMs, size, result });
    return result;
  }

  private async verifyStorageArchive(
    archivePath: string,
  ): Promise<StorageArchiveCheck> {
    try {
      const { stdout } = await this.exec(TAR_BIN, ['-tvzf', archivePath], {
        maxBuffer: 1024 * 1024 * 32,
      });
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length === 0) {
        return { ok: false, dirs: [], entries: 0, reason: 'آرشیو فایل‌ها خالی است' };
      }

      const dirs = new Set<string>();
      for (const rawLine of lines) {
        const verboseMatch = TAR_VERBOSE_RE.exec(rawLine);
        let rawPath = rawLine;
        if (verboseMatch) {
          const entryType = verboseMatch[1];
          if (entryType === 'l' || entryType === 'h' || entryType === 'b' || entryType === 'c' || entryType === 'p') {
            return {
              ok: false,
              dirs: [],
              entries: lines.length,
              reason: `لینک یا فایل غیرمجاز در آرشیو: ${rawLine}`,
            };
          }
          if (rawLine.includes(' -> ') || rawLine.includes(' link to ')) {
            return {
              ok: false,
              dirs: [],
              entries: lines.length,
              reason: `لینک غیرمجاز در آرشیو: ${rawLine}`,
            };
          }
          const gnuMatch = TAR_GNU_ENTRY_RE.exec(rawLine);
          const bsdMatch = TAR_BSD_ENTRY_RE.exec(rawLine);
          if (gnuMatch?.[1]) {
            rawPath = gnuMatch[1].trim();
          } else if (bsdMatch?.[1]) {
            rawPath = bsdMatch[1].trim();
          } else {
            const parts = rawLine.split(/\s+/);
            rawPath = parts[parts.length - 1] ?? '';
          }
        } else if (rawLine.includes(' -> ')) {
          return {
            ok: false,
            dirs: [],
            entries: lines.length,
            reason: `لینک غیرمجاز در آرشیو: ${rawLine}`,
          };
        }

        let normalized = rawPath.replace(/\\/g, '/');
        if (normalized.startsWith('./')) normalized = normalized.slice(2);
        normalized = normalized.replace(/\/+$/, '');

        if (
          !normalized ||
          normalized.startsWith('/') ||
          /^[a-zA-Z]:/.test(normalized)
        ) {
          return {
            ok: false,
            dirs: [],
            entries: lines.length,
            reason: `مسیر ناامن در آرشیو: ${rawPath}`,
          };
        }

        const segments = normalized.split('/');
        if (segments.some((s) => s === '' || s === '.' || s === '..')) {
          return {
            ok: false,
            dirs: [],
            entries: lines.length,
            reason: `مسیر غیرمجاز در آرشیو: ${rawPath}`,
          };
        }

        const topDir = segments[0]!;
        if (!STORAGE_DIR_SET.has(topDir)) {
          return {
            ok: false,
            dirs: [],
            entries: lines.length,
            reason: `پوشه غیرمجاز در آرشیو: ${topDir}`,
          };
        }
        dirs.add(topDir);
      }

      return { ok: dirs.size > 0, dirs: [...dirs], entries: lines.length };
    } catch (e: unknown) {
      return {
        ok: false,
        dirs: [],
        entries: 0,
        reason: redactSecrets(e instanceof Error ? e.message : String(e)),
      };
    }
  }

  protected async statFile(filePath: string) {
    return fs.stat(filePath).catch(() => null);
  }

  protected async getDiskFreeBytes(targetDir: string): Promise<number | null> {
    if (typeof (fs as any).statfs !== 'function') return null;
    try {
      const stat = await (fs as any).statfs(targetDir);
      const bavail = Number(stat?.bavail ?? 0);
      const bsize = Number(stat?.bsize ?? 0);
      if (bsize <= 0) return null;
      const available = bavail * bsize;
      return Number.isFinite(available) ? available : null;
    } catch {
      return null;
    }
  }

  private async assertSufficientDiskSpace(
    targetDir: string,
    requiredBytes: number,
  ) {
    if (requiredBytes <= 0) return;
    const available = await this.getDiskFreeBytes(targetDir);
    if (available !== null && available < requiredBytes) {
      throw new BadRequestException({
        error: 'INSUFFICIENT_DISK_SPACE',
        message: `فضای خالی دیسک در مسیر «${targetDir}» برای انجام بازیابی کافی نیست.`,
      });
    }
  }

  private async moveDir(src: string, dest: string) {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fs.rename(src, dest);
        return;
      } catch (e: any) {
        lastErr = e;
        if (e?.code === 'EXDEV') {
          await fs.cp(src, dest, { recursive: true });
          await fs.rm(src, { recursive: true, force: true });
          return;
        }
        if (e?.code === 'EPERM' || e?.code === 'EACCES' || e?.code === 'EBUSY') {
          await new Promise((r) => setTimeout(r, 80));
          continue;
        }
        throw e;
      }
    }
    throw lastErr;
  }

  /** خواندن فهرست محتویات آرشیو — بدون بازیابی واقعی. */
  private async verify(filePath: string): Promise<boolean> {
    try {
      const { stdout } = await this.exec(PG_RESTORE, ['--list', filePath], {
        maxBuffer: 1024 * 1024 * 32,
      });
      // آرشیو سالم حتماً چند ورودی دارد.
      return (
        stdout.split('\n').filter((l) => l.trim() && !l.startsWith(';'))
          .length > 0
      );
    } catch {
      return false;
    }
  }

  private async resolveDestination(destination: string): Promise<string> {
    const dir = destination?.trim()
      ? destination.trim()
      : path.resolve(process.cwd(), '..', '..', 'backup');

    await this.assertWritable(dir);
    return dir;
  }

  private async assertWritable(dir: string) {
    try {
      await fs.mkdir(dir, { recursive: true });
      // نوشتن واقعی تست می‌شود؛ وجود پوشه به‌تنهایی یعنی چیزی نیست.
      const probe = path.join(dir, `.write-test-${Date.now()}`);
      await fs.writeFile(probe, 'ok');
      await fs.rm(probe, { force: true });
    } catch (e) {
      throw new BadRequestException({
        error: 'DESTINATION_NOT_WRITABLE',
        destination: dir,
        message:
          'سرور نمی‌تواند در این مسیر بنویسد. توجه: مسیر باید روی همان سیستمی باشد که سرور روی آن اجرا می‌شود.',
      });
    }
  }

  /** نگه داشتن فقط N فایل آخر. */
  /**
   * عکس‌ها و مدارک خصوصی پرسنل را کنارِ دامپ آرشیو می‌کند (`storage/` و `storage-private/`).
   *
   * نامِ فایل کنارِ دامپ می‌نشیند (`<dump>.storage.tar.gz`) تا `prune` هر دو را
   * با هم ببیند و نسخه‌های هم‌سن با هم حذف شوند.
   *
   * برمی‌گرداند: حجم آرشیو، یا null اگر هیچ فایلی در هر دو پوشه وجود نداشت.
   * در صورت وجود فایل و شکست آرشیو، خطا پرتاب می‌شود تا بک‌آپ ناقص موفق اعلام نشود.
   */
  private async archiveStorage(dumpPath: string): Promise<number | null> {
    const rootDir = this.getStorageRoot();
    const dirs = await this.listNonEmptyStorageDirs(rootDir);
    if (!dirs.length) return null;

    const target = `${dumpPath}.storage.tar.gz`;
    try {
      // tar روی ویندوز ۱۰ به بعد هست و روی مک/لینوکس هم. `-C` مسیرِ مطلق را
      // از آرشیو بیرون می‌گذارد تا بازیابی به هر پوشه‌ای ممکن باشد.
      await this.exec(TAR_BIN, ['-czf', target, '-C', rootDir, ...dirs], {
        maxBuffer: 1024 * 1024 * 64,
      });

      const out = await fs.stat(target);
      if (out.size === 0) {
        throw new Error('فایل آرشیو ذخیره‌سازی خالی است');
      }

      const check = await this.verifyStorageArchive(target);
      if (!check.ok) {
        throw new Error(check.reason || 'آرشیو فایل‌ها پس از ساخت معتبر نیست');
      }

      return out.size;
    } catch (e: unknown) {
      await fs.rm(target, { force: true }).catch(() => undefined);
      const msg = redactSecrets(e instanceof Error ? e.message : String(e));
      this.logger.warn(`آرشیو فایل‌ها انجام نشد: ${msg}`);
      throw new Error(`آرشیو فایل‌ها ناموفق بود: ${msg}`);
    }
  }

  /**
   * کپیِ بک‌آپ روی مقصد دوم.
   *
   * ⚠️ **شکستش کلِ بک‌آپ را ناموفق نشان نمی‌دهد** و این عمدی است: دامپِ اصلی
   * سالم روی دیسک است و «ناموفق» گفتن یعنی مدیر فکر کند بک‌آپی ندارد. ولی
   * ساکت هم نمی‌ماند — در `mirrorError` می‌نشیند تا در وضعیت دیده شود.
   *
   * چرا اصلاً لازم است: بک‌آپ روی همان دیسکِ دیتابیس بک‌آپ نیست. خرابی دیسک یا
   * باج‌افزار هر دو را با هم می‌برد.
   */
  private async mirror(
    mirrorPath: string,
    dumpPath: string,
    withStorage: boolean,
  ): Promise<{ attempted: boolean; ok: boolean; error?: string }> {
    const dir = mirrorPath?.trim();
    if (!dir) return { attempted: false, ok: false };

    try {
      await fs.mkdir(dir, { recursive: true });

      const files = withStorage
        ? [dumpPath, `${dumpPath}.storage.tar.gz`]
        : [dumpPath];

      for (const file of files) {
        const exists = await fs.stat(file).catch(() => null);
        if (!exists) continue;
        await fs.copyFile(file, path.join(dir, path.basename(file)));
      }

      return { attempted: true, ok: true };
    } catch (e: unknown) {
      const message = redactSecrets(e instanceof Error ? e.message : String(e));
      this.logger.error(`کپی روی مقصد دوم شکست خورد: ${message}`);
      return { attempted: true, ok: false, error: message.slice(0, 500) };
    }
  }

  private async prune(
    dir: string,
    keep: number,
    protectFiles?: Iterable<string>,
  ) {
    try {
      const protectedNames = new Set(
        protectFiles
          ? [...protectFiles].map((f) => path.basename(f)).filter(Boolean)
          : [],
      );
      const files = (await fs.readdir(dir))
        .filter((f) => f.startsWith('warehouse_os_') && f.endsWith('.dump'))
        .sort()
        .reverse();

      let keptCount = 0;
      for (const file of files) {
        if (protectedNames.has(file)) {
          // فایل محافظت‌شده هرگز پاک نمی‌شود؛ برای حفظ سیاست نگهداری جزو سهمیه شمرده می‌شود
          keptCount++;
          continue;
        }
        if (keptCount < keep) {
          keptCount++;
          continue;
        }
        await fs.rm(path.join(dir, file), { force: true });
        await fs.rm(path.join(dir, `${file}.storage.tar.gz`), { force: true });
        this.logger.log(`بک‌آپ قدیمی حذف شد: ${file}`);
      }
    } catch (e) {
      // پاک‌سازی نباید بک‌آپ موفق را خراب کند.
      this.logger.warn(`پاک‌سازی بک‌آپ‌های قدیمی ناموفق: ${e}`);
    }
  }
}
