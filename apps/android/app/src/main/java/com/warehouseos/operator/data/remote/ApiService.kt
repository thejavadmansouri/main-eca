package com.warehouseos.operator.data.remote

import com.warehouseos.operator.data.remote.dto.AuthMeResponse
import com.warehouseos.operator.data.remote.dto.BlankQuotationCreated
import com.warehouseos.operator.data.remote.dto.CatalogPageDto
import com.warehouseos.operator.data.remote.dto.CreateBlankQuotationRequest
import com.warehouseos.operator.data.remote.dto.MyBlankQuotationsResponse
import com.warehouseos.operator.data.remote.dto.CountStartRequest
import com.warehouseos.operator.data.remote.dto.LinkBarcodeRequest
import com.warehouseos.operator.data.remote.dto.LinkBarcodeResponse
import com.warehouseos.operator.data.remote.dto.CountStartResponse
import com.warehouseos.operator.data.remote.dto.CountVoiceRequest
import com.warehouseos.operator.data.remote.dto.CountVoiceResponse
import com.warehouseos.operator.data.remote.dto.LocateResultDto
import com.warehouseos.operator.data.remote.dto.LocationDto
import com.warehouseos.operator.data.remote.dto.LoginRequest
import com.warehouseos.operator.data.remote.dto.LoginResponse
import com.warehouseos.operator.data.remote.dto.CreateProductRequestBody
import com.warehouseos.operator.data.remote.dto.ProductDto
import com.warehouseos.operator.data.remote.dto.ProductRequestResult
import com.warehouseos.operator.data.remote.dto.ReviewConfirmRequest
import com.warehouseos.operator.data.remote.dto.MyWorkResponse
import com.warehouseos.operator.data.remote.dto.PhotoUploadResponse
import com.warehouseos.operator.data.remote.dto.ReviewItemDto
import com.warehouseos.operator.data.remote.dto.ShelfStockDto
import com.warehouseos.operator.data.remote.dto.TransferRequest
import com.warehouseos.operator.data.remote.dto.SyncOperationsRequest
import com.warehouseos.operator.data.remote.dto.SyncOperationsResponse
import com.warehouseos.operator.data.remote.dto.MachinePhotoUploadResponse
import com.warehouseos.operator.data.remote.dto.ToolSharpenRequest
import com.warehouseos.operator.data.remote.dto.ToolUsageRequest
import com.warehouseos.operator.data.remote.dto.VoiceConfirmRequest
import com.warehouseos.operator.data.remote.dto.VoiceConfirmResponse
import com.warehouseos.operator.data.remote.dto.VoiceInputRequest
import com.warehouseos.operator.data.remote.dto.VoiceResponseDto
import com.warehouseos.operator.data.remote.dto.VoiceSessionDto
import com.warehouseos.operator.data.remote.dto.VoiceSessionStartRequest
import com.warehouseos.operator.data.remote.dto.WorkTaskDto
import com.warehouseos.operator.data.remote.dto.WorkTaskSyncRequest
import com.warehouseos.operator.data.remote.dto.WorkTaskSyncResponse
import com.warehouseos.operator.data.remote.dto.MachineDto
import com.warehouseos.operator.data.remote.dto.MachineServiceRunDto
import com.warehouseos.operator.data.remote.dto.MachineUsageRequest
import com.warehouseos.operator.data.remote.dto.CompleteMachineServiceRequest
import com.warehouseos.operator.data.remote.dto.CreatePaintBatchRequest
import com.warehouseos.operator.data.remote.dto.ConsumeVeneerRequest
import com.warehouseos.operator.data.remote.dto.FinishCollaborationRequest
import com.warehouseos.operator.data.remote.dto.FinishCollaborationResponse
import com.warehouseos.operator.data.remote.dto.JoinCollaborationRequest
import com.warehouseos.operator.data.remote.dto.JoinCollaborationResponse
import com.warehouseos.operator.data.remote.dto.NetworkScaleReadingDto
import com.warehouseos.operator.data.remote.dto.PaintBatchDto
import com.warehouseos.operator.data.remote.dto.PaintWarehouseItemDto
import com.warehouseos.operator.data.remote.dto.PlanVeneerLayoutRequest
import com.warehouseos.operator.data.remote.dto.ReadScaleRequest
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationHandoverRequest
import com.warehouseos.operator.data.remote.dto.StationHandoverResponse
import com.warehouseos.operator.data.remote.dto.StationQueueResponseDto
import com.warehouseos.operator.data.remote.dto.UpdateCollaborationSharesRequest
import com.warehouseos.operator.data.remote.dto.VeneerConsumptionLogDto
import com.warehouseos.operator.data.remote.dto.VeneerLayoutPlanDto
import com.warehouseos.operator.data.remote.dto.VeneerStockItemDto
import com.warehouseos.operator.data.remote.dto.VeneerSummaryDto
import com.warehouseos.operator.data.remote.dto.WorkshopOperatorDto
import com.warehouseos.operator.data.remote.dto.WorkshopOrderSummaryDto
import com.warehouseos.operator.data.remote.dto.WorkshopPrintRequest
import com.warehouseos.operator.data.remote.dto.WorkshopPrintResponse
import com.warehouseos.operator.data.remote.dto.WorkshopToolDto
import com.warehouseos.operator.data.remote.dto.WorkstationDto
import okhttp3.MultipartBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Retrofit contract for the existing NestJS backend. Endpoints and payloads
 * match the API exactly — the Android app introduces no new backend surface.
 * Paths are relative (no leading slash); the base URL carries the trailing slash.
 *
 * All calls are suspend and return the body directly; error/status handling is
 * done by [safeApiCall] and the OkHttp interceptors, not here.
 */
