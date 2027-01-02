package app.sala

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import org.json.JSONArray

/**
 * Ascolta una frase, solo dopo che la pagina lo ha chiesto (il pulsante
 * premuto). Il permesso si chiede la prima volta: quando arriva il pulsante è
 * già stato lasciato, quindi non si ascolta e si dice di riprovare.
 */
class Speech(
    private val context: Context,
    private val askPermission: () -> Unit,
    private val tell: (type: String, data: Array<out Pair<String, Any>>) -> Unit,
) : RecognitionListener {
    private var recognizer: SpeechRecognizer? = null

    fun start(message: BridgeMessage.SpeechStart) {
        cancel()
        when {
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED -> askPermission()
            !SpeechRecognizer.isRecognitionAvailable(context) -> fail(SpeechErrors.NOT_AVAILABLE)
            else -> listen(message)
        }
    }

    fun permissionAnswered(granted: Boolean) = fail(if (granted) SpeechErrors.PERMISSION_GRANTED else SpeechErrors.NOT_ALLOWED)

    /** Il pulsante è stato lasciato: si aspetta il testo di ciò che è stato detto. */
    fun stop() { recognizer?.stopListening() }

    /** Si smette subito e si butta via. */
    fun cancel() {
        recognizer?.apply { cancel(); destroy() }
        recognizer = null
    }

    /** L'app non si vede più: il microfono si spegne e la pagina lo sa. */
    fun interrupt() {
        if (recognizer == null) return
        fail("aborted") // così la pagina non riprende ad ascoltare
    }

    private fun listen(message: BridgeMessage.SpeechStart) {
        val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, message.language)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, message.max)
        // I nomi dei piatti: il telefono li preferisce a parole che suonano uguali (da Android 13).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && message.phrases.isNotEmpty()) {
            request.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, ArrayList(message.phrases))
        }
        // Senza rete capisce il telefono da solo, se ha scaricato la lingua; con la rete capisce meglio.
        if (!online()) request.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        recognizer = SpeechRecognizer.createSpeechRecognizer(context).also {
            it.setRecognitionListener(this)
            it.startListening(request)
        }
    }

    private fun online(): Boolean = context.getSystemService(ConnectivityManager::class.java)?.activeNetwork != null

    private fun send(type: String, vararg data: Pair<String, Any>) = tell(type, data)

    private fun fail(error: String) {
        cancel()
        send("speech.error", "error" to error)
        send("speech.end")
    }

    private fun Bundle?.texts(): List<String> =
        this?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty().filter { it.isNotBlank() }

    override fun onPartialResults(partialResults: Bundle?) {
        partialResults.texts().firstOrNull()?.let { send("speech.partial", "text" to it) }
    }

    override fun onResults(results: Bundle?) {
        val texts = results.texts()
        cancel()
        if (texts.isNotEmpty()) send("speech.result", "text" to texts.first(), "alternatives" to JSONArray(texts.drop(1)))
        send("speech.end")
    }

    override fun onError(error: Int) = fail(SpeechErrors.webName(error))

    override fun onReadyForSpeech(params: Bundle?) = Unit
    override fun onBeginningOfSpeech() = Unit
    override fun onRmsChanged(rmsdB: Float) = Unit
    override fun onBufferReceived(buffer: ByteArray?) = Unit
    override fun onEndOfSpeech() = Unit
    override fun onEvent(eventType: Int, params: Bundle?) = Unit
}
