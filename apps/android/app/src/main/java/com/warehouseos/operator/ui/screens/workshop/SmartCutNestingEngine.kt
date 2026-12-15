package com.warehouseos.operator.ui.screens.workshop

import com.warehouseos.operator.data.remote.dto.OffcutItemDto
import com.warehouseos.operator.data.remote.dto.OrderOffcutSuggestionsResponseDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

enum class SheetPieceVisualState {
    /** قطعه در ایستگاه فعلی آماده برش/ماشین‌کاری است. */
    READY,
    /** قطعه در همین نشست روی نقشه لمس و برش/ماشین‌کاری شده است (فقط رنگش سبز می‌شود و از روی ورق پاک نمی‌شود). */
    CUT_MARKED,
    /** قطعه قبلاً از این ایستگاه عبور کرده و تحویل مرحله بعد شده است (روی ورق باقی می‌ماند با رنگ متمایز). */
    TRANSFERRED,
    /** قطعه دارای گزارش نقص کیفی یا در انتظار بررسی مدیر است. */
    DEFECTIVE,
}

data class CuttingStepLine(
    val stepNumber: Int,
    val stage: Int,
    /** "H" = برش افقی در امتداد طول ورق | "V" = برش عمودی عرضی */
    val orientation: String,
    val x1Mm: Double,
    val y1Mm: Double,
    val x2Mm: Double,
    val y2Mm: Double,
    val fenceSettingMm: Double,
    val cutLengthMm: Double,
    val partName: String? = null,
    val targetPieceKey: String? = null,
)

data class PlacedSheetPiece(
    /** کلید یکتای نسخه فیزیکی قطعه: `partId:pieceIndex` */
    val pieceKey: String,
    val partId: String,
    val pieceIndex: Int,
    val partName: String,
    val barcode: String,
    val materialName: String,
    val xMm: Double,
    val yMm: Double,
    val placedWidthMm: Double,
    val placedHeightMm: Double,
    val originalLengthMm: Double,
    val originalWidthMm: Double,
    val thicknessMm: Double,
    val rotated: Boolean,
    val edgeTop: Boolean,
    val edgeBottom: Boolean,
    val edgeLeft: Boolean,
    val edgeRight: Boolean,
    val isCnc: Boolean,
    val currentStationCode: String,
    val serverStatus: String,
    val serverDisposition: String?,
    val completedStations: List<String>,
    val serverIsCut: Boolean = false,
    val serverPrintCount: Int = 0,
    /** اگر این قطعه از تکه پرتی موجود در انبار پرتی قابل تامین باشد، مشخصات آن اینجا درج می‌شود. */
    val incomingOffcutId: String? = null,
    val incomingOffcutBarcode: String? = null,
    val incomingOffcutShelf: String? = null,
) {
    fun visualState(
        activeStationCode: String,
        locallyCutKeys: Set<String>,
    ): SheetPieceVisualState {
        if (serverStatus in listOf("DEFECT_REPORTED", "REWORK", "MANAGER_REVIEW") ||
            serverDisposition == "ESCALATED_TO_MANAGER"
        ) {
            return SheetPieceVisualState.DEFECTIVE
        }
        if (pieceKey in locallyCutKeys) {
            return SheetPieceVisualState.CUT_MARKED
        }
        val normActive = WorkshopCollaborationRepository.normalizeCode(activeStationCode)
        val normCurrent = WorkshopCollaborationRepository.normalizeCode(currentStationCode)
        val passedThis = completedStations.any {
            WorkshopCollaborationRepository.normalizeCode(it) == normActive
        } || (normCurrent.isNotBlank() && normCurrent != normActive && normActive == "SAW")
        if (passedThis) {
            return SheetPieceVisualState.TRANSFERRED
        }
        if (normActive == "SAW" && serverIsCut) {
            return SheetPieceVisualState.CUT_MARKED
        }
        return SheetPieceVisualState.READY
    }

    fun hasPrintedLabel(locallyPrintedKeys: Set<String>): Boolean =
        pieceKey in locallyPrintedKeys || serverPrintCount > 0
}

data class SheetOffcutRect(
    /** کلید یکتای پرتی روی این ورق برای پیگیری ثبت در انبار پرتی */
    val offcutKey: String,
    val xMm: Double,
    val yMm: Double,
    val widthMm: Double,
    val heightMm: Double,
    /** اگر حداقل ۲۰×۴۰ سانتی‌متر باشد ارزش بازگشت و ثبت در انبار پرتی و چاپ لیبل پرتی را دارد. */
    val isUsable: Boolean,
    val materialName: String,
    val thicknessMm: Double,
)

data class MatchedIncomingOffcut(
    val offcut: OffcutItemDto,
    val matchedPieceKeys: List<String>,
    val matchedPieceLabels: List<String>,
    /** اگر در نقشه فعلی یک تب اختصاصی ورق پرتی برایش ساخته شده باشد: */
    val targetGroupIndex: Int? = null,
    val targetSheetIndex: Int? = null,
)

data class SmartCutSheet(
    val sheetNumber: Int,
    val sheetTitle: String,
    val materialName: String,
    val thicknessMm: Double,
    val widthMm: Double,
    val heightMm: Double,
    val trimMm: Double,
    val kerfMm: Double,
    val efficiencyPercent: Int,
    val pieces: List<PlacedSheetPiece>,
    val offcuts: List<SheetOffcutRect>,
    val cuttingSequence: List<CuttingStepLine> = emptyList(),
    /** آیا این ورق خودش یک تکه پرتیِ آمده از «انبار پرتی» است؟ */
    val isFromOffcutWarehouse: Boolean = false,
    val sourceOffcutId: String? = null,
    val sourceOffcutBarcode: String? = null,
    val shelfLocation: String? = null,
) {
    val usableOutgoingOffcuts: List<SheetOffcutRect>
        get() = offcuts.filter { it.isUsable }
}

data class SmartCutMaterialGroup(
    val groupKey: String,
    val materialName: String,
    val thicknessMm: Double,
    val sheets: List<SmartCutSheet>,
) {
    val totalPieces: Int get() = sheets.sumOf { it.pieces.size }
}

data class SmartCutOrderPlan(
    val groups: List<SmartCutMaterialGroup>,
    val totalSheets: Int,
    val totalPieces: Int,
    val overallEfficiencyPercent: Int,
    val isFromLockedDesignPlan: Boolean = false,
    val incomingWarehouseOffcuts: List<MatchedIncomingOffcut> = emptyList(),
    val totalOutgoingUsableOffcuts: Int = 0,
)

/**
 * موتور چیدمان دو‌بعدی گیوتینی ورق (SmartCut) برای ایستگاه‌های برش (SAW) و سی‌ان‌سی (CNC).
 *
 * قابلیت‌ها:
 * ۱. خواندن نقشه قفل‌شده مرحله طراحی وب (`initialMaterials.lockedNestingPlan`) برای همگام‌سازی ۱۰۰٪ با وب.
 * ۲. تطبیق هوشمند پرتی‌های موجود در «انبار پرتی» (`availableOffcuts` و `offcutSuggestions`) و چیدمان گرافیکی قطعات روی ورق پرتی ♻.
 * ۳. تولید خطوط شماره‌گذاری‌شده برش گیوتینی اره (`cuttingSequence`) با عدد گونیا و جهت افقی/عمودی.
 * ۴. شناسایی گرافیکی تکه‌های اضافه قابل بازگشت به «انبار پرتی» (`>= 200×400 mm`) برای ثبت و چاپ لیبل پرتی.
 * ۵. حفظ جای ثابت تمام قطعات روی ورق حتی پس از برش یا انتقال به ایستگاه بعد (فقط تغییر رنگ).
 */
