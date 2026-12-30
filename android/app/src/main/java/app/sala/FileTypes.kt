package app.sala

// Cosa accetta un campo per i file: "image/*", ".json,application/json"…
object FileTypes {
    /** mimeOf: da un'estensione ("json") al tipo, o null. Vuoto: va bene tutto. */
    fun mimes(accept: List<String>, mimeOf: (String) -> String?): List<String> =
        accept.flatMap { it.split(',') }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
            .mapNotNull { if (it.startsWith(".")) mimeOf(it.drop(1)) else it.takeIf { type -> '/' in type } }
            .distinct()

    fun wantsPhoto(mimes: List<String>): Boolean = mimes.any { it.startsWith("image/") }
}
