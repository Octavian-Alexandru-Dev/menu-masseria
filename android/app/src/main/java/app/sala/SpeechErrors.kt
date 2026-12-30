package app.sala

import android.speech.SpeechRecognizer

/** Gli errori di Android con i nomi che la pagina conosce già dal browser (src/useSpeech.js). */
object SpeechErrors {
    const val PERMISSION_GRANTED = "permission-granted"
    const val NOT_ALLOWED = "not-allowed"
    const val NOT_AVAILABLE = "service-not-allowed"

    fun webName(code: Int): String = when (code) {
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
        SpeechRecognizer.ERROR_SERVER, SpeechRecognizer.ERROR_SERVER_DISCONNECTED -> "network"
        SpeechRecognizer.ERROR_AUDIO -> "audio-capture"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> NOT_AVAILABLE
        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "language-not-supported"
        else -> "no-speech"
    }
}
