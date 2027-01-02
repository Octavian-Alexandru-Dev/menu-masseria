package app.sala

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BridgeMessageTest {
    private fun parse(text: String?) = BridgeMessage.parse(text)

    @Test fun `capisce le richieste della pagina`() {
        assertEquals(BridgeMessage.Hello, parse("""{"type":"hello"}"""))
        assertEquals(BridgeMessage.SpeechStart("it-IT"), parse("""{"type":"speech.start"}"""))
        assertEquals(BridgeMessage.Share("Oggi: 3 tavoli"), parse("""{"type":"share","text":"Oggi: 3 tavoli"}"""))
        assertEquals(BridgeMessage.KeepAwake(true), parse("""{"type":"keepAwake","on":true}"""))
        assertEquals(BridgeMessage.BackDone(4, true), parse("""{"type":"back.done","id":4,"handled":true}"""))
        assertEquals(BridgeMessage.ReadLabel("e30="), parse("""{"type":"label.read","image":"e30="}"""))
        assertEquals(BridgeMessage.Bars(0xFFFAF7F2.toInt()), parse("""{"type":"bars","color":"#faf7f2"}"""))
    }

    @Test fun `la voce riceve i nomi da riconoscere, pochi e corti`() {
        assertEquals(BridgeMessage.SpeechStart("it-IT", listOf("Gaglioppo", "Cirò rosso"), 5), parse("""{"type":"speech.start","max":5,"phrases":["Gaglioppo"," ","Cirò rosso"]}"""))
        val many = JSONObject().put("type", "speech.start").put("max", 99).put("phrases", org.json.JSONArray(List(500) { "x".repeat(300) })).toString()
        val message = parse(many) as BridgeMessage.SpeechStart
        assertEquals(5, message.max)
        assertEquals(200, message.phrases.size)
        assertEquals(80, message.phrases.first().length)
    }

    @Test fun `ignora ciò che non conosce o non sta in piedi`() {
        listOf(null, "", "ciao", "[]", """{"type":"cancella-tutto"}""", """{"type":"share","text":" "}""", """{"type":"bars","color":"red"}""")
            .forEach { assertNull("$it", parse(it)) }
    }

    @Test fun `il nome di un file non è mai un percorso`() {
        assertEquals(BridgeMessage.Save("-..-dati-app.json", "application/json", "e30="), parse("""{"type":"save","name":"/../dati/app.json","mime":"application/json","data":"e30="}"""))
        assertEquals("ore dicembre.csv", BridgeMessage.safeFileName("ore dicembre.csv"))
        assertEquals("file", BridgeMessage.safeFileName(" .. "))
        assertEquals("application/octet-stream", (parse("""{"type":"save","name":"a","mime":"a b; c","data":""}""") as BridgeMessage.Save).mime)
    }

    @Test fun `le risposte sono JSON anche con virgolette e accenti`() {
        val json = JSONObject(BridgeMessage.reply("speech.result", "text" to "un \"caffè\""))
        assertEquals("speech.result", json.getString("type"))
        assertEquals("un \"caffè\"", json.getString("text"))
    }

    @Test fun `ora e batteria si leggono su ogni sfondo`() {
        assertTrue(BridgeMessage.isLight(0xFFFFFFFF.toInt()))
        assertFalse(BridgeMessage.isLight(0xFF1A1410.toInt()))
    }
}
