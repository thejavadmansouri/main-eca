package com.warehouseos.operator.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.warehouseos.operator.data.repository.StartupDestination
import com.warehouseos.operator.data.session.AuthEvent
import com.warehouseos.operator.ui.screens.catalog.CatalogSetupScreen
import com.warehouseos.operator.ui.screens.chat.ChatListScreen
import com.warehouseos.operator.ui.screens.chat.ChatThreadScreen
import com.warehouseos.operator.ui.screens.controlcenter.ControlCenterScreen
import com.warehouseos.operator.ui.screens.count.CountScreen
import com.warehouseos.operator.ui.screens.hr.AdvanceRequestScreen
import com.warehouseos.operator.ui.screens.hr.LeaveRequestScreen
import com.warehouseos.operator.ui.screens.login.LoginScreen
import com.warehouseos.operator.ui.screens.locate.LocateScreen
import com.warehouseos.operator.ui.screens.newproduct.NewProductRequestScreen
import com.warehouseos.operator.ui.screens.notifications.NotificationsScreen
import com.warehouseos.operator.ui.screens.office.OfficeKartablScreen
import com.warehouseos.operator.ui.screens.mywork.MyWorkScreen
import com.warehouseos.operator.ui.screens.linkbarcode.LinkBarcodeScreen
import com.warehouseos.operator.ui.screens.scan.ScanScreen
import com.warehouseos.operator.ui.screens.settings.SettingsScreen
import com.warehouseos.operator.ui.screens.shifthome.ShiftHomeScreen
import com.warehouseos.operator.ui.screens.transfer.TransferScreen
import com.warehouseos.operator.ui.screens.worktasks.WorkTasksScreen
import com.warehouseos.operator.ui.screens.checklists.ShiftChecklistsScreen
import com.warehouseos.operator.ui.screens.startup.StartupScreen
import com.warehouseos.operator.ui.screens.machines.MachinesScreen
import com.warehouseos.operator.ui.screens.paint.PaintStationScreen
import com.warehouseos.operator.ui.screens.tools.ToolsScreen
import com.warehouseos.operator.ui.screens.veneer.VeneerStationScreen
import com.warehouseos.operator.ui.screens.voice.VoiceEntryScreen
import com.warehouseos.operator.ui.screens.workshop.WorkshopStationScreen
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.emptyFlow
/**
 * App navigation.
 *
 * Start destination is [Routes.STARTUP], which validates any cached session and
 * routes to Login or ShiftHome (Epic 2, task 13). Login/ShiftHome are real; the
 * scan/voice/count screens remain placeholders until their epics.
 */