object SmartCutNestingEngine {

    const val DEFAULT_SHEET_WIDTH_MM = 2800.0
    const val DEFAULT_SHEET_HEIGHT_MM = 2070.0
    const val DEFAULT_TRIM_MM = 10.0
    const val DEFAULT_KERF_MM = 4.0
    const val MIN_OFFCUT_SHORT_SIDE_MM = 200.0
    const val MIN_OFFCUT_LONG_SIDE_MM = 400.0

    fun isSmartCutStation(stationCode: String?): Boolean {
        val norm = WorkshopCollaborationRepository.normalizeCode(stationCode.orEmpty())
        return norm == "SAW" || norm == "CNC"
    }

    fun pieceKey(partId: String, pieceIndex: Int): String = "$partId:$pieceIndex"

    fun isUsableOffcutSize(wMm: Double, hMm: Double): Boolean {
        val shortSide = min(wMm, hMm)
        val longSide = max(wMm, hMm)
        return shortSide >= MIN_OFFCUT_SHORT_SIDE_MM && longSide >= MIN_OFFCUT_LONG_SIDE_MM
    }

    fun buildPlan(
        order: StationOrderDto,
        stationCode: String,
        availableOffcuts: List<OffcutItemDto> = emptyList(),
        suggestions: OrderOffcutSuggestionsResponseDto? = null,
        preferWarehouseOffcutRecompute: Boolean = false,
    ): SmartCutOrderPlan {
        val rawItems = order.sheetPlanItems.ifEmpty { order.cuttingListItems }
        if (rawItems.isEmpty()) {
            return SmartCutOrderPlan(emptyList(), 0, 0, 0)
        }

        val normStation = WorkshopCollaborationRepository.normalizeCode(stationCode)
        val filteredItems = if (normStation == "CNC") {
            val cncCandidates = rawItems.filter { part ->
                part.isCnc ||
                    part.partName.contains("درب") ||
                    part.partName.contains("CNC", ignoreCase = true) ||
                    part.pieceStatuses?.any {
                        WorkshopCollaborationRepository.normalizeCode(it.currentStationCode.orEmpty()) == "CNC" ||
                            it.completedStations?.any { st -> WorkshopCollaborationRepository.normalizeCode(st) == "CNC" } == true
                    } == true
            }
            cncCandidates.ifEmpty { rawItems }
        } else {
            rawItems
        }

        val rawPieceList = expandRawPieces(filteredItems)
        if (rawPieceList.isEmpty()) {
            return SmartCutOrderPlan(emptyList(), 0, 0, 0)
        }

        val activeOffcuts = if (normStation == "SAW") {
            availableOffcuts.filter {
                it.status.equals("AVAILABLE", ignoreCase = true) &&
                    it.lengthMm >= 100.0 &&
                    it.widthMm >= 100.0
            }
        } else {
            emptyList()
        }

        // تطبیق پرتی‌های انبار با قطعات سفارش (حتی اگر عنوان متریال پسوند ابعاد ورق داشته باشد)
        val pieceOffcutMatchMap = matchOffcutsToPieces(rawPieceList, activeOffcuts, suggestions)

        // ۱) در ایستگاه برش اگر نقشه قفل‌شده طراحی وجود داشته باشد و کاربر بازچینی با انبار پرتی را نزده باشد، از نقشه دقیق طراحی می‌خوانیم
        if (normStation == "SAW" && !preferWarehouseOffcutRecompute) {
            val locked = parseLockedPlan(order, rawPieceList, pieceOffcutMatchMap, activeOffcuts)
            if (locked != null && locked.groups.isNotEmpty()) {
                return locked
            }
        }

        // ۲) موتور چیدمان گیوتینی محلی (با اولویت ورق‌های انبار پرتی ♻ در ایستگاه SAW)
        return buildGuillotinePlan(
            orderId = order.id,
            rawPieceList = rawPieceList,
            availableOffcuts = activeOffcuts,
            pieceOffcutMatchMap = pieceOffcutMatchMap,
        )
    }

    private fun expandRawPieces(items: List<StationPartDto>): List<RawPieceInstance> {
        val list = mutableListOf<RawPieceInstance>()
        for (part in items) {
            val mat = part.materialType?.trim()?.takeIf { it.isNotBlank() } ?: "MDF سفید ۱۶ میل"
            val thick = part.thicknessMm.takeIf { it > 0.0 } ?: 16.0
            val len = part.lengthMm.takeIf { it > 10.0 } ?: 600.0
            val wid = part.widthMm.takeIf { it > 10.0 } ?: 400.0
            val grain = part.grainDirection?.trim()?.uppercase(Locale.ROOT).orEmpty()
            val canRotate = grain.isEmpty() || grain == "NONE"

            val totalQty = max(1, max(part.quantity, part.pieceStatuses?.size ?: 0))
            val statusByIdx = part.pieceStatuses?.associateBy { it.index }.orEmpty()

            for (idx in 1..totalQty) {
                val ps = statusByIdx[idx]
                val pBarcode = ps?.pieceBarcode?.takeIf { it.isNotBlank() }
                    ?: part.pieceBarcodes?.getOrNull(idx - 1)?.takeIf { it.isNotBlank() }
                    ?: if (totalQty > 1) "${part.barcode}-$idx" else part.barcode
                val pPrintCount = ps?.printCount ?: part.printCount
                list += RawPieceInstance(
                    part = part,
                    pieceIndex = idx,
                    barcode = pBarcode,
                    lengthMm = len,
                    widthMm = wid,
                    thicknessMm = thick,
                    materialName = mat,
                    materialSig = normalizeMaterialSignature(mat, thick),
                    allowRotation = canRotate,
                    currentStationCode = ps?.currentStationCode ?: part.currentStationCode ?: "SAW",
                    serverStatus = ps?.status ?: part.status,
                    serverDisposition = ps?.disposition,
                    completedStations = ps?.completedStations.orEmpty(),
                    serverIsCut = part.isCut,
                    serverPrintCount = pPrintCount,
                )
            }
        }
        return list
    }

    /**
     * امضای نرمال متریال برای اینکه مثلاً «فیبر پشت ۳ یا ۴ میل · ضخامت قطعه 4 میلی‌متر»
     * با «فیبر پشت ۴ میل · 2440 × 1220» به درستی هم‌خانواده تشخیص داده شود.
     */
    fun normalizeMaterialSignature(materialType: String?, thicknessMm: Double): String {
        val t = thicknessMm.roundToInt().coerceAtLeast(1)
        val ascii = toAsciiDigits(materialType.orEmpty())
            .lowercase(Locale.ROOT)
            .substringBefore("·")
            .substringBefore("(")
            .replace(Regex("\\d{3,4}\\s*[x×*]\\s*\\d{3,4}"), " ")
            .replace(Regex("ضخامت[^\\d]*\\d+\\s*(میلی‌متر|میلیمتر|میل|mm)?"), " ")
            .replace(Regex("\\d+\\s*(?:یا|/)\\s*\\d+\\s*(میلی‌متر|میلیمتر|میل|mm)"), " ")
            .replace(Regex("\\d+\\s*(میلی‌متر|میلیمتر|میل|mm)"), " ")
            .replace("ام‌دی‌اف", "mdf")
            .replace("ام دی اف", "mdf")
            .replace(Regex("[^a-zآ-ی0-9]+"), " ")
            .trim()

        val family = when {
            ascii.contains("فیبر") && t <= 6 -> "fiber_back"
            else -> ascii.ifBlank { "mdf" }
        }
        return "${family}__${t}"
    }

