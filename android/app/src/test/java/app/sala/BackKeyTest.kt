package app.sala

import org.junit.Assert.assertEquals
import org.junit.Test

class BackKeyTest {
    private var connected = true
    private val asked = mutableListOf<Int>()
    private val timers = mutableListOf<() -> Unit>()
    private var left = 0
    private val key = BackKey({ connected }, { asked += it }, { _, run -> timers += run }, { left++ })

    @Test fun `la pagina chiude ciò che è aperto e si resta dove si è`() {
        key.pressed()
        key.answered(asked.single(), handled = true)
        timers.forEach { it() } // il tempo scade dopo: non cambia niente
        assertEquals(0, left)
    }

    @Test fun `niente da chiudere, si torna indietro una volta sola`() {
        key.pressed()
        key.answered(asked.single(), handled = false)
        timers.forEach { it() }
        assertEquals(1, left)
    }

    @Test fun `pagina bloccata, si va indietro lo stesso e la risposta in ritardo non conta`() {
        key.pressed()
        timers.single()()
        key.answered(asked.single(), handled = false)
        assertEquals(1, left)
    }

    @Test fun `due tocchi veloci valgono uno, poi il tasto torna a funzionare`() {
        key.pressed(); key.pressed()
        assertEquals(1, asked.size)
        key.answered(asked[0], handled = true)
        key.pressed()
        assertEquals(2, asked.size)
    }

    @Test fun `su una pagina che non risponde mai non si aspetta`() {
        connected = false
        key.pressed()
        assertEquals(1, left)
    }
}
