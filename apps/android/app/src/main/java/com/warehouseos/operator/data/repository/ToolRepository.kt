package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.ToolSharpenRequest
import com.warehouseos.operator.data.remote.dto.ToolUsageRequest
import com.warehouseos.operator.data.remote.dto.WorkshopToolDto
import com.warehouseos.operator.data.remote.safeApiCall
import javax.inject.Inject
import javax.inject.Singleton

/**
 * ابزارآلات کارگاهی — کنتور استهلاک و تیزکاری از گوشی.
 * هیچ عملیات آفلاین نیست: ثبت کارکرد بدون اتصال معنی ندارد (کنتور واقعی است،
 * نه پیش‌نویس)، پس خطای شبکه مستقیم به کاربر نشان داده می‌شود.
 */
@Singleton
class ToolRepository @Inject constructor(
    private val api: ApiService,
) {
    suspend fun list(): ApiResult<List<WorkshopToolDto>> =
        safeApiCall { api.workshopTools() }

    suspend fun byId(id: String): ApiResult<WorkshopToolDto> =
        safeApiCall { api.workshopTool(id) }

    /** اسکن برچسب QR (URL کامل)، بارکد ابزار یا کد ابزار → پرونده */
    suspend fun byScan(scan: String): ApiResult<WorkshopToolDto> {
        // برچسب QR ابزار یک URL کامل است؛ شناسه از انتهای مسیر در می‌آید.
        val urlId = Regex("/tools/([0-9a-fA-F-]{36})/?$").find(scan)?.groupValues?.get(1)
        return if (urlId != null) byId(urlId)
        else safeApiCall { api.resolveWorkshopTool(scan.trim()) }
    }

    suspend fun recordUsage(id: String, addedMetersOrHours: Double): ApiResult<WorkshopToolDto> =
        safeApiCall { api.recordToolUsage(id, ToolUsageRequest(addedMetersOrHours)) }

    suspend fun sendToSharpening(id: String, notes: String? = null): ApiResult<WorkshopToolDto> =
        safeApiCall { api.sendToolToSharpening(id, ToolSharpenRequest(notes)) }
}