interface ApiService {

    // ---- Auth ----
    @POST("auth/login")
    suspend fun login(@Body body: LoginRequest): LoginResponse

    @GET("auth/me")
    suspend fun me(): AuthMeResponse

    // ---- Locations ----
    @GET("locations/resolve/{barcode}")
    suspend fun resolveLocation(@Path("barcode") barcode: String): LocationDto

    // ---- Session ----
    @POST("inventory-session/start")
    suspend fun startSession(@Body body: VoiceSessionStartRequest): VoiceSessionDto

    // ---- Voice stock-in ----
    // Preview: parse + match, NO commit — used for the propose→confirm flow.
    @POST("inventory/voice/preview")
    suspend fun previewVoice(@Body body: VoiceInputRequest): VoiceResponseDto

    @POST("inventory/voice")
    suspend fun submitVoice(@Body body: VoiceInputRequest): VoiceResponseDto

    @POST("inventory/voice/confirm")
    suspend fun confirmVoice(@Body body: VoiceConfirmRequest): VoiceConfirmResponse

    // ---- Product search ----
    @GET("products/search")
    suspend fun searchProducts(@Query("q") query: String): List<ProductDto>

    // ---- Offline catalog (worker) ----
    // کاتالوگ سبک برای دانلود آفلاین — searchTokens همان توکن‌های سرور است.
    @GET("products/catalog")
    suspend fun catalog(
        @Query("page") page: Int,
        @Query("limit") limit: Int = 1000,
        @Query("updatedSince") updatedSince: String? = null,
    ): CatalogPageDto

    // «یافتن کالا» — سرچ + آدرس دقیقِ موجودی (همه‌ی نقش‌ها)
    @GET("products/locate")
    suspend fun locateProducts(@Query("q") query: String): List<LocateResultDto>

    /** موجودیِ زنده‌ی چند کالا — بعد از سرچِ لوکال برای تکمیل قفسه/تعداد. */
    @GET("products/stock-batch")
    suspend fun stockBatch(@Query("ids") ids: String): List<LocateResultDto>

