package app.sala

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Cosa può chiedere una nostra pagina al telefono (elenco e significato: src/common/androidApp.js). */
sealed interface BridgeMessage {
    data object Hello : BridgeMessage
    /** phrases: i nomi che si possono dire (i piatti); max: quante ipotesi servono. */
    data class SpeechStart(val language: String, val phrases: List<String> = emptyList(), val max: Int = 1) : BridgeMessage
    data object SpeechStop : BridgeMessage
    data object SpeechAbort : BridgeMessage
    data class Share(val text: String) : BridgeMessage
    data class Save(val name: String, val mime: String, val base64: String) : BridgeMessage
    data object Print : BridgeMessage
    data class KeepAwake(val on: Boolean) : BridgeMessage
    data class Bars(val color: Int) : BridgeMessage
    data class ReadLabel(val base64: String) : BridgeMessage
    data class BackDone(val id: Int, val handled: Boolean) : BridgeMessage

    companion object {
        private const val MAX_PHRASES = 200

        /** null: un messaggio rotto, o di una versione più nuova del sito. Si ignora. */
        fun parse(text: String?): BridgeMessage? {
            val json = try { JSONObject(text ?: return null) } catch (_: JSONException) { return null }
            return when (json.optString("type")) {
                "hello" -> Hello
                "speech.start" -> SpeechStart(json.optString("lang").ifBlank { "it-IT" }, texts(json.optJSONArray("phrases")), json.optInt("max", 1).coerceIn(1, 5))
                "speech.stop" -> SpeechStop
                "speech.abort" -> SpeechAbort
                "share" -> json.optString("text").takeIf { it.isNotBlank() }?.let(::Share)
                "save" -> Save(safeFileName(json.optString("name")), safeMime(json.optString("mime")), json.optString("data"))
                "print" -> Print
                "keepAwake" -> KeepAwake(json.optBoolean("on"))
                "bars" -> parseColor(json.optString("color"))?.let(::Bars)
                "label.read" -> ReadLabel(json.optString("image"))
                "back.done" -> BackDone(json.optInt("id", -1), json.optBoolean("handled"))
                else -> null
            }
        }

        private fun texts(list: JSONArray?): List<String> =
            (0 until minOf(list?.length() ?: 0, MAX_PHRASES)).mapNotNull { list?.optString(it)?.trim()?.take(80)?.takeIf(String::isNotEmpty) }

        fun reply(type: String, vararg data: Pair<String, Any>): String =
            JSONObject().put("type", type).apply { data.forEach { (key, value) -> put(key, value) } }.toString()

        /** Solo un nome, mai un percorso. */
        fun safeFileName(name: String): String =
            name.replace(Regex("""[\\/:*?"<>|\p{Cntrl}]"""), "-").trim(' ', '.').take(100).ifBlank { "file" }

        private fun safeMime(mime: String): String =
            mime.takeIf { Regex("""[\w.+-]+/[\w.+-]+""").matches(it) } ?: "application/octet-stream"

        /** "#rrggbb" → colore opaco. */
        fun parseColor(hex: String): Int? =
            Regex("#([0-9a-fA-F]{6})").matchEntire(hex)?.let { (0xFF000000 or it.groupValues[1].toLong(16)).toInt() }

        /** Sfondo chiaro: ora e batteria si scrivono scure. */
        fun isLight(color: Int): Boolean =
            0.299 * (color shr 16 and 255) + 0.587 * (color shr 8 and 255) + 0.114 * (color and 255) >= 128
    }
}
