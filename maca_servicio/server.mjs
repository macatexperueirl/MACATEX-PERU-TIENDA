import http from "node:http";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

const PORT = Number(process.env.PORT || 3000);
const VERIFY_TOKEN = process.env.META_VERIFY_TOKEN || "";
const APP_SECRET = process.env.META_APP_SECRET || "";
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || "";
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || "";
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v23.0";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "";
const MACA_TEST_TOKEN = process.env.MACA_TEST_TOKEN || "";
const processed = new Map();
const conversations = new Map();

const prompt = await readFile(new URL("./PROMPT_VENTAS_WHATSAPP.md", import.meta.url), "utf8");

function json(res, status, data) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}
async function body(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("El cuerpo de la solicitud es demasiado grande.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}
function validSignature(raw, header) {
  if (!APP_SECRET || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from("sha256=" + createHmac("sha256", APP_SECRET).update(raw).digest("hex"));
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
function extractMessages(payload) {
  const out = [];
  for (const entry of payload.entry || []) for (const change of entry.changes || []) {
    const value = change.value || {};
    for (const message of value.messages || []) {
      if (message.type === "text" && message.text?.body) {
        out.push({ id: message.id, from: message.from, text: message.text.body, phoneNumberId: value.metadata?.phone_number_id });
      }
    }
  }
  return out;
}
async function askMaca(sessionId, text) {
  if (!OPENAI_API_KEY || !OPENAI_MODEL) throw new Error("Falta configurar OPENAI_API_KEY u OPENAI_MODEL.");
  const history = conversations.get(sessionId) || [];
  const input = [...history.slice(-8), { role: "user", content: text }];
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      instructions: prompt + "\n\nREGLA OPERATIVA: No tienes acceso todavía al inventario ni a Google Sheets. No inventes nombres, contenidos, precios, stock, fechas ni entregas. Si preguntan por esos datos, indica que el equipo MACATEX debe confirmarlos y recopila la consulta. No confirmes pedidos ni pagos.",
      input
    })
  });
  const data = await response.json();
  if (!response.ok) {
    const detail = data.error?.message || "Error al consultar el modelo.";
    console.error("OpenAI API error:", response.status, detail);
    throw new Error(response.status === 401 ? "La clave API fue rechazada. Revísala en Render." :
      response.status === 429 ? "La API no tiene cuota disponible o alcanzó un límite. Revisa la facturación y los límites del proyecto." :
      response.status >= 500 ? "El servicio de IA está temporalmente indisponible." : detail);
  }
  const answer = (data.output || []).flatMap(item => item.content || [])
    .filter(item => item.type === "output_text").map(item => item.text).join("\n").trim();
  if (!answer) throw new Error("El modelo no devolvió texto.");
  conversations.set(sessionId, [...input, { role: "assistant", content: answer }].slice(-10));
  return answer.slice(0, 4000);
}
async function sendWhatsApp(to, text, phoneNumberId) {
  const numberId = phoneNumberId || PHONE_NUMBER_ID;
  if (!WHATSAPP_TOKEN || !numberId) throw new Error("Falta configurar el token o el ID del número de WhatsApp.");
  const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${numberId}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${WHATSAPP_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body: text } })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Error al enviar mensaje por WhatsApp.");
  return data;
}
async function handleWebhook(payload) {
  for (const msg of extractMessages(payload)) {
    if (processed.has(msg.id)) continue;
    processed.set(msg.id, Date.now());
    try {
      const answer = await askMaca(`wa:${msg.from}`, msg.text);
      await sendWhatsApp(msg.from, answer, msg.phoneNumberId);
    } catch (error) {
      console.error("Fallo atendiendo mensaje", msg.id, error.message);
    }
  }
  if (processed.size > 5000) {
    const oldest = [...processed.keys()].slice(0, 1000);
    oldest.forEach(key => processed.delete(key));
  }
}
const testPage = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prueba privada de Maca</title>
<style>
body{font:16px Arial,sans-serif;background:#f6f6f6;margin:0;padding:24px;color:#222}
main{max-width:680px;margin:24px auto;background:white;padding:24px;border:1px solid #ddd;border-radius:12px}
h1{font-size:24px;margin-top:0}p{color:#555;line-height:1.45}
label{display:block;font-weight:600;margin:16px 0 6px}
input,textarea{box-sizing:border-box;width:100%;padding:12px;border:1px solid #bbb;border-radius:8px;font:inherit}
textarea{min-height:90px;resize:vertical}
button{margin-top:14px;background:#171717;color:white;border:0;border-radius:8px;padding:12px 18px;font:inherit;cursor:pointer}
button:disabled{opacity:.55;cursor:wait}
#answer{white-space:pre-wrap;background:#f3f3f3;border-radius:8px;padding:14px;margin-top:18px;min-height:48px}
.small{font-size:13px;color:#666}
</style></head><body><main>
<h1>Prueba privada de Maca</h1>
<p>Esta pantalla conversa con la IA sin enviar mensajes por WhatsApp. No consulta todavía el stock ni el catálogo de Google Sheets.</p>
<label for="token">Clave de prueba de Render</label><input id="token" type="password" autocomplete="off" placeholder="Pega aquí MACA_TEST_TOKEN">
<label for="message">Mensaje para Maca</label><textarea id="message">Hola, ¿sigue disponible la canasta de S/47?</textarea>
<button id="send">Enviar prueba</button><div id="answer" aria-live="polite">La respuesta aparecerá aquí.</div>
<p class="small">La clave se utiliza solo en esta pestaña y no se guarda. No uses aquí la clave de OpenAI ni tokens de WhatsApp.</p>
</main><script>
const button=document.getElementById("send"), answer=document.getElementById("answer");
button.addEventListener("click",async()=>{
 const token=document.getElementById("token").value.trim();
 const message=document.getElementById("message").value.trim();
 if(!token||!message){answer.textContent="Completa la clave de prueba y el mensaje.";return;}
 button.disabled=true;answer.textContent="Maca está pensando...";
 try{
  const response=await fetch("/test-chat",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+token},body:JSON.stringify({message,session:"browser-test"})});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"No se pudo completar la prueba.");
  answer.textContent=data.answer;
 }catch(error){answer.textContent="Error: "+error.message;}
 finally{button.disabled=false;}
});
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") {
    return json(res, 200, { ok: true, service: "maca-servicio", mode: "controlled-ai-test", aiConfigured: Boolean(OPENAI_API_KEY && OPENAI_MODEL), whatsappConfigured: Boolean(WHATSAPP_TOKEN && PHONE_NUMBER_ID), testConfigured: Boolean(MACA_TEST_TOKEN) });
  }
  if (req.method === "GET" && url.pathname === "/test") {
    if (!MACA_TEST_TOKEN) return json(res, 503, { error: "Falta configurar MACA_TEST_TOKEN en Render." });
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    return res.end(testPage);
  }
  if (req.method === "POST" && url.pathname === "/test-chat") {
    if (!MACA_TEST_TOKEN) return json(res, 503, { error: "Falta configurar MACA_TEST_TOKEN en Render." });
    if (!safeEqual(req.headers.authorization?.replace(/^Bearer\s+/i, ""), MACA_TEST_TOKEN)) return json(res, 401, { error: "Clave de prueba incorrecta." });
    let payload;
    try { payload = JSON.parse((await body(req, 16 * 1024)).toString("utf8")); }
    catch (error) { return json(res, 400, { error: error.message.includes("grande") ? error.message : "JSON no válido." }); }
    const message = typeof payload.message === "string" ? payload.message.trim() : "";
    const session = typeof payload.session === "string" && /^[a-zA-Z0-9_-]{1,50}$/.test(payload.session) ? payload.session : randomUUID();
    if (!message || message.length > 2000) return json(res, 400, { error: "Escribe un mensaje de 1 a 2000 caracteres." });
    try {
      const answer = await askMaca(`test:${session}`, message);
      return json(res, 200, { ok: true, answer });
    } catch (error) {
      console.error("Fallo en prueba privada:", error.message);
      return json(res, 502, { error: error.message });
    }
  }
  if (req.method === "GET" && url.pathname === "/webhook") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    if (mode === "subscribe" && token && token === VERIFY_TOKEN) {
      res.writeHead(200, { "content-type": "text/plain" }); return res.end(challenge || "");
    }
    return json(res, 403, { error: "Verificación no autorizada." });
  }
  if (req.method === "POST" && url.pathname === "/webhook") {
    let raw;
    try { raw = await body(req); } catch (error) { return json(res, 413, { error: error.message }); }
    if (!validSignature(raw, req.headers["x-hub-signature-256"])) return json(res, 401, { error: "Firma no válida." });
    let payload;
    try { payload = JSON.parse(raw.toString("utf8")); } catch { return json(res, 400, { error: "JSON no válido." }); }
    json(res, 200, { received: true });
    setImmediate(() => handleWebhook(payload).catch(err => console.error("Webhook error", err.message)));
    return;
  }
  return json(res, 404, { error: "Not found" });
});
server.listen(PORT, () => console.log(`Maca Servicio escuchando en puerto ${PORT}`));
