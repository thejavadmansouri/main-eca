package com.warehouseos.operator.di

import com.warehouseos.operator.data.chat.ChatAttachmentFileAccess
import com.warehouseos.operator.data.chat.ChatMediaCacheCleaner
import com.warehouseos.operator.data.chat.ChatMediaStore
import com.warehouseos.operator.data.notifications.WorkAlertCoordinator
import com.warehouseos.operator.data.notifications.WorkTaskWatcher
import com.warehouseos.operator.data.notifications.WorkTaskWatcherController
import com.warehouseos.operator.data.repository.KioskOperatorRepository
import com.warehouseos.operator.data.repository.PhotoQueue
import com.warehouseos.operator.data.repository.PhotoRepository
import com.warehouseos.operator.data.session.DefaultSessionCleanup
import com.warehouseos.operator.data.session.KioskOperatorCleaner
import com.warehouseos.operator.data.session.SessionCleanup
import com.warehouseos.operator.data.session.WorkAlertResetter
import com.warehouseos.operator.data.settings.AppSettings
import com.warehouseos.operator.data.settings.CatalogReadyFlag
import com.warehouseos.operator.data.settings.SettingsStore
import com.warehouseos.operator.data.settings.WorkshopHardwareSettings
import com.warehouseos.operator.data.sync.PhotoUploadRequester
import com.warehouseos.operator.data.sync.PhotoUploadScheduler
import com.warehouseos.operator.data.sync.SyncRequester
import com.warehouseos.operator.data.sync.SyncScheduler
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

/**
 * Repository/plumbing bindings. [SyncRequester] is bound to the WorkManager-backed
 * [SyncScheduler]; repositories depend on the interface so unit tests can fake
 * the "sync later" call without an Android context.
 */
@Module
@InstallIn(SingletonComponent::class)
abstract class RepositoryModule {

    @Binds
    @Singleton
    abstract fun bindSyncRequester(impl: SyncScheduler): SyncRequester

    @Binds
    @Singleton
    abstract fun bindPhotoQueue(impl: PhotoRepository): PhotoQueue

    @Binds
    @Singleton
    abstract fun bindPhotoUploadRequester(impl: PhotoUploadScheduler): PhotoUploadRequester

    @Binds
    @Singleton
    abstract fun bindCatalogReadyFlag(impl: SettingsStore): CatalogReadyFlag

    @Binds
    @Singleton
    abstract fun bindAppSettings(impl: SettingsStore): AppSettings

    @Binds
    @Singleton
    abstract fun bindWorkshopHardwareSettings(impl: SettingsStore): WorkshopHardwareSettings

    @Binds
    @Singleton
    abstract fun bindWorkTaskWatcher(impl: WorkTaskWatcherController): WorkTaskWatcher

    @Binds
    @Singleton
    abstract fun bindSessionCleanup(impl: DefaultSessionCleanup): SessionCleanup

    @Binds
    @Singleton
    abstract fun bindKioskOperatorCleaner(impl: KioskOperatorRepository): KioskOperatorCleaner

    @Binds
    @Singleton
    abstract fun bindWorkAlertResetter(impl: WorkAlertCoordinator): WorkAlertResetter

    @Binds
    @Singleton
    abstract fun bindChatMediaCacheCleaner(impl: ChatMediaStore): ChatMediaCacheCleaner

    @Binds
    @Singleton
    abstract fun bindChatAttachmentFileAccess(impl: ChatMediaStore): ChatAttachmentFileAccess
}
