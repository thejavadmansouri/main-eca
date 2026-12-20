// Kardo Design Studio — NestJS Service Implementation Slice
// Extracted from apps/api/src/wood-industry/wood-industry.service.ts (excluding non-studio factory/ERP code).

// ─── SECTION 1: Engine Snapshot, Revisions, Studio Order Compile & Row Deletion ───
// ============================================================================
// SOURCE: apps/api/src/wood-industry/wood-industry.service.ts (lines 14565-14594 of 22421)
// ============================================================================
  // ───────────────────────── فاز ۱ یکپارچه (1C): Snapshot v2 و پل تبدیل مشخصات مهندسی به لیست برش ─────────────────────────
  async getOrderEngineSnapshot(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    const rawDirect = (order as any).engineSnapshot;
    if (rawDirect) {
      return readOrderSnapshot(rawDirect);
    }

    const initMat =
      order.initialMaterials && typeof order.initialMaterials === 'object' && !Array.isArray(order.initialMaterials)
        ? (order.initialMaterials as Record<string, any>)
        : null;
    if (initMat?.engineSnapshot) {
      return readOrderSnapshot(initMat.engineSnapshot);
    }

    const legacyItemSnap = (order.cuttingListItems || []).find((i) => i.designSnapshot)?.designSnapshot;
    if (legacyItemSnap && typeof legacyItemSnap === 'object') {
      return readOrderSnapshot(legacyItemSnap);
    }
    if (initMat) {
      return readOrderSnapshot(initMat);
    }
    return readOrderSnapshot({ orderId: order.id, legacy: true });
  }

