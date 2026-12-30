package app.sala

/**
 * Il tasto indietro: prima lo si chiede alla pagina (che chiude ciò che è
 * aperto), poi si torna alla pagina di prima, poi si esce lasciando l'app
 * com'è. Se la pagina non risponde non si resta bloccati.
 */
class BackKey(
    private val canAskPage: () -> Boolean,
    private val askPage: (id: Int) -> Unit,
    private val later: (ms: Long, run: () -> Unit) -> Unit,
    private val goBackOrLeave: () -> Unit,
) {
    private var lastId = 0
    private var waitingFor = NOBODY

    fun pressed() {
        if (waitingFor != NOBODY) return // due tocchi veloci: uno alla volta
        if (!canAskPage()) { goBackOrLeave(); return }
        val id = ++lastId
        waitingFor = id
        askPage(id)
        later(ANSWER_MS) { answered(id, handled = false) }
    }

    fun answered(id: Int, handled: Boolean) {
        if (id != waitingFor) return
        waitingFor = NOBODY
        if (!handled) goBackOrLeave()
    }

    companion object {
        const val ANSWER_MS = 700L
        private const val NOBODY = 0
    }
}