    // ---- Shelf transfer (انتقال بین قفسه) ----
    // موجودیِ فعلیِ یک قفسه — بارکد را سرور resolve می‌کند؛ items فقط ردیف‌های
    // با موجودی مثبت است.
    @GET("mobile/shelf/{barcode}/stock")
    suspend fun shelfStock(@Path("barcode") barcode: String): ShelfStockDto

    // جابه‌جایی موجودی از یک موقعیت به موقعیت دیگر (همان POST /inventory-transfer).
    @POST("inventory-transfer")
    suspend fun transfer(@Body body: TransferRequest)




    // نشست سمت سرور را آزاد می‌کند. هر حساب هم‌زمان فقط روی یک دستگاه فعال است،
    // پس خروجِ صریح باید جای خودش را هم پس بدهد.
    @POST("auth/logout")
    suspend fun logout()

    // ---- Work tasks (worker warehouse jobs with live progress) ----
    // صف کارهای انبار همین کارگر — تخصیصی + بدون‌تخصیص، با پیشرفت done/total.
    @GET("work-tasks/mine")
    suspend fun workTasksMine(): List<WorkTaskDto>

    // جزئیات کامل یک کار — قلم‌ها + وضعیت هر قلم.
    @GET("work-tasks/{id}")
    suspend fun workTaskDetail(@Path("id") id: String): WorkTaskDto

    // تیک‌های آفلاین کارگر — batch با idempotency؛ موجودی دست نمی‌خورد.
    @POST("work-tasks/sync")
    suspend fun syncWorkTaskMutations(@Body body: WorkTaskSyncRequest): WorkTaskSyncResponse



    // ---- New-product request (worker → manager review) ----

    /** چسباندنِ بارکدِ جعبه به کالا — کارگر همان کسی است که جعبه دستش است. */
    @POST("barcode/link")
    suspend fun linkBarcode(@Body body: LinkBarcodeRequest): LinkBarcodeResponse

    @POST("product-requests")
    suspend fun createProductRequest(@Body body: CreateProductRequestBody): ProductRequestResult

    // ---- Inventory count ----
    @POST("mobile/count/start")
    suspend fun startCount(@Body body: CountStartRequest): CountStartResponse

    @POST("mobile/count/{countId}/voice")
    suspend fun countVoice(
        @Path("countId") countId: String,
        @Body body: CountVoiceRequest,
    ): CountVoiceResponse

    // ---- پیش‌فاکتور سفید (برگه‌ی قیمت از گوشی) ----
    //
    // چرا این دو در مجموعه‌ی `mobile` هستند و نه `sales`: سازندهٔ برگه می‌تواند
    // کارگر (STAFF) باشد و کل سطح فروش برای کارگر بسته است. انبار را هم سرور
    // انتخاب می‌کند، چون گوشی هیچ‌وقت warehouseId ندارد.

    @POST("mobile/blank-quotations")
    suspend fun createBlankQuotation(@Body body: CreateBlankQuotationRequest): BlankQuotationCreated

    /** برگه‌های همین کاربر — بعد از سینک معلوم می‌شود قیمت خورده یا نه. */
    @GET("mobile/blank-quotations/mine")
    suspend fun myBlankQuotations(@Query("limit") limit: Int = 20): MyBlankQuotationsResponse

    // ---- Offline sync ----
    // Batch-upload the local outbox; server dedupes by clientRequestId and lands
    // each op as PENDING for manager approval.
    @POST("sync/operations")
    suspend fun syncOperations(@Body body: SyncOperationsRequest): SyncOperationsResponse

    /**
     * Photo for an already-synced operation, keyed by the same clientRequestId.
     * The server dedupes on (operation, sha256), so a retried upload attaches to
     * the same operation instead of creating a second asset. Returns 404 while
     * the operation itself hasn't been synced yet.
     */
    @Multipart
    @POST("uploads/pending-operation/{clientRequestId}/photo")
    suspend fun uploadOperationPhoto(
        @Path("clientRequestId") clientRequestId: String,
        @Part file: MultipartBody.Part,
    ): PhotoUploadResponse

