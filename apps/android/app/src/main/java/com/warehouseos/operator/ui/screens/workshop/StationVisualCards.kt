package com.warehouseos.operator.ui.screens.workshop

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.ContentCut
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.PrecisionManufacturing
import androidx.compose.material.icons.filled.Recycling
import androidx.compose.material.icons.filled.Straighten
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.warehouseos.operator.data.remote.dto.OrderOffcutSuggestionsResponseDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.theme.KardoTurquoiseLight
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

// ─────────────────────────────────────────────────────────────────────────────
// 1. نگاشت هوشمند رنگ و روکش کارگاهی (Persian MDF / Veneer / Paint Color Mapper)
// ─────────────────────────────────────────────────────────────────────────────

data class ResolvedSwatchColor(
    val previewColor: Color,
    val hexLabel: String,
    val isLight: Boolean,
    val isWoodGrain: Boolean,
    val isGlossy: Boolean,
    val finishLabel: String,
)

object WorkshopColorMapper {

    private val HEX_REGEX = Regex("#([0-9A-Fa-f]{6})")

    private val RAL_MAP = mapOf(
        "9003" to 0xFFF4F4F0,
        "9010" to 0xFFF1EFEA,
        "9016" to 0xFFF7F7F5,
        "9001" to 0xFFEFECE0,
        "1013" to 0xFFEAE3D2,
        "1015" to 0xFFE6D6B8,
        "7035" to 0xFFD7D7D7,
        "7040" to 0xFF9EA5AC,
        "7037" to 0xFF7A7B7A,
        "7016" to 0xFF383E42,
        "7021" to 0xFF2E3236,
        "9005" to 0xFF1C1E21,
        "6005" to 0xFF2F4538,
        "6021" to 0xFF89AC76,
        "5003" to 0xFF1D334A,
        "5014" to 0xFF607D9B,
        "8017" to 0xFF45322E,
        "3005" to 0xFF5E2129,
    )

    fun resolve(
        colorCode: String?,
        colorName: String? = null,
        finishType: String? = null,
    ): ResolvedSwatchColor {
        val combined = listOfNotNull(colorCode, colorName, finishType)
            .joinToString(" ")
            .trim()
        val norm = combined.lowercase(Locale.ROOT)

        val finishLabel = resolveFinishLabel(finishType, combined)
        val isGlossy = norm.contains("هایگلاس") || norm.contains("براق") ||
            norm.contains("gloss") || norm.contains("پولیش") || norm.contains("polyester")
        val isWoodGrain = norm.contains("چوب") || norm.contains("گردو") || norm.contains("بلوط") ||
            norm.contains("راش") || norm.contains("ملچ") || norm.contains("فندق") ||
            norm.contains("آنتیک") || norm.contains("ونگه") || norm.contains("ساج") ||
            norm.contains("oak") || norm.contains("walnut") || norm.contains("wood") ||
            norm.contains("veneer") || norm.contains("روکش چوب")

        // ۱) رنگ Hex مستقیم داخل متن
        val hexMatch = HEX_REGEX.find(combined)
        if (hexMatch != null) {
            val rgb = hexMatch.groupValues[1].toLong(16)
            return buildSwatch(Color(0xFF000000L or rgb), isWoodGrain, isGlossy, finishLabel)
        }

        // ۲) کدهای استاندارد RAL
        for ((ralCode, argb) in RAL_MAP) {
            if (norm.contains(ralCode)) {
                return buildSwatch(Color(argb), isWoodGrain, isGlossy, finishLabel)
            }
        }

        // ۳) رنگ‌های پرکاربرد MDF، ممبران و سالن رنگ فارسی
        val argb: Long = when {
            norm.contains("سفید صدفی") || norm.contains("صدفی") -> 0xFFF2EFE9
            norm.contains("سفید") || norm.contains("برفی") || norm.contains("white") -> 0xFFF7F8FA
            norm.contains("استخوانی") || norm.contains("عاجی") || norm.contains("ivory") -> 0xFFF0EAD8
            norm.contains("کرم") || norm.contains("cream") -> 0xFFEADBC2
            norm.contains("بژ") || norm.contains("شنی") || norm.contains("beige") -> 0xFFD9C5A7
            norm.contains("کاپوچینو") || norm.contains("لاته") || norm.contains("نسکافه") -> 0xFFB89B7A
            norm.contains("آنتراسیت") || norm.contains("نوک مدادی") || norm.contains("نوک‌مدادی") -> 0xFF374151
            norm.contains("ذغالی") || norm.contains("مشکی") || norm.contains("سیاه") || norm.contains("black") -> 0xFF1F2328
            norm.contains("طوسی تیره") || norm.contains("خاکستری تیره") -> 0xFF64748B
            norm.contains("طوسی روشن") || norm.contains("نقره‌ای") || norm.contains("سیلور") -> 0xFFCBD5E1
            norm.contains("طوسی") || norm.contains("خاکستری") || norm.contains("gray") || norm.contains("grey") -> 0xFF94A3B8
            norm.contains("ونگه") || norm.contains("wenge") -> 0xFF3E2723
            norm.contains("گردو") || norm.contains("walnut") -> 0xFF6E472B
            norm.contains("فندق") || norm.contains("قهوه") || norm.contains("شکلات") -> 0xFF7B5233
            norm.contains("بلوط") || norm.contains("راش") || norm.contains("oak") || norm.contains("آنتیک") -> 0xFFC19A6B
            norm.contains("چوب") || norm.contains("طبیعی") || norm.contains("wood") -> 0xFFA67C52
            norm.contains("فیروزه") || norm.contains("کاردو") || norm.contains("turquoise") || norm.contains("teal") -> 0xFF28A9B0
            norm.contains("کله غازی") || norm.contains("کله‌غازی") -> 0xFF1F6E6C
            norm.contains("زیتون") || norm.contains("مریم") || norm.contains("sage") -> 0xFF6E8B6B
            norm.contains("سبز") || norm.contains("یشم") || norm.contains("green") -> 0xFF2F6F4E
            norm.contains("سرمه") || norm.contains("نفتی") || norm.contains("navy") -> 0xFF1E3A5F
            norm.contains("آبی") || norm.contains("blue") -> 0xFF3B82F6
            norm.contains("زرشک") || norm.contains("عناب") || norm.contains("قرمز") -> 0xFF9B2C2C
            norm.contains("صورتی") || norm.contains("رز") -> 0xFFD996A8
            norm.contains("طلایی") || norm.contains("gold") -> 0xFFCFA74E
            else -> fallbackColorFromHash(combined)
        }
        return buildSwatch(Color(argb), isWoodGrain, isGlossy, finishLabel)
    }

