package com.warehouseos.operator

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.lifecycle.lifecycleScope
import com.warehouseos.operator.data.notifications.WorkTaskWatcher
import com.warehouseos.operator.data.repository.SessionRepository
import com.warehouseos.operator.data.session.AuthEventBus
import com.warehouseos.operator.data.session.SecureTokenStore
import com.warehouseos.operator.data.session.SessionCleanup
import com.warehouseos.operator.ui.navigation.OperatorNavGraph
import com.warehouseos.operator.ui.theme.WarehouseOperatorTheme
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Single-activity host. All screens are Compose destinations under [OperatorNavGraph].
 *
 * Also owns two cross-cutting pieces of the pick-task alert flow:
 *  - requests POST_NOTIFICATIONS on Android 13+ so new-task alerts can ring
 *  - forwards notification taps that ask to open the pick-task list
 *    (see [EXTRA_OPEN_PICK_TASKS]) into the nav graph
 */
@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    @Inject
    lateinit var authEventBus: AuthEventBus

    @Inject
    lateinit var tokenStore: SecureTokenStore

    @Inject
    lateinit var sessionRepository: SessionRepository

    @Inject
    lateinit var watcher: WorkTaskWatcher

    @Inject
    lateinit var sessionCleanup: SessionCleanup

    /** Set by a notification tap; consumed by [OperatorNavGraph] to open PickTasks. */
    private val openPickTasks = MutableStateFlow(false)

    /** Set by a chat notification tap (`channel:<id>` or `direct:<userId>`). */
    private val openChatTarget = MutableStateFlow<String?>(null)

    /** Set by a staff-notification tap to open NotificationsScreen. */
    private val openNotifications = MutableStateFlow(false)

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {
            // Denied is fine — alerts degrade silently; everything else still works.
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        handleIntent(intent)
        setContent {
            WarehouseOperatorTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    OperatorNavGraph(
                        openPickTasks = openPickTasks,
                        onPickTasksHandled = { openPickTasks.value = false },
                        openChatTarget = openChatTarget,
                        onChatTargetHandled = { openChatTarget.value = null },
                        openNotifications = openNotifications,
                        onNotificationsHandled = { openNotifications.value = false },
                        authEvents = authEventBus.events,
                        onUnauthorized = {
                            val previousUserId = tokenStore.currentUserId()
                            watcher.stop()
                            sessionRepository.endShift()
                            tokenStore.clear()
                            lifecycleScope.launch {
                                sessionCleanup.onSessionEnded(previousUserId)
                            }
                        },
                    )
                }
                // Heads-up pick alerts need the notification permission on 13+.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    val launcher = remember { notificationPermissionLauncher }
                    LaunchedEffect(Unit) {
                        launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        if (intent?.getBooleanExtra(EXTRA_OPEN_PICK_TASKS, false) == true) {
            openPickTasks.value = true
        }
        val chatChannel = intent?.getStringExtra(EXTRA_OPEN_CHAT_CHANNEL)
        val chatDirect = intent?.getStringExtra(EXTRA_OPEN_CHAT_DIRECT)
        if (!chatChannel.isNullOrBlank()) {
            openChatTarget.value = "channel:$chatChannel"
        } else if (!chatDirect.isNullOrBlank()) {
            openChatTarget.value = "direct:$chatDirect"
        }
        if (intent?.getBooleanExtra(EXTRA_OPEN_NOTIFICATIONS, false) == true) {
            openNotifications.value = true
        }
    }

    companion object {
        const val EXTRA_OPEN_PICK_TASKS = "extra_open_pick_tasks"
        const val EXTRA_OPEN_CHAT_CHANNEL = "extra_open_chat_channel"
        const val EXTRA_OPEN_CHAT_DIRECT = "extra_open_chat_direct"
        const val EXTRA_OPEN_NOTIFICATIONS = "extra_open_notifications"
    }
}
