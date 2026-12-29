const secciones = [
  { titulo: "Inicio", enlace: "index.html#inicio", paginas: ["index.html#inicio"] },
  { titulo: "Auditorías", enlace: "index.html#auditorias", paginas: [
    "index.html#auditorias", "auditoria.html", "acompanamiento.html", "clausurado.html", "prospecto.html"
  ] },
  { titulo: "Lotes", enlace: "Lotes.html", paginas: ["lotes.html"] },
  { titulo: "Promociones", enlace: "promociones.html", paginas: ["promociones.html"] },
  { titulo: "Planificación", enlace: "planificacion.html", paginas: ["planificacion.html", "agendar.html", "consulta-agenda.html"] },
  { titulo: "SMAX", enlace: "index.html#reclamos-smax", paginas: ["index.html#reclamos-smax"], restringida: true }
];

let barra;
let perfilVisual;
let enlaces;

function actualizarUbicacion() {
  const archivo = location.pathname.split("/").pop().toLowerCase() || "index.html";
  const pagina = archivo === "index.html" ? archivo + (location.hash || "#inicio") : archivo;
  for (const [seccion, enlace] of enlaces) {
    if (seccion.paginas.includes(pagina)) enlace.setAttribute("aria-current", "page");
    else enlace.removeAttribute("aria-current");
  }
}

function crearBarra() {
  barra = document.createElement("aside");
  barra.className = "barra-escritorio-auditoria";
  barra.setAttribute("aria-label", "Auditoría");
  barra.innerHTML = `
    <a class="marca-escritorio-auditoria" href="index.html#inicio" aria-label="Inicio de Auditoría">
      <img src="logo_claro-removebg-preview.png" alt="Claro" width="58" height="58">
    </a>
    <nav aria-label="Menú lateral"></nav>
    <button type="button" class="salir-escritorio-auditoria">Cerrar sesión</button>
  `;
  perfilVisual = document.createElement("div");
  perfilVisual.className = "usuario-escritorio-auditoria";
  perfilVisual.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="8" r="3.5"/>
        <path d="M4.5 20v-1.5a4 4 0 0 1 4-4h7a4 4 0 0 1 4 4V20"/>
      </svg>
      <span></span>
  `;
  const menu = barra.querySelector("nav");
  enlaces = secciones.map(seccion => {
    const enlace = document.createElement("a");
    enlace.href = seccion.enlace;
    enlace.textContent = seccion.titulo;
    menu.append(enlace);
    return [seccion, enlace];
  });
  barra.querySelector("button").addEventListener("click", async event => {
    const salirDelInicio = document.getElementById("cerrar-sesion");
    if (salirDelInicio) {
      salirDelInicio.click();
      return;
    }
    event.currentTarget.disabled = true;
    try {
      await sesionAuditoria.salir();
    } finally {
      location.replace("index.html");
    }
  });
  window.addEventListener("hashchange", actualizarUbicacion);
  document.body.prepend(barra, perfilVisual);
}

export function mostrarEscritorio(perfil) {
  if (!perfil) {
    if (barra) barra.hidden = perfilVisual.hidden = true;
    document.body.classList.remove("auditoria-con-barra");
    return;
  }
  if (!barra) crearBarra();
  perfilVisual.querySelector("span").textContent = perfil.nombre || "";
  const puedeVerSmax = ["gerencia", "backoffice"].includes(perfil.rol);
  for (const [seccion, enlace] of enlaces) enlace.hidden = seccion.restringida === true && !puedeVerSmax;
  actualizarUbicacion();
  barra.hidden = perfilVisual.hidden = false;
  document.body.classList.add("auditoria-con-barra");
}
