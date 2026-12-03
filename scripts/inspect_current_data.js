const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function inspect() {
  const counts = {
    customers: await prisma.customer.count(),
    customerPhones: await prisma.customerPhone.count(),
    productionOrders: await prisma.productionOrder.count(),
    cuttingListItems: await prisma.cuttingListItem.count(),
    woodOrderProfiles: await prisma.woodOrderProfile.count(),
    installationOrders: await prisma.installationOrder.count(),
    inboundReceipts: await prisma.inboundReceipt.count(),
    projectContracts: await prisma.projectContract.count(),
    projectPosts: await prisma.projectPost.count(),
    woodOffcuts: await prisma.woodOffcut.count(),
    paintMixingBatches: await prisma.paintMixingBatch.count(),
    workshopTools: await prisma.workshopTool.count(),
    suppliers: await prisma.supplier.count(),
    users: await prisma.user.count(),
    employees: await prisma.employee.count(),
    warehouses: await prisma.warehouse.count(),
    locations: await prisma.location.count(),
    inventory: await prisma.inventory.count(),
    inventoryLogs: await prisma.inventoryLog.count(),
    saleInvoices: await prisma.saleInvoice.count(),
    quotations: await prisma.quotation.count(),
    blankQuotations: await prisma.blankQuotation.count(),
    payments: await prisma.payment.count(),
    cheques: await prisma.cheque.count(),
    receipts: await prisma.receipt.count(),
    customerLedgers: await prisma.customerLedger.count(),
  };

  console.log('--- Current Data Snapshot ---');
  console.table(counts);

  const warehouses = await prisma.warehouse.findMany();
  console.log('Current Warehouses:', warehouses);
}

inspect().finally(() => prisma.$disconnect());
