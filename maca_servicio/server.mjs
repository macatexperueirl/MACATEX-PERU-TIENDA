import http from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";

const PORT = Number(process.env.PORT || 3000);
const VERIFY_TOKEN = process.env.META_VERIFY_TOKEN || "";
const APP_SECRET = process.env.META_APP_SECRET || "";
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || "";
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || "";
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v23.0";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "";
const processed = new Map();
const conversations = new Map();

const prompt = await readFile(new URL("./PROMPT_VENTAS_WHATSAPP.md", import.meta.url), "utf8");

function json(res, status, data) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}
async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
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
async function askMaca(from, text) {
  if (!OPENAI_API_KEY || !OPENAI_MODEL) throw new Error("Falta configurar OPENAI_API_KEY u OPENAI_MODEL.");
  const history = conversations.get(from) || [];
  const input = [...history.slice(-8), { role: "user", content: text }];
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      instructions: prompt + "\n\nREGLA OPERATIVA: No tienes acceso todavía al inventario ni a Google Sheets. No inventes nombres, contenidos, precios, stock, fechas ni cobertura. Si preguntan por esos datos, indica que el equipo MACATEX debe confirmarlos y recopila la consulta. No confirmes pedidos ni pagos.",
      input
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Error al consultar el modelo.");
  const answer = (data.output || []).flatMap(item => item.content || [])
    .filter(item => item.type === "output_text").map(item => item.text).join("\n").trim();
  if (!answer) throw new Error("El modelo no devolvió texto.");
  conversations.set(from, [...input, { role: "assistant", content: answer }].slice(-10));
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
      const answer = await askMaca(msg.from, msg.text);
      await sendWhatsApp(msg.from, answer, msg.phoneNumberId);
    } catch (error) {
      console.error("Fallo atendiendo mensaje", msg.id, error.message);
      // No se envía una respuesta improvisada; el fallo queda registrado para revisión.
    }
  }
  if (processed.size > 5000) {
    const oldest = [...processed.keys()].slice(0, 1000);
    oldest.forEach(key => processed.delete(key));
  }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") return json(res, 200, { ok: true, service: "maca-servicio", mode: "scaffold-not-production" });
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
    const raw = await body(req);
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
