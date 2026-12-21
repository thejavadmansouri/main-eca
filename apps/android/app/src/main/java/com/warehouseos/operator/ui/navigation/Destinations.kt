package com.warehouseos.operator.ui.navigation

import android.net.Uri

/** Prefill carried from voice/search into the new-product request form. */
data class NewProductPrefill(
    /** بارکد قفسه — جای فیزیکیِ ثبت. */
    val barcode: String,
    val name: String = "",
    val brand: String = "",
    val vehicle: String = "",
    val qty: Int = 1,
    val unit: String = "",
    val voice: String = "",
    /**
     * بارکد روی خودِ جعبه، اگر اسکن شده و به هیچ کالایی وصل نبوده.
     *
     * جدا از [barcode] است و باید جدا بماند: یکی محل است و دیگری خودِ کالا.
     * بدون این، بارکدِ اسکن‌شده همین‌جا گم می‌شد و همان جعبه دفعه‌ی بعد باز
     * ناشناس بود.
     */
    val productBarcode: String = "",
)

/**
 * Type-safe route keys for the operator app navigation graph.
 * String routes keep the navigation dependency-light; can migrate to
 * Navigation's typed routes later without touching call sites much.
 */
object Routes {
    const val STARTUP = "startup"
    const val LOGIN = "login"
    const val SHIFT_HOME = "shift_home"
    const val SCAN = "scan"
    const val COUNT = "count"
    const val LOCATE = "locate"
    const val MY_WORK = "my_work"
    const val WORK_TASKS = "work_tasks"
    const val SHIFT_CHECKLISTS = "shift_checklists"
    const val SETTINGS = "settings"
    const val LINK_BARCODE = "link_barcode"

    // ابزار و دستگاه‌های کارگاه — کنتور کارکرد، تیزکاری و اسکن برچسب QR ابزار.
    const val TOOLS = "tools"

    // دستگاه‌ها و سرویس دوره‌ای — روغن‌کاری، بازدید، چک‌لیست سرویس و اسکن برچسب دستگاه.
    const val MACHINES = "machines"

    // ایستگاه تولید کارگاه و مشارکت همکار — صف سفارش‌ها، پیوستن کمک‌کار، درصد سهم و تحویل قطعه.
    const val WORKSHOP_STATION = "workshop_station"

    // ایستگاه رنگ، ترازوی دیجیتال شبکه و انبار رنگ — فرمول ترکیب، وزن‌کشی دقیق و کسر گرم از انبار.
    const val PAINT_STATION = "paint_station"

    // انبار رول روکش / ممبران وکیوم، نقشه چیدمان روی عرض رول و کسر متراژ مصرف.
    const val VENEER_STATION = "veneer_station"

    // امور پرسنلی — درخواست مرخصی و مشاهده کاردکس مانده مرخصی.
    const val LEAVE_REQUESTS = "leave_requests"

    // امور پرسنلی — درخواست مساعده حقوق و پیگیری وضعیت پرداخت.
    const val ADVANCE_REQUESTS = "advance_requests"

    // مرکز کنترل یکپارچه مدیریت — رسیدگی به ارجاعات کیفی قطعات، مرخصی‌ها و مساعده‌ها.
    const val CONTROL_CENTER = "control_center"

    // پیام‌رسان سازمانی (فاز ۳)، مرکز اعلان‌ها و کارتابل اداری/دبیرخانه (فاز ۵)
    const val CHAT_LIST = "chat_list"
    const val CHAT_THREAD = "chat_thread"
    const val NOTIFICATIONS = "notifications"
    const val OFFICE_KARTABL = "office_kartabl"
    const val ARG_CHAT_KIND = "kind"
    const val ARG_CHAT_TARGET = "target"
    const val ARG_CHAT_TITLE = "title"
    const val ARG_CHAT_MESSAGE_ID = "messageId"
    const val CHAT_THREAD_ROUTE =
        "$CHAT_THREAD/{$ARG_CHAT_KIND}/{$ARG_CHAT_TARGET}?$ARG_CHAT_TITLE={$ARG_CHAT_TITLE}&$ARG_CHAT_MESSAGE_ID={$ARG_CHAT_MESSAGE_ID}"

    fun chatChannel(
        channelId: String,
        title: String = channelId,
        highlightMessageId: String? = null,
    ): String = "$CHAT_THREAD/channel/${Uri.encode(channelId)}" +
        "?$ARG_CHAT_TITLE=${Uri.encode(title)}" +
        "&$ARG_CHAT_MESSAGE_ID=${Uri.encode(highlightMessageId.orEmpty())}"

    fun chatDirect(
        userId: String,
        title: String = "گفتگوی مستقیم",
        highlightMessageId: String? = null,
    ): String = "$CHAT_THREAD/direct/${Uri.encode(userId)}" +
        "?$ARG_CHAT_TITLE=${Uri.encode(title)}" +
        "&$ARG_CHAT_MESSAGE_ID=${Uri.encode(highlightMessageId.orEmpty())}"

    // انتقال بین قفسه — جابه‌جایی موجودی با اسکن مبدأ و مقصد.
    const val TRANSFER = "transfer"

    // Barcode path argument — used by the voice entry screen.
    const val ARG_BARCODE = "barcode"

    // Gate in front of stock-in: forwards to SCAN when the offline catalog is on
    // the phone, otherwise downloads it first. The worker is never asked.
    const val CATALOG_SETUP = "catalog_setup"

    // Voice entry receives the scanned barcode as a path argument (Epic 5 → 6).
    const val VOICE_ENTRY = "voice_entry"
    const val VOICE_ENTRY_ROUTE = "$VOICE_ENTRY/{$ARG_BARCODE}"

    fun voiceEntry(barcode: String): String = "$VOICE_ENTRY/${Uri.encode(barcode)}"

    // New-product request. Optional prefill args come from the voice parse / search.
    const val NEW_PRODUCT = "new_product"
    const val ARG_NAME = "name"
    const val ARG_BRAND = "brand"
    const val ARG_VEHICLE = "vehicle"
    const val ARG_QTY = "qty"
    const val ARG_UNIT = "unit"
    const val ARG_VOICE = "voice"
    const val ARG_PRODUCT_BARCODE = "productBarcode"
    const val NEW_PRODUCT_ROUTE =
        "$NEW_PRODUCT?$ARG_BARCODE={$ARG_BARCODE}&$ARG_NAME={$ARG_NAME}&$ARG_BRAND={$ARG_BRAND}&$ARG_VEHICLE={$ARG_VEHICLE}&$ARG_QTY={$ARG_QTY}&$ARG_UNIT={$ARG_UNIT}&$ARG_VOICE={$ARG_VOICE}&$ARG_PRODUCT_BARCODE={$ARG_PRODUCT_BARCODE}"

    fun newProduct(
        barcode: String,
        name: String = "",
        brand: String = "",
        vehicle: String = "",
        qty: Int = 1,
        unit: String = "",
        voice: String = "",
        productBarcode: String = "",
    ): String = "$NEW_PRODUCT?$ARG_BARCODE=${Uri.encode(barcode)}" +
        "&$ARG_NAME=${Uri.encode(name)}" +
        "&$ARG_BRAND=${Uri.encode(brand)}" +
        "&$ARG_VEHICLE=${Uri.encode(vehicle)}" +
        "&$ARG_QTY=$qty" +
        "&$ARG_UNIT=${Uri.encode(unit)}" +
        "&$ARG_VOICE=${Uri.encode(voice)}" +
        "&$ARG_PRODUCT_BARCODE=${Uri.encode(productBarcode)}"
}
