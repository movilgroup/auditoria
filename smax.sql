CREATE TABLE IF NOT EXISTS reclamos_smax (
  numero TEXT PRIMARY KEY,
  descripcion TEXT NOT NULL,
  creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  creado_por TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS reclamos_smax_recientes
  ON reclamos_smax (creado_en DESC, numero DESC);

-- Formulario estructurado; se conserva la tabla anterior para el historial.
CREATE TABLE IF NOT EXISTS reclamos_smax_gestion (
  numero TEXT PRIMARY KEY,
  supervisor TEXT NOT NULL,
  caminante TEXT NOT NULL,
  tipo_reclamo TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('Pendiente', 'Enviado', 'Terminado', 'Sin cierre')),
  etapas TEXT NOT NULL,
  fecha_cierre TEXT,
  creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  creado_por TEXT NOT NULL,
  CHECK ((estado = 'Terminado' AND fecha_cierre IS NOT NULL)
      OR (estado <> 'Terminado' AND fecha_cierre IS NULL))
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS reclamos_smax_gestion_recientes
  ON reclamos_smax_gestion (creado_en DESC, numero DESC);

-- ID correlativo propio, distinto del número SMAX.
CREATE TABLE IF NOT EXISTS reclamos_smax_ids (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero TEXT NOT NULL UNIQUE
);

CREATE TRIGGER IF NOT EXISTS reclamos_smax_identificar
AFTER INSERT ON reclamos_smax
BEGIN
  INSERT INTO reclamos_smax_ids (numero) VALUES (NEW.numero) ON CONFLICT(numero) DO NOTHING;
END;

CREATE TRIGGER IF NOT EXISTS reclamos_smax_gestion_identificar
AFTER INSERT ON reclamos_smax_gestion
BEGIN
  INSERT INTO reclamos_smax_ids (numero) VALUES (NEW.numero) ON CONFLICT(numero) DO NOTHING;
END;

-- Si se corrige el número SMAX, el reclamo conserva su ID original.
CREATE TRIGGER IF NOT EXISTS reclamos_smax_gestion_renombrar
AFTER UPDATE OF numero ON reclamos_smax_gestion
WHEN OLD.numero <> NEW.numero
BEGIN
  UPDATE reclamos_smax_ids SET numero = NEW.numero WHERE numero = OLD.numero;
END;

INSERT INTO reclamos_smax_ids (numero)
SELECT historial.numero
FROM (
  SELECT numero, creado_en FROM reclamos_smax
  UNION ALL
  SELECT numero, creado_en FROM reclamos_smax_gestion
) AS historial
WHERE NOT EXISTS (SELECT 1 FROM reclamos_smax_ids AS ids WHERE ids.numero = historial.numero)
GROUP BY historial.numero
ORDER BY MIN(historial.creado_en), historial.numero
ON CONFLICT(numero) DO NOTHING;
