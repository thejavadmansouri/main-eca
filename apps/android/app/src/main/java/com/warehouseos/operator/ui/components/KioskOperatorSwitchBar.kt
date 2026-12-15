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
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import com.warehouseos.operator.data.remote.dto.ActiveKioskOperatorDto
import com.warehouseos.operator.data.remote.dto.KioskOperatorOptionDto
import com.warehouseos.operator.data.repository.KioskOperatorRepository
import com.warehouseos.operator.data.repository.KioskOperatorSessionState

/**
 * نوار فشرده تعویض سریع اپراتور روی تبلت مشترک کارگاه (DEC-02).
 *
 * با لمس «تغییر اپراتور»، فهرست پرسنل دارای PIN نمایش داده می‌شود و با ورود PIN
 * ۴ تا ۶ رقمی، توکن امضاشده `X-Operator-Token` برای عملیات ایستگاه فعال می‌گردد.
 */
@Composable
fun KioskOperatorSwitchBar(
    activeOperator: ActiveKioskOperatorDto?,
    operators: List<KioskOperatorOptionDto>,
    isLoadingOperators: Boolean,
    isVerifying: Boolean,
    error: String?,
    onOpenSelector: () -> Unit,
    onVerifyPin: (employeeId: String, pin: String) -> Unit,
    onClearOperator: () -> Unit,
    onClearError: () -> Unit,
    modifier: Modifier = Modifier,
    isDialogOpen: Boolean? = null,
    onDismissDialog: (() -> Unit)? = null,
    sessionState: KioskOperatorSessionState = KioskOperatorSessionState(activeOperator = activeOperator),
) {
    var localDialogOpen by remember { mutableStateOf(false) }
    var awaitVerifyResult by remember { mutableStateOf(false) }
    var selectedOption by remember { mutableStateOf<KioskOperatorOptionDto?>(null) }
    var pinInput by remember { mutableStateOf("") }

    val dialogOpen = isDialogOpen ?: localDialogOpen
    val closeDialog: () -> Unit = {
        awaitVerifyResult = false
        selectedOption = null
        pinInput = ""
        if (onDismissDialog != null) {
            onDismissDialog()
        } else {
            localDialogOpen = false
        }
    }

    // در حالت غیرکنترلی، دیالوگ فقط پس از اتمام موفق بررسی پین بسته می‌شود و هنگام خطا باز می‌ماند (STAB-32).
    LaunchedEffect(isVerifying, error, awaitVerifyResult, isDialogOpen) {
        if (isDialogOpen == null && awaitVerifyResult && !isVerifying) {
            awaitVerifyResult = false
            if (error == null) {
                localDialogOpen = false
                selectedOption = null
                pinInput = ""
            }
        }
    }

    // هنگام بسته شدن دیالوگ از سمت ViewModel (پس از موفقیت)، فیلدهای داخلی پاک شوند.
    LaunchedEffect(dialogOpen) {
        if (!dialogOpen) {
            awaitVerifyResult = false
            selectedOption = null
            pinInput = ""
        }
    }

    val expiredOperator = sessionState.expiredOperator
    val isExpiringSoon = sessionState.isExpiringSoon()

    Surface(
        shape = RoundedCornerShape(Dimens.corner),
        color = when {
            expiredOperator != null -> MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.7f)
            isExpiringSoon -> MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.7f)
            activeOperator != null -> MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f)
            else -> MaterialTheme.colorScheme.surfaceContainer
        },
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = Icons.Filled.Badge,
                contentDescription = null,
                tint = if (expiredOperator != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(22.dp),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = when {
                        expiredOperator != null -> "اعتبار پین ${expiredOperator.fullName} تمام شد"
                        activeOperator != null -> "اپراتور فعال: ${activeOperator.fullName}"
                        else -> "حالت تبلت مشترک • اپراتور انتخاب نشده"
                    },
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = when {
                        expiredOperator != null -> "برای ادامه ثبت عملیات کارگاهی، دوباره پین وارد کنید یا نوبت را ببندید"
                        isExpiringSoon -> "نوبت اپراتور رو به پایان است — برای جلوگیری از وقفه، پین را تمدید کنید"
                        else -> activeOperator?.jobTitle?.takeIf { it.isNotBlank() }
                            ?: "برای ثبت دقیق عامل کار روی تبلت مشترک، با PIN وارد شوید"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (expiredOperator != null) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                )
            }
            if (activeOperator != null || expiredOperator != null) {
                IconButton(onClick = onClearOperator) {
                    Icon(Icons.Filled.Close, contentDescription = "پاک کردن اپراتور فعال")
                }
            }
            OutlinedButton(
                onClick = {
                    selectedOption = null
                    pinInput = ""
                    awaitVerifyResult = false
                    onClearError()
                    onOpenSelector()
                    if (isDialogOpen == null) {
                        localDialogOpen = true
                    }
                },
                modifier = Modifier.heightIn(min = 44.dp),
            ) {
                Icon(Icons.Filled.SwapHoriz, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(4.dp))
                Text(if (activeOperator != null) "تغییر" else "انتخاب اپراتور")
            }
        }
    }

    if (dialogOpen) {
        AlertDialog(
            onDismissRequest = { if (!isVerifying) closeDialog() },
            title = {
                Text(
                    if (selectedOption == null) "انتخاب اپراتور ایستگاه"
                    else "ورود PIN برای ${selectedOption?.fullName}",
                    fontWeight = FontWeight.Bold,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (error != null) {
                        Text(
                            text = error,
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    if (selectedOption == null) {
                        if (isLoadingOperators) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                                Text("در حال دریافت فهرست اپراتورها...")
                            }
                        } else if (operators.isEmpty()) {
                            Text(
                                "اپراتوری با PIN فعال در این واحد یافت نشد.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        } else {
                            LazyColumn(
                                modifier = Modifier.heightIn(max = 260.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                items(operators, key = { it.employeeId }) { op ->
                                    Surface(
                                        onClick = {
                                            selectedOption = op
                                            pinInput = ""
                                            onClearError()
                                        },
                                        shape = RoundedCornerShape(10.dp),
                                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .heightIn(min = 48.dp)
                                                .padding(horizontal = 12.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Column(Modifier.weight(1f)) {
                                                Text(op.fullName, fontWeight = FontWeight.SemiBold)
                                                val sub = listOfNotNull(
                                                    op.jobTitle.takeIf { it.isNotBlank() },
                                                    op.departmentName?.takeIf { it.isNotBlank() },
                                                ).joinToString(" • ")
                                                if (sub.isNotBlank()) {
                                                    Text(
                                                        sub,
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    )
                                                }
                                            }
                                            if (op.hasKioskPin) {
                                                Icon(
                                                    Icons.Filled.Lock,
                                                    contentDescription = "دارای PIN",
                                                    tint = MaterialTheme.colorScheme.primary,
                                                    modifier = Modifier.size(18.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    } else {
                        OutlinedTextField(
                            value = pinInput,
                            onValueChange = { next ->
                                // تبدیل ارقام فارسی/عربی به ASCII و حفظ حداکثر ۶ رقم (STAB-31)
                                val clean = KioskOperatorRepository.normalizePinDigits(next).take(6)
                                pinInput = clean
                            },
                            label = { Text("کد PIN (۴ تا ۶ رقم)") },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(2.dp))
                        TextButton(onClick = { selectedOption = null; pinInput = ""; onClearError() }) {
                            Text("تغییر فرد انتخاب‌شده")
                        }
                    }
                }
            },
            confirmButton = {
                if (selectedOption != null) {
                    TextButton(
                        enabled = !isVerifying && pinInput.length >= 4,
                        onClick = {
                            val target = selectedOption ?: return@TextButton
                            awaitVerifyResult = true
                            onVerifyPin(target.employeeId, pinInput)
                            // دیالوگ در لحظه کلیک بسته نمی‌شود تا در صورت خطای PIN پیام خطا نمایش داده شود (STAB-32).
                        },
                    ) {
                        Text(if (isVerifying) "در حال بررسی..." else "تأیید PIN")
                    }
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !isVerifying,
                    onClick = { closeDialog() },
                ) {
                    Text("بستن")
                }
            },
        )
    }
}
