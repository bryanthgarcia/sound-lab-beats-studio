# REGLA PERMANENTE DE PROTECCIÓN DE DATOS Y CUENTAS EXISTENTES – SOUND LAB BEATS

**OBLIGATORIO PARA TODAS LAS ACTUALIZACIONES PRESENTES Y FUTURAS.**

Sound Lab Beats es una plataforma en producción real. Todas las modificaciones futuras del código fuente, estilos, rutas o almacenamiento deben ser **estrictamente acumulativas** y cumplir sin excepción las siguientes diez reglas permanentes:

1. **Prohibición absoluta de eliminar cuentas existentes**
   - Nunca eliminar cuentas de compradores, vendedores, artistas, administradores ni la cuenta `OWNER` (`usr-owner`).
   - Nunca reemplazar cuentas existentes ni cambiar sus identificadores originales (`id`), correos o historial por cambios de código o diseño.

2. **Prohibición absoluta de crear cuentas ficticias o bots**
   - Nunca insertar compradores, vendedores, artistas, administradores ficticios, cuentas invisibles ni usuarios de demostración para rellenar listados.
   - Solo existen las cuentas registradas por personas reales o creadas legítimamente por el propietario.

3. **Protección de todas las configuraciones existentes**
   - Conservar intactas todas las configuraciones de la cuenta OWNER, perfiles de usuario, avatares, portadas, nombres, biografías, idioma, moneda, privacidad, notificaciones, tiendas de vendedores, productos, Feed/Reels, mensajes, seguidores, insignias, planes adquiridos, comisiones, pasarelas de pago (Wompi, Stripe, PayPal), recuperación de cuentas (SMTP/SMS) y ajustes administrativos.

4. **Protección permanente de fotografías y archivos multimedia**
   - Conservar intactos todos los archivos almacenados en `data/feed-media/` y `data/deliverables/` y sus referencias en base de datos.
   - Toda evolución del almacenamiento debe migrar y verificar la disponibilidad de los archivos existentes antes de cualquier cambio.

5. **Actualizaciones acumulativas sin pérdida de información**
   - Analizar siempre el código y datos existentes antes de modificar.
   - Modificar únicamente los archivos necesarios e integrar nuevas funciones sobre los datos existentes.

6. **Prohibido reiniciar o reemplazar la base de datos**
   - Nunca vaciar colecciones, sobrescribir `data/soundlab-store.json` con valores iniciales ni ejecutar scripts destructivos.
   - Todas las migraciones de esquema deben ser aditivas y retrocompatibles.

7. **Copias de seguridad verificables y recuperación**
   - Mantener respaldos verificados en `data/backups/` con suma SHA-256 y conteos de integridad.
   - Crear respaldo verificado antes de cualquier migración o restauración; ante cualquier riesgo, detener y recuperar la copia segura.

8. **Conservar la identidad real de los usuarios**
   - Preservar `id`, `email`, contraseña encriptada, `role`, fotografía, publicaciones, productos, historial de compras/ventas, insignias y preferencias personales.

9. **Verificación obligatoria después de cada actualización**
   - Ejecutar `npm run verify:data-protection` y verificar en el Panel de Propietario (`GET /api/owner/data-protection/verify`) que:
     - Todas las cuentas reales (`OWNER`, compradores, vendedores, artistas, administradores) permanecen intactas.
     - No existen cuentas ficticias o bots.
     - Fotografías, portadas, productos, publicaciones/Reels, insignias, planes y configuraciones permanecen íntegros y disponibles.
     - Existe al menos una copia de seguridad verificada y recuperable.

10. **Regla permanente de desarrollo**
    - Cada nueva mejora se suma a lo que ya existe en Sound Lab Beats. Nunca reconstruir desde cero ni sustituir datos reales por datos de prueba.
