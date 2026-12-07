// Visor 360 propio (WebGL, sin librerías): una panorámica equirectangular 2:1 que se mira arrastrando.
// Ratón o dedo para girar, rueda o pellizco para acercar, flechas del teclado. Lo usa app.js con abrirPanorama().

const VERT = `attribute vec2 p; varying vec2 v; void main() { v = p; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `precision highp float;
varying vec2 v;
uniform sampler2D tex;
uniform float yaw, pitch, tanMedio, aspecto;
const float PI = 3.14159265359;
void main() {
  vec3 d = normalize(vec3(v.x * tanMedio * aspecto, v.y * tanMedio, -1.0));
  float cp = cos(pitch), sp = sin(pitch);
  d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);          // cabeceo
  float cy = cos(yaw), sy = sin(yaw);
  d = vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);          // giro
  float lon = atan(d.x, -d.z), lat = asin(clamp(d.y, -1.0, 1.0));
  gl_FragColor = texture2D(tex, vec2(0.5 + lon / (2.0 * PI), 0.5 - lat / PI));
}`;

export function crearVisor360(lienzo) {
  const gl = lienzo.getContext("webgl", { antialias: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(prog, n);
  const U = { yaw: u("yaw"), pitch: u("pitch"), tan: u("tanMedio"), asp: u("aspecto") };
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);   // 4096 × 2048 no es potencia de 2 en los dos lados
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  let yaw = 0, pitch = 0, fov = 85, vYaw = 0, vivo = false, listo = false, arrastre = null;
  const punteros = new Map();
  const limitar = () => { pitch = Math.max(-1.45, Math.min(1.45, pitch)); fov = Math.max(35, Math.min(100, fov)); };

  const tam = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(lienzo.clientWidth * dpr), h = Math.round(lienzo.clientHeight * dpr);
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; gl.viewport(0, 0, w, h); }
  };
  // solo se repinta si algo cambió: quieta, la 360 no gasta (en el móvil, una pantalla entera 60 veces por segundo
  // calentaba y frenaba el resto; Porfirio 12, 2026-12-07)
  let ultima = "";
  const pintar = () => {
    if (!vivo) return;
    if (!arrastre && Math.abs(vYaw) > 1e-4) { yaw += vYaw; vYaw *= 0.85; }   // inercia corta al soltar
    tam();
    const ahora = `${listo}|${yaw}|${pitch}|${fov}|${lienzo.width}|${lienzo.height}`;
    if (listo && ahora !== ultima) {
      ultima = ahora;
      gl.uniform1f(U.yaw, yaw); gl.uniform1f(U.pitch, pitch);
      gl.uniform1f(U.tan, Math.tan((fov * Math.PI) / 360)); gl.uniform1f(U.asp, lienzo.width / lienzo.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    requestAnimationFrame(pintar);
  };

  lienzo.addEventListener("pointerdown", (e) => {
    lienzo.setPointerCapture(e.pointerId); punteros.set(e.pointerId, [e.clientX, e.clientY]);
    arrastre = { x: e.clientX, y: e.clientY }; vYaw = 0;
  });
  lienzo.addEventListener("pointermove", (e) => {
    if (!punteros.has(e.pointerId)) return;
    const antes = [...punteros.values()];
    punteros.set(e.pointerId, [e.clientX, e.clientY]);
    if (punteros.size === 2) {                                    // pellizco: zoom
      const ahora = [...punteros.values()];
      const dist = (a) => Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
      if (antes.length === 2) fov *= dist(antes) / dist(ahora);
      limitar(); return;
    }
    if (!arrastre) return;
    const k = ((fov * Math.PI) / 180) / lienzo.clientHeight;      // un píxel de arrastre = un píxel de imagen; la imagen sigue al dedo
    const dx = (e.clientX - arrastre.x) * k, dy = (e.clientY - arrastre.y) * k;
    yaw += dx; pitch += dy; vYaw = Math.max(-0.03, Math.min(0.03, dx)); arrastre = { x: e.clientX, y: e.clientY }; limitar();
  });
  const soltar = (e) => { punteros.delete(e.pointerId); if (!punteros.size) arrastre = null; };
  lienzo.addEventListener("pointerup", soltar); lienzo.addEventListener("pointercancel", soltar);
  lienzo.addEventListener("wheel", (e) => { e.preventDefault(); fov *= Math.exp(e.deltaY * 0.001); limitar(); }, { passive: false });

  return {
    abrir(src, alListo, mirar = 0, bajar = 0) {     // vista al abrir: grados a la derecha del centro y grados hacia abajo
      listo = false; ultima = ""; yaw = -mirar * Math.PI / 180; pitch = -bajar * Math.PI / 180; vYaw = 0;
      fov = lienzo.clientHeight > lienzo.clientWidth ? 100 : 85;   // móvil en vertical: más campo, que se entienda la estancia
      const img = new Image();
      img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        listo = true; alListo && alListo();
      };
      img.src = src;
      if (!vivo) { vivo = true; requestAnimationFrame(pintar); }
    },
    cerrar() { vivo = false; },
    tecla(k) {
      const paso = 0.08;
      if (k === "ArrowLeft") yaw += paso; else if (k === "ArrowRight") yaw -= paso;
      else if (k === "ArrowUp") pitch += paso; else if (k === "ArrowDown") pitch -= paso;
      else if (k === "+" || k === "=") fov *= 0.9; else if (k === "-") fov *= 1.1;
      limitar();
    },
  };
}
