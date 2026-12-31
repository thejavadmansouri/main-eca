package com.warehouseos.operator.data.remote

import com.warehouseos.operator.data.remote.dto.AuthMeResponse
import com.warehouseos.operator.data.remote.dto.BatchUpdateCountDto
import com.warehouseos.operator.data.remote.dto.BulletinAckResponseDto
import com.warehouseos.operator.data.remote.dto.BulletinCommentDto
import com.warehouseos.operator.data.remote.dto.BulletinDetailDto
import com.warehouseos.operator.data.remote.dto.BulletinReadResponseDto
import com.warehouseos.operator.data.remote.dto.BulletinsListResponseDto
import com.warehouseos.operator.data.remote.dto.CatalogPageDto
import com.warehouseos.operator.data.remote.dto.CreateBulletinCommentRequestDto
import com.warehouseos.operator.data.remote.dto.CreateOfficeRequestDto
import com.warehouseos.operator.data.remote.dto.CreateShiftHandoverRequestDto
import com.warehouseos.operator.data.remote.dto.DecideAdvanceWorkflowResponseDto
import com.warehouseos.operator.data.remote.dto.DecideHrWorkflowRequestDto
import com.warehouseos.operator.data.remote.dto.DecideLeaveWorkflowResponseDto
import com.warehouseos.operator.data.remote.dto.DecideOfficeRequestDto
import com.warehouseos.operator.data.remote.dto.DecideOfficeResponseDto
import com.warehouseos.operator.data.remote.dto.DefectDossierDto
import com.warehouseos.operator.data.remote.dto.DefectDossierListResponseDto
import com.warehouseos.operator.data.remote.dto.MarkAdvancePaidRequestDto
import com.warehouseos.operator.data.remote.dto.OfficeKartablResponseDto
import com.warehouseos.operator.data.remote.dto.OfficeMyRequestDto
import com.warehouseos.operator.data.remote.dto.OfficeReferralDto
import com.warehouseos.operator.data.remote.dto.ReportDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.RespondOfficeReferralDto
import com.warehouseos.operator.data.remote.dto.ReviewDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.ShiftHandoverDto
import com.warehouseos.operator.data.remote.dto.StationMemorySearchResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitAdvanceWorkflowRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitAdvanceWorkflowResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitLeaveWorkflowRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitLeaveWorkflowResponseDto
import com.warehouseos.operator.data.remote.dto.UnifiedCalendarFeedResponseDto
import com.warehouseos.operator.data.remote.dto.MyActiveShiftChecklistsResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistResponseDto
import com.warehouseos.operator.data.remote.dto.WorkflowTemplatesResponseDto
import com.warehouseos.operator.data.remote.dto.WorkshopQualityKpisResponseDto
import com.warehouseos.operator.data.remote.dto.ChatBookmarkItemDto
import com.warehouseos.operator.data.remote.dto.ChatGroupDto
import com.warehouseos.operator.data.remote.dto.ChatMessageDto
import com.warehouseos.operator.data.remote.dto.ChatPinnedItemDto
import com.warehouseos.operator.data.remote.dto.ChatSearchResponseDto
import com.warehouseos.operator.data.remote.dto.ChatUnreadSummaryDto
import com.warehouseos.operator.data.remote.dto.ControlCenterResponseDto
import com.warehouseos.operator.data.remote.dto.CreateLeaveRequestDto
import com.warehouseos.operator.data.remote.dto.CreateSalaryAdvanceRequestDto
import com.warehouseos.operator.data.remote.dto.EmployeeLeaveDto
import com.warehouseos.operator.data.remote.dto.LeaveBalanceDto
import com.warehouseos.operator.data.remote.dto.MarkChatReadResponseDto
import com.warehouseos.operator.data.remote.dto.OpenOrderChatGroupResponseDto
import com.warehouseos.operator.data.remote.dto.ResolveControlCenterQcRequestDto
import com.warehouseos.operator.data.remote.dto.SalaryAdvanceDto
import com.warehouseos.operator.data.remote.dto.SendChatMessageRequestDto
import com.warehouseos.operator.data.remote.dto.StaffNotificationDto
import com.warehouseos.operator.data.remote.dto.StaffNotificationsPagedResponseDto
import com.warehouseos.operator.data.remote.dto.StaffOptionDto
import com.warehouseos.operator.data.remote.dto.ToggleBookmarkRequestDto
import com.warehouseos.operator.data.remote.dto.ToggleBookmarkResponseDto
import com.warehouseos.operator.data.remote.dto.TogglePinResponseDto
import com.warehouseos.operator.data.remote.dto.ToggleReactionRequestDto
import com.warehouseos.operator.data.remote.dto.ToggleReactionResponseDto
import com.warehouseos.operator.data.remote.dto.UnreadNotificationCountDto
import com.warehouseos.operator.data.remote.dto.UpdateLeaveStatusRequestDto
import com.warehouseos.operator.data.remote.dto.UpdateMuteRequestDto
import com.warehouseos.operator.data.remote.dto.UpdateMuteResponseDto
import com.warehouseos.operator.data.remote.dto.UpdateSalaryAdvanceStatusRequestDto
import com.warehouseos.operator.data.remote.dto.UploadedChatAttachmentDto
import com.warehouseos.operator.data.remote.dto.UploadedEvidencePhotoDto
import com.warehouseos.operator.data.remote.dto.UserProfileResponseDto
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
import com.warehouseos.operator.data.remote.dto.KioskOperatorOptionDto
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinRequest
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinResponse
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
import com.warehouseos.operator.data.remote.dto.ConsumeOffcutRequestDto
import com.warehouseos.operator.data.remote.dto.CreateOffcutRequestDto
import com.warehouseos.operator.data.remote.dto.CreatePaintBatchRequest
import com.warehouseos.operator.data.remote.dto.ConsumeVeneerRequest
import com.warehouseos.operator.data.remote.dto.FinishCollaborationRequest
import com.warehouseos.operator.data.remote.dto.FinishCollaborationResponse
import com.warehouseos.operator.data.remote.dto.JoinCollaborationRequest
import com.warehouseos.operator.data.remote.dto.JoinCollaborationResponse
import com.warehouseos.operator.data.remote.dto.NetworkScaleReadingDto
import com.warehouseos.operator.data.remote.dto.OffcutItemDto
import com.warehouseos.operator.data.remote.dto.OrderOffcutSuggestionsResponseDto
import com.warehouseos.operator.data.remote.dto.PaintBatchDto
import com.warehouseos.operator.data.remote.dto.PaintWarehouseItemDto
import com.warehouseos.operator.data.remote.dto.PlanVeneerLayoutRequest
import com.warehouseos.operator.data.remote.dto.ReadScaleRequest
import com.warehouseos.operator.data.remote.dto.StationBatchReviewRequest
import com.warehouseos.operator.data.remote.dto.StationBatchReviewResponse
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationHandoverRequest
import com.warehouseos.operator.data.remote.dto.StationHandoverResponse
import com.warehouseos.operator.data.remote.dto.StationHistoryResponseDto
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
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.Streaming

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

    @GET("auth/kiosk/operators")
    suspend fun listKioskOperators(): List<KioskOperatorOptionDto>

    @POST("auth/kiosk/verify-pin")
    suspend fun verifyKioskPin(@Body body: VerifyKioskPinRequest): VerifyKioskPinResponse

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

    // ---- پروفایل پرسنلی، درخواست مرخصی و مساعده (HR Self-Service) ----
    @GET("users/me/profile")
    suspend fun myProfile(): UserProfileResponseDto

    @GET("hr/leaves")
    suspend fun leaves(
        @Query("employeeId") employeeId: String? = null,
        @Query("status") status: String? = null,
    ): List<EmployeeLeaveDto>

    @GET("hr/leaves/balance/{employeeId}")
    suspend fun leaveBalance(
        @Path("employeeId") employeeId: String,
        @Query("year") year: Int? = null,
    ): LeaveBalanceDto

    @POST("hr/leaves")
    suspend fun createLeave(@Body body: CreateLeaveRequestDto): EmployeeLeaveDto

    @PATCH("hr/leaves/{id}/status")
    suspend fun updateLeaveStatus(
        @Path("id") id: String,
        @Body body: UpdateLeaveStatusRequestDto,
    ): EmployeeLeaveDto

    @DELETE("hr/leaves/{id}")
    suspend fun deleteLeave(@Path("id") id: String)

    @GET("hr/advances")
    suspend fun salaryAdvances(
        @Query("employeeId") employeeId: String? = null,
        @Query("status") status: String? = null,
    ): List<SalaryAdvanceDto>

    @POST("hr/advances")
    suspend fun createSalaryAdvance(@Body body: CreateSalaryAdvanceRequestDto): SalaryAdvanceDto

    @PATCH("hr/advances/{id}/status")
    suspend fun updateSalaryAdvanceStatus(
        @Path("id") id: String,
        @Body body: UpdateSalaryAdvanceStatusRequestDto,
    ): SalaryAdvanceDto

    @Multipart
    @POST("uploads/workshop-qc/image")
    suspend fun uploadWorkshopQcImage(
        @Part file: MultipartBody.Part,
    ): UploadedEvidencePhotoDto

    @Multipart
    @POST("uploads/hr-leave-cert/image")
    suspend fun uploadHrLeaveCertImage(
        @Part file: MultipartBody.Part,
    ): UploadedEvidencePhotoDto

    @Streaming
    @GET("uploads/photo/{assetId}")
    suspend fun getPhoto(
        @Path("assetId") assetId: String,
        @Query("variant") variant: String = "thumb",
    ): ResponseBody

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

    @GET("wood-industry/stations/{code}/history")
    suspend fun stationHistory(
        @Path("code") code: String,
        @Query("q") q: String? = null,
        @Query("status") status: String? = null,
        @Query("from") from: String? = null,
        @Query("to") to: String? = null,
        @Query("limit") limit: Int? = null,
    ): StationHistoryResponseDto

    @POST("wood-industry/handover")
    suspend fun stationHandover(@Body body: StationHandoverRequest): StationHandoverResponse

    @POST("wood-industry/orders/{id}/station-batch-review")
    suspend fun stationBatchReview(
        @Path("id") orderId: String,
        @Body body: StationBatchReviewRequest,
    ): StationBatchReviewResponse

    @GET("wood-industry/orders/{id}/offcut-suggestions")
    suspend fun orderOffcutSuggestions(
        @Path("id") orderId: String,
    ): OrderOffcutSuggestionsResponseDto

    @GET("wood-industry/offcuts")
    suspend fun availableOffcuts(
        @Query("status") status: String? = "AVAILABLE",
        @Query("materialType") materialType: String? = null,
    ): List<OffcutItemDto>

    @POST("wood-industry/offcuts")
    suspend fun createOffcut(
        @Body body: CreateOffcutRequestDto,
    ): OffcutItemDto

    @POST("wood-industry/offcuts/{id}/consume")
    suspend fun consumeOffcut(
        @Path("id") offcutId: String,
        @Body body: ConsumeOffcutRequestDto,
    ): OffcutItemDto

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

    // ---- مرکز کنترل یکپارچه مدیریت (کنترل کیفی کارگاه، مرخصی و مساعده) ----
    @GET("wood-industry/control-center")
    suspend fun workshopControlCenter(): ControlCenterResponseDto

    @POST("wood-industry/control-center/qc/{logId}/resolve")
    suspend fun resolveControlCenterQc(
        @Path("logId") logId: String,
        @Body body: ResolveControlCenterQcRequestDto,
    ): StationHandoverResponse

    // ---- پیام‌رسان سازمانی و مرکز اعلان‌ها (فاز ۲ و ۳) ----
    @GET("users/options")
    suspend fun staffOptions(): List<StaffOptionDto>

    @GET("notifications/messages/unread")
    suspend fun chatUnreadSummary(): ChatUnreadSummaryDto

    @GET("notifications/groups")
    suspend fun listChatGroups(): List<ChatGroupDto>

    @POST("notifications/groups/by-order/{orderId}/open")
    suspend fun openOrderProjectChatGroup(
        @Path("orderId") orderId: String,
    ): OpenOrderChatGroupResponseDto

    @GET("notifications/messages/channel/{channelId}")
    suspend fun channelMessages(
        @Path("channelId") channelId: String,
        @Query("limit") limit: Int? = null,
        @Query("before") before: String? = null,
    ): List<ChatMessageDto>

    @GET("notifications/messages/direct/{otherUserId}")
    suspend fun directMessages(
        @Path("otherUserId") otherUserId: String,
        @Query("limit") limit: Int? = null,
        @Query("before") before: String? = null,
    ): List<ChatMessageDto>

    @POST("notifications/messages")
    suspend fun sendChatMessage(
        @Body body: SendChatMessageRequestDto,
    ): ChatMessageDto

    @PATCH("notifications/messages/{id}")
    suspend fun editChatMessage(
        @Path("id") id: String,
        @Body body: Map<String, String>,
    ): ChatMessageDto

    @Multipart
    @POST("notifications/messages/attachments")
    suspend fun uploadChatAttachment(
        @Part file: MultipartBody.Part,
    ): UploadedChatAttachmentDto

    @Streaming
    @GET("notifications/messages/attachments/{id}")
    suspend fun downloadChatAttachment(
        @Path("id") id: String,
    ): ResponseBody

    @POST("notifications/messages/channel/{channelId}/read")
    suspend fun markChannelRead(
        @Path("channelId") channelId: String,
    ): MarkChatReadResponseDto

    @POST("notifications/messages/direct/{otherUserId}/read")
    suspend fun markDirectRead(
        @Path("otherUserId") otherUserId: String,
    ): MarkChatReadResponseDto

    @POST("notifications/messages/{id}/reactions")
    suspend fun toggleMessageReaction(
        @Path("id") messageId: String,
        @Body body: ToggleReactionRequestDto,
    ): ToggleReactionResponseDto

    @POST("notifications/messages/{id}/pin")
    suspend fun toggleMessagePin(
        @Path("id") messageId: String,
    ): TogglePinResponseDto

    @GET("notifications/messages/pins")
    suspend fun listPinnedMessages(
        @Query("conversationKey") conversationKey: String,
    ): List<ChatPinnedItemDto>

    @POST("notifications/messages/{id}/bookmark")
    suspend fun toggleMessageBookmark(
        @Path("id") messageId: String,
        @Body body: ToggleBookmarkRequestDto = ToggleBookmarkRequestDto(),
    ): ToggleBookmarkResponseDto

    @GET("notifications/messages/bookmarks")
    suspend fun listBookmarkedMessages(): List<ChatBookmarkItemDto>

    @GET("notifications/messages/search")
    suspend fun searchChatMessages(
        @Query("q") q: String,
        @Query("channelId") channelId: String? = null,
        @Query("otherUserId") otherUserId: String? = null,
        @Query("limit") limit: Int? = null,
    ): ChatSearchResponseDto

    @PATCH("notifications/messages/mute")
    suspend fun updateConversationMute(
        @Body body: UpdateMuteRequestDto,
    ): UpdateMuteResponseDto

    @GET("notifications/my/paged")
    suspend fun myNotificationsPaged(
        @Query("limit") limit: Int = 30,
        @Query("offset") offset: Int = 0,
        @Query("status") status: String? = null,
    ): StaffNotificationsPagedResponseDto

    @GET("notifications/unread-count")
    suspend fun unreadNotificationsCount(): UnreadNotificationCountDto

    @PATCH("notifications/{id}/read")
    suspend fun markNotificationRead(
        @Path("id") id: String,
    ): BatchUpdateCountDto

    @PATCH("notifications/read-all")
    suspend fun markAllNotificationsRead(): BatchUpdateCountDto

    // ---- تابلو ابلاغ‌های مرکزی، تأیید مطالعه نسخه‌دار و نظرات (فاز ۴) ----
    @GET("notifications/bulletins")
    suspend fun listBulletins(
        @Query("limit") limit: Int = 30,
        @Query("offset") offset: Int = 0,
        @Query("search") search: String? = null,
    ): BulletinsListResponseDto

    @GET("notifications/bulletins/{id}")
    suspend fun getBulletinDetail(
        @Path("id") id: String,
    ): BulletinDetailDto

    @POST("notifications/bulletins/{id}/read")
    suspend fun markBulletinRead(
        @Path("id") id: String,
    ): BulletinReadResponseDto

    @POST("notifications/bulletins/{id}/ack")
    suspend fun acknowledgeBulletin(
        @Path("id") id: String,
    ): BulletinAckResponseDto

    @POST("notifications/bulletins/{id}/comments")
    suspend fun addBulletinComment(
        @Path("id") id: String,
        @Body body: CreateBulletinCommentRequestDto,
    ): BulletinCommentDto

    // ---- اتوماسیون اداری، کارتابل و دبیرخانه (فاز ۵) ----
    @GET("office/kartabl")
    suspend fun officeKartabl(): OfficeKartablResponseDto

    @GET("office/templates")
    suspend fun officeTemplates(): WorkflowTemplatesResponseDto

    @POST("office/requests")
    suspend fun createOfficeRequest(
        @Body body: CreateOfficeRequestDto,
    ): OfficeMyRequestDto

    @POST("office/requests/{id}/decide")
    suspend fun decideOfficeRequest(
        @Path("id") id: String,
        @Body body: DecideOfficeRequestDto,
    ): DecideOfficeResponseDto

    @PATCH("office/correspondence/referrals/{referralId}")
    suspend fun respondOfficeReferral(
        @Path("referralId") referralId: String,
        @Body body: RespondOfficeReferralDto,
    ): OfficeReferralDto

    // ---- فاز ۶ تا ۹: گردش کار HR، پرونده خرابی، تحویل شیفت، کیفیت و تقویم یکپارچه ----
    @POST("hr/leaves/workflow")
    suspend fun submitLeaveWithWorkflow(
        @Body body: SubmitLeaveWorkflowRequestDto,
    ): SubmitLeaveWorkflowResponseDto

    @POST("hr/leaves/{id}/decide")
    suspend fun decideLeaveWorkflow(
        @Path("id") id: String,
        @Body body: DecideHrWorkflowRequestDto,
    ): DecideLeaveWorkflowResponseDto

    @POST("hr/advances/workflow")
    suspend fun submitAdvanceWithWorkflow(
        @Body body: SubmitAdvanceWorkflowRequestDto,
    ): SubmitAdvanceWorkflowResponseDto

    @POST("hr/advances/{id}/decide")
    suspend fun decideAdvanceWorkflow(
        @Path("id") id: String,
        @Body body: DecideHrWorkflowRequestDto,
    ): DecideAdvanceWorkflowResponseDto

    @POST("hr/advances/{id}/pay")
    suspend fun markAdvancePaid(
        @Path("id") id: String,
        @Body body: MarkAdvancePaidRequestDto,
    ): SalaryAdvanceDto

    @POST("wood-industry/defects")
    suspend fun reportDefectDossier(
        @Body body: ReportDefectDossierRequestDto,
    ): DefectDossierDto

    @GET("wood-industry/defects")
    suspend fun listDefectDossiers(
        @Query("discoveryStationCode") discoveryStationCode: String? = null,
        @Query("productionOrderId") productionOrderId: String? = null,
    ): DefectDossierListResponseDto

    @PATCH("wood-industry/defects/{id}/review")
    suspend fun reviewDefectDossier(
        @Path("id") id: String,
        @Body body: ReviewDefectDossierRequestDto,
    ): DefectDossierDto

    @POST("wood-industry/shift-handovers")
    suspend fun createShiftHandover(
        @Body body: CreateShiftHandoverRequestDto,
    ): ShiftHandoverDto

    @GET("wood-industry/station-memory/search")
    suspend fun searchStationMemory(
        @Query("stationCode") stationCode: String? = null,
        @Query("q") q: String? = null,
    ): StationMemorySearchResponseDto

    @GET("wood-industry/quality-kpis")
    suspend fun workshopQualityKpis(
        @Query("from") from: String? = null,
        @Query("to") to: String? = null,
    ): WorkshopQualityKpisResponseDto

    @GET("dashboard/unified-calendar")
    suspend fun unifiedCalendarFeed(
        @Query("from") from: String,
        @Query("to") to: String,
    ): UnifiedCalendarFeedResponseDto

    // ── چک‌لیست‌های شیفت (اول صبح / پایان شیفت / سفارشی) ──
    @GET("shift-checklists/my-active")
    suspend fun getMyActiveShiftChecklists(
        @Query("stationCode") stationCode: String? = null,
        @Query("deviceType") deviceType: String = "MOBILE",
        @Query("trigger") trigger: String? = null,
        @Query("workDate") workDate: String? = null,
    ): MyActiveShiftChecklistsResponseDto

    @POST("shift-checklists/templates/{templateId}/submit")
    suspend fun submitShiftChecklist(
        @Path("templateId") templateId: String,
        @Body body: SubmitShiftChecklistRequestDto,
    ): SubmitShiftChecklistResponseDto
}