    private fun toAsciiDigits(raw: String): String = buildString(raw.length) {
        for (ch in raw) {
            when (ch) {
                in '۰'..'۹' -> append(('0'.code + (ch.code - '۰'.code)).toChar())
                in '٠'..'٩' -> append(('0'.code + (ch.code - '٠'.code)).toChar())
                else -> append(ch)
            }
        }
    }

    private fun materialsCompatible(piece: RawPieceInstance, offcut: OffcutItemDto): Boolean {
        val offThick = offcut.thicknessMm.takeIf { it > 0.0 } ?: piece.thicknessMm
        if (abs(piece.thicknessMm - offThick) > 1.1) return false
        val offSig = normalizeMaterialSignature(offcut.materialType, offThick)
        if (piece.materialSig == offSig) return true
        val pText = toAsciiDigits(piece.materialName).lowercase(Locale.ROOT)
        val oText = toAsciiDigits(offcut.materialType.orEmpty()).lowercase(Locale.ROOT)
        if (pText.contains("فیبر") && oText.contains("فیبر")) return true
        return false
    }

    private fun pieceFitsInOffcut(piece: RawPieceInstance, offW: Double, offH: Double): Boolean {
        val direct = piece.lengthMm <= offW && piece.widthMm <= offH
        val rotated = piece.allowRotation && piece.widthMm <= offW && piece.lengthMm <= offH
        val directSwap = piece.lengthMm <= offH && piece.widthMm <= offW && piece.allowRotation
        return direct || rotated || directSwap
    }

    private fun matchOffcutsToPieces(
        pieces: List<RawPieceInstance>,
        availableOffcuts: List<OffcutItemDto>,
        suggestions: OrderOffcutSuggestionsResponseDto?,
    ): Map<String, OffcutItemDto> {
        val result = LinkedHashMap<String, OffcutItemDto>()

        // ۱. پیشنهادهای مستقیم سرور
        suggestions?.suggestions?.forEach { sug ->
            if (sug.cuttingListItemId.isNotBlank() && sug.offcut.id.isNotBlank()) {
                val key = pieceKey(sug.cuttingListItemId, sug.pieceIndex.coerceAtLeast(1))
                result[key] = sug.offcut
            }
        }

        if (availableOffcuts.isEmpty()) return result

        // ۲. شبیه‌سازی جاگذاری حریصانه پرتی‌های موجود در انبار روی قطعات برش‌نخورده ایستگاه SAW
        val remainingPieces = pieces
            .filter { p ->
                val k = pieceKey(p.part.id, p.pieceIndex)
                val normCur = WorkshopCollaborationRepository.normalizeCode(p.currentStationCode)
                val alreadyPastSaw = p.completedStations.any {
                    WorkshopCollaborationRepository.normalizeCode(it) == "SAW"
                } || (normCur.isNotBlank() && normCur != "SAW")
                !alreadyPastSaw && k !in result
            }
            .sortedByDescending { it.lengthMm * it.widthMm }
            .toMutableList()

        for (offcut in availableOffcuts.sortedBy { it.lengthMm * it.widthMm }) {
            val sheetW = max(offcut.lengthMm, offcut.widthMm)
            val sheetH = min(offcut.lengthMm, offcut.widthMm)
            var cursorX = 0.0
            var rowH = 0.0
            var usedY = 0.0

            val iterator = remainingPieces.iterator()
            while (iterator.hasNext()) {
                val candidate = iterator.next()
                if (!materialsCompatible(candidate, offcut)) continue
                if (!pieceFitsInOffcut(candidate, sheetW, sheetH)) continue

                var pw = candidate.lengthMm
                var ph = candidate.widthMm
                if ((pw > sheetW || ph > sheetH) && candidate.allowRotation && ph <= sheetW && pw <= sheetH) {
                    pw = candidate.widthMm
                    ph = candidate.lengthMm
                }

                val fitsCurrentRow = rowH > 0.0 && cursorX + pw <= sheetW && ph <= rowH
                val fitsRotatedRow = !fitsCurrentRow && candidate.allowRotation && rowH > 0.0 &&
                    cursorX + ph <= sheetW && pw <= rowH

                when {
                    fitsCurrentRow -> {
                        cursorX += pw + DEFAULT_KERF_MM
                        result[pieceKey(candidate.part.id, candidate.pieceIndex)] = offcut
                        iterator.remove()
                    }
                    fitsRotatedRow -> {
                        cursorX += ph + DEFAULT_KERF_MM
                        result[pieceKey(candidate.part.id, candidate.pieceIndex)] = offcut
                        iterator.remove()
                    }
                    else -> {
                        val nextY = if (rowH == 0.0) 0.0 else usedY + DEFAULT_KERF_MM
                        if (pw <= sheetW && nextY + ph <= sheetH) {
                            rowH = ph
                            usedY = nextY + ph
                            cursorX = pw + DEFAULT_KERF_MM
                            result[pieceKey(candidate.part.id, candidate.pieceIndex)] = offcut
                            iterator.remove()
                        } else if (candidate.allowRotation && ph <= sheetW && nextY + pw <= sheetH) {
                            rowH = pw
                            usedY = nextY + pw
                            cursorX = ph + DEFAULT_KERF_MM
                            result[pieceKey(candidate.part.id, candidate.pieceIndex)] = offcut
                            iterator.remove()
                        }
                    }
                }
            }
        }

        return result
    }

    // ───────────────────────── ۱. خواندن نقشه قفل‌شده مرحله طراحی (LockedNestingPlan) ─────────────────────────