    private fun resolveFinishLabel(finishType: String?, combined: String): String {
        val raw = finishType?.trim().orEmpty()
        val norm = (if (raw.isNotBlank()) raw else combined).lowercase(Locale.ROOT)
        return when {
            norm.contains("سوپرمات") || norm.contains("supermat") || norm.contains("super_mat") -> "سوپرمات"
            norm.contains("هایگلاس") || norm.contains("highgloss") || norm.contains("high_gloss") -> "هایگلاس براق"
            norm.contains("پلی‌اورتان") || norm.contains("پلی اورتان") || norm.contains("polyurethane") -> "پلی‌اورتان"
            norm.contains("پلی‌استر") || norm.contains("پلی استر") || norm.contains("polyester") -> "پلی‌استر پولیشی"
            norm.contains("سیلر") || norm.contains("sealer") -> "سیلر زیرسازی"
            norm.contains("شاپان") || norm.contains("stain") -> "شاپان / آستر چوب"
            norm.contains("روکش چوب") || norm.contains("natural_veneer") -> "روکش چوب طبیعی"
            norm.contains("ممبران") || norm.contains("pvc_membrane") || norm.contains("وکیوم") -> "ممبران PVC وکیوم"
            norm.contains("براق") || norm.contains("gloss") -> "براق"
            norm.contains("مات") || norm.contains("matte") -> "مات"
            raw.isNotBlank() -> raw
            else -> "فینیش استاندارد"
        }
    }

    private fun buildSwatch(
        color: Color,
        isWoodGrain: Boolean,
        isGlossy: Boolean,
        finishLabel: String,
    ): ResolvedSwatchColor {
        val argb = color.toArgb()
        val r = (argb shr 16) and 0xFF
        val g = (argb shr 8) and 0xFF
        val b = argb and 0xFF
        val luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
        val hex = String.format(Locale.US, "#%02X%02X%02X", r, g, b)
        return ResolvedSwatchColor(
            previewColor = color,
            hexLabel = hex,
            isLight = luminance > 0.62,
            isWoodGrain = isWoodGrain,
            isGlossy = isGlossy,
            finishLabel = finishLabel,
        )
    }

