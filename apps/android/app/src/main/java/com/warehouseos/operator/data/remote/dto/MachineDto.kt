package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

/**
 * دستگاه‌ها و ماشین‌آلات کارگاهی + سرویس دوره‌ای (روغن‌کاری و…).
 * GET /wood-industry/machines, GET /wood-industry/machines/{id},
 * GET /wood-industry/machines/barcode/{scan}, POST machines/{id}/usage,
 * POST machines/service-plans/{planId}/complete (چک‌لیست + هزینه + تکنسین + عکس).
 */
@Serializable
data class MachineDto(
    val id: String = "",
    val code: String = "",
    val name: String = "",
    val stationCode: String? = null,
    val status: String = "ACTIVE",
    val brand: String? = null,
    val serialNumber: String? = null,
    val location: String? = null,
    val currentUsage: Double = 0.0,
    val usageUnit: String = "HOURS",
    val metersPerHour: Double? = null,
    val notes: String? = null,
    val tools: List<MachineToolRefDto>? = null,
    val servicePlans: List<MachineServicePlanDto>? = null,
    val dueServiceCount: Int = 0,
    val lifetimeCost: Double? = null,
    val events: List<MachineEventDto>? = null,
)

@Serializable
data class MachineToolRefDto(
    val id: String = "",
    val code: String = "",
    val name: String = "",
    val toolType: String = "",
    val status: String = "ACTIVE",
    val currentUsage: Double? = null,
    val maxThreshold: Double? = null,
)

@Serializable
data class MachineServicePlanDto(
    val id: String = "",
    val machineId: String = "",
    val title: String = "",
    val kind: String = "OTHER",
    val intervalType: String = "USAGE",
    val intervalAmount: Double = 0.0,
    val checklist: List<ChecklistStepDto>? = null,
    val note: String? = null,
    val lastDoneAt: String? = null,
    val lastDoneUsage: Double? = null,
    val active: Boolean = true,
    val duePercent: Int = 0,
    val due: Boolean = false,
)

@Serializable
data class ChecklistStepDto(
    val text: String = "",
    val done: Boolean = false,
)

@Serializable
data class MachineServiceRunDto(
    val id: String = "",
    val machineId: String = "",
    val planId: String? = null,
    val kind: String = "OTHER",
    val title: String = "",
    val cost: Double? = null,
    val checklist: List<ChecklistStepDto>? = null,
    val photoAsset: MachinePhotoDto? = null,
    val technician: String? = null,
    val doneAt: String = "",
)

@Serializable
data class MachinePhotoDto(
    val id: String = "",
    val thumbnailPath: String? = null,
    val path: String? = null,
)

@Serializable
data class MachineEventDto(
    val id: String = "",
    val type: String = "",
    val amount: Double? = null,
    val cost: Double? = null,
    val note: String? = null,
    val createdAt: String = "",
)

/** POST /wood-industry/machines/{id}/usage */
@Serializable
data class MachineUsageRequest(
    val addedHoursOrMeters: Double,
    val note: String? = null,
)

/** POST /wood-industry/machines/service-plans/{planId}/complete */
@Serializable
data class CompleteMachineServiceRequest(
    val cost: Double? = null,
    val technician: String? = null,
    val note: String? = null,
    /** ایندکس‌های تیک‌خوردهٔ چک‌لیست (۰ مبنا) */
    val checkedSteps: List<Int>? = null,
    val photoAssetId: String? = null,
    val isBreakdown: Boolean? = null,
)

/** پاسخ آپلود عکس دستگاه — POST /uploads/machine/{id}/image */
@Serializable
data class MachinePhotoUploadResponse(
    val id: String = "",
)