    private fun parseLockedPlan(
        order: StationOrderDto,
        rawPieces: List<RawPieceInstance>,
        pieceOffcutMatchMap: Map<String, OffcutItemDto>,
        availableOffcuts: List<OffcutItemDto>,
    ): SmartCutOrderPlan? {
        val lockedObj = order.initialMaterials?.get("lockedNestingPlan") as? JsonObject ?: return null
        val version = lockedObj.int("version") ?: 1
        if (version != 1) return null

        val resultObj = lockedObj["result"] as? JsonObject
        val rawGroups = (resultObj?.get("groups") as? JsonArray)
        val topSheets = lockedObj["sheets"] as? JsonArray

        val groupObjects: List<Pair<String, JsonArray>> = when {
            rawGroups != null && rawGroups.isNotEmpty() -> {
                rawGroups.mapNotNull { el ->
                    val gObj = el as? JsonObject ?: return@mapNotNull null
                    val shArr = gObj["sheets"] as? JsonArray ?: return@mapNotNull null
                    if (shArr.isEmpty()) return@mapNotNull null
                    val matName = gObj.str("materialName")
                        ?: gObj.str("materialLabel")
                        ?: gObj.str("materialId")
                        ?: "ورق MDF"
                    matName to shArr
                }
            }
            topSheets != null && topSheets.isNotEmpty() -> {
                listOf("ورق سفارش" to topSheets)
            }
            else -> emptyList()
        }

        if (groupObjects.isEmpty()) return null

        val remainingPool = rawPieces.toMutableList()
        val builtGroups = mutableListOf<SmartCutMaterialGroup>()
        var totalUsedArea = 0.0
        var totalSheetArea = 0.0
        var outgoingUsableCount = 0

        val offcutById = availableOffcuts.associateBy { it.id }

        groupObjects.forEachIndexed { gIdx, (gMatName, sheetsArr) ->
            val builtSheets = mutableListOf<SmartCutSheet>()

            sheetsArr.forEachIndexed { sIdx, sEl ->
                val sObj = sEl as? JsonObject ?: return@forEachIndexed
                val sheetW = (sObj.num("width") ?: sObj.num("widthMm") ?: DEFAULT_SHEET_WIDTH_MM).coerceAtLeast(100.0)
                val sheetH = (sObj.num("height") ?: sObj.num("heightMm") ?: DEFAULT_SHEET_HEIGHT_MM).coerceAtLeast(100.0)
                val trimMm = sObj.num("trim") ?: DEFAULT_TRIM_MM
                val kerfMm = sObj.num("kerf") ?: DEFAULT_KERF_MM
                val isOffcutSheet = sObj.bool("isOffcut") ?: false
                val offcutId = sObj.str("offcutId")
                val matchedWhOffcut = offcutId?.let { offcutById[it] }
                val offcutBarcode = sObj.str("offcutBarcode")
                    ?: matchedWhOffcut?.barcode
                    ?: sObj.str("sheetNumber")?.takeIf { isOffcutSheet }
                val shelfLoc = sObj.str("shelfLocation") ?: matchedWhOffcut?.shelfLocation

                val partsArr = sObj["parts"] as? JsonArray ?: JsonArray(emptyList())
                val placedPieces = mutableListOf<PlacedSheetPiece>()

                partsArr.forEachIndexed { pIdx, pEl ->
                    val pObj = pEl as? JsonObject ?: return@forEachIndexed
                    val x = pObj.num("x") ?: trimMm
                    val y = pObj.num("y") ?: trimMm
                    val pw = (pObj.num("width") ?: 400.0).coerceAtLeast(20.0)
                    val ph = (pObj.num("height") ?: 300.0).coerceAtLeast(20.0)
                    val rotated = pObj.bool("rotated") ?: false
                    val pName = pObj.str("name") ?: pObj.str("partName") ?: "قطعه ${pIdx + 1}"
                    val pBaseId = pObj.str("baseId") ?: pObj.str("partId") ?: pObj.str("id").orEmpty()
                    val pBarcode = pObj.str("barcode").orEmpty()
                    val pIdxHint = pObj.int("pieceIndex")
                    val finW = pObj.num("finishedWidth") ?: pw
                    val finH = pObj.num("finishedHeight") ?: ph

                    val matchedRaw = matchLockedPartToLivePiece(
                        remainingPool = remainingPool,
                        allPieces = rawPieces,
                        baseId = pBaseId,
                        pieceIndexHint = pIdxHint,
                        barcode = pBarcode,
                        name = pName,
                        w = finW,
                        h = finH,
                    )

                    val resolvedPartId = matchedRaw?.part?.id ?: pBaseId.ifBlank { "locked-$gIdx-$sIdx-$pIdx" }
                    val resolvedPieceIdx = matchedRaw?.pieceIndex ?: (pIdxHint ?: (pIdx + 1))
                    val resolvedKey = pieceKey(resolvedPartId, resolvedPieceIdx)
                    val incomingOff = pieceOffcutMatchMap[resolvedKey] ?: matchedWhOffcut

                    val edgesObj = pObj["edges"] as? JsonObject
                    val rawTop = edgesObj?.bool("top")
                    val rawBottom = edgesObj?.bool("bottom")
                    val rawLeft = edgesObj?.bool("left")
                    val rawRight = edgesObj?.bool("right")

                    val eTop: Boolean
                    val eBottom: Boolean
                    val eLeft: Boolean
                    val eRight: Boolean
                    if (rawTop != null || rawBottom != null || rawLeft != null || rawRight != null) {
                        // طبق قرارداد TabbedSheetsView وب برای نمایش اضلاع روی بوم
                        eTop = if (rotated) (rawTop == true) else (rawLeft == true)
                        eBottom = if (rotated) (rawBottom == true) else (rawRight == true)
                        eLeft = if (rotated) (rawLeft == true) else (rawTop == true)
                        eRight = if (rotated) (rawRight == true) else (rawBottom == true)
                    } else if (matchedRaw != null) {
                        val l1 = hasEdgeBand(matchedRaw.part.edgeL1)
                        val l2 = hasEdgeBand(matchedRaw.part.edgeL2)
                        val w1 = hasEdgeBand(matchedRaw.part.edgeW1)
                        val w2 = hasEdgeBand(matchedRaw.part.edgeW2)
                        eTop = if (rotated) w1 else l1
                        eBottom = if (rotated) w2 else l2
                        eLeft = if (rotated) l1 else w1
                        eRight = if (rotated) l2 else w2
                    } else {
                        eTop = false; eBottom = false; eLeft = false; eRight = false
                    }

                    placedPieces += PlacedSheetPiece(
                        pieceKey = resolvedKey,
                        partId = resolvedPartId,
                        pieceIndex = resolvedPieceIdx,
                        partName = matchedRaw?.part?.partName ?: pName,
                        barcode = matchedRaw?.barcode ?: pBarcode.ifBlank { "${order.code}-${pIdx + 1}" },
                        materialName = matchedRaw?.materialName ?: gMatName,
                        xMm = x,
                        yMm = y,
                        placedWidthMm = pw,
                        placedHeightMm = ph,
                        originalLengthMm = matchedRaw?.lengthMm ?: max(finW, finH),
                        originalWidthMm = matchedRaw?.widthMm ?: min(finW, finH),
                        thicknessMm = matchedRaw?.thicknessMm ?: (pObj.num("thickness") ?: 16.0),
                        rotated = rotated,
                        edgeTop = eTop,
                        edgeBottom = eBottom,
                        edgeLeft = eLeft,
                        edgeRight = eRight,
                        isCnc = (pObj.bool("isCnc") == true) || (matchedRaw?.part?.isCnc == true),
                        currentStationCode = matchedRaw?.currentStationCode ?: "SAW",
                        serverStatus = matchedRaw?.serverStatus ?: "PENDING",
                        serverDisposition = matchedRaw?.serverDisposition,
                        completedStations = matchedRaw?.completedStations.orEmpty(),
                        serverIsCut = matchedRaw?.serverIsCut ?: false,
                        serverPrintCount = matchedRaw?.serverPrintCount ?: 0,
                        incomingOffcutId = incomingOff?.id,
                        incomingOffcutBarcode = incomingOff?.barcode?.takeIf { it.isNotBlank() } ?: offcutBarcode,
                        incomingOffcutShelf = incomingOff?.shelfLocation ?: shelfLoc,
                    )
                }

                if (placedPieces.isEmpty()) return@forEachIndexed

                val sheetThick = placedPieces.firstOrNull()?.thicknessMm ?: (sObj.num("thicknessMm") ?: 16.0)
                val sheetMat = sObj.str("materialName") ?: gMatName

                val offcutsArr = sObj["offcuts"] as? JsonArray ?: JsonArray(emptyList())
                val parsedOffcuts = offcutsArr.mapIndexedNotNull { oIdx, oEl ->
                    val oObj = oEl as? JsonObject ?: return@mapIndexedNotNull null
                    val ow = oObj.num("width") ?: return@mapIndexedNotNull null
                    val oh = oObj.num("height") ?: return@mapIndexedNotNull null
                    if (ow < 80.0 || oh < 80.0) return@mapIndexedNotNull null
                    val usable = isUsableOffcutSize(ow, oh)
                    if (usable) outgoingUsableCount++
                    SheetOffcutRect(
                        offcutKey = "${order.id}:g$gIdx:s$sIdx:off$oIdx:${ow.roundToInt()}x${oh.roundToInt()}",
                        xMm = oObj.num("x") ?: 0.0,
                        yMm = oObj.num("y") ?: 0.0,
                        widthMm = ow,
                        heightMm = oh,
                        isUsable = usable,
                        materialName = sheetMat,
                        thicknessMm = sheetThick,
                    )
                }

                val seqArr = sObj["cuttingSequence"] as? JsonArray ?: JsonArray(emptyList())
                val parsedSeq = seqArr.mapIndexedNotNull { cIdx, cEl ->
                    val cObj = cEl as? JsonObject ?: return@mapIndexedNotNull null
                    val stepNum = cObj.int("stepNumber") ?: (cIdx + 1)
                    val x1 = cObj.num("x1") ?: return@mapIndexedNotNull null
                    val y1 = cObj.num("y1") ?: return@mapIndexedNotNull null
                    val x2 = cObj.num("x2") ?: return@mapIndexedNotNull null
                    val y2 = cObj.num("y2") ?: return@mapIndexedNotNull null
                    val pName = cObj.str("partName")
                    val targetKey = findClosestPieceForCutLine(placedPieces, x1, y1, x2, y2, pName)
                    CuttingStepLine(
                        stepNumber = stepNum,
                        stage = cObj.int("stage") ?: 1,
                        orientation = cObj.str("orientation") ?: if (abs(y1 - y2) < 1.0) "H" else "V",
                        x1Mm = x1,
                        y1Mm = y1,
                        x2Mm = x2,
                        y2Mm = y2,
                        fenceSettingMm = cObj.num("fenceSettingMm") ?: 0.0,
                        cutLengthMm = cObj.num("cutLengthMm") ?: max(abs(x2 - x1), abs(y2 - y1)),
                        partName = pName,
                        targetPieceKey = targetKey,
                    )
                }.ifEmpty {
                    synthesizeCutLinesFromPlacedPieces(placedPieces, sheetW, sheetH, trimMm)
                }

                val usedArea = placedPieces.sumOf { it.placedWidthMm * it.placedHeightMm }
                val sArea = sheetW * sheetH
                totalUsedArea += usedArea
                totalSheetArea += sArea
                val eff = sObj.num("efficiency")?.roundToInt()?.coerceIn(1, 99)
                    ?: ((usedArea / sArea) * 100.0).roundToInt().coerceIn(1, 99)

                val displayNum = builtSheets.size + 1
                val title = if (isOffcutSheet) {
                    "♻ پرتی ${offcutBarcode ?: "انبار"}"
                } else {
                    "ورق $displayNum"
                }

                builtSheets += SmartCutSheet(
                    sheetNumber = displayNum,
                    sheetTitle = title,
                    materialName = sheetMat,
                    thicknessMm = sheetThick,
                    widthMm = sheetW,
                    heightMm = sheetH,
                    trimMm = trimMm,
                    kerfMm = kerfMm,
                    efficiencyPercent = eff,
                    pieces = placedPieces,
                    offcuts = parsedOffcuts,
                    cuttingSequence = parsedSeq,
                    isFromOffcutWarehouse = isOffcutSheet,
                    sourceOffcutId = offcutId,
                    sourceOffcutBarcode = offcutBarcode,
                    shelfLocation = shelfLoc,
                )
            }

            if (builtSheets.isNotEmpty()) {
                builtGroups += SmartCutMaterialGroup(
                    groupKey = "locked_g_$gIdx",
                    materialName = gMatName,
                    thicknessMm = builtSheets.first().thicknessMm,
                    sheets = builtSheets,
                )
            }
        }

        if (builtGroups.isEmpty()) return null

        val overallEff = if (totalSheetArea > 0.0) {
            ((totalUsedArea / totalSheetArea) * 100.0).roundToInt().coerceIn(1, 99)
        } else {
            0
        }

        val incomingSummary = buildIncomingOffcutSummaries(builtGroups, pieceOffcutMatchMap)

        return SmartCutOrderPlan(
            groups = builtGroups,
            totalSheets = builtGroups.sumOf { it.sheets.size },
            totalPieces = builtGroups.sumOf { it.totalPieces },
            overallEfficiencyPercent = overallEff,
            isFromLockedDesignPlan = true,
            incomingWarehouseOffcuts = incomingSummary,
            totalOutgoingUsableOffcuts = outgoingUsableCount,
        )
    }

