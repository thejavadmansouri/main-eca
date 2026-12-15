package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class PaintWarehouseLocationDto(
    val locationId: String,
    val locationCode: String = "",
    val locationName: String = "",
    val warehouseId: String = "",
    val warehouseCode: String = "",
    val warehouseName: String = "",
    val quantity: Int = 0,
)

@Serializable
data class PaintWarehouseLotDto(
    val id: String,
    val lotNumber: String = "",
    val expiryDate: String? = null,
    val quantity: Double = 0.0,
    val unitPrice: Double? = null,
)

@Serializable
data class PaintWarehouseItemDto(
    val id: String,
    val sku: String = "",
    val name: String = "",
    val unit: String = "گرم",
    val categoryName: String? = null,
    val totalQuantityGrams: Int = 0,
    val unitPricePerGram: Double = 0.0,
    val locations: List<PaintWarehouseLocationDto> = emptyList(),
    val lots: List<PaintWarehouseLotDto> = emptyList(),
)

@Serializable
data class ReadScaleRequest(
    val endpoint: String,
    val timeoutMs: Int? = 2500,
)

@Serializable
data class NetworkScaleReadingDto(
    val weightGrams: Double = 0.0,
    val stable: Boolean = true,
    val unit: String = "g",
    val raw: String = "",
    val source: String = "NETWORK_TCP",
)

@Serializable
data class PaintOrderSummaryDto(
    val code: String = "",
    val customerName: String? = null,
    val projectTitle: String? = null,
)

@Serializable
data class WorkshopOrderSummaryDto(
    val id: String,
    val code: String,
    val customerName: String? = null,
    val projectTitle: String? = null,
    val status: String = "",
    val currentStage: String? = null,
    val targetQuantity: Double = 1.0,
)

@Serializable
data class PaintBatchDto(
    val id: String,
    val batchNumber: String,
    val productionOrderId: String,
    val coatingType: String = "",
    val colorCode: String = "",
    val surfaceAreaSqM: Double = 0.0,
    val coatsCount: Int = 2,
    val baseWeightGrams: Double = 0.0,
    val hardenerWeightGrams: Double = 0.0,
    val thinnerWeightGrams: Double = 0.0,
    val actualWeightGrams: Double? = null,
    val actualBaseGrams: Double? = null,
    val actualHardenerGrams: Double? = null,
    val actualThinnerGrams: Double? = null,
    val scaleSource: String = "MANUAL",
    val potLifeMinutes: Int = 180,
    val curingMinutes: Int = 180,
    val materialCostRials: Double = 0.0,
    val operatorName: String? = null,
    val status: String = "MIXED",
    val createdAt: String = "",
    val productionOrder: PaintOrderSummaryDto? = null,
    @SerialName("autoLabelPrinted") val labelPrinted: Boolean? = null,
    val labelPrintError: String? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class CreatePaintBatchRequest(
    val requestId: String? = null,
    val productionOrderId: String,
    val warehouseId: String? = null,
    val coatingType: String,
    val colorCode: String,
    val surfaceAreaSqM: Double,
    val coatsCount: Int = 2,
    val baseWeightGrams: Double,
    val hardenerWeightGrams: Double,
    val thinnerWeightGrams: Double,
    val actualWeightGrams: Double? = null,
    val actualBaseGrams: Double? = null,
    val actualHardenerGrams: Double? = null,
    val actualThinnerGrams: Double? = null,
    val scaleSource: String = "MANUAL",
    val potLifeMinutes: Int = 180,
    val curingMinutes: Int = 180,
    val baseProductId: String? = null,
    val baseLocationId: String? = null,
    val baseLotId: String? = null,
    val hardenerProductId: String? = null,
    val hardenerLocationId: String? = null,
    val hardenerLotId: String? = null,
    val thinnerProductId: String? = null,
    val thinnerLocationId: String? = null,
    val thinnerLotId: String? = null,
    val operatorName: String? = null,
    val notes: String? = null,
    @EncodeDefault val autoPrintLabel: Boolean = true,
)
