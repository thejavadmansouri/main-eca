package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.MyActiveShiftChecklistsResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistResponseDto
import com.warehouseos.operator.data.remote.safeApiCall
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ShiftChecklistRepository @Inject constructor(
    private val api: ApiService,
) {
    private val promptedKeys = mutableSetOf<String>()

    suspend fun fetchMyActive(
        stationCode: String? = null,
        deviceType: String = "MOBILE",
        trigger: String? = null,
    ): ApiResult<MyActiveShiftChecklistsResponseDto> = safeApiCall {
        api.getMyActiveShiftChecklists(
            stationCode = stationCode?.takeIf { it.isNotBlank() },
            deviceType = deviceType,
            trigger = trigger,
        )
    }

    suspend fun submitChecklist(
        templateId: String,
        body: SubmitShiftChecklistRequestDto,
    ): ApiResult<SubmitShiftChecklistResponseDto> = safeApiCall {
        api.submitShiftChecklist(templateId = templateId, body = body)
    }

    fun shouldAutoPrompt(
        workDate: String,
        actorKey: String,
        stationCode: String?,
        trigger: String,
    ): Boolean {
        if (workDate.isBlank() || actorKey.isBlank()) return false
        val key = promptKey(workDate, actorKey, stationCode, trigger)
        return !promptedKeys.contains(key)
    }

    fun markAutoPrompted(
        workDate: String,
        actorKey: String,
        stationCode: String?,
        trigger: String,
    ) {
        if (workDate.isBlank() || actorKey.isBlank()) return
        promptedKeys.add(promptKey(workDate, actorKey, stationCode, trigger))
    }

    private fun promptKey(
        workDate: String,
        actorKey: String,
        stationCode: String?,
        trigger: String,
    ): String = "$workDate|$actorKey|${stationCode.orEmpty()}|$trigger"
}
