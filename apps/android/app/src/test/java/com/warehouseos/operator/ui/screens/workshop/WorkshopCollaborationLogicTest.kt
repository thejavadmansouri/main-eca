package com.warehouseos.operator.ui.screens.workshop

import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import org.junit.Assert.assertEquals
import org.junit.Test

class WorkshopCollaborationLogicTest {

    @Test
    fun `buildPresetShares distributes equal shares summing to 100 for 3 collaborators`() {
        val active = listOf(
            StationCollaboratorDto(userId = "lead", role = "LEAD", status = "ACTIVE"),
            StationCollaboratorDto(userId = "h1", role = "HELPER", status = "ACTIVE"),
            StationCollaboratorDto(userId = "h2", role = "HELPER", status = "ACTIVE"),
        )
        val shares = WorkshopStationViewModel.buildPresetShares(active, leadWeightPercent = null)
        assertEquals(3, shares.size)
        assertEquals(100.0, shares.sumOf { it.sharePercent }, 0.01)
        assertEquals(33.33, shares[0].sharePercent, 0.01)
        assertEquals(33.33, shares[1].sharePercent, 0.01)
        assertEquals(33.34, shares[2].sharePercent, 0.01)
    }

    @Test
    fun `buildPresetShares assigns 70 percent to lead and splits 30 percent across helpers`() {
        val active = listOf(
            StationCollaboratorDto(userId = "lead", role = "LEAD", status = "ACTIVE"),
            StationCollaboratorDto(userId = "h1", role = "HELPER", status = "ACTIVE"),
            StationCollaboratorDto(userId = "h2", role = "HELPER", status = "ACTIVE"),
        )
        val shares = WorkshopStationViewModel.buildPresetShares(active, leadWeightPercent = 70)
        assertEquals(70.0, shares.first { it.userId == "lead" }.sharePercent, 0.01)
        assertEquals(15.0, shares.first { it.userId == "h1" }.sharePercent, 0.01)
        assertEquals(15.0, shares.first { it.userId == "h2" }.sharePercent, 0.01)
        assertEquals(100.0, shares.sumOf { it.sharePercent }, 0.01)
    }

    @Test
    fun `nextStationFor follows order customRoute and normalizes aliases`() {
        val order = StationOrderDto(
            id = "o1",
            code = "MO-1",
            customRoute = listOf("CUTTING", "CNC", "FINISHING", "QC_PACKING"),
        )
        assertEquals("CNC", WorkshopCollaborationRepository.nextStationFor(order, "SAW"))
        assertEquals("PAINT", WorkshopCollaborationRepository.nextStationFor(order, "CNC"))
        assertEquals("QC_PACK", WorkshopCollaborationRepository.nextStationFor(order, "PAINT"))
        assertEquals("INST", WorkshopCollaborationRepository.nextStationFor(order, "QC_PACK"))
    }
}