    private fun fallbackColorFromHash(seed: String): Long {
        if (seed.isBlank()) return 0xFF28A9B0
        val palette = longArrayOf(
            0xFF28A9B0,
            0xFF607D8B,
            0xFF8D6E63,
            0xFF546E7A,
            0xFF78909C,
            0xFF4E6E5D,
        )
        return palette[abs(seed.hashCode()) % palette.size]
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. محاسبه‌گر و کارت گرافیکی ایستگاه لبه‌چسبان (EdgeBandingGraphicCard / EDGE)
// ─────────────────────────────────────────────────────────────────────────────

data class EdgeSpec(
    val code: String,
    val labelFa: String,
    val rawSpec: String?,
    val isBanded: Boolean,
    val lengthMm: Double,
    val isThickPvc: Boolean,
)

data class EdgeBandingSummary(
    val l1: EdgeSpec,
    val l2: EdgeSpec,
    val w1: EdgeSpec,
    val w2: EdgeSpec,
    val bandedCount: Int,
    val linearMetersPerPiece: Double,
    val totalLinearMeters: Double,
    val quantity: Int,
) {
    val allEdges: List<EdgeSpec> get() = listOf(l1, l2, w1, w2)
}

object EdgeBandingCalculator {
    private val EMPTY_EDGE_VALUES = setOf("", "بدون نوار", "NONE", "0", "-", "ندارد", "FALSE", "NULL")

    fun isActiveEdge(raw: String?): Boolean {
        val clean = raw?.trim().orEmpty()
        if (clean.isEmpty()) return false
        return clean.uppercase(Locale.ROOT) !in EMPTY_EDGE_VALUES
    }

    fun formatEdgeLabel(raw: String?): String {
        val clean = raw?.trim().orEmpty()
        if (!isActiveEdge(clean)) return "بدون نوار"
        return when (clean.uppercase(Locale.ROOT)) {
            "1", "YES", "TRUE" -> "PVC نوار"
            "2", "2MM" -> "2mm PVC"
            "1MM" -> "1mm PVC"
            else -> clean
        }
    }

    fun isThickEdge(raw: String?): Boolean {
        val clean = raw?.trim()?.lowercase(Locale.ROOT).orEmpty()
        return clean.contains("2") || clean.contains("۲")
    }

    fun compute(part: StationPartDto): EdgeBandingSummary {
        val len = part.lengthMm.coerceAtLeast(10.0)
        val wid = part.widthMm.coerceAtLeast(10.0)
        val qty = part.quantity.coerceAtLeast(1)

        val l1 = EdgeSpec("L1", "طول بالا (L1)", part.edgeL1, isActiveEdge(part.edgeL1), len, isThickEdge(part.edgeL1))
        val l2 = EdgeSpec("L2", "طول پایین (L2)", part.edgeL2, isActiveEdge(part.edgeL2), len, isThickEdge(part.edgeL2))
        val w1 = EdgeSpec("W1", "عرض چپ (W1)", part.edgeW1, isActiveEdge(part.edgeW1), wid, isThickEdge(part.edgeW1))
        val w2 = EdgeSpec("W2", "عرض راست (W2)", part.edgeW2, isActiveEdge(part.edgeW2), wid, isThickEdge(part.edgeW2))

        val list = listOf(l1, l2, w1, w2)
        val mmPerPiece = list.filter { it.isBanded }.sumOf { it.lengthMm }
        val metersPerPiece = mmPerPiece / 1000.0
        return EdgeBandingSummary(
            l1 = l1,
            l2 = l2,
            w1 = w1,
            w2 = w2,
            bandedCount = list.count { it.isBanded },
            linearMetersPerPiece = metersPerPiece,
            totalLinearMeters = metersPerPiece * qty,
            quantity = qty,
        )
    }
}

@Composable
fun EdgeBandingGraphicCard(
    part: StationPartDto,
    modifier: Modifier = Modifier,
) {
    val summary = remember(part) { EdgeBandingCalculator.compute(part) }
    val turquoiseStroke = KardoTurquoiseLight
    val amberStroke = Color(0xFFF59E0B)
    val unbandedGray = Color(0xFF64748B)

    val centerPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }
    val subPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.argb(220, 203, 213, 225)
            textAlign = Paint.Align.CENTER
            typeface = Typeface.MONOSPACE
        }
    }
    val badgeBgPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
        }
    }
    val badgeTextPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.28f),
        modifier = modifier
            .fillMaxWidth()
            .border(1.5.dp, KardoTurquoiseLight.copy(alpha = 0.45f), RoundedCornerShape(16.dp)),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = KardoTurquoiseLight.copy(alpha = 0.16f),
                ) {
                    Icon(
                        Icons.Filled.Straighten,
                        contentDescription = null,
                        tint = KardoTurquoiseLight,
                        modifier = Modifier.padding(6.dp).size(18.dp),
                    )
                }
                Spacer(Modifier.width(8.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "نقشه نوار لبه PVC • ${part.partName}",
                        fontWeight = FontWeight.Black,
                        fontSize = 13.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        "${faNum(part.lengthMm.roundToInt())} × ${faNum(part.widthMm.roundToInt())} mm • ضخامت ${faNum(part.thicknessMm.roundToInt())} میل • تعداد ${faNum(summary.quantity)}",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (summary.bandedCount > 0) KardoTurquoiseLight else MaterialTheme.colorScheme.surfaceVariant,
                ) {
                    Text(
                        "${faNum(summary.bandedCount)} از ۴ لبه",
                        color = if (summary.bandedCount > 0) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }

            // بوم گرافیکی قطعه با نمایش ضخیم لبه‌های نواردار
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(210.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0xFF0B1320))
                    .border(1.dp, Color(0xFF233248), RoundedCornerShape(14.dp)),
            ) {
                Canvas(modifier = Modifier.fillMaxWidth().height(210.dp)) {
                    val padX = size.width * 0.17f
                    val padY = size.height * 0.20f
                    val availW = (size.width - padX * 2f).coerceAtLeast(40f)
                    val availH = (size.height - padY * 2f).coerceAtLeast(40f)

                    val ratio = (part.lengthMm / part.widthMm.coerceAtLeast(1.0)).toFloat().coerceIn(0.45f, 2.8f)
                    val rectW: Float
                    val rectH: Float
                    if (availW / availH > ratio) {
                        rectH = availH
                        rectW = rectH * ratio
                    } else {
                        rectW = availW
                        rectH = rectW / ratio
                    }
                    val left = (size.width - rectW) / 2f
                    val top = (size.height - rectH) / 2f
                    val right = left + rectW
                    val bottom = top + rectH

                    // پرکردن سطح قطعه MDF
                    drawRoundRect(
                        color = Color(0xFF17253B),
                        topLeft = Offset(left, top),
                        size = Size(rectW, rectH),
                        cornerRadius = CornerRadius(6f, 6f),
                    )

                    // خطوط راه رگ بسیار ملایم در پس‌زمینه قطعه
                    val grainColor = Color.White.copy(alpha = 0.06f)
                    val stepY = (rectH / 5f).coerceAtLeast(12f)
                    var gy = top + stepY
                    while (gy < bottom - 6f) {
                        drawLine(grainColor, Offset(left + 10f, gy), Offset(right - 10f, gy), strokeWidth = 1.5f)
                        gy += stepY
                    }

                    val dashEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 10f))
                    val thickWidth = 14f
                    val unbandedWidth = 3f

                    fun edgeColor(spec: EdgeSpec): Color = when {
                        !spec.isBanded -> unbandedGray
                        spec.isThickPvc -> turquoiseStroke
                        else -> amberStroke
                    }

                    fun drawEdgeSegment(spec: EdgeSpec, start: Offset, end: Offset) {
                        if (spec.isBanded) {
                            val c = edgeColor(spec)
                            // هاله نرم برای دید عالی در کارگاه
                            drawLine(
                                color = c.copy(alpha = 0.30f),
                                start = start,
                                end = end,
                                strokeWidth = thickWidth + 10f,
                                cap = StrokeCap.Round,
                            )
                            drawLine(
                                color = c,
                                start = start,
                                end = end,
                                strokeWidth = thickWidth,
                                cap = StrokeCap.Round,
                            )
                        } else {
                            drawLine(
                                color = unbandedGray.copy(alpha = 0.7f),
                                start = start,
                                end = end,
                                strokeWidth = unbandedWidth,
                                pathEffect = dashEffect,
                            )
                        }
                    }

                    drawEdgeSegment(summary.l1, Offset(left, top), Offset(right, top))
                    drawEdgeSegment(summary.l2, Offset(left, bottom), Offset(right, bottom))
                    drawEdgeSegment(summary.w1, Offset(left, top), Offset(left, bottom))
                    drawEdgeSegment(summary.w2, Offset(right, top), Offset(right, bottom))

                    fun drawEdgePill(spec: EdgeSpec, cx: Float, cy: Float) {
                        val text = if (spec.isBanded) {
                            "${spec.code}: ${EdgeBandingCalculator.formatEdgeLabel(spec.rawSpec)}"
                        } else {
                            "${spec.code} بدون نوار"
                        }
                        badgeTextPaint.textSize = if (spec.isBanded) 25f else 21f
                        val textW = badgeTextPaint.measureText(text)
                        val padH = 14f
                        val pillH = if (spec.isBanded) 36f else 30f
                        val pillW = (textW + padH * 2f).coerceAtMost(size.width * 0.48f)
                        val clampedCx = cx.coerceIn(pillW / 2f + 6f, size.width - pillW / 2f - 6f)
                        val clampedCy = cy.coerceIn(pillH / 2f + 6f, size.height - pillH / 2f - 6f)

                        badgeBgPaint.color = if (spec.isBanded) {
                            edgeColor(spec).toArgb()
                        } else {
                            android.graphics.Color.argb(180, 51, 65, 85)
                        }
                        badgeTextPaint.color = if (spec.isBanded && !spec.isThickPvc) {
                            android.graphics.Color.rgb(24, 24, 27)
                        } else {
                            android.graphics.Color.WHITE
                        }

                        drawContext.canvas.nativeCanvas.drawRoundRect(
                            clampedCx - pillW / 2f,
                            clampedCy - pillH / 2f,
                            clampedCx + pillW / 2f,
                            clampedCy + pillH / 2f,
                            12f,
                            12f,
                            badgeBgPaint,
                        )
                        drawContext.canvas.nativeCanvas.drawText(
                            text,
                            clampedCx,
                            clampedCy + badgeTextPaint.textSize * 0.34f,
                            badgeTextPaint,
                        )
                    }

                    drawEdgePill(summary.l1, (left + right) / 2f, top - 24f)
                    drawEdgePill(summary.l2, (left + right) / 2f, bottom + 24f)
                    drawEdgePill(summary.w1, left - 44f, (top + bottom) / 2f)
                    drawEdgePill(summary.w2, right + 44f, (top + bottom) / 2f)

                    // اطلاعات مرکزی قطعه
                    centerPaint.textSize = min(30f, rectW / 6.5f).coerceAtLeast(22f)
                    subPaint.textSize = (centerPaint.textSize * 0.78f).coerceAtLeast(18f)
                    drawContext.canvas.nativeCanvas.drawText(
                        "${part.lengthMm.roundToInt()} × ${part.widthMm.roundToInt()} mm",
                        (left + right) / 2f,
                        (top + bottom) / 2f - 4f,
                        centerPaint,
                    )
                    drawContext.canvas.nativeCanvas.drawText(
                        part.materialType?.take(22) ?: "ضخامت ${part.thicknessMm.roundToInt()} میل",
                        (left + right) / 2f,
                        (top + bottom) / 2f + subPaint.textSize + 8f,
                        subPaint,
                    )
                }
            }

            // آمار متراژ خطی PVC موردنیاز برای این قطعه و کل ردیف
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                MetricMiniPill(
                    label = "نوار هر قطعه",
                    value = "${faNum(String.format(Locale.US, "%.2f", summary.linearMetersPerPiece))} متر",
                    accent = KardoTurquoiseLight,
                    modifier = Modifier.weight(1f),
                )
                MetricMiniPill(
                    label = "کل نوار ردیف (×${faNum(summary.quantity)})",
                    value = "${faNum(String.format(Locale.US, "%.2f", summary.totalLinearMeters))} متر",
                    accent = amberStroke,
                    modifier = Modifier.weight(1f),
                )
            }

            // راهنمای رنگ لبه‌ها
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SwatchLegendDot(turquoiseStroke, "نوار ۲ میل / ضخیم")
                SwatchLegendDot(amberStroke, "نوار ۱ میل / استاندارد")
                SwatchLegendDot(unbandedGray, "خط‌چین: بدون نوار")
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. پارسر و کارت گرافیکی شکل و عملیات سی‌ان‌سی (CncShapeGraphicCard / CNC)
// ─────────────────────────────────────────────────────────────────────────────

