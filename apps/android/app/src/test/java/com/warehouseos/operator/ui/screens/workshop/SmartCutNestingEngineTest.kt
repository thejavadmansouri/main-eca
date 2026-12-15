package com.warehouseos.operator.ui.screens.workshop

import com.warehouseos.operator.data.remote.dto.OffcutItemDto
import com.warehouseos.operator.data.remote.dto.PieceStatusDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SmartCutNestingEngineTest {

    @Test
    fun `keeps all pieces on sheet without deleting cut or transferred pieces - only visualState changes`() {
        val fullPart = StationPartDto(
            id = "part-door",
            partName = "درب کابینت",
            barcode = "59C01K-R01",
            materialType = "هایگلاس سفید ۱۶ میل",
            lengthMm = 720.0,
            widthMm = 400.0,
            thicknessMm = 16.0,
            quantity = 3,
            edgeL1 = "PVC 2mm",
            isCnc = true,
            printCount = 0,
            pieceStatuses = listOf(
                PieceStatusDto(index = 1, pieceBarcode = "59C01K-001", currentStationCode = "CNC", status = "ACCEPTED", printCount = 1, completedStations = listOf("SAW")),
                PieceStatusDto(index = 2, pieceBarcode = "59C01K-002", currentStationCode = "SAW", status = "PENDING", printCount = 0),
                PieceStatusDto(index = 3, pieceBarcode = "59C01K-003", currentStationCode = "SAW", status = "DEFECT_REPORTED", printCount = 0),
            ),
        )
        val order = StationOrderDto(
            id = "ord-1",
            code = "59C01K",
            customRoute = listOf("SAW", "CNC", "PAINT"),
            cuttingListItems = listOf(fullPart.copy(quantity = 2)),
            sheetPlanItems = listOf(fullPart),
        )

        val planSaw = SmartCutNestingEngine.buildPlan(order, "SAW")
        assertEquals(1, planSaw.totalSheets)
        assertEquals(3, planSaw.totalPieces)

        val sheet = planSaw.groups.single().sheets.single()
        val pieces = sheet.pieces
        assertEquals(3, pieces.size)
        assertTrue("Expected saw cutting lines to be generated", sheet.cuttingSequence.isNotEmpty())
        assertTrue("Expected usable remnant offcuts for remnant warehouse", sheet.usableOutgoingOffcuts.isNotEmpty())

        val locallyCut = setOf(SmartCutNestingEngine.pieceKey("part-door", 2))
        val locallyPrinted = setOf(SmartCutNestingEngine.pieceKey("part-door", 2))
        val p1 = pieces.first { it.pieceIndex == 1 }
        val p2 = pieces.first { it.pieceIndex == 2 }
        val p3 = pieces.first { it.pieceIndex == 3 }

        assertEquals(SheetPieceVisualState.TRANSFERRED, p1.visualState("SAW", locallyCut))
        assertEquals(SheetPieceVisualState.CUT_MARKED, p2.visualState("SAW", locallyCut))
        assertEquals(SheetPieceVisualState.DEFECTIVE, p3.visualState("SAW", locallyCut))

        // Label print indicators
        assertTrue(p1.hasPrintedLabel(emptySet())) // serverPrintCount = 1
        assertFalse(p2.hasPrintedLabel(emptySet()))
        assertTrue(p2.hasPrintedLabel(locallyPrinted))
        assertFalse(p3.hasPrintedLabel(locallyPrinted))

        assertTrue(SmartCutNestingEngine.isSmartCutStation("SAW"))
        assertTrue(SmartCutNestingEngine.isSmartCutStation("CNC"))
        val planCnc = SmartCutNestingEngine.buildPlan(order, "CNC")
        assertEquals(3, planCnc.totalPieces)
    }

    @Test
    fun `matches fuzzy material offcuts from remnant warehouse and places pieces onto offcut sheet`() {
        val drawerBottom = StationPartDto(
            id = "part-fiber-1",
            partName = "کف باکس کشو (فیبر ۴ میل)",
            barcode = "59C002-F1",
            materialType = "فیبر پشت ۴ میل · 2440 × 1220",
            lengthMm = 1216.0,
            widthMm = 624.0,
            thicknessMm = 4.0,
            quantity = 1,
            currentStationCode = "SAW",
        )
        val warehouseOffcut = OffcutItemDto(
            id = "off-4mm-1",
            barcode = "OFC-1678x1200-DGFL-EF3",
            materialType = "فیبر پشت ۳ یا ۴ میل · ضخامت قطعه 4 میلی‌متر",
            thicknessMm = 4.0,
            lengthMm = 1678.0,
            widthMm = 1200.0,
            status = "AVAILABLE",
            shelfLocation = "انبار پرتی - پالت P1",
        )
        val order = StationOrderDto(
            id = "ord-2",
            code = "59C002",
            cuttingListItems = listOf(drawerBottom),
            sheetPlanItems = listOf(drawerBottom),
        )

        val plan = SmartCutNestingEngine.buildPlan(
            order = order,
            stationCode = "SAW",
            availableOffcuts = listOf(warehouseOffcut),
        )

        assertEquals(1, plan.incomingWarehouseOffcuts.size)
        assertEquals("OFC-1678x1200-DGFL-EF3", plan.incomingWarehouseOffcuts.single().offcut.barcode)

        val firstSheet = plan.groups.single().sheets.first()
        assertTrue(firstSheet.isFromOffcutWarehouse)
        assertEquals("off-4mm-1", firstSheet.sourceOffcutId)
        assertEquals("انبار پرتی - پالت P1", firstSheet.shelfLocation)
        assertEquals("OFC-1678x1200-DGFL-EF3", firstSheet.pieces.single().incomingOffcutBarcode)
    }

    @Test
    fun `parses lockedNestingPlan from order initialMaterials with cuttingSequence and usable offcuts`() {
        val part = StationPartDto(
            id = "p-top",
            partName = "صفحه میز",
            barcode = "59C001-001",
            materialType = "گردو ۱۸ میل",
            lengthMm = 1400.0,
            widthMm = 650.0,
            thicknessMm = 18.0,
            quantity = 1,
            printCount = 1,
            currentStationCode = "SAW",
        )
        val initialMaterialsJson = Json.parseToJsonElement(
            """
            {
              "lockedNestingPlan": {
                "version": 1,
                "source": "step2_nesting",
                "result": {
                  "groups": [
                    {
                      "materialName": "گردو ۱۸ میل",
                      "sheets": [
                        {
                          "sheetNumber": 1,
                          "width": 2800,
                          "height": 2070,
                          "trim": 10,
                          "kerf": 4,
                          "efficiency": 48,
                          "parts": [
                            {
                              "baseId": "p-top",
                              "pieceIndex": 1,
                              "name": "صفحه میز",
                              "x": 10,
                              "y": 10,
                              "width": 1400,
                              "height": 650,
                              "rotated": false,
                              "edges": { "top": true, "bottom": false, "left": true, "right": false }
                            }
                          ],
                          "offcuts": [
                            { "x": 1414, "y": 10, "width": 1376, "height": 650 },
                            { "x": 10, "y": 664, "width": 120, "height": 150 }
                          ],
                          "cuttingSequence": [
                            {
                              "stepNumber": 1,
                              "stage": 1,
                              "orientation": "H",
                              "x1": 10,
                              "y1": 660,
                              "x2": 2790,
                              "y2": 660,
                              "fenceSettingMm": 650,
                              "cutLengthMm": 2780,
                              "partName": "صفحه میز"
                            }
                          ]
                        }
                      ]
                    }
                  ]
                }
              }
            }
            """.trimIndent(),
        ).jsonObject

        val order = StationOrderDto(
            id = "ord-locked",
            code = "59C001",
            initialMaterials = initialMaterialsJson,
            cuttingListItems = listOf(part),
            sheetPlanItems = listOf(part),
        )

        val plan = SmartCutNestingEngine.buildPlan(order, "SAW")
        assertTrue(plan.isFromLockedDesignPlan)
        assertEquals(1, plan.totalSheets)
        assertEquals(1, plan.totalOutgoingUsableOffcuts)

        val sheet = plan.groups.single().sheets.single()
        assertEquals(1, sheet.cuttingSequence.size)
        assertEquals(650.0, sheet.cuttingSequence.single().fenceSettingMm, 0.01)
        assertEquals("p-top:1", sheet.cuttingSequence.single().targetPieceKey)
        assertEquals(1, sheet.usableOutgoingOffcuts.size)
        val piece = sheet.pieces.single()
        assertNotNull(piece)
        assertTrue(piece.hasPrintedLabel(emptySet()))
    }
}
