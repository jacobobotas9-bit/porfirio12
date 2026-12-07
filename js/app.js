// Web de edificio: lee datos.json + generado/*.json y monta la página. Nada propio de una obra en este archivo.
import { iniciarSecuencia } from "./secuencia.js?v=202612071842";
import { crearVisor360 } from "./panorama.js?v=202612071842";

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, ...hijos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) e.append(h instanceof Node ? h : document.createTextNode(h));
  return e;
};
const json = (r) => fetch(r).then((x) => (x.ok ? x.json() : Promise.reject(r)));
const m2 = (v) => v.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " m²";
const campo = (obj, ruta) => ruta.split(".").reduce((o, k) => (o ? o[k] : undefined), obj);

const D = await json("datos.json");
const V = await json("generado/viviendas.json");
const IM = await json("generado/imagenes.json").catch(() => ({ imagenes: {} }));
const P3 = await json("generado/planta3d.json").catch(() => ({}));

document.title = `${D.edificio.nombre} · ${D.edificio.direccion}`;
// «*palabra*» en un texto de datos.json → <em>palabra</em> (una cursiva por título como mucho; sin HTML en los datos).
// Un salto de línea (\n en datos.json) → <br>: el titular de portada en dos líneas siempre (Jacobo, Porfirio 12,
// 2026-12-07: «que se ponga catorce casas y abajo entre tres calles en un lado y así se puede ver mejor la foto»)
const conCursiva = (t) => String(t ?? "").split(/\*([^*]+)\*/)
  .flatMap((x, i) => (i % 2 ? [el("em", {}, x)] : x.split("\n").flatMap((y, j) => (j ? [el("br"), y] : [y]))));
document.querySelectorAll("[data-campo]").forEach((n) => {
  // lo de datos.json; si no está, la reserva; si tampoco, el texto que trae la plantilla
  const v = campo(D, n.dataset.campo) ?? (n.dataset.reserva ? campo(D, n.dataset.reserva) : null) ?? n.textContent;
  n.replaceChildren(...conCursiva(v));
  if (!n.textContent && n.classList.contains("intro-frase")) n.remove();
});