// ============================================================================
// SOURCE: apps/api/src/wood-industry/wood-industry.service.ts (lines 14755-15599 of 22421)
// ============================================================================
  private async findRevisionByIdempotencyKeyInTx(
    tx: Prisma.TransactionClient,
    orderId: string,
    idempotencyKey: string,
  ) {
    const anyTx = tx as any;
    if (!anyTx.productionOrderRevision) return null;
    if (typeof anyTx.productionOrderRevision.findUnique === 'function') {
      try {
        const found = await anyTx.productionOrderRevision.findUnique({
          where: {
            productionOrderId_idempotencyKey: {
              productionOrderId: orderId,
              idempotencyKey,
            },
          },
        });
        if (found) return found;
      } catch {
        // fallback to findFirst
      }
    }
    if (typeof anyTx.productionOrderRevision.findFirst === 'function') {
      return anyTx.productionOrderRevision.findFirst({
        where: { productionOrderId: orderId, idempotencyKey },
      });
    }
    return null;
  }

  private async lockAndLoadOrderForStage2InTx(
    tx: Prisma.TransactionClient,
    orderId: string,
  ) {
    const anyTx = tx as any;
    if (typeof anyTx.$queryRaw === 'function') {
      await anyTx.$queryRaw`SELECT id FROM "ProductionOrder" WHERE id = ${orderId} FOR UPDATE`;
    }
    const order = await tx.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');
    return order;
  }

  async listOrderRevisions(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    const anyPrisma = this.prisma as any;
    const revisions =
      typeof anyPrisma.productionOrderRevision?.findMany === 'function'
        ? await anyPrisma.productionOrderRevision.findMany({
            where: { productionOrderId: orderId },
            orderBy: { revisionNumber: 'asc' },
          })
        : [];

    return {
      orderId: order.id,
      orderCode: order.code,
      currentRevisionNumber: Number((order as any).currentRevisionNumber ?? 0),
      activeRevisionId: (order as any).activeRevisionId ?? null,
      revisions,
    };
  }

  async compileAndSyncStudioOrder(
    orderId: string,
    dto: CompileStudioDraftDto,
    currentUser?: any,
  ) {
    const parsedDraftResult = studioDraftSchema.safeParse(dto.studioDraft);
    if (!parsedDraftResult.success) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_DRAFT',
        message: 'ساختار StudioDraft معتبر نیست.',
        issues: parsedDraftResult.error.issues,
      });
    }

    const studioDraft: StudioDraft = parsedDraftResult.data;
    const plan: CanonicalOrderPlan = compileStudioDraftToOrderPlan(studioDraft, { orderId });
    const warnAudit = this.enforceStage2DfmGate(plan.dfm, {
      acknowledgeDfmWarnings: dto.acknowledgeDfmWarnings,
      warningAcknowledgmentNote: dto.warningAcknowledgmentNote,
      currentUser,
      allowUnacknowledgedWarning: false,
    });

    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    const payloadHash = canonicalPayloadHash(this.omitIdempotencyKey(dto as unknown as Record<string, unknown>));
    const actorId =
      currentUser?.userId ?? currentUser?.id ?? currentUser?.username ?? null;

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      const order = await this.lockAndLoadOrderForStage2InTx(tx, orderId);

      if (idempotencyKey) {
        const existingRev = await this.findRevisionByIdempotencyKeyInTx(tx, orderId, idempotencyKey);
        if (existingRev) {
          if (existingRev.payloadHash === payloadHash) {
            return existingRev.responsePayload;
          }
          throw new ConflictException({
            error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'کلید یکتای ارسال‌شده قبلاً با محتوای متفاوت ثبت شده است.',
          });
        }
      }

      const currentRevision = Number((order as any).currentRevisionNumber ?? 0);
      if (dto.expectedRevision !== undefined && dto.expectedRevision !== currentRevision) {
        throw new ConflictException({
          error: 'REVISION_CONFLICT',
          message: `نسخه سفارش (${currentRevision}) با نسخه مورد انتظار (${dto.expectedRevision}) مطابقت ندارد.`,
          expectedRevision: dto.expectedRevision,
          currentRevision,
        });
      }

      const existingItems = Array.isArray((order as any).cuttingListItems)
        ? ((order as any).cuttingListItems as any[])
        : [];
      const existingByRowId = new Map<string, any[]>();
      for (const item of existingItems) {
        const rId =
          (item as any).studioRowId ||
          ((item.designSnapshot as any)?.studioRowId as string | undefined);
        if (rId) {
          const arr = existingByRowId.get(rId) ?? [];
          arr.push(item);
          existingByRowId.set(rId, arr);
        }
      }

      const incomingRowIds = new Set(plan.rows.map((r) => r.studioRowId));
      const idsToDelete: string[] = [];

      // Check deleted studio rows
      for (const [rId, rowItems] of existingByRowId.entries()) {
        if (!incomingRowIds.has(rId)) {
          this.assertStudioRowNotInProduction(rId, rowItems);
          idsToDelete.push(...rowItems.map((i) => i.id));
        }
      }

      // Partition incoming rows into unchanged (keep barcodes/IDs) vs new/edited
      const keptItems: any[] = [];
      const rowsToCreate: Array<{
        row: (typeof plan.rows)[number];
        replacedOldIds: string[];
      }> = [];

      for (const cRow of plan.rows) {
        const rowExisting = existingByRowId.get(cRow.studioRowId) ?? [];
        const allSameHash =
          rowExisting.length === cRow.bomItems.length &&
          rowExisting.length > 0 &&
          rowExisting.every(
            (it) =>
              (it.designSnapshot as any)?.studioRowEngineeringHash === cRow.rowEngineeringHash,
          );

        if (allSameHash) {
          keptItems.push(...rowExisting);
        } else {
          if (rowExisting.length > 0) {
            this.assertStudioRowNotInProduction(cRow.studioRowId, rowExisting);
            idsToDelete.push(...rowExisting.map((i) => i.id));
          }
          rowsToCreate.push({
            row: cRow,
            replacedOldIds: rowExisting.map((i) => i.id),
          });
        }
      }

      if (idsToDelete.length > 0) {
        await this.deleteItemsAndBindingsInTx(tx, idsToDelete);
      }

      // Compute effective order customRoute from canonical plan + existing order route
      const nextOrderRoute =
        Array.isArray(order.customRoute) && order.customRoute.length > 0
          ? Array.from(new Set([...order.customRoute, ...plan.orderRoute]))
          : [...plan.orderRoute];

      const barcodeByLogicalPieceId = new Map<string, string>();
      const partIdByLogicalPieceId = new Map<string, string>();
      for (const lp of plan.logicalPieces) {
        partIdByLogicalPieceId.set(lp.pieceInstanceId, lp.partId);
      }

      // Register kept rows' existing barcodes
      for (const item of keptItems) {
        const matchingBom = plan.bomItems.find((b) => b.partId === item.partIdKey);
        if (!matchingBom) continue;
        const rowPieces = plan.logicalPieces.filter((lp) => lp.partId === matchingBom.partId);
        const barcodes = Array.isArray(item.pieceBarcodes) && item.pieceBarcodes.length > 0
          ? (item.pieceBarcodes as string[])
          : Array.from({ length: Math.max(1, item.quantity || 1) }, (_, idx) =>
              resolvePieceBarcode(item, idx + 1),
            );
        for (let idx = 0; idx < rowPieces.length; idx++) {
          const bc = barcodes[idx] ?? resolvePieceBarcode(item, idx + 1);
          barcodeByLogicalPieceId.set(rowPieces[idx]!.pieceInstanceId, bc);
        }
      }

      const studioRowById = new Map(studioDraft.rows.map((r) => [r.studioRowId, r]));
      const createdItems: any[] = [];
      const createdBindings: any[] = [];

      for (const { row: cRow } of rowsToCreate) {
        const sourceStudioRow = studioRowById.get(cRow.studioRowId);
        const bomItems = cRow.bomItems;
        const allocations = isNewOrderCode(order.code)
          ? await this.allocateOrderPiecesAndRows(
              tx,
              order,
              bomItems.map((b) => b.quantity),
            )
          : null;
        const legacyCodes = allocations
          ? null
          : await this.allocatePartCodes(tx, bomItems.length);

        const createdByPartId = new Map<
          string,
          { item: any; barcodes: string[]; bom: CanonicalBomItem }
        >();

        for (let i = 0; i < bomItems.length; i++) {
          const bom = bomItems[i]!;
          const alloc = allocations ? allocations[i]! : undefined;
          const rowBarcode = alloc ? alloc.rowBarcode : legacyCodes![i]!;
          const effectiveRoute = bom.route.stations;
          const initialStation = getPieceInitialStation(effectiveRoute, {
            partKind: bom.partKind,
            requiresCnc: bom.requiresCnc,
            customWorkflowSteps: effectiveRoute,
            preserveExplicitOrder: bom.route.preserveExplicitOrder,
            edgeL1: this.buildEdgeBandTag(bom.edgeBandsMm.L1),
            edgeL2: this.buildEdgeBandTag(bom.edgeBandsMm.L2),
            edgeW1: this.buildEdgeBandTag(bom.edgeBandsMm.W1),
            edgeW2: this.buildEdgeBandTag(bom.edgeBandsMm.W2),
            ...(bom.polygonEdgeSpecs?.length ? { polygonEdgeSpecs: bom.polygonEdgeSpecs } : {}),
            ...(typeof bom.totalEdgeBandLengthMm === 'number' && bom.totalEdgeBandLengthMm > 0
              ? { totalEdgeBandLengthMm: bom.totalEdgeBandLengthMm }
              : {}),
          });

          const designSnapshotPayload: Record<string, unknown> = {
            studioRowId: cRow.studioRowId,
            studioRowEngineeringHash: cRow.rowEngineeringHash,
            ...(sourceStudioRow?.appliedTemplateSnapshot
              ? { appliedTemplateSnapshot: sourceStudioRow.appliedTemplateSnapshot }
              : {}),
            ...(cRow.resolvedFaceCanvases.length > 0
              ? { faceCanvasIds: cRow.resolvedFaceCanvases.map((fc) => fc.faceId) }
              : {}),
            ...(bom.assemblyGroupId !== undefined ? { assemblyGroupId: bom.assemblyGroupId } : {}),
            ...(bom.integrityMode !== undefined ? { integrityMode: bom.integrityMode } : {}),
            ...(bom.miterTiming !== undefined ? { miterTiming: bom.miterTiming } : {}),
            ...(bom.blankId ? { blankId: bom.blankId } : {}),
            ...(bom.parentBlankId ? { parentBlankId: bom.parentBlankId } : {}),
            ...(bom.splitStage ? { splitStage: bom.splitStage } : {}),
            ...(bom.bomKind ? { bomKind: bom.bomKind } : {}),
            ...(bom.consumableMeta ? { consumableMeta: bom.consumableMeta } : {}),
            ...(bom.accessoryMeta ? { accessoryMeta: bom.accessoryMeta } : {}),
            ...(bom.polygonEdgeSpecs?.length ? { polygonEdgeSpecs: bom.polygonEdgeSpecs } : {}),
            ...(typeof bom.totalEdgeBandLengthMm === 'number' && bom.totalEdgeBandLengthMm > 0
              ? { totalEdgeBandLengthMm: bom.totalEdgeBandLengthMm }
              : {}),
            ...(typeof bom.allowOffcut === 'boolean' ? { allowOffcut: bom.allowOffcut } : {}),
            ...(bom.plateKind ? { plateKind: bom.plateKind } : {}),
            ...(bom.finish ? { finish: bom.finish } : {}),
            ...(() => {
              const matchedSummary = bom.faceId
                ? cRow.surfaceSummaries.find(
                    (ss) => ss.faceId === bom.faceId || ss.partId === bom.partId,
                  )
                : undefined;
              if (matchedSummary) return { surfaceSummary: matchedSummary };
              if (bom.partKind === 'SUB_ASSEMBLY' && cRow.surfaceSummaries.length > 0) {
                return {
                  surfaceSummary:
                    cRow.surfaceSummaries.length === 1
                      ? cRow.surfaceSummaries[0]
                      : cRow.surfaceSummaries,
                };
              }
              return {};
            })(),
            ...(bom.cncOps.length > 0 ? { cncOps: bom.cncOps } : {}),
            route: bom.route,
            ...(bom.staveMeta ? { staveMeta: bom.staveMeta } : {}),
            ...(bom.seamPartitionMeta ? { seamPartitionMeta: bom.seamPartitionMeta } : {}),
            ...(bom.partKind === 'SUB_ASSEMBLY' && cRow.slotCouplings.length > 0
              ? { slotCouplings: cRow.slotCouplings }
              : {}),
          };

          const rowDto: Record<string, unknown> = {
            partName: bom.partName,
            materialType: bom.materialType,
            lengthMm: bom.cutDims.heightMm,
            widthMm: bom.cutDims.widthMm,
            thicknessMm: bom.thicknessMm,
            quantity: bom.quantity,
            grainDirection: bom.grainDirection,
            edgeL1: this.buildEdgeBandTag(bom.edgeBandsMm.L1),
            edgeL2: this.buildEdgeBandTag(bom.edgeBandsMm.L2),
            edgeW1: this.buildEdgeBandTag(bom.edgeBandsMm.W1),
            edgeW2: this.buildEdgeBandTag(bom.edgeBandsMm.W2),
            partKind: bom.partKind,
            materialRole: bom.materialRole,
            sheetNestable: bom.sheetNestable,
            materialCostExempt: bom.materialCostExempt,
            partIdKey: bom.partId,
            studioRowId: cRow.studioRowId,
            requiresCnc: bom.requiresCnc,
            hasMiter45: bom.hasMiter45,
            customWorkflowSteps: effectiveRoute,
            preserveExplicitOrder: true,
            designSnapshot: designSnapshotPayload,
          };

          const built = this.buildCuttingRow(
            rowDto as any,
            rowBarcode,
            initialStation,
            alloc,
            effectiveRoute,
          );
          const item = await tx.cuttingListItem.create({
            data: {
              productionOrderId: order.id,
              ...built,
            },
          });
          createdItems.push(item);

          const barcodes =
            Array.isArray(item.pieceBarcodes) && item.pieceBarcodes.length > 0
              ? (item.pieceBarcodes as string[])
              : Array.from({ length: bom.quantity }, (_, idx) =>
                  resolvePieceBarcode(item, idx + 1),
                );
          createdByPartId.set(bom.partId, { item, barcodes, bom });

          const matchingPieces = cRow.logicalPieces.filter((lp) => lp.partId === bom.partId);
          for (let q = 0; q < matchingPieces.length; q++) {
            barcodeByLogicalPieceId.set(
              matchingPieces[q]!.pieceInstanceId,
              barcodes[q] ?? resolvePieceBarcode(item, q + 1),
            );
          }
        }

        // Create AssemblyPieceBindings and populate parent assemblySpec slots
        const logicalPieceIndexById = new Map<string, number>();
        for (const lp of cRow.logicalPieces) {
          logicalPieceIndexById.set(lp.pieceInstanceId, lp.pieceIndex);
        }

        const slotsByParentItemPiece = new Map<string, any[]>();
        for (const binding of cRow.assemblyBindings) {
          const parentEntry = createdByPartId.get(binding.parentPartId);
          const childEntry = createdByPartId.get(binding.childPartId);
          if (!parentEntry || !childEntry) continue;

          const parentPieceIdx = logicalPieceIndexById.get(binding.parentPieceInstanceId) ?? 1;
          const childPieceIdx = logicalPieceIndexById.get(binding.childPieceInstanceId) ?? 1;
          const parentBarcode =
            parentEntry.barcodes[parentPieceIdx - 1] ??
            resolvePieceBarcode(parentEntry.item, parentPieceIdx);
          const childBarcode =
            childEntry.barcodes[childPieceIdx - 1] ??
            resolvePieceBarcode(childEntry.item, childPieceIdx);

          if (anyTx.assemblyPieceBinding?.create) {
            const createdBinding = await anyTx.assemblyPieceBinding.create({
              data: {
                productionOrderId: order.id,
                parentItemId: parentEntry.item.id,
                parentPieceIndex: parentPieceIdx,
                parentPieceBarcode: parentBarcode,
                childItemId: childEntry.item.id,
                childPieceIndex: childPieceIdx,
                childPieceBarcode: childBarcode,
                bindingMode: binding.bindingMode,
                slotId: binding.slotId,
                status: 'RESERVED',
              },
            });
            createdBindings.push(createdBinding);
          }

          const slotKey = `${parentEntry.item.id}#${parentPieceIdx}`;
          const arr = slotsByParentItemPiece.get(slotKey) ?? [];
          arr.push({
            slotId: binding.slotId,
            bindingMode: binding.bindingMode,
            expectedChildBarcode: childBarcode,
            expectedChildItemId: childEntry.item.id,
          });
          slotsByParentItemPiece.set(slotKey, arr);
        }

        // Update SUB_ASSEMBLY cutting items' assemblySpec
        for (const { item, bom } of createdByPartId.values()) {
          if (bom.partKind !== 'SUB_ASSEMBLY') continue;
          const piece1Slots = slotsByParentItemPiece.get(`${item.id}#1`) ?? [];
          const allSlots: any[] = [];
          for (let q = 1; q <= bom.quantity; q++) {
            allSlots.push(...(slotsByParentItemPiece.get(`${item.id}#${q}`) ?? []));
          }
          const bindingMode =
            cRow.assemblyBindings[0]?.bindingMode ?? 'STRICT_SLOT_BINDING';
          const prevSnap = (item.designSnapshot as Record<string, unknown>) ?? {};
          await tx.cuttingListItem.update({
            where: { id: item.id },
            data: {
              designSnapshot: {
                ...prevSnap,
                assemblySpec: {
                  bindingMode,
                  requiredChildrenCount: piece1Slots.length,
                  slots: allSlots,
                },
              } as Prisma.InputJsonValue,
            },
          });
          item.designSnapshot = {
            ...prevSnap,
            assemblySpec: {
              bindingMode,
              requiredChildrenCount: piece1Slots.length,
              slots: allSlots,
            },
          };
        }
      }

      // Build approvedPartsSnapshot with real piece barcodes + always populated part.route
      const updatedApprovedParts: EnginePart[] = plan.approvedPartsSnapshot.map((part) => ({
        ...part,
        pieces: part.pieces.map((p) => {
          const realBarcode = barcodeByLogicalPieceId.get(p.pieceInstanceId);
          const nextPieceId = realBarcode
            ? makeEnginePieceInstanceId(part.partId, realBarcode)
            : p.pieceInstanceId;
          if (!p.binding) {
            return { pieceInstanceId: nextPieceId };
          }
          const parentLogicalId = p.binding.parentPieceId;
          const parentPartId = parentLogicalId ? partIdByLogicalPieceId.get(parentLogicalId) : undefined;
          const parentRealBarcode = parentLogicalId
            ? barcodeByLogicalPieceId.get(parentLogicalId)
            : undefined;
          const nextParentPieceId =
            parentPartId && parentRealBarcode
              ? makeEnginePieceInstanceId(parentPartId, parentRealBarcode)
              : parentLogicalId;
          return {
            pieceInstanceId: nextPieceId,
            binding:
              p.binding.mode === 'STRICT_SLOT_BINDING'
                ? {
                    mode: 'STRICT_SLOT_BINDING',
                    parentPieceId: nextParentPieceId!,
                    slotId: p.binding.slotId,
                  }
                : {
                    mode: 'DYNAMIC_POOL_BINDING',
                    poolId: p.binding.poolId,
                    ...(nextParentPieceId ? { parentPieceId: nextParentPieceId } : {}),
                  },
          };
        }),
      }));

      const prevSnapRaw = (order as any).engineSnapshot;
      let nextSnapshot: OrderSnapshot;
      if (prevSnapRaw) {
        const parsedPrev = readOrderSnapshot(prevSnapRaw);
        if (parsedPrev.kind === 'APPROVED') {
          nextSnapshot = reviseOrderSnapshot(parsedPrev.snapshot, {
            workshopStandardsSnapshot: plan.workshopStandards,
            approvedPartsSnapshot: updatedApprovedParts as any,
            manufacturingSnapshot: plan.manufacturingSnapshot,
          });
        } else {
          nextSnapshot = createOrderSnapshot(order.id, {
            workshopStandardsSnapshot: plan.workshopStandards,
            approvedPartsSnapshot: updatedApprovedParts as any,
            manufacturingSnapshot: plan.manufacturingSnapshot,
          });
        }
      } else {
        nextSnapshot = createOrderSnapshot(order.id, {
          workshopStandardsSnapshot: plan.workshopStandards,
          approvedPartsSnapshot: updatedApprovedParts as any,
          manufacturingSnapshot: plan.manufacturingSnapshot,
        });
      }

      const nextRevisionNumber = Math.max(currentRevision + 1, nextSnapshot.revision);
      const allActiveItems = [...keptItems, ...createdItems];
      const allActiveBindings =
        anyTx.assemblyPieceBinding?.findMany
          ? await anyTx.assemblyPieceBinding.findMany({
              where: { productionOrderId: order.id },
            })
          : createdBindings;

      const responsePayload: Record<string, unknown> = {
        orderId: order.id,
        orderCode: order.code,
        revisionNumber: nextRevisionNumber,
        engineSchemaVersion: plan.schemaVersion,
        engineSnapshot: nextSnapshot,
        dfm: plan.dfm,
        rowsCount: plan.rows.length,
        createdItemsCount: createdItems.length,
        createdItems,
        createdBindingsCount: createdBindings.length,
        createdBindings,
        items: allActiveItems,
        bindings: allActiveBindings,
        cutlist: plan.cutlist,
        bomSummary: plan.bomSummary,
        summary: {
          componentPiecesCount: allActiveItems
            .filter((i) => i.partKind !== 'SUB_ASSEMBLY')
            .reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0),
          sheetPanelCount: plan.bomSummary.totalSheetNestableCount,
          subAssemblyCount: allActiveItems
            .filter((i) => i.partKind === 'SUB_ASSEMBLY')
            .reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0),
          consumablesCount: plan.bomSummary.consumables.length,
          consumableLinearMeters: plan.bomSummary.totalConsumableLinearMeters,
          accessoriesCount: plan.bomSummary.independentAccessories.length,
          dfmStatus: plan.dfm.status,
        },
      };

      let activeRevisionId: string | null = (order as any).activeRevisionId ?? null;
      if (typeof anyTx.productionOrderRevision?.create === 'function') {
        const createdRev = await anyTx.productionOrderRevision.create({
          data: {
            productionOrderId: order.id,
            revisionNumber: nextRevisionNumber,
            idempotencyKey,
            payloadHash,
            engineSnapshot: nextSnapshot as unknown as Prisma.InputJsonValue,
            engineSchemaVersion: plan.schemaVersion,
            engineVersion: plan.engineVersion,
            workshopStandardsSnapshot:
              plan.workshopStandards as unknown as Prisma.InputJsonValue,
            responsePayload: responsePayload as unknown as Prisma.InputJsonValue,
            dfmStatus: plan.dfm.status,
            warningAcknowledged: warnAudit.warningAcknowledged,
            warningAcknowledgedBy: warnAudit.warningAcknowledgedBy,
            warningAcknowledgmentNote: warnAudit.warningAcknowledgmentNote,
            acknowledgedWarningCodes: warnAudit.acknowledgedWarningCodes,
            changedBy: actorId ? String(actorId) : null,
            reason: dto.reason?.trim() || 'STUDIO_COMPILE',
            previousRevisionId: (order as any).activeRevisionId ?? null,
          },
        });
        activeRevisionId = createdRev?.id ?? activeRevisionId;
        responsePayload.activeRevisionId = activeRevisionId;
        if (typeof anyTx.productionOrderRevision?.update === 'function' && createdRev?.id) {
          await anyTx.productionOrderRevision.update({
            where: { id: createdRev.id },
            data: {
              responsePayload: responsePayload as unknown as Prisma.InputJsonValue,
            },
          });
        }
      }

      await tx.productionOrder.update({
        where: { id: order.id },
        data: {
          customRoute: nextOrderRoute,
          engineSnapshot: nextSnapshot as unknown as Prisma.InputJsonValue,
          engineSchemaVersion: plan.schemaVersion,
          currentRevisionNumber: nextRevisionNumber,
          ...(activeRevisionId ? { activeRevisionId } : {}),
        },
      });

      return responsePayload;
    });
  }

  async deleteStudioRow(
    orderId: string,
    studioRowId: string,
    options?: { expectedRevision?: number; idempotencyKey?: string; reason?: string },
    currentUser?: any,
  ) {
    const cleanRowId = studioRowId.trim();
    if (!cleanRowId) {
      throw new BadRequestException('شناسه ردیف (studioRowId) الزامی است.');
    }
    const idempotencyKey = options?.idempotencyKey?.trim() || null;
    const payloadHash = canonicalPayloadHash({
      action: 'DELETE_STUDIO_ROW',
      studioRowId: cleanRowId,
      ...(options?.expectedRevision !== undefined ? { expectedRevision: options.expectedRevision } : {}),
    });
    const actorId =
      currentUser?.userId ?? currentUser?.id ?? currentUser?.username ?? null;

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      const order = await this.lockAndLoadOrderForStage2InTx(tx, orderId);

      if (idempotencyKey) {
        const existingRev = await this.findRevisionByIdempotencyKeyInTx(tx, orderId, idempotencyKey);
        if (existingRev) {
          if (existingRev.payloadHash === payloadHash) {
            return existingRev.responsePayload;
          }
          throw new ConflictException({
            error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'کلید یکتا با محتوای متفاوت قبلاً ثبت شده است.',
          });
        }
      }

      const currentRevision = Number((order as any).currentRevisionNumber ?? 0);
      if (
        options?.expectedRevision !== undefined &&
        options.expectedRevision !== currentRevision
      ) {
        throw new ConflictException({
          error: 'REVISION_CONFLICT',
          message: `نسخه سفارش (${currentRevision}) با نسخه مورد انتظار (${options.expectedRevision}) مطابقت ندارد.`,
          expectedRevision: options.expectedRevision,
          currentRevision,
        });
      }

      const allItems = Array.isArray((order as any).cuttingListItems)
        ? ((order as any).cuttingListItems as any[])
        : [];
      const targetItems = allItems.filter(
        (it) =>
          (it as any).studioRowId === cleanRowId ||
          (it.designSnapshot as any)?.studioRowId === cleanRowId,
      );
      if (targetItems.length === 0) {
        throw new NotFoundException(`ردیف «${cleanRowId}» در این سفارش یافت نشد.`);
      }

      this.assertStudioRowNotInProduction(cleanRowId, targetItems);

      const targetItemIds = targetItems.map((i) => i.id);
      const deletedPartIds = new Set<string>(
        targetItems
          .map((i) => i.partIdKey as string | undefined)
          .filter((p): p is string => Boolean(p)),
      );
      const deletedBindingsCount = await this.deleteItemsAndBindingsInTx(tx, targetItemIds);

      const remainingItems = allItems.filter((i) => !targetItemIds.includes(i.id));
      const nextRevisionNumber = currentRevision + 1;
      let nextSnapshot: OrderSnapshot | null = null;
      let snapForRevision: Record<string, unknown> = {
        schemaVersion: ENGINE_SCHEMA_VERSION,
        engineVersion: '0.1.0',
        orderId: order.id,
        revision: nextRevisionNumber,
        workshopStandardsSnapshot: initialWorkshopStandards(),
        approvedPartsSnapshot: [],
        manufacturingSnapshot: emptyManufacturingSnapshot(),
      };
      let standardsForRevision: Record<string, unknown> = initialWorkshopStandards() as unknown as Record<string, unknown>;
      let dfmStatus = 'OK';

      if ((order as any).engineSnapshot) {
        try {
          const parsed = readOrderSnapshot((order as any).engineSnapshot);
          if (parsed.kind === 'APPROVED') {
            const prevSnap = parsed.snapshot;
            standardsForRevision = JSON.parse(JSON.stringify(prevSnap.workshopStandardsSnapshot));
            const remainingParts = prevSnap.approvedPartsSnapshot.filter(
              (p) => (p as any).studioRowId !== cleanRowId && !deletedPartIds.has(p.partId),
            );
            const remainingPartIds = new Set(remainingParts.map((p) => p.partId));
            const deletedFaceIds = new Set<string>([
              ...deletedPartIds,
              ...this.collectFaceCanvasIdsFromItems(targetItems),
            ]);
            const keptFaceIds = this.collectFaceCanvasIdsFromItems(remainingItems);
            const rowPartPrefix = `${order.id}/${cleanRowId}/`;
            const prevMfg = JSON.parse(JSON.stringify(prevSnap.manufacturingSnapshot)) as ManufacturingSnapshot;
            const filteredDfmIssues = prevMfg.dfm.issues.filter((iss) => {
              const pid = iss.anchor?.partId;
              if (pid && (deletedPartIds.has(pid) || pid.startsWith(rowPartPrefix))) {
                return false;
              }
              return true;
            });
            const keptPlacements = (prevMfg.placements3D ?? []).filter(
              (p) => p.studioRowId !== cleanRowId && !deletedPartIds.has(p.partId),
            );
            const keptAssemblyGroups = (prevMfg.assemblyGroups ?? []).filter(
              (ag) => ag.studioRowId !== cleanRowId,
            );
            const keptManufacturingBlanks = (prevMfg.manufacturingBlanks ?? []).filter(
              (mb) => mb.studioRowId !== cleanRowId,
            );
            const keptFinishedPieces = (prevMfg.finishedPieces ?? []).filter(
              (fp) => fp.studioRowId !== cleanRowId,
            );
            const keptSurfaceSummary = (prevMfg.surfaceSummary ?? []).filter(
              (ss) => ss.studioRowId !== cleanRowId && (!ss.partId || !deletedPartIds.has(ss.partId)),
            );
            const filteredMfg: ManufacturingSnapshot = {
              resolvedFaceCanvases:
                remainingParts.length === 0
                  ? []
                  : prevMfg.resolvedFaceCanvases.filter(
                      (fc) => keptFaceIds.has(fc.faceId) || !deletedFaceIds.has(fc.faceId),
                    ),
              columnGeometries:
                remainingParts.length === 0
                  ? []
                  : prevMfg.columnGeometries.filter((cg) => !deletedPartIds.has(cg.partId)),
              curveDevelopments:
                remainingParts.length === 0
                  ? []
                  : prevMfg.curveDevelopments.filter((cd) => !deletedPartIds.has(cd.partId)),
              seamPlacements:
                remainingParts.length === 0
                  ? []
                  : prevMfg.seamPlacements.filter((sp) => !deletedPartIds.has(sp.partId)),
              slotCouplings:
                remainingParts.length === 0
                  ? []
                  : prevMfg.slotCouplings.filter((sc) => !deletedPartIds.has(sc.partId)),
              dfm:
                remainingParts.length === 0
                  ? { status: 'OK', issues: [] }
                  : aggregateDfmIssues(filteredDfmIssues),
              ...(remainingParts.length > 0 && keptPlacements.length > 0 ? { placements3D: keptPlacements } : {}),
              ...(remainingParts.length > 0 && keptAssemblyGroups.length > 0 ? { assemblyGroups: keptAssemblyGroups } : {}),
              ...(remainingParts.length > 0 && keptManufacturingBlanks.length > 0 ? { manufacturingBlanks: keptManufacturingBlanks } : {}),
              ...(remainingParts.length > 0 && keptFinishedPieces.length > 0 ? { finishedPieces: keptFinishedPieces } : {}),
              ...(remainingParts.length > 0 && keptSurfaceSummary.length > 0 ? { surfaceSummary: keptSurfaceSummary } : {}),
            };
            dfmStatus = filteredMfg.dfm.status;
            if (remainingParts.length > 0) {
              nextSnapshot = reviseOrderSnapshot(prevSnap, {
                workshopStandardsSnapshot: standardsForRevision as any,
                approvedPartsSnapshot: JSON.parse(JSON.stringify(remainingParts)),
                manufacturingSnapshot: filteredMfg,
              });
              snapForRevision = nextSnapshot as unknown as Record<string, unknown>;
            } else {
              snapForRevision = {
                schemaVersion: prevSnap.schemaVersion,
                engineVersion: prevSnap.engineVersion,
                orderId: order.id,
                revision: nextRevisionNumber,
                workshopStandardsSnapshot: standardsForRevision,
                approvedPartsSnapshot: [],
                manufacturingSnapshot: filteredMfg,
              };
            }
          }
        } catch {
          // keep empty fallback
        }
      }

      const responsePayload: Record<string, unknown> = {
        orderId: order.id,
        studioRowId: cleanRowId,
        deletedItemsCount: targetItemIds.length,
        deletedBindingsCount,
        remainingItemsCount: remainingItems.length,
        revisionNumber: nextRevisionNumber,
      };

      const revisionSchemaVersion = Number(
        (snapForRevision as any).schemaVersion ?? ENGINE_SCHEMA_VERSION,
      );
      let activeRevisionId: string | null = (order as any).activeRevisionId ?? null;
      if (typeof anyTx.productionOrderRevision?.create === 'function') {
        const createdRev = await anyTx.productionOrderRevision.create({
          data: {
            productionOrderId: order.id,
            revisionNumber: nextRevisionNumber,
            idempotencyKey,
            payloadHash,
            engineSnapshot: snapForRevision as Prisma.InputJsonValue,
            engineSchemaVersion: revisionSchemaVersion,
            engineVersion: String((snapForRevision as any).engineVersion ?? '0.1.0'),
            workshopStandardsSnapshot: standardsForRevision as Prisma.InputJsonValue,
            responsePayload: responsePayload as Prisma.InputJsonValue,
            dfmStatus,
            changedBy: actorId ? String(actorId) : null,
            reason: options?.reason?.trim() || 'DELETE_STUDIO_ROW',
            previousRevisionId: (order as any).activeRevisionId ?? null,
          },
        });
        activeRevisionId = createdRev?.id ?? activeRevisionId;
        responsePayload.activeRevisionId = activeRevisionId;
        if (typeof anyTx.productionOrderRevision?.update === 'function' && createdRev?.id) {
          await anyTx.productionOrderRevision.update({
            where: { id: createdRev.id },
            data: {
              responsePayload: responsePayload as Prisma.InputJsonValue,
            },
          });
        }
      }

      await tx.productionOrder.update({
        where: { id: order.id },
        data: {
          engineSnapshot: nextSnapshot
            ? (nextSnapshot as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          engineSchemaVersion: nextSnapshot ? nextSnapshot.schemaVersion : null,
          currentRevisionNumber: nextRevisionNumber,
          ...(activeRevisionId ? { activeRevisionId } : {}),
        },
      });

      return responsePayload;
    });
  }


