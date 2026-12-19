# Maca Servicio — implementación WhatsApp

## Alcance
Agente independiente para el número comercial **+51 939 843 420**. No modificar la rama `main`, la Maca del sitio web ni el número secundario **+51 930 523 654**.

## Avance realizado
- [x] Rama de desarrollo `maca-servicio-whatsapp`.
- [x] Instrucciones comerciales en `PROMPT_VENTAS_WHATSAPP.md`.
- [x] Primer backend Node.js en `server.mjs`.
- [x] Verificación inicial de webhook de Meta (GET).
- [x] Validación HMAC de firma entrante (POST).
- [x] Recepción de mensajes de texto y envío mediante WhatsApp Cloud API.
- [x] Conexión inicial con OpenAI Responses API.
- [x] Variables de entorno documentadas en `.env.example`; secretos excluidos mediante `.gitignore`.

## Estado real
**Prototipo de backend creado; todavía no está conectado ni desplegado. No está listo para atender clientes.**

Limitaciones antes de producción:
1. No está conectado a Google Sheets. No debe afirmar precios, contenido, stock, entregas ni condiciones actuales.
2. Deduplicación e historial están en memoria; se necesita almacenamiento persistente.
3. Solo procesa mensajes de texto. Falta manejar imágenes, audios, documentos y estados.
4. Faltan credenciales reales de Meta/OpenAI y hosting HTTPS.
5. Falta confirmar coexistencia con la aplicación móvil y el número existente.
6. Faltan límites de uso, monitoreo, retención de datos y derivación humana operativa.

## Requisitos para prueba técnica
- Node.js 20 o superior y hosting HTTPS accesible desde Meta.
- Token de verificación, App Secret, token de acceso y Phone Number ID de Meta.
- API Key de OpenAI y nombre de modelo habilitado.
- Configurar variables en el panel seguro del hosting; nunca en Git.
- Configurar en Meta el webhook `/webhook` y suscribir el evento `messages`.
- Copiar `.env.example` a `.env` solo para desarrollo. No subir `.env`.

## Ejecución local
```bash
npm run check
npm start
```
Comprobar `GET /health`. La prueba real de webhook requiere HTTPS y configuración de Meta.

## Política comercial y seguridad
- Maca orienta y recopila consultas; no confirma pedidos, reservas, stock, pagos ni fechas de entrega.
- No declara pagos verificados a partir de comprobantes.
- No solicita claves, PIN, CVV ni códigos bancarios.
- No revela datos de otros clientes.
- Deriva reclamos, pedidos especiales, descuentos y casos que requieran autorización.
- No guardar tokens, secretos ni códigos de verificación en Git.
- No publicar ni desplegar hasta completar pruebas y recibir autorización.

## Siguiente trabajo
1. Configurar entorno seguro de pruebas.
2. Integrar lectura de catálogo desde Google Sheets (solo lectura).
3. Persistir conversaciones y deduplicación.
4. Probar webhook, respuestas, errores y derivación con un número de prueba.
5. Revisar coexistencia con WhatsApp Business y autorizar activación.