const tipoDeVivienda = (vid) => V.viviendas[vid]?.tipo;
const tipo = (tid) => D.tipos.find((t) => t.id === tid);
// zonas comunes con ficha propia (datos.json → zonas: la azotea…): botón en el despiece y ficha como una vivienda
const zona = (zid) => (D.zonas || []).find((z) => z.id === zid);
const nombreDe = (id) => (zona(id) || tipo(id))?.nombre || id;
const colorTipo = (tid) => (tipo(tid)?.detallado || zona(tid) ? D.colores_tipo[tid] : D.colores_tipo.otros) || "#999999";
const imagenes = (tid) => IM.imagenes[tid] || [];
const panoramas = (tid) => (IM.panoramas || {})[tid] || [];
// planta 3D con lo de alrededor en sombra (Jacobo: el blanco de alrededor satura). El contorno son varios polígonos
// (en la vista de lado: suelo, corte y muros) cuya UNIÓN es la vivienda: se recortan del velo con una máscara
let nVelos = 0;
const plano3dCaja = (p3, alt) => {
  const caja = el("div", { class: "plano3d", style: `aspect-ratio:${p3.ancho}/${p3.alto}` }, el("img", { src: p3.imagen, alt, loading: "lazy" }));
  const NS = "http://www.w3.org/2000/svg", nodo = (n, a) => { const x = document.createElementNS(NS, n); for (const k in a) x.setAttribute(k, a[k]); return x; };
  const id = `velo-${++nVelos}`;
  const svg = nodo("svg", { viewBox: "0 0 1 1", preserveAspectRatio: "none" });
  const mascara = nodo("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: 1, height: 1 });
  mascara.append(nodo("rect", { width: 1, height: 1, fill: "#fff" }));
  for (const ring of p3.contorno) mascara.append(nodo("polygon", { points: ring.map((p) => p.join(",")).join(" "), fill: "#000" }));
  svg.append(nodo("defs", {}), nodo("rect", { width: 1, height: 1, class: "velo", mask: `url(#${id})` }));
  svg.firstChild.append(mascara); caja.append(svg);
  return caja;
};
const punto = (tid) => el("span", { class: "punto-color", style: `background:${colorTipo(tid)}` });
// «Planta 1ª, Planta 2ª, Planta 3ª» → «1ª, 2ª y 3ª»; «Ático» se queda
const plantasCortas = (ps) => {
  const c = ps.map((p) => p.replace(/^Planta\s+/i, ""));
  return c.length > 1 ? c.slice(0, -1).join(", ") + " y " + c.at(-1) : c[0] || "";
};
const exteriorTexto = (r) => {
  const [a, b] = r.exterior_rango || [r.exterior, r.exterior];
  if (!b) return { v: "—" };
  return a === b ? { v: m2(b) } : { v: `hasta ${m2(b)}`, n: "según planta" };
};
const utilTexto = (r) => {
  const [a, b] = r.util_rango || [r.util, r.util];
  return a === b ? { v: m2(a) } : { v: `desde ${m2(a)}`, n: `hasta ${m2(b)} según planta` };
};

// relato: frase grande, texto corto y, si hay, una cifra explicada con una comparación de la vida diaria
const pasos = $(".relato-pasos");
for (const r of D.relato || [])
  pasos.append(el("article", { class: "paso aparece" },
    el("h2", {}, ...conCursiva(r.titulo)),
    r.texto && el("p", {}, r.texto),
    r.cifra && el("div", { class: "cifra" }, el("strong", {}, r.cifra), r.comparacion && el("span", {}, r.comparacion)),
    r.ficha && (zona(r.ficha) || tipo(r.ficha)) && el("button", { class: "accion paso-ficha", onclick: () => abrirFicha(r.ficha) },
      r.ficha_texto || `Ver ${zona(r.ficha)?.con_articulo || nombreDe(r.ficha)}`),
    (() => {
      const lista = r.imagen ? imagenes(r.imagen.tipo) : [];
      const i = lista.findIndex((x) => x.id === r.imagen?.id);
      return i < 0 ? null : el("button", { class: "paso-imagen", "aria-label": `Ver ${lista[i].pie}`, onclick: () => abrirVisor(lista, i) },
        el("img", { src: lista[i].grande, alt: lista[i].pie, loading: "lazy",       // la caja es 4:3; «encuadre» (p. ej. "70% 50%") elige qué parte se ve
                    style: r.imagen.encuadre && `object-position:${r.imagen.encuadre}` }));
    })()));
if (!(D.relato || []).length) $("#relato").remove();

// ------------------------------------------------------------------ despiece (intro incluida)
const formato = window.innerWidth / window.innerHeight < 0.9 ? "movil" : "escritorio";
const info = await json(`generado/despiece_${formato}.json`)
  .then(async (i) => (await fetch(i.patron.replace("{n:04d}", "0001"), { method: "HEAD" })).ok ? i : Promise.reject())
  .catch(() => json("generado/despiece_escritorio.json"))
  .catch(() => null);      // obra a medias, sin despiece renderizado aún: la web se ve igual, sin la animación
if (!info) $("#despiece").remove();

// Solo la pista: la lista de viviendas tapaba el edificio, abajo la planta baja y arriba la piscina; los rótulos sobre el
// despiece ya dicen qué es cada cosa (Jacobo, Porfirio 12, 2026-12-07: «yo lo quitaría… pon pulsa cualquier vivienda»).
($(".leyenda") || el("div")).append(el("span", { class: "pista" }, "Pulsa cualquier vivienda"));

// al pulsar una vivienda con animación propia (generado/sacar_<vid>_<formato>.json), sale del edificio y se queda en 3D
// con sus puntos; sin ella, se abre la ficha como siempre
const formatoDespiece = info && info.patron.includes("/movil/") ? "movil" : "escritorio";
const sacarDe = {};
const datosSacar = (vid) => (sacarDe[vid] ??= json(`generado/sacar_${vid}_${formatoDespiece}.json`).catch(() => null));
// al llegar al final del despiece se adelanta lo que hace falta para sacar cada vivienda (su json y sus primeros
// fotogramas), para que al pulsar salga ya (Jacobo, Porfirio 12, 2026-12-07: «le das, hay un ratito y luego sale»)
function precargarSacar(vids) {
  let i = 0;
  const siguiente = () => {
    if (i >= vids.length) return;
    datosSacar(vids[i++]).then((s) => {
      if (!s) return siguiente();
      const ns = [1, s.fotogramas]; for (let n = 2; n <= Math.min(14, s.fotogramas - 1); n++) ns.push(n);
      Promise.all(ns.map((n) => new Promise((ok) => {
        const im = new Image(); im.onload = im.onerror = ok; im.src = s.patron.replace("{n:04d}", String(n).padStart(4, "0"));
      }))).then(siguiente);
    });
  };
  siguiente(); siguiente();                            // dos a la vez
}
// franja de abajo al sacar una vivienda (Jacobo, Porfirio 12, 2026-12-07: «abajo la información que pone siempre de cada
// vivienda, cada piso, la planta baja y la azotea»): los datos de ESE piso, no los del tipo; «Más información» abre la ficha
function fichaCorta(vid) {
  const z = zona(vid), v = V.viviendas[vid], t = !z && tipo(v.tipo);
  const datos = z ? (z.datos || []).slice(0, 4).map((d) => [d.etiqueta, d.valor])
    : [["Superficie útil", m2(v.util)], ["Terraza", v.exterior ? m2(v.exterior) : "—"], ["Dormitorios", String(v.dormitorios)],
       ["Baños", String(v.banos)], ["Orientación", t.orientacion || D.comparador?.orientacion || "—"]];
  return [
    el("div", { class: "pie-titulo" }, el("h3", {}, punto(z ? vid : v.tipo), z ? z.nombre : v.nombre === t.nombre ? v.nombre : `${v.nombre} · ${t.nombre}`),
      el("p", {}, z ? z.resumen || "" : t.resumen || "")),
    el("dl", { class: "pie-datos" }, datos.map(([k, x]) => el("div", {}, el("dt", {}, k), el("dd", {}, x)))),
  ];
}
// portada con IA (datos.json → animacion.web.portada_ia: true): el fotograma 1 pasado por el filtro,
// img/despiece/<formato>/0001_ia.webp (optimizar_imagenes.py lo saca de _fotogramas/despiece_<formato>/0001_ia.png)
const portadaIA = info && D.animacion?.web?.portada_ia ? info.patron.replace("{n:04d}", "0001_ia") : null;
const secuencia = info ? iniciarSecuencia({
  seccion: $("#despiece"), info, base: "", portada: portadaIA,
  // desde qué parte del scroll salen los rótulos: con un acercamiento de cámara al final, cuando acaba (datos.json)
  activarDesde: D.animacion?.web?.activar_desde ?? 0.86,
  colorDe: (vid) => colorTipo(zona(vid) ? vid : tipoDeVivienda(vid)),
  rotular: (vid) => {
    if (zona(vid)) return `<b>${zona(vid).nombre}</b><span>${zona(vid).resumen || ""}</span>`;
    const v = V.viviendas[vid], t = tipo(v.tipo);
    return `<b>${v.nombre}</b><span>${t.detallado ? t.nombre + " · " : ""}${m2(v.util)}</span>`;
  },
  incluir: (vid) => !!zona(vid) || !!tipo(tipoDeVivienda(vid))?.detallado,
  alActivar: () => precargarSacar([...Object.keys(V.viviendas), ...(D.zonas || []).map((z) => z.id)]
    .filter((vid) => (!!zona(vid) || !!V.viviendas[vid] && !!tipo(tipoDeVivienda(vid))?.detallado))),
  // bajar: el rótulo de una zona, hacia el borde de abajo de su contorno (en Miosotis la azotea, si no, quedaba en el cielo);
  // datos.json → zonas[].rotulo_bajar lo cambia (Porfirio, con la cámara final desde arriba: 0, o cae sobre el ático)
  etiquetar: (vid) => (zona(vid) ? { texto: zona(vid).nombre, destacada: true, bajar: zona(vid).rotulo_bajar ?? 0.45 }
    : { texto: V.viviendas[vid].nombre, destacada: true }),
  destacar: (vid) => (zona(vid) ? "rgba(255, 196, 128, .12)" : null),     // la azotea, iluminada (Jacobo, 2026-12-05)
  colorLuz: (id) => (D.zonas || []).flatMap((z) => z.luces || []).find((l) => l.id === id)?.color || null,
  alPulsar: async (vid) => {
    const id = zona(vid) ? vid : tipoDeVivienda(vid);
    // desde el sacar, la ficha sin su plano 3D: la vivienda en 3D ya es la que está fuera (Jacobo, Porfirio 12, 2026-12-07)
    const abrir = () => (zona(vid) ? abrirFicha(vid, null, { sin3d: true }) : abrirFicha(id, vid, { sin3d: true }));
    const s = await datosSacar(vid);
    if (s && await (await secuencia).sacar(s, { puntos: puntosDe(id, s), contenido: fichaCorta(vid),
      acciones: [el("button", { class: "accion principal", onclick: abrir }, "Más información")] })) return;
    abrir();
  },
}) : null;

// ------------------------------------------------------------------ lista de tipos y datos del edificio
const lista = $(".lista-tipos");
for (const t of D.tipos.filter((t) => t.detallado)) {
  const r = V.tipos[t.id], p3 = P3[t.id];          // la tarjeta lleva la planta 3D, no renders (Jacobo: aún no)
  lista.append(el("li", {},
    el("button", { class: "tipo", onclick: () => abrirFicha(t.id) },
      el("div", { class: "tipo-imagen" }, p3 ? (() => {
        const caja = plano3dCaja(p3, `${t.nombre}: planta en 3D`);
        caja.classList.add(p3.ancho / p3.alto > 1.6 ? "a-lo-ancho" : "a-lo-alto");   // cabe entera en la tarjeta 16:10
        return caja;
      })() : null),
      el("div", { class: "tipo-cuerpo" },
        el("span", { class: "tipo-nombre" }, punto(t.id), t.nombre),
        el("span", { class: "tipo-resumen" }, t.resumen),
        el("dl", { class: "mini" },
          el("div", {}, el("dt", {}, "Útil"), el("dd", {}, m2(r.util))),
          el("div", {}, el("dt", {}, "Dorm."), el("dd", {}, String(r.dormitorios))),
          el("div", {}, el("dt", {}, "Baños"), el("dd", {}, String(r.banos))))))));
}
for (const z of D.zonas || []) {
  const p3 = P3[z.id], foto = imagenes(z.id)[0];
  lista.append(el("li", {},
    el("button", { class: "tipo", onclick: () => abrirFicha(z.id) },
      el("div", { class: "tipo-imagen" }, p3 ? (() => {
        const caja = plano3dCaja(p3, `${z.nombre} en 3D`);
        caja.classList.add(p3.ancho / p3.alto > 1.6 ? "a-lo-ancho" : "a-lo-alto");
        return caja;
      })() : foto ? el("img", { class: "tipo-foto", src: foto.peque, alt: foto.pie, loading: "lazy" }) : null),
      el("div", { class: "tipo-cuerpo" },
        el("span", { class: "tipo-nombre" }, punto(z.id), z.nombre),
        el("span", { class: "tipo-resumen" }, z.resumen),
        el("dl", { class: "mini" }, (z.datos || []).slice(0, 3).map((d) =>
          el("div", {}, el("dt", {}, d.etiqueta), el("dd", {}, d.valor))))))));
}
const dl = $(".datos-edificio");
for (const d of D.edificio.datos) dl.append(el("div", {}, el("dt", {}, d.etiqueta), el("dd", {}, d.valor)));

// ------------------------------------------------------------------ comparativa
const tabla = $(".tabla-comparativa");
const det = D.tipos.filter((t) => t.detallado);
const valor = (t, clave) => {
  const r = V.tipos[t.id];
  switch (clave) {
    case "util": return utilTexto(r);
    case "exterior": return exteriorTexto(r);
    case "dormitorios": return { v: String(r.dormitorios) };
    case "banos": return { v: String(r.banos) };
    case "planta": return { v: plantasCortas(r.plantas) };
    case "orientacion": return { v: t.orientacion || D.comparador.orientacion || "" };   // por tipo si el edificio da a varias calles
    default: return { v: "" };
  }
};
const celda = (x) => el("td", {}, x.v, x.n ? el("small", {}, x.n) : null);
tabla.append(el("thead", {}, el("tr", {}, el("th", {}), det.map((t) =>
  el("th", {}, el("button", { onclick: () => abrirFicha(t.id) }, punto(t.id), t.nombre,
    el("span", { class: "ver" }, "Ver ficha")))))));
const tb = el("tbody");
for (const f of D.comparador.filas)
  tb.append(el("tr", { class: f.clave === "util" ? "destacada" : undefined }, el("th", {}, f.etiqueta), det.map((t) => celda(valor(t, f.clave)))));
tb.append(el("tr", {}, el("th", {}, "Viviendas"), det.map((t) => celda({ v: String(V.tipos[t.id].viviendas.length) }))));
tabla.append(tb);
tabla.style.setProperty("--columnas", det.length);   // en móvil, una columna por tipo

// ------------------------------------------------------------------ vídeo (hueco)
// sin "video" en datos.json, la sección no sale (Miosotis 58, Jacobo: «Quitar el hueco»); con "video" sin archivo, hueco a la vista
const hv = $(".hueco-video");
if (!D.video) $("#video").remove();
else if (D.video.archivo) hv.append(el("video", { src: D.video.archivo, poster: D.video.poster || undefined, controls: "", playsinline: "", preload: "none" }));
else hv.append(el("p", { class: "marcador" }, "[Vídeo del edificio: pendiente]"));

// ------------------------------------------------------------------ visor a pantalla completa
const visor = $(".visor");
let galeria = [], pos = 0;
const verImagen = () => {
  const im = galeria[pos];
  $("img", visor).src = im.grande; $("img", visor).alt = im.pie;
  $("img", visor).style.setProperty("--prop", im.ancho && im.alto ? im.ancho / im.alto : 4 / 3);   // ancho de la imagen (css/base.css)
  $("figcaption", visor).textContent = im.pie + (im.provisional ? " · imagen provisional" : "");
};
const abrirVisor = (lista, i) => { galeria = lista; pos = i; verImagen(); visor.hidden = false; };
const mover = (d) => { pos = (pos + d + galeria.length) % galeria.length; verImagen(); };
$(".anterior", visor).onclick = () => mover(-1);
$(".siguiente", visor).onclick = () => mover(1);
$(".cerrar", visor).onclick = () => { visor.hidden = true; };
let x0 = null;
visor.addEventListener("pointerdown", (e) => { x0 = e.clientX; });
visor.addEventListener("pointerup", (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 50) mover(e.clientX < x0 ? 1 : -1); x0 = null; });

