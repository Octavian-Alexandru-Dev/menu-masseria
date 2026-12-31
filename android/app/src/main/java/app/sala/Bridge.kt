package app.sala

import android.annotation.SuppressLint
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * Il filo con la pagina: `window.mdpAndroid`, che Android dà solo all'origine
 * del menù, dove sta anche l'HACCP (non all'assistente né a un riquadro dentro la pagina).
 * Su un telefono con un WebView troppo vecchio non c'è: l'app funziona come un
 * browser senza voce né condivisione.
 */
class Bridge(private val menuOrigin: String, private val onMessage: (BridgeMessage) -> Unit) {
    private var page: JavaScriptReplyProxy? = null

    /** La pagina aperta è la nostra e sa rispondere. */
    val connected get() = page != null

    @SuppressLint("RequiresFeature")
    fun attach(webView: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(webView, "mdpAndroid", setOf(menuOrigin)) { _, message, _, isMainFrame, reply ->
            val request = BridgeMessage.parse(message.data)
            if (!isMainFrame || request == null) return@addWebMessageListener
            if (request is BridgeMessage.Hello) page = reply
            onMessage(request)
        }
    }

    /** Si cambia pagina: quella di prima non risponde più. */
    fun detach() { page = null }

    @SuppressLint("RequiresFeature")
    fun tell(type: String, vararg data: Pair<String, Any>) { page?.postMessage(BridgeMessage.reply(type, *data)) }
}