// ─── SECTION 2: Order Drafts, Free-Entry, Assign Customer, Convert-to-Order, Studio Templates, Material Bank, Engineering Settings, Studio Compile Preview ───
// ============================================================================
// SOURCE: apps/api/src/wood-industry/wood-industry.service.ts (lines 19601-22421 of 22421)
// ============================================================================
  // ───────────────────────── پیش‌نویس‌های ویزارد ثبت سفارش ─────────────────────────
  private static readonly DRAFT_EDIT_LOCK_TTL_MS = 2 * 60 * 1000;

  private static readonly DRAFT_AUTHOR_SELECT = {
    id: true,
    username: true,
    fullName: true,
    role: true,
  } as const;

  private static readonly DRAFT_SUMMARY_SELECT = {
    id: true,
    title: true,
    currentStep: true,
    customerId: true,
    customerName: true,
    customerPhone: true,
    projectTitle: true,
    productType: true,
    partsCount: true,
    handoverNote: true,
    estimatedTotal: true,
    hasCustomerInfo: true,
    hasSpecsInfo: true,
    hasPricingInfo: true,
    isAutoSave: true,
    isFreeEntry: true,
    scopeKey: true,
    revision: true,
    convertedOrderId: true,
    convertedAt: true,
    createdById: true,
    updatedById: true,
    editingById: true,
    editingAt: true,
    createdAt: true,
    updatedAt: true,
    createdBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
    updatedBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
    editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
  } as const;

  private assertDraftAccess(
    draft: { createdById: string; isFreeEntry?: boolean; payload?: unknown },
    userId: string,
    currentUser?: any,
  ): void {
    const role = String(currentUser?.role ?? '').trim().toUpperCase();
    if (role === Role.ADMIN || role === Role.MANAGER) return;
    if (draft.createdById === userId) return;
    const sharedUserIds =
      draft.payload &&
      typeof draft.payload === 'object' &&
      !Array.isArray(draft.payload) &&
      Array.isArray((draft.payload as Record<string, unknown>).sharedWithUserIds)
        ? ((draft.payload as Record<string, unknown>).sharedWithUserIds as unknown[]).map((v) => String(v))
        : [];
    if (sharedUserIds.includes(userId)) return;
    if (role || draft.isFreeEntry) {
      throw new ForbiddenException('شما مجاز به دسترسی یا ویرایش این پیش‌نویس نیستید.');
    }
  }

  private buildDraftRevisionConflictException(existing: { revision?: number | null; updatedAt?: Date | string | null }) {
    return new ConflictException({
      code: 'DRAFT_REVISION_CONFLICT',
      error: 'DRAFT_REVISION_CONFLICT',
      message: 'این پیش‌نویس در نشست دیگری تغییر کرده است. لطفاً پیش‌نویس را بازخوانی کنید.',
      serverRevision: existing.revision ?? 1,
      serverUpdatedAt: existing.updatedAt ?? null,
    });
  }

  private serializeDraftSummary<
    T extends {
      editingBy?: { id: string; username: string; fullName: string; role: string } | null;
      editingAt?: Date | string | null;
    },
  >(row: T) {
    const editingTime = row.editingAt ? new Date(row.editingAt).getTime() : 0;
    const isFreshLock =
      Boolean(row.editingBy) &&
      Number.isFinite(editingTime) &&
      editingTime > 0 &&
      Date.now() - editingTime < WoodIndustryService.DRAFT_EDIT_LOCK_TTL_MS;
    return {
      ...row,
      activeEditor: isFreshLock ? row.editingBy ?? null : null,
      editingSince: isFreshLock ? row.editingAt ?? null : null,
    };
  }

  private resolveDraftTitle(dto: SaveWoodOrderDraftDto): string {
    const explicit = dto.title?.trim();
    if (explicit) return explicit;
    const autoTitle = [dto.projectTitle?.trim(), dto.customerName?.trim()]
      .filter(Boolean)
      .join(' — ');
    if (autoTitle) return autoTitle;
    const step = Math.min(5, Math.max(1, Number(dto.currentStep) || 1));
    return `پیش‌نویس سفارش (مرحله ${step})`;
  }

  private normalizeDraftMetadata(dto: SaveWoodOrderDraftDto) {
    const currentStep = Math.min(5, Math.max(1, Number(dto.currentStep) || 1));
    const partsCount = Math.max(0, Math.trunc(Number(dto.partsCount) || 0));
    const scopeKey = dto.scopeKey?.trim() || 'new';
    const estimatedTotal =
      dto.estimatedTotal !== undefined &&
      dto.estimatedTotal !== null &&
      Number.isFinite(Number(dto.estimatedTotal)) &&
      Number(dto.estimatedTotal) >= 0
        ? Number(dto.estimatedTotal)
        : null;
    return {
      currentStep,
      customerName: dto.customerName?.trim() || null,
      customerPhone: dto.customerPhone?.trim() || null,
      projectTitle: dto.projectTitle?.trim() || null,
      productType: dto.productType?.trim() || null,
      partsCount,
      handoverNote:
        dto.handoverNote !== undefined ? dto.handoverNote.trim() || null : undefined,
      estimatedTotal,
      hasCustomerInfo: Boolean(dto.hasCustomerInfo),
      hasSpecsInfo: Boolean(dto.hasSpecsInfo),
      hasPricingInfo: Boolean(dto.hasPricingInfo),
      scopeKey,
      ...(dto.isFreeEntry !== undefined ? { isFreeEntry: Boolean(dto.isFreeEntry) } : {}),
      ...(dto.customerId !== undefined
        ? { customerId: dto.customerId ? dto.customerId.trim() : null }
        : {}),
      payload: (dto.payload ?? {}) as Prisma.InputJsonValue,
      ...(dto.engineSnapshot !== undefined
        ? {
            engineSnapshot: dto.engineSnapshot as Prisma.InputJsonValue,
            engineSchemaVersion: dto.engineSchemaVersion ?? ENGINE_SCHEMA_VERSION,
          }
        : {}),
    };
  }

  async listOrderDrafts(
    userId: string,
    opts?: { mineOnly?: boolean; scopeKey?: string; isFreeEntry?: boolean },
    currentUser?: any,
  ) {
    const scopeFilter = opts?.scopeKey?.trim()
      ? { scopeKey: opts.scopeKey.trim() }
      : {};
    const freeEntryFilter =
      opts?.isFreeEntry !== undefined ? { isFreeEntry: opts.isFreeEntry } : {};
    const role = String(currentUser?.role ?? '').trim().toUpperCase();
    const isManagerOrAdmin = role === Role.ADMIN || role === Role.MANAGER;
    const ownerFilter =
      opts?.mineOnly || (role && !isManagerOrAdmin)
        ? { createdById: userId }
        : {};

    const [autoSaves, manualDrafts] = await Promise.all([
      this.prisma.woodOrderDraft.findMany({
        where: {
          isAutoSave: true,
          deletedAt: null,
          createdById: userId,
          ...scopeFilter,
          ...freeEntryFilter,
        },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.woodOrderDraft.findMany({
        where: {
          isAutoSave: false,
          deletedAt: null,
          ...ownerFilter,
          ...freeEntryFilter,
        },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return [...autoSaves, ...manualDrafts].map((row) =>
      this.serializeDraftSummary(row),
    );
  }

  async getOrderDraftById(id: string, userId: string, currentUser?: any) {
    const draft = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        ...WoodIndustryService.DRAFT_SUMMARY_SELECT,
        deletedAt: true,
        payload: true,
        engineSnapshot: true,
        engineSchemaVersion: true,
      },
    });
    if (
      !draft ||
      draft.deletedAt ||
      (draft.isAutoSave && draft.createdById !== userId)
    ) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    this.assertDraftAccess(draft, userId, currentUser);
    return this.serializeDraftSummary(draft);
  }

  async createOrderDraft(userId: string, dto: SaveWoodOrderDraftDto) {
    const meta = this.normalizeDraftMetadata(dto);
    const title = this.resolveDraftTitle(dto);
    const created = await this.prisma.woodOrderDraft.create({
      data: {
        title,
        isAutoSave: false,
        ...meta,
        handoverNote: meta.handoverNote ?? null,
        createdById: userId,
        updatedById: userId,
        editingById: userId,
        editingAt: new Date(),
      },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(created);
  }

  async updateOrderDraft(
    id: string,
    userId: string,
    dto: SaveWoodOrderDraftDto,
    currentUser?: any,
  ) {
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        id: true,
        isAutoSave: true,
        isFreeEntry: true,
        createdById: true,
        title: true,
        deletedAt: true,
        revision: true,
        updatedAt: true,
        payload: true,
      },
    });
    if (
      !existing ||
      existing.deletedAt ||
      (existing.isAutoSave && existing.createdById !== userId)
    ) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    this.assertDraftAccess(existing, userId, currentUser);

    if (
      dto.expectedRevision !== undefined &&
      existing.revision !== undefined &&
      dto.expectedRevision !== existing.revision
    ) {
      throw this.buildDraftRevisionConflictException(existing);
    }

    const meta = this.normalizeDraftMetadata(dto);
    const nextTitle = dto.title?.trim() || existing.title;
    const updated = await this.prisma.woodOrderDraft.update({
      where: { id },
      data: {
        title: nextTitle,
        ...meta,
        ...(existing.revision !== undefined ? { revision: existing.revision + 1 } : {}),
        updatedById: userId,
        ...(!existing.isAutoSave
          ? { editingById: userId, editingAt: new Date() }
          : {}),
      },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(updated);
  }

  async updateOrderDraftMeta(
    id: string,
    userId: string,
    dto: UpdateWoodOrderDraftMetaDto,
    currentUser?: any,
  ) {
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        id: true,
        isAutoSave: true,
        isFreeEntry: true,
        createdById: true,
        title: true,
        deletedAt: true,
        revision: true,
        updatedAt: true,
        payload: true,
      },
    });
    if (
      !existing ||
      existing.deletedAt ||
      existing.isAutoSave
    ) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    this.assertDraftAccess(existing, userId, currentUser);

    if (
      dto.expectedRevision !== undefined &&
      existing.revision !== undefined &&
      dto.expectedRevision !== existing.revision
    ) {
      throw this.buildDraftRevisionConflictException(existing);
    }

    const data: Record<string, unknown> = {
      updatedById: userId,
    };
    if (dto.title !== undefined) {
      const trimmedTitle = dto.title.trim();
      if (!trimmedTitle) {
        throw new BadRequestException({
          error: 'INVALID_DRAFT_TITLE',
          message: 'عنوان پروژه نمی‌تواند خالی باشد.',
        });
      }
      data.title = trimmedTitle;
      data.projectTitle = trimmedTitle;
    }
    if (dto.handoverNote !== undefined) {
      data.handoverNote = dto.handoverNote.trim() || null;
    }
    if (existing.revision !== undefined) {
      data.revision = existing.revision + 1;
    }

    const updated = await this.prisma.woodOrderDraft.update({
      where: { id },
      data,
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(updated);
  }

  async duplicateOrderDraft(
    id: string,
    userId: string,
    dto?: DuplicateWoodOrderDraftDto,
    currentUser?: any,
  ) {
    const source = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        currentStep: true,
        customerId: true,
        customerName: true,
        customerPhone: true,
        projectTitle: true,
        productType: true,
        partsCount: true,
        handoverNote: true,
        estimatedTotal: true,
        hasCustomerInfo: true,
        hasSpecsInfo: true,
        hasPricingInfo: true,
        isAutoSave: true,
        isFreeEntry: true,
        scopeKey: true,
        deletedAt: true,
        createdById: true,
        payload: true,
      },
    });
    if (!source || source.deletedAt || source.isAutoSave) {
      throw new NotFoundException('پیش‌نویس مورد نظر برای کپی یافت نشد.');
    }
    if (source.createdById) {
      this.assertDraftAccess(source, userId, currentUser);
    }

    const nextTitle = (
      dto?.title?.trim() || `کپی از ${source.title}`
    ).slice(0, 200);

    const created = await this.prisma.woodOrderDraft.create({
      data: {
        title: nextTitle,
        currentStep: source.currentStep,
        ...(source.customerId !== undefined ? { customerId: source.customerId } : {}),
        customerName: source.customerName,
        customerPhone: source.customerPhone,
        projectTitle: source.projectTitle,
        productType: source.productType,
        partsCount: source.partsCount,
        handoverNote: source.handoverNote,
        estimatedTotal: source.estimatedTotal,
        hasCustomerInfo: source.hasCustomerInfo,
        hasSpecsInfo: source.hasSpecsInfo,
        hasPricingInfo: source.hasPricingInfo,
        isAutoSave: false,
        ...(source.isFreeEntry !== undefined ? { isFreeEntry: source.isFreeEntry } : {}),
        scopeKey: source.isFreeEntry ? `free:${randomUUID()}` : source.scopeKey,
        payload: (source.payload ?? {}) as Prisma.InputJsonValue,
        createdById: userId,
        updatedById: userId,
      },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(created);
  }

  async upsertOrderAutoSaveDraft(userId: string, dto: SaveWoodOrderDraftDto) {
    const meta = this.normalizeDraftMetadata(dto);
    const title = dto.title?.trim() || 'ذخیره خودکار اضطراری';
    const existing = await this.prisma.woodOrderDraft.findFirst({
      where: {
        createdById: userId,
        isAutoSave: true,
        scopeKey: meta.scopeKey,
      },
      select: { id: true, revision: true, updatedAt: true },
    });

    if (existing) {
      if (
        dto.expectedRevision !== undefined &&
        existing.revision !== undefined &&
        dto.expectedRevision !== existing.revision
      ) {
        throw this.buildDraftRevisionConflictException(existing);
      }
      const updated = await this.prisma.woodOrderDraft.update({
        where: { id: existing.id },
        data: {
          title,
          ...meta,
          ...(existing.revision !== undefined ? { revision: existing.revision + 1 } : {}),
          deletedAt: null,
          updatedById: userId,
        },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });
      return this.serializeDraftSummary(updated);
    }

    const created = await this.prisma.woodOrderDraft.create({
      data: {
        title,
        isAutoSave: true,
        ...meta,
        handoverNote: meta.handoverNote ?? null,
        createdById: userId,
        updatedById: userId,
      },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(created);
  }

  async deleteOrderDraft(id: string, userId: string, currentUser?: any) {
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: { id: true, isAutoSave: true, isFreeEntry: true, createdById: true, deletedAt: true, payload: true },
    });
    if (
      !existing ||
      existing.deletedAt ||
      (existing.isAutoSave && existing.createdById !== userId)
    ) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    this.assertDraftAccess(existing, userId, currentUser);

    if (existing.isAutoSave) {
      await this.prisma.woodOrderDraft.delete({ where: { id } });
      return { deleted: true, id };
    }

    await this.prisma.woodOrderDraft.update({
      where: { id },
      data: { deletedAt: new Date(), editingById: null, editingAt: null },
    });
    // پاکسازی خودکار پیش‌نویس‌های حذف‌شده قدیمی‌تر از ۲۴ ساعت
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    void this.prisma.woodOrderDraft
      .deleteMany({ where: { deletedAt: { lt: cutoff } } })
      .catch(() => {});

    return { deleted: true, id };
  }

  async assignCustomerToOrderDraft(
    id: string,
    userId: string,
    dto: AssignCustomerToDraftDto,
    currentUser?: any,
  ) {
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        id: true,
        isAutoSave: true,
        isFreeEntry: true,
        createdById: true,
        deletedAt: true,
        revision: true,
        updatedAt: true,
        payload: true,
      },
    });
    if (!existing || existing.deletedAt || existing.isAutoSave) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    this.assertDraftAccess(existing, userId, currentUser);

    if (
      dto.expectedRevision !== undefined &&
      existing.revision !== undefined &&
      dto.expectedRevision !== existing.revision
    ) {
      throw this.buildDraftRevisionConflictException(existing);
    }

    return this.runInTx(async (tx) => {
      const targetCustomerId = dto.customerId?.trim();
      let customer: any;
      if (targetCustomerId) {
        customer = await tx.customer.findUnique({
          where: { id: targetCustomerId },
          include: { phones: true },
        });
        if (!customer || (customer as any).isActive === false) {
          throw new NotFoundException({
            error: 'CUSTOMER_NOT_FOUND',
            message: 'مشتری انتخاب‌شده در سامانه یافت نشد.',
          });
        }
      } else if (dto.newCustomer) {
        customer = await this.resolveOrCreatePersonInTx(tx, {
          name: dto.newCustomer.fullName,
          phone: dto.newCustomer.phone,
          role: 'CUSTOMER',
        });
      } else {
        throw new BadRequestException({
          error: 'CUSTOMER_REQUIRED',
          message: 'انتخاب مشتری یا ثبت مشخصات مشتری جدید الزامی است.',
        });
      }

      const customerName =
        [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim() ||
        'مشتری';
      const customerPhone =
        customer.phones?.[0]?.phone ?? dto.newCustomer?.phone?.trim() ?? null;

      const updated = await tx.woodOrderDraft.update({
        where: { id },
        data: {
          customerId: customer.id,
          customerName,
          customerPhone,
          hasCustomerInfo: true,
          updatedById: userId,
          ...(existing.revision !== undefined ? { revision: existing.revision + 1 } : {}),
        },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });
      return this.serializeDraftSummary(updated);
    });
  }

  private extractStudioDraftFromDraftPayload(
    dtoStudioDraft: Record<string, unknown> | undefined,
    draftPayload: unknown,
  ): Record<string, unknown> | null {
    if (dtoStudioDraft && typeof dtoStudioDraft === 'object') {
      return dtoStudioDraft;
    }
    if (!draftPayload || typeof draftPayload !== 'object' || Array.isArray(draftPayload)) {
      return null;
    }
    const p = draftPayload as Record<string, unknown>;
    if (p.studioDraft && typeof p.studioDraft === 'object' && !Array.isArray(p.studioDraft)) {
      return p.studioDraft as Record<string, unknown>;
    }
    if (
      p.doorFacadeStudioDraft &&
      typeof p.doorFacadeStudioDraft === 'object' &&
      !Array.isArray(p.doorFacadeStudioDraft)
    ) {
      return p.doorFacadeStudioDraft as Record<string, unknown>;
    }
    if (p.draft && typeof p.draft === 'object' && !Array.isArray(p.draft)) {
      return p.draft as Record<string, unknown>;
    }
    if (p.draftVersion === 2 && Array.isArray(p.rows)) {
      return p;
    }
    return null;
  }

  private collectReferencedMaterialRefs(studioDraft: StudioDraft): Array<{
    partId?: string;
    materialId: string;
    thicknessMm?: number;
  }> {
    const refs: Array<{ partId?: string; materialId: string; thicknessMm?: number }> = [];
    if (studioDraft.projectDefaults?.materialId) {
      refs.push({
        materialId: studioDraft.projectDefaults.materialId,
        thicknessMm: studioDraft.projectDefaults.thicknessMm,
      });
    }
    if (studioDraft.projectDefaults?.substructureMaterialId) {
      refs.push({ materialId: studioDraft.projectDefaults.substructureMaterialId });
    }
    if (studioDraft.projectSettings?.concealedParts?.materialId) {
      refs.push({
        materialId: studioDraft.projectSettings.concealedParts.materialId,
        thicknessMm: studioDraft.projectSettings.concealedParts.thicknessMm,
      });
    }
    for (const row of studioDraft.rows) {
      const sp = (row.spec ?? {}) as Record<string, unknown>;
      if (typeof sp.materialId === 'string' && sp.materialId.trim()) {
        refs.push({
          partId: row.studioRowId,
          materialId: sp.materialId.trim(),
          thicknessMm: typeof sp.thicknessMm === 'number' ? sp.thicknessMm : undefined,
        });
      }
      if (typeof sp.substructureMaterialId === 'string' && sp.substructureMaterialId.trim()) {
        refs.push({
          partId: row.studioRowId,
          materialId: sp.substructureMaterialId.trim(),
        });
      }
      if (row.kind === 'PARAMETRIC_ASSEMBLY' && Array.isArray(sp.parts)) {
        for (const p of sp.parts as Array<Record<string, unknown>>) {
          if (typeof p?.materialId === 'string' && p.materialId.trim()) {
            const dims = p.dimsMm as Record<string, unknown> | undefined;
            refs.push({
              partId: typeof p.partId === 'string' ? p.partId : row.studioRowId,
              materialId: p.materialId.trim(),
              thicknessMm: typeof dims?.thicknessMm === 'number' ? dims.thicknessMm : undefined,
            });
          }
        }
      }
      if (row.kind === 'COMPOSITE_PROJECT' && Array.isArray(sp.subItems)) {
        for (const sub of sp.subItems as Array<Record<string, unknown>>) {
          const subSp = (sub?.spec ?? {}) as Record<string, unknown>;
          if (typeof subSp.materialId === 'string' && subSp.materialId.trim()) {
            refs.push({
              partId: typeof sub.subItemId === 'string' ? sub.subItemId : row.studioRowId,
              materialId: subSp.materialId.trim(),
              thicknessMm: typeof subSp.thicknessMm === 'number' ? subSp.thicknessMm : undefined,
            });
          }
        }
      }
    }
    return refs;
  }

  async convertOrderDraftToOrder(
    id: string,
    userId: string,
    dto: ConvertDraftToOrderDto = {},
    currentUser?: any,
  ) {
    const idempotencyKey = dto.idempotencyKey?.trim() || null;

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      if (typeof anyTx.$queryRaw === 'function') {
        await anyTx.$queryRaw`SELECT id FROM "WoodOrderDraft" WHERE id = ${id} FOR UPDATE`;
      }

      const draft = await tx.woodOrderDraft.findUnique({
        where: { id },
      });
      if (!draft || draft.deletedAt || draft.isAutoSave) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      this.assertDraftAccess(draft, userId, currentUser);

      // Idempotency check 1: draft already converted -> return exact same ProductionOrder
      if (draft.convertedOrderId) {
        const existingOrder = await tx.productionOrder.findUnique({
          where: { id: draft.convertedOrderId },
          include: this.orderCreateInclude,
        });
        if (existingOrder) {
          return {
            order: existingOrder,
            draft: this.serializeDraftSummary(draft as any),
            idempotentReplay: true,
          };
        }
      }

      // Idempotency check 2: clientRequestId on ProductionOrder
      const clientRequestId = idempotencyKey || `draft-convert:${draft.id}`;
      if (anyTx.productionOrder?.findUnique) {
        const existingByReq = await tx.productionOrder.findUnique({
          where: { clientRequestId },
          include: this.orderCreateInclude,
        });
        if (existingByReq) {
          return {
            order: existingByReq,
            draft: this.serializeDraftSummary(draft as any),
            idempotentReplay: true,
          };
        }
      }

      if (
        dto.expectedRevision !== undefined &&
        draft.revision !== undefined &&
        dto.expectedRevision !== draft.revision
      ) {
        throw this.buildDraftRevisionConflictException(draft);
      }

      const customerId = dto.customerId?.trim() || draft.customerId || undefined;
      const customerName = dto.customerName?.trim() || draft.customerName || undefined;
      const customerPhone = dto.customerPhone?.trim() || draft.customerPhone || undefined;

      if (!customerId && !(customerName && customerPhone)) {
        throw new BadRequestException({
          error: 'CUSTOMER_REQUIRED',
          message: 'برای تبدیل پیش‌نویس به سفارش، نسبت دادن مشتری الزامی است.',
        });
      }

      const rawStudioDraft = this.extractStudioDraftFromDraftPayload(
        dto.studioDraft,
        draft.payload,
      );

      let compiledPlan: CanonicalOrderPlan | null = null;
      let cuttingRows: Record<string, unknown>[] | undefined = undefined;
      let engineSnapshot: Record<string, unknown> | undefined = undefined;
      let customRoute: string[] | undefined = undefined;
      let estimatedTotal = draft.estimatedTotal ?? 0;

      if (rawStudioDraft) {
        const parsedDraft = studioDraftSchema.safeParse(rawStudioDraft);
        if (!parsedDraft.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_DRAFT',
            message: 'ساختار طرح استودیو برای تبدیل به سفارش معتبر نیست.',
            issues: parsedDraft.error.issues,
          });
        }

        const activeSettings = await this.getActiveWorkshopSettingsEntity(tx);
        const studioDraftForCompile: StudioDraft = {
          ...parsedDraft.data,
          workshopStandards:
            parsedDraft.data.workshopStandards ??
            (activeSettings.settingsJson as unknown as WorkshopStandards),
        };

        const catalog = await this.loadMaterialProfileCatalog(tx);
        const referencedMaterials = this.collectReferencedMaterialRefs(studioDraftForCompile);
        for (const ref of referencedMaterials) {
          const resolved = this.resolveSingleMaterialReference(ref.materialId, catalog);
          if (resolved.mappingStatus === 'NEEDS_MAPPING') {
            throw new BadRequestException({
              error: 'MATERIAL_NEEDS_MAPPING',
              materialId: ref.materialId,
              message: `متریال «${ref.materialId}» در بانک متریال تعریف یا تطبیق نشده است.`,
            });
          }
          if (
            resolved.mappingStatus === 'EXPERIMENTAL' &&
            dto.allowExperimentalMaterials === false
          ) {
            throw new BadRequestException({
              error: 'MATERIAL_REQUIRES_PRODUCT_MAPPING',
              materialId: ref.materialId,
              message: `برای تبدیل قطعی به سفارش، متریال «${resolved.profile?.nameFa ?? ref.materialId}» باید به کالای انبار متصل شود.`,
            });
          }
          if (ref.thicknessMm !== undefined && resolved.profile) {
            const thickIssue = validateMaterialThickness(resolved.profile, ref.thicknessMm, {
              partId: ref.partId,
              materialId: ref.materialId,
            });
            if (thickIssue) {
              throw new BadRequestException({
                error: thickIssue.code,
                message: thickIssue.message,
                issues: [thickIssue],
              });
            }
          }
        }

        compiledPlan = compileStudioDraftToOrderPlan(studioDraftForCompile, {
          orderId: draft.id,
        });

        if (compiledPlan.dfm.status === 'BLOCKED') {
          const firstBlocked = compiledPlan.dfm.issues.find((i) => i.severity === 'BLOCKED');
          throw new BadRequestException({
            error: 'DFM_BLOCKED',
            message: firstBlocked?.message || 'طرح دارای خطای فنی مسدودکننده است.',
            issues: compiledPlan.dfm.issues,
          });
        }

        customRoute = compiledPlan.orderRoute;
        cuttingRows = compiledPlan.bomItems.map((bom) => ({
          partName: bom.partName,
          materialType: bom.materialType,
          lengthMm: bom.cutDims.heightMm,
          widthMm: bom.cutDims.widthMm,
          thicknessMm: bom.thicknessMm,
          quantity: bom.quantity,
          grainDirection: bom.grainDirection,
          edgeL1: this.buildEdgeBandTag(bom.edgeBandsMm.L1),
          edgeL2: this.buildEdgeBandTag(bom.edgeBandsMm.L2),
          edgeW1: this.buildEdgeBandTag(bom.edgeBandsMm.W1),
          edgeW2: this.buildEdgeBandTag(bom.edgeBandsMm.W2),
          partKind: bom.partKind,
          materialRole: bom.materialRole,
          sheetNestable: bom.sheetNestable,
          materialCostExempt: bom.materialCostExempt,
          partIdKey: bom.partId,
          studioRowId: bom.studioRowId,
          requiresCnc: bom.requiresCnc,
          hasMiter45: bom.hasMiter45,
          customWorkflowSteps: bom.route.stations,
          preserveExplicitOrder: true,
          designSnapshot: {
            studioRowId: bom.studioRowId,
            ...(bom.bomKind ? { bomKind: bom.bomKind } : {}),
            ...(bom.cncOps.length > 0 ? { cncOps: bom.cncOps } : {}),
            route: bom.route,
          },
        }));
        engineSnapshot = createOrderSnapshot(draft.id, {
          workshopStandardsSnapshot: compiledPlan.workshopStandards,
          approvedPartsSnapshot: compiledPlan.approvedPartsSnapshot as any,
          manufacturingSnapshot: compiledPlan.manufacturingSnapshot,
        }) as unknown as Record<string, unknown>;
      }

      const overrideProjectTitle = dto.projectTitle?.trim() || undefined;
      const orderDto: CreateWoodOrderDto = {
        customerId,
        customerName,
        customerPhone,
        projectTitle: overrideProjectTitle || draft.projectTitle || draft.title,
        projectOrigin: dto.projectOrigin,
        referrerId: dto.referrerId,
        referrerName: dto.referrerName,
        referrerPhone: dto.referrerPhone,
        deliveryDestination: dto.deliveryDestination,
        deliveryAddress: dto.deliveryAddress,
        warehouseId: dto.warehouseId,
        notes: dto.notes ?? draft.handoverNote ?? undefined,
        clientRequestId,
        customRoute,
        totalCost: estimatedTotal || undefined,
        initialMaterials: {
          technicalReadinessStatus: 'READY_DESIGN',
          productType: draft.productType ?? undefined,
          sourceDraftId: draft.id,
        },
        ...(cuttingRows ? { cuttingRows: cuttingRows as any } : {}),
        ...(engineSnapshot ? { engineSnapshot, engineSchemaVersion: ENGINE_SCHEMA_VERSION } : {}),
      };

      const createdOrder = await this.createWoodProductionOrderInTx(
        tx,
        orderDto,
        currentUser,
        { sourceDraftId: draft.id },
      );

      const convertedAt = new Date();
      const updatedDraft = await tx.woodOrderDraft.update({
        where: { id: draft.id },
        data: {
          ...(overrideProjectTitle
            ? { title: overrideProjectTitle, projectTitle: overrideProjectTitle }
            : {}),
          convertedOrderId: createdOrder.id,
          convertedAt,
          updatedById: userId,
          ...(draft.revision !== undefined ? { revision: draft.revision + 1 } : {}),
        },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });

      return {
        order: createdOrder,
        draft: this.serializeDraftSummary(updatedDraft),
        ...(compiledPlan ? { compiledPlan } : {}),
        idempotentReplay: false,
      };
    });
  }

  async restoreOrderDraft(id: string, userId: string, currentUser?: any) {
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        id: true,
        isAutoSave: true,
        isFreeEntry: true,
        createdById: true,
        payload: true,
      },
    });
    if (!existing || existing.isAutoSave) {
      throw new NotFoundException('پیش‌نویس مورد نظر برای بازگردانی یافت نشد.');
    }
    this.assertDraftAccess(existing, userId, currentUser);
    const restored = await this.prisma.woodOrderDraft.update({
      where: { id },
      data: { deletedAt: null },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(restored);
  }

  async bulkDeleteOrderDrafts(ids: string[], userId: string, currentUser?: any) {
    const cleanIds = Array.from(new Set(ids.map((s) => s.trim()).filter(Boolean)));
    if (cleanIds.length === 0) return { deletedIds: [], deletedCount: 0 };
    const rows = await this.prisma.woodOrderDraft.findMany({
      where: {
        id: { in: cleanIds },
        isAutoSave: false,
        deletedAt: null,
      },
      select: {
        id: true,
        createdById: true,
        isFreeEntry: true,
        payload: true,
      },
    });
    for (const row of rows) {
      this.assertDraftAccess(row, userId, currentUser);
    }
    const targetIds = rows.map((r) => r.id);
    if (targetIds.length > 0) {
      await this.prisma.woodOrderDraft.updateMany({
        where: { id: { in: targetIds } },
        data: { deletedAt: new Date(), editingById: null, editingAt: null },
      });
    }
    return { deletedIds: targetIds, deletedCount: targetIds.length };
  }

  async bulkRestoreOrderDrafts(ids: string[], userId: string, currentUser?: any) {
    const cleanIds = Array.from(new Set(ids.map((s) => s.trim()).filter(Boolean)));
    if (cleanIds.length === 0) return { restoredCount: 0 };
    const rows = await this.prisma.woodOrderDraft.findMany({
      where: {
        id: { in: cleanIds },
        isAutoSave: false,
      },
      select: {
        id: true,
        createdById: true,
        isFreeEntry: true,
        payload: true,
      },
    });
    for (const row of rows) {
      this.assertDraftAccess(row, userId, currentUser);
    }
    const targetIds = rows.map((r) => r.id);
    if (targetIds.length === 0) return { restoredCount: 0 };
    const result = await this.prisma.woodOrderDraft.updateMany({
      where: {
        id: { in: targetIds },
        isAutoSave: false,
      },
      data: { deletedAt: null },
    });
    return { restoredCount: result.count };
  }

  async lockOrderDraft(id: string, userId: string, currentUser?: any) {
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        id: true,
        isAutoSave: true,
        isFreeEntry: true,
        createdById: true,
        payload: true,
        deletedAt: true,
        editingById: true,
        editingAt: true,
        editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
      },
    });
    if (!existing || existing.deletedAt || existing.isAutoSave) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    this.assertDraftAccess(existing, userId, currentUser);

    const previousSerialized = this.serializeDraftSummary(existing);
    const conflictEditor =
      previousSerialized.activeEditor &&
      previousSerialized.activeEditor.id !== userId
        ? previousSerialized.activeEditor
        : null;

    const updated = await this.prisma.woodOrderDraft.update({
      where: { id },
      data: { editingById: userId, editingAt: new Date() },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });

    return {
      draft: this.serializeDraftSummary(updated),
      conflictEditor,
    };
  }

  async unlockOrderDraft(id: string, userId: string) {
    await this.prisma.woodOrderDraft.updateMany({
      where: { id, editingById: userId },
      data: { editingById: null, editingAt: null },
    });
    return { released: true };
  }

  async clearOrderAutoSaveDraft(userId: string, scopeKey = 'new') {
    const normalizedScope = scopeKey.trim() || 'new';
    const result = await this.prisma.woodOrderDraft.deleteMany({
      where: {
        createdById: userId,
        isAutoSave: true,
        scopeKey: normalizedScope,
      },
    });
    return { deletedCount: result.count };
  }

  // ───────────────────────── قالب‌ها و پیش‌تنظیم‌های ۳ سطحی استودیو ─────────────────────────
  private static readonly TEMPLATE_PII_KEYS = new Set([
    'customerId',
    'customerName',
    'customerPhone',
    'deliveryAddress',
    'customerLink',
    'endClientName',
    'referrerId',
    'referrerName',
    'referrerPhone',
    'projectAddress',
  ]);

  private stripCustomerPiiFromTemplatePayload(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.stripCustomerPiiFromTemplatePayload(item));
    }
    if (value !== null && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (WoodIndustryService.TEMPLATE_PII_KEYS.has(k)) continue;
        out[k] = this.stripCustomerPiiFromTemplatePayload(v);
      }
      return out;
    }
    return value;
  }

  private extractStudioTemplateActor(currentUser: any): {
    userId: string;
    role: string;
  } {
    const userId = String(currentUser?.userId ?? currentUser?.id ?? '').trim();
    const role = String(currentUser?.role ?? '').trim().toUpperCase();
    if (!userId) {
      throw new ForbiddenException('شناسه کاربر برای دسترسی به قالب‌های استودیو معتبر نیست.');
    }
    return { userId, role };
  }

  private assertCanMutateStudioTemplate(
    template: { level: string; ownerUserId: string | null },
    actor: { userId: string; role: string },
  ): void {
    if (template.level === 'KARDO_DEFAULT') {
      throw new ForbiddenException(
        'قالب‌های پیش‌فرض کاردو فقط‌خواندنی هستند و قابل تغییر یا حذف نیستند.',
      );
    }
    if (template.level === 'WORKSHOP_SHARED') {
      if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
        throw new ForbiddenException(
          'ایجاد، ویرایش یا حذف قالب‌های اشتراکی کارگاه فقط برای مدیران مجاز است.',
        );
      }
      return;
    }
    if (template.level === 'USER_PERSONAL') {
      if (template.ownerUserId !== actor.userId && actor.role !== Role.ADMIN) {
        throw new ForbiddenException(
          'فقط مالک قالب یا مدیر سیستم مجاز به تغییر یا حذف این قالب شخصی است.',
        );
      }
      return;
    }
    throw new ForbiddenException('سطح قالب استودیو معتبر نیست.');
  }

  private validateStudioRowTemplateWrapper(
    category: StudioTemplateCategory,
    raw: Record<string, unknown>,
  ): Record<string, unknown> {
    const inner = raw.studioRow;
    if (!inner || typeof inner !== 'object' || Array.isArray(inner)) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: 'ساختار ردیف استودیو (studioRow) در قالب معتبر نیست.',
      });
    }
    const rowObj = inner as Record<string, unknown>;
    const expectedKind =
      category === 'FACE_CANVAS' || category === 'DOOR_STYLE'
        ? 'FLAT_PANEL'
        : category === 'COLUMN_PRESET'
          ? 'COLUMN'
          : category === 'CURVE_PRESET'
            ? 'CURVE_ARCH'
            : category === 'COMPOSITE_PROJECT'
              ? 'COMPOSITE_PROJECT'
              : category === 'PARAMETRIC_ASSEMBLY'
                ? 'PARAMETRIC_ASSEMBLY'
                : category === 'TRIM_STYLE'
                  ? 'LINEAR_TRIM'
                  : null;

    if (!expectedKind) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: `دسته‌بندی ${category} از ساختار studioRow پشتیبانی نمی‌کند.`,
      });
    }

    const candidateRow =
      rowObj.studioRowId !== undefined
        ? rowObj
        : { studioRowId: 'template-row', ...rowObj };
    const parsedRow = studioRowSchema.safeParse(candidateRow);
    if (!parsedRow.success) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: 'ساختار ردیف استودیو (studioRow) در قالب معتبر نیست.',
        issues: parsedRow.error.issues,
      });
    }
    if (parsedRow.data.kind !== expectedKind) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: `نوع ردیف (${parsedRow.data.kind}) با دسته‌بندی قالب (${category}) مطابقت ندارد.`,
      });
    }

    const validatedInner = this.validateStudioTemplatePayload(
      category === 'FACE_CANVAS' ? 'DOOR_STYLE' : category,
      rowObj,
    );
    return {
      ...raw,
      studioRow: validatedInner,
    };
  }

  private validateStudioTemplatePayload(
    category: StudioTemplateCategory,
    payload: unknown,
  ): Record<string, unknown> {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: 'محتوای قالب استودیو باید یک آبجکت معتبر JSON باشد.',
      });
    }

    const raw = this.stripCustomerPiiFromTemplatePayload(payload) as Record<string, unknown>;

    if ('studioRow' in raw && category !== 'OPTION_BUNDLE') {
      return this.validateStudioRowTemplateWrapper(category, raw);
    }

    if (category === 'FACE_CANVAS') {
      if (raw.kind === 'FLAT_PANEL' && raw.spec && typeof raw.spec === 'object') {
        return this.validateStudioTemplatePayload('DOOR_STYLE', raw);
      }
      const parsed = faceCanvasSchema.safeParse(raw);
      if (!parsed.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب بوم وجه (FaceCanvas) معتبر نیست.',
          issues: parsed.error.issues,
        });
      }
      return parsed.data as unknown as Record<string, unknown>;
    }

    if (category === 'COLUMN_PRESET') {
      if (raw.kind === 'COLUMN' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow =
          raw.studioRowId !== undefined ? raw : { studioRowId: 'template-column-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار قالب ردیف ستون معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const innerCol = (raw.spec as Record<string, unknown>).columnSpec as
          | Record<string, unknown>
          | undefined;
        if (!innerCol || typeof innerCol !== 'object') {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'قالب ستون باید دارای columnSpec معتبر باشد.',
          });
        }
        const innerParsed =
          innerCol.kind === 'RECT_FILLETED'
            ? rectFilletedSpecSchema.safeParse(innerCol)
            : innerCol.kind === 'STAVE_CHAIN' || Array.isArray(innerCol.staves)
              ? columnChainSpecSchema.safeParse(innerCol)
              : columnSpecSchema.safeParse(innerCol);
        if (!innerParsed.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار columnSpec درون قالب ستون معتبر نیست.',
            issues: innerParsed.error.issues,
          });
        }
        return raw;
      }
      if (raw.templateFormat === 'PARAMETRIC_COLUMN_V1') {
        if (!raw.columnSpec || typeof raw.columnSpec !== 'object' || Array.isArray(raw.columnSpec)) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'قالب پارامتریک ستون باید دارای فیلد columnSpec معتبر باشد.',
          });
        }
        const innerCol = raw.columnSpec as Record<string, unknown>;
        const innerParsed =
          innerCol.kind === 'RECT_FILLETED'
            ? rectFilletedSpecSchema.safeParse(innerCol)
            : innerCol.kind === 'STAVE_CHAIN' || Array.isArray(innerCol.staves)
              ? columnChainSpecSchema.safeParse(innerCol)
              : columnSpecSchema.safeParse(innerCol);
        if (!innerParsed.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار columnSpec درون قالب پارامتریک ستون معتبر نیست.',
            issues: innerParsed.error.issues,
          });
        }
        if (raw.options !== undefined) {
          const parsedOpts = studioRowSchema.shape.options.safeParse(raw.options);
          if (!parsedOpts.success) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: 'گزینه‌های قالب پارامتریک ستون معتبر نیست.',
              issues: parsedOpts.error.issues,
            });
          }
        }
        if (
          raw.miterTiming !== undefined &&
          raw.miterTiming !== 'BEFORE_COATING' &&
          raw.miterTiming !== 'AFTER_COATING'
        ) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'مقدار miterTiming در قالب پارامتریک ستون معتبر نیست.',
          });
        }
        return raw;
      }
      if (raw.columnSpec && typeof raw.columnSpec === 'object' && !Array.isArray(raw.columnSpec)) {
        const innerCol = raw.columnSpec as Record<string, unknown>;
        const innerParsed =
          innerCol.kind === 'RECT_FILLETED'
            ? rectFilletedSpecSchema.safeParse(innerCol)
            : innerCol.kind === 'STAVE_CHAIN' || Array.isArray(innerCol.staves)
              ? columnChainSpecSchema.safeParse(innerCol)
              : columnSpecSchema.safeParse(innerCol);
        if (!innerParsed.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار columnSpec درون قالب ستون معتبر نیست.',
            issues: innerParsed.error.issues,
          });
        }
        return {
          ...raw,
          columnSpec: innerParsed.data as unknown as Record<string, unknown>,
        };
      }

      const parsed =
        raw.kind === 'RECT_FILLETED'
          ? rectFilletedSpecSchema.safeParse(raw)
          : raw.kind === 'STAVE_CHAIN' || Array.isArray(raw.staves)
            ? columnChainSpecSchema.safeParse(raw)
            : columnSpecSchema.safeParse(raw);
      if (!parsed.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب ستون (ColumnSpec) معتبر نیست.',
          issues: parsed.error.issues,
        });
      }
      return parsed.data as unknown as Record<string, unknown>;
    }

    if (category === 'COMPOSITE_PROJECT') {
      if (raw.draftVersion === 2 && Array.isArray(raw.rows)) {
        const parsedDraft = studioDraftSchema.safeParse(raw);
        if (!parsedDraft.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار پیش‌نویس پروژه ترکیبی معتبر نیست.',
            issues: parsedDraft.error.issues,
          });
        }
        return parsedDraft.data as unknown as Record<string, unknown>;
      }
      if (raw.kind === 'COMPOSITE_PROJECT' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow =
          raw.studioRowId !== undefined ? raw : { studioRowId: 'template-composite-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار ردیف پروژه ترکیبی معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const parsedSpec = studioCompositeProjectSpecSchema.safeParse(raw.spec);
        if (!parsedSpec.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار قالب پروژه ترکیبی (COMPOSITE_PROJECT) معتبر نیست.',
            issues: parsedSpec.error.issues,
          });
        }
        return {
          ...raw,
          spec: parsedSpec.data as unknown as Record<string, unknown>,
        };
      }
      const parsed = studioCompositeProjectSpecSchema.safeParse(raw);
      if (!parsed.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب پروژه ترکیبی (COMPOSITE_PROJECT) معتبر نیست.',
          issues: parsed.error.issues,
        });
      }
      return parsed.data as unknown as Record<string, unknown>;
    }

    if (category === 'PARAMETRIC_ASSEMBLY') {
      if (raw.draftVersion === 2 && Array.isArray(raw.rows)) {
        const parsedDraft = studioDraftSchema.safeParse(raw);
        if (!parsedDraft.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار پروژه پارامتریک (StudioDraft) معتبر نیست.',
            issues: parsedDraft.error.issues,
          });
        }
        return parsedDraft.data as unknown as Record<string, unknown>;
      }
      if (raw.kind === 'PARAMETRIC_ASSEMBLY' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow = raw.studioRowId !== undefined ? raw : { studioRowId: 'template-parametric-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار ردیف مجموعه پارامتریک معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const parsedSpec = parametricAssemblySpecSchema.safeParse(raw.spec);
        if (!parsedSpec.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار مجموعه پارامتریک (PARAMETRIC_ASSEMBLY) معتبر نیست.',
            issues: parsedSpec.error.issues,
          });
        }
        return {
          ...raw,
          spec: parsedSpec.data as unknown as Record<string, unknown>,
        };
      }
      const parsedSpec = parametricAssemblySpecSchema.safeParse(raw);
      if (!parsedSpec.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب مجموعه پارامتریک (PARAMETRIC_ASSEMBLY) معتبر نیست.',
          issues: parsedSpec.error.issues,
        });
      }
      return parsedSpec.data as unknown as Record<string, unknown>;
    }

    if (category === 'TRIM_STYLE') {
      if (raw.kind === 'LINEAR_TRIM' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow =
          raw.studioRowId !== undefined ? raw : { studioRowId: 'template-trim-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار ردیف قطعه خطی (LINEAR_TRIM) معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const parsedSpec = linearTrimSpecSchema.safeParse(raw.spec);
        if (!parsedSpec.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'مشخصات قطعه خطی (LINEAR_TRIM) در قالب معتبر نیست.',
            issues: parsedSpec.error.issues,
          });
        }
        return {
          ...raw,
          spec: parsedSpec.data as unknown as Record<string, unknown>,
        };
      }
      const parsedSpec = linearTrimSpecSchema.safeParse(raw);
      if (!parsedSpec.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب تاج، پاخور و زیرچراغی (TRIM_STYLE) معتبر نیست.',
          issues: parsedSpec.error.issues,
        });
      }
      return parsedSpec.data as unknown as Record<string, unknown>;
    }

    if (category === 'CURVE_PRESET') {
      if (raw.kind === 'CURVE_ARCH' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow =
          raw.studioRowId !== undefined ? raw : { studioRowId: 'template-curve-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار ردیف قوس و منحنی معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const rawSpec = raw.spec as Record<string, unknown>;
        const curveCandidate =
          rawSpec.curveArchSpec && typeof rawSpec.curveArchSpec === 'object'
            ? rawSpec.curveArchSpec
            : rawSpec;
        const parsedCurve = curveArchSpecSchema.safeParse(curveCandidate);
        if (!parsedCurve.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار قالب قوس و منحنی (CurveArchSpec) معتبر نیست.',
            issues: parsedCurve.error.issues,
          });
        }
        return rawSpec.curveArchSpec
          ? {
              ...raw,
              spec: {
                ...rawSpec,
                curveArchSpec: parsedCurve.data as unknown as Record<string, unknown>,
              },
            }
          : {
              ...raw,
              spec: parsedCurve.data as unknown as Record<string, unknown>,
            };
      }
      if (
        raw.curveArchSpec &&
        typeof raw.curveArchSpec === 'object' &&
        !Array.isArray(raw.curveArchSpec)
      ) {
        const parsedCurve = curveArchSpecSchema.safeParse(raw.curveArchSpec);
        if (!parsedCurve.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار قالب قوس و منحنی (CurveArchSpec) معتبر نیست.',
            issues: parsedCurve.error.issues,
          });
        }
        return {
          ...raw,
          curveArchSpec: parsedCurve.data as unknown as Record<string, unknown>,
        };
      }
      const parsed = curveArchSpecSchema.safeParse(raw);
      if (!parsed.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب قوس و منحنی (CurveArchSpec) معتبر نیست.',
          issues: parsed.error.issues,
        });
      }
      return parsed.data as unknown as Record<string, unknown>;
    }

    if (category === 'DOOR_STYLE') {
      const hasExplicitRowId = raw.studioRowId !== undefined;
      const candidate = hasExplicitRowId ? raw : { studioRowId: 'template-row', ...raw };
      const parsedRow = studioRowSchema.safeParse(candidate);
      if (!parsedRow.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب سبک درب (StudioRow) معتبر نیست.',
          issues: parsedRow.error.issues,
        });
      }

      const spec = parsedRow.data.spec;
      if (spec.canvas !== undefined) {
        const parsedCanvas = faceCanvasSchema.safeParse(spec.canvas);
        if (!parsedCanvas.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'بوم وجه درون قالب سبک درب معتبر نیست.',
            issues: parsedCanvas.error.issues,
          });
        }
      }
      if (spec.surface !== undefined) {
        const parsedSurface = staveSurfaceSpecSchema.safeParse(spec.surface);
        if (!parsedSurface.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'مشخصات سطح (StaveSurfaceSpec) درون قالب سبک درب معتبر نیست.',
            issues: parsedSurface.error.issues,
          });
        }
      }

      const genericOptionValueSchema = optionValueSchema(
        studioRowSchema.shape.spec.valueType,
      );
      for (const optField of [
        'edgeBandsMm',
        'pressOversizePerSideMm',
        'cncTrimOversizePerSideMm',
        'ignoreUnderMm',
      ] as const) {
        if (spec[optField] !== undefined) {
          const parsedOpt = genericOptionValueSchema.safeParse(spec[optField]);
          if (!parsedOpt.success) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: `مقدار گزینه ${optField} در قالب سبک درب معتبر نیست.`,
              issues: parsedOpt.error.issues,
            });
          }
        }
      }

      if (parsedRow.data.kind === 'FLAT_PANEL') {
        for (const dimField of ['widthMm', 'heightMm', 'thicknessMm'] as const) {
          const val = spec[dimField];
          if (
            val !== undefined &&
            (typeof val !== 'number' || !Number.isFinite(val) || val <= 0)
          ) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: `مقدار ${dimField} در قالب سبک درب باید عدد مثبت معتبر باشد.`,
            });
          }
        }
      }

      return raw;
    }

    if (category === 'OPTION_BUNDLE') {
      const optionsRecordSchema = studioRowSchema.shape.options;
      const partEdgesSchema = studioRowSchema.shape.partEdges;

      const isOptionValueLiteral = (val: unknown): boolean =>
        Boolean(
          val &&
            typeof val === 'object' &&
            !Array.isArray(val) &&
            typeof (val as Record<string, unknown>).state === 'string' &&
            ['INHERITED', 'EXPLICIT_ZERO', 'DISABLED', 'VALUE'].includes(
              String((val as Record<string, unknown>).state),
            ),
        );

      const isBundleWrapper =
        ('options' in raw && !isOptionValueLiteral(raw.options)) ||
        'partEdges' in raw;

      if (isBundleWrapper) {
        const unknownKeys = Object.keys(raw).filter(
          (k) => k !== 'options' && k !== 'partEdges',
        );
        if (unknownKeys.length > 0) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: `فیلدهای غیرمجاز در بسته گزینه‌ها: ${unknownKeys.join(', ')}`,
          });
        }
        const optObj = raw.options;
        const edgeObj = raw.partEdges;
        const optCount =
          optObj && typeof optObj === 'object' && !Array.isArray(optObj)
            ? Object.keys(optObj).length
            : 0;
        const edgeCount =
          edgeObj && typeof edgeObj === 'object' && !Array.isArray(edgeObj)
            ? Object.keys(edgeObj).length
            : 0;
        if (optCount === 0 && edgeCount === 0) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'بسته گزینه‌ها باید حداقل یک گزینه یا تنظیم لبه داشته باشد.',
          });
        }
        if (optObj !== undefined) {
          if (
            !optObj ||
            typeof optObj !== 'object' ||
            Array.isArray(optObj) ||
            Object.keys(optObj).some((k) => !k.trim())
          ) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: 'ساختار گزینه‌ها در OPTION_BUNDLE معتبر نیست.',
            });
          }
          const parsedOpts = optionsRecordSchema.safeParse(optObj);
          if (!parsedOpts.success) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: 'مقادیر گزینه‌ها در بسته گزینه‌ها با OptionValue مطابقت ندارد.',
              issues: parsedOpts.error.issues,
            });
          }
        }
        if (edgeObj !== undefined) {
          const parsedEdges = partEdgesSchema.safeParse(edgeObj);
          if (!parsedEdges.success) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: 'تنظیمات لبه‌ها در بسته گزینه‌ها معتبر نیست.',
              issues: parsedEdges.error.issues,
            });
          }
        }
        return raw;
      }

      const keys = Object.keys(raw);
      if (keys.length === 0 || keys.some((k) => !k.trim())) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'بسته گزینه‌ها نمی‌تواند خالی باشد یا کلید نامعتبر داشته باشد.',
        });
      }
      const parsedFlat = optionsRecordSchema.safeParse(raw);
      if (!parsedFlat.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار بسته گزینه‌ها با OptionValue مطابقت ندارد.',
          issues: parsedFlat.error.issues,
        });
      }
      return raw;
    }

    throw new BadRequestException({
      error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
      message: `دسته‌بندی قالب استودیو معتبر نیست: ${String(category)}`,
    });
  }

  async listStudioTemplates(
    currentUser: any,
    query?: ListStudioTemplatesQueryDto,
  ) {
    const actor = this.extractStudioTemplateActor(currentUser);
    const search = query?.search?.trim();
    const andFilters: Prisma.StudioTemplateWhereInput[] = [
      {
        OR: [
          { level: 'KARDO_DEFAULT' },
          { level: 'WORKSHOP_SHARED' },
          { level: 'USER_PERSONAL', ownerUserId: actor.userId },
        ],
      },
    ];

    if (query?.level) {
      andFilters.push({ level: query.level });
    }
    if (query?.category) {
      andFilters.push({ category: query.category });
    }
    if (query?.templateType) {
      andFilters.push({
        OR: [
          { templateType: query.templateType },
          { templateType: null, category: query.templateType },
        ],
      });
    }
    if (query?.displayCategory) {
      andFilters.push({ displayCategory: query.displayCategory.trim() });
    }
    if (query?.folderName) {
      andFilters.push({ folderName: query.folderName.trim() });
    }
    if (query?.tag) {
      andFilters.push({ tags: { has: query.tag.trim() } });
    }
    if (query?.includeExperimental === false) {
      andFilters.push({ isExperimental: false });
    }
    if (search) {
      andFilters.push({
        OR: [
          { nameFa: { contains: search, mode: 'insensitive' } },
          { code: { contains: search, mode: 'insensitive' } },
          { descriptionFa: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    return this.prisma.studioTemplate.findMany({
      where: {
        isActive: true,
        AND: andFilters,
      },
      orderBy: [{ level: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  async createStudioTemplate(dto: CreateStudioTemplateDto, currentUser: any) {
    const actor = this.extractStudioTemplateActor(currentUser);

    if (dto.level === 'KARDO_DEFAULT') {
      throw new ForbiddenException(
        'قالب‌های پیش‌فرض کاردو فقط‌خواندنی هستند و امکان ساخت دستی در این سطح وجود ندارد.',
      );
    }
    if (
      dto.level === 'WORKSHOP_SHARED' &&
      actor.role !== Role.ADMIN &&
      actor.role !== Role.MANAGER
    ) {
      throw new ForbiddenException(
        'ساخت قالب اشتراکی کارگاه فقط برای مدیران مجاز است.',
      );
    }

    const validatedPayload = this.validateStudioTemplatePayload(
      dto.category,
      dto.payload,
    );
    const code = dto.code.trim();
    const nameFa = dto.nameFa.trim();
    const descriptionFa = dto.descriptionFa?.trim() || null;

    const existingCode = await this.prisma.studioTemplate.findUnique({
      where: { code },
      select: { id: true },
    });
    if (existingCode) {
      throw new ConflictException({
        error: 'STUDIO_TEMPLATE_CODE_EXISTS',
        message: `کد قالب «${code}» قبلاً ثبت شده است.`,
      });
    }

    const ownerUserId = dto.level === 'USER_PERSONAL' ? actor.userId : null;
    const cleanTags = Array.isArray(dto.tags)
      ? Array.from(new Set(dto.tags.map((t) => t.trim()).filter(Boolean)))
      : undefined;

    try {
      return await this.prisma.studioTemplate.create({
        data: {
          code,
          nameFa,
          descriptionFa,
          level: dto.level,
          category: dto.category,
          ...(dto.templateType !== undefined ? { templateType: dto.templateType } : {}),
          ...(dto.displayCategory !== undefined ? { displayCategory: dto.displayCategory.trim() || null } : {}),
          ...(dto.folderName !== undefined ? { folderName: dto.folderName.trim() || null } : {}),
          ...(cleanTags !== undefined ? { tags: cleanTags } : {}),
          ...(dto.isExperimental !== undefined ? { isExperimental: dto.isExperimental } : {}),
          schemaVersion: dto.schemaVersion ?? 1,
          payload: validatedPayload as Prisma.InputJsonValue,
          ownerUserId,
          isActive: dto.isActive ?? true,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException({
          error: 'STUDIO_TEMPLATE_CODE_EXISTS',
          message: `کد قالب «${code}» قبلاً ثبت شده است.`,
        });
      }
      throw error;
    }
  }

  async updateStudioTemplate(
    id: string,
    dto: UpdateStudioTemplateDto,
    currentUser: any,
  ) {
    const actor = this.extractStudioTemplateActor(currentUser);
    const existing = await this.prisma.studioTemplate.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('قالب استودیو مورد نظر یافت نشد.');
    }

    this.assertCanMutateStudioTemplate(existing, actor);

    const data: Prisma.StudioTemplateUpdateInput = {};
    if (dto.nameFa !== undefined) {
      data.nameFa = dto.nameFa.trim();
    }
    if (dto.descriptionFa !== undefined) {
      data.descriptionFa = dto.descriptionFa ? dto.descriptionFa.trim() : null;
    }
    if (dto.templateType !== undefined) {
      data.templateType = dto.templateType;
    }
    if (dto.displayCategory !== undefined) {
      data.displayCategory = dto.displayCategory ? dto.displayCategory.trim() : null;
    }
    if (dto.folderName !== undefined) {
      data.folderName = dto.folderName ? dto.folderName.trim() : null;
    }
    if (dto.tags !== undefined) {
      data.tags = Array.from(new Set(dto.tags.map((t) => t.trim()).filter(Boolean)));
    }
    if (dto.isExperimental !== undefined) {
      data.isExperimental = dto.isExperimental;
    }
    if (dto.schemaVersion !== undefined) {
      data.schemaVersion = dto.schemaVersion;
    }
    if (dto.payload !== undefined) {
      const validated = this.validateStudioTemplatePayload(
        existing.category as StudioTemplateCategory,
        dto.payload,
      );
      data.payload = validated as Prisma.InputJsonValue;
    }
    if (dto.isActive !== undefined) {
      data.isActive = dto.isActive;
    }

    return this.prisma.studioTemplate.update({
      where: { id },
      data,
    });
  }

  async deleteStudioTemplate(id: string, currentUser: any) {
    const actor = this.extractStudioTemplateActor(currentUser);
    const existing = await this.prisma.studioTemplate.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('قالب استودیو مورد نظر یافت نشد.');
    }

    this.assertCanMutateStudioTemplate(existing, actor);

    const updated = await this.prisma.studioTemplate.update({
      where: { id },
      data: { isActive: false },
    });
    return {
      deleted: true,
      id: updated.id,
      isActive: updated.isActive,
    };
  }

  async ensureKardoBuiltInSampleTemplates() {
    const anyPrisma = this.prisma as any;
    if (typeof anyPrisma.studioTemplate?.findUnique !== 'function') {
      return { seeded: 0, skipped: 0, templates: [] };
    }

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const templates: any[] = [];

    for (const def of KARDO_BUILT_IN_SAMPLES) {
      const rowPayload = this.stripCustomerPiiFromTemplatePayload(
        def.buildRow(),
      ) as Record<string, unknown>;
      const canonicalPayload = this.validateStudioTemplatePayload(
        def.templateType,
        { studioRow: rowPayload },
      );
      const existing = await this.prisma.studioTemplate.findUnique({
        where: { code: def.code },
      });

      if (!existing) {
        const created = await this.prisma.studioTemplate.create({
          data: {
            code: def.code,
            nameFa: def.nameFa,
            descriptionFa: def.descriptionFa,
            level: 'KARDO_DEFAULT',
            category: def.templateType,
            templateType: def.templateType,
            displayCategory: def.displayCategory,
            folderName: def.folderName,
            tags: [...def.tags],
            isExperimental: true,
            schemaVersion: 1,
            payload: canonicalPayload as Prisma.InputJsonValue,
            ownerUserId: null,
            isActive: true,
          },
        });
        createdCount++;
        templates.push(created);
        continue;
      }

      if (existing.level !== 'KARDO_DEFAULT') {
        skippedCount++;
        templates.push(existing);
        continue;
      }

      const updated = await this.prisma.studioTemplate.update({
        where: { id: existing.id },
        data: {
          nameFa: def.nameFa,
          descriptionFa: def.descriptionFa,
          category: def.templateType,
          templateType: def.templateType,
          displayCategory: def.displayCategory,
          folderName: def.folderName,
          tags: [...def.tags],
          isExperimental: true,
          payload: canonicalPayload as Prisma.InputJsonValue,
          isActive: true,
        },
      });
      updatedCount++;
      templates.push(updated);
    }

    return {
      total: KARDO_BUILT_IN_SAMPLES.length,
      created: createdCount,
      updated: updatedCount,
      skipped: skippedCount,
      templates,
    };
  }

  // ───────────────────────── بانک متریال (WoodMaterialProfile) ─────────────────────────
  private toEngineMaterialProfile(row: any): EngineWoodMaterialProfile {
    const legacyByCode = Object.values(LEGACY_MATERIAL_MAP).find(
      (p) => p.code === row.code || p.id === row.code,
    );
    return {
      id: row.id,
      code: row.code,
      nameFa: row.nameFa,
      productId: row.productId ?? null,
      mappingStatus: (row.mappingStatus || 'EXPERIMENTAL') as MaterialMappingStatus,
      materialKind: (row.materialKind || 'MDF') as MaterialKind,
      nominalThicknessMm: Number(row.nominalThicknessMm),
      actualThicknessMm: row.actualThicknessMm !== null && row.actualThicknessMm !== undefined ? Number(row.actualThicknessMm) : null,
      allowedThicknessesMm: legacyByCode?.allowedThicknessesMm ?? [Number(row.nominalThicknessMm)],
      allowedSheetSizes: Array.isArray(row.allowedSheetSizes) ? row.allowedSheetSizes : [],
      hasGrain: Boolean(row.hasGrain),
      grainDirection: (row.defaultGrain || 'NONE') as MaterialGrainDirection,
      allowRotation: row.allowRotation !== false,
      veneerType: row.veneerType ?? null,
      colorCode: row.colorCode ?? null,
      finishType: legacyByCode?.finishType ?? null,
      bendable: Boolean(row.bendable),
      minBendRadiusMm: row.minBendRadiusMm !== null && row.minBendRadiusMm !== undefined ? Number(row.minBendRadiusMm) : null,
      curveMethodLimits: (row.curveMethodLimits as Record<string, unknown> | null) ?? null,
      isExperimental: Boolean(row.isExperimental),
    };
  }

  private async loadMaterialProfileCatalog(
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<EngineWoodMaterialProfile[]> {
    const anyDb = db as any;
    if (typeof anyDb.woodMaterialProfile?.findMany !== 'function') {
      return [];
    }
    const rows = await anyDb.woodMaterialProfile.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
    return rows.map((row: any) => this.toEngineMaterialProfile(row));
  }

  private resolveSingleMaterialReference(
    materialId: string | undefined,
    catalog: readonly EngineWoodMaterialProfile[],
  ) {
    const id = (materialId ?? '').trim();
    if (!id) {
      return resolveMaterialReference(id, catalog);
    }
    const directCatalogMatch = catalog.find((p) => p.id === id || p.code === id);
    if (directCatalogMatch) {
      return resolveMaterialReference(directCatalogMatch.id, catalog);
    }
    const legacy = LEGACY_MATERIAL_MAP[id];
    if (legacy) {
      const catalogByLegacyCode = catalog.find((p) => p.code === legacy.code || p.id === legacy.id);
      if (catalogByLegacyCode) {
        return resolveMaterialReference(catalogByLegacyCode.id, catalog);
      }
      return resolveMaterialReference(id, catalog);
    }
    return resolveMaterialReference(id, catalog);
  }

  async ensureDefaultExperimentalMaterials() {
    const anyPrisma = this.prisma as any;
    if (typeof anyPrisma.woodMaterialProfile?.findUnique !== 'function') {
      return { seeded: 0, skipped: 0 };
    }

    const seenCodes = new Set<string>();
    let seeded = 0;
    let skipped = 0;

    for (const profile of Object.values(LEGACY_MATERIAL_MAP)) {
      if (seenCodes.has(profile.code)) continue;
      seenCodes.add(profile.code);

      const existing = await anyPrisma.woodMaterialProfile.findUnique({
        where: { code: profile.code },
      });
      if (existing) {
        skipped++;
        continue;
      }

      await anyPrisma.woodMaterialProfile.create({
        data: {
          code: profile.code,
          nameFa: profile.nameFa,
          productId: null,
          mappingStatus: 'EXPERIMENTAL',
          materialKind: profile.materialKind,
          nominalThicknessMm: profile.nominalThicknessMm,
          actualThicknessMm: profile.actualThicknessMm ?? null,
          allowedSheetSizes: profile.allowedSheetSizes as unknown as Prisma.InputJsonValue,
          hasGrain: profile.hasGrain,
          defaultGrain: profile.grainDirection,
          allowRotation: profile.allowRotation,
          veneerType: profile.veneerType ?? null,
          colorCode: profile.colorCode ?? null,
          bendable: profile.bendable,
          minBendRadiusMm: profile.minBendRadiusMm ?? null,
          curveMethodLimits: (profile.curveMethodLimits ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          isExperimental: true,
          isActive: true,
        },
      });
      seeded++;
    }

    return { seeded, skipped };
  }

  private serializeWoodMaterialRow(row: any) {
    const product = row.product
      ? {
          id: row.product.id,
          sku: row.product.sku,
          name: row.product.name,
          unit: row.product.unit,
          isActive: row.product.isActive,
          latestPrice:
            Array.isArray(row.product.prices) && row.product.prices.length > 0
              ? row.product.prices[0]
              : null,
          inventorySummary: {
            totalQuantity: Array.isArray(row.product.inventories)
              ? row.product.inventories.reduce(
                  (sum: number, inv: any) => sum + Number(inv?.quantity ?? 0),
                  0,
                )
              : 0,
            locationCount: Array.isArray(row.product.inventories)
              ? row.product.inventories.length
              : 0,
          },
        }
      : null;

    return {
      ...row,
      grainDirection: row.defaultGrain ?? 'NONE',
      product,
    };
  }

  async listWoodMaterials(query?: ListWoodMaterialsQueryDto) {
    const anyPrisma = this.prisma as any;
    const andFilters: Record<string, unknown>[] = [{ isActive: true }];

    if (query?.materialKind) {
      andFilters.push({ materialKind: query.materialKind });
    }
    if (query?.thicknessMm !== undefined) {
      andFilters.push({ nominalThicknessMm: Number(query.thicknessMm) });
    }
    if (query?.mappingStatus) {
      andFilters.push({ mappingStatus: query.mappingStatus });
    }
    if (query?.includeExperimental === false) {
      andFilters.push({ isExperimental: false });
    }
    const search = query?.search?.trim();
    if (search) {
      andFilters.push({
        OR: [
          { nameFa: { contains: search, mode: 'insensitive' } },
          { code: { contains: search, mode: 'insensitive' } },
          { veneerType: { contains: search, mode: 'insensitive' } },
          { product: { name: { contains: search, mode: 'insensitive' } } },
          { product: { sku: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    const rows = await anyPrisma.woodMaterialProfile.findMany({
      where: { AND: andFilters },
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            unit: true,
            isActive: true,
            prices: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            inventories: {
              select: {
                locationId: true,
                quantity: true,
              },
            },
          },
        },
      },
      orderBy: [{ mappingStatus: 'asc' }, { nominalThicknessMm: 'asc' }, { code: 'asc' }],
    });

    const items = rows.map((row: any) => this.serializeWoodMaterialRow(row));
    return {
      items,
      total: items.length,
    };
  }

  async createWoodMaterialProfile(dto: CreateWoodMaterialDto, currentUser?: any) {
    const actor = this.extractStudioTemplateActor(currentUser);
    if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException('ثبت متریال جدید فقط برای مدیران مجاز است.');
    }

    const anyPrisma = this.prisma as any;
    const code = dto.code.trim();
    const productId = dto.productId?.trim() || null;

    if (productId) {
      const product = await this.prisma.product.findUnique({ where: { id: productId } });
      if (!product) {
        throw new NotFoundException({
          error: 'PRODUCT_NOT_FOUND',
          message: 'کالای انبار انتخاب‌شده برای اتصال به متریال یافت نشد.',
        });
      }
    }

    const mappingStatus =
      dto.mappingStatus ?? (productId ? 'MAPPED' : 'EXPERIMENTAL');
    const isExperimental =
      dto.isExperimental ?? (mappingStatus !== 'MAPPED');

    try {
      const created = await anyPrisma.woodMaterialProfile.create({
        data: {
          code,
          nameFa: dto.nameFa.trim(),
          productId,
          mappingStatus,
          materialKind: dto.materialKind,
          nominalThicknessMm: dto.nominalThicknessMm,
          actualThicknessMm: dto.actualThicknessMm ?? null,
          allowedSheetSizes: (dto.allowedSheetSizes ?? []) as unknown as Prisma.InputJsonValue,
          hasGrain: dto.hasGrain ?? false,
          defaultGrain: dto.defaultGrain ?? 'NONE',
          allowRotation: dto.allowRotation ?? true,
          veneerType: dto.veneerType?.trim() || null,
          colorCode: dto.colorCode?.trim() || null,
          bendable: dto.bendable ?? false,
          minBendRadiusMm: dto.minBendRadiusMm ?? null,
          curveMethodLimits: (dto.curveMethodLimits ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          isExperimental,
          isActive: dto.isActive ?? true,
        },
        include: {
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              unit: true,
              isActive: true,
              prices: { orderBy: { createdAt: 'desc' }, take: 1 },
              inventories: { select: { locationId: true, quantity: true } },
            },
          },
        },
      });
      return this.serializeWoodMaterialRow(created);
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException({
          error: 'WOOD_MATERIAL_CONFLICT',
          message: 'کد متریال یا کالای متصل تکراری است.',
        });
      }
      throw error;
    }
  }

  async updateWoodMaterialProfile(id: string, dto: UpdateWoodMaterialDto, currentUser?: any) {
    const actor = this.extractStudioTemplateActor(currentUser);
    if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException('ویرایش متریال فقط برای مدیران مجاز است.');
    }

    const anyPrisma = this.prisma as any;
    const existing = await anyPrisma.woodMaterialProfile.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('پروفیل متریال مورد نظر یافت نشد.');
    }

    const data: Record<string, unknown> = {};
    if (dto.nameFa !== undefined) data.nameFa = dto.nameFa.trim();
    if (dto.materialKind !== undefined) data.materialKind = dto.materialKind;
    if (dto.nominalThicknessMm !== undefined) data.nominalThicknessMm = dto.nominalThicknessMm;
    if (dto.actualThicknessMm !== undefined) data.actualThicknessMm = dto.actualThicknessMm;
    if (dto.allowedSheetSizes !== undefined) {
      data.allowedSheetSizes = dto.allowedSheetSizes as unknown as Prisma.InputJsonValue;
    }
    if (dto.hasGrain !== undefined) data.hasGrain = dto.hasGrain;
    if (dto.defaultGrain !== undefined) data.defaultGrain = dto.defaultGrain;
    if (dto.allowRotation !== undefined) data.allowRotation = dto.allowRotation;
    if (dto.veneerType !== undefined) data.veneerType = dto.veneerType ? dto.veneerType.trim() : null;
    if (dto.colorCode !== undefined) data.colorCode = dto.colorCode ? dto.colorCode.trim() : null;
    if (dto.bendable !== undefined) data.bendable = dto.bendable;
    if (dto.minBendRadiusMm !== undefined) data.minBendRadiusMm = dto.minBendRadiusMm;
    if (dto.curveMethodLimits !== undefined) {
      data.curveMethodLimits = (dto.curveMethodLimits ?? Prisma.JsonNull) as Prisma.InputJsonValue;
    }
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    if (dto.productId !== undefined) {
      const nextProductId = dto.productId ? dto.productId.trim() : null;
      if (nextProductId) {
        const product = await this.prisma.product.findUnique({ where: { id: nextProductId } });
        if (!product) {
          throw new NotFoundException({
            error: 'PRODUCT_NOT_FOUND',
            message: 'کالای انبار انتخاب‌شده برای اتصال به متریال یافت نشد.',
          });
        }
        data.productId = nextProductId;
        if (dto.mappingStatus === undefined) data.mappingStatus = 'MAPPED';
        if (dto.isExperimental === undefined) data.isExperimental = false;
      } else {
        data.productId = null;
        if (dto.mappingStatus === undefined) data.mappingStatus = 'NEEDS_MAPPING';
        if (dto.isExperimental === undefined) data.isExperimental = true;
      }
    }
    if (dto.mappingStatus !== undefined) data.mappingStatus = dto.mappingStatus;
    if (dto.isExperimental !== undefined) data.isExperimental = dto.isExperimental;

    const updated = await anyPrisma.woodMaterialProfile.update({
      where: { id },
      data,
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            unit: true,
            isActive: true,
            prices: { orderBy: { createdAt: 'desc' }, take: 1 },
            inventories: { select: { locationId: true, quantity: true } },
          },
        },
      },
    });
    return this.serializeWoodMaterialRow(updated);
  }

  async resolveWoodMaterials(dto: ResolveWoodMaterialsDto) {
    const ids = [
      ...(dto.materialId ? [dto.materialId] : []),
      ...(Array.isArray(dto.materialIds) ? dto.materialIds : []),
    ];
    const catalog = await this.loadMaterialProfileCatalog(this.prisma);
    const items = ids.map((rawId) => this.resolveSingleMaterialReference(rawId, catalog));
    return {
      items,
      ...(items.length === 1 ? { resolved: items[0] } : {}),
    };
  }

  // ───────────────────────── تنظیمات مهندسی کارگاه و کالیبراسیون ─────────────────────────
  private buildDefaultWorkshopSettingsPayload() {
    return {
      id: null,
      version: 0,
      isActive: false,
      isExperimental: true,
      calibrationStatus: 'DEFAULT' as const,
      calibratedAt: null,
      calibratedById: null,
      calibrationNote: null,
      settingsJson: {
        ...initialWorkshopStandards(),
        isExperimental: true,
      },
      updatedById: null,
      createdAt: null,
      updatedAt: null,
    };
  }

  private async getActiveWorkshopSettingsEntity(
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ) {
    const anyDb = db as any;
    if (typeof anyDb.workshopEngineeringSettings?.findMany !== 'function') {
      return this.buildDefaultWorkshopSettingsPayload();
    }
    const active = await anyDb.workshopEngineeringSettings.findFirst({
      where: { isActive: true },
      orderBy: { version: 'desc' },
    });
    if (active) return active;
    const latest = await anyDb.workshopEngineeringSettings.findFirst({
      orderBy: { version: 'desc' },
    });
    return latest ?? this.buildDefaultWorkshopSettingsPayload();
  }

  async getWorkshopEngineeringSettings() {
    const anyPrisma = this.prisma as any;
    if (typeof anyPrisma.workshopEngineeringSettings?.findMany !== 'function') {
      return {
        active: this.buildDefaultWorkshopSettingsPayload(),
        versions: [],
      };
    }
    const versions = await anyPrisma.workshopEngineeringSettings.findMany({
      orderBy: { version: 'desc' },
      include: {
        calibratedBy: {
          select: WoodIndustryService.DRAFT_AUTHOR_SELECT,
        },
      },
    });
    const active =
      versions.find((v: any) => v.isActive) ??
      versions[0] ??
      this.buildDefaultWorkshopSettingsPayload();

    return {
      active,
      versions,
    };
  }

  async updateWorkshopEngineeringSettings(
    dto: UpdateWorkshopEngineeringSettingsDto,
    currentUser?: any,
  ) {
    const actor = this.extractStudioTemplateActor(currentUser);
    if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException(
        'تغییر تنظیمات مهندسی کارگاه فقط برای مدیران مجاز است.',
      );
    }

    const parsed = workshopStandardsSchema.safeParse(dto.settingsJson);
    if (!parsed.success) {
      throw new BadRequestException({
        error: 'INVALID_WORKSHOP_STANDARDS',
        message: 'ساختار تنظیمات مهندسی کارگاه معتبر نیست.',
        issues: parsed.error.issues,
      });
    }

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      const latest = await anyTx.workshopEngineeringSettings.findFirst({
        orderBy: { version: 'desc' },
      });
      if (
        dto.expectedVersion !== undefined &&
        latest &&
        latest.version !== dto.expectedVersion
      ) {
        throw new ConflictException({
          code: 'WORKSHOP_SETTINGS_VERSION_CONFLICT',
          error: 'WORKSHOP_SETTINGS_VERSION_CONFLICT',
          message: 'تنظیمات مهندسی کارگاه توسط کاربر دیگری به‌روزرسانی شده است. لطفاً دوباره بارگذاری کنید.',
          currentVersion: latest.version,
        });
      }
      const nextVersion = (latest?.version ?? 0) + 1;

      await anyTx.workshopEngineeringSettings.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });

      const calibrationStatus = 'DEFAULT' as const;
      const isExperimental =
        calibrationStatus === 'DEFAULT' ? true : (dto.isExperimental ?? true);
      const created = await anyTx.workshopEngineeringSettings.create({
        data: {
          version: nextVersion,
          isActive: true,
          isExperimental,
          calibrationStatus,
          calibratedAt: null,
          calibratedById: null,
          calibrationNote: dto.note?.trim() || null,
          settingsJson: {
            ...parsed.data,
            isExperimental,
            standardsVersion: nextVersion,
          } as unknown as Prisma.InputJsonValue,
          updatedById: actor.userId,
        },
      });

      const versions = await anyTx.workshopEngineeringSettings.findMany({
        orderBy: { version: 'desc' },
        include: {
          calibratedBy: {
            select: WoodIndustryService.DRAFT_AUTHOR_SELECT,
          },
        },
      });

      return {
        active: created,
        versions,
      };
    });
  }

  private applyCalibrationToSettingsJson(
    rawJson: Record<string, unknown>,
    params: {
      calibrationStatus: 'WORKSHOP_VERIFIED' | 'MATERIAL_VERIFIED';
      calibrationNote: string;
      caliperReadingMm?: number;
      target?: string;
      verifiedBy?: string;
      verifiedAtIso: string;
      version: number;
    },
  ): Record<string, unknown> {
    const validKeySet = new Set<string>(CALIBRATION_KEYS);
    const targetKeys =
      params.target && params.target !== 'all' && validKeySet.has(params.target)
        ? [params.target]
        : [...CALIBRATION_KEYS];

    const noteText =
      typeof params.caliperReadingMm === 'number' && Number.isFinite(params.caliperReadingMm)
        ? `${params.calibrationNote} (کولیس: ${params.caliperReadingMm}mm)`
        : params.calibrationNote;

    const meta = {
      status: params.calibrationStatus,
      ...(params.verifiedBy ? { verifiedBy: params.verifiedBy } : {}),
      verifiedAt: params.verifiedAtIso,
      ...(noteText ? { note: noteText } : {}),
    };

    const existingCal =
      rawJson.calibration && typeof rawJson.calibration === 'object'
        ? (rawJson.calibration as { standards?: Record<string, unknown> })
        : {};
    const nextStandards: Record<string, unknown> = {
      ...(existingCal.standards && typeof existingCal.standards === 'object'
        ? existingCal.standards
        : {}),
    };
    for (const k of targetKeys) {
      nextStandards[k] = meta;
    }

    const propagateStatus = (
      recordObj: unknown,
      enabled: boolean,
    ): Record<string, unknown> | undefined => {
      if (!recordObj || typeof recordObj !== 'object') return undefined;
      if (!enabled) return recordObj as Record<string, unknown>;
      const next: Record<string, unknown> = {};
      for (const [entryKey, entryVal] of Object.entries(
        recordObj as Record<string, unknown>,
      )) {
        next[entryKey] =
          entryVal && typeof entryVal === 'object'
            ? { ...(entryVal as Record<string, unknown>), verificationStatus: params.calibrationStatus }
            : entryVal;
      }
      return next;
    };

    const targetSet = new Set(targetKeys);
    const nextSheetLimits = propagateStatus(rawJson.sheetLimits, targetSet.has('sheetLimits'));
    const nextCncBedLimits = propagateStatus(rawJson.cncBedLimits, targetSet.has('cncBedLimits'));
    const nextMaterialLimits = propagateStatus(rawJson.materialLimits, targetSet.has('materialLimits'));

    return {
      ...rawJson,
      ...(nextSheetLimits ? { sheetLimits: nextSheetLimits } : {}),
      ...(nextCncBedLimits ? { cncBedLimits: nextCncBedLimits } : {}),
      ...(nextMaterialLimits ? { materialLimits: nextMaterialLimits } : {}),
      calibration: {
        standards: nextStandards,
      },
      isExperimental: false,
      standardsVersion: params.version,
    };
  }

  async calibrateWorkshopEngineeringSettings(
    dto: CalibrateWorkshopEngineeringSettingsDto,
    currentUser?: any,
  ) {
    const actor = this.extractStudioTemplateActor(currentUser);
    if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException(
        'تأیید کالیبراسیون کارگاه فقط برای مدیران مجاز است.',
      );
    }

    const calibrationNote = dto.calibrationNote?.trim();
    if (!calibrationNote) {
      throw new BadRequestException({
        error: 'CALIBRATION_NOTE_REQUIRED',
        message: 'ذکر یادداشت/اندازه‌گیری برای تأیید کالیبراسیون الزامی است.',
      });
    }

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      let target = dto.version
        ? await anyTx.workshopEngineeringSettings.findUnique({
            where: { version: dto.version },
          })
        : await anyTx.workshopEngineeringSettings.findFirst({
            where: { isActive: true },
            orderBy: { version: 'desc' },
          });

      if (!target && dto.version) {
        throw new NotFoundException('نسخه تنظیمات کارگاه برای کالیبراسیون یافت نشد.');
      }

      const now = new Date();
      const verifiedAtIso = now.toISOString();
      if (!target) {
        const baseStandards = initialWorkshopStandards() as unknown as Record<string, unknown>;
        const nextJson = this.applyCalibrationToSettingsJson(baseStandards, {
          calibrationStatus: dto.calibrationStatus,
          calibrationNote,
          caliperReadingMm: dto.caliperReadingMm,
          target: dto.target,
          verifiedBy: actor.userId ?? undefined,
          verifiedAtIso,
          version: 1,
        });
        target = await anyTx.workshopEngineeringSettings.create({
          data: {
            version: 1,
            isActive: true,
            isExperimental: false,
            calibrationStatus: dto.calibrationStatus,
            calibratedAt: now,
            calibratedById: actor.userId,
            calibrationNote,
            settingsJson: nextJson as unknown as Prisma.InputJsonValue,
            updatedById: actor.userId,
          },
          include: {
            calibratedBy: {
              select: WoodIndustryService.DRAFT_AUTHOR_SELECT,
            },
          },
        });
        return target;
      }

      const currentJson =
        target.settingsJson && typeof target.settingsJson === 'object'
          ? (target.settingsJson as Record<string, unknown>)
          : (initialWorkshopStandards() as unknown as Record<string, unknown>);
      const nextJson = this.applyCalibrationToSettingsJson(currentJson, {
        calibrationStatus: dto.calibrationStatus,
        calibrationNote,
        caliperReadingMm: dto.caliperReadingMm,
        target: dto.target,
        verifiedBy: actor.userId ?? undefined,
        verifiedAtIso,
        version: target.version,
      });

      const updated = await anyTx.workshopEngineeringSettings.update({
        where: { id: target.id },
        data: {
          calibrationStatus: dto.calibrationStatus,
          calibratedAt: now,
          calibratedById: actor.userId,
          calibrationNote,
          isExperimental: false,
          settingsJson: nextJson as unknown as Prisma.InputJsonValue,
          updatedById: actor.userId,
        },
        include: {
          calibratedBy: {
            select: WoodIndustryService.DRAFT_AUTHOR_SELECT,
          },
        },
      });
      return updated;
    });
  }

  async previewEngineeringSettingsUpgrade(dto: PreviewStandardsUpgradeDto) {
    const parsedDraft = studioDraftSchema.safeParse(dto.studioDraft);
    if (!parsedDraft.success) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_DRAFT',
        message: 'ساختار StudioDraft برای پیش‌نمایش استاندارد معتبر نیست.',
        issues: parsedDraft.error.issues,
      });
    }

    const currentStandards: WorkshopStandards =
      parsedDraft.data.workshopStandards ?? initialWorkshopStandards();

    let targetStandards: WorkshopStandards;
    let targetVersion: number | null = null;
    if (dto.targetStandards) {
      const parsedTarget = workshopStandardsSchema.safeParse(dto.targetStandards);
      if (!parsedTarget.success) {
        throw new BadRequestException({
          error: 'INVALID_WORKSHOP_STANDARDS',
          message: 'استاندارد هدف معتبر نیست.',
          issues: parsedTarget.error.issues,
        });
      }
      targetStandards = parsedTarget.data;
    } else if (dto.targetVersion !== undefined) {
      const anyPrisma = this.prisma as any;
      const row = await anyPrisma.workshopEngineeringSettings.findUnique({
        where: { version: dto.targetVersion },
      });
      if (!row) {
        throw new NotFoundException('نسخه تنظیمات کارگاه یافت نشد.');
      }
      targetVersion = row.version;
      targetStandards = workshopStandardsSchema.parse(row.settingsJson);
    } else {
      const active = await this.getActiveWorkshopSettingsEntity(this.prisma);
      targetVersion = active.version ?? 0;
      targetStandards = workshopStandardsSchema.parse(active.settingsJson);
    }

    const diffs = previewStandardsDiff(currentStandards, targetStandards);
    return {
      currentVersion: currentStandards.standardsVersion ?? 0,
      targetVersion,
      hasChanges: diffs.length > 0,
      diffs,
      targetStandards,
    };
  }

  // ───────────────────────── کامپایل پیش‌نمایش استودیو در سرور (E07) ─────────────────────────
  async compileStudioDraftPreview(dto: StudioCompilePreviewDto) {
    const parsedDraft = studioDraftSchema.safeParse(dto.studioDraft);
    if (!parsedDraft.success) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_DRAFT',
        message: 'ساختار StudioDraft معتبر نیست.',
        issues: parsedDraft.error.issues,
      });
    }

    const activeSettings = await this.getActiveWorkshopSettingsEntity(this.prisma);
    const shouldUseActive =
      dto.useActiveWorkshopSettings !== false && !parsedDraft.data.workshopStandards;
    const effectiveDraft: StudioDraft = {
      ...parsedDraft.data,
      workshopStandards: shouldUseActive
        ? workshopStandardsSchema.parse(activeSettings.settingsJson)
        : (parsedDraft.data.workshopStandards ?? initialWorkshopStandards()),
    };

    const orderId =
      dto.orderId?.trim() ||
      effectiveDraft.orderId ||
      effectiveDraft.draftId ||
      'studio-preview';

    const plan = compileStudioDraftToOrderPlan(effectiveDraft, {
      orderId,
      revision: dto.revision,
    });

    const catalog = await this.loadMaterialProfileCatalog(this.prisma);
    const materialResolution = plan.bomItems.map((bom) => {
      const res = this.resolveSingleMaterialReference(bom.materialId, catalog);
      return {
        partId: bom.partId,
        partName: bom.partName,
        materialId: bom.materialId,
        mappingStatus: res.mappingStatus,
        resolvedBy: res.resolvedBy,
        productId: res.profile?.productId ?? null,
        isExperimental: res.isExperimental,
      };
    });

    const totalRawSheetAreaSqM = computeBomTotalRawSheetAreaSqM(plan.bomItems);
    const ratePerSqM = dto.experimentalRatePerSqM ?? 0;
    const sheetCostRials = Math.round(totalRawSheetAreaSqM * ratePerSqM);

    return {
      plan,
      materialResolution,
      calibrationStatus: activeSettings.calibrationStatus ?? 'DEFAULT',
      isExperimental: Boolean(activeSettings.isExperimental ?? true),
      pricing: {
        currency: 'IRR',
        ratePerSqM,
        totalRawSheetAreaSqM,
        estimatedMaterialTotal: sheetCostRials,
        isExperimental: true,
      },
    };
  }
}

