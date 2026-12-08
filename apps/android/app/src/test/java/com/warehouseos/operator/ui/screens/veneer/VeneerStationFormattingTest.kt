package com.warehouseos.operator.ui.screens.veneer

import org.junit.Assert.assertEquals
import org.junit.Test

class VeneerStationFormattingTest {

    @Test
    fun `formatMeters formats millimeter lengths accurately in meters`() {
        assertEquals("0.00", VeneerStationViewModel.formatMeters(0.0))
        assertEquals("1.57", VeneerStationViewModel.formatMeters(1570.0))
        assertEquals("50.00", VeneerStationViewModel.formatMeters(50000.0))
    }
}
