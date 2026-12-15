package com.warehouseos.operator.ui.components

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BrokenImage
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun AuthenticatedEvidenceImage(
    photoUrl: String,
    loadBytes: suspend (String, String) -> ByteArray?,
    modifier: Modifier = Modifier,
    height: Dp = 140.dp,
    contentDescription: String = "تصویر مستندات",
) {
    var thumbBitmap by remember(photoUrl) { mutableStateOf<ImageBitmap?>(null) }
    var loading by remember(photoUrl) { mutableStateOf(true) }
    var showFullDialog by remember { mutableStateOf(false) }

    LaunchedEffect(photoUrl) {
        loading = true
        val bytes = loadBytes(photoUrl, "thumb")
        thumbBitmap = withContext(Dispatchers.Default) {
            bytes?.let { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() }
        }
        loading = false
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
            .clickable(enabled = thumbBitmap != null) { showFullDialog = true },
        contentAlignment = Alignment.Center,
    ) {
        when {
            loading -> CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
            thumbBitmap != null -> {
                Image(
                    bitmap = thumbBitmap!!,
                    contentDescription = contentDescription,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = Color.Black.copy(alpha = 0.55f),
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(8.dp),
                ) {
                    Icon(
                        Icons.Filled.ZoomIn,
                        contentDescription = "بزرگ‌نمایی عکس",
                        tint = Color.White,
                        modifier = Modifier
                            .padding(4.dp)
                            .size(18.dp),
                    )
                }
            }
            else -> Icon(
                Icons.Filled.BrokenImage,
                contentDescription = "تصویر در دسترس نیست",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }

    if (showFullDialog) {
        var fullBitmap by remember(photoUrl) { mutableStateOf(thumbBitmap) }
        LaunchedEffect(photoUrl) {
            val fullBytes = loadBytes(photoUrl, "full")
            val decoded = withContext(Dispatchers.Default) {
                fullBytes?.let { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() }
            }
            if (decoded != null) fullBitmap = decoded
        }
        Dialog(onDismissRequest = { showFullDialog = false }) {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = Color.Black,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(420.dp),
            ) {
                Box(Modifier.fillMaxSize()) {
                    fullBitmap?.let { bmp ->
                        Image(
                            bitmap = bmp,
                            contentDescription = contentDescription,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(8.dp),
                        )
                    }
                    IconButton(
                        onClick = { showFullDialog = false },
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(8.dp),
                    ) {
                        Icon(Icons.Filled.Close, contentDescription = "بستن", tint = Color.White)
                    }
                }
            }
        }
    }
}