// ------------------------------------------------------------------ vídeo recorrido de una vivienda (Jacobo: bajo la vivienda en 3D)
const vv = $(".visor-video"), vvVideo = $("video", vv);
const abrirVideo = (v) => {
  vvVideo.src = v.src; if (v.poster) vvVideo.poster = v.poster; else vvVideo.removeAttribute("poster");
  $("figcaption", vv).textContent = v.titulo;
  vv.hidden = false; vvVideo.play().catch(() => {});
};
const cerrarVideo = () => { vvVideo.pause(); vvVideo.removeAttribute("src"); vvVideo.load(); vv.hidden = true; };
$(".cerrar", vv).onclick = cerrarVideo;
vv.addEventListener("click", (e) => { if (e.target === vv) cerrarVideo(); });
// botón con un fotograma del vídeo; si el tipo espera vídeo y aún no está, se ve apagado («próximamente»)
function botonVideo(id, t) {
  const v = (IM.videos || {})[id];
  if (!v && !t.video) return null;
  const pie = (v && v.pie) || (t.video && t.video.pie) || "Vídeo recorrido";
  const rotulo = el("span", { class: "rotulo" }, el("span", { class: "play" }), v ? pie : `${pie} · próximamente`);
  if (!v) return el("span", { class: "boton-video sin-poster pendiente" }, rotulo);
  return el("button", { class: "boton-video" + (v.poster ? "" : " sin-poster"), "aria-label": `${pie}: ${t.nombre}`,
    onclick: () => abrirVideo({ ...v, titulo: `${t.nombre} · ${pie}` }) },
    v.poster && el("img", { src: v.poster, alt: "", loading: "lazy" }), rotulo);
}