    private fun matchLockedPartToLivePiece(
        remainingPool: MutableList<RawPieceInstance>,
        allPieces: List<RawPieceInstance>,
        baseId: String,
        pieceIndexHint: Int?,
        barcode: String,
        name: String,
        w: Double,
        h: Double,
    ): RawPieceInstance? {
        // ۱. تطبیق دقیق با شناسه ردیف و شماره نسخه
        if (baseId.isNotBlank() && pieceIndexHint != null) {
            val idx = remainingPool.indexOfFirst { it.part.id == baseId && it.pieceIndex == pieceIndexHint }
            if (idx >= 0) return remainingPool.removeAt(idx)
        }
        // ۲. تطبیق دقیق با بارکد نسخه
        if (barcode.isNotBlank()) {
            val idx = remainingPool.indexOfFirst { it.barcode.equals(barcode, ignoreCase = true) }
            if (idx >= 0) return remainingPool.removeAt(idx)
        }
        // ۳. تطبیق با شناسه ردیف
        if (baseId.isNotBlank()) {
            val idx = remainingPool.indexOfFirst { it.part.id == baseId }
            if (idx >= 0) return remainingPool.removeAt(idx)
        }
        // ۴. تطبیق با نام قطعه و ابعاد تقریبی (±6 میلی‌متر بابت کسر نوار لبه)
        val trimmedName = name.trim()
        val dimIdx = remainingPool.indexOfFirst { cand ->
            cand.part.partName.trim() == trimmedName &&
                ((abs(cand.lengthMm - w) <= 8.0 && abs(cand.widthMm - h) <= 8.0) ||
                    (abs(cand.lengthMm - h) <= 8.0 && abs(cand.widthMm - w) <= 8.0))
        }
        if (dimIdx >= 0) return remainingPool.removeAt(dimIdx)

        val nameIdx = remainingPool.indexOfFirst { it.part.partName.trim() == trimmedName }
        if (nameIdx >= 0) return remainingPool.removeAt(nameIdx)

        return allPieces.firstOrNull { it.part.id == baseId || it.part.partName.trim() == trimmedName }
    }

    // ───────────────────────── ۲. چیدمان گیوتینی محلی (با اولویت ورق‌های انبار پرتی ♻) ─────────────────────────

