package com.warehouseos.operator.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.KioskOperatorOptionDto
import com.warehouseos.operator.data.repository.KioskOperatorRepository
import com.warehouseos.operator.data.repository.KioskOperatorSessionState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class KioskPinDialogUiState(
    val operators: List<KioskOperatorOptionDto> = emptyList(),
    val isLoadingOperators: Boolean = false,
    val isVerifying: Boolean = false,
    val error: String? = null,
)

@HiltViewModel
class KioskSessionViewModel @Inject constructor(
    private val repo: KioskOperatorRepository,
) : ViewModel() {
    val sessionState: StateFlow<KioskOperatorSessionState> = repo.sessionState

    private val _dialogState = MutableStateFlow(KioskPinDialogUiState())
    val dialogState: StateFlow<KioskPinDialogUiState> = _dialogState.asStateFlow()

    fun loadOperators() {
        viewModelScope.launch {
            _dialogState.update { it.copy(isLoadingOperators = true, error = null) }
            when (val res = repo.listOperators()) {
                is ApiResult.Success -> _dialogState.update {
                    it.copy(isLoadingOperators = false, operators = res.data)
                }
                is ApiResult.ServerError -> _dialogState.update {
                    it.copy(isLoadingOperators = false, error = res.message)
                }
                is ApiResult.NetworkError -> _dialogState.update {
                    it.copy(isLoadingOperators = false, error = "اتصال به سرور برقرار نشد.")
                }
                ApiResult.Unauthorized -> _dialogState.update {
                    it.copy(isLoadingOperators = false, error = "نشست اصلی ایستگاه منقضی شده است.")
                }
            }
        }
    }

    fun verifyPin(employeeId: String, pin: String) {
        viewModelScope.launch {
            _dialogState.update { it.copy(isVerifying = true, error = null) }
            when (val res = repo.verifyPin(employeeId, pin)) {
                is ApiResult.Success -> _dialogState.update {
                    it.copy(isVerifying = false, error = null)
                }
                is ApiResult.ServerError -> _dialogState.update {
                    it.copy(isVerifying = false, error = res.message)
                }
                is ApiResult.NetworkError -> _dialogState.update {
                    it.copy(isVerifying = false, error = "خطا در برقراری ارتباط با سرور")
                }
                ApiResult.Unauthorized -> _dialogState.update {
                    it.copy(isVerifying = false, error = "نشست ایستگاه منقضی شده است")
                }
            }
        }
    }

    fun endShift() {
        repo.clearActiveOperator()
        _dialogState.update { KioskPinDialogUiState() }
    }

    fun clearError() {
        _dialogState.update { it.copy(error = null) }
    }
}

/**
 * دیالوگ تمدید PIN اپراتور در میانهٔ شیفت روی تمام صفحات کارگاهی.
 *
 * هنگام انقضای توکن کوتاه‌عمر `X-Operator-Token` روی تبلت مشترک، بدون نیاز به خروج
 * از صفحهٔ جاری کارگاه ظاهر می‌شود تا اپراتور دوباره PIN بزند یا نوبت را ببندد.
 */
@Composable
fun KioskPinExpiredDialog(
    viewModel: KioskSessionViewModel = hiltViewModel(),
) {
    val session by viewModel.sessionState.collectAsState()
    val dialog by viewModel.dialogState.collectAsState()

    val expiredOp = session.expiredOperator
    if (!session.isExpired || expiredOp == null) return

    var pickingOtherOperator by remember(expiredOp.employeeId) { mutableStateOf(false) }
    var targetEmployeeId by remember(expiredOp.employeeId) { mutableStateOf(expiredOp.employeeId) }
    var targetEmployeeName by remember(expiredOp.employeeId) { mutableStateOf(expiredOp.fullName) }
    var pinInput by remember(expiredOp.employeeId, targetEmployeeId) { mutableStateOf("") }

    LaunchedEffect(pickingOtherOperator) {
        if (pickingOtherOperator && dialog.operators.isEmpty()) {
            viewModel.loadOperators()
        }
    }

    AlertDialog(
        onDismissRequest = { /* جلوگیری از بسته شدن تصادفی تا تمدید پین یا پایان نوبت */ },
        icon = {
            Icon(
                imageVector = Icons.Filled.Warning,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.error,
            )
        },
        title = {
            Text(
                text = if (pickingOtherOperator) "انتخاب اپراتور دیگر" else "تمدید PIN اپراتور",
                fontWeight = FontWeight.Bold,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "اعتبار پین «${targetEmployeeName}» به پایان رسیده است. برای ثبت عملیات جدید با هویت فردی، پین را وارد کنید.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                dialog.error?.let { err ->
                    Text(
                        text = err,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }

                if (pickingOtherOperator) {
                    if (dialog.isLoadingOperators) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            Text("در حال دریافت فهرست اپراتورها...")
                        }
                    } else {
                        LazyColumn(
                            modifier = Modifier.heightIn(max = 220.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            items(dialog.operators, key = { it.employeeId }) { op ->
                                Surface(
                                    onClick = {
                                        targetEmployeeId = op.employeeId
                                        targetEmployeeName = op.fullName
                                        pinInput = ""
                                        pickingOtherOperator = false
                                        viewModel.clearError()
                                    },
                                    shape = RoundedCornerShape(10.dp),
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(op.fullName, fontWeight = FontWeight.SemiBold)
                                        if (op.hasKioskPin) {
                                            Icon(
                                                Icons.Filled.Lock,
                                                contentDescription = null,
                                                modifier = Modifier.size(16.dp),
                                                tint = MaterialTheme.colorScheme.primary,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                    TextButton(onClick = { pickingOtherOperator = false }) {
                        Text("بازگشت به ورود PIN")
                    }
                } else {
                    OutlinedTextField(
                        value = pinInput,
                        onValueChange = { next ->
                            pinInput = KioskOperatorRepository.normalizePinDigits(next).take(6)
                        },
                        label = { Text("کد PIN (۴ تا ۶ رقم)") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(2.dp))
                    TextButton(onClick = {
                        viewModel.clearError()
                        pickingOtherOperator = true
                    }) {
                        Text("تغییر اپراتور")
                    }
                }
            }
        },
        confirmButton = {
            if (!pickingOtherOperator) {
                TextButton(
                    enabled = !dialog.isVerifying && pinInput.length >= 4,
                    onClick = { viewModel.verifyPin(targetEmployeeId, pinInput) },
                ) {
                    Text(if (dialog.isVerifying) "در حال بررسی..." else "تأیید و ادامه")
                }
            }
        },
        dismissButton = {
            OutlinedButton(
                enabled = !dialog.isVerifying,
                onClick = { viewModel.endShift() },
            ) {
                Text("پایان نوبت اپراتور")
            }
        },
    )
}