enum class CncOpKind { DRILL, HINGE, GROOVE, POCKET, CUTOUT, PROFILE, OTHER }

data class ParsedCncOp(
    val id: String,
    val label: String,
    val kind: CncOpKind,
    val xMm: Double? = null,
    val yMm: Double? = null,
    val widthMm: Double? = null,
    val heightMm: Double? = null,
    val diameterMm: Double? = null,
    val depthMm: Double? = null,
    val toolFamily: String? = null,
    val isApproved: Boolean = false,
)

data class ParsedCncGeometry(
    val shapeKind: String,
    val templateCode: String?,
    val ops: List<ParsedCncOp>,
    val grainHorizontal: Boolean,
)

object CncGeometryParser {

    fun parse(part: StationPartDto): ParsedCncGeometry {
        val snap = part.designSnapshot
        val templateCode = snap?.str("templateCode") ?: snap?.str("partKey")
        val rawShape = snap?.str("shape")
            ?: snap?.obj("geometry")?.str("shape")
            ?: when {
                templateCode?.contains("shaker", ignoreCase = true) == true ||
                    part.partName.contains("شیکر") || part.partName.contains("قاب") -> "SHAKER"
                templateCode?.contains("arch", ignoreCase = true) == true ||
                    part.partName.contains("قوس") || part.partName.contains("آرک") -> "ARCH"
                else -> "RECT"
            }

        val ops = mutableListOf<ParsedCncOp>()

        fun appendOpsFromArray(arr: JsonArray?, defaultKind: CncOpKind? = null) {
            arr?.forEachIndexed { idx, el ->
                val obj = el as? JsonObject ?: return@forEachIndexed
                val rawType = obj.str("type") ?: obj.str("kind") ?: obj.str("opType")
                val kind = defaultKind ?: classifyKind(rawType, obj.str("label"))
                ops += ParsedCncOp(
                    id = obj.str("opId") ?: obj.str("id") ?: "op-$idx",
                    label = obj.str("label") ?: obj.str("name") ?: defaultOpLabel(kind),
                    kind = kind,
                    xMm = obj.num("xMm") ?: obj.num("x"),
                    yMm = obj.num("yMm") ?: obj.num("y"),
                    widthMm = obj.num("widthMm") ?: obj.num("w"),
                    heightMm = obj.num("heightMm") ?: obj.num("h") ?: obj.num("lengthMm"),
                    diameterMm = obj.num("diameterMm") ?: obj.num("diameter") ?: obj.num("d"),
                    depthMm = obj.num("depthMm") ?: obj.num("depth") ?: obj.num("z"),
                    toolFamily = obj.str("toolFamily") ?: obj.str("tool"),
                    isApproved = !obj.str("approvedBy").isNullOrBlank() || !obj.str("approvedAt").isNullOrBlank(),
                )
            }
        }

        if (snap != null) {
            appendOpsFromArray(snap.arr("cncOps"))
            appendOpsFromArray(snap.arr("holes"), CncOpKind.DRILL)
            appendOpsFromArray(snap.arr("hinges"), CncOpKind.HINGE)
            appendOpsFromArray(snap.arr("grooves"), CncOpKind.GROOVE)
            appendOpsFromArray(snap.arr("pockets"), CncOpKind.POCKET)
            appendOpsFromArray(snap.arr("cutouts"), CncOpKind.CUTOUT)
            snap.obj("geometry")?.let { geom ->
                appendOpsFromArray(geom.arr("holes"), CncOpKind.DRILL)
                appendOpsFromArray(geom.arr("grooves"), CncOpKind.GROOVE)
                appendOpsFromArray(geom.arr("cutouts"), CncOpKind.CUTOUT)
            }
        }

        // اگر سفارش درب باشد و هیچ عملیات صریحی ثبت نشده باشد، یادآور گازور/قاب را از نام تشخیص نمی‌دهیم بلکه شکل پایه را دقیق نشان می‌دهیم
        val grain = part.grainDirection?.trim()?.uppercase(Locale.ROOT).orEmpty()
        val grainHorizontal = grain != "VERTICAL" && grain != "WIDTH" && grain != "W"

        return ParsedCncGeometry(
            shapeKind = rawShape.uppercase(Locale.ROOT),
            templateCode = templateCode,
            ops = ops,
            grainHorizontal = grainHorizontal,
        )
    }

