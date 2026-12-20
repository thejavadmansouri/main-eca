package com.warehouseos.operator.ui.screens.chat

import org.junit.Assert.assertEquals
import org.junit.Test

class ChatThreadTimeFormatTest {
    @Test
    fun `formats UTC ISO timestamp into Asia Tehran HH_mm Persian digits`() {
        assertEquals("۱۳:۳۰", formatIsoTimeFa("2026-06-15T10:00:00Z"))
        assertEquals("۰۳:۳۰", formatIsoTimeFa("2026-06-15T00:00:00Z"))
    }

    @Test
    fun `handles null and blank strings cleanly`() {
        assertEquals("", formatIsoTimeFa(null))
        assertEquals("", formatIsoTimeFa("  "))
    }
}
