package app.sala

import java.net.URI

/** Dove si apre un indirizzo: dentro l'app solo i nostri siti, il resto fuori o da nessuna parte. */
enum class Destination { INSIDE, OUTSIDE, NOWHERE }

/** menuUrl: il menù, l'unico che parla con il telefono. sisterUrls: le altre nostre app (HACCP, assistente). */
class SitePolicy(menuUrl: String, sisterUrls: List<String>) {
    val menuOrigin: String = requireNotNull(originOf(menuUrl)) { "Indirizzo del menù non valido: $menuUrl" }
    private val ours = setOf(menuOrigin) + sisterUrls.mapNotNull(::originOf)

    fun isOurs(url: String?): Boolean = originOf(url) in ours

    fun destinationOf(url: String?): Destination = when {
        isOurs(url) -> Destination.INSIDE
        schemeOf(url) in OUTSIDE_SCHEMES -> Destination.OUTSIDE
        else -> Destination.NOWHERE
    }

    companion object {
        /** Il browser, il telefono, i messaggi. Mai `intent:`, `file:`, `content:` o `javascript:`. */
        private val OUTSIDE_SCHEMES = setOf("https", "http", "tel", "mailto", "sms", "whatsapp", "geo")
        private val DEFAULT_PORTS = mapOf("https" to 443, "http" to 80)

        private fun parse(url: String?): URI? = try { url?.let(::URI) } catch (_: Exception) { null }

        fun schemeOf(url: String?): String? = parse(url)?.scheme?.lowercase()

        /** "https://sito.it" o "http://localhost:4173"; null se non è un indirizzo del web. */
        fun originOf(url: String?): String? {
            val uri = parse(url) ?: return null
            val scheme = uri.scheme?.lowercase()
            val default = DEFAULT_PORTS[scheme] ?: return null
            val host = uri.host?.lowercase() ?: return null
            val port = if (uri.port == -1 || uri.port == default) "" else ":${uri.port}"
            return "$scheme://$host$port"
        }

        /** L'area del personale, da cui parte l'app. */
        fun staffUrl(menuUrl: String): String = menuUrl.substringBefore('?').substringBefore('#') + "?area=staff"
    }
}
