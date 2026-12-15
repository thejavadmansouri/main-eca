package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreateShiftHandoverRequestDto
import com.warehouseos.operator.data.remote.dto.DefectDossierDto
import com.warehouseos.operator.data.remote.dto.DefectDossierListResponseDto
import com.warehouseos.operator.data.remote.dto.ReportDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.ReviewDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.ShiftHandoverDto
import com.warehouseos.operator.data.remote.dto.StationMemorySearchResponseDto
import com.warehouseos.operator.data.remote.dto.UnifiedCalendarFeedResponseDto
import com.warehouseos.operator.data.remote.dto.WorkshopQualityKpisResponseDto
import com.warehouseos.operator.data.remote.safeApiCall
import javax.inject.Inject
import javax.inject.Singleton

/**
 * مخزن عملیات یکپارچهٔ فازهای ۷ تا ۹ در اندروید (STAB-41):
 * پروندهٔ مشترک خرابی قطعات، تحویل شیفت ایستگاه، جستجوی حافظه ایستگاه،
 * شاخص‌های کیفیت کارگاه و فید تقویم یکپارچه.
 */
@Singleton
class WorkshopOperationsRepository @Inject constructor(
    private val api: ApiService,
) {
    suspend fun reportDefectDossier(
        request: ReportDefectDossierRequestDto,
    ): ApiResult<DefectDossierDto> =
        safeApiCall { api.reportDefectDossier(request) }

    suspend fun listDefectDossiers(
        discoveryStationCode: String? = null,
        productionOrderId: String? = null,
    ): ApiResult<DefectDossierListResponseDto> =
        safeApiCall {
            api.listDefectDossiers(
                discoveryStationCode = discoveryStationCode,
                productionOrderId = productionOrderId,
            )
        }

    suspend fun reviewDefectDossier(
        id: String,
        request: ReviewDefectDossierRequestDto,
    ): ApiResult<DefectDossierDto> =
        safeApiCall { api.reviewDefectDossier(id = id, body = request) }

    suspend fun createShiftHandover(
        request: CreateShiftHandoverRequestDto,
    ): ApiResult<ShiftHandoverDto> =
        safeApiCall { api.createShiftHandover(request) }

    suspend fun searchStationMemory(
        stationCode: String? = null,
        query: String? = null,
    ): ApiResult<StationMemorySearchResponseDto> =
        safeApiCall { api.searchStationMemory(stationCode = stationCode, q = query) }

    suspend fun workshopQualityKpis(
        from: String? = null,
        to: String? = null,
    ): ApiResult<WorkshopQualityKpisResponseDto> =
        safeApiCall { api.workshopQualityKpis(from = from, to = to) }

    suspend fun unifiedCalendarFeed(
        from: String,
        to: String,
    ): ApiResult<UnifiedCalendarFeedResponseDto> =
        safeApiCall { api.unifiedCalendarFeed(from = from, to = to) }
}
