package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

@Serializable
data class WorkshopPrintRequest(
    val kind: String,
    val partId: String? = null,
    val pieceIndex: Int? = null,
    val paintBatchId: String? = null,
    val offcutId: String? = null,
    val veneerRollId: String? = null,
    val title: String? = null,
    val subtitle: String? = null,
    val metaLine: String? = null,
    val barcode: String? = null,
    val copies: Int = 1,
    val widthMm: Int? = null,
    val heightMm: Int? = null,
    val gapMm: Int? = null,
    val printerHost: String? = null,
    val printerPort: Int? = null,
    val renderOnly: Boolean = false,
)

@Serializable
data class WorkshopRenderedLabelInfo(
    val title: String = "",
    val subtitle: String = "",
    val metaLine: String = "",
    val barcode: String = "",
)

@Serializable
data class WorkshopPrintResponse(
    val printed: Boolean = false,
    val renderOnly: Boolean = false,
    val copies: Int = 1,
    val target: String? = null,
    val label: WorkshopRenderedLabelInfo = WorkshopRenderedLabelInfo(),
    val tsplBase64: String = "",
)
