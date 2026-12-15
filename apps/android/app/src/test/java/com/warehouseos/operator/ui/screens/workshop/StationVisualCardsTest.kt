package com.warehouseos.operator.ui.screens.workshop

import com.warehouseos.operator.data.remote.dto.StationPartDto
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StationVisualCardsTest {

    @Test
    fun `edge banding calculator computes exact banded edges and total linear meters`() {
        val part = StationPartDto(
            id = "p1",
            partName = "درب کابینت",
            barcode = "ORD-1-01",
            lengthMm = 720.0,
            widthMm = 400.0,
            thicknessMm = 16.0,
            quantity = 3,
            edgeL1 = "2mm PVC",
            edgeL2 = "بدون نوار",
            edgeW1 = "1mm سفید",
            edgeW2 = "NONE",
        )

        val summary = EdgeBandingCalculator.compute(part)
        assertTrue(summary.l1.isBanded)
        assertTrue(summary.l1.isThickPvc)
        assertFalse(summary.l2.isBanded)
        assertTrue(summary.w1.isBanded)
        assertFalse(summary.w1.isThickPvc)
        assertFalse(summary.w2.isBanded)
        assertEquals(2, summary.bandedCount)
        assertEquals(1.12, summary.linearMetersPerPiece, 0.001)
        assertEquals(3.36, summary.totalLinearMeters, 0.001)
    }

    @Test
    fun `cnc geometry parser extracts designSnapshot ops, coordinates, depth, and shape`() {
        val snapshot = Json.parseToJsonElement(
            """
            {
              "templateCode": "SHAKER-DOOR",
              "shape": "SHAKER",
              "cncOps": [
                {
                  "opId": "op-groove-1",
                  "label": "شیار قاب رو",
                  "type": "GROOVE",
                  "depthMm": 5,
                  "toolFamily": "V-Bit 90",
                  "approvedBy": "مدیر فنی"
                },
                {
                  "opId": "op-hinge-1",
                  "label": "جای لولا گازور",
                  "type": "HINGE",
                  "xMm": 100,
                  "yMm": 22,
                  "diameterMm": 35,
                  "depthMm": 13
                }
              ]
            }
            """.trimIndent(),
        ).jsonObject

        val part = StationPartDto(
            id = "p-cnc",
            partName = "درب شیکر",
            lengthMm = 720.0,
            widthMm = 400.0,
            isCnc = true,
            designSnapshot = snapshot,
        )

        val parsed = CncGeometryParser.parse(part)
        assertEquals("SHAKER", parsed.shapeKind)
        assertEquals("SHAKER-DOOR", parsed.templateCode)
        assertEquals(2, parsed.ops.size)
        assertEquals(CncOpKind.GROOVE, parsed.ops[0].kind)
        assertTrue(parsed.ops[0].isApproved)
        assertEquals(5.0, parsed.ops[0].depthMm!!, 0.01)
        assertEquals("V-Bit 90", parsed.ops[0].toolFamily)
        assertEquals(CncOpKind.HINGE, parsed.ops[1].kind)
        assertEquals(100.0, parsed.ops[1].xMm!!, 0.01)
        assertEquals(35.0, parsed.ops[1].diameterMm!!, 0.01)
    }

    @Test
    fun `workshop color mapper resolves hex, RAL, Persian wood and glossy finishes`() {
        val hex = WorkshopColorMapper.resolve("#28A9B0", finishType = "سوپرمات")
        assertEquals("#28A9B0", hex.hexLabel)
        assertEquals("سوپرمات", hex.finishLabel)

        val ral = WorkshopColorMapper.resolve("RAL 7035 طوسی مات", finishType = "پلی‌اورتان")
        assertEquals("#D7D7D7", ral.hexLabel)
        assertTrue(ral.isLight)
        assertEquals("پلی‌اورتان", ral.finishLabel)

        val wood = WorkshopColorMapper.resolve("W-04", colorName = "روکش چوب گردویی", finishType = "NATURAL_VENEER_BUNDLE")
        assertTrue(wood.isWoodGrain)
        assertFalse(wood.isLight)

        val gloss = WorkshopColorMapper.resolve("سفید هایگلاس براق")
        assertTrue(gloss.isGlossy)
        assertTrue(gloss.isLight)
    }

    @Test
    fun `incoming review station guard excludes SAW and includes CNC, EDGE, VACUUM, PAINT`() {
        assertFalse(WorkshopStationViewModel.isIncomingReviewStation("SAW"))
        assertFalse(WorkshopStationViewModel.isIncomingReviewStation("CUTTING"))
        assertTrue(WorkshopStationViewModel.isIncomingReviewStation("CNC"))
        assertTrue(WorkshopStationViewModel.isIncomingReviewStation("EDGE"))
        assertTrue(WorkshopStationViewModel.isIncomingReviewStation("VACUUM"))
        assertTrue(WorkshopStationViewModel.isIncomingReviewStation("PAINT"))
    }
}
