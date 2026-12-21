package com.warehouseos.operator.ui.screens.checklists

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.MyActiveShiftChecklistsResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistItemRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistRequestDto
import com.warehouseos.operator.data.repository.ShiftChecklistRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ShiftChecklistsScreenState(
    val isLoading: Boolean = true,
    val isSubmitting: Boolean = false,
    val data: MyActiveShiftChecklistsResponseDto? = null,
    val error: String? = null,
    val message: String? = null,
)

@HiltViewModel
class ShiftChecklistsViewModel @Inject constructor(
    private val repository: ShiftChecklistRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ShiftChecklistsScreenState())
    val uiState: StateFlow<ShiftChecklistsScreenState> = _uiState.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            when (val res = repository.fetchMyActive(deviceType = "MOBILE")) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(isLoading = false, data = res.data, error = null)
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isLoading = false, error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isLoading = false, error = "اتصال به سرور برقرار نشد.")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isLoading = false, error = "نشست منقضی شده است.")
                }
            }
        }
    }

    fun submit(
        templateId: String,
        items: List<SubmitShiftChecklistItemRequestDto>,
        note: String?,
        finalize: Boolean,
        onDone: () -> Unit = {},
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, error = null, message = null) }
            val workDate = _uiState.value.data?.workDate
            when (
                val res = repository.submitChecklist(
                    templateId = templateId,
                    body = SubmitShiftChecklistRequestDto(
                        workDate = workDate,
                        deviceType = "MOBILE",
                        note = note,
                        finalize = finalize,
                        items = items,
                    ),
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            message = if (finalize) "چک‌لیست با موفقیت تکمیل شد." else "پیش‌نویس ذخیره شد.",
                        )
                    }
                    refresh()
                    if (finalize) onDone()
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isSubmitting = false, error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isSubmitting = false, error = "خطا در ارتباط با سرور.")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isSubmitting = false, error = "نشست منقضی شده است.")
                }
            }
        }
    }

    fun clearError() {
        _uiState.update { it.copy(error = null) }
    }
}