    private fun classifyKind(rawType: String?, label: String?): CncOpKind {
        val text = "${rawType.orEmpty()} ${label.orEmpty()}".uppercase(Locale.ROOT)
        return when {
            text.contains("HINGE") || text.contains("گازور") || text.contains("لولا") -> CncOpKind.HINGE
            text.contains("DRILL") || text.contains("HOLE") || text.contains("سوراخ") -> CncOpKind.DRILL
            text.contains("GROOVE") || text.contains("SLOT") || text.contains("شیار") || text.contains("قاب") -> CncOpKind.GROOVE
            text.contains("CUTOUT") || text.contains("برش داخلی") || text.contains("پنجره") -> CncOpKind.CUTOUT
            text.contains("POCKET") || text.contains("حفر") || text.contains("پاکت") -> CncOpKind.POCKET
            text.contains("PROFILE") || text.contains("CONTOUR") || text.contains("پروفیل") || text.contains("محیط") -> CncOpKind.PROFILE
            else -> CncOpKind.OTHER
        }
    }

    private fun defaultOpLabel(kind: CncOpKind): String = when (kind) {
        CncOpKind.DRILL -> "سوراخ‌کاری"
        CncOpKind.HINGE -> "جای لولا گازور"
        CncOpKind.GROOVE -> "شیار / قاب"
        CncOpKind.POCKET -> "پاکت / کف‌تراشی"
        CncOpKind.CUTOUT -> "برش داخلی"
        CncOpKind.PROFILE -> "پروفیل محیطی"
        CncOpKind.OTHER -> "عملیات CNC"
    }

    private fun JsonObject.str(key: String): String? {
        val el: JsonElement = this[key] ?: return null
        val prim = el as? JsonPrimitive ?: return null
        if (!prim.isString && prim.content == "null") return null
        return prim.content.takeIf { it.isNotBlank() && it != "null" }
    }

    private fun JsonObject.num(key: String): Double? {
        val el = this[key] ?: return null
        return runCatching { el.jsonPrimitive.doubleOrNull }.getOrNull()
    }

    private fun JsonObject.arr(key: String): JsonArray? = this[key] as? JsonArray
    private fun JsonObject.obj(key: String): JsonObject? = this[key] as? JsonObject
}