    private fun buildGuillotinePlan(
        orderId: String,
        rawPieceList: List<RawPieceInstance>,
        availableOffcuts: List<OffcutItemDto>,
        pieceOffcutMatchMap: Map<String, OffcutItemDto>,
    ): SmartCutOrderPlan {
        val grouped = rawPieceList.groupBy { it.materialSig }
        val materialGroups = mutableListOf<SmartCutMaterialGroup>()
        var totalUsedArea = 0.0
        var totalSheetArea = 0.0
        var outgoingUsableCount = 0
        val consumedOffcutIds = mutableSetOf<String>()

        data class StripShelf(
            var y: Double,
            var height: Double,
            var cursorX: Double,
            val piecesInShelf: MutableList<PlacedSheetPiece> = mutableListOf(),
        )

        data class BuildingSheet(
            val sheetW: Double,
            val sheetH: Double,
            val trimMm: Double,
            val isFromOffcut: Boolean = false,
            val sourceOffcut: OffcutItemDto? = null,
            val shelves: MutableList<StripShelf> = mutableListOf(),
            val placed: MutableList<PlacedSheetPiece> = mutableListOf(),
            var usedHeight: Double = 0.0,
        ) {
            val usableW: Double get() = sheetW - 2 * trimMm
            val usableH: Double get() = sheetH - 2 * trimMm
        }

        fun tryPlaceOnSheet(inst: RawPieceInstance, sheet: BuildingSheet, incomingOff: OffcutItemDto?): Boolean {
            val usableW = sheet.usableW
            val usableH = sheet.usableH
            var w = inst.lengthMm
            var h = inst.widthMm
            var rotated = false

            if ((w > usableW || h > usableH)) {
                if (inst.allowRotation && h <= usableW && w <= usableH) {
                    w = inst.widthMm
                    h = inst.lengthMm
                    rotated = true
                } else {
                    return false
                }
            } else if (inst.allowRotation && w < h && h <= usableW && w <= usableH) {
                w = inst.widthMm
                h = inst.lengthMm
                rotated = true
            }

            // ۱. تلاش در نوارهای افقی موجود
            for (shelf in sheet.shelves) {
                val remainX = usableW - shelf.cursorX
                if (w <= remainX && h <= shelf.height) {
                    val px = sheet.trimMm + shelf.cursorX
                    val py = sheet.trimMm + shelf.y
                    shelf.cursorX += w + DEFAULT_KERF_MM
                    val piece = createPlacedPiece(inst, px, py, w, h, rotated, incomingOff ?: sheet.sourceOffcut)
                    shelf.piecesInShelf += piece
                    sheet.placed += piece
                    return true
                }
                if (inst.allowRotation && h <= remainX && w <= shelf.height) {
                    val px = sheet.trimMm + shelf.cursorX
                    val py = sheet.trimMm + shelf.y
                    shelf.cursorX += h + DEFAULT_KERF_MM
                    val piece = createPlacedPiece(inst, px, py, h, w, !rotated, incomingOff ?: sheet.sourceOffcut)
                    shelf.piecesInShelf += piece
                    sheet.placed += piece
                    return true
                }
            }

            // ۲. باز کردن نوار افقی جدید روی همین ورق
            val nextY = if (sheet.shelves.isEmpty()) 0.0 else sheet.usedHeight + DEFAULT_KERF_MM
            if (nextY + h <= usableH && w <= usableW) {
                val newShelf = StripShelf(y = nextY, height = h, cursorX = w + DEFAULT_KERF_MM)
                val piece = createPlacedPiece(
                    inst = inst,
                    x = sheet.trimMm,
                    y = sheet.trimMm + nextY,
                    pw = w,
                    ph = h,
                    rotated = rotated,
                    incomingOffcut = incomingOff ?: sheet.sourceOffcut,
                )
                newShelf.piecesInShelf += piece
                sheet.shelves += newShelf
                sheet.usedHeight = nextY + h
                sheet.placed += piece
                return true
            }
            return false
        }

        for ((gKey, groupPieces) in grouped) {
            val sample = groupPieces.first()
            val maxPieceL = groupPieces.maxOf { max(it.lengthMm, it.widthMm) }
            val maxPieceW = groupPieces.maxOf { min(it.lengthMm, it.widthMm) }

            val stdSheetW = when {
                maxPieceL + 2 * DEFAULT_TRIM_MM <= DEFAULT_SHEET_WIDTH_MM -> DEFAULT_SHEET_WIDTH_MM
                maxPieceL + 2 * DEFAULT_TRIM_MM <= 3660.0 -> 3660.0
                else -> maxPieceL + 2 * DEFAULT_TRIM_MM + 40.0
            }
            val stdSheetH = when {
                maxPieceW + 2 * DEFAULT_TRIM_MM <= DEFAULT_SHEET_HEIGHT_MM -> DEFAULT_SHEET_HEIGHT_MM
                else -> maxPieceW + 2 * DEFAULT_TRIM_MM + 40.0
            }

            // پیش‌بارگذاری پرتی‌های سازگار انبار پرتی به عنوان اولین ورق‌های گرافیکی (♻)
            val matchingOffcuts = availableOffcuts
                .filter { it.id !in consumedOffcutIds && materialsCompatible(sample, it) }
                .sortedBy { it.lengthMm * it.widthMm }

            val offcutCandidateSheets = matchingOffcuts.map { off ->
                BuildingSheet(
                    sheetW = max(off.lengthMm, off.widthMm).coerceAtLeast(120.0),
                    sheetH = min(off.lengthMm, off.widthMm).coerceAtLeast(120.0),
                    trimMm = 0.0,
                    isFromOffcut = true,
                    sourceOffcut = off,
                )
            }

            val standardSheets = mutableListOf<BuildingSheet>()

            val sorted = groupPieces.sortedWith(
                compareByDescending<RawPieceInstance> { max(it.lengthMm, it.widthMm) }
                    .thenByDescending { it.lengthMm * it.widthMm }
                    .thenBy { it.part.id }
                    .thenBy { it.pieceIndex },
            )

            for (inst in sorted) {
                val pKey = pieceKey(inst.part.id, inst.pieceIndex)
                val hintedOff = pieceOffcutMatchMap[pKey]
                val normCur = WorkshopCollaborationRepository.normalizeCode(inst.currentStationCode)
                val alreadyPastSaw = inst.completedStations.any {
                    WorkshopCollaborationRepository.normalizeCode(it) == "SAW"
                } || (normCur.isNotBlank() && normCur != "SAW")

                var placedDone = false

                // الف) ابتدا تلاش برای چیدمان روی ورق‌های پرتی موجود در انبار (برای قطعاتی که هنوز برش نخورده‌اند)
                if (!alreadyPastSaw) {
                    for (offSheet in offcutCandidateSheets) {
                        if (tryPlaceOnSheet(inst, offSheet, offSheet.sourceOffcut)) {
                            offSheet.sourceOffcut?.id?.let { consumedOffcutIds += it }
                            placedDone = true
                            break
                        }
                    }
                }

                // ب) در صورت جا نشدن روی پرتی انبار، چیدمان روی ورق‌های استاندارد
                if (!placedDone) {
                    for (stdSheet in standardSheets) {
                        if (tryPlaceOnSheet(inst, stdSheet, hintedOff)) {
                            placedDone = true
                            break
                        }
                    }
                }

                if (!placedDone) {
                    val newSheet = BuildingSheet(
                        sheetW = stdSheetW,
                        sheetH = stdSheetH,
                        trimMm = DEFAULT_TRIM_MM,
                        isFromOffcut = false,
                    )
                    // اگر قطعه بزرگ‌تر از ورق استاندارد بود با coerce جا می‌دهیم تا هرگز حذف نشود
                    if (!tryPlaceOnSheet(inst, newSheet, hintedOff)) {
                        val cw = inst.lengthMm.coerceAtMost(newSheet.usableW)
                        val ch = inst.widthMm.coerceAtMost(newSheet.usableH)
                        val shelf = StripShelf(y = 0.0, height = ch, cursorX = cw + DEFAULT_KERF_MM)
                        val piece = createPlacedPiece(inst, newSheet.trimMm, newSheet.trimMm, cw, ch, false, hintedOff)
                        shelf.piecesInShelf += piece
                        newSheet.shelves += shelf
                        newSheet.usedHeight = ch
                        newSheet.placed += piece
                    }
                    standardSheets += newSheet
                }
            }

            // فقط ورق‌های پرتی که حداقل یک قطعه رویشان نشسته + ورق‌های استاندارد
            val finalBuildingSheets = offcutCandidateSheets.filter { it.placed.isNotEmpty() } + standardSheets

            val builtSheets = finalBuildingSheets.mapIndexed { idx, bs ->
                val usedArea = bs.placed.sumOf { it.placedWidthMm * it.placedHeightMm }
                val sArea = bs.sheetW * bs.sheetH
                totalUsedArea += usedArea
                totalSheetArea += sArea
                val eff = ((usedArea / sArea) * 100.0).roundToInt().coerceIn(1, 99)

                val offcuts = mutableListOf<SheetOffcutRect>()
                val cutLines = mutableListOf<CuttingStepLine>()
                var stepCounter = 1

                // مرحله ۱: برش‌های افقی گیوتینی (جداسازی نوارهای افقی)
                for (shelf in bs.shelves) {
                    val cutY = bs.trimMm + shelf.y + shelf.height
                    if (cutY < bs.sheetH - bs.trimMm - 1.0) {
                        val firstPiece = shelf.piecesInShelf.firstOrNull()
                        cutLines += CuttingStepLine(
                            stepNumber = stepCounter++,
                            stage = 1,
                            orientation = "H",
                            x1Mm = bs.trimMm,
                            y1Mm = cutY,
                            x2Mm = bs.sheetW - bs.trimMm,
                            y2Mm = cutY,
                            fenceSettingMm = shelf.height,
                            cutLengthMm = bs.usableW,
                            partName = firstPiece?.partName,
                            targetPieceKey = firstPiece?.pieceKey,
                        )
                    }

                    // پرتی انتهای سمت راست هر نوار افقی
                    val remW = (bs.usableW - shelf.cursorX).coerceAtLeast(0.0)
                    if (remW >= 120.0 && shelf.height >= 120.0) {
                        val usable = isUsableOffcutSize(remW, shelf.height)
                        if (usable) outgoingUsableCount++
                        offcuts += SheetOffcutRect(
                            offcutKey = "$orderId:$gKey:s$idx:row_${shelf.y.roundToInt()}:${remW.roundToInt()}x${shelf.height.roundToInt()}",
                            xMm = bs.trimMm + shelf.cursorX,
                            yMm = bs.trimMm + shelf.y,
                            widthMm = remW,
                            heightMm = shelf.height,
                            isUsable = usable,
                            materialName = sample.materialName,
                            thicknessMm = sample.thicknessMm,
                        )
                    }
                }

                // مرحله ۲: برش‌های عمودی تفکیک قطعات داخل هر نوار
                for (shelf in bs.shelves) {
                    val topY = bs.trimMm + shelf.y
                    val botY = topY + shelf.height
                    for (piece in shelf.piecesInShelf) {
                        val cutX = piece.xMm + piece.placedWidthMm
                        if (cutX < bs.sheetW - bs.trimMm - 1.0) {
                            cutLines += CuttingStepLine(
                                stepNumber = stepCounter++,
                                stage = 2,
                                orientation = "V",
                                x1Mm = cutX,
                                y1Mm = topY,
                                x2Mm = cutX,
                                y2Mm = botY,
                                fenceSettingMm = piece.placedWidthMm,
                                cutLengthMm = shelf.height,
                                partName = piece.partName,
                                targetPieceKey = piece.pieceKey,
                            )
                        }
                    }
                }

                // پرتی پایین کل ورق
                val bottomRemH = (bs.usableH - bs.usedHeight - DEFAULT_KERF_MM).coerceAtLeast(0.0)
                if (bottomRemH >= 120.0) {
                    val usable = isUsableOffcutSize(bs.usableW, bottomRemH)
                    if (usable) outgoingUsableCount++
                    offcuts += SheetOffcutRect(
                        offcutKey = "$orderId:$gKey:s$idx:bottom:${bs.usableW.roundToInt()}x${bottomRemH.roundToInt()}",
                        xMm = bs.trimMm,
                        yMm = bs.trimMm + bs.usedHeight + DEFAULT_KERF_MM,
                        widthMm = bs.usableW,
                        heightMm = bottomRemH,
                        isUsable = usable,
                        materialName = sample.materialName,
                        thicknessMm = sample.thicknessMm,
                    )
                }

                val sheetNum = idx + 1
                val sheetTitle = if (bs.isFromOffcut) {
                    "♻ پرتی ${bs.sourceOffcut?.barcode?.ifBlank { "انبار" } ?: "انبار"}"
                } else {
                    "ورق $sheetNum"
                }

                SmartCutSheet(
                    sheetNumber = sheetNum,
                    sheetTitle = sheetTitle,
                    materialName = sample.materialName,
                    thicknessMm = sample.thicknessMm,
                    widthMm = bs.sheetW,
                    heightMm = bs.sheetH,
                    trimMm = bs.trimMm,
                    kerfMm = DEFAULT_KERF_MM,
                    efficiencyPercent = eff,
                    pieces = bs.placed,
                    offcuts = offcuts,
                    cuttingSequence = cutLines,
                    isFromOffcutWarehouse = bs.isFromOffcut,
                    sourceOffcutId = bs.sourceOffcut?.id,
                    sourceOffcutBarcode = bs.sourceOffcut?.barcode,
                    shelfLocation = bs.sourceOffcut?.shelfLocation,
                )
            }

            materialGroups += SmartCutMaterialGroup(
                groupKey = gKey,
                materialName = sample.materialName,
                thicknessMm = sample.thicknessMm,
                sheets = builtSheets,
            )
        }

        val overallEff = if (totalSheetArea > 0.0) {
            ((totalUsedArea / totalSheetArea) * 100.0).roundToInt().coerceIn(0, 99)
        } else {
            0
        }

        val incomingSummary = buildIncomingOffcutSummaries(materialGroups, pieceOffcutMatchMap)

        return SmartCutOrderPlan(
            groups = materialGroups,
            totalSheets = materialGroups.sumOf { it.sheets.size },
            totalPieces = materialGroups.sumOf { it.totalPieces },
            overallEfficiencyPercent = overallEff,
            isFromLockedDesignPlan = false,
            incomingWarehouseOffcuts = incomingSummary,
            totalOutgoingUsableOffcuts = outgoingUsableCount,
        )
    }

