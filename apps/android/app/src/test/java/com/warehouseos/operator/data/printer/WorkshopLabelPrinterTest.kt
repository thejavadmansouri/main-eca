package com.warehouseos.operator.data.printer

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.WorkshopPrintRequest
import com.warehouseos.operator.data.remote.dto.WorkshopPrintResponse
import com.warehouseos.operator.data.remote.dto.WorkshopRenderedLabelInfo
import com.warehouseos.operator.data.settings.WorkshopHardwareSettings
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.lang.reflect.Proxy
import java.net.InetAddress
import java.net.ServerSocket
import java.util.Base64
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

class WorkshopLabelPrinterTest {

    private class FakeHardwareSettings(
        private var hostPort: String = "",
        private var directSocket: Boolean = false,
        private var scale: String = "",
    ) : WorkshopHardwareSettings {
        override fun printerHostPort(): String = hostPort
        override fun setPrinterHostPort(value: String) {
            hostPort = value
        }

        override fun directSocketPrint(): Boolean = directSocket
        override fun setDirectSocketPrint(enabled: Boolean) {
            directSocket = enabled
        }

        override fun scaleEndpoint(): String = scale
        override fun setScaleEndpoint(value: String) {
            scale = value
        }
    }

    private fun fakeApiService(
        onPrint: (WorkshopPrintRequest) -> WorkshopPrintResponse,
    ): ApiService = Proxy.newProxyInstance(
        ApiService::class.java.classLoader,
        arrayOf(ApiService::class.java),
    ) { proxy, method, args ->
        when (method.name) {
            "printWorkshopLabel" -> {
                val request = args?.firstOrNull() as WorkshopPrintRequest
                onPrint(request)
            }
            "toString" -> "FakeApiService"
            "hashCode" -> System.identityHashCode(proxy)
            "equals" -> proxy === args?.firstOrNull()
            else -> error("Unexpected ApiService call in test: ${method.name}")
        }
    } as ApiService

    @Test
    fun `normalizeDigits converts Persian and Arabic numerals cleanly`() {
        assertEquals("0123456789", WorkshopLabelPrinter.normalizeDigits("۰۱۲۳۴۵۶۷۸۹"))
        assertEquals("0123456789", WorkshopLabelPrinter.normalizeDigits("٠١٢٣٤٥٦٧٨٩"))
        assertEquals(
            "192.168.1.210:9100",
            WorkshopLabelPrinter.normalizeDigits("۱۹۲.۱۶۸.١.٢١٠:٩١٠٠"),
        )
        assertEquals("abc-123", WorkshopLabelPrinter.normalizeDigits("abc-123"))
    }

    @Test
    fun `parseHostPort parses IP, custom port, scheme prefixes, Persian digits, and blanks`() {
        assertEquals(HostPort("192.168.1.210", 9100), WorkshopLabelPrinter.parseHostPort("192.168.1.210"))
        assertEquals(HostPort("192.168.1.210", 9200), WorkshopLabelPrinter.parseHostPort("192.168.1.210:9200"))
        assertEquals(
            HostPort("192.168.1.210", 9100),
            WorkshopLabelPrinter.parseHostPort("tcp://192.168.1.210:9100"),
        )
        assertEquals(
            HostPort("192.168.1.210", 9100),
            WorkshopLabelPrinter.parseHostPort("http://192.168.1.210/print"),
        )
        assertEquals(
            HostPort("192.168.1.210", 9300),
            WorkshopLabelPrinter.parseHostPort("https://192.168.1.210:9300/tspl"),
        )
        assertEquals(
            HostPort("192.168.1.210", 9100),
            WorkshopLabelPrinter.parseHostPort("  ۱۹۲.۱۶۸.۱.۲۱۰:۹۱۰۰  "),
        )
        assertEquals(
            HostPort("192.168.1.210", 9100),
            WorkshopLabelPrinter.parseHostPort("192.168.1.210:70000"),
        )
        assertEquals(
            HostPort("192.168.1.210", 9100),
            WorkshopLabelPrinter.parseHostPort("192.168.1.210:abc"),
        )

        assertNull(WorkshopLabelPrinter.parseHostPort(null))
        assertNull(WorkshopLabelPrinter.parseHostPort(""))
        assertNull(WorkshopLabelPrinter.parseHostPort("   "))
        assertNull(WorkshopLabelPrinter.parseHostPort("tcp://   "))
        assertNull(WorkshopLabelPrinter.parseHostPort(":9100"))
    }

    @Test
    fun `executePrint sends decoded TSPL payload directly over TCP loopback socket when directSocketPrint is enabled`() =
        runTest {
            val expectedTspl = "SIZE 60 mm,40 mm\r\nPRINT 1,1\r\n"
            val tsplBase64 = Base64.getEncoder().encodeToString(expectedTspl.toByteArray(Charsets.ISO_8859_1))

            ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { serverSocket ->
                serverSocket.soTimeout = 5_000
                val receivedPayload = CompletableFuture<String>()

                val serverThread = thread(start = true, isDaemon = true, name = "tspl-loopback-test") {
                    try {
                        serverSocket.accept().use { client ->
                            client.soTimeout = 5_000
                            val buffer = ByteArrayOutputStream()
                            client.getInputStream().use { input ->
                                input.copyTo(buffer)
                            }
                            receivedPayload.complete(String(buffer.toByteArray(), Charsets.ISO_8859_1))
                        }
                    } catch (t: Throwable) {
                        receivedPayload.completeExceptionally(t)
                    }
                }

                var capturedRequest: WorkshopPrintRequest? = null
                val api = fakeApiService { req ->
                    capturedRequest = req
                    WorkshopPrintResponse(
                        printed = false,
                        renderOnly = true,
                        label = WorkshopRenderedLabelInfo(barcode = "KARDO-PRN-OK"),
                        tsplBase64 = tsplBase64,
                    )
                }
                val settings = FakeHardwareSettings(
                    hostPort = "127.0.0.1:${serverSocket.localPort}",
                    directSocket = true,
                )
                val printer = WorkshopLabelPrinter(api = api, settings = settings)

                val result = printer.executePrint(WorkshopPrintRequest(kind = "TEST"))

                assertTrue(result is ApiResult.Success)
                assertTrue((result as ApiResult.Success).data.contains("KARDO-PRN-OK"))
                assertNotNull(capturedRequest)
                assertTrue(capturedRequest!!.renderOnly)
                assertEquals(expectedTspl, receivedPayload.get(5, TimeUnit.SECONDS))

                serverThread.join(2_000)
            }
        }

    @Test
    fun `executePrint forwards printer host and port to server when directSocketPrint is false`() =
        runTest {
            var capturedRequest: WorkshopPrintRequest? = null
            val api = fakeApiService { req ->
                capturedRequest = req
                WorkshopPrintResponse(
                    printed = true,
                    renderOnly = false,
                    target = "192.168.1.210:9100",
                    label = WorkshopRenderedLabelInfo(barcode = "KARDO-SRV-OK"),
                )
            }
            val settings = FakeHardwareSettings(
                hostPort = "192.168.1.210:9100",
                directSocket = false,
            )
            val printer = WorkshopLabelPrinter(api = api, settings = settings)

            val result = printer.executePrint(WorkshopPrintRequest(kind = "TEST"))

            assertTrue(result is ApiResult.Success)
            assertNotNull(capturedRequest)
            assertFalse(capturedRequest!!.renderOnly)
            assertEquals("192.168.1.210", capturedRequest!!.printerHost)
            assertEquals(9100, capturedRequest!!.printerPort)
        }
}