    /**
     * عکس هنگام چیدن — سرور فشرده می‌کند، واترمارک می‌زند و به PRODUCT_IMAGE
     * سایت promote می‌کند. کلید مسیر همان itemId قلم کار است.
     */
    @Multipart
    @POST("uploads/work-task-item/{itemId}/photo")
    suspend fun uploadWorkTaskItemPhoto(
        @Path("itemId") itemId: String,
        @Part file: MultipartBody.Part,
    ): PhotoUploadResponse

    // ---- Review ----
    @GET("mobile/review/pending")
    suspend fun pendingReview(): List<ReviewItemDto>

    // کارهای من — کارگر کارهای خودش و تصمیم مدیر را می‌بیند.
    @GET("mobile/my-work")
    suspend fun myWork(): MyWorkResponse

    @POST("mobile/review/{itemId}/confirm")
    suspend fun confirmReview(
        @Path("itemId") itemId: String,
        @Body body: ReviewConfirmRequest,
    ): ReviewItemDto

    // ---- ابزارآلات و تیغه‌های کارگاهی (Workshop Tools) ----
    // لیست ابزارها با شاخص استهلاک (usagePercent / healthStatus از سرور می‌آید)
    @GET("wood-industry/tools")
    suspend fun workshopTools(): List<WorkshopToolDto>

    // پروندهٔ یک ابزار با تاریخچهٔ رویدادها
    @GET("wood-industry/tools/{id}")
    suspend fun workshopTool(@Path("id") id: String): WorkshopToolDto

    /**
     * رزولوشن نتیجهٔ اسکن (بارکد روی ابزار یا کد BLD-01) → پروندهٔ ابزار.
     * برای برچسب QR که URL کامل است، اپ خودش شناسه را درمی‌آورد و workshopTool را صدا می‌زند.
     */
    @GET("wood-industry/tools/barcode/{scan}")
    suspend fun resolveWorkshopTool(@Path("scan") scan: String): WorkshopToolDto

    @POST("wood-industry/tools/{id}/usage")
    suspend fun recordToolUsage(
        @Path("id") id: String,
        @Body body: ToolUsageRequest,
    ): WorkshopToolDto

    @POST("wood-industry/tools/{id}/sharpen")
    suspend fun sendToolToSharpening(
        @Path("id") id: String,
        @Body body: ToolSharpenRequest,
    ): WorkshopToolDto

    // ---- دستگاه‌ها و سرویس دوره‌ای (Machine Dossier) ----
    @GET("wood-industry/machines")
    suspend fun machines(): List<MachineDto>

    @GET("wood-industry/machines/{id}")
    suspend fun machine(@Path("id") id: String): MachineDto

    @GET("wood-industry/machines/barcode/{scan}")
    suspend fun resolveMachine(@Path("scan") scan: String): MachineDto

    @POST("wood-industry/machines/{id}/usage")
    suspend fun recordMachineUsage(
        @Path("id") id: String,
        @Body body: MachineUsageRequest,
    ): MachineDto

    /** ثبت انجام سرویس — چک‌لیست تیک‌خورده، هزینه، تکنسین و عکس */
    @POST("wood-industry/machines/service-plans/{planId}/complete")
    suspend fun completeMachineService(
        @Path("planId") planId: String,
        @Body body: CompleteMachineServiceRequest,
    ): MachineServiceRunDto

    /** ثبت سرویس موردی بدون برنامهٔ دوره‌ای سررسید */
    @POST("wood-industry/machines/{id}/service-runs")
    suspend fun completeAdHocMachineService(
        @Path("id") id: String,
        @Body body: CompleteMachineServiceRequest,
    ): MachineServiceRunDto