    private fun buildIncomingOffcutSummaries(
        groups: List<SmartCutMaterialGroup>,
        pieceOffcutMatchMap: Map<String, OffcutItemDto>,
    ): List<MatchedIncomingOffcut> {
        data class MutableMatch(
            val offcut: OffcutItemDto,
            val keys: MutableList<String> = mutableListOf(),
            val labels: MutableList<String> = mutableListOf(),
            var groupIdx: Int? = null,
            var sheetIdx: Int? = null,
        )

        val byOffcutId = LinkedHashMap<String, MutableMatch>()

        groups.forEachIndexed { gIdx, g ->
            g.sheets.forEachIndexed { sIdx, s ->
                if (s.isFromOffcutWarehouse && !s.sourceOffcutId.isNullOrBlank()) {
                    val offDto = pieceOffcutMatchMap.values.firstOrNull { it.id == s.sourceOffcutId }
                        ?: OffcutItemDto(
                            id = s.sourceOffcutId,
                            barcode = s.sourceOffcutBarcode.orEmpty(),
                            materialType = s.materialName,
                            thicknessMm = s.thicknessMm,
                            lengthMm = s.widthMm,
                            widthMm = s.heightMm,
                            shelfLocation = s.shelfLocation,
                        )
                    val entry = byOffcutId.getOrPut(s.sourceOffcutId) { MutableMatch(offDto) }
                    entry.groupIdx = gIdx
                    entry.sheetIdx = sIdx
                    s.pieces.forEach { p ->
                        if (p.pieceKey !in entry.keys) {
                            entry.keys += p.pieceKey
                            entry.labels += "${p.partName} (#${p.pieceIndex})"
                        }
                    }
                }
                s.pieces.forEach { p ->
                    val offId = p.incomingOffcutId
                    val offDto = if (!offId.isNullOrBlank()) {
                        pieceOffcutMatchMap[p.pieceKey] ?: OffcutItemDto(
                            id = offId,
                            barcode = p.incomingOffcutBarcode.orEmpty(),
                            materialType = p.materialName,
                            thicknessMm = p.thicknessMm,
                            shelfLocation = p.incomingOffcutShelf,
                        )
                    } else {
                        pieceOffcutMatchMap[p.pieceKey]
                    }
                    if (offDto != null && offDto.id.isNotBlank()) {
                        val entry = byOffcutId.getOrPut(offDto.id) { MutableMatch(offDto) }
                        if (entry.groupIdx == null) {
                            entry.groupIdx = gIdx
                            entry.sheetIdx = sIdx
                        }
                        if (p.pieceKey !in entry.keys) {
                            entry.keys += p.pieceKey
                            entry.labels += "${p.partName} (#${p.pieceIndex})"
                        }
                    }
                }
            }
        }

        return byOffcutId.values.map {
            MatchedIncomingOffcut(
                offcut = it.offcut,
                matchedPieceKeys = it.keys,
                matchedPieceLabels = it.labels,
                targetGroupIndex = it.groupIdx,
                targetSheetIndex = it.sheetIdx,
            )
        }
    }

