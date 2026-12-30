const sesionAuditoria = (() => {
  const claveSesion = "auditoria.token";
  const url = window.AUDITORIA_AGENDA_URL;
  const configurada = typeof url === "string" && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url);
  const pantallaEscritorio = window.matchMedia("(min-width: 64rem)");
  let perfilEscritorio = null;
  let moduloEscritorio;

  function actualizarEscritorio(perfil) {
    perfilEscritorio = perfil;
    if (!moduloEscritorio && (!perfil || !pantallaEscritorio.matches)) return;
    moduloEscritorio ??= import("./escritorio-auditoria.js?v=cabecera-escritorio");
    void moduloEscritorio.then(({ mostrarEscritorio }) => mostrarEscritorio(perfilEscritorio))
      .catch(() => { moduloEscritorio = undefined; });
  }

  pantallaEscritorio.addEventListener("change", () => actualizarEscritorio(perfilEscritorio));

  async function solicitar(accion, datos = {}) {
    if (!configurada) return { error: "configuracion" };
    try {
      const respuesta = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ accion, ...datos }),
        signal: AbortSignal.timeout(accion === "asignarAgenda" ? 60000 : 20000)
      });
      if (!respuesta.ok) return { error: "servicio" };
      return await respuesta.json();
    } catch {
      return { error: "servicio" };
    }
  }

  function normalizarNombre(nombre) {
    return String(nombre ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().split(/[\s,]+/).filter(Boolean).sort().join(" ");
  }

  function nombreDelSupervisor(grupo) {
    return normalizarNombre(grupo.slice(grupo.indexOf("-") + 1));
  }

  function equipoDeCategoria(padron, supervisor) {
    if (!padron || typeof padron !== "object") return null;
    if (Object.hasOwn(padron, supervisor) && Array.isArray(padron[supervisor])) return padron[supervisor];
    const nombre = nombreDelSupervisor(supervisor);
    const coincidencias = Object.entries(padron).filter(([grupo, equipo]) =>
      nombreDelSupervisor(grupo) === nombre && Array.isArray(equipo));
    return coincidencias.length === 1 ? coincidencias[0][1] : null;
  }

  async function cargarPadron(url) {
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!respuesta.ok) throw new Error("No se pudo cargar el equipo");
    return respuesta.json();
  }

  return {
    url, configurada,
    async esperarEscritorio() {
      await moduloEscritorio?.catch(() => {});
    },
    token: () => sessionStorage.getItem(claveSesion),
    async ingresar(usuario, clave) {
      const resultado = await solicitar("ingresar", { usuario, clave });
      if (resultado.token) {
        sessionStorage.setItem(claveSesion, resultado.token);
        actualizarEscritorio(resultado.perfil);
      }
      return resultado;
    },
    normalizarNombre,
    coincideSupervisor(nombre, grupo) {
      const supervisor = normalizarNombre(nombre);
      return Boolean(supervisor) && [normalizarNombre(grupo), nombreDelSupervisor(grupo)].includes(supervisor);
    },
    async alcanceLotes() {
      const resultado = await this.consultar("alcance");
      if (!["configuracion", "servicio"].includes(resultado.error)) return resultado;
      const sesion = await this.consultar();
      if (!sesion.perfil || sesion.perfil.rol !== "supervisor") return sesion;

      // El catálogo de lotes y este padrón pertenecen a Auditoría, no a la Agenda.
      const padron = await cargarPadron("supervisor-caminante.json");
      const equipo = equipoDeCategoria(padron, sesion.perfil.auditoria) ?? [];
      return { perfil: sesion.perfil, vendedores: equipo.map(normalizarNombre) };
    },
    async equipoAgenda() {
      const remoto = await this.consultar("equipo");
      const tienePsr = Array.isArray(remoto.psr);
      if (!tienePsr && !["configuracion", "servicio", "padronEquipo"].includes(remoto.error)) return remoto;
      if (tienePsr && Array.isArray(remoto.caminantes)) {
        const habilitada = remoto.puedeAsignar !== false;
        return { ...remoto, habilitados: habilitada ? remoto.caminantes : [],
          motivoGuardado: habilitada ? "" : "permisos" };
      }

      const sesion = tienePsr ? remoto : await this.consultar();
      if (!sesion.perfil || sesion.perfil.rol === "backoffice") return sesion;
      const padron = await cargarPadron("supervisor-caminante.json");
      const caminantes = sesion.perfil.rol === "gerencia" ? [...new Set(Object.values(padron).flat())]
        : equipoDeCategoria(padron, sesion.perfil.auditoria) ?? [];
      const nombres = new Set(caminantes.map(normalizarNombre));
      const registros = tienePsr ? remoto.psr : await cargarPadron("psragencia.json");
      const psr = registros.filter(registro => nombres.has(normalizarNombre(registro.Caminante)));
      const habilitados = tienePsr && remoto.puedeAsignar !== false ? psr.map(registro => registro.Caminante) : [];
      return { perfil: sesion.perfil, caminantes, psr, habilitados,
        motivoGuardado: tienePsr ? "version" : remoto.error };
    },
    async caminantesCategoria(supervisor, urlPadron) {
      const { perfil, error } = await this.consultar();
      if (["sesion", "permisos"].includes(error)) window.location.replace("index.html");
      if (!perfil) throw new Error("No se pudo verificar la sesión");
      const corresponde = this.coincideSupervisor(perfil.auditoria, supervisor);
      if (!supervisor || (perfil.rol === "supervisor" && !corresponde)) {
        window.location.replace("index.html#auditorias");
        throw new Error("Fuera del equipo");
      }
      // Las auditorías ya tienen su propio padrón y no dependen de las propiedades de Agenda.
      const padron = await cargarPadron(urlPadron).catch(() => null);
      const equipo = equipoDeCategoria(padron, supervisor);
      if (equipo) return equipo;
      return equipoDeCategoria(await cargarPadron("supervisor-caminante.json"), supervisor) ?? [];
    },
    async consultar(accion = "sesion", datos = {}) {
      const token = sessionStorage.getItem(claveSesion);
      if (!token) return { error: "sesion" };
      const resultado = await solicitar(accion, { ...datos, token });
      if (["sesion", "permisos"].includes(resultado.error) && sessionStorage.getItem(claveSesion) === token) {
        sessionStorage.removeItem(claveSesion);
        actualizarEscritorio(null);
      } else if (resultado.perfil && sessionStorage.getItem(claveSesion) === token) {
        actualizarEscritorio(resultado.perfil);
      }
      return resultado;
    },
    async salir() {
      const token = sessionStorage.getItem(claveSesion);
      sessionStorage.removeItem(claveSesion);
      actualizarEscritorio(null);
      if (token) await solicitar("salir", { token });
    }
  };
})();
