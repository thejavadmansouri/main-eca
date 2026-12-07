package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

/**
 * ابزارآلات و تیغه‌های کارگاهی — پایش استهلاک از گوشی اپراتور.
 * Endpoints: GET /wood-industry/tools, GET /wood-industry/tools/{id},
 * GET /wood-industry/tools/barcode/{scan}, POST tools/{id}/usage|sharpen.
 * Fields tolerate backend evolution (ignoreUnknownKeys + defaults).
 */
@Serializable
data class WorkshopToolDto(
    val id: String = "",
    val code: String = "",
    val name: String = "",
    val toolType: String = "",
    val machineName: String? = null,
    val currentUsage: Double = 0.0,
    val maxThreshold: Double = 0.0,
    val sharpeningCount: Int = 0,
    val status: String = "ACTIVE",
    val lastSharpenedAt: String? = null,
    val notes: String? = null,
    val unit: String = "METERS",
    val serialNumber: String? = null,
    val barcode: String? = null,
    val brand: String? = null,
    val category: String? = null,
    val location: String? = null,
    val usagePercent: Int = 0,
    val healthStatus: String = "GOOD",
    val dueMaintenanceCount: Int = 0,
    val assignedEmployee: ToolAssigneeDto? = null,
    val events: List<ToolEventDto>? = null,
    val createdAt: String? = null,
)

@Serializable
data class ToolAssigneeDto(
    val id: String = "",
    val personnelCode: String = "",
    val firstName: String = "",
    val lastName: String = "",
    val jobTitle: String? = null,
)

@Serializable
data class ToolEventDto(
    val id: String = "",
    val type: String = "",
    val amount: Double? = null,
    val cost: Double? = null,
    val note: String? = null,
    val createdAt: String = "",
)

/** POST /wood-industry/tools/{id}/usage body. */
@Serializable
data class ToolUsageRequest(
    val addedMetersOrHours: Double,
)

/** POST /wood-industry/tools/{id}/sharpen body. */
@Serializable
data class ToolSharpenRequest(
    val notes: String? = null,
)
