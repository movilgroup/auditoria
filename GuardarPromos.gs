const PLANILLA_PROMOS = '14-2Ckyvn9vVv-NCQzeSb7as-j33Ttk2CfpbgQUHZWh0';
const PESTANA_PROMOS = 'Seguimiento';
const OPCIONES_PROMO = ['$5.000', 'Carga $4.000 y llevate $9.000', 'Carga $5.000 y llevate $9.000'];

function doPost(evento) {
  const responder = datos => ContentService.createTextOutput(JSON.stringify(datos))
    .setMimeType(ContentService.MimeType.JSON);

  try {
    const { token, carga } = JSON.parse(evento.postData.contents);
    const tokenPrivado = PropertiesService.getScriptProperties().getProperty('PROMOS_TOKEN');
    if (!tokenPrivado || token !== tokenPrivado) return responder({ error: 'unauthorized' });
    if (!cargaValida(carga)) return responder({ error: 'invalid_record' });

    const bloqueo = LockService.getScriptLock();
    bloqueo.waitLock(10000);
    try {
      const hoja = SpreadsheetApp.openById(PLANILLA_PROMOS).getSheetByName(PESTANA_PROMOS);
      const ultimaFila = hoja.getLastRow();
      if (hoja.getRange('I1').getValue() !== 'ID de carga') return responder({ error: 'invalid_headers' });
      const repetida = ultimaFila > 1 && hoja.getRange(2, 9, ultimaFila - 1, 1)
        .createTextFinder(carga.id).matchEntireCell(true).findNext();
      if (!repetida) {
        const valores = [carga.fecha, carga.vendedor, carga.supervisor, carga.zona,
          carga.codigoPSR, carga.lote, carga.linea, carga.promo, carga.id];
        const fila = hoja.getRange(ultimaFila + 1, 1, 1, valores.length);
        fila.setNumberFormat('@');
        fila.setValues([valores.map(valor => /^[=+\-@]/.test(valor) ? "'" + valor : valor)]);
        SpreadsheetApp.flush();
      }
      return responder({ id: carga.id });
    } finally {
      bloqueo.releaseLock();
    }
  } catch {
    return responder({ error: 'save_failed' });
  }
}

function cargaValida(carga) {
  if (!carga || typeof carga !== 'object') return false;
  const campos = ['fecha', 'vendedor', 'supervisor', 'zona', 'codigoPSR', 'lote', 'linea', 'promo', 'id'];
  return campos.every(campo => typeof carga[campo] === 'string' && carga[campo].trim() && carga[campo].length <= 200)
    && /^\d{4}-\d{2}-\d{2}$/.test(carga.fecha)
    && /^[A-Z]{3}[0-9]{4}$/.test(carga.lote)
    && /^[0-9]{10}$/.test(carga.linea)
    && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(carga.id)
    && OPCIONES_PROMO.includes(carga.promo);
}