// ------------------------------------------------------------------ ficha de un tipo (o de una zona común)
const ficha = $(".ficha");
// la vista 3D con los puntos de las imágenes (abren la foto) y de las panorámicas 360 (abren el visor 360)
function puntosDe(id, p3) {
  const fotos = imagenes(id), pans = panoramas(id), ps = [];
  for (const p of p3.puntos || []) {
    const i = fotos.findIndex((x) => x.id === p.imagen);
    ps.push(el(i < 0 ? "span" : "button", { class: "punto" + (i < 0 ? " pendiente" : ""), style: `left:${p.u * 100}%;top:${p.v * 100}%;--giro:${p.angulo}deg`,
      "aria-label": `Imagen: ${p.pie}`, onclick: i < 0 ? undefined : () => abrirVisor(fotos, i) }, el("span", {}, p.pie)));
  }
  for (const p of p3.panoramas || []) {
    const hay = pans.some((x) => x.id === p.estancia);
    ps.push(el(hay ? "button" : "span", { class: "punto punto-360" + (hay ? "" : " pendiente"), style: `left:${p.u * 100}%;top:${p.v * 100}%`,
      "aria-label": `Panorámica 360°: ${p.pie}`, onclick: hay ? () => abrirPanorama(id, p.estancia) : undefined },
      "360", el("span", {}, `360° · ${p.pie}` + (hay ? "" : " (próximamente)"))));
  }
  return ps;
}
function cajaConPuntos(id, p3, alt) { const caja = plano3dCaja(p3, alt); caja.append(...puntosDe(id, p3)); return caja; }
// imágenes finales y recorrido 360 de la ficha
function galeriaFicha(id) {
  const fotos = imagenes(id), pans = panoramas(id);
  if (!fotos.length && !pans.length) return null;
  return el("div", { class: "galeria-ficha" },
    fotos.length > 0 && el("div", { class: "panel" }, el("h3", {}, "Imágenes"),
      el("div", { class: "miniaturas" }, fotos.map((im, i) =>
        el("button", { class: "miniatura", onclick: () => abrirVisor(fotos, i) },
          el("img", { src: im.peque, alt: im.pie, loading: "lazy" }), el("span", {}, im.pie))))),
    pans.length > 0 && el("div", { class: "panel" }, el("h3", {}, "Recorrido 360°"),
      el("div", { class: "salas" }, pans.map((p) => el("button", { class: "sala", onclick: () => abrirPanorama(id, p.id) },
        el("span", { class: "anillo" }, "360"), p.pie))),
      el("p", { class: "nota" }, "Panorámicas para mirar alrededor, con el ratón o con el dedo.")));
}
const mostrarFicha = (id) => {
  ficha.hidden = false; ficha.scrollTop = 0;
  document.body.classList.add("sin-scroll");
  history.replaceState(null, "", "#" + id);
};
function abrirZona(zid, { sin3d = false } = {}) {
  const z = zona(zid), p3 = P3[zid];
  const c = $(".ficha-contenido", ficha);
  c.replaceChildren();
  c.append(el("header", { class: "ficha-cabecera" }, el("h2", {}, punto(zid), z.nombre), el("p", {}, z.resumen)));
  if (z.texto) c.append(el("p", { class: "ficha-texto" }, z.texto));
  const izquierda = !sin3d && el("div", { class: "panel" }, el("h3", {}, `${z.nombre} en 3D`));
  if (sin3d);
  else if (p3) izquierda.append(cajaConPuntos(zid, p3, `${z.nombre} en 3D`), el("p", { class: "nota" },
    "Pulsa un punto con flecha para ver la imagen hecha desde ahí, o un anillo «360» para mirar alrededor. Fachada a la calle, abajo."));
  else izquierda.append(el("p", { class: "marcador" }, `[Vista 3D de ${z.con_articulo || z.nombre}: en preparación]`));
  const derecha = el("div", { class: "panel" }, el("h3", {}, "Datos"),
    el("table", { class: "datos-vivienda" }, el("tbody", {}, (z.datos || []).map((d, i) =>
      el("tr", { class: i === 0 ? "grande" : undefined }, el("th", {}, d.etiqueta), el("td", {}, d.valor))))),
    z.nota && el("p", { class: "nota" }, z.nota));
  c.append(el("div", { class: "ficha-principal" + (sin3d ? " solo" : "") }, izquierda, derecha));
  c.append(galeriaFicha(zid) || el("div", { class: "panel" }, el("h3", {}, "Imágenes"),
    el("p", { class: "marcador" }, `[Imágenes y 360 de ${z.con_articulo || z.nombre}: en preparación]`)));
  mostrarFicha(zid);
}
function abrirFicha(tid, vid, { sin3d = false } = {}) {
  if (zona(tid)) return abrirZona(tid, { sin3d });
  const t = tipo(tid);
  if (!t || !t.detallado) return;   // los tipos sin renders no se nombran ni se abren
  const r = V.tipos[tid];
  const muestra = V.viviendas[vid && tipoDeVivienda(vid) === tid ? vid : r.muestra];
  const c = $(".ficha-contenido", ficha);
  c.replaceChildren();
  c.append(el("header", { class: "ficha-cabecera" },
    el("h2", {}, punto(tid), t.nombre),
    el("p", {}, t.resumen)));
  if (t.texto) c.append(el("p", { class: "ficha-texto" }, t.texto));

  // plano 3D con los puntos de las imágenes (abren la foto) y de las panorámicas 360 (abren el visor 360)
  const p3 = !sin3d && P3[tid];
  // desde el sacar, el vídeo solo cuando exista: el «próximamente» solo dejaba medio panel vacío
  const bv = (!sin3d || (IM.videos || {})[tid]) && botonVideo(tid, t);
  const izquierda = (!sin3d || bv) && el("div", { class: "panel" }, el("h3", {}, sin3d ? "Vídeo recorrido" : "La vivienda en 3D"));
  if (p3) {
    izquierda.append(cajaConPuntos(tid, p3, `${t.nombre}: planta en 3D`), el("p", { class: "nota" },
      "Pulsa un punto con flecha para ver la imagen hecha desde ahí, o un anillo «360» para mirar alrededor. Fachada a la calle, abajo."));
  }
  if (bv) izquierda.append(bv);
  const ext = exteriorTexto(r);
  const fila = (k, v, grande) => el("tr", { class: grande ? "grande" : undefined }, el("th", {}, k), el("td", {}, v));
  const derecha = el("div", { class: "panel" }, el("h3", {}, "Datos de la vivienda"),
    el("table", { class: "datos-vivienda" }, el("tbody", {},
      fila("Superficie útil", m2(muestra.util), true),
      fila("Terraza o balconada", muestra.exterior ? m2(muestra.exterior) : "—"),
      fila("Dormitorios", String(muestra.dormitorios)),
      fila("Baños", String(muestra.banos)),
      fila("Plantas", plantasCortas(r.plantas)),
      fila("Orientación", t.orientacion || D.comparador.orientacion || "—"),
      fila("Viviendas de este tipo", String(r.viviendas.length)))),
    el("p", { class: "nota" }, `Cifras ${/^ático/i.test(muestra.nombre) ? "del " + muestra.nombre.replace(/^Á/, "á") : "de la vivienda " + muestra.nombre}` + (r.viviendas.length > 1 ? "; según planta varían unos centímetros" +
      (ext.n ? " y la terraza" : "") : "") + ". Superficies útiles del proyecto."));
  c.append(el("div", { class: "ficha-principal" + (izquierda ? "" : " solo") }, izquierda, derecha));

  // imágenes finales y recorrido 360
  const gal = galeriaFicha(tid);
  if (gal) c.append(gal);

  // desplegables: superficies por estancia (con la planta) y calidades
  const plano2d = el("div", { class: "plano2d" });
  fetch(muestra.plano).then((x) => x.text()).then((s) => { plano2d.innerHTML = s; }).catch(() => {});
  const cortas = D.calidades.filter((q) => (D.calidades_cortas || []).includes(q.titulo));
  c.append(el("div", { class: "desplegables" },
    el("details", { class: "desplegable" }, el("summary", {}, "Superficies por estancia"),
      el("div", { class: "desplegable-cuerpo dos" }, plano2d,
        el("table", { class: "superficies" }, el("tbody", {},
          muestra.estancias.filter((e) => e.computa).map((e) => el("tr", {}, el("th", {}, e.nombre), el("td", {}, m2(e.m2)))),
          el("tr", { class: "total" }, el("th", {}, "Útil interior"), el("td", {}, m2(muestra.util))),
          muestra.exteriores.filter((e) => e.computa).map((e) => el("tr", { class: "ext" }, el("th", {}, e.nombre), el("td", {}, m2(e.m2)))))))),
    el("details", { class: "desplegable" }, el("summary", {}, "Calidades"),
      el("div", { class: "desplegable-cuerpo" },
        el("dl", { class: "calidades" }, cortas.map((q) => el("div", {}, el("dt", {}, q.titulo), el("dd", {}, q.texto))))))));

  mostrarFicha(tid);
}
const cerrarFicha = () => { ficha.hidden = true; document.body.classList.remove("sin-scroll"); history.replaceState(null, "", " "); };
$(".cerrar", ficha).onclick = cerrarFicha;
// visor 360 (encima de la ficha)
const v360 = $(".visor360");
const motor360 = crearVisor360($(".lienzo360", v360));
function abrirPanorama(tid, id) {
  const lista = panoramas(tid), p = lista.find((x) => x.id === id) || lista[0];
  if (!p || !motor360) return;
  $(".titulo360", v360).textContent = `${nombreDe(tid)} · ${p.pie}`;
  $(".salas360", v360).replaceChildren(...lista.map((x) =>
    el("button", { class: x.id === p.id ? "activa" : undefined, onclick: () => abrirPanorama(tid, x.id) }, x.pie)));
  v360.hidden = false; v360.classList.add("cargando");
  motor360.abrir(p.src, () => v360.classList.remove("cargando"), p.mirar || 0, p.bajar || 0);
}
const cerrar360 = () => { v360.hidden = true; motor360 && motor360.cerrar(); };
$(".cerrar", v360).onclick = cerrar360;