    private fun findClosestPieceForCutLine(
        pieces: List<PlacedSheetPiece>,
        x1: Double,
        y1: Double,
        x2: Double,
        y2: Double,
        partName: String?,
    ): String? {
        if (!partName.isNullOrBlank()) {
            val byName = pieces.firstOrNull { it.partName.trim() == partName.trim() }
            if (byName != null) return byName.pieceKey
        }
        val isHorizontal = abs(y1 - y2) < 2.0
        return if (isHorizontal) {
            pieces.minByOrNull { abs((it.yMm + it.placedHeightMm) - y1) }?.pieceKey
        } else {
            pieces.minByOrNull { abs((it.xMm + it.placedWidthMm) - x1) }?.pieceKey
        }
    }

    private fun synthesizeCutLinesFromPlacedPieces(
        pieces: List<PlacedSheetPiece>,
        sheetW: Double,
        sheetH: Double,
        trimMm: Double,
    ): List<CuttingStepLine> {
        if (pieces.isEmpty()) return emptyList()
        val lines = mutableListOf<CuttingStepLine>()
        var step = 1
        val sortedByY = pieces.sortedWith(compareBy<PlacedSheetPiece> { it.yMm }.thenBy { it.xMm })
        val distinctRowBottoms = mutableListOf<Pair<Double, PlacedSheetPiece>>()
        for (p in sortedByY) {
            val bot = p.yMm + p.placedHeightMm
            if (bot < sheetH - trimMm - 2.0 && distinctRowBottoms.none { abs(it.first - bot) < 6.0 }) {
                distinctRowBottoms += bot to p
            }
        }
        for ((botY, p) in distinctRowBottoms) {
            lines += CuttingStepLine(
                stepNumber = step++,
                stage = 1,
                orientation = "H",
                x1Mm = trimMm,
                y1Mm = botY,
                x2Mm = sheetW - trimMm,
                y2Mm = botY,
                fenceSettingMm = p.placedHeightMm,
                cutLengthMm = (sheetW - 2 * trimMm).coerceAtLeast(100.0),
                partName = p.partName,
                targetPieceKey = p.pieceKey,
            )
        }
        for (p in sortedByY) {
            val rightX = p.xMm + p.placedWidthMm
            if (rightX < sheetW - trimMm - 2.0) {
                lines += CuttingStepLine(
                    stepNumber = step++,
                    stage = 2,
                    orientation = "V",
                    x1Mm = rightX,
                    y1Mm = p.yMm,
                    x2Mm = rightX,
                    y2Mm = p.yMm + p.placedHeightMm,
                    fenceSettingMm = p.placedWidthMm,
                    cutLengthMm = p.placedHeightMm,
                    partName = p.partName,
                    targetPieceKey = p.pieceKey,
                )
            }
        }
        return lines
    }

    private fun hasEdgeBand(raw: String?): Boolean {
        val clean = raw?.trim().orEmpty()
        if (clean.isEmpty()) return false
        return clean !in listOf("بدون نوار", "NONE", "0", "-", "ندارد", "false")
    }

    private data class RawPieceInstance(
        val part: StationPartDto,
        val pieceIndex: Int,
        val barcode: String,
        val lengthMm: Double,
        val widthMm: Double,
        val thicknessMm: Double,
        val materialName: String,
        val materialSig: String,
        val allowRotation: Boolean,
        val currentStationCode: String,
        val serverStatus: String,
        val serverDisposition: String?,
        val completedStations: List<String>,
        val serverIsCut: Boolean,
        val serverPrintCount: Int,
    )

    private fun createPlacedPiece(
        inst: RawPieceInstance,
        x: Double,
        y: Double,
        pw: Double,
        ph: Double,
        rotated: Boolean,
        incomingOffcut: OffcutItemDto?,
    ): PlacedSheetPiece {
        val part = inst.part
        val eL1 = hasEdgeBand(part.edgeL1)
        val eL2 = hasEdgeBand(part.edgeL2)
        val eW1 = hasEdgeBand(part.edgeW1)
        val eW2 = hasEdgeBand(part.edgeW2)
        return PlacedSheetPiece(
            pieceKey = pieceKey(part.id, inst.pieceIndex),
            partId = part.id,
            pieceIndex = inst.pieceIndex,
            partName = part.partName,
            barcode = inst.barcode,
            materialName = inst.materialName,
            xMm = x,
            yMm = y,
            placedWidthMm = pw,
            placedHeightMm = ph,
            originalLengthMm = inst.lengthMm,
            originalWidthMm = inst.widthMm,
            thicknessMm = inst.thicknessMm,
            rotated = rotated,
            edgeTop = if (rotated) eW1 else eL1,
            edgeBottom = if (rotated) eW2 else eL2,
            edgeLeft = if (rotated) eL1 else eW1,
            edgeRight = if (rotated) eL2 else eW2,
            isCnc = part.isCnc || part.partName.contains("درب") || part.partName.contains("CNC", ignoreCase = true),
            currentStationCode = inst.currentStationCode,
            serverStatus = inst.serverStatus,
            serverDisposition = inst.serverDisposition,
            completedStations = inst.completedStations,
            serverIsCut = inst.serverIsCut,
            serverPrintCount = inst.serverPrintCount,
            incomingOffcutId = incomingOffcut?.id,
            incomingOffcutBarcode = incomingOffcut?.barcode,
            incomingOffcutShelf = incomingOffcut?.shelfLocation,
        )
    }

    // JSON helpers
    private fun JsonObject.str(key: String): String? =
        (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf { it.isNotBlank() }
            ?: (this[key] as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() && it != "null" }

    private fun JsonObject.num(key: String): Double? =
        (this[key] as? JsonPrimitive)?.doubleOrNull

    private fun JsonObject.int(key: String): Int? =
        (this[key] as? JsonPrimitive)?.intOrNull

    private fun JsonObject.bool(key: String): Boolean? =
        (this[key] as? JsonPrimitive)?.booleanOrNull
}
