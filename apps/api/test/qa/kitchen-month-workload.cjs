const fs = require('fs');
const assert = require('node:assert/strict');
const {
  WoodIndustryService,
} = require('../../src/wood-industry/wood-industry.service');
const {
  WorkshopPackingService,
} = require('../../src/wood-industry/workshop-packing.service');
const {
  SheetReceiptsService,
} = require('../../src/wood-industry/sheet-receipts.service');
const {
  InventoryOperationService,
} = require('../../src/inventory-operation/inventory-operation.service');
const { EventsGateway } = require('../../src/realtime/events.gateway');
const { JwtService } = require('@nestjs/jwt');
const { HrService } = require('../../src/hr/hr.service');
module.exports = async function (db, database) {
  if (
    !/^kardo_month_qa_\d+$/.test(database) ||
    new URL(process.env.DATABASE_URL).pathname !== '/' + database
  )
    throw Error('QA only');
  const wood = new WoodIndustryService(db),
    hr = new HrService(db),
    events = new EventsGateway(new JwtService());
  const stock = new InventoryOperationService(db, events),
    sheets = new SheetReceiptsService(db, stock, wood, events),
    packing = new WorkshopPackingService(db, stock);
  const report = { database, orders: [], people: [] };
  try {
    await db.$executeRawUnsafe('CREATE SEQUENCE workshop_piece_code_seq');
    const warehouse = await db.warehouse.create({
      data: { code: 'MDF-MAIN', name: 'QA' },
    });
    const type = await db.locationType.create({
      data: { warehouseId: warehouse.id, name: 'Rack', depth: 1 },
    });
    const loc = await db.location.create({
      data: {
        warehouseId: warehouse.id,
        typeId: type.id,
        name: 'QA',
        code: 'QA',
        barcode: 'QA',
        path: 'QA',
        depth: 1,
      },
    });
    const material = await db.product.create({
      data: { name: 'MDF', sku: 'MDF', unit: 'sheet' },
    });
    const product = await db.product.create({
      data: { name: 'Kitchen', sku: 'KIT' },
    });
    const supplies = {};
    for (const [name, unit] of Object.entries({
      veneer: 'm2',
      glue: 'g',
      paint: 'g',
      hardware: 'set',
    })) {
      const item = await db.product.create({ data: { name, unit, sku: name } });
      supplies[name] = await db.inventory.create({
        data: { productId: item.id, locationId: loc.id, quantity: 100000 },
      });
    }
    report.materials = {};
    const inventory = await db.inventory.create({
      data: { productId: material.id, locationId: loc.id, quantity: 0 },
    });
    const partner = await db.customer.create({
      data: { firstName: 'QA partner' },
    });
    const account = await db.treasuryAccount.create({ data: { name: 'QA' } });
    const period = await hr.createPayrollPeriod(1405, 9);
    const roles = ['OFFICE', 'SAW', 'CNC', 'PAINT', 'VACUUM', 'ASSM', 'HELP'];
    const actors = {},
      stations = {};
    for (const [index, role] of roles.entries()) {
      const user = await db.user.create({
        data: {
          username: role,
          fullName: role,
          password: 'unused',
          role: 'STAFF',
        },
      });
      actors[role] = { userId: user.id, username: role, role: 'STAFF' };
      const employee = await hr.createEmployee({
        firstName: 'QA',
        lastName: role,
        personnelCode: role,
        nationalId: String(9000000000 + index),
        mobile: '0900000000' + index,
        jobTitle: role,
        userId: user.id,
      });
      const daily = 3000000 + index * 100000;
      await hr.createContract({
        employeeId: employee.id,
        contractNumber: role,
        startDate: '2026-11-22',
        baseMonthlySalary: daily * 30,
        baseDailySalary: daily,
        housingAllowance: 0,
        groceryAllowance: 0,
      });
      if (role === 'VACUUM') {
        const leave = await hr.createLeave({
          employeeId: employee.id,
          leaveType: 'HOURLY',
          startDate: '2026-12-01',
          endDate: '2026-12-01',
          hours: 4,
        });
        await hr.updateLeaveStatus(leave.id, { status: 'APPROVED' });
      }
      const days = role === 'HELP' ? 2 : 30,
        overtime = role === 'CNC' ? 2 : 0;
      const slip = await hr.calculatePayrollSlip({
        employeeId: employee.id,
        periodId: period.id,
        workingDays: days,
        overtimeHours: overtime,
      });
      const gross =
        days * daily + Math.round(((overtime * daily * 30) / 220) * 1.4);
      assert.equal(slip.netPayable, gross - Math.round(gross * 0.07));
      report.people.push({
        role,
        attendanceHours:
          role === 'HELP' ? 16 : role === 'VACUUM' ? 196 : 200 + overtime,
        gross,
        net: slip.netPayable,
        leaveDays: slip.leaveDays,
      });
      if (!['OFFICE', 'HELP'].includes(role))
        stations[role] = await wood.createWorkstation({
          code: role,
          name: role,
          assignedUserId: role === 'ASSM' ? undefined : user.id,
        });
    }
    stations.QC_PACK = await wood.createWorkstation({
      code: 'QC_PACK',
      name: 'QC',
    });
    for (let i = 1; i <= 20; i++) {
      const group = (i - 1) % 10,
        finish =
          group < 4 ? ['VACUUM'] : group < 8 ? ['PAINT'] : ['VACUUM', 'PAINT'];
      const n = 6 + (i % 3),
        count = n * 4,
        panels = count;
      const minutes = {
        OFFICE: 35,
        SAW: 15 + 3 * n,
        CNC: 20 + 5 * n,
        VACUUM: finish.includes('VACUUM') ? 25 + 8 * n : 0,
        PAINT: finish.includes('PAINT') ? 30 + 10 * n : 0,
        ASSM: 20 + 15 * n,
        QC_PACK: 12,
      };
      const route = ['SAW', 'CNC', ...finish, 'ASSM', 'QC_PACK'];
      const bom = await db.billOfMaterials.create({
        data: {
          code: 'B' + i,
          name: 'Kitchen ' + i,
          productId: product.id,
          items: {
            create: { materialId: material.id, quantity: n, unit: 'sheet' },
          },
          operations: {
            create: route.map((code, index) => ({
              workstationId: stations[code].id,
              step: index + 1,
              title: code,
              durationMinutes: minutes[code],
            })),
          },
        },
      });
      const customer = await db.customer.create({
        data: { firstName: 'QA ' + i },
      });
      const dto = {
        code: 'K' + i,
        projectTitle: 'Kitchen ' + i,
        customerId: customer.id,
        projectOrigin: i <= 10 ? 'COLLABORATOR_REFERRAL' : 'DIRECT',
        referrerId: i <= 10 ? partner.id : undefined,
        bomId: bom.id,
        initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
        dueDate: '1405/09/30',
        cuttingRows: [
          {
            partName: 'Control panels',
            materialType: 'MDF',
            lengthMm: 700,
            widthMm: 400,
            thicknessMm: 16,
            quantity: panels,
          },
        ],
      };
      const order = await wood.createWoodProductionOrder(dto);
      const contract = await wood.createOrUpdateProjectContract({
        productionOrderId: order.id,
        totalAmount: 10000000,
      });
      const payment = {
        contractId: contract.id,
        targetAccountId: account.id,
        amount: 3000000,
        trackingCode: 'T' + i,
      };
      await wood.recordProjectPayment(payment);
      if (i === 1) {
        assert.equal(
          (await db.productionOrder.findUnique({ where: { id: order.id } }))
            .status,
          'DRAFT',
        );
        await stock.execute({
          type: 'IN',
          productId: material.id,
          locationId: loc.id,
          quantity: 160,
          userId: actors.SAW.userId,
          clearNegative: false,
        });
        await wood.authorizeProductionRelease(
          order.id,
          { authorizedBy: 'QA' },
          { role: 'ADMIN' },
        );
        await wood.recordProjectPayment(payment);
      }
      const row = await db.cuttingListItem.findFirstOrThrow({
        where: { productionOrderId: order.id },
      });
      await sheets.record(order.id, actors.SAW.userId, {
        kind: 'issue',
        data: {
          productId: material.id,
          locationId: loc.id,
          lengthMm: 2800,
          widthMm: 1220,
          thicknessMm: 16,
          quantity: n,
          requestId: require('crypto').randomUUID(),
        },
      });
      if (i === 4) {
        const tool = await wood.createWorkshopTool({
          code: 'QA-CNC',
          name: 'QA bit',
          toolType: 'CNC',
          maxThreshold: 5,
        });
        await wood.recordToolUsage(tool.id, { addedMetersOrHours: 5 });
        await wood.sendToolToSharpening(tool.id);
        await wood.returnToolFromSharpening(tool.id);
        await wood.togglePauseOrder(order.id, {
          isPaused: true,
          reason: 'CNC tool',
        });
        await wood.togglePauseOrder(order.id, { isPaused: false });
      }
      const usage = {
        veneer: finish.includes('VACUUM') ? n + (i === 3 ? 1 : 0) : 0,
        glue: finish.includes('VACUUM') ? 150 * (n + (i === 3 ? 1 : 0)) : 0,
        paint: finish.includes('PAINT') ? 145 * n + (i === 7 ? 145 : 0) : 0,
        hardware: n,
      };
      for (const [name, qty] of Object.entries(usage))
        if (qty)
          await stock.execute({
            type: 'OUT',
            productId: supplies[name].productId,
            locationId: loc.id,
            quantity: qty,
            userId: actors.SAW.userId,
            note: order.code,
          });
      if (i === 5) {
        await wood.addStageUpdate(order.id, {
          stationCode: 'SAW',
          title: 'QA drawing revision 2',
          notes: 'one panel resized after cutting',
          operatorName: 'OFFICE',
        });
        await wood.createOffcut({
          materialType: 'MDF',
          lengthMm: 300,
          widthMm: 400,
          sourceOrderId: order.id,
        });
      }
      if (finish.includes('PAINT'))
        await wood.createPaintBatch({
          productionOrderId: order.id,
          colorCode: 'QA',
          coatingType: 'PU',
          surfaceAreaSqM: n,
          baseWeightGrams: n * 100,
          hardenerWeightGrams: n * 25,
          thinnerWeightGrams: n * 20,
          actualWeightGrams: usage.paint,
          curingMinutes: 180,
        });
      if (i <= 3)
        await wood.reprintPartBarcode(row.id, { reason: 'DAMAGED_LABEL' });
      for (let p = 1; p <= panels; p++) {
        const path = [
          'SAW',
          'CNC',
          finish[(p - 1) % finish.length],
          'ASSM',
          'QC_PACK',
        ];
        for (let j = 1; j < path.length; j++) {
          const from = path[j - 1],
            to = path[j];
          const hand = {
            productionOrderId: order.id,
            partId: row.id,
            pieceIndex: p,
            fromStationCode: from,
            toStationCode: to,
            status: 'ACCEPTED',
          };
          if (
            p === 1 &&
            ((i === 7 && from === 'PAINT') || (i === 3 && from === 'VACUUM'))
          )
            await wood.processStationHandover(
              {
                ...hand,
                status: 'DEFECT_REPORTED',
                defectReason: 'QA finish rework',
              },
              actors[from],
            );
          await wood.processStationHandover(
            hand,
            from === 'ASSM' && [10, 11].includes(i) && p % 2 === 0
              ? actors.HELP
              : actors[from],
          );
          if (i === 2 && j === 1 && p === 1)
            await wood.processStationHandover(hand, actors[from]);
        }
      }
      const pack = {
        stationCode: 'QC_PACK',
        packedPieces: Array.from(
          { length: panels },
          (_, x) => row.id + '-' + (x + 1),
        ),
      };
      assert.equal(
        (
          await packing.finish(
            order.id,
            { ...pack, packedPieces: [row.id + '-1'] },
            actors.ASSM,
          )
        ).completed,
        false,
      );
      assert.equal(
        (await packing.finish(order.id, pack, actors.ASSM)).completed,
        true,
      );
      await packing.finish(order.id, pack, actors.ASSM);
      if (i !== 20)
        await wood.recordProjectPayment({
          ...payment,
          amount: 7000000,
          trackingCode: 'F' + i,
        });
      const installation = await wood.createInstallationOrder({
        productionOrderId: order.id,
        customerId: customer.id,
        projectAddress: 'QA',
        customerName: 'QA',
        contactPhone: '000',
        scheduledDate: i === 20 ? '2026-12-23' : '2026-12-20',
      });
      if (i === 1)
        await wood.updateInstallationStatus(installation.id, {
          status: 'PARTIALLY_DELIVERED',
        });
      if (i > 1 && i < 20)
        await wood.savePublicSignature(order.trackingToken, {
          signatureData: 'data:image/png;base64,iVBORw0KGgo=',
          signerName: 'QA',
        });
      const tracked = await wood.getPublicTracking(order.trackingToken);
      assert.equal(tracked.id, order.id);
      assert.equal(tracked.contract.balanceDue, i === 20 ? 7000000 : 0);
      const end = await db.productionOrder.findUniqueOrThrow({
        where: { id: order.id },
      });
      report.orders.push({
        code: order.code,
        customer: end.customerType,
        units: n,
        plannedParts: count,
        trackedPanels: panels,
        sheets: n,
        minutes,
        estimated: end.estimatedMinutes,
        actual: end.actualMinutes,
        status: end.currentStage,
        delivery: tracked.installationOrders[0].status,
        usage,
        due: end.dueDate,
        balance: tracked.contract.balanceDue,
      });
    }
    for (const [name, line] of Object.entries(supplies)) {
      report.materials[name] =
        100000 -
        (await db.inventory.findUniqueOrThrow({ where: { id: line.id } }))
          .quantity;
      assert.equal(
        report.materials[name],
        report.orders.reduce((sum, o) => sum + o.usage[name], 0),
      );
    }
    report.labelCounters = await db.cuttingListItem.aggregate({
      _sum: { printCount: true },
    });
    report.inventory = (
      await db.inventory.findUniqueOrThrow({ where: { id: inventory.id } })
    ).quantity;
    report.ready = (
      await db.inventory.aggregate({
        where: { productId: product.id },
        _sum: { quantity: true },
      })
    )._sum.quantity;
    report.printLogs = await db.partBarcodePrintLog.count();
    report.handovers = await db.stationHandoverLog.count();
    report.batches = await db.paintMixingBatch.count();
    report.byOperator = await db.stationHandoverLog.groupBy({
      by: ['operatorName', 'status'],
      _count: { _all: true },
    });
    report.cash = (
      await db.treasuryAccount.findUniqueOrThrow({ where: { id: account.id } })
    ).balance;
  } finally {
    fs.writeFileSync(
      '../../docs/kitchen-month-evidence.json',
      JSON.stringify(report, null, 2),
    );
    await db.$disconnect();
  }
};
