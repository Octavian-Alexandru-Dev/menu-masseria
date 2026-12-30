package app.sala

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SitePolicyTest {
    private val policy = SitePolicy("https://menu.esempio.it/", listOf("https://haccp.esempio.it/", "https://bot.esempio.dev/"))

    private fun check(expected: Destination, vararg urls: String?) = urls.forEach { assertEquals("$it", expected, policy.destinationOf(it)) }

    @Test fun `i nostri siti si aprono dentro`() = check(
        Destination.INSIDE,
        "https://menu.esempio.it/?area=staff", "https://MENU.esempio.it:443/cameriere", "https://haccp.esempio.it/?utente=anna", "https://bot.esempio.dev/#accesso=abc",
    )

    @Test fun `gli altri si aprono fuori, anche quelli che ci somigliano`() = check(
        Destination.OUTSIDE,
        "https://wa.me/?text=ciao%20a%20tutti", "https://menu.esempio.it.altro.com/", "https://altro.com/menu.esempio.it", "https://menu.esempio.it@altro.com/",
        "https://menu.esempio.it:8443/", "http://menu.esempio.it/", "https://sotto.menu.esempio.it/", "tel:+390000000", "mailto:prova@esempio.it",
    )

    @Test fun `gli indirizzi che comandano il telefono non si aprono`() = check(
        Destination.NOWHERE,
        "intent://scan/#Intent;scheme=zxing;end", "file:///sdcard/x", "content://contacts", "javascript:alert(1)", "data:text/html,x", "about:blank",
        "https://menu.esempio.it\\@altro.com/", "", null,
    )

    @Test fun `origine con la porta solo quando serve`() {
        assertEquals("http://localhost:6173", SitePolicy.originOf("http://localhost:6173/?area=staff"))
        assertEquals("https://a.it", SitePolicy.originOf("https://a.it:443/x"))
        assertNull(SitePolicy.originOf("ftp://a.it/"))
        assertTrue(runCatching { SitePolicy("non un indirizzo", emptyList()) }.isFailure)
    }

    @Test fun `si parte dall'area del personale`() {
        assertEquals("https://menu.esempio.it/?area=staff", SitePolicy.staffUrl("https://menu.esempio.it/"))
        assertEquals("https://menu.esempio.it/?area=staff", SitePolicy.staffUrl("https://menu.esempio.it/?altro=1#x"))
    }
}
