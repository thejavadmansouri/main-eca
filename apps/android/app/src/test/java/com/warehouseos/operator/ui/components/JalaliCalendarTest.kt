package com.warehouseos.operator.ui.components

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class JalaliCalendarTest {

    @Test
    fun `converts Nowruz 1405 back and forth accurately`() {
        val jalali = JalaliDate(1405, 1, 1)
        val greg = jalali.toLocalDate()
        assertEquals(LocalDate.of(2026, 3, 21), greg)

        val roundTrip = JalaliCalendar.fromLocalDate(greg)
        assertEquals(jalali, roundTrip)
        assertEquals("2026-03-21T00:00:00.000Z", jalali.toIsoUtc())
    }

    @Test
    fun `inclusiveDaysBetween returns 1 for same day and null for reversed range`() {
        val d1 = JalaliDate(1405, 9, 18)
        val d2 = d1.plusDays(2)
        assertEquals(1, JalaliCalendar.inclusiveDaysBetween(d1, d1))
        assertEquals(3, JalaliCalendar.inclusiveDaysBetween(d1, d2))
        assertNull(JalaliCalendar.inclusiveDaysBetween(d2, d1))
    }
}
