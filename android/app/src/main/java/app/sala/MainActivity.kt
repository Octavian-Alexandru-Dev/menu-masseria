package app.sala

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.os.Message
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray

/** L'app del personale: Sala, HACCP e assistente a tutto schermo, più ciò che solo il telefono sa fare. */
class MainActivity : ComponentActivity() {
    private val policy = SitePolicy(BuildConfig.MENU_URL, BuildConfig.SISTER_URLS.split(' ').filter { it.isNotBlank() })
    private val bridge = Bridge(policy.menuOrigin, ::onMessage)
    private val files = Files(this) { saved -> bridge.tell("save.done", "ok" to saved) }
    private val label = Label { lines, error -> bridge.tell("label.done", "lines" to JSONArray(lines), "error" to error) }
    private val back = BackKey(
        canAskPage = { bridge.connected && !offline },
        askPage = { bridge.tell("back", "id" to it) },
        later = { ms, run -> root.postDelayed(run, ms) },
        goBackOrLeave = { if (webView.canGoBack()) webView.goBack() else moveTaskToBack(true) },
    )
    private val speech: Speech by lazy { Speech(this, { speechPermission.launch(Manifest.permission.RECORD_AUDIO) }, { type, data -> bridge.tell(type, *data) }) }
    private val speechPermission = registerForActivityResult(RequestPermission()) { speech.permissionAnswered(it) }
    private val recordPermission = registerForActivityResult(RequestPermission()) { granted -> answerRecording(granted) }
    private var recording: PermissionRequest? = null