@Composable
fun OperatorNavGraph(
    navController: NavHostController = rememberNavController(),
    /** Set by a pick-task notification tap; opens the pick list when true. */
    openPickTasks: StateFlow<Boolean> = MutableStateFlow(false),
    /** Reset callback after the open request has been consumed. */
    onPickTasksHandled: () -> Unit = {},
    /** Set by a chat notification tap (`channel:<id>` or `direct:<userId>`). */
    openChatTarget: StateFlow<String?> = MutableStateFlow(null),
    onChatTargetHandled: () -> Unit = {},
    /** Set by a staff-notification tap. */
    openNotifications: StateFlow<Boolean> = MutableStateFlow(false),
    onNotificationsHandled: () -> Unit = {},
    /** Emits [AuthEvent.Unauthorized] when any authenticated API call gets 401. */
    authEvents: Flow<AuthEvent> = emptyFlow(),
    /** Clears local token/shift state and stops background watchers on 401. */
    onUnauthorized: () -> Unit = {},
) {
    val shouldOpenPick by openPickTasks.collectAsState()
    val pendingChatTarget by openChatTarget.collectAsState()
    val shouldOpenNotifications by openNotifications.collectAsState()
    val currentRoute = navController.currentBackStackEntryAsState().value?.destination?.route

    LaunchedEffect(authEvents) {
        authEvents.collect { event ->
            if (event is AuthEvent.Unauthorized) {
                onUnauthorized()
                val route = navController.currentDestination?.route
                if (route != null && route != Routes.LOGIN && route != Routes.STARTUP) {
                    navController.navigate(Routes.LOGIN) {
                        popUpTo(0) { inclusive = true }
                        launchSingleTop = true
                    }
                }
            }
        }
    }

    /*
     * Notification tap → open the queue.
     *
     * The route is part of the key on purpose. A cold start composes this while the
     * NavHost is still on STARTUP; consuming the request there (as this used to) both
     * failed to navigate and cleared the flag, so the tap did nothing and the worker
     * landed on the home screen. Now the request is held until the app reaches a
     * screen it can actually push onto, and this re-runs on every destination change.
     */
    LaunchedEffect(shouldOpenPick, currentRoute) {
        if (!shouldOpenPick) return@LaunchedEffect
        when (currentRoute) {
            null, Routes.STARTUP, Routes.LOGIN -> return@LaunchedEffect
            Routes.WORK_TASKS -> onPickTasksHandled()
            else -> {
                navController.navigate(Routes.WORK_TASKS)
                onPickTasksHandled()
            }
        }
    }

    LaunchedEffect(pendingChatTarget, currentRoute) {
        val target = pendingChatTarget ?: return@LaunchedEffect
        when (currentRoute) {
            null, Routes.STARTUP, Routes.LOGIN -> return@LaunchedEffect
            else -> {
                if (target.startsWith("channel:")) {
                    val chId = target.removePrefix("channel:")
                    navController.navigate(Routes.chatChannel(chId))
                } else if (target.startsWith("direct:")) {
                    val uid = target.removePrefix("direct:")
                    navController.navigate(Routes.chatDirect(uid))
                } else {
                    navController.navigate(Routes.CHAT_LIST)
                }
                onChatTargetHandled()
            }
        }
    }

    LaunchedEffect(shouldOpenNotifications, currentRoute) {
        if (!shouldOpenNotifications) return@LaunchedEffect
        when (currentRoute) {
            null, Routes.STARTUP, Routes.LOGIN -> return@LaunchedEffect
            Routes.NOTIFICATIONS -> onNotificationsHandled()
            else -> {
                navController.navigate(Routes.NOTIFICATIONS)
                onNotificationsHandled()
            }
        }
    }

    NavHost(
        navController = navController,
        startDestination = Routes.STARTUP,
    ) {
        composable(Routes.STARTUP) {
            StartupScreen(
                onResolved = { destination ->
                    val target = when (destination) {
                        StartupDestination.LOGIN -> Routes.LOGIN
                        StartupDestination.SHIFT_HOME -> Routes.SHIFT_HOME
                    }
                    // A pending notification request is picked up by the effect above
                    // as soon as this lands on a real destination.
                    navController.navigate(target) {
                        popUpTo(Routes.STARTUP) { inclusive = true }
                    }
                },
            )
        }

        composable(Routes.LOGIN) {
            LoginScreen(
                onLoggedIn = {
                    navController.navigate(Routes.SHIFT_HOME) {
                        popUpTo(Routes.LOGIN) { inclusive = true }
                    }
                },
            )
        }

        composable(Routes.SHIFT_HOME) {
            ShiftHomeScreen(
                // Through the catalog gate, never straight to the camera: without a
                // catalog on the phone, scanning a shelf leads nowhere useful.
                onStockIn = { navController.navigate(Routes.CATALOG_SETUP) },
                onCount = { navController.navigate(Routes.COUNT) },
                onLocate = { navController.navigate(Routes.LOCATE) },
                onLinkBarcode = { navController.navigate(Routes.LINK_BARCODE) },
                onTransfer = { navController.navigate(Routes.TRANSFER) },
                onMyWork = { navController.navigate(Routes.MY_WORK) },
                onWorkTasks = { navController.navigate(Routes.WORK_TASKS) },
                onShiftChecklists = { navController.navigate(Routes.SHIFT_CHECKLISTS) },
                onTools = { navController.navigate(Routes.TOOLS) },
                onMachines = { navController.navigate(Routes.MACHINES) },
                onWorkshopStation = { navController.navigate(Routes.WORKSHOP_STATION) },
                onPaintStation = { navController.navigate(Routes.PAINT_STATION) },
                onVeneerStation = { navController.navigate(Routes.VENEER_STATION) },
                onLeaveRequests = { navController.navigate(Routes.LEAVE_REQUESTS) },
                onAdvanceRequests = { navController.navigate(Routes.ADVANCE_REQUESTS) },
                onControlCenter = { navController.navigate(Routes.CONTROL_CENTER) },
                onChat = { navController.navigate(Routes.CHAT_LIST) },
                onNotifications = { navController.navigate(Routes.NOTIFICATIONS) },
                onOfficeKartabl = { navController.navigate(Routes.OFFICE_KARTABL) },
                onSettings = { navController.navigate(Routes.SETTINGS) },
                onLogout = {
                    navController.navigate(Routes.LOGIN) {
                        popUpTo(0) { inclusive = true }
                    }
                },
            )
        }

        composable(Routes.WORK_TASKS) {
            WorkTasksScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.SHIFT_CHECKLISTS) {
            ShiftChecklistsScreen(
                onBack = { navController.popBackStack() },
            )
        }


        composable(Routes.LOCATE) {
            LocateScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.MY_WORK) {
            MyWorkScreen(
                onBack = { navController.popBackStack() },
            )
        }

        // ابزار و دستگاه‌های کارگاه — کنتور استهلاک، تیزکاری، اسکن برچسب QR
        composable(Routes.TOOLS) {
            ToolsScreen(
                onBack = { navController.popBackStack() },
            )
        }

        // دستگاه‌ها و سرویس دوره‌ای — روغن‌کاری، چک‌لیست سرویس، اسکن برچسب دستگاه
        composable(Routes.MACHINES) {
            MachinesScreen(
                onBack = { navController.popBackStack() },
            )
        }

        // ایستگاه تولید کارگاه و مشارکت همکار (رنگ، روکش، برش، مونتاژ و…)
        composable(Routes.WORKSHOP_STATION) {
            WorkshopStationScreen(
                onBack = { navController.popBackStack() },
                onOpenPaintStation = { navController.navigate(Routes.PAINT_STATION) },
                onOpenVeneerStation = { navController.navigate(Routes.VENEER_STATION) },
                onOpenControlCenter = { navController.navigate(Routes.CONTROL_CENTER) },
                onOpenOrderChat = { channelId, title ->
                    navController.navigate(Routes.chatChannel(channelId, title))
                },
            )
        }

        // ایستگاه رنگ، ترازوی دیجیتال شبکه و انبار رنگ
        composable(Routes.PAINT_STATION) {
            PaintStationScreen(
                onBack = { navController.popBackStack() },
            )
        }

        // انبار رول روکش / ممبران وکیوم و نقشه چیدمان قطعات
        composable(Routes.VENEER_STATION) {
            VeneerStationScreen(
                onBack = { navController.popBackStack() },
            )
        }


        composable(Routes.CATALOG_SETUP) {
            CatalogSetupScreen(
                // Replace itself in the back stack: pressing back from the camera
                // should return home, not bounce through the gate again.
                onReady = {
                    navController.navigate(Routes.SCAN) {
                        popUpTo(Routes.CATALOG_SETUP) { inclusive = true }
                    }
                },
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.SCAN) {
            ScanScreen(
                onVoice = { barcode -> navController.navigate(Routes.voiceEntry(barcode)) },
                onBack = { navController.popBackStack() },
            )
        }

        composable(
            route = Routes.VOICE_ENTRY_ROUTE,
            arguments = listOf(navArgument(Routes.ARG_BARCODE) { type = NavType.StringType }),
        ) {
            VoiceEntryScreen(
                onBack = { navController.popBackStack() },
                onScanNext = {
                    navController.navigate(Routes.SCAN) {
                        popUpTo(Routes.SHIFT_HOME)
                    }
                },
                onRequestNewProduct = { p ->
                    navController.navigate(
                        Routes.newProduct(
                            p.barcode, p.name, p.brand, p.vehicle, p.qty, p.unit, p.voice,
                            p.productBarcode,
                        ),
                    )
                },
            )
        }

        composable(
            route = Routes.NEW_PRODUCT_ROUTE,
            arguments = listOf(
                navArgument(Routes.ARG_BARCODE) { type = NavType.StringType; defaultValue = "" },
                navArgument(Routes.ARG_NAME) { type = NavType.StringType; defaultValue = "" },
                navArgument(Routes.ARG_BRAND) { type = NavType.StringType; defaultValue = "" },
                navArgument(Routes.ARG_VEHICLE) { type = NavType.StringType; defaultValue = "" },
                navArgument(Routes.ARG_QTY) { type = NavType.StringType; defaultValue = "1" },
                navArgument(Routes.ARG_UNIT) { type = NavType.StringType; defaultValue = "" },
                navArgument(Routes.ARG_VOICE) { type = NavType.StringType; defaultValue = "" },
                navArgument(Routes.ARG_PRODUCT_BARCODE) { type = NavType.StringType; defaultValue = "" },
            ),
        ) {
            NewProductRequestScreen(
                onBack = { navController.popBackStack() },
                onDone = {
                    navController.navigate(Routes.SCAN) {
                        popUpTo(Routes.SHIFT_HOME)
                    }
                },
            )
        }

        composable(Routes.LINK_BARCODE) {
            LinkBarcodeScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.COUNT) {
            CountScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.TRANSFER) {
            TransferScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.SETTINGS) {
            SettingsScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.LEAVE_REQUESTS) {
            LeaveRequestScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.ADVANCE_REQUESTS) {
            AdvanceRequestScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.CONTROL_CENTER) {
            ControlCenterScreen(
                onBack = { navController.popBackStack() },
            )
        }

        // پیام‌رسان سازمانی کاردو (فاز ۳)
        composable(Routes.CHAT_LIST) {
            ChatListScreen(
                onBack = { navController.popBackStack() },
                onOpenChannel = { channelId, title, msgId ->
                    navController.navigate(Routes.chatChannel(channelId, title, msgId))
                },
                onOpenDirect = { userId, title, msgId ->
                    navController.navigate(Routes.chatDirect(userId, title, msgId))
                },
            )
        }

        composable(
            route = Routes.CHAT_THREAD_ROUTE,
            arguments = listOf(
                navArgument(Routes.ARG_CHAT_KIND) { type = NavType.StringType },
                navArgument(Routes.ARG_CHAT_TARGET) { type = NavType.StringType },
                navArgument(Routes.ARG_CHAT_TITLE) { type = NavType.StringType; defaultValue = "" },
                navArgument(Routes.ARG_CHAT_MESSAGE_ID) { type = NavType.StringType; defaultValue = "" },
            ),
        ) {
            ChatThreadScreen(
                onBack = { navController.popBackStack() },
            )
        }

        // مرکز اعلان‌های پرسنلی
        composable(Routes.NOTIFICATIONS) {
            NotificationsScreen(
                onBack = { navController.popBackStack() },
                onOpenLinkUrl = { url ->
                    val target = url.orEmpty()
                    when {
                        target.startsWith("/admin/chat") -> {
                            val ch = android.net.Uri.parse("https://local$target").getQueryParameter("channel")
                            val dm = android.net.Uri.parse("https://local$target").getQueryParameter("direct")
                            val msg = android.net.Uri.parse("https://local$target").getQueryParameter("message")
                            when {
                                !ch.isNullOrBlank() -> navController.navigate(Routes.chatChannel(ch, ch, msg))
                                !dm.isNullOrBlank() -> navController.navigate(Routes.chatDirect(dm, "گفتگوی مستقیم", msg))
                                else -> navController.navigate(Routes.CHAT_LIST)
                            }
                        }
                        target.contains("/hr") && target.contains("advance") ->
                            navController.navigate(Routes.ADVANCE_REQUESTS)
                        target.contains("/hr") || target.contains("/profile") ->
                            navController.navigate(Routes.LEAVE_REQUESTS)
                        target.contains("/wood-industry") ->
                            navController.navigate(Routes.WORKSHOP_STATION)
                        target.contains("/inbox") && (target.contains("office") || target.contains("secretariat")) ->
                            navController.navigate(Routes.OFFICE_KARTABL)
                        target.contains("/inbox") || target.contains("/work-tasks") ->
                            navController.navigate(Routes.WORK_TASKS)
                    }
                },
            )
        }

        // کارتابل اداری، درخواست‌ها و ارجاعات دبیرخانه (فاز ۵)
        composable(Routes.OFFICE_KARTABL) {
            OfficeKartablScreen(
                onBack = { navController.popBackStack() },
            )
        }
    }
}
