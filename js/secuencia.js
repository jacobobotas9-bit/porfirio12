// Secuencia de fotogramas que avanza con el scroll (intro + despiece) y viviendas clicables sobre ella.
// Los fotogramas los renderiza animacion_despiece.py; los contornos por fotograma vienen en generado/despiece_<formato>.json.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// incluir(vid): solo esas viviendas tienen botón, resalte y clic (Jacobo: solo las que tienen renders)
// alejar: sin contornos en el último fotograma, tamaño al final del despiece; con ellos, el edificio entero (ver encajar).
// Bajo la cabecera (`arriba`, px), para que se
// vea lo alto del edificio (Jacobo, 2026-12-05: «la parte de la azotea casi no se ve»). destacar(vid): color de un brillo
// suave y fijo al final (las zonas comunes, al aire libre, salen oscuras en los fotogramas de noche)
// automatico: en pantallas táctiles la animación no va con el dedo (Jacobo, 2026-12-06: «en el móvil queda peor y poco
// fluido»): la sección mide una pantalla, el primer gesto hacia abajo la reproduce entera sola en `duracion` segundos
// (el scroll queda parado mientras tanto) y después la página baja con normalidad. En escritorio, con el ratón, sigue el scroll.
export async function iniciarSecuencia({ seccion, info, base, colorDe, alPulsar, rotular, etiquetar, incluir = () => true, activarDesde = 0.86,
  alejar = 0.86, alejarDesde = 0.8, arriba = 64, destacar = () => null, colorLuz = () => null,
  automatico = matchMedia("(hover: none) and (pointer: coarse)").matches, duracion = 8, portada = null, alActivar = () => {}, videos = false }) {
  const lienzo = seccion.querySelector(".lienzo");
  const resalte = seccion.querySelector(".resalte");
  const intro = seccion.querySelector(".intro");
  const leyenda = seccion.querySelector(".leyenda");
  const rotulo = seccion.querySelector(".rotulo-vivienda");
  // un botón por vivienda sobre el edificio despiezado (Jacobo, 2026-12-05: con los colores solos no basta)
  const capaBotones = document.createElement("div");
  capaBotones.className = "botones-vivienda";
  seccion.querySelector(".pegajoso").insertBefore(capaBotones, rotulo);
  const botones = {};
  const ctx = lienzo.getContext("2d");
  const ctr = resalte.getContext("2d");
  const N = info.fotogramas;
  const ruta = (n) => base + info.patron.replace("{n:04d}", String(n).padStart(4, "0"));
  const imgs = new Array(N + 1);

  // carga: el primero, luego uno de cada 10 (el scroll ya tiene algo que enseñar), luego el resto
  const cargar = (n) => {
    if (imgs[n]) return imgs[n].lista;
    const im = new Image();
    im.decoding = "async";
    im.lista = new Promise((ok) => { im.onload = () => { im.cargada = true; ok(im); }; im.onerror = () => ok(null); });
    im.src = ruta(n);
    imgs[n] = im;
    return im.lista;
  };
  await cargar(1);
  // portada: el fotograma 1 pasado por el filtro de IA (Jacobo, Porfirio 12, 2026-12-07: «el primer frame, como es el más
  // importante… el filtro de IA para que quede más bonito»). Se ve al entrar y se funde con los fotogramas de Blender en
  // los primeros del scroll (hasta `fundePortada`), así no hay salto: el edificio está protegido en la IA y casa exacto.
  let imPortada = null;
  if (portada) {
    imPortada = new Image();
    await new Promise((ok) => { imPortada.onload = ok; imPortada.onerror = () => { imPortada = null; ok(); }; imPortada.src = base + portada; });
  }
  const fundePortada = 1 + Math.max(3, Math.round(N * 0.04));
  const cargarTodo = () => {
    const orden = [];
    for (let n = 1; n <= N; n += 10) orden.push(n);
    orden.push(N);
    for (let n = 1; n <= N; n++) if (!orden.includes(n)) orden.push(n);
    (async () => { for (let i = 0; i < orden.length; i += 6) await Promise.all(orden.slice(i, i + 6).map(cargar)); })();
  };

  // Móvil: la animación va sola, por tiempo, así que se reproduce un vídeo H.264 (secuencia_a_video.py) que el lienzo
  // pinta encima (Jacobo, Porfirio 12, 2026-12-07: «en el móvil se satura… que vaya como la seda»). 190 webp de
  // 1080×1620 son ~1,3 GB descodificados, uno a uno en el hilo principal; el vídeo lo descodifica el chip. De webp solo
  // quedan el primero y el último (los rótulos y el «sacar» parten de él). Si un vídeo no carga, vuelve a los webp.
  const aVideo = (patron, sufijo = "") => base + patron.replace(/\/\{n:04d\}\.webp$/, sufijo + ".mp4");
  const urlsVideo = {};
  // descargado entero (blob): el vídeo arranca al instante y sin cortes, también en Safari, que con `preload` no baja nada
  const traerVideo = (url) => (urlsVideo[url] ??= fetch(url).then((r) => (r.ok ? r.blob() : null))
    .then((b) => (b && b.size ? URL.createObjectURL(b) : null)).catch(() => null));
  const crearVideo = () => {
    const v = document.createElement("video");
    v.muted = v.defaultMuted = true; v.playsInline = true; v.preload = "auto";
    v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.className = "video-secuencia";
    lienzo.before(v);
    return v;
  };
  let usarVideo = !!(automatico && videos), vD = null;
  if (usarVideo) {
    vD = crearVideo();
    cargar(N);
    traerVideo(aVideo(info.patron)).then((src) => {
      if (src) { vD.src = src; vD.load(); } else { usarVideo = false; cargarTodo(); }
    });
    vD.addEventListener("error", () => { if (usarVideo) { usarVideo = false; cargarTodo(); } });
  } else cargarTodo();
  // el vídeo con imagen y en marcha (o recién acabado), para pintarlo en vez de un webp
  const videoEnMarcha = () => (usarVideo && auto.estado === 1 && vD.readyState >= 2 && vD.currentTime > 0 ? vD : null);

  const cercana = (n) => {
    for (let d = 0; d < N; d++) {
      for (const m of [n - d, n + d]) if (m >= 1 && m <= N && imgs[m] && imgs[m].cargada) return imgs[m];
    }
    return null;
  };

  // encaje tipo "cover": el fotograma llena la pantalla; se guarda la transformación para los clics
  let enc = { x: 0, y: 0, w: 1, h: 1 }, cubre = 1;
  const suave = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };
  // lo que tiene que verse entero al final: todas las viviendas y zonas del último fotograma (0-1)
  const cajaFinal = (() => {
    let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
    for (const poly of Object.values((info.contornos || {})[String(N)] || {}))
      for (const [u, v] of poly) { u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v); }
    return u1 > u0 ? { u0, v0, u1, v1 } : null;
  })();
  // encaje del fotograma n: "cover" y, en el último tramo, el edificio entero entre la cabecera y el borde de abajo, sin
  // alejarse más de lo justo (Jacobo, Porfirio 12, 2026-12-07: «en la web se ve mucho más lejos, que no se aleje más»;
  // antes se alejaba siempre al 86 %). Mientras el fotograma pueda cubrir la pantalla, se mueve sin dejar bordes vacíos.
  const encajar = (n) => {
    const W = lienzo.width, H = lienzo.height, dpr = W / (lienzo.clientWidth || 1);
    const s_ = suave(alejarDesde, 1, (n - 1) / (N - 1));
    const w0 = info.ancho * cubre, h0 = info.alto * cubre;
    let kF = alejar, xF, yF;
    if (cajaFinal) {
      const alto0 = (arriba + 52) * dpr, bajo = 28 * dpr, lado = 16 * dpr;     // cabecera + pista; aire abajo y a los lados
      const c = cajaFinal;
      kF = Math.min(1, (H - alto0 - bajo) / ((c.v1 - c.v0) * h0), (W - 2 * lado) / ((c.u1 - c.u0) * w0));
      const wF = w0 * kF, hF = h0 * kF;
      // el centro de la caja en el centro del hueco; si el fotograma cubre la pantalla, sin destapar sus bordes
      const enRango = (x, lo, hi) => (lo <= hi ? clamp(x, lo, hi) : (lo + hi) / 2);
      xF = W / 2 - ((c.u0 + c.u1) / 2) * wF;
      yF = (alto0 + H - bajo) / 2 - ((c.v0 + c.v1) / 2) * hF;
      if (wF >= W) xF = enRango(xF, W - wF, 0);
      if (hF >= H) yF = enRango(yF, H - hF, 0);
    } else {
      const hF = h0 * kF;
      xF = (W - w0 * kF) / 2;
      yF = hF <= H ? Math.min(arriba * dpr, H - hF) : (H - hF) / 2;
    }
    const k = 1 + (kF - 1) * s_, w = w0 * k, h = h0 * k;
    const x0 = (W - w0) / 2, y0 = (H - h0) / 2;
    return { w, h, k, x: x0 + (xF - x0) * s_, y: y0 + (yF - y0) * s_ };
  };
  const medir = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(lienzo.clientWidth * dpr), h = Math.round(lienzo.clientHeight * dpr);
    if (w === lienzo.width && h === lienzo.height) return;  // el móvil avisa de «resize» al esconder la barra
    for (const c of [lienzo, resalte]) { c.width = w; c.height = h; }
    cubre = Math.max(lienzo.width / info.ancho, lienzo.height / info.alto);
    enc = encajar(Math.round(actual));
    pintado = -1;
    if (typeof pintarResalte === "function") pintarResalte();
  };

  let actual = 1, objetivo = 1, pintado = -1, encima = null, yaActiva = false, pIntro = -1, resalteVacio = false;
  const fondo = getComputedStyle(document.body).backgroundColor || "rgb(22, 19, 17)";
  const fondoTransparente = fondo.replace(/^rgba?\(([^,]+),([^,]+),([^,)]+).*$/, "rgba($1,$2,$3, 0)");
  const progreso = () => {
    if (automatico) return auto.p;
    const r = seccion.getBoundingClientRect();
    return clamp(-r.top / (r.height - window.innerHeight));
  };
  // reproducción automática (táctil): 0 = esperando el gesto, 1 = reproduciendo, 2 = terminada
  const auto = { estado: 0, p: 0, t: 0, y0: null };
  if (automatico) {
    seccion.style.height = "100vh"; seccion.style.height = "100svh";
    if (window.scrollY > seccion.offsetTop + 10) { auto.estado = 2; auto.p = 1; }    // se entra ya más abajo (recarga, enlace)
    const parar = (e) => { if (auto.estado === 1) e.preventDefault(); };
    const empezar = () => { if (auto.estado === 0) { auto.estado = 1; auto.t = performance.now(); window.scrollTo(0, seccion.offsetTop); } };
    window.addEventListener("touchstart", (e) => { auto.y0 = e.touches[0].clientY; }, { passive: true });
    // los gestos que se cortan (preventDefault), solo sobre la animación: un «touchmove» no pasivo en toda la ventana obliga
    // al móvil a esperar al código antes de mover CUALQUIER parte de la página, y el resto de la web va a tirones
    seccion.addEventListener("touchmove", (e) => {
      if (auto.estado === 0 && auto.y0 !== null && auto.y0 - e.touches[0].clientY > 8 && window.scrollY <= seccion.offsetTop + 10) {
        e.preventDefault(); empezar();
      }
      parar(e);
    }, { passive: false });
    seccion.addEventListener("wheel", (e) => { if (auto.estado === 0 && e.deltaY > 0 && window.scrollY <= seccion.offsetTop + 10) { e.preventDefault(); empezar(); } parar(e); }, { passive: false });
    window.addEventListener("scroll", () => {            // por si el navegador ya movió la página antes del gesto
      if (auto.estado === 0 && window.scrollY > seccion.offsetTop + 10 && window.scrollY < seccion.offsetTop + window.innerHeight) empezar();
      if (auto.estado === 1) window.scrollTo(0, seccion.offsetTop);
    });
  }
  const avanzarAuto = (ahora) => {
    if (auto.estado !== 1) return;
    if (usarVideo) {                     // el vídeo manda: su tiempo es el avance; si aún baja, espera en la portada
      if (vD.paused && !vD.ended && vD.readyState >= 1) {
        vD.playbackRate = vD.duration ? Math.min(4, Math.max(0.25, vD.duration / duracion)) : 1;
        vD.play().catch(() => {});
      }
      if (vD.readyState >= 2 && vD.duration) auto.p = Math.min(1, vD.currentTime / vD.duration);
      if (vD.ended) { auto.p = 1; auto.estado = 2; }
      return;
    }
    const dt =Math.min(0.1, (ahora - auto.t) / 1000); auto.t = ahora;
    const p = Math.min(1, auto.p + dt / duracion), n = Math.round(1 + p * (N - 1));
    if (imgs[n] && imgs[n].cargada) auto.p = p; else cargar(n);       // espera al fotograma: lento, pero sin saltos
    if (auto.p >= 1) auto.estado = 2;
  };

  let mezclaPintada = -1, pintadoV = -1;
  const pintar = () => {
    const n = Math.round(actual);
    const mezcla = imPortada ? 1 - suave(1, fundePortada, actual) : 0;      // cuánto se ve la portada con IA
    const m = Math.round(mezcla * 40) / 40;
    const v = videoEnMarcha();
    if (v) {                                         // móvil: el fotograma del vídeo, con el mismo encaje que los webp
      if (n === pintadoV && m === mezclaPintada) return;
      enc = encajar(n); dibujar(v);
      if (m > 0) { ctx.globalAlpha = m; ctx.drawImage(imPortada, enc.x, enc.y, enc.w, enc.h); ctx.globalAlpha = 1; }
      mezclaPintada = m; pintadoV = n; pintado = -1;
      pintarResalte();
      return;
    }
    pintadoV = -1;
    if (n === pintado && m === mezclaPintada) return;
    const im = cercana(n);
    if (!im) return;
    enc = encajar(n);
    dibujar(im);
    if (m > 0) { ctx.globalAlpha = m; ctx.drawImage(imPortada, enc.x, enc.y, enc.w, enc.h); ctx.globalAlpha = 1; }
    mezclaPintada = m;
    pintado = im.cargada && im === imgs[n] ? n : -1;
    pintarResalte();
  };
  function dibujar(im) {
    const W = lienzo.width, H = lienzo.height;
    if (enc.x > 0.5 || enc.y > 0.5 || enc.x + enc.w < W - 0.5 || enc.y + enc.h < H - 0.5) {   // no cubre: fondo y bordes fundidos
      const f = Math.round(Math.min(enc.w, enc.h) * 0.07);
      ctx.fillStyle = fondo; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(im, enc.x, enc.y, enc.w, enc.h);
      for (const [x0, y0, x1, y1] of [[enc.x, 0, enc.x + f, 0], [enc.x + enc.w, 0, enc.x + enc.w - f, 0],
        [0, enc.y, 0, enc.y + f], [0, enc.y + enc.h, 0, enc.y + enc.h - f]]) {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, fondo); g.addColorStop(1, fondoTransparente);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
    } else ctx.drawImage(im, enc.x, enc.y, enc.w, enc.h);
  }

  const contornosDe = (n) => {
    const cs = (info.contornos && info.contornos[String(n)]) || {};
    return Object.fromEntries(Object.entries(cs).filter(([vid]) => incluir(vid)));
  };
  const aPantalla = ([u, v]) => [enc.x + u * enc.w, enc.y + v * enc.h];

  // la vivienda bajo el ratón (o bajo su botón) se marca con su color; los contornos de todas a la vez se cruzan
  // entre plantas y ensucian, así que lo que separa las viviendas son los botones
  function pintarResalte() {
    const activa = actual >= activarDesde * N;
    // durante la animación no hay nada encima: ni borrar la capa ni medir botones en cada fotograma (en el móvil, cada
    // medida de los 14 botones obliga a recalcular la página)
    if (!activa && !encima && resalteVacio) return;
    ctr.clearRect(0, 0, resalte.width, resalte.height);
    resalteVacio = !activa && !encima && !capaBotones.classList.contains("visible");
    // con una planta fuera, nada del despiece encima (al cambiar el tamaño volvía la luz del swim-spa sobre los fotogramas)
    if (seccion.classList.contains("sacando") && !sac?.esperando) { resalteVacio = false; return; }
    const cs = contornosDe(Math.round(actual));
    const dpr = lienzo.width / (lienzo.clientWidth || 1);
    if (activa)                       // las zonas comunes con brillo fijo, para que se lean sin pasar el ratón
      for (const vid of Object.keys(cs)) {
        const luz = destacar(vid);
        if (!luz || vid === encima) continue;
        ctr.save(); ctr.beginPath();
        cs[vid].forEach((p, i) => { const [x, y] = aPantalla(p); i ? ctr.lineTo(x, y) : ctr.moveTo(x, y); });
        ctr.closePath(); ctr.shadowColor = luz; ctr.shadowBlur = 40 * dpr; ctr.fillStyle = luz; ctr.fill(); ctr.restore();
      }
    // luces de la web (info.luces: el agua del swim-spa), encendidas sobre el despiece
    const ls = (activa && info.luces && info.luces[String(Math.round(actual))]) || {};
    for (const [id, pl] of Object.entries(ls)) {
      const c = colorLuz(id);
      if (!c) continue;
      ctr.save(); ctr.beginPath();
      pl.forEach((p, i) => { const [x, y] = aPantalla(p); i ? ctr.lineTo(x, y) : ctr.moveTo(x, y); });
      ctr.closePath();
      // luz, no pegatina: más clara en el centro, apagándose hacia el borde, y un halo alrededor
      const [cx, cy] = aPantalla(centro(pl));
      const rad = Math.max(...pl.map((p) => { const [x, y] = aPantalla(p); return Math.hypot(x - cx, y - cy); }));
      const g = ctr.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, c.replace(/[\d.]+\)$/, "0.62)")); g.addColorStop(1, c.replace(/[\d.]+\)$/, "0.12)"));
      ctr.shadowColor = c; ctr.shadowBlur = 26 * dpr; ctr.fillStyle = g; ctr.fill(); ctr.restore();
    }
    const poly = encima && cs[encima];
    if (poly) {
      ctr.beginPath();
      poly.forEach((p, i) => { const [x, y] = aPantalla(p); i ? ctr.lineTo(x, y) : ctr.moveTo(x, y); });
      ctr.closePath();
      const c = colorDe(encima);
      ctr.fillStyle = c + "66"; ctr.fill();
      ctr.lineWidth = 3 * dpr; ctr.strokeStyle = c; ctr.stroke();
    }
    colocarBotones(cs, activa, dpr);
  }

  const centro = (poly) => {
    let a = 0, cx = 0, cy = 0;
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], k = p[0] * q[1] - q[0] * p[1];
      a += k; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k;
    });
    return a ? [cx / (3 * a), cy / (3 * a)] : poly[0];
  };
  function colocarBotones(cs, activa, dpr) {
    capaBotones.classList.toggle("visible", activa);
    const sitios = [];
    for (const vid of Object.keys(cs)) {
      let b = botones[vid];
      if (!b) {
        const e = etiquetar ? etiquetar(vid) : { texto: vid };
        b = botones[vid] = document.createElement("button");
        b.type = "button";
        b.className = "boton-vivienda" + (e.destacada ? " destacada" : "");
        b.style.setProperty("--color", colorDe(vid));
        b.innerHTML = `<i></i>${e.texto}`;
        b.addEventListener("click", () => alPulsar(vid));
        b.addEventListener("pointerenter", () => { encima = vid; pintarResalte(); });
        b.addEventListener("pointerleave", () => { encima = null; pintarResalte(); });
        capaBotones.append(b);
      }
      // dentro del marco y por debajo de la cabecera, aunque el contorno toque el borde del fotograma; `bajar` (0-1)
      // lo acerca al borde de abajo de su contorno (la azotea: el rótulo, sobre el suelo y no en el cielo)
      const e = etiquetar ? etiquetar(vid) : {};
      let [x, y] = aPantalla(centro(cs[vid]));
      if (e.bajar) y += (Math.max(...cs[vid].map((p) => aPantalla(p)[1])) - y) * e.bajar;
      const cw = lienzo.clientWidth, ch = lienzo.clientHeight;
      x = clamp(x / dpr, 70, cw - 70); y = clamp(y / dpr, arriba + 64, ch - 40);   // +64: debajo de la pista «Pulsa cualquier vivienda»
      sitios.push({ b, x, y, w: b.offsetWidth || 90, h: b.offsetHeight || 28 });
      b.tabIndex = activa ? 0 : -1;
    }
    // Sin rótulos montados (Jacobo, Porfirio 12, 2026-12-07: «1º D, 2º D, 3º B… se intercalan»): de arriba abajo, cada
    // uno que pise a uno ya colocado baja lo justo para quedar debajo, con 6 px de aire.
    sitios.sort((a, b) => a.y - b.y);
    for (let i = 0; i < sitios.length; i++) {
      const s = sitios[i];
      for (let j = 0; j < i; j++) {
        const o = sitios[j];
        if (Math.abs(s.x - o.x) < (s.w + o.w) / 2 + 6 && Math.abs(s.y - o.y) < (s.h + o.h) / 2 + 6) s.y = o.y + (s.h + o.h) / 2 + 6;
      }
    }
    for (const s of sitios) s.b.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%)`;
  }

  const dentro = (p, poly) => {
    let d = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) d = !d;
    }
    return d;
  };
  const area = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

  const viviendaEn = (ev) => {
    if (sac || actual < activarDesde * N) return null;
    const r = lienzo.getBoundingClientRect(), dpr = lienzo.width / r.width;
    const u = ((ev.clientX - r.left) * dpr - enc.x) / enc.w, v = ((ev.clientY - r.top) * dpr - enc.y) / enc.h;
    const cs = contornosDe(Math.round(actual));
    const dentroDe = Object.keys(cs).filter((k) => dentro([u, v], cs[k]));
    dentroDe.sort((a, b) => area(cs[a]) - area(cs[b]));   // la más pequeña: la que de verdad está bajo el dedo
    return dentroDe[0] || null;
  };

  resalte.addEventListener("pointermove", (ev) => {
    const v = viviendaEn(ev);
    if (v !== encima) {
      encima = v;
      resalte.style.cursor = v ? "pointer" : "";
      rotulo.hidden = !v;
      if (v) rotulo.innerHTML = rotular(v);
      pintarResalte();
    }
    if (v) { rotulo.style.left = ev.clientX + "px"; rotulo.style.top = ev.clientY + "px"; }
  });
  resalte.addEventListener("pointerleave", () => { encima = null; rotulo.hidden = true; pintarResalte(); });
  resalte.addEventListener("click", (ev) => { const v = viviendaEn(ev); if (v) alPulsar(v); });

  // ---- «Sacar» una vivienda (Jacobo, Porfirio 12, 2026-12-07: «que salga esa vivienda para un lado… la veas entera por
  // encima, con las luces, y la puedas cliquear»). Animación propia (generado/sacar_<vid>_<formato>.json + fotogramas del
  // mismo tamaño que los del despiece, que empiezan en su último fotograma). Va por tiempo, no con el scroll, que queda
  // parado. Al final, encima, los puntos de imágenes y 360, como en la planta 3D; «Volver» la pasa al revés.
  const capaSacar = document.createElement("div");
  capaSacar.className = "capa-sacar";
  capaSacar.hidden = true;
  seccion.querySelector(".pegajoso").append(capaSacar);
  let sac = null;          // { info, imgs, p (0-1), dir (1 sale, -1 vuelve, 0 quieta), t, esperando, pintado, ida, vuelta }
  let vS = null;           // vídeo del «sacar» en el móvil (uno para todas las viviendas)
  // solo sobre la animación: la ficha, el visor, el 360 y el vídeo se abren encima con la vivienda aún sacada y tienen que
  // poder bajar (Jacobo, Porfirio 12, 2026-12-07: en el móvil la ficha no bajaba y no se veían renders, 360 ni vídeo)
  const bloquear = (e) => { if (sac) e.preventDefault(); };
  for (const ev of ["wheel", "touchmove"]) seccion.addEventListener(ev, bloquear, { passive: false });
  window.addEventListener("keydown", (e) => {
    if (!sac) return;
    if (e.key === "Escape") volver();
    else if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"].includes(e.key) && e.target === document.body) e.preventDefault();
  });
  const cargarSacar = (s, n) => {
    if (s.imgs[n]) return s.imgs[n].lista;
    const im = new Image();
    im.decoding = "async";
    im.lista = new Promise((ok) => { im.onload = () => { im.cargada = true; ok(im); }; im.onerror = () => ok(null); });
    im.src = base + s.info.patron.replace("{n:04d}", String(n).padStart(4, "0"));
    s.imgs[n] = im;
    return im.lista;
  };
  function colocarCajaSacar() {
    const caja = capaSacar.querySelector(".caja-sacar");
    if (!caja) return;
    const dpr = lienzo.width / (lienzo.clientWidth || 1);
    Object.assign(caja.style, { left: enc.x / dpr + "px", top: enc.y / dpr + "px", width: enc.w / dpr + "px", height: enc.h / dpr + "px" });
    separarPuntos(caja, enc.w / dpr, enc.h / dpr);
  }
  // puntos demasiado juntos (en el móvil, la foto del baño y su 360 se montaban): se apartan lo justo, sin moverse más de
  // 14 px de su sitio (Porfirio 12, 2026-12-07)
  function separarPuntos(caja, w, h) {
    const MIN = 26, MAXD = 14;
    const ps = [...caja.querySelectorAll(".punto")].map((el) => ({ el, x0: (parseFloat(el.style.left) / 100) * w, y0: (parseFloat(el.style.top) / 100) * h, dx: 0, dy: 0 }));
    for (let it = 0; it < 30; it++) {
      let movido = false;
      for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) {
        const A = ps[a], B = ps[b];
        let vx = B.x0 + B.dx - A.x0 - A.dx, vy = B.y0 + B.dy - A.y0 - A.dy, d = Math.hypot(vx, vy);
        if (d >= MIN) continue;
        if (d < 0.01) { vx = 1; vy = 0; d = 1; }
        const em = (MIN - d) / 2 + 0.5;
        A.dx -= (vx / d) * em; A.dy -= (vy / d) * em; B.dx += (vx / d) * em; B.dy += (vy / d) * em;
        movido = true;
      }
      for (const p of ps) { const r = Math.hypot(p.dx, p.dy); if (r > MAXD) { p.dx *= MAXD / r; p.dy *= MAXD / r; } }
      if (!movido) break;
    }
    for (const p of ps) p.el.style.translate = p.dx || p.dy ? `${p.dx.toFixed(1)}px ${p.dy.toFixed(1)}px` : "";
  }
  function volver() {
    if (!sac || sac.dir === -1) return;
    capaSacar.classList.remove("visible");
    sac.dir = -1; sac.t = performance.now();
  }
  function terminarSacar() {
    sac = null;
    capaSacar.hidden = true; capaSacar.replaceChildren();
    seccion.classList.remove("sacando");
    pintado = -1;
  }
  // contenido: lo que va en la franja de abajo (nombre y datos de la vivienda); acciones: botones junto a «Volver»
  async function sacar(datos, { puntos = [], contenido = [], acciones = [] } = {}) {
    if (sac || actual < activarDesde * N) return false;
    const s = sac = { info: datos, imgs: new Array(datos.fotogramas + 1), p: 0, dir: 0, t: 0, esperando: true, pintado: -1 };
    encima = null; rotulo.hidden = true; resalte.style.cursor = "";
    seccion.classList.add("sacando");
    ctr.clearRect(0, 0, resalte.width, resalte.height);
    // la animación arranca en el último fotograma del despiece: se termina de llegar a él antes de empezar
    if (automatico) { auto.estado = 2; auto.p = 1; }
    else window.scrollTo({ top: seccion.offsetTop + seccion.offsetHeight - window.innerHeight, behavior: "smooth" });
    // móvil: ida y vuelta en vídeo (la vuelta, un vídeo al revés: hacia atrás no se reproduce); sin ellos, los webp
    const [a, z, ida, vuelta] = await Promise.all([cargarSacar(s, 1), cargarSacar(s, datos.fotogramas),
      usarVideo && traerVideo(aVideo(datos.patron)), usarVideo && traerVideo(aVideo(datos.patron, "_vuelta"))]);
    if (!a || !z) { terminarSacar(); return false; }      // fotogramas sin subir (render a medias): se abre la ficha
    if (ida && vuelta) { s.ida = ida; s.vuelta = vuelta; vS ??= crearVideo(); }
    else for (let n = 2; n < datos.fotogramas; n++) cargarSacar(s, n);
    const caja = document.createElement("div");
    caja.className = "caja-sacar";
    caja.append(...puntos);
    const pie = document.createElement("div");
    pie.className = "pie-sacar";
    const botones = document.createElement("div");
    botones.className = "pie-botones";
    const bv = document.createElement("button");
    bv.type = "button"; bv.className = "accion"; bv.textContent = "Volver al edificio"; bv.onclick = volver;
    botones.append(...acciones, bv);
    pie.append(...contenido, botones);
    capaSacar.append(caja, pie);
    capaSacar.hidden = false;
    s.dir = 1;
    return true;
  }
  // encaje del sacar: arranca igual que el final del despiece y, al acercarse la cámara, la vivienda iluminada (caja
  // "vivienda" del json, de encuadre_sacar.py) queda entera y centrada en el hueco entre la cabecera y la franja de datos
  // (Jacobo, Porfirio 12, 2026-12-07: «que se enfoque bien la vivienda… bien centrado, para que se pueda ver bien»; la
  // franja tapaba media planta)
  const encajeSacar = (s) => {
    const e = encajar(N), b = s.info.vivienda;
    if (!b) return e;
    const W = lienzo.width, H = lienzo.height, dpr = W / (lienzo.clientWidth || 1);
    const pie = capaSacar.querySelector(".pie-sacar"), r = lienzo.getBoundingClientRect();
    const alto0 = (arriba + 12) * dpr, lado = 16 * dpr;
    const bajo = pie ? Math.max(0, r.bottom - pie.getBoundingClientRect().top + 14) * dpr : 28 * dpr;
    const m = 0.06, u0 = b[0] - m * (b[2] - b[0]), u1 = b[2] + m * (b[2] - b[0]), v0 = b[1] - m * (b[3] - b[1]), v1 = b[3] + m * (b[3] - b[1]);
    const A = s.info.ancho, Al = s.info.alto;
    // sin pasar de 1,4 píxeles de pantalla por píxel de fotograma: más cerca se vería blando
    const k = Math.min(1.4, (W - 2 * lado) / ((u1 - u0) * A), (H - alto0 - bajo) / ((v1 - v0) * Al));
    const w = A * k, h = Al * k;
    const enRango = (x, lo, hi) => (lo <= hi ? clamp(x, lo, hi) : (lo + hi) / 2);
    let x = W / 2 - ((u0 + u1) / 2) * w, y = (alto0 + H - bajo) / 2 - ((v0 + v1) / 2) * h;
    if (w >= W) x = enRango(x, W - w, 0);          // si el fotograma cubre la pantalla, sin destapar sus bordes
    if (h >= H) y = enRango(y, H - h, 0);
    const t = suave(0.4, 1, s.p);
    return { w: e.w + (w - e.w) * t, h: e.h + (h - e.h) * t, x: e.x + (x - e.x) * t, y: e.y + (y - e.y) * t };
  };
  function pasoSacar(ahora) {
    const s = sac, M = s.info.fotogramas;
    if (s.ida) {                                       // móvil con vídeo: su tiempo es el avance
      if (s.dir) {
        const src = s.dir === 1 ? s.ida : s.vuelta;
        if (s.puesto !== src) {
          s.puesto = src; vS.src = src;
          const r = Math.max(0.25, Math.min(4, M / 24 / (s.info.duracion || M / 20)));   // 24 fps, como secuencia_a_video.py
          vS.defaultPlaybackRate = vS.playbackRate = r;
          vS.play().catch(() => {});
        }
        const conImagen = vS.readyState >= 2 && vS.duration && vS.currentTime > 0;
        if (conImagen) { const q = Math.min(1, vS.currentTime / vS.duration); s.p = s.dir === 1 ? q : 1 - q; }
        if (vS.ended) s.p = s.dir === 1 ? 1 : 0;
        const n = Math.round(1 + s.p * (M - 1));
        if (conImagen && !vS.ended && n !== s.pintado) { enc = encajeSacar(s); dibujar(vS); s.pintado = n; colocarCajaSacar(); }
      }
      const n = Math.round(1 + s.p * (M - 1));       // quieta (al final) o recién acabada: el webp exacto
      if (n !== s.pintado && s.imgs[n] && s.imgs[n].cargada) { enc = encajeSacar(s); dibujar(s.imgs[n]); s.pintado = n; colocarCajaSacar(); }
      if (s.dir === 1 && s.p >= 1) { s.dir = 0; capaSacar.classList.add("visible"); }
      if (s.dir === -1 && s.p <= 0) terminarSacar();
      return;
    }
    if (s.dir) {
      const dt = Math.min(0.1, (ahora - s.t) / 1000); s.t = ahora;
      const p = clamp(s.p + (s.dir * dt) / (s.info.duracion || M / 20));
      const n = Math.round(1 + p * (M - 1));
      if (s.imgs[n] && s.imgs[n].cargada) s.p = p; else cargarSacar(s, n);     // espera al fotograma: sin saltos
    }
    const n = Math.round(1 + s.p * (M - 1));
    if (n !== s.pintado && s.imgs[n] && s.imgs[n].cargada) {
      enc = encajeSacar(s); dibujar(s.imgs[n]); s.pintado = n; colocarCajaSacar();
    }
    if (s.dir === 1 && s.p >= 1) { s.dir = 0; capaSacar.classList.add("visible"); }
    if (s.dir === -1 && s.p <= 0) terminarSacar();
  }

  // fuera de la pantalla (leyendo las fichas), el bucle no hace nada: ni medir ni pintar
  let seVe = true;
  new IntersectionObserver(([e]) => { seVe = e.isIntersecting; }).observe(seccion);
  const bucle = (ahora) => {
    if (!seVe && !sac && !rec && auto.estado !== 1) { requestAnimationFrame(bucle); return; }
    if (sac && !sac.esperando) {
      pasoSacar(ahora || performance.now());
      requestAnimationFrame(bucle);
      return;
    }
    if (sac && sac.esperando && sac.dir === 1 && Math.round(actual) === N && pintado === N) {
      sac.esperando = false; sac.t = ahora || performance.now();
      ctr.clearRect(0, 0, resalte.width, resalte.height);        // fuera el brillo de la azotea: no casaría con los fotogramas
    }
    if (automatico) avanzarAuto(ahora || performance.now());
    else avanzarRecorrido(ahora || performance.now());
    const p = progreso();
    objetivo = 1 + p * (N - 1);
    actual += (objetivo - actual) * 0.18;               // suave: el fotograma alcanza al scroll sin saltos
    if (Math.abs(objetivo - actual) < 0.05 || videoEnMarcha()) actual = objetivo;    // el vídeo ya va suave
    if (p !== pIntro) {                                 // solo si cambia: escribir estilos en cada fotograma también cuesta
      pIntro = p;
      intro.style.opacity = String(clamp(1 - p / 0.06));
      intro.style.transform = `translateY(${-p * 60}px)`;
      intro.style.visibility = p > 0.06 ? "hidden" : "visible";     // los botones de la portada no se pulsan ocultos
    }
    const activa = actual >= activarDesde * N;
    leyenda.hidden = !activa;
    if (activa !== seccion.classList.contains("activa")) {
      seccion.classList.toggle("activa", activa); pintarResalte();
      if (activa && !yaActiva) { yaActiva = true; alActivar(); }      // p. ej., adelantar la carga de lo que se pulsa
    }
    if (!activa && encima) { encima = null; rotulo.hidden = true; }
    pintar();
    requestAnimationFrame(bucle);
  };
  // «Ver viviendas» de la portada: la animación entera sola, hasta el último fotograma (Jacobo, Porfirio 12, 2026-12-07:
  // «que si le das al botón de ver viviendas, que haga la animación entera… así la gente que en vez de scrollear le dé al
  // botón también vea la animación»). En escritorio baja la página por el despiece en `duracion` segundos, con entrada y
  // salida suaves, esperando a cada fotograma; la rueda, el dedo o una tecla lo cortan y la página queda donde esté.
  // En táctil es la misma reproducción automática que el primer gesto.
  let rec = null;
  const cortarRecorrido = () => { rec = null; };
  for (const ev of ["wheel", "touchstart", "keydown"]) window.addEventListener(ev, cortarRecorrido, { passive: true });
  function recorrer() {
    if (sac) return;
    if (automatico) {
      if (auto.estado === 2) { auto.p = 0; if (usarVideo) { vD.pause(); vD.currentTime = 0; } }
      auto.estado = 1; auto.t = performance.now(); window.scrollTo(0, seccion.offsetTop);
      return;
    }
    const y0 = window.scrollY, y1 = seccion.offsetTop + seccion.offsetHeight - window.innerHeight;
    if (y1 <= y0) return;
    rec = { y0, y1, q: 0, t: performance.now() };
  }
  const avanzarRecorrido = (ahora) => {
    if (!rec) return;
    const dt = Math.min(0.1, (ahora - rec.t) / 1000); rec.t = ahora;
    const q = Math.min(1, rec.q + dt / duracion);
    const e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
    const y = rec.y0 + (rec.y1 - rec.y0) * e;
    const n = Math.round(1 + clamp((y - seccion.offsetTop) / (seccion.offsetHeight - window.innerHeight)) * (N - 1));
    if (!(imgs[n] && imgs[n].cargada)) { cargar(n); return; }          // espera al fotograma: sin saltos
    rec.q = q;
    window.scrollTo({ top: y, behavior: "instant" });
    if (q >= 1) rec = null;
  };

  window.addEventListener("resize", () => { medir(); if (sac) { sac.pintado = -1; colocarCajaSacar(); } });
  medir();
  requestAnimationFrame(bucle);
  // el nombre del edificio (arriba a la izquierda) lleva siempre a la portada: fuera la vivienda sacada, sin animación de
  // vuelta, y en el móvil la animación automática vuelve a esperar el gesto (Jacobo, Porfirio 12, 2026-12-07: «eso siempre»)
  function alInicio() {
    if (sac) terminarSacar();
    rec = null;
    if (automatico) { auto.estado = 0; auto.p = 0; }
    if (usarVideo) { vD.pause(); vD.currentTime = 0; }
    actual = objetivo = 1; pintado = -1;
  }
  // adelantar lo que hace falta para sacar una vivienda al momento (app.js, al acabar el despiece): en el móvil con
  // vídeo, sus dos vídeos y el primer y último webp; si no, los primeros fotogramas
  function precargar(datos) {
    const webp = (n) => new Promise((ok) => {
      const im = new Image(); im.onload = im.onerror = ok; im.src = base + datos.patron.replace("{n:04d}", String(n).padStart(4, "0"));
    });
    if (usarVideo) return Promise.all([webp(1), webp(datos.fotogramas), traerVideo(aVideo(datos.patron)), traerVideo(aVideo(datos.patron, "_vuelta"))]);
    const ns = [1, datos.fotogramas];
    for (let n = 2; n <= Math.min(14, datos.fotogramas - 1); n++) ns.push(n);
    return Promise.all(ns.map(webp));
  }
  return { sacar, volver, alInicio, recorrer, precargar };
}