    /** عکس لحظهٔ سرویس / گالری دستگاه */
    @Multipart
    @POST("uploads/machine/{id}/image")
    suspend fun uploadMachineImage(
        @Path("id") id: String,
        @Part file: MultipartBody.Part,
    ): MachinePhotoUploadResponse

    // ---- ایستگاه‌های کارگاه و مشارکت همکار (Workshop Stations & Collaboration) ----
    @GET("wood-industry/workstations")
    suspend fun workstations(): List<WorkstationDto>

    @GET("wood-industry/stations/{code}/queue")
    suspend fun stationQueue(@Path("code") code: String): StationQueueResponseDto

    @POST("wood-industry/handover")
    suspend fun stationHandover(@Body body: StationHandoverRequest): StationHandoverResponse

    @GET("wood-industry/collaborations/operators")
    suspend fun collaborationOperators(): List<WorkshopOperatorDto>

    @GET("wood-industry/collaborations")
    suspend fun orderCollaborators(
        @Query("orderId") orderId: String,
        @Query("stationCode") stationCode: String? = null,
    ): List<StationCollaboratorDto>

    @POST("wood-industry/collaborations/join")
    suspend fun joinCollaboration(@Body body: JoinCollaborationRequest): JoinCollaborationResponse

    @POST("wood-industry/collaborations/{id}/finish")
    suspend fun finishCollaboration(
        @Path("id") id: String,
        @Body body: FinishCollaborationRequest = FinishCollaborationRequest(),
    ): FinishCollaborationResponse

    @PATCH("wood-industry/collaborations/shares")
    suspend fun updateCollaborationShares(
        @Body body: UpdateCollaborationSharesRequest,
    ): List<StationCollaboratorDto>

    // ---- لیبل‌پرینتر حرارتی تحت شبکه کارگاه (Workshop TSPL Direct Label Print) ----
    @POST("labels/workshop/print-direct")
    suspend fun printWorkshopLabel(
        @Body body: WorkshopPrintRequest,
    ): WorkshopPrintResponse

    // ---- ایستگاه رنگ، ترازوی دیجیتال شبکه و انبار رنگ (Phase 3 Paint Station) ----
    @GET("wood-industry/orders")
    suspend fun woodOrders(): List<WorkshopOrderSummaryDto>

    @GET("wood-industry/paint/inventory")
    suspend fun paintInventory(
        @Query("warehouseId") warehouseId: String? = null,
        @Query("q") q: String? = null,
    ): List<PaintWarehouseItemDto>

    @POST("wood-industry/paint/read-scale")
    suspend fun readNetworkScale(
        @Body body: ReadScaleRequest,
    ): NetworkScaleReadingDto

    @GET("wood-industry/paint/batches")
    suspend fun paintBatches(
        @Query("productionOrderId") productionOrderId: String? = null,
    ): List<PaintBatchDto>

    @POST("wood-industry/paint/batches")
    suspend fun createPaintBatch(
        @Body body: CreatePaintBatchRequest,
    ): PaintBatchDto

    // ---- انبار رول روکش / ممبران وکیوم و چیدمان قطعات (Phase 4 Veneer Station) ----
    @GET("wood-industry/veneer/stock")
    suspend fun veneerStock(
        @Query("q") q: String? = null,
    ): List<VeneerStockItemDto>

    @GET("wood-industry/veneer/summary")
    suspend fun veneerSummary(): VeneerSummaryDto

    @GET("wood-industry/veneer/stock/resolve/{scan}")
    suspend fun resolveVeneerStock(@Path("scan") scan: String): VeneerStockItemDto

    @POST("wood-industry/veneer/plan-layout")
    suspend fun planVeneerLayout(@Body body: PlanVeneerLayoutRequest): VeneerLayoutPlanDto

    @POST("wood-industry/veneer/consume")
    suspend fun consumeVeneerStock(@Body body: ConsumeVeneerRequest): VeneerConsumptionLogDto
}
