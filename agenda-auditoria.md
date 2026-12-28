# Acceso y asignaciones de Auditoría

Auditoría valida las credenciales del lado del servidor con la pestaña privada `Rol` de Caminantes. El sitio no descarga esa pestaña ni guarda la clave. La sesión es revocable y dura hasta seis horas.

- **Supervisor:** ve Auditorías, Lotes, Promociones y Planificación limitados a su equipo en Auditoría. Puede asignar registros a sus caminantes.
- **Gerencia (Admin):** ve todos los equipos, puede asignar a cualquiera, filtrar las consultas de agenda por supervisor y vendedor y ver **SMAX**. La pestaña `Rol` admite `Admin` como alias de `Gerencia`.
- **Backoffice:** ve todos los equipos y puede ver **SMAX**. En Planificación puede consultar; no tiene permiso para asignar.

La agenda sigue usando la pestaña `Planificacion` que consulta Caminantes. Los informes heredados que ya leen fuentes públicas no quedan protegidos por este login; para restringirlos de verdad es necesario retirar el acceso público a esas fuentes y servir los datos desde un endpoint autenticado.

## Configuración

1. Creá un Apps Script propio de Auditoría y copiá [AccesoAuditoria.gs](./AccesoAuditoria.gs), [AgendaAuditoria.gs](./AgendaAuditoria.gs), [PadronPsrAuditoria.gs](./PadronPsrAuditoria.gs) y [SmaxAuditoria.gs](./SmaxAuditoria.gs) dentro del mismo proyecto. No cambies el Apps Script de Caminantes.
2. En las propiedades del proyecto podés configurar las siguientes opciones:
   - `AGENDA_PLANILLA_ID`: por defecto `1ICQXuGuZ8x4AQ-Zb7bZBxKIja3cFE0R4pA_Ajghdh4s` (planilla `Planificacion`). Para pruebas, indicá explícitamente el ID de la copia.
   - `AUDITORIA_PADRON_URL`: por defecto `https://raw.githubusercontent.com/maximilianobboo/auditoria/main/psragencia.json` (padrón [psragencia.json](./psragencia.json) de Auditoría). Si falla esta URL con la planilla de producción, se usa la copia incluida del 15/12/2026. Las planillas de prueba y las fuentes alternativas no usan esta copia.
   - `AUDITORIA_EQUIPOS_URL` (opcional): fuente alternativa de equipos en formato JSON. Si no se configura, se leen las columnas **Supervisor** y **Caminante** de la pestaña **Caminantes**, incluso para vendedores sin PSR.
   - `AUDITORIA_AGENDA_SECRETO`: solo en el Apps Script. El servidor conserva el secreto existente si tiene al menos 32 caracteres; si no, lo genera al preparar la primera asignación autorizada.
   - `AUDITORIA_AGENDAR_URL`: URL HTTPS de [Agendar](./agendar.html), usada al volver a Auditoría.
   - `AUDITORIA_ROL_PLANILLA_ID` (opcional): ID alternativo para pruebas; si no se indica, se usa la planilla Caminantes indicada para este proyecto.
   - `AUDITORIA_ALIAS_SUPERVISORES` (opcional): correcciones de nombres cuando `Caminante` en `Rol` no coincide con el nombre de supervisor del padrón o el identificador de las auditorías anteriores; por ejemplo, `{"miusuario":{"padron":"Nombre según el padrón","auditoria":"Grupo- Apellido, Nombre"}}`.

   Esta versión no requiere un configurador auxiliar. Si el despliegue anterior todavía pide las tres propiedades, publicá una nueva versión de la implementación existente. La cuenta propietaria del despliegue sigue necesitando permisos para editar `Planificacion` y leer `Caminantes`.
3. Implementá como aplicación web **ejecutada como propietario** para que los supervisores no necesiten acceso a la hoja de claves ni permiso para editar la planilla. Para el sitio estático, la URL debe admitir las solicitudes del formulario y del login sin autenticación previa de Google. El endpoint solo entrega datos y acepta asignaciones después de validar la sesión y el rol de Auditoría. Mantené privada la planilla de credenciales.
4. Colocá la URL `/exec` en [agenda-config.js](./agenda-config.js).

Probá primero con copias de las planillas. Verificá que Supervisor no pueda consultar ni asignar a otro equipo, que Gerencia pueda hacerlo y que Backoffice pueda consultar todos los equipos sin asignar. En Caminantes verificá la asignación con la cuenta del vendedor en la fecha elegida.

## Base de reclamos SMAX en Turso

1. En la organización de Turso del proyecto, creá una base libSQL, por ejemplo `auditoria-smax`. Podés usar el panel de Turso o `turso db create auditoria-smax`.
2. Ejecutá [smax.sql](./smax.sql) en esa base, incluso si ya ejecutaste la versión anterior. El esquema conserva los reclamos anteriores y les asigna un ID correlativo. La edición del número SMAX inicial requiere el nuevo trigger para conservar ese ID. Si ejecutás las sentencias por separado, ejecutá cada `CREATE TRIGGER … BEGIN … END;` como una sola sentencia. Turso asigna la fecha de carga y el usuario se toma de la sesión de Auditoría; ninguno cambia al editar.
3. Guardá `TURSO_AUTH_TOKEN` (token de la base con permisos de lectura, inserción y actualización) en **Propiedades del script** del proyecto de Auditoría. Se usa la base `auditoria-smax` de `movilgroup` por defecto; para otra base, configurá también `TURSO_DATABASE_URL` (URL `libsql://…turso.io` o `https://…turso.io`). No guardes el token en el repositorio ni en el HTML.
4. Publicá una nueva versión de la implementación existente. Verificá con un usuario de Gerencia o Backoffice que pueda abrir SMAX, guardar y editar un reclamo en la base de prueba. Un supervisor no debe poder abrir la sección ni consultar, guardar o editar reclamos. Los reclamos del formato anterior al formulario estructurado siguen disponibles en el historial, pero no son editables desde allí.
