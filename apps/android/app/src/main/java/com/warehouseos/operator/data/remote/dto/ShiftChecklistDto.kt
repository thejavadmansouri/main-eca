package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

@Serializable
data class ShiftChecklistActorDto(
    val actorKey: String = "",
    val actorName: String = "",
    val role: String? = null,
    val stationCode: String? = null,
    val isKioskOperator: Boolean = false,
)

@Serializable
data class ShiftChecklistSummaryDto(
    val total: Int = 0,
    val completed: Int = 0,
    val pendingStart: Int = 0,
    val pendingEnd: Int = 0,
    val pendingOther: Int = 0,
    val totalStart: Int = 0,
    val totalEnd: Int = 0,
)

@Serializable
data class ActiveShiftChecklistItemDto(
    val id: String = "",
    val title: String = "",
    val description: String? = null,
    val isRequired: Boolean = true,
    val requiresNote: Boolean = false,
    val sortOrder: Int = 0,
    val checked: Boolean = false,
    val note: String = "",
    val checkedAt: String? = null,
)

@Serializable
data class ActiveShiftChecklistDto(
    val templateId: String = "",
    val title: String = "",
    val description: String? = null,
    val trigger: String = "SHIFT_START",
    val category: String = "GENERAL",
    val isMandatory: Boolean = true,
    val showOnMobile: Boolean = true,
    val showOnStationTablet: Boolean = true,
    val runId: String? = null,
    val status: String = "PENDING",
    val note: String = "",
    val completedAt: String? = null,
    val checkedCount: Int = 0,
    val totalCount: Int = 0,
    val items: List<ActiveShiftChecklistItemDto> = emptyList(),
)

@Serializable
data class MyActiveShiftChecklistsResponseDto(
    val workDate: String = "",
    val actor: ShiftChecklistActorDto = ShiftChecklistActorDto(),
    val summary: ShiftChecklistSummaryDto = ShiftChecklistSummaryDto(),
    val checklists: List<ActiveShiftChecklistDto> = emptyList(),
)

@Serializable
data class SubmitShiftChecklistItemRequestDto(
    val templateItemId: String,
    val checked: Boolean,
    val note: String? = null,
)

@Serializable
data class SubmitShiftChecklistRequestDto(
    val workDate: String? = null,
    val stationCode: String? = null,
    val deviceType: String = "MOBILE",
    val note: String? = null,
    val finalize: Boolean = false,
    val items: List<SubmitShiftChecklistItemRequestDto> = emptyList(),
)

@Serializable
data class SubmitShiftChecklistResponseDto(
    val runId: String = "",
    val templateId: String = "",
    val workDate: String = "",
    val status: String = "PENDING",
    val note: String = "",
    val completedAt: String? = null,
    val checkedCount: Int = 0,
    val totalCount: Int = 0,
)