@Composable
fun CncShapeGraphicCard(
    part: StationPartDto,
    modifier: Modifier = Modifier,
) {
    val parsed = remember(part) { CncGeometryParser.parse(part) }
    val lenMm = part.lengthMm.coerceAtLeast(50.0)
    val widMm = part.widthMm.coerceAtLeast(50.0)

    val labelPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }
    val coordPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.rgb(103, 232, 249)
            textAlign = Paint.Align.CENTER
            typeface = Typeface.MONOSPACE
        }
    }

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.28f),
        modifier = modifier
            .fillMaxWidth()
            .border(1.5.dp, Color(0xFF7C3AED).copy(alpha = 0.45f), RoundedCornerShape(16.dp)),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = Color(0xFF7C3AED).copy(alpha = 0.16f),
                ) {
                    Icon(
                        Icons.Filled.PrecisionManufacturing,
                        contentDescription = null,
                        tint = Color(0xFF7C3AED),
                        modifier = Modifier.padding(6.dp).size(18.dp),
                    )
                }
                Spacer(Modifier.width(8.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "نقشه گرافیکی ماشین‌کاری CNC • ${part.partName}",
                        fontWeight = FontWeight.Black,
                        fontSize = 13.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        buildString {
                            append("${faNum(lenMm.roundToInt())} × ${faNum(widMm.roundToInt())} mm • ضخامت ${faNum(part.thicknessMm.roundToInt())} میل")
                            parsed.templateCode?.let { append(" • طرح $it") }
                        },
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = Color(0xFF7C3AED).copy(alpha = 0.14f),
                ) {
                    Text(
                        if (parsed.ops.isEmpty()) "شکل پایه" else "${faNum(parsed.ops.size)} عملیات",
                        color = Color(0xFF7C3AED),
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }

            // بوم گرافیکی CNC با خطوط مختصات، جهت راه رگ و موقعیت عملیات
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0xFF090F1C))
                    .border(1.dp, Color(0xFF28354D), RoundedCornerShape(14.dp)),
            ) {
                Canvas(modifier = Modifier.fillMaxWidth().height(220.dp)) {
                    // گرید مهندسی پس‌زمینه
                    val gridColor = Color(0xFF1E293B).copy(alpha = 0.6f)
                    val step = 28f
                    var gx = step
                    while (gx < size.width) {
                        drawLine(gridColor, Offset(gx, 0f), Offset(gx, size.height), strokeWidth = 1f)
                        gx += step
                    }
                    var gy = step
                    while (gy < size.height) {
                        drawLine(gridColor, Offset(0f, gy), Offset(size.width, gy), strokeWidth = 1f)
                        gy += step
                    }

                    val padX = size.width * 0.14f
                    val padY = size.height * 0.18f
                    val availW = (size.width - padX * 2f).coerceAtLeast(50f)
                    val availH = (size.height - padY * 2f).coerceAtLeast(50f)
                    val ratio = (lenMm / widMm).toFloat().coerceIn(0.45f, 2.7f)
                    val rw: Float
                    val rh: Float
                    if (availW / availH > ratio) {
                        rh = availH
                        rw = rh * ratio
                    } else {
                        rw = availW
                        rh = rw / ratio
                    }
                    val left = (size.width - rw) / 2f
                    val top = (size.height - rh) / 2f
                    val right = left + rw
                    val bottom = top + rh
                    val sx = (rw / lenMm).toFloat()
                    val sy = (rh / widMm).toFloat()

                    // سطح قطعه
                    if (parsed.shapeKind == "ARCH") {
                        val archPath = Path().apply {
                            moveTo(left, bottom)
                            lineTo(left, top + rh * 0.32f)
                            quadraticTo(left + rw / 2f, top - rh * 0.14f, right, top + rh * 0.32f)
                            lineTo(right, bottom)
                            close()
                        }
                        drawPath(archPath, color = Color(0xFF17253B))
                        drawPath(archPath, color = Color(0xFF67D6D9), style = Stroke(width = 3.5f))
                    } else {
                        drawRoundRect(
                            color = Color(0xFF17253B),
                            topLeft = Offset(left, top),
                            size = Size(rw, rh),
                            cornerRadius = CornerRadius(4f, 4f),
                        )
                        drawRoundRect(
                            color = Color(0xFF67D6D9),
                            topLeft = Offset(left, top),
                            size = Size(rw, rh),
                            cornerRadius = CornerRadius(4f, 4f),
                            style = Stroke(width = 3f),
                        )
                    }

                    // فلش جهت راه رگ چوب (Grain Direction Arrow)
                    val arrowColor = Color(0xFF94A3B8).copy(alpha = 0.55f)
                    val cx = left + rw / 2f
                    val cy = top + rh / 2f
                    if (parsed.grainHorizontal) {
                        val half = min(rw * 0.24f, 54f)
                        drawLine(arrowColor, Offset(cx - half, cy), Offset(cx + half, cy), strokeWidth = 2.2f)
                        drawLine(arrowColor, Offset(cx + half - 10f, cy - 7f), Offset(cx + half, cy), strokeWidth = 2.2f)
                        drawLine(arrowColor, Offset(cx + half - 10f, cy + 7f), Offset(cx + half, cy), strokeWidth = 2.2f)
                    } else {
                        val half = min(rh * 0.24f, 40f)
                        drawLine(arrowColor, Offset(cx, cy - half), Offset(cx, cy + half), strokeWidth = 2.2f)
                        drawLine(arrowColor, Offset(cx - 7f, cy - half + 10f), Offset(cx, cy - half), strokeWidth = 2.2f)
                        drawLine(arrowColor, Offset(cx + 7f, cy - half + 10f), Offset(cx, cy - half), strokeWidth = 2.2f)
                    }

                    // رسم عملیات CNC (سوراخ، گازور، شیار، پاکت، برش داخلی، پروفیل)
                    var unnamedDrillIdx = 0
                    parsed.ops.forEach { op ->
                        when (op.kind) {
                            CncOpKind.PROFILE -> {
                                drawRoundRect(
                                    color = Color(0xFF38BDF8),
                                    topLeft = Offset(left - 5f, top - 5f),
                                    size = Size(rw + 10f, rh + 10f),
                                    cornerRadius = CornerRadius(6f, 6f),
                                    style = Stroke(
                                        width = 2.5f,
                                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 6f)),
                                    ),
                                )
                            }
                            CncOpKind.GROOVE -> {
                                val insetX = ((op.xMm ?: 60.0) * sx).toFloat().coerceIn(10f, rw * 0.26f)
                                val insetY = ((op.yMm ?: 60.0) * sy).toFloat().coerceIn(10f, rh * 0.26f)
                                val gw = op.widthMm?.let { (it * sx).toFloat() } ?: (rw - insetX * 2f)
                                val gh = op.heightMm?.let { (it * sy).toFloat() } ?: (rh - insetY * 2f)
                                drawRect(
                                    color = Color(0xFFE879F9),
                                    topLeft = Offset(left + insetX, top + insetY),
                                    size = Size(gw.coerceAtLeast(16f), gh.coerceAtLeast(16f)),
                                    style = Stroke(width = 3.5f),
                                )
                                op.depthMm?.let { d ->
                                    coordPaint.textSize = 20f
                                    drawContext.canvas.nativeCanvas.drawText(
                                        "Z:${d.roundToInt()}mm",
                                        left + insetX + gw / 2f,
                                        top + insetY - 6f,
                                        coordPaint,
                                    )
                                }
                            }
                            CncOpKind.POCKET, CncOpKind.CUTOUT -> {
                                val px = left + ((op.xMm ?: (lenMm * 0.25)) * sx).toFloat().coerceIn(8f, rw - 24f)
                                val py = top + ((op.yMm ?: (widMm * 0.25)) * sy).toFloat().coerceIn(8f, rh - 24f)
                                val pw = ((op.widthMm ?: (lenMm * 0.35)) * sx).toFloat().coerceIn(18f, rw - (px - left) - 6f)
                                val ph = ((op.heightMm ?: (widMm * 0.35)) * sy).toFloat().coerceIn(16f, rh - (py - top) - 6f)
                                val pColor = if (op.kind == CncOpKind.CUTOUT) Color(0xFFF97316) else Color(0xFFF59E0B)
                                drawRect(
                                    color = pColor.copy(alpha = 0.22f),
                                    topLeft = Offset(px, py),
                                    size = Size(pw, ph),
                                )
                                drawRect(
                                    color = pColor,
                                    topLeft = Offset(px, py),
                                    size = Size(pw, ph),
                                    style = Stroke(
                                        width = 2.5f,
                                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 5f)),
                                    ),
                                )
                            }
                            CncOpKind.HINGE, CncOpKind.DRILL -> {
                                val diam = op.diameterMm ?: if (op.kind == CncOpKind.HINGE) 35.0 else 8.0
                                val radius = ((diam / 2.0) * min(sx, sy)).toFloat().coerceIn(6f, 18f)
                                val hx = if (op.xMm != null) {
                                    left + (op.xMm * sx).toFloat().coerceIn(radius + 4f, rw - radius - 4f)
                                } else {
                                    // جای پیش‌فرض گازور در فاصله ۱۰۰ میلی‌متری از دو سر
                                    val offsetX = if (unnamedDrillIdx % 2 == 0) left + rw * 0.16f else right - rw * 0.16f
                                    offsetX
                                }
                                val hy = if (op.yMm != null) {
                                    top + (op.yMm * sy).toFloat().coerceIn(radius + 4f, rh - radius - 4f)
                                } else {
                                    top + rh * 0.18f
                                }
                                unnamedDrillIdx++
                                val holeColor = if (op.kind == CncOpKind.HINGE) Color(0xFFF59E0B) else Color(0xFF38BDF8)
                                drawCircle(holeColor.copy(alpha = 0.28f), radius = radius, center = Offset(hx, hy))
                                drawCircle(holeColor, radius = radius, center = Offset(hx, hy), style = Stroke(width = 2.6f))
                                // ضربدر مرکز سوراخ
                                drawLine(holeColor, Offset(hx - radius - 4f, hy), Offset(hx + radius + 4f, hy), strokeWidth = 1.4f)
                                drawLine(holeColor, Offset(hx, hy - radius - 4f), Offset(hx, hy + radius + 4f), strokeWidth = 1.4f)

                                coordPaint.textSize = 18f
                                val coordText = if (op.xMm != null && op.yMm != null) {
                                    "(${op.xMm.roundToInt()},${op.yMm.roundToInt()})"
                                } else {
                                    "Ø${diam.roundToInt()}"
                                }
                                drawContext.canvas.nativeCanvas.drawText(coordText, hx, hy + radius + 18f, coordPaint)
                            }
                            CncOpKind.OTHER -> {
                                drawCircle(Color(0xFFA78BFA), radius = 8f, center = Offset(cx, cy), style = Stroke(width = 2.5f))
                            }
                        }
                    }

                    // برچسب ابعاد بیرونی (طول بالا و عرض سمت راست)
                    labelPaint.textSize = 23f
                    drawContext.canvas.nativeCanvas.drawText(
                        "طول: ${lenMm.roundToInt()} mm",
                        cx,
                        (top - 14f).coerceAtLeast(24f),
                        labelPaint,
                    )
                    drawContext.canvas.nativeCanvas.drawText(
                        "${widMm.roundToInt()} mm",
                        (right + 42f).coerceAtMost(size.width - 36f),
                        cy + 6f,
                        labelPaint,
                    )
                }
            }

            // لیست عملیات CNC زیر نقشه با عمق و ابزار
            if (parsed.ops.isNotEmpty()) {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    parsed.ops.forEach { op ->
                        val chipColor = when (op.kind) {
                            CncOpKind.HINGE -> Color(0xFFF59E0B)
                            CncOpKind.DRILL -> Color(0xFF0EA5E9)
                            CncOpKind.GROOVE -> Color(0xFFC026D3)
                            CncOpKind.POCKET, CncOpKind.CUTOUT -> Color(0xFFEA580C)
                            CncOpKind.PROFILE -> KardoTurquoiseLight
                            CncOpKind.OTHER -> Color(0xFF7C3AED)
                        }
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = chipColor.copy(alpha = 0.14f),
                            modifier = Modifier.border(1.dp, chipColor.copy(alpha = 0.4f), RoundedCornerShape(10.dp)),
                        ) {
                            Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)) {
                                Text(
                                    buildString {
                                        append(op.label)
                                        if (op.isApproved) append(" ✓")
                                    },
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 11.sp,
                                    color = chipColor,
                                )
                                val meta = buildList {
                                    op.depthMm?.let { add("عمق ${faNum(it.roundToInt())}mm") }
                                    op.diameterMm?.let { add("قطر Ø${faNum(it.roundToInt())}") }
                                    if (op.xMm != null && op.yMm != null) {
                                        add("X:${faNum(op.xMm.roundToInt())} Y:${faNum(op.yMm.roundToInt())}")
                                    }
                                    op.toolFamily?.let { add(it) }
                                }.joinToString(" • ")
                                if (meta.isNotBlank()) {
                                    Text(
                                        meta,
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }
                }
            } else if (!part.notes.isNullOrBlank()) {
                Text(
                    "یادداشت ماشین‌کاری: ${part.notes}",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. بنر بصری رنگ / روکش (FinishSwatchBanner برای ایستگاه VACUUM و PAINT)
// ─────────────────────────────────────────────────────────────────────────────

@Composable
fun FinishSwatchBanner(
    colorCode: String,
    colorName: String? = null,
    finishType: String? = null,
    subtitle: String? = null,
    stationBadge: String? = null,
    metricPrimaryLabel: String? = null,
    metricPrimaryValue: String? = null,
    metricSecondaryLabel: String? = null,
    metricSecondaryValue: String? = null,
    modifier: Modifier = Modifier,
) {
    val swatch = remember(colorCode, colorName, finishType) {
        WorkshopColorMapper.resolve(colorCode, colorName, finishType)
    }
    val hexTextColor = if (swatch.isLight) Color(0xFF111827) else Color.White

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        shadowElevation = 2.dp,
        modifier = modifier
            .fillMaxWidth()
            .border(1.5.dp, KardoTurquoiseLight.copy(alpha = 0.4f), RoundedCornerShape(16.dp)),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // کاشی بزرگ نمونه رنگ/بافت با تشخیص براقیت و رگه چوب
                Box(
                    modifier = Modifier
                        .size(72.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(swatch.previewColor)
                        .border(1.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f), RoundedCornerShape(14.dp)),
                ) {
                    Canvas(modifier = Modifier.matchParentSize()) {
                        if (swatch.isWoodGrain) {
                            val lineColor = if (swatch.isLight) Color.Black.copy(alpha = 0.08f) else Color.White.copy(alpha = 0.12f)
                            for (i in 1..6) {
                                val y = size.height * (i / 7f)
                                drawLine(lineColor, Offset(0f, y), Offset(size.width, y + 3f), strokeWidth = 2f)
                            }
                        }
                        if (swatch.isGlossy) {
                            drawRect(
                                brush = Brush.linearGradient(
                                    colors = listOf(Color.White.copy(alpha = 0.45f), Color.Transparent),
                                    start = Offset(0f, 0f),
                                    end = Offset(size.width * 0.7f, size.height * 0.7f),
                                ),
                            )
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = if (swatch.isLight) Color.White.copy(alpha = 0.85f) else Color.Black.copy(alpha = 0.55f),
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(bottom = 4.dp),
                    ) {
                        Text(
                            swatch.hexLabel,
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold,
                            color = hexTextColor,
                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp),
                        )
                    }
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        stationBadge?.let { badge ->
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = MaterialTheme.colorScheme.primaryContainer,
                            ) {
                                Text(
                                    badge,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                )
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                            ) {
                                Icon(
                                    Icons.Filled.Palette,
                                    contentDescription = null,
                                    modifier = Modifier.size(11.dp),
                                    tint = MaterialTheme.colorScheme.primary,
                                )
                                Spacer(Modifier.width(3.dp))
                                Text(
                                    swatch.finishLabel,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }

                    Text(
                        colorName?.takeIf { it.isNotBlank() } ?: colorCode.ifBlank { "رنگ / روکش انتخابی" },
                        fontWeight = FontWeight.Black,
                        fontSize = 15.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )

                    if (colorCode.isNotBlank() && colorCode != colorName) {
                        Text(
                            "کد رنگ: $colorCode",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    subtitle?.takeIf { it.isNotBlank() }?.let { sub ->
                        Text(
                            sub,
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            if (metricPrimaryValue != null || metricSecondaryValue != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (metricPrimaryLabel != null && metricPrimaryValue != null) {
                        MetricMiniPill(
                            label = metricPrimaryLabel,
                            value = metricPrimaryValue,
                            accent = KardoTurquoiseLight,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (metricSecondaryLabel != null && metricSecondaryValue != null) {
                        MetricMiniPill(
                            label = metricSecondaryLabel,
                            value = metricSecondaryValue,
                            accent = Color(0xFF10B981),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. بنر هشدار استفاده از انبار پرتی (OffcutAlertBanner برای ایستگاه SAW)
// ─────────────────────────────────────────────────────────────────────────────

@Composable
fun OffcutAlertBanner(
    response: OrderOffcutSuggestionsResponseDto,
    modifier: Modifier = Modifier,
) {
    if (response.suggestions.isEmpty()) return

    val matchCount = response.summary.suggestionsCount.takeIf { it > 0 } ?: response.suggestions.size
    val uniqueOffcuts = response.summary.uniqueOffcutsCount.takeIf { it > 0 }
        ?: response.suggestions.map { it.offcut.id }.distinct().size
    val amberAccent = Color(0xFFD97706)

    Surface(
        shape = RoundedCornerShape(14.dp),
        color = Color(0xFFFFF7ED),
        modifier = modifier
            .fillMaxWidth()
            .border(2.dp, amberAccent, RoundedCornerShape(14.dp)),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = CircleShape,
                    color = amberAccent,
                    modifier = Modifier.size(34.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            Icons.Filled.Recycling,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "از انبار پرتی استفاده کن، ورق نو نبر!",
                        fontWeight = FontWeight.Black,
                        fontSize = 14.sp,
                        color = Color(0xFF9A3412),
                    )
                    Text(
                        "${faNum(matchCount)} قطعه از این سفارش روی ${faNum(uniqueOffcuts)} تکه پرتی موجود در انبار جا می‌شود.",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color(0xFFB45309),
                    )
                }
            }

            // لیست پرتی‌های منطبق با بارکد، ابعاد و آدرس قفسه
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                response.suggestions.take(8).forEach { s ->
                    val off = s.offcut
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = Color.White,
                        modifier = Modifier.border(1.dp, amberAccent.copy(alpha = 0.55f), RoundedCornerShape(10.dp)),
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    Icons.Filled.ContentCut,
                                    contentDescription = null,
                                    tint = amberAccent,
                                    modifier = Modifier.size(13.dp),
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(
                                    off.barcode.ifBlank { "پرتی" },
                                    fontWeight = FontWeight.Black,
                                    fontSize = 12.sp,
                                    color = Color(0xFF9A3412),
                                )
                            }
                            Text(
                                "${faNum(off.lengthMm.roundToInt())} × ${faNum(off.widthMm.roundToInt())} mm • ${faNum(off.thicknessMm.roundToInt())} میل",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF1F2937),
                            )
                            Text(
                                "قفسه: ${off.shelfLocation?.takeIf { it.isNotBlank() } ?: "انبار پرتی"}",
                                fontSize = 10.sp,
                                color = Color(0xFF4B5563),
                            )
                            Text(
                                "برای: ${s.partName} (#${faNum(s.pieceIndex)})",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = KardoTurquoiseLight,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. نشان وضعیت نصب یراق (hardwareScope badge)
// ─────────────────────────────────────────────────────────────────────────────

@Composable
fun HardwareScopeBadge(
    hardwareScope: String?,
    modifier: Modifier = Modifier,
) {
    val clean = hardwareScope?.trim().orEmpty()
    if (clean.isEmpty()) return

    val norm = clean.uppercase(Locale.ROOT)
    val (label, bgColor, fgColor) = when (norm) {
        "WORKSHOP", "IN_WORKSHOP", "WORKSHOP_INSTALL" ->
            Triple("نصب یراق در کارگاه", Color(0xFFD2F4F6), Color(0xFF063B3F))
        "ON_SITE", "SITE", "INSTALLER_ON_SITE", "CABINET_MAKER", "BY_INSTALLER" ->
            Triple("نصب یراق در محل توسط کابینت‌کار", Color(0xFFFEF3C7), Color(0xFF92400E))
        "NONE", "NO_HARDWARE", "WITHOUT_HARDWARE" ->
            Triple("بدون یراق", Color(0xFFE5E7EB), Color(0xFF374151))
        else ->
            Triple("یراق: $clean", Color(0xFFD2F4F6), Color(0xFF063B3F))
    }

    Surface(
        shape = RoundedCornerShape(8.dp),
        color = bgColor,
        modifier = modifier,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
        ) {
            Icon(
                Icons.Filled.Build,
                contentDescription = null,
                tint = fgColor,
                modifier = Modifier.size(13.dp),
            )
            Spacer(Modifier.width(4.dp))
            Text(
                label,
                color = fgColor,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

@Composable
private fun MetricMiniPill(
    label: String,
    value: String,
    accent: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = accent.copy(alpha = 0.12f),
        modifier = modifier.border(1.dp, accent.copy(alpha = 0.28f), RoundedCornerShape(10.dp)),
    ) {
        Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp)) {
            Text(
                label,
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                value,
                fontSize = 13.sp,
                fontWeight = FontWeight.Black,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun SwatchLegendDot(color: Color, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier
                .size(10.dp)
                .clip(CircleShape)
                .background(color),
        )
        Spacer(Modifier.width(4.dp))
        Text(
            label,
            fontSize = 10.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
