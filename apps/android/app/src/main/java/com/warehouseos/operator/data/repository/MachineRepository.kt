package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CompleteMachineServiceRequest
import com.warehouseos.operator.data.remote.dto.MachineServiceRunDto
import com.warehouseos.operator.data.remote.dto.MachineDto
import com.warehouseos.operator.data.remote.dto.MachineUsageRequest
import com.warehouseos.operator.data.remote.safeApiCall
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

/**
 * دستگاه‌ها و سرویس‌های دوره‌ای (روغن‌کاری و…) از گوشی — اپراتور کنتور کارکرد
 * دستگاه را ثبت و چک‌لیست سرویس را اجرا می‌کند.
 */
@Singleton
class MachineRepository @Inject constructor(
    private val api: ApiService,
) {
    suspend fun list(): ApiResult<List<MachineDto>> =
        safeApiCall { api.machines() }

    suspend fun byId(id: String): ApiResult<MachineDto> =
        safeApiCall { api.machine(id) }

    /** اسکن برچسب QR دستگاه (URL کامل)، سریال یا کد MCH-01 */
    suspend fun byScan(scan: String): ApiResult<MachineDto> {
        val urlId = Regex("/machines/([0-9a-fA-F-]{36})/?$").find(scan)?.groupValues?.get(1)
        return if (urlId != null) byId(urlId)
        else safeApiCall { api.resolveMachine(scan.trim()) }
    }

    suspend fun recordUsage(id: String, addedHoursOrMeters: Double, note: String? = null): ApiResult<MachineDto> =
        safeApiCall { api.recordMachineUsage(id, MachineUsageRequest(addedHoursOrMeters, note)) }

    suspend fun completeService(
        machineId: String,
        planId: String?,
        cost: Double?,
        technician: String?,
        note: String?,
        checkedSteps: List<Int>?,
        photoAssetId: String?,
        isBreakdown: Boolean?,
    ): ApiResult<MachineServiceRunDto> =
        safeApiCall {
            val req = CompleteMachineServiceRequest(
                cost = cost,
                technician = technician,
                note = note,
                checkedSteps = checkedSteps,
                photoAssetId = photoAssetId,
                isBreakdown = isBreakdown,
            )
            if (!planId.isNullOrBlank()) {
                api.completeMachineService(planId, req)
            } else {
                api.completeAdHocMachineService(machineId, req)
            }
        }

    suspend fun uploadMachineImage(machineId: String, file: File): ApiResult<String> =
        safeApiCall {
            val body = file.asRequestBody("image/jpeg".toMediaTypeOrNull())
            val part = okhttp3.MultipartBody.Part.createFormData("file", file.name, body)
            api.uploadMachineImage(machineId, part).id
        }
}
