const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const STANDARD_STATIONS = [
  {
    code: 'SAW',
    name: 'ایستگاه ۱: برش و سایزینگ پانل (Panel Saw)',
    description: 'برش دقیق ورق‌های ام‌دی‌اف و تفکیک قطعات بر اساس نقشه کات‌رایت و نستینگ',
    hourlyRate: 850000,
    capacityMinutesPerDay: 480,
    color: '#2563eb', // آبی
    icon: 'Scissors',
    sortOrder: 1,
    requiresInspection: false, // نقطه شروع خط تولید
    operatorPersonnelCode: 'EMP-104', // بهروز نجارزاده
  },
  {
    code: 'EDGE',
    name: 'ایستگاه ۲: نوار لبه‌چسبان (PVC Edgebanding)',
    description: 'نوارکاری لبه‌های ۴ گانه قطعات با نوارهای ۱ میل و ۲ میل پی‌وی‌سی و فرز پرداخت',
    hourlyRate: 750000,
    capacityMinutesPerDay: 480,
    color: '#d97706', // کهربایی
    icon: 'Layers',
    sortOrder: 2,
    requiresInspection: true,
    operatorPersonnelCode: 'EMP-105', // رضا باقری
  },
  {
    code: 'CNC',
    name: 'ایستگاه ۳: ماشین‌کاری و سوراخ‌کاری CNC',
    description: 'سوراخ‌کاری جای لولا گازور، اتصالات الیت، شیار فیبر ۳ میل و طرح‌های منبت/روتر',
    hourlyRate: 1100000,
    capacityMinutesPerDay: 480,
    color: '#7c3aed', // بنفش
    icon: 'Cpu',
    sortOrder: 3,
    requiresInspection: true,
    operatorPersonnelCode: 'EMP-106', // مجید کاظمی
  },
  {
    code: 'FINISH',
    name: 'ایستگاه ۴: پرداخت، سنباده و رنگ/وکیوم (Finishing)',
    description: 'سنباده‌کاری کلاف، آستری، پاشش رنگ پلی‌اورتان و پرس روکش ممبران وکیوم',
    hourlyRate: 950000,
    capacityMinutesPerDay: 480,
    color: '#db2777', // صورتی
    icon: 'Flame',
    sortOrder: 4,
    requiresInspection: true,
    operatorPersonnelCode: 'EMP-107', // علی قنبری
  },
  {
    code: 'ASSM',
    name: 'ایستگاه ۵: مونتاژ و یراق‌بندی یونیت‌ها (Assembly)',
    description: 'سرهم‌بندی اسکلت یونیت‌ها، نصب ریل کشو، جک‌های اتوبوسی، لولا و پایه‌ها',
    hourlyRate: 700000,
    capacityMinutesPerDay: 480,
    color: '#059669', // سبز زمردی
    icon: 'Wrench',
    sortOrder: 5,
    requiresInspection: true,
    operatorPersonnelCode: 'EMP-1002', // جواد فراهانی
  },
  {
    code: 'QC_PACK',
    name: 'ایستگاه ۶: کنترل کیفیت، برچسب و بسته‌بندی (QC & Packaging)',
    description: 'بازبینی نهایی ابعاد، بدون خط و خش بودن، بسته‌بندی ضدضربه و صدور برچسب تحویل',
    hourlyRate: 650000,
    capacityMinutesPerDay: 480,
    color: '#0284c7', // آبی فیروزه‌ای
    icon: 'ShieldCheck',
    sortOrder: 6,
    requiresInspection: true,
    operatorPersonnelCode: 'EMP-1001', // علیرضا سلیمانی
  },
  {
    code: 'INST',
    name: 'ایستگاه ۷: اعزام و نصب نهایی در محل پروژه (Installation)',
    description: 'بارگیری، اعزام نصاب به محل پروژه مشتری و دریافت امضای رضایت دیجیتال کارفرما',
    hourlyRate: 900000,
    capacityMinutesPerDay: 480,
    color: '#ea580c', // نارنجی
    icon: 'Truck',
    sortOrder: 7,
    requiresInspection: true,
    operatorPersonnelCode: 'EMP-101', // کامران شایسته
  },
];

async function main() {
  console.log('=== SEEDING CUSTOMIZABLE WORKSTATIONS & ROUTING ===');

  const employees = await prisma.employee.findMany({
    include: { user: true },
  });
  console.log(`Found ${employees.length} employees.`);

  for (const st of STANDARD_STATIONS) {
    const emp = employees.find((e) => e.personnelCode === st.operatorPersonnelCode);
    const assignedUserId = emp?.userId || null;
    const assignedUserName = emp ? `${emp.firstName} ${emp.lastName}` : null;

    const workstation = await prisma.workstation.upsert({
      where: { code: st.code },
      create: {
        code: st.code,
        name: st.name,
        description: st.description,
        hourlyRate: st.hourlyRate,
        capacityMinutesPerDay: st.capacityMinutesPerDay,
        color: st.color,
        icon: st.icon,
        sortOrder: st.sortOrder,
        requiresInspection: st.requiresInspection,
        assignedUserId,
        assignedUserName,
        status: 'IDLE',
        isActive: true,
      },
      update: {
        name: st.name,
        description: st.description,
        hourlyRate: st.hourlyRate,
        capacityMinutesPerDay: st.capacityMinutesPerDay,
        color: st.color,
        icon: st.icon,
        sortOrder: st.sortOrder,
        requiresInspection: st.requiresInspection,
        assignedUserId,
        assignedUserName,
        isActive: true,
      },
    });

    console.log(`✓ Workstation [${st.code}] upserted: ${st.name} -> Operator: ${assignedUserName || 'None'}`);
  }

  // Update existing ProductionOrders with standard custom route if empty
  const defaultRoute = ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK', 'INST'];
  const orders = await prisma.productionOrder.findMany({
    where: { customRoute: { isEmpty: true } },
  });

  console.log(`Found ${orders.length} orders needing customRoute.`);
  for (const o of orders) {
    await prisma.productionOrder.update({
      where: { id: o.id },
      data: {
        customRoute: defaultRoute,
        estimatedMinutes: 240, // ۴ ساعت میانگین
        currentStationStartedAt: new Date(),
      },
    });
  }

  // Update CuttingListItems with default station and print logs
  const parts = await prisma.cuttingListItem.findMany({
    take: 50,
  });
  for (const p of parts) {
    const currentCode = p.isAssembled ? 'QC_PACK' : p.isCncDone ? 'ASSM' : p.isEdged ? 'CNC' : p.isCut ? 'EDGE' : 'SAW';
    await prisma.cuttingListItem.update({
      where: { id: p.id },
      data: {
        currentStationCode: currentCode,
        printCount: p.printCount || 1,
        lastPrintedAt: new Date(),
      },
    });
  }

  console.log('✅ WORKSTATIONS & ROUTING INITIALIZATION COMPLETE!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
