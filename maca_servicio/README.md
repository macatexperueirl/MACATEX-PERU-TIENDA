# Maca Servicio — implementación WhatsApp

## Alcance de esta rama
Desarrollar un agente de ventas independiente para WhatsApp, sin alterar la rama de producción `main`, la Maca del sitio web ni el número secundario de la socia.

## Configuración comercial acordada
- Número inicial: +51 939 843 420 (WhatsApp Business).
- Número +51 930 523 654: en espera; no migrar, verificar, registrar ni modificar.
- El agente puede orientar, recomendar y preparar solicitudes/cotizaciones.
- La confirmación definitiva de pedidos, stock, entregas y pagos requiere autorización humana.

## Componentes pendientes
1. Confirmar en Meta el estado de la cuenta de WhatsApp Business y la elegibilidad para Cloud API/coexistencia.
2. Definir el entorno de ejecución del webhook (Apps Script solo si cumple los requisitos de recepción, seguridad, respuesta y disponibilidad; de lo contrario, usar un backend HTTPS adecuado).
3. Implementar endpoint de verificación y recepción de eventos.
4. Validar autenticidad de las notificaciones entrantes y deduplicar mensajes por identificador.
5. Conectar el modelo de IA usando secretos guardados fuera del repositorio.
6. Consultar Google Sheets mediante funciones de solo lectura para catálogo y datos comerciales.
7. Implementar envío de respuestas mediante WhatsApp Cloud API.
8. Añadir derivación humana, registro de errores y protección contra operaciones duplicadas.
9. Ejecutar pruebas controladas antes de activar el número.

## Reglas de seguridad
- Nunca guardar tokens, app secrets, claves API ni códigos de verificación en Git.
- No incluir secretos en HTML público, archivos de configuración del sitio ni respuestas al usuario.
- No solicitar ni almacenar datos bancarios sensibles.
- No registrar pagos como verificados a partir de capturas o mensajes.
- No publicar ni desplegar hasta que el propietario revise las pruebas.
- No hacer cambios en la rama `main` como parte de este desarrollo.

## Estado
- [x] Rama de desarrollo creada: `maca-servicio-whatsapp`.
- [x] Instrucciones iniciales del agente: `PROMPT_VENTAS_WHATSAPP.md`.
- [ ] Verificar configuración de Meta y modalidad compatible con WhatsApp Business móvil.
- [ ] Implementar webhook y motor conversacional.
- [ ] Conectar catálogo con permisos mínimos.
- [ ] Probar, revisar y autorizar despliegue.
