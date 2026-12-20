package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.local.CatalogProductEntity
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.LocateResultDto
import com.warehouseos.operator.data.remote.safeApiCall
import javax.inject.Inject
import javax.inject.Singleton

/**
 * «یافتن کالا» — اول سرچِ کاتالوگِ روی گوشی (همان موتور آفلاین)، بعد موجودی زنده
 * از سرور. اگر شبکه قطع باشد همان نتایجِ لوکال بدون قفسه نشان داده می‌شود؛
 * قبلاً فقط `/products/locate` صدا زده می‌شد و هر خطای شبکه = «چیزی پیدا نشد».
 */
@Singleton
class LocateRepository @Inject constructor(
    private val api: ApiService,
    private val catalog: CatalogRepository,
) {
    suspend fun locate(query: String): ApiResult<List<LocateResultDto>> {
        val q = query.trim()
        if (q.isEmpty()) return ApiResult.Success(emptyList())

        val local = runCatching { catalog.search(q) }.getOrDefault(emptyList())
        if (local.isNotEmpty()) {
            return enrichWithStock(local)
        }

        // کاتالوگ لوکال خالی/بی‌نتیجه — مسیر قدیمی سرور (بارکد تازه، کالای سینک‌نشده).
        return safeApiCall { api.locateProducts(q) }
    }

    private suspend fun enrichWithStock(local: List<CatalogProductEntity>): ApiResult<List<LocateResultDto>> {
        val top = local.take(STOCK_BATCH_LIMIT)
        val ids = top.joinToString(",") { it.id }
        return when (val stock = safeApiCall { api.stockBatch(ids) }) {
            is ApiResult.Success -> {
                val byId = stock.data.associateBy { it.id }
                ApiResult.Success(
                    top.map { row ->
                        byId[row.id] ?: row.toLocateStub(
                            stockKnown = false,
                            stockErrorMessage = "موجودی این کالا در پاسخ سرور دریافت نشد",
                        )
                    },
                )
            }
            is ApiResult.Unauthorized -> ApiResult.Unauthorized
            is ApiResult.ServerError -> {
                if (stock.code == 403) {
                    ApiResult.ServerError(403, "شما مجوز مشاهده موجودی کالاها را ندارید")
                } else {
                    ApiResult.Success(
                        top.map {
                            it.toLocateStub(
                                stockKnown = false,
                                stockErrorMessage = "خطا در دریافت موجودی زنده از سرور (${stock.code})",
                            )
                        },
                    )
                }
            }
            is ApiResult.NetworkError -> {
                ApiResult.Success(
                    top.map {
                        it.toLocateStub(
                            stockKnown = false,
                            stockErrorMessage = "آفلاین — موجودی زنده از سرور قابل استعلام نیست",
                        )
                    },
                )
            }
        }
    }

    private fun CatalogProductEntity.toLocateStub(
        stockKnown: Boolean = false,
        stockErrorMessage: String? = null,
    ) = LocateResultDto(
        id = id,
        name = name,
        sku = sku,
        unit = unit,
        partNumber = partNumber,
        brandName = brand,
        vehicleModelName = vehicleModel,
        totalStock = 0,
        locations = emptyList(),
        stockKnown = stockKnown,
        stockErrorMessage = stockErrorMessage,
    )

    private companion object {
        const val STOCK_BATCH_LIMIT = 30
    }
}
