package app.sala

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

/**
 * Legge il testo di una foto sul telefono, senza rete: il modello è dentro
 * l'app, la foto non parte e non si salva. Dice solo le righe; cosa vogliono
 * dire (lotto, scadenza…) lo decide la pagina, che si aggiorna da sola.
 */
class Label(private val tell: (lines: List<String>, error: String) -> Unit) {
    private val reader by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
    private var used = false

    fun read(base64: String) {
        val photo = photoFrom(base64) ?: return tell(emptyList(), "photo")
        used = true
        reader.process(InputImage.fromBitmap(photo, 0))
            .addOnSuccessListener { tell(linesOf(it), "") }
            .addOnFailureListener { tell(emptyList(), "reader") }
    }

    fun close() { if (used) reader.close() }

    private fun photoFrom(base64: String): Bitmap? = runCatching {
        val bytes = Base64.decode(base64, Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
    }.getOrNull()

    /** Dall'alto in basso, come si legge l'etichetta. */
    private fun linesOf(text: Text): List<String> =
        text.textBlocks.flatMap { it.lines }.sortedBy { it.boundingBox?.top ?: 0 }.map { it.text }
}
