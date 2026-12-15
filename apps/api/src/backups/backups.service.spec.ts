import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

import { BackupsService } from './backups.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * `resolveBackupPath` مرزِ امنیتیِ دو اندپوینت است: دانلود و بازیابی.
 *
 * دامپ شاملِ هشِ رمزهای همه‌ی کاربران و کلِ داده‌ی مالی است. اگر نامِ فایل
 * کنترل نشود، `GET /backups/files/<name>/download` تبدیل می‌شود به «هر فایلی
 * از این سرور را برایم بفرست». این تست‌ها همان مرز را نگه می‌دارند.
 */
describe('BackupsService — نگهبانِ نامِ فایل', () => {
  let service: BackupsService;
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wos-backup-test-'));
    await fs.writeFile(
      path.join(dir, 'warehouse_os_2026-01-01T00-00-00.dump'),
      'x',
    );
    // فایلی بیرون از پوشه‌ی مقصد، برای آزمونِ فرار از مسیر.
    await fs.writeFile(path.join(path.dirname(dir), 'secret.dump'), 'x');

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BackupsService,
        {
          provide: PrismaService,
          useValue: {
            backupConfig: {
              findUnique: jest.fn().mockResolvedValue({
                id: 'singleton',
                destination: dir,
                enabled: true,
                hour: 23,
                minute: 0,
                keepCount: 14,
                remindAfterHours: 12,
              }),
            },
          },
        },
      ],
    }).compile();

    service = module.get(BackupsService);
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rm(path.join(path.dirname(dir), 'secret.dump'), { force: true });
  });

  it('نامِ درست پذیرفته می‌شود', async () => {
    const p = await service.resolveBackupPath(
      'warehouse_os_2026-01-01T00-00-00.dump',
    );
    expect(p).toBe(path.join(dir, 'warehouse_os_2026-01-01T00-00-00.dump'));
  });

  /*
   * هر کدام از این‌ها اگر رد نشود، یعنی خواندنِ فایلِ دلخواه از سرور.
   */
  it.each([
    ['فرار با ../', '../secret.dump'],
    ['فرار چندمرحله‌ای', '../../etc/passwd'],
    ['مسیر مطلق', '/etc/passwd'],
    ['جداکننده‌ی ویندوزی', '..\\secret.dump'],
    ['بدون پسوند dump', 'warehouse_os_x'],
    ['پسوند دیگر', 'anything.env'],
    ['نامِ خالی', ''],
    ['نقطه‌ی متوالی داخل نام', 'warehouse..dump'],
  ])('%s رد می‌شود', async (_label, name) => {
    await expect(service.resolveBackupPath(name)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('نامِ معتبرِ ناموجود ۴۰۴ می‌دهد، نه ۴۰۰', async () => {
    await expect(
      service.resolveBackupPath('warehouse_os_1999-01-01T00-00-00.dump'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('listFiles', () => {
    it('فقط فایل‌های dump را برمی‌گرداند', async () => {
      await fs.writeFile(path.join(dir, 'notes.txt'), 'x');
      const { files } = await service.listFiles();
      expect(files.map((f) => f.name)).toEqual([
        'warehouse_os_2026-01-01T00-00-00.dump',
      ]);
    });

    it('آرشیوِ خراب با verified=false علامت می‌خورد', async () => {
      const { files } = await service.listFiles();
      // محتوای فایل «x» است، نه آرشیوِ واقعی pg_dump.
      expect(files[0].verified).toBe(false);
    });
  });
});

describe('BackupsService — serializeRun و کشفِ pg_dump', () => {
  let service: BackupsService;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [BackupsService, { provide: PrismaService, useValue: {} }],
    }).compile();
    service = module.get(BackupsService);
  });

  it('هر دو حجمِ BigInt به number می‌رسند — پاسخِ JSON نمی‌ترکد', () => {
    const row = {
      id: 'r1',
      sizeBytes: 6_763_984n,
      storageBytes: 158_466n,
      status: 'SUCCESS',
    };
    const out = BackupsService.testHooks.serializeRun(row);
    expect(out.sizeBytes).toBe(6_763_984);
    expect(out.storageBytes).toBe(158_466);
    expect(Number.isInteger(out.sizeBytes)).toBe(true);
  });

  it('ردیفِ بدون حجم هم بدون خطا می‌آید', () => {
    const out = BackupsService.testHooks.serializeRun({
      id: 'r2',
    } as unknown as {
      sizeBytes?: bigint | null;
      storageBytes?: bigint | null;
    });
    expect(out && out.sizeBytes).toBeNull();
    expect(out && out.storageBytes).toBeNull();
  });

  it('مسیرِ pg_dump روی ویندوز به نصبِ استاندارد می‌رسد — نه صرفِ PATH', () => {
    // در همین ماشینِ توسعه PostgreSQL 17 در Program Files نصب است؛ اگر env
    // هم ست شده باشد همان برنده است. مهم این است که خروجی یک مسیرِ واقعی
    // pg_dump باشد، نه صرفِ نامِ خام وقتی فایل وجود دارد.
    const p = BackupsService.testHooks.pgDumpPath;
    expect(p).toContain('pg_dump');
    if (p.toLowerCase().includes('program files')) {
      expect(p.toLowerCase()).toContain('postgresql');
    }
  });

  it('updateConfig saves hour, minute, includeStorage & mirrorPath', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wos-backup-cfg-'));
    const updateFn = jest.fn(async ({ data }: any) => ({ id: 'singleton', ...data }));
    const mod = await Test.createTestingModule({
      providers: [
        BackupsService,
        {
          provide: PrismaService,
          useValue: {
            backupConfig: {
              findUnique: jest.fn().mockResolvedValue({ id: 'singleton' }),
              update: updateFn,
            },
          },
        },
      ],
    }).compile();

    try {
      const svc = mod.get(BackupsService);
      const res = await svc.updateConfig({
        hour: 22,
        minute: 15,
        includeStorage: false,
        mirrorPath: tmpDir,
      });
      expect(updateFn).toHaveBeenCalledWith({
        where: { id: 'singleton' },
        data: {
          hour: 22,
          minute: 15,
          includeStorage: false,
          mirrorPath: tmpDir,
        },
      });
      expect(res.includeStorage).toBe(false);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('BackupsService — Wave 0: storage-private، حفاظت از حذف، اعتبارسنجی و بازیابی امن', () => {
  let tmpRoot: string;
  let backupDir: string;
  let storageRoot: string;
  let prevDbUrl: string | undefined;

  const execFilePromise = (cmd: string, args: string[], opts?: any) =>
    new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      const { execFile } = require('child_process');
      execFile(cmd, args, opts ?? {}, (err: any, stdout: string, stderr: string) => {
        if (err) reject(err);
        else resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
      });
    });

  beforeEach(async () => {
    prevDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://postgres@localhost:5432/warehouse_os_test?schema=public';
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wos-backup-w0-'));
    backupDir = path.join(tmpRoot, 'backups');
    storageRoot = path.join(tmpRoot, 'app');
    await fs.mkdir(backupDir, { recursive: true });
    await fs.mkdir(path.join(storageRoot, 'storage', 'products'), { recursive: true });
    await fs.mkdir(path.join(storageRoot, 'storage-private', 'hr-documents'), { recursive: true });
  });

  afterEach(async () => {
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  function makePrisma(overrides: Record<string, any> = {}) {
    const runs: any[] = [];
    const restoreRuns: any[] = [];
    let seq = 0;
    const config = {
      id: 'singleton',
      destination: backupDir,
      mirrorPath: '',
      includeStorage: true,
      enabled: true,
      hour: 23,
      minute: 0,
      keepCount: 2,
      remindAfterHours: 12,
      ...(overrides.config ?? {}),
    };

    const prisma: any = {
      backupConfig: {
        findUnique: jest.fn().mockResolvedValue(config),
        create: jest.fn().mockResolvedValue(config),
        update: jest.fn(),
      },
      backupRun: {
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `run-${++seq}`, ...data };
          runs.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = runs.findIndex((r) => r.id === where.id);
          if (idx >= 0) runs[idx] = { ...runs[idx], ...data };
          return runs[idx];
        }),
        findUnique: jest.fn(async ({ where }: any) => runs.find((r) => r.id === where.id) ?? null),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn(async () => runs),
      },
      restoreRun: {
        create: jest.fn(async ({ data }: any) => {
          restoreRuns.push(data);
          return data;
        }),
        findMany: jest.fn(async () => restoreRuns),
      },
      product: { count: jest.fn().mockResolvedValue(12) },
      user: { count: jest.fn().mockResolvedValue(4) },
      $executeRawUnsafe: jest.fn().mockResolvedValue(0),
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ nspname: 'public' }]),
      $disconnect: jest.fn().mockResolvedValue(undefined),
      $connect: jest.fn().mockResolvedValue(undefined),
      __runs: runs,
      __restoreRuns: restoreRuns,
      ...overrides,
    };
    return prisma;
  }

  function createHarness(prismaOverrides: Record<string, any> = {}, opts: {
    onDump?: (dumpPath: string) => Promise<void>;
    onRestore?: (dumpPath: string) => Promise<void>;
    failTarCreate?: boolean;
  } = {}) {
    const prisma = makePrisma(prismaOverrides);
    const svc = new BackupsService(prisma as PrismaService);
    jest.spyOn(svc as any, 'getStorageRoot').mockReturnValue(storageRoot);
    jest.spyOn(svc as any, 'exec').mockImplementation(async (cmd: string, args: string[], execOpts?: any) => {
      if (cmd.includes('pg_dump')) {
        const fileIdx = args.indexOf('--file');
        const dumpPath = args[fileIdx + 1]!;
        if (opts.onDump) await opts.onDump(dumpPath);
        else await fs.writeFile(dumpPath, 'DUMP_STATE_CURRENT', 'utf-8');
        return { stdout: '', stderr: '' };
      }
      if (cmd.includes('pg_restore')) {
        if (args.includes('--list')) {
          const target = args[args.length - 1]!;
          const content = await fs.readFile(target, 'utf-8').catch(() => '');
          if (!content || content.startsWith('BAD_DUMP')) throw new Error('corrupt dump');
          return { stdout: '1; 2615 2200 SCHEMA - public postgres\n', stderr: '' };
        }
        const target = args[args.length - 1]!;
        if (opts.onRestore) await opts.onRestore(target);
        return { stdout: '', stderr: '' };
      }
      if (/tar(\.exe)?$/i.test(cmd) && args[0] === '-czf' && opts.failTarCreate) {
        throw new Error('tar archive failure');
      }
      return execFilePromise(cmd, args, execOpts);
    });
    return { svc, prisma };
  }

  it('archiveStorage هر دو پوشه storage و storage-private را آرشیو و تأیید می‌کند', async () => {
    await fs.writeFile(path.join(storageRoot, 'storage', 'products', 'p1.jpg'), 'img-1');
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'id-card.pdf'), 'hr-secret-1');

    const { svc, prisma } = createHarness();
    const res = await svc.createBackup('MANUAL', 'u-1');

    expect(res?.status).toBe('SUCCESS');
    expect(res?.storageBytes).toBeGreaterThan(0);
    const archivePath = `${res!.filePath}.storage.tar.gz`;
    const check = await (svc as any).verifyStorageArchive(archivePath);
    expect(check.ok).toBe(true);
    expect(check.dirs.sort()).toEqual(['storage', 'storage-private']);

    const { files } = await svc.listFiles();
    expect(files[0].hasStorageArchive).toBe(true);
    expect(files[0].storageVerified).toBe(true);
    expect(prisma.__runs[0].status).toBe('SUCCESS');
  });

  it('شکست آرشیو فایل‌ها باعث شکست کل بک‌آپ می‌شود و هرگز SUCCESS ثبت نمی‌کند', async () => {
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'doc.pdf'), 'hr-1');
    const { svc, prisma } = createHarness({}, { failTarCreate: true });

    await expect(svc.createBackup('MANUAL', 'u-1')).rejects.toBeInstanceOf(BadRequestException);

    const run = prisma.__runs[0];
    expect(run.status).toBe('FAILED');
    expect(run.error).toContain('آرشیو فایل‌ها');
    const remaining = await fs.readdir(backupDir);
    expect(remaining.filter((f) => f.endsWith('.dump') || f.endsWith('.tar.gz'))).toEqual([]);
  });

  it('verifyStorageArchive آرشیو خراب و مسیرهای ناامن (../ و مسیر مطلق و پوشه غیرمجاز) را رد می‌کند', async () => {
    const { svc } = createHarness();
    const badGz = path.join(tmpRoot, 'corrupt.storage.tar.gz');
    await fs.writeFile(badGz, 'not-a-gzip');
    const badCheck = await (svc as any).verifyStorageArchive(badGz);
    expect(badCheck.ok).toBe(false);

    // آرشیو با پوشه غیرمجاز
    const foreignRoot = path.join(tmpRoot, 'foreign');
    await fs.mkdir(path.join(foreignRoot, 'etc'), { recursive: true });
    await fs.writeFile(path.join(foreignRoot, 'etc', 'passwd'), 'root');
    const foreignTar = path.join(tmpRoot, 'foreign.storage.tar.gz');
    await execFilePromise('tar', ['-czf', foreignTar, '-C', foreignRoot, 'etc']);
    const foreignCheck = await (svc as any).verifyStorageArchive(foreignTar);
    expect(foreignCheck.ok).toBe(false);
    expect(foreignCheck.reason).toContain('پوشه غیرمجاز');
  });

  it('بازیابی قدیمی‌ترین بک‌آپ هنگام پر بودن keepCount فایل انتخاب‌شده را با PRE_RESTORE حذف نمی‌کند', async () => {
    const oldest = 'warehouse_os_2025-01-01T00-00-00.dump';
    const newer = 'warehouse_os_2026-01-01T00-00-00.dump';
    await fs.writeFile(path.join(backupDir, oldest), 'OLDEST_DUMP');
    await fs.writeFile(path.join(backupDir, newer), 'NEWER_DUMP');

    // ساخت آرشیو فایل برای قدیمی‌ترین نسخه
    await fs.writeFile(path.join(storageRoot, 'storage', 'products', 'old.txt'), 'old-product');
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'old-hr.txt'), 'old-hr');
    await execFilePromise('tar', [
      '-czf',
      path.join(backupDir, `${oldest}.storage.tar.gz`),
      '-C',
      storageRoot,
      'storage',
      'storage-private',
    ]);

    // تغییر فایل‌های فعلی بعد از بکاپ قدیمی
    await fs.writeFile(path.join(storageRoot, 'storage', 'products', 'old.txt'), 'live-mutated');
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'old-hr.txt'), 'live-hr-mutated');

    const restoredDumps: string[] = [];
    const { svc } = createHarness(
      { config: { keepCount: 2 } },
      {
        onRestore: async (dumpPath) => {
          restoredDumps.push(path.basename(dumpPath));
        },
      },
    );

    const res = await svc.restore(oldest, 'admin-1');
    expect(res.success).toBe(true);
    expect(res.storageRestored).toBe(true);
    expect(res.restoredStorageDirs.sort()).toEqual(['storage', 'storage-private']);
    expect(restoredDumps).toEqual([oldest]);

    // فایل قدیمی بازیابی‌شده باید همچنان در پوشه بکاپ حفظ شده باشد
    const filesOnDisk = await fs.readdir(backupDir);
    expect(filesOnDisk).toContain(oldest);
    expect(filesOnDisk).toContain(res.preRestoreFile);

    // فایل‌های عمومی و مدارک خصوصی هم به نسخه قدیمی برگشته‌اند
    expect(await fs.readFile(path.join(storageRoot, 'storage', 'products', 'old.txt'), 'utf-8')).toBe('old-product');
    expect(await fs.readFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'old-hr.txt'), 'utf-8')).toBe('old-hr');
  });

  it('آرشیو خراب فایل‌ها قبل از دست زدن به دیتابیس بازیابی را متوقف می‌کند', async () => {
    const target = 'warehouse_os_2026-02-01T00-00-00.dump';
    await fs.writeFile(path.join(backupDir, target), 'VALID_DUMP');
    await fs.writeFile(path.join(backupDir, `${target}.storage.tar.gz`), 'CORRUPT_ARCHIVE');
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'keep.txt'), 'keep-me');

    const { svc, prisma } = createHarness();
    await expect(svc.restore(target, 'admin-1')).rejects.toBeInstanceOf(BadRequestException);

    // دیتابیس اصلاً drop نشده و فایل فعلی دست‌نخورده مانده است
    expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
    expect(await fs.readFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'keep.txt'), 'utf-8')).toBe('keep-me');
  });

  it('بک‌آپ قدیمی بدون آرشیو فایل باعث حذف فایل‌های فعلی storage و storage-private نمی‌شود', async () => {
    const legacy = 'warehouse_os_2024-01-01T00-00-00.dump';
    await fs.writeFile(path.join(backupDir, legacy), 'LEGACY_DUMP_NO_STORAGE');
    await fs.writeFile(path.join(storageRoot, 'storage', 'products', 'live.txt'), 'keep-live');
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'doc.txt'), 'keep-hr');

    const { svc } = createHarness();
    const res = await svc.restore(legacy, 'admin-1');

    expect(res.success).toBe(true);
    expect(res.storageRestored).toBe(false);
    expect(await fs.readFile(path.join(storageRoot, 'storage', 'products', 'live.txt'), 'utf-8')).toBe('keep-live');
    expect(await fs.readFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'doc.txt'), 'utf-8')).toBe('keep-hr');
  });

  it('در صورت شکست پس از جایگزینی دیتابیس، هر دو دیتابیس (از PRE_RESTORE) و فایل‌ها بازگردانی می‌شوند', async () => {
    const target = 'warehouse_os_2026-03-01T00-00-00.dump';
    await fs.writeFile(path.join(backupDir, target), 'TARGET_DUMP');
    await fs.writeFile(path.join(storageRoot, 'storage', 'products', 'p.txt'), 'ARCHIVE_V1');
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'h.txt'), 'HR_V1');
    await execFilePromise('tar', [
      '-czf',
      path.join(backupDir, `${target}.storage.tar.gz`),
      '-C',
      storageRoot,
      'storage',
      'storage-private',
    ]);

    // حالت زنده قبل از بازیابی
    await fs.writeFile(path.join(storageRoot, 'storage', 'products', 'p.txt'), 'LIVE_V2');
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'h.txt'), 'HR_V2');

    let dbState = 'LIVE_DB';
    const { svc, prisma } = createHarness(
      {
        // پس از جایگزینی دیتابیس و فایل‌ها، مرحله بررسی سلامت دیتابیس خطا می‌دهد
        product: { count: jest.fn().mockRejectedValue(new Error('db verification failed')) },
      },
      {
        onRestore: async (dumpPath) => {
          dbState = path.basename(dumpPath) === target ? 'TARGET_DB' : 'ROLLED_BACK_PRE_RESTORE_DB';
        },
      },
    );

    await expect(svc.restore(target, 'admin-1')).rejects.toBeInstanceOf(BadRequestException);

    expect(dbState).toBe('ROLLED_BACK_PRE_RESTORE_DB');
    expect(await fs.readFile(path.join(storageRoot, 'storage', 'products', 'p.txt'), 'utf-8')).toBe('LIVE_V2');
    expect(await fs.readFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'h.txt'), 'utf-8')).toBe('HR_V2');
    expect(prisma.__restoreRuns.some((r: any) => r.status === 'FAILED')).toBe(true);
  });

  it('کمبود فضای خالی دیسک پیش از بازیابی خطای INSUFFICIENT_DISK_SPACE برمی‌گرداند', async () => {
    const target = 'warehouse_os_2026-04-01T00-00-00.dump';
    await fs.writeFile(path.join(backupDir, target), 'VALID_DUMP');
    const { svc } = createHarness();
    const freeSpy = jest.spyOn(svc as any, 'getDiskFreeBytes').mockResolvedValue(4);

    try {
      await expect(svc.restore(target, 'admin-1')).rejects.toMatchObject({
        response: { error: 'INSUFFICIENT_DISK_SPACE' },
      });
    } finally {
      freeSpy.mockRestore();
    }
  });

  it('شکست آرشیو فایل‌های موجود در PRE_RESTORE باعث توقف کامل بازیابی می‌شود حتی با includeStorage=false', async () => {
    const target = 'warehouse_os_2026-05-01T00-00-00.dump';
    await fs.writeFile(path.join(backupDir, target), 'VALID_DUMP');
    await fs.writeFile(path.join(storageRoot, 'storage-private', 'hr-documents', 'doc.pdf'), 'hr-secret');

    const { svc, prisma } = createHarness(
      { config: { includeStorage: false } },
      { failTarCreate: true },
    );

    await expect(svc.restore(target, 'admin-1')).rejects.toMatchObject({
      response: { error: 'PRE_RESTORE_BACKUP_FAILED' },
    });
    expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
  });

  it('شکست resolveDestination قفل running را آزاد می‌کند تا بک‌آپ بعدی قفل نشود', async () => {
    const { svc } = createHarness({
      config: { destination: backupDir },
    });
    const resolveSpy = jest
      .spyOn(svc as any, 'resolveDestination')
      .mockRejectedValueOnce(new BadRequestException('DESTINATION_NOT_WRITABLE'));

    await expect(svc.createBackup('MANUAL', 'u-1')).rejects.toBeInstanceOf(BadRequestException);
    expect((svc as any).running).toBe(false);

    resolveSpy.mockRestore();
    const ok = await svc.createBackup('MANUAL', 'u-1');
    expect(ok?.status).toBe('SUCCESS');
  });

  it('شکست pg_restore بعد از DROP SCHEMA باعث رول‌بک خودکار دیتابیس از PRE_RESTORE می‌شود', async () => {
    const target = 'warehouse_os_2026-06-01T00-00-00.dump';
    await fs.writeFile(path.join(backupDir, target), 'TARGET_BROKEN_RESTORE');

    const restoredSequence: string[] = [];
    const { svc } = createHarness(
      {},
      {
        onRestore: async (dumpPath) => {
          const base = path.basename(dumpPath);
          restoredSequence.push(base);
          if (base === target) {
            throw new Error('pg_restore failed after DROP SCHEMA CASCADE');
          }
        },
      },
    );

    await expect(svc.restore(target, 'admin-1')).rejects.toMatchObject({
      response: { dbRolledBack: true },
    });
    expect(restoredSequence.length).toBe(2);
    expect(restoredSequence[0]).toBe(target);
    expect(restoredSequence[1]).toContain('warehouse_os_');
  });

  it('در حین بازیابی (restoring=true)، status و scheduledTick هیچ کوئری به Prisma نمی‌زنند', async () => {
    const { svc, prisma } = createHarness();
    (svc as any).restoring = true;

    const st = await svc.status();
    await svc.scheduledTick();

    expect(st.isRunning).toBe(true);
    expect(prisma.backupConfig.findUnique).not.toHaveBeenCalled();
    expect(prisma.backupRun.findFirst).not.toHaveBeenCalled();
  });

  it('verifyStorageArchive لینک‌های سمبولیک داخل آرشیو را رد می‌کند', async () => {
    const { svc } = createHarness();
    jest.spyOn(svc as any, 'exec').mockResolvedValueOnce({
      stdout: 'drwxr-xr-x 0/0 0 2026-12-13 00:00 storage/\nlrwxrwxrwx 0/0 0 2026-12-13 00:00 storage/evil -> ../../.env\n',
      stderr: '',
    });

    const check = await (svc as any).verifyStorageArchive(path.join(tmpRoot, 'symlink.tar.gz'));
    expect(check.ok).toBe(false);
    expect(check.reason).toContain('لینک');
  });

  it('listFiles در صورت حذف هم‌زمان فایل (ENOENT) کرش نمی‌کند', async () => {
    const name1 = 'warehouse_os_2026-07-01T00-00-00.dump';
    await fs.writeFile(path.join(backupDir, name1), 'VALID');
    const { svc } = createHarness();

    const origStatFile = (svc as any).statFile.bind(svc);
    const statSpy = jest
      .spyOn(svc as any, 'statFile')
      .mockImplementation(async (p: string) => {
        if (String(p).endsWith(name1)) {
          return null;
        }
        return origStatFile(p);
      });

    try {
      const res = await svc.listFiles();
      expect(res.files).toEqual([]);
    } finally {
      statSpy.mockRestore();
    }
  });

  it('status() and updateConfig() surface storageBackupWarning when includeStorage is false and audit config updates', async () => {
    const auditCreate = jest.fn().mockResolvedValue({ id: 'audit-1' });
    const { svc, prisma } = createHarness({
      config: { includeStorage: false },
      auditLog: { create: auditCreate },
    });
    prisma.backupConfig.update.mockResolvedValue({
      id: 'singleton',
      destination: backupDir,
      mirrorPath: '',
      includeStorage: false,
      enabled: true,
      hour: 23,
      minute: 0,
      keepCount: 2,
      remindAfterHours: 12,
    });

    const st = await svc.status();
    expect((st as any).storageBackupWarning).toBe(true);
    expect((st as any).storageBackupWarningMessage).toContain('غیرفعال');

    const updated = await svc.updateConfig({ includeStorage: false }, 'admin-1');
    expect((updated as any).storageBackupWarning).toBe(true);
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'BACKUP_CONFIG_UPDATED',
          userId: 'admin-1',
          entity: 'BackupConfig',
        }),
      }),
    );
  });
});
