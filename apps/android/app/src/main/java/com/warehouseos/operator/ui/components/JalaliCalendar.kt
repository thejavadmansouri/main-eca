package com.warehouseos.operator.ui.components

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.Locale

data class JalaliDate(
    val year: Int,
    val month: Int,
    val day: Int,
) : Comparable<JalaliDate> {
    override fun compareTo(other: JalaliDate): Int {
        if (year != other.year) return year.compareTo(other.year)
        if (month != other.month) return month.compareTo(other.month)
        return day.compareTo(other.day)
    }

    fun formatFa(): String =
        "${faNum(year)}/${faNum(month.toString().padStart(2, '0'))}/${faNum(day.toString().padStart(2, '0'))}"

    fun formatFaLong(): String =
        "${faNum(day)} ${JalaliCalendar.monthName(month)} ${faNum(year)}"

    fun toLocalDate(): LocalDate = JalaliCalendar.jalaliToGregorian(year, month, day)

    fun toIsoUtc(): String {
        val g = toLocalDate()
        return String.format(Locale.US, "%04d-%02d-%02dT00:00:00.000Z", g.year, g.monthValue, g.dayOfMonth)
    }

    fun plusDays(days: Long): JalaliDate =
        JalaliCalendar.fromLocalDate(toLocalDate().plusDays(days))
}

object JalaliCalendar {

    val MONTH_NAMES = listOf(
        "فروردین",
        "اردیبهشت",
        "خرداد",
        "تیر",
        "مرداد",
        "شهریور",
        "مهر",
        "آبان",
        "آذر",
        "دی",
        "بهمن",
        "اسفند",
    )

    fun monthName(month: Int): String =
        MONTH_NAMES.getOrElse((month - 1).coerceIn(0, 11)) { "" }

    fun today(): JalaliDate = fromLocalDate(LocalDate.now())

    fun fromLocalDate(date: LocalDate): JalaliDate =
        gregorianToJalali(date.year, date.monthValue, date.dayOfMonth)

    fun fromIsoOrNull(iso: String?): JalaliDate? {
        if (iso.isNullOrBlank()) return null
        return runCatching {
            val clean = iso.trim()
            val localDate = if (clean.length >= 10 && clean[4] == '-' && clean[7] == '-') {
                LocalDate.parse(clean.substring(0, 10))
            } else {
                Instant.parse(clean).atZone(ZoneOffset.UTC).toLocalDate()
            }
            fromLocalDate(localDate)
        }.getOrNull()
    }

    fun formatIsoFa(iso: String?): String =
        fromIsoOrNull(iso)?.formatFa() ?: iso.orEmpty()

    fun inclusiveDaysBetween(start: JalaliDate, end: JalaliDate): Int? {
        val gStart = start.toLocalDate()
        val gEnd = end.toLocalDate()
        if (gEnd.isBefore(gStart)) return null
        return (ChronoUnit.DAYS.between(gStart, gEnd) + 1L).toInt()
    }

    fun isLeapJalaliYear(jy: Int): Boolean {
        val r = jalCalRemainder(jy)
        return r == 0
    }

    fun daysInMonth(jy: Int, jm: Int): Int = when {
        jm in 1..6 -> 31
        jm in 7..11 -> 30
        jm == 12 -> if (isLeapJalaliYear(jy)) 30 else 29
        else -> 30
    }

    /** تبدیل میلادی به شمسی (الگوریتم استاندارد کاظم‌زاده / Jalaali). */
    fun gregorianToJalali(gyInput: Int, gm: Int, gd: Int): JalaliDate {
        val gDaysInMonth = intArrayOf(0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334)
        val gy2 = if (gm > 2) gyInput + 1 else gyInput
        var days = 355666 + (365 * gyInput) +
            ((gy2 + 3) / 4) - ((gy2 + 99) / 100) + ((gy2 + 399) / 400) +
            gd + gDaysInMonth[(gm - 1).coerceIn(0, 11)]
        var jy = -1595 + (33 * (days / 12053))
        days %= 12053
        jy += 4 * (days / 1461)
        days %= 1461
        if (days > 365) {
            jy += (days - 1) / 365
            days = (days - 1) % 365
        }
        val jm: Int
        val jd: Int
        if (days < 186) {
            jm = 1 + (days / 31)
            jd = 1 + (days % 31)
        } else {
            jm = 7 + ((days - 186) / 30)
            jd = 1 + ((days - 186) % 30)
        }
        return JalaliDate(jy, jm, jd)
    }

    /** تبدیل شمسی به میلادی. */
    fun jalaliToGregorian(jyInput: Int, jm: Int, jd: Int): LocalDate {
        val jy = jyInput + 1595
        var days = -355668 + (365 * jy) + ((jy / 33) * 8) + (((jy % 33) + 3) / 4) + jd +
            if (jm < 7) (jm - 1) * 31 else ((jm - 7) * 30) + 186
        var gy = 400 * (days / 146097)
        days %= 146097
        if (days > 36524) {
            days--
            gy += 100 * (days / 36524)
            days %= 36524
            if (days >= 365) days++
        }
        gy += 4 * (days / 1461)
        days %= 1461
        if (days > 365) {
            gy += (days - 1) / 365
            days = (days - 1) % 365
        }
        var gd = days + 1
        val isLeapG = (gy % 4 == 0 && gy % 100 != 0) || (gy % 400 == 0)
        val salA = intArrayOf(0, 31, if (isLeapG) 29 else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
        var gm = 1
        while (gm <= 12 && gd > salA[gm]) {
            gd -= salA[gm]
            gm++
        }
        return LocalDate.of(gy, gm.coerceIn(1, 12), gd.coerceIn(1, 31))
    }

    private fun jalCalRemainder(jy: Int): Int {
        val g = jalaliToGregorian(jy, 12, 30)
        val back = gregorianToJalali(g.year, g.monthValue, g.dayOfMonth)
        return if (back.year == jy && back.month == 12 && back.day == 30) 0 else 1
    }
}
