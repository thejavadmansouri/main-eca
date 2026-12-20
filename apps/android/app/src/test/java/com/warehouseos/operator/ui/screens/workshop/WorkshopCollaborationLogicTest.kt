package com.warehouseos.operator.ui.screens.workshop

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.ActiveKioskOperatorDto
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinResponse
import com.warehouseos.operator.data.remote.dto.WorkstationDto
import com.warehouseos.operator.data.repository.KioskOperatorSessionState
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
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

        assertEquals("SAW", WorkshopCollaborationRepository.previousStationFor(order, "CNC"))
        assertEquals("CNC", WorkshopCollaborationRepository.previousStationFor(order, "PAINT"))
        assertEquals("SAW", WorkshopCollaborationRepository.previousStationFor(order, "SAW"))
    }

    @Test
    fun `nextStationFor skips PAINT when order route includes veneer or vacuum`() {
        val veneerOrder = StationOrderDto(
            id = "o2",
            code = "59C001",
            customRoute = listOf("SAW", "CNC", "VENEER_PRESS", "TRIM", "PAINT", "QC_PACK"),
        )
        assertEquals("VENEER_PRESS", WorkshopCollaborationRepository.nextStationFor(veneerOrder, "CNC"))
        assertEquals("TRIM", WorkshopCollaborationRepository.nextStationFor(veneerOrder, "VENEER_PRESS"))
        assertEquals("QC_PACK", WorkshopCollaborationRepository.nextStationFor(veneerOrder, "TRIM"))
        assertEquals("TRIM", WorkshopCollaborationRepository.previousStationFor(veneerOrder, "QC_PACK"))

        val vacuumOrder = StationOrderDto(
            id = "o3",
            code = "MO-3",
            customRoute = listOf("SAW", "CNC", "VACUUM", "PAINT", "QC_PACK"),
        )
        assertEquals("QC_PACK", WorkshopCollaborationRepository.nextStationFor(vacuumOrder, "VACUUM"))
    }

    @Test
    fun `applyKioskSession updates active operator identity and canManageOrderCollaboration when switching A to B`() {
        val opA = ActiveKioskOperatorDto(
            employeeId = "emp-a",
            linkedUserId = "u-lead-a",
            personnelCode = "101",
            fullName = "اپراتور الف",
        )
        val opB = ActiveKioskOperatorDto(
            employeeId = "emp-b",
            linkedUserId = "u-helper-b",
            personnelCode = "102",
            fullName = "اپراتور ب",
        )
        val order = StationOrderDto(
            id = "o-collab",
            code = "59C010",
            collaborators = listOf(
                StationCollaboratorDto(userId = "u-lead-a", role = "LEAD", status = "ACTIVE"),
                StationCollaboratorDto(userId = "u-helper-b", role = "HELPER", status = "ACTIVE"),
            ),
        )
        val base = WorkshopStationUiState(
            stationInfo = WorkstationDto(code = "EDGE", name = "نوار لبه", assignedUserId = "u-lead-a"),
            currentUserId = "station-tablet",
            currentUserName = "تبلت ایستگاه",
            currentUserRole = "ADMIN",
        )

        val stateA = WorkshopStationViewModel.applyKioskSession(
            state = base,
            session = KioskOperatorSessionState(activeOperator = opA, expiresAtMs = 9_999_999_999_999L),
            stationUserId = "station-tablet",
            stationUserName = "تبلت ایستگاه",
            stationUserRole = "ADMIN",
        )
        assertEquals("u-lead-a", stateA.currentUserId)
        assertEquals("اپراتور الف", stateA.currentUserName)
        assertEquals("STAFF", stateA.currentUserRole)
        assertTrue(stateA.canManageOrderCollaboration(order))

        val stateB = WorkshopStationViewModel.applyKioskSession(
            state = stateA,
            session = KioskOperatorSessionState(activeOperator = opB, expiresAtMs = 9_999_999_999_999L),
            stationUserId = "station-tablet",
            stationUserName = "تبلت ایستگاه",
            stationUserRole = "ADMIN",
        )
        assertEquals("u-helper-b", stateB.currentUserId)
        assertEquals("اپراتور ب", stateB.currentUserName)
        assertEquals("STAFF", stateB.currentUserRole)
        assertFalse(stateB.canManageOrderCollaboration(order))
    }

    @Test
    fun `applyKioskSession revokes elevated role and userId on PIN expiry until cleared`() {
        val opA = ActiveKioskOperatorDto(
            employeeId = "emp-a",
            linkedUserId = "u-lead-a",
            personnelCode = "101",
            fullName = "اپراتور الف",
        )
        val base = WorkshopStationUiState(
            stationInfo = WorkstationDto(code = "SAW", name = "برش", assignedUserId = "u-lead-a"),
            currentUserId = "station-tablet",
            currentUserName = "تبلت ایستگاه",
            currentUserRole = "ADMIN",
        )
        val order = StationOrderDto(id = "o1", code = "59C011")

        val expired = WorkshopStationViewModel.applyKioskSession(
            state = base,
            session = KioskOperatorSessionState(activeOperator = null, expiredOperator = opA),
            stationUserId = "station-tablet",
            stationUserName = "تبلت ایستگاه",
            stationUserRole = "ADMIN",
        )
        assertEquals("", expired.currentUserId)
        assertEquals("STAFF", expired.currentUserRole)
        assertFalse(expired.isManager)
        assertFalse(expired.canManageOrderCollaboration(order))

        val cleared = WorkshopStationViewModel.applyKioskSession(
            state = expired,
            session = KioskOperatorSessionState(),
            stationUserId = "station-tablet",
            stationUserName = "تبلت ایستگاه",
            stationUserRole = "ADMIN",
        )
        assertEquals("station-tablet", cleared.currentUserId)
        assertEquals("ADMIN", cleared.currentUserRole)
        assertTrue(cleared.isManager)
        assertTrue(cleared.canManageOrderCollaboration(order))
    }

    @Test
    fun `reduceKioskPinResult preserves dialog on network error and clears error on B retry`() {
        val initial = WorkshopStationUiState(isKioskDialogOpen = true, isVerifyingKioskPin = true)
        val afterNetErr = WorkshopStationViewModel.reduceKioskPinResult(
            initial,
            ApiResult.NetworkError(java.io.IOException("network timeout")),
        )
        assertFalse(afterNetErr.isVerifyingKioskPin)
        assertTrue(afterNetErr.isKioskDialogOpen)
        assertTrue(!afterNetErr.kioskError.isNullOrBlank())

        val opB = ActiveKioskOperatorDto(
            employeeId = "emp-b",
            linkedUserId = "u-b",
            personnelCode = "102",
            fullName = "اپراتور ب",
        )
        val afterSuccess = WorkshopStationViewModel.reduceKioskPinResult(
            afterNetErr,
            ApiResult.Success(VerifyKioskPinResponse("tok-b", "2026-12-16T00:00:00Z", opB)),
        )
        assertFalse(afterSuccess.isVerifyingKioskPin)
        assertFalse(afterSuccess.isKioskDialogOpen)
        assertEquals(null, afterSuccess.kioskError)
    }

    @Test
    fun `05_04_F04 per-piece routing skips EDGE for pieces without PVC and skips CNC when requiresCnc is false`() {
        val order = StationOrderDto(
            id = "ord-route",
            code = "59R01K",
            customRoute = listOf("SAW", "EDGE", "CNC", "QC_PACK"),
        )
        val noEdgeWithCnc = StationPartDto(
            id = "p-no-edge",
            isCnc = true,
            requiresCnc = true,
            hasEdgeBanding = false,
        )
        val withEdgeNoCnc = StationPartDto(
            id = "p-edge-only",
            edgeL1 = "2mm",
            requiresCnc = false,
            hasEdgeBanding = true,
        )
        assertEquals("CNC", WorkshopCollaborationRepository.nextStationFor(order, noEdgeWithCnc, "SAW"))
        assertEquals("EDGE", WorkshopCollaborationRepository.nextStationFor(order, withEdgeNoCnc, "SAW"))
        assertEquals("QC_PACK", WorkshopCollaborationRepository.nextStationFor(order, withEdgeNoCnc, "EDGE"))
    }
}
