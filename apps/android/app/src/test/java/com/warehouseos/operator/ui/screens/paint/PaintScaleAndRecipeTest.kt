package com.warehouseos.operator.ui.screens.paint

import com.warehouseos.operator.data.scale.NetworkScaleClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PaintScaleAndRecipeTest {

    @Test
    fun `parseScaleFrame handles ASCII ST, US, kg, Persian digits, JSON and garbage`() {
        val stable = NetworkScaleClient.parseScaleFrame("ST,GS,+  1245.5 g")
        assertNotNull(stable)
        assertEquals(1245.5, stable!!.weightGrams, 0.01)
        assertTrue(stable.stable)

        val unstable = NetworkScaleClient.parseScaleFrame("US,NT, 840 g")
        assertNotNull(unstable)
        assertEquals(840.0, unstable!!.weightGrams, 0.01)
        assertFalse(unstable.stable)

        val kg = NetworkScaleClient.parseScaleFrame("+0.750 kg")
        assertNotNull(kg)
        assertEquals(750.0, kg!!.weightGrams, 0.01)
        assertEquals("kg", kg.unit)

        val fa = NetworkScaleClient.parseScaleFrame("۱۲۵۰.۵")
        assertNotNull(fa)
        assertEquals(1250.5, fa!!.weightGrams, 0.01)

        val json = NetworkScaleClient.parseScaleFrame("""{"weight": 0.64, "unit": "kg", "stable": false}""")
        assertNotNull(json)
        assertEquals(640.0, json!!.weightGrams, 0.01)
        assertFalse(json.stable)

        assertNull(NetworkScaleClient.parseScaleFrame("ERR---"))
        assertNull(NetworkScaleClient.parseScaleFrame("   "))
    }

    @Test
    fun `calculateRecipe adjusts hardener and thinner when base paint is over-poured`() {
        // ۵ مترمربع × ۲ دست پلی‌اورتان: پایه تئوریک ۱۱۰۰ گرم
        // استادکار ۱۲۰۰ گرم ریخته -> هاردنر ۶۰۰ و تینر ۳۰۰ گرم اصلاح می‌شود
        val rec = PaintStationViewModel.calculateRecipe(
            coatingType = CoatingType.POLYURETHANE,
            surfaceAreaSqM = 5.0,
            coatsCount = 2,
            actualBaseGrams = 1200.0,
        )
        assertEquals(1100, rec.baseGrams)
        assertEquals(550, rec.hardenerGrams)
        assertEquals(275, rec.thinnerGrams)
        assertEquals(600, rec.adjustedHardenerGrams)
        assertEquals(300, rec.adjustedThinnerGrams)
        assertTrue(rec.isAdjustedByActualBase)
    }

    @Test
    fun `netAfterTare subtracts container tare weight and clamps to non-negative`() {
        assertEquals(850.5, PaintStationViewModel.netAfterTare(1000.5, 150.0), 0.01)
        assertEquals(0.0, PaintStationViewModel.netAfterTare(100.0, 150.0), 0.01)
    }
}
