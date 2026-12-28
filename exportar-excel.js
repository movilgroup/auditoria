export async function descargarExcel({ encabezados, filas, anchos, nombreHoja, archivo }) {
  const { utils, writeFileXLSX } = await import("https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs");
  const hoja = utils.aoa_to_sheet([encabezados, ...filas]);
  hoja["!cols"] = anchos.map(wch => ({ wch }));
  hoja["!autofilter"] = { ref: hoja["!ref"] };
  const libro = utils.book_new();
  utils.book_append_sheet(libro, hoja, nombreHoja);
  writeFileXLSX(libro, archivo, { compression: true });
}