    private lateinit var root: View
    private lateinit var offlineView: View
    private lateinit var retry: Button
    private lateinit var webView: WebView
    private var offline = false
    private var failed = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.main)
        root = findViewById(R.id.root)
        offlineView = findViewById(R.id.offline)
        retry = findViewById(R.id.retry)
        keepClearOfBarsAndKeyboard()
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        webView = createWebView()
        findViewById<FrameLayout>(R.id.page).addView(webView, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        retry.setOnClickListener {
            retry.isEnabled = false
            retry.setText(R.string.offline_retrying)
            if (webView.url == null) openStart() else webView.reload()
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = back.pressed()
        })
        if (savedInstanceState == null) files.cleanUp()
        if (savedInstanceState?.let(webView::restoreState) == null) openStart()
    }

    private fun openStart() = webView.loadUrl(SitePolicy.staffUrl(BuildConfig.MENU_URL))

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onStart() { super.onStart(); webView.onResume() }

    /** Fuori dallo schermo non si ascolta e non si fa niente. */
    override fun onStop() {
        speech.interrupt()
        webView.onPause()
        CookieManager.getInstance().flush()
        super.onStop()
    }

    override fun onDestroy() {
        speech.cancel()
        label.close()
        (webView.parent as? FrameLayout)?.removeView(webView)
        webView.destroy()
        super.onDestroy()
    }

    private fun keepClearOfBarsAndKeyboard() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val space = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(space.left, space.top, space.right, space.bottom)
            WindowInsetsCompat.CONSUMED
        }
        colorBars(ContextCompat.getColor(this, R.color.page))
    }

    /** Dietro all'ora e ai tasti del telefono si vede lo sfondo: ha il colore delle barre dell'app. */
    private fun colorBars(color: Int) {
        root.setBackgroundColor(color)
        WindowCompat.getInsetsController(window, root).apply {
            isAppearanceLightStatusBars = BridgeMessage.isLight(color)
            isAppearanceLightNavigationBars = BridgeMessage.isLight(color)
        }
    }

    private fun onMessage(message: BridgeMessage) {
        when (message) {
            BridgeMessage.Hello -> bridge.tell("hello", "version" to BuildConfig.VERSION_NAME, "name" to getString(R.string.app_name), "can" to JSONArray(CAN))
            is BridgeMessage.SpeechStart -> speech.start(message.language)
            BridgeMessage.SpeechStop -> speech.stop()
            BridgeMessage.SpeechAbort -> speech.cancel()
            is BridgeMessage.Share -> startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, message.text), null))
            is BridgeMessage.Save -> files.save(message.name, message.mime, message.base64)
            BridgeMessage.Print -> print()
            is BridgeMessage.KeepAwake -> keepAwake(message.on)
            is BridgeMessage.Bars -> colorBars(message.color)
            is BridgeMessage.ReadLabel -> label.read(message.base64)
            is BridgeMessage.BackDone -> back.answered(message.id, message.handled)
        }
    }

    private fun keepAwake(on: Boolean) =
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

    private fun print() {
        val name = getString(R.string.app_name)
        getSystemService(PrintManager::class.java)?.print(name, webView.createPrintDocumentAdapter(name), PrintAttributes.Builder().build())
    }

    /** true: ci ha pensato il telefono, la pagina non cambia. */
    private fun openElsewhere(uri: Uri): Boolean = when (policy.destinationOf(uri.toString())) {
        Destination.INSIDE -> false
        Destination.NOWHERE -> true
        Destination.OUTSIDE -> {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
            } catch (_: ActivityNotFoundException) {
                Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show()
            }
            true
        }
    }

    private fun showOffline(on: Boolean) {
        offline = on
        offlineView.visibility = if (on) View.VISIBLE else View.GONE
        webView.visibility = if (on) View.INVISIBLE else View.VISIBLE
        retry.isEnabled = true
        retry.setText(R.string.offline_retry)
    }

    private fun answerRecording(granted: Boolean) {
        val request = recording ?: return
        recording = null
        if (granted) request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else request.deny()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() = WebView(this).apply {
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setGeolocationEnabled(false)
            setSupportMultipleWindows(true) // le finestre nuove passano da onCreateWindow
            javaScriptCanOpenWindowsAutomatically = true
            mediaPlaybackRequiresUserGesture = false // i video della guida partono dopo un tocco, a file caricato
            setSupportZoom(false)
            textZoom = 100 // la grandezza si sceglie nell'app: Profilo › Zoom
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        overScrollMode = View.OVER_SCROLL_NEVER
        webViewClient = PageClient()
        webChromeClient = PageChrome()
        setDownloadListener { url, _, _, _, _ ->
            if (SitePolicy.schemeOf(url) == "https") startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            else Toast.makeText(this@MainActivity, R.string.file_browser_only, Toast.LENGTH_LONG).show()
        }
        bridge.attach(this)
    }

    private inner class PageClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            request.isForMainFrame && openElsewhere(request.url)

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            failed = false
            bridge.detach()
            speech.cancel()
            keepAwake(false)
        }

        override fun onPageFinished(view: WebView, url: String?) = showOffline(failed)

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) fail()
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (request.isForMainFrame && response.statusCode >= 500) fail()
        }

        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            handler.cancel() // mai «continua comunque»
            fail()
        }

        private fun fail() { failed = true; showOffline(true) }

        /** Poca memoria: Android chiude la pagina. Si riparte da capo invece di chiudere l'app. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }
    }

    private inner class PageChrome : WebChromeClient() {
        override fun onPermissionRequest(request: PermissionRequest) {
            val wanted = PermissionRequest.RESOURCE_AUDIO_CAPTURE in request.resources
            if (!wanted || !policy.isOurs(request.origin.toString()) || recording != null) { request.deny(); return }
            recording = request
            if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) answerRecording(true)
            else recordPermission.launch(Manifest.permission.RECORD_AUDIO)
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) { if (recording === request) recording = null }

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean =
            files.choose(callback, params)

        /** Una finestra nuova: i nostri siti prendono il posto della pagina (indietro ci torna), gli altri si aprono fuori. */
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
            val door = WebView(this@MainActivity)
            door.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                    if (request.url.scheme == "about") return false // aperta vuota: l'indirizzo arriva dopo
                    if (!openElsewhere(request.url)) webView.loadUrl(request.url.toString())
                    door.post { door.destroy() }
                    return true
                }
            }
            (resultMsg.obj as WebView.WebViewTransport).webView = door
            resultMsg.sendToTarget()
            return true
        }
    }

    private companion object {
        /** Cosa sa fare in più quest'app: la pagina mostra il pulsante solo se c'è (androidCan). */
        val CAN = listOf("label")
    }
}