document.addEventListener("keydown", (e) => {
  if (!v360.hidden) {
    if (e.key === "Escape") cerrar360(); else motor360 && motor360.tecla(e.key);
  } else if (!vv.hidden) {
    if (e.key === "Escape") cerrarVideo();
  } else if (!visor.hidden) {
    if (e.key === "Escape") visor.hidden = true;
    if (e.key === "ArrowRight") mover(1);
    if (e.key === "ArrowLeft") mover(-1);
  } else if (!ficha.hidden && e.key === "Escape") cerrarFicha();
});
if (location.hash && (tipo(location.hash.slice(1)) || zona(location.hash.slice(1)))) abrirFicha(location.hash.slice(1));
document.body.classList.add("lista");

// «Ver viviendas» de la portada: hace la animación entera hasta el último fotograma, donde se pulsan las viviendas (sin
// animación, como antes, a la sección de tipos)
$(".intro .accion.principal")?.addEventListener("click", async (e) => {
  if (!secuencia) return;
  e.preventDefault();                                  // aquí mismo: después del await el enlace ya habría saltado
  const sec = await secuencia;
  if (sec?.recorrer) sec.recorrer(); else $("#tipos")?.scrollIntoView({ behavior: "smooth" });
});

// el nombre del edificio, arriba a la izquierda: SIEMPRE a la portada, cerrando lo que haya abierto (ficha, visor, 360,
// vídeo, vivienda sacada) (Jacobo, Porfirio 12, 2026-12-07: «que te lleve al inicio de la web… eso siempre»)
$(".marca")?.addEventListener("click", async (e) => {
  e.preventDefault();
  cerrar360(); if (!vv.hidden) cerrarVideo(); visor.hidden = true;
  if (!ficha.hidden) cerrarFicha();
  const sec = await secuencia;
  if (sec) sec.alInicio();
  history.replaceState(null, "", location.pathname + location.search);
  window.scrollTo({ top: 0, behavior: "instant" });
});

// fundidos suaves al entrar en pantalla (lo fuerte es la animación; el resto, tranquilo)
const aparecer = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add("visible"); aparecer.unobserve(e.target); }
}), { threshold: 0.18 });
document.querySelectorAll(".aparece").forEach((n) => aparecer.observe(n));

// cabecera: transparente sobre la animación; con fondo propio al bajar a los textos, para que la marca no pise las letras
const cab = $(".cabecera"), anim = $("#despiece");
const fondoCabecera = () => cab.classList.toggle("solida",
  !!anim && window.scrollY > anim.offsetTop + anim.offsetHeight - window.innerHeight * 0.92);
addEventListener("scroll", fondoCabecera, { passive: true }); addEventListener("resize", fondoCabecera); fondoCabecera();
