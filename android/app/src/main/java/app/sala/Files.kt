package app.sala

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.util.Base64
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import android.webkit.WebChromeClient.FileChooserParams
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.core.content.FileProvider
import java.io.File

/**
 * Foto e file: sceglierli (o scattare una foto) e salvarne uno fatto dall'app.
 * Apre sempre le schermate del telefono, che danno solo ciò che si è scelto:
 * così non servono permessi per la fotocamera né per la memoria.
 */
class Files(private val activity: ComponentActivity, private val onSaved: (Boolean) -> Unit) {
    private var waiting: ValueCallback<Array<Uri>>? = null
    private var photo: File? = null
    private var toSave: ByteArray? = null

    private val chooser = activity.registerForActivityResult(StartActivityForResult()) { result ->
        val chosen = if (result.resultCode == Activity.RESULT_OK) urisOf(result.data) ?: takenPhoto() else null
        waiting?.onReceiveValue(chosen)
        waiting = null
    }

    private val saver = activity.registerForActivityResult(StartActivityForResult()) { result ->
        val target = result.data?.data?.takeIf { result.resultCode == Activity.RESULT_OK }
        val data = toSave
        toSave = null
        if (target == null) { onSaved(false); return@registerForActivityResult } // ci ha ripensato
        val saved = data != null && runCatching {
            checkNotNull(activity.contentResolver.openOutputStream(target, "wt")).use { it.write(data) }
        }.isSuccess
        say(if (saved) R.string.file_saved else R.string.file_not_saved)
        onSaved(saved)
    }

    /** Le foto già mandate non servono più. */
    fun cleanUp() { photosFolder().listFiles()?.forEach { it.delete() } }

    fun choose(callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
        waiting?.onReceiveValue(null)
        waiting = callback
        val types = FileTypes.mimes(params.acceptTypes.toList()) { MimeTypeMap.getSingleton().getMimeTypeFromExtension(it) }
        val pick = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(types.singleOrNull() ?: "*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
        if (types.size > 1) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
        photo = null
        val open = if (FileTypes.wantsPhoto(types)) {
            Intent.createChooser(pick, activity.getString(R.string.photo_or_file))
                .putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(cameraIntent()))
        } else pick
        return try {
            chooser.launch(open)
            true
        } catch (_: ActivityNotFoundException) {
            waiting = null
            say(R.string.no_app)
            false
        }
    }

    fun save(name: String, mime: String, base64: String) {
        toSave = try { Base64.decode(base64, Base64.DEFAULT) } catch (_: IllegalArgumentException) { null }
        if (toSave == null) { say(R.string.file_not_saved); onSaved(false); return }
        try {
            saver.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name))
        } catch (_: ActivityNotFoundException) {
            toSave = null
            say(R.string.no_app)
            onSaved(false)
        }
    }

    private fun cameraIntent(): Intent {
        val file = File(photosFolder().apply { mkdirs() }, "foto-${System.currentTimeMillis()}.jpg")
        val target = FileProvider.getUriForFile(activity, "${activity.packageName}.photos", file)
        photo = file
        return Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, target)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            .apply { clipData = ClipData.newRawUri(null, target) }
    }

    private fun takenPhoto(): Array<Uri>? = photo?.takeIf { it.length() > 0 }
        ?.let { arrayOf(FileProvider.getUriForFile(activity, "${activity.packageName}.photos", it)) }

    private fun urisOf(data: Intent?): Array<Uri>? {
        val several = data?.clipData?.let { clip -> List(clip.itemCount) { clip.getItemAt(it).uri } }.orEmpty().filterNotNull()
        return (several.ifEmpty { listOfNotNull(data?.data) }).filter { it.scheme == "content" }.ifEmpty { null }?.toTypedArray()
    }

    private fun photosFolder() = File(activity.cacheDir, "photos")
    private fun say(text: Int) = Toast.makeText(activity, text, Toast.LENGTH_LONG).show()
}
