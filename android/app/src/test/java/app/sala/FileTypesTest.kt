package app.sala

import android.speech.SpeechRecognizer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FileTypesTest {
    private fun mimes(vararg accept: String) = FileTypes.mimes(accept.toList()) { mapOf("json" to "application/json")[it] }

    @Test fun `estensioni e tipi, senza doppioni`() {
        assertEquals(listOf("application/json"), mimes("application/json,.json"))
        assertEquals(listOf("image/*"), mimes("image/*"))
        assertEquals(emptyList<String>(), mimes("", ".boh", "boh"))
    }

    @Test fun `la fotocamera solo dove si aspetta una foto`() {
        assertTrue(FileTypes.wantsPhoto(mimes("image/*")))
        assertFalse(FileTypes.wantsPhoto(mimes(".json")))
        assertFalse(FileTypes.wantsPhoto(mimes("")))
    }

    @Test fun `gli errori della voce hanno i nomi del browser`() {
        assertEquals("network", SpeechErrors.webName(SpeechRecognizer.ERROR_NETWORK_TIMEOUT))
        assertEquals("no-speech", SpeechErrors.webName(SpeechRecognizer.ERROR_NO_MATCH))
        assertEquals("audio-capture", SpeechErrors.webName(SpeechRecognizer.ERROR_AUDIO))
        assertEquals("language-not-supported", SpeechErrors.webName(SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE))
        assertEquals("no-speech", SpeechErrors.webName(999))
    }
}
