/**
 * Menú «Trampil» de la planilla de contingencia (Google Sheets).
 *
 * Se pega una sola vez en Extensiones → Apps Script de la planilla. Los respaldos
 * de la app actualizan la misma planilla, así que el script se conserva.
 *
 * Todo lo que hace es AGREGAR filas al final de las hojas del equipo (Clientes
 * nuevos, Trabajos nuevos, Ítems, Cambios de estado, Ítems hechos y Pagos), igual
 * que si alguien las escribiera a mano. Nunca edita ni borra filas: así la app las
 * importa igual cuando vuelve.
 *
 * Copia de las reglas de la app (src/actions/jobs.ts) y de los pasos de
 * src/lib/sheets-panel.ts (ACTIONS). Si cambian allá, actualízalas aquí.
 *
 * @OnlyCurrentDoc
 */

var HOJA = {
  panel: "Panel",
  ficha: "Ficha",
  registrar: "Registrar trabajo",
  calc: "Cálculos",
  como: "Cómo usar",
  clientes: "Clientes nuevos",
  trabajos: "Trabajos nuevos",
  items: "Ítems",
  estados: "Cambios de estado",
  hechos: "Ítems hechos",
  pagos: "Pagos",
  tarifario: "Tarifario",
  listas: "Listas",
  registrados: "Clientes registrados",
};

/** Pasos de estado con los nombres de los botones de la app. */
var PASOS = [
  { nombre: "Confirmar cotización", a: "Confirmado", desde: ["Cotización"] },
  { nombre: "Tomar pedido", a: "En proceso", desde: ["Confirmado"] },
  { nombre: "Marcar terminado", a: "Terminado", desde: ["Confirmado", "En proceso"] },
  { nombre: "Corrección hecha", a: "Terminado", desde: ["Correcciones"] },
  { nombre: "Enviado al cliente", a: "En revisión por el cliente", desde: ["Terminado"] },
  { nombre: "Deshacer envío", a: "Terminado", desde: ["En revisión por el cliente"] },
  { nombre: "Corrección", a: "Correcciones", desde: ["Terminado", "En revisión por el cliente"] },
  { nombre: "Finalizar", a: "Finalizado", desde: ["Terminado", "En revisión por el cliente"] },
  { nombre: "Anular", a: "Cancelado", desde: ["Cotización", "Confirmado", "En proceso", "Terminado", "En revisión por el cliente", "Correcciones"] },
];

/** Casillas de la Ficha (las mismas que deja editables la app). */
// Igual que FICHA_BUTTONS y FICHA_INPUTS en src/lib/sheets-panel.ts.
var FICHA = {
  trabajo: "C4", soy: "H4", tomar: "G3", aviso: "B5",
  pasos: ["B17", "D17", "B18", "D18"], colPaso: "BE", etiquetas: ["C17", "E17", "C18", "E18"],
  tipo: "H13", medio: "I13", atajo: "H14", limpiar: "J14", notaSoltar: "C19", otroMonto: "H15", operacion: "H16", guardar: "G18",
  itemDesde: 22, itemHasta: 41, colHecho: 8,
};

/** Casillas de Registrar trabajo. Igual que REGISTRAR_BUTTONS y REGISTRAR_INPUTS en src/lib/sheets-panel.ts. */
var REG = {
  soy: "H4", aviso: "B5", codigo: "G2", cliente: "C6", nuevoNombre: "C7", nuevoWhatsapp: "E7", descripcion: "C9",
  ciclo: "C10", urgencia: "C11", entrega: "C12", quien: "C13", estado: "C14",
  atajo: FICHA.atajo, limpiar: FICHA.limpiar, otroMonto: FICHA.otroMonto, medio: FICHA.medio,
  operacion: FICHA.operacion, guardar: FICHA.guardar, verFicha: "B17", limpiarHoja: "B4",
  itemDesde: 21, itemHasta: 32,
};

/* ---------------- Menú ---------------- */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Trampil")
    .addItem("Nuevo trabajo", "abrirNuevoTrabajo")
    .addItem("Cambiar estado", "abrirCambiarEstado")
    .addItem("Registrar pago o devolución", "abrirPago")
    .addItem("Marcar ítems hechos", "abrirItems")
    .addSeparator()
    .addItem("Quién soy", "abrirQuienSoy")
    .addItem("Ir al Panel", "irAlPanel")
    .addItem("Ir a la Ficha", "irALaFicha")
    .addSeparator()
    .addItem("Ayuda", "abrirAyuda")
    .addToUi();
}

function abrirNuevoTrabajo() { ir_(HOJA.registrar).getRange(REG.cliente).activate(); }
function abrirCambiarEstado() { ventana_("estado", "Cambiar estado", 480, 520); }
function abrirPago() {
  var hoja = ir_(HOJA.ficha);
  hoja.getRange(codigoFicha_(hoja) ? FICHA.tipo : FICHA.trabajo).activate();
}
function abrirItems() { ventana_("items", "Marcar ítems hechos", 480, 560); }
function abrirQuienSoy() { ventana_("soy", "Quién soy", 380, 260); }
function irAlPanel() { ir_(HOJA.panel); }
function irALaFicha() { ir_(HOJA.ficha); }

/** «Cómo usar», como ventana: las hojas donde se anota están ocultas. */
function abrirAyuda() {
  var pasos = [
    ["Panel", "Atrasados, entregas de la semana, lo que falta cobrar, los cobros del día y lo que está por tomar. Se recalcula solo."],
    ["Quién soy", "La primera vez elige tu nombre (Trampil → Quién soy o la casilla «Soy» de la Ficha). Lo que anotes queda a tu nombre."],
    ["Nuevo trabajo", "Elige Confirmado para registrar el adelanto. Marca Guardar trabajo una vez para guardar el trabajo y el adelanto juntos."],
    ["Ficha", "Elige el trabajo arriba. Completa los campos con borde y marca la casilla de la acción para guardar. En Panel puedes elegir Día o Noche para el equipo."],
    ["Estado", "Marca uno de los pasos de «Cambiar estado». Solo aparecen los posibles, con las mismas reglas que la app."],
    ["Pagos", "En Registrar pago elige 50 %, Todo o Personalizado. Otro monto tiene prioridad. La casilla junto al importe permite borrarlo. Revisa Se registrará antes de guardar."],
    ["Ítems", "En la Ficha elige «Sí» en la columna Hecho. Desmarcar se hace en la app."],
    ["Cuando vuelva el sistema", "El administrador importa todo desde Datos → Contingencia → Importar cambios."],
  ];
  var html = '<div style="font:13px/1.5 Arial,sans-serif;color:#1d1d1d;padding:4px 6px">' +
    pasos.map(function (p) {
      return '<div style="border:1px solid #e0e0e0;border-radius:16px;padding:10px 14px;margin-bottom:8px"><b>' + p[0] + '</b><div style="color:#6b6b6b">' + p[1] + '</div></div>';
    }).join("") + '</div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(480).setHeight(560), "Cómo usar la planilla");
}

function ventana_(modo, titulo, ancho, alto) {
  var t = HtmlService.createTemplateFromFile("Ventana");
  t.modo = modo;
  SpreadsheetApp.getUi().showModalDialog(t.evaluate().setWidth(ancho).setHeight(alto), titulo);
}

function ir_(nombre) {
  var ss = SpreadsheetApp.getActive();
  var hoja = ss.getSheetByName(nombre);
  ss.setActiveSheet(hoja);
  return hoja;
}

function limpiarMonto_(hoja) {
  hoja.getRangeList([FICHA.atajo, FICHA.otroMonto]).clearContent();
  hoja.getRange(FICHA.otroMonto).activate();
}

/* ---------------- Ficha: campos editables ---------------- */

function onEdit(e) {
  if (!e || !e.range) return;
  var hoja = e.range.getSheet();
  if (hoja.getName() === HOJA.registrar) return registrarEdit_(e, hoja);
  if (hoja.getName() !== HOJA.ficha) return;
  var fila = e.range.getRow();
  var col = e.range.getColumn();
  var a1 = hoja.getRange(fila, col).getA1Notation();
  // El aviso anterior se borra con el siguiente cambio.
  if (a1 !== FICHA.aviso) hoja.getRange(FICHA.aviso).clearContent();
  try {
    if (a1 === FICHA.trabajo) return limpiarFicha_(hoja);
    if (a1 === FICHA.soy) return guardarSoy_(String(e.value || ""));
    if (col === FICHA.colHecho && fila >= FICHA.itemDesde && fila <= FICHA.itemHasta) return itemDesdeFicha_(hoja, fila, String(e.value || ""));
    // Botones: casillas que se marcan y el script vuelve a desmarcar.
    var boton = a1 === FICHA.tomar || a1 === FICHA.guardar || a1 === FICHA.limpiar || FICHA.pasos.indexOf(a1) >= 0;
    if (!boton) return;
    var marcado = String(e.value).toUpperCase() === "TRUE";
    e.range.setValue(false);
    if (!marcado) return;
    if (a1 === FICHA.tomar) {
      // La misma casilla toma o suelta, según lo que diga la etiqueta.
      var codigo = codigoFicha_(hoja);
      if (trabajo_(codigo).responsable) {
        var nota = String(hoja.getRange(FICHA.notaSoltar).getValue() || "").trim();
        var msg = soltarPedido(codigo, nota);
        hoja.getRange(FICHA.notaSoltar).clearContent();
        return aviso_(msg);
      }
      return aviso_(aplicarPaso(codigo, "Tomar pedido", ""));
    }
    if (a1 === FICHA.guardar) return pagoDesdeFicha_(hoja);
    if (a1 === FICHA.limpiar) return limpiarMonto_(hoja);
    // El nombre del paso sale de Cálculos: la etiqueta de la Ficha dice «Guardando…» mientras tanto.
    var paso = SpreadsheetApp.getActive().getSheetByName(HOJA.calc).getRange(FICHA.colPaso + (2 + FICHA.pasos.indexOf(a1))).getDisplayValue();
    if (paso) aviso_(aplicarPaso(codigoFicha_(hoja), paso, ""));
  } catch (err) {
    aviso_(err.message || String(err), true);
  }
}

/* ---------------- Registrar trabajo: como la Ficha, sin ventanas ---------------- */

// Al elegir un ítem del tarifario, la cantidad empieza en 1 (se puede cambiar);
// si se borra el ítem, también su cantidad.
function cantidadPorDefecto_(hoja, rango) {
  if (rango.getColumn() > 2 || rango.getLastColumn() < 2) return false;
  var desde = Math.max(rango.getRow(), REG.itemDesde);
  var hasta = Math.min(rango.getLastRow(), REG.itemHasta);
  if (desde > hasta) return false;
  for (var fila = desde; fila <= hasta; fila++) {
    var item = String(hoja.getRange("B" + fila).getValue() || "").trim();
    var cant = hoja.getRange("F" + fila);
    if (!item) cant.clearContent();
    else if (cant.getValue() === "" || cant.getValue() == null) cant.setValue(1);
  }
  return true;
}

function registrarEdit_(e, hoja) {
  var a1 = e.range.getA1Notation();
  // El script se instala antes del respaldo que sustituye la plantilla anterior.
  var anterior = a1 === "G17" && hoja.getRange("G10").getDisplayValue() === "Adelanto";
  var pago = anterior ? { atajo: "H11", otroMonto: "H12", medio: "H13", operacion: "H14", guardar: "G17" } : REG;
  if (a1 !== REG.aviso) hoja.getRange(REG.aviso).clearContent();
  try {
    if (cantidadPorDefecto_(hoja, e.range)) return;
    if (a1 === REG.soy) return guardarSoy_(String(e.value || ""));
    // RF-57: al cambiar la urgencia, la entrega pasa al plazo de esa urgencia (luego se puede cambiar a mano).
    if (a1 === REG.urgencia) return entregaPorPlazo_(hoja);
    if (a1 !== pago.guardar && a1 !== REG.limpiar && a1 !== REG.limpiarHoja) return;
    var marcado = String(e.value).toUpperCase() === "TRUE";
    if (!marcado) return;
    if (a1 === REG.limpiar) return limpiarMonto_(hoja);
    // «Limpiar hoja»: borra el trabajo a medio llenar. Lo ya guardado no se toca.
    if (a1 === REG.limpiarHoja) {
      limpiarRegistrar_(hoja, pago);
      return aviso_("Hoja limpia. Puedes empezar otro trabajo.", false, hoja);
    }
    var r = crearTrabajo(formRegistrar_(hoja, pago));
    limpiarRegistrar_(hoja, pago);
    // «Ver en la Ficha»: deja el trabajo nuevo elegido en la Ficha y el enlace a mano.
    var ss = SpreadsheetApp.getActive();
    var ficha = ss.getSheetByName(HOJA.ficha);
    SpreadsheetApp.flush();
    var etiqueta = etiquetaTrabajo_(r.codigo);
    if (ficha && etiqueta) {
      ficha.getRange(FICHA.trabajo).setValue(etiqueta);
      limpiarFicha_(ficha);
      var link = SpreadsheetApp.newRichTextValue().setText("Ver " + r.codigo + " en la Ficha →").setLinkUrl("#gid=" + ficha.getSheetId()).build();
      hoja.getRange(REG.verFicha).setRichTextValue(link);
    }
    aviso_(r.mensaje + " Ya está elegido en la Ficha.", false, hoja);
  } catch (err) {
    aviso_(err.message || String(err), true, hoja);
  } finally {
    if (a1 === pago.guardar || a1 === REG.limpiar || a1 === REG.limpiarHoja) e.range.setValue(false);
  }
}

/** Lee el formulario con las mismas reglas que Nuevo trabajo de la app (RF-58, RF-59, RF-60). */
function formRegistrar_(hoja, pago) {
  pago = pago || REG;
  var v = function (a1) { return hoja.getRange(a1).getValue(); };
  var txt = function (a1) { return String(hoja.getRange(a1).getDisplayValue() || "").trim(); };
  exigirSoy_();
  var lista = txt(REG.cliente);
  var nuevoNombre = txt(REG.nuevoNombre);
  var nuevoWa = soloDigitos_(txt(REG.nuevoWhatsapp));
  if (lista && (nuevoNombre || nuevoWa)) throw new Error("Elige al cliente de la lista o escribe uno nuevo, no los dos.");
  var cliente;
  if (lista) {
    var partes = lista.split(" · ");
    cliente = { nuevo: false, nombre: partes[0], whatsapp: soloDigitos_(partes[partes.length - 1]) };
  } else if (nuevoNombre || nuevoWa) {
    if (nuevoWa.length !== 9) throw new Error("El WhatsApp del cliente nuevo debe tener 9 dígitos.");
    // RF-36: un WhatsApp ya registrado es ese cliente. Con el mismo nombre se usa ese cliente;
    // con otro nombre se avisa en vez de cambiarle el nombre en silencio.
    var ya = clientes_().filter(function (c) { return c.whatsapp === nuevoWa; })[0];
    if (ya && mismoNombre_(ya.nombre, nuevoNombre)) cliente = { nuevo: false, nombre: ya.nombre, whatsapp: nuevoWa };
    else if (ya) throw new Error("Ese WhatsApp ya es de " + ya.nombre + ": elígelo en la lista de clientes.");
    else cliente = { nuevo: true, nombre: nuevoNombre, whatsapp: nuevoWa };
  } else throw new Error("Elige al cliente o escribe uno nuevo.");
  var ciclo = Number(v(REG.ciclo));
  if (!(ciclo >= 1 && ciclo <= 10)) throw new Error("Falta el ciclo (1 a 10): cambia el precio de los ítems × ciclo.");
  var items = [];
  hoja.getRange("B" + REG.itemDesde + ":F" + REG.itemHasta).getDisplayValues().forEach(function (r) {
    if (r[0]) items.push({ item: r[0], cantidad: Number(r[4]) || 1 });
  });
  if (!items.length) throw new Error("Agrega al menos un ítem del tarifario.");
  var entrega = v(REG.entrega);
  if (!(entrega instanceof Date)) throw new Error("Falta la fecha de entrega (por ejemplo 22/12/2026 18:00).");
  if (entrega.getTime() < Date.now() - 60000) throw new Error("La fecha de entrega ya pasó: elige una fecha futura.");
  var confirmado = txt(REG.estado) === "Confirmado";
  var yo = confirmado && txt(REG.quien) === "Yo lo tomo";
  var adelanto = 0;
  if (confirmado) {
    adelanto = montoDe_(montoElegido_(hoja, pago), { pendiente: Number(v("H8")) }, "Adelanto");
    if (adelanto <= 0) throw new Error("Para confirmar falta el adelanto: elige 50 %, Todo u otro monto.");
  }
  return {
    cliente: cliente, descripcion: txt(REG.descripcion), ciclo: ciclo, urgencia: txt(REG.urgencia) || "Normal",
    entrega: Utilities.formatDate(entrega, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), "yyyy-MM-dd'T'HH:mm"),
    items: items, estadoInicial: confirmado ? "Confirmado" : "Cotización", responsable: yo ? soy_() : "",
    adelanto: adelanto, medio: confirmado ? txt(pago.medio) : "", operacion: confirmado ? txt(pago.operacion) : "",
  };
}

function mismoNombre_(a, b) {
  var n = function (s) { return String(s || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " "); };
  return n(a) !== "" && n(a) === n(b);
}

function limpiarRegistrar_(hoja, pago) {
  pago = pago || REG;
  [REG.cliente, REG.nuevoNombre, REG.nuevoWhatsapp, REG.descripcion, REG.ciclo, REG.entrega, pago.atajo, pago.otroMonto, pago.operacion].forEach(function (a1) { hoja.getRange(a1).clearContent(); });
  hoja.getRange("B" + REG.itemDesde + ":F" + REG.itemHasta).clearContent();
  hoja.getRange(REG.urgencia).setValue("Normal");
  entregaPorPlazo_(hoja);
  hoja.getRange(REG.quien).setValue("Por tomar");
  hoja.getRange(REG.estado).setValue("Cotización");
}

/** Entrega = ahora + plazo de la urgencia (Tarifario, columna «Plazo (h)»), redondeada a la hora siguiente. */
function entregaPorPlazo_(hoja) {
  var horas = plazoHoras_(String(hoja.getRange(REG.urgencia).getDisplayValue() || "Normal"));
  if (!horas) return;
  var d = new Date(Date.now() + horas * 3600000);
  d.setMinutes(0, 0, 0);
  d = new Date(d.getTime() + 3600000);
  hoja.getRange(REG.entrega).setValue(d);
}

function plazoHoras_(urgencia) {
  var u = datosUrgencias_().filter(function (x) { return x.nombre === urgencia; })[0];
  return u ? u.horas : 0;
}

function datosUrgencias_() {
  var tar = SpreadsheetApp.getActive().getSheetByName(HOJA.tarifario);
  return tar.getRange(2, 11, 6, 3).getValues().filter(function (r) { return r[0]; })
    .map(function (r) { return { nombre: String(r[0]), pct: Number(r[1]) || 0, horas: Number(r[2]) || 0 }; });
}

/** «PL26-016 · Andrea Quispe · Panel…»: la etiqueta con la que la Ficha elige el trabajo (Listas!F). */
function etiquetaTrabajo_(codigo) {
  var listas = SpreadsheetApp.getActive().getSheetByName(HOJA.listas);
  var v = listas.getRange("F2:F" + listas.getLastRow()).getDisplayValues();
  for (var i = 0; i < v.length; i++) if (codigo_(v[i][0]) === codigo) return v[i][0];
  return "";
}

function limpiarFicha_(hoja) {
  hoja.getRange(FICHA.aviso).clearContent();
  [FICHA.atajo, FICHA.otroMonto, FICHA.operacion, FICHA.notaSoltar].forEach(function (a1) { hoja.getRange(a1).clearContent(); });
  [FICHA.tomar, FICHA.guardar, FICHA.limpiar].concat(FICHA.pasos).forEach(function (a1) { hoja.getRange(a1).setValue(false); });
}

function codigoFicha_(hoja) {
  return codigo_(hoja.getRange(FICHA.trabajo).getDisplayValue());
}

/** «Otro monto» tiene prioridad en los dos formularios. */
function montoElegido_(hoja, campos) {
  var otro = hoja.getRange(campos.otroMonto).getValue();
  if (otro !== "" && otro != null) {
    if (typeof otro !== "number" || !(otro > 0)) throw new Error("Escribe un importe positivo en Otro monto.");
    return otro;
  }
  var atajo = hoja.getRange(campos.atajo).getDisplayValue();
  return atajo === "50 %" || atajo === "Todo" ? atajo : "";
}

function pagoDesdeFicha_(hoja) {
  var r = registrarPago({
    codigo: codigoFicha_(hoja),
    tipo: hoja.getRange(FICHA.tipo).getDisplayValue(),
    medio: hoja.getRange(FICHA.medio).getDisplayValue(),
    monto: montoElegido_(hoja, FICHA),
    operacion: hoja.getRange(FICHA.operacion).getDisplayValue(),
  });
  [FICHA.atajo, FICHA.otroMonto, FICHA.operacion].forEach(function (a1) { hoja.getRange(a1).clearContent(); });
  aviso_(r);
}

function itemDesdeFicha_(hoja, fila, valor) {
  var celda = hoja.getRange(fila, FICHA.colHecho);
  var antes = hoja.getRange(fila, FICHA.colHecho + 4).getDisplayValue(); // L: copia de la fórmula
  // La casilla vuelve a mostrar lo anotado (la fórmula está copiada en la columna L).
  celda.setFormula(hoja.getRange(fila, FICHA.colHecho + 4).getFormula());
  var item = hoja.getRange(fila, 2).getDisplayValue();
  if (!item || valor === antes) return;
  if (valor !== "Sí") return aviso_("Lo ya marcado se desmarca en la app cuando vuelva.", true);
  aviso_(marcarItems(codigoFicha_(hoja), [item]));
}

/* ---------------- Datos para las ventanas ---------------- */

/** Todo lo que necesitan las ventanas, en una sola llamada. */
function datos() {
  var ss = SpreadsheetApp.getActive();
  var listas = ss.getSheetByName(HOJA.listas);
  var col = function (letra) {
    return listas.getRange(letra + "2:" + letra + listas.getLastRow()).getDisplayValues().map(function (r) { return r[0]; }).filter(String);
  };
  var tar = ss.getSheetByName(HOJA.tarifario);
  var t = tar.getRange(2, 1, Math.max(1, tar.getLastRow() - 1), 13).getValues();
  var tarifario = t.filter(function (r) { return r[0]; }).map(function (r) {
    return { item: String(r[0]), categoria: String(r[1]), unidad: String(r[2]), precio: Number(r[3]) || 0, ciclo: r[4] === "× ciclo" };
  });
  var factores = {};
  t.forEach(function (r) { if (r[7] !== "" && r[8] !== "") factores[Number(r[7])] = Number(r[8]); });
  var urgencias = datosUrgencias_();
  return {
    soy: soy_(),
    personas: col("D"),
    medios: col("B"),
    tipos: col("C"),
    tarifario: tarifario,
    factores: factores,
    urgencias: urgencias,
    clientes: clientes_(),
    trabajos: trabajosConItems_(),
    pasos: PASOS,
    prefijos: prefijos_().mapa,
  };
}

/* ---------------- Acciones (las usan la Ficha y las ventanas) ---------------- */

/** Aplica un paso de estado con las mismas reglas de la app. Devuelve el mensaje para mostrar. */
function aplicarPaso(codigo, paso, motivo) {
  return conCandado_(function () {
    var quien = exigirSoy_();
    var j = trabajo_(codigo);
    var nombre = paso.indexOf("Corrección ") === 0 && paso !== "Corrección hecha" ? "Corrección" : paso;
    var p = PASOS.filter(function (x) { return x.nombre === nombre; })[0];
    if (!p) throw new Error("Paso desconocido: " + paso);
    if (p.desde.indexOf(j.estado) < 0) throw new Error(j.codigo + " está en «" + j.estado + "»: no se puede «" + paso + "».");
    var items = itemsDe_(j.codigo);
    if (nombre === "Confirmar cotización") {
      var mitad = redondear_(j.total / 2);
      var falta = redondear_(mitad - j.pagado);
      if (falta > 0.004) throw new Error("Para confirmar falta pagar " + soles_(falta) + " (el 50 % es " + soles_(mitad) + "). Registra el adelanto primero.");
    }
    if (nombre === "Tomar pedido" && j.responsable && j.responsable !== quien) throw new Error(j.responsable + " ya lo tomó.");
    if (nombre === "Marcar terminado") {
      var faltan = items.filter(function (i) { return i.hecho !== "Sí"; }).length;
      if (faltan > 0) throw new Error(faltan === 1 ? "Falta 1 ítem por marcar." : "Faltan " + faltan + " ítems por marcar.");
      if (j.pagado <= 0.004) throw new Error("Este trabajo no tiene ningún pago: registra el adelanto antes de marcarlo terminado.");
    }
    if (nombre === "Finalizar" && j.pendiente > 0.004) throw new Error("No se puede finalizar: falta cobrar " + soles_(j.pendiente) + ". Registra el pago primero.");
    if (nombre === "Anular" && motivo === undefined) motivo = "";
    var h = SpreadsheetApp.getActive().getSheetByName(HOJA.estados);
    var fila = agregar_(h, { "Código": j.codigo, "Nuevo estado": p.a, "Fecha y hora": new Date(), "Quién": quien, "Motivo": motivo || "" });
    h.getRange(fila, columna_(h, "Fecha y hora")).setNumberFormat("dd/mm/yyyy hh:mm");
    return j.codigo + " pasó a " + p.a + ".";
  });
}

/**
 * Soltar (RF-61): lo hecho sigue a tu nombre y lo que falta vuelve a Por tomar.
 * Se anota en «Cambios de estado» con Motivo «Soltó el pedido · nota»; la importación lo entiende.
 */
function soltarPedido(codigo, nota) {
  return conCandado_(function () {
    var quien = exigirSoy_();
    var j = trabajo_(codigo);
    if (!j.responsable) throw new Error("Este pedido no lo tiene nadie.");
    if (j.responsable !== quien) throw new Error("Solo " + j.responsable + " puede soltarlo.");
    if (j.estado !== "En proceso" && j.estado !== "Correcciones") throw new Error(j.codigo + " está en «" + j.estado + "»: se suelta mientras está En proceso o en Correcciones.");
    var items = itemsDe_(j.codigo);
    var hechos = items.filter(function (i) { return i.hecho === "Sí"; }).length;
    var faltan = items.length - hechos;
    var h = SpreadsheetApp.getActive().getSheetByName(HOJA.estados);
    var fila = agregar_(h, {
      "Código": j.codigo, "Nuevo estado": j.estado === "En proceso" ? "Confirmado" : j.estado,
      "Fecha y hora": new Date(), "Quién": quien, "Motivo": "Soltó el pedido" + (nota ? " · " + nota : ""),
    });
    h.getRange(fila, columna_(h, "Fecha y hora")).setNumberFormat("dd/mm/yyyy hh:mm");
    if (!faltan) return "Soltaste " + j.codigo + ". Vuelve a Por tomar.";
    return "Soltaste " + j.codigo + ": " + (hechos ? hechos + " de " + items.length + " quedan a tu nombre; " : "") +
      (faltan === 1 ? "falta 1 ítem" : "faltan " + faltan + " ítems") + " y vuelve a Por tomar.";
  });
}

/** Registra un adelanto, pago o devolución. «50 %» y «Todo» se calculan sobre lo pendiente, como en la app. */
function registrarPago(p) {
  return conCandado_(function () {
    var quien = exigirSoy_();
    var j = trabajo_(p.codigo);
    var tipo = p.tipo || "Pago";
    var monto = montoDe_(p.monto, j, tipo);
    if (!(monto > 0)) throw new Error("Escribe el monto (o elige 50 % o Todo).");
    if (!p.medio) throw new Error("Elige el medio de pago.");
    if (tipo === "Devolución") {
      if (monto > j.pagado + 0.004) throw new Error("No se puede devolver más de lo pagado (" + soles_(j.pagado) + ").");
    } else if (monto > j.pendiente + 0.004) {
      throw new Error("El monto es mayor que lo pendiente (" + soles_(j.pendiente) + ").");
    }
    var h = SpreadsheetApp.getActive().getSheetByName(HOJA.pagos);
    var fila = agregar_(h, {
      "Código del trabajo": j.codigo, "Tipo": tipo, "Monto": monto, "Fecha": hoy_(),
      "Medio": p.medio, "Número de operación": p.operacion ? String(p.operacion) : "", "Quién lo registró": quien, "Motivo": p.motivo || "",
    });
    h.getRange(fila, columna_(h, "Fecha")).setNumberFormat("dd/mm/yyyy");
    return (tipo === "Devolución" ? "Devolución de " : tipo + " de ") + soles_(monto) + " para " + j.codigo + ".";
  });
}

/** Marca ítems hechos. Se anotan en «Ítems hechos» (la app los importa también para trabajos nuevos). */
function marcarItems(codigo, items) {
  return conCandado_(function () {
    var quien = exigirSoy_();
    var j = trabajo_(codigo);
    // Como en la app: solo quien tiene el pedido marca sus ítems, mientras se trabaja.
    if (!j.responsable) throw new Error("Primero toma el pedido.");
    if (j.responsable !== quien) throw new Error("Este pedido lo tiene " + j.responsable + ".");
    if (j.estado !== "En proceso" && j.estado !== "Correcciones") throw new Error(j.codigo + " está en «" + j.estado + "»: los ítems se marcan En proceso o en Correcciones.");
    var actuales = itemsDe_(j.codigo);
    var h = SpreadsheetApp.getActive().getSheetByName(HOJA.hechos);
    if (!h) throw new Error("Falta la hoja «Ítems hechos»: espera al próximo respaldo de la app.");
    var n = 0;
    items.forEach(function (item) {
      var it = actuales.filter(function (x) { return x.item === item; })[0];
      if (!it || it.hecho === "Sí") return;
      var fila = agregar_(h, { "Código": j.codigo, "Ítem": item, "Quién": quien, "Fecha y hora": new Date() });
      h.getRange(fila, columna_(h, "Fecha y hora")).setNumberFormat("dd/mm/yyyy hh:mm");
      n++;
    });
    if (!n) return "No había ítems por marcar.";
    return n === 1 ? "Ítem marcado como hecho en " + j.codigo + "." : n + " ítems marcados como hechos en " + j.codigo + ".";
  });
}

/**
 * Crea un trabajo como la app: el código sale solo (prefijo del primer ítem y el
 * número compartido), con su cliente, ítems, estado inicial y adelanto.
 */
function crearTrabajo(f) {
  return conCandado_(function () {
    var quien = exigirSoy_();
    var ss = SpreadsheetApp.getActive();
    if (!f.descripcion || String(f.descripcion).trim().length < 3) throw new Error("Falta la descripción.");
    if (!f.items || !f.items.length) throw new Error("Agrega al menos un ítem del tarifario.");
    if (!f.entrega) throw new Error("Falta la fecha de entrega.");
    var entrega = Utilities.parseDate(String(f.entrega).slice(0, 16), ss.getSpreadsheetTimeZone(), "yyyy-MM-dd'T'HH:mm");
    if (entrega.getTime() < Date.now() - 60000) throw new Error("La fecha de entrega ya pasó: elige una fecha futura.");
    if (!f.cliente) throw new Error("Elige al cliente.");
    var whatsapp = soloDigitos_(f.cliente.whatsapp);
    if (whatsapp.length !== 9) throw new Error("El WhatsApp del cliente debe tener 9 dígitos.");
    var nombre = String(f.cliente.nombre || "").trim();
    var ya = clientes_().filter(function (c) { return c.whatsapp === whatsapp; })[0];
    if (f.cliente.nuevo && !ya && nombre.length < 2) throw new Error("Falta el nombre del cliente.");
    if (!f.cliente.nuevo && !ya) throw new Error("Ese cliente no está en la lista. Elige «Cliente nuevo».");
    if (ya) nombre = ya.nombre;
    var d = datos();
    var porItem = {};
    d.tarifario.forEach(function (t) { porItem[t.item] = t; });
    f.items.forEach(function (x) { if (!porItem[x.item]) throw new Error("«" + x.item + "» no está en el tarifario."); });
    var primero = porItem[f.items[0].item];
    var total = totalDe_(f, d);
    var adelanto = Number(f.adelanto) || 0;
    var confirmado = f.estadoInicial === "Confirmado";
    if (adelanto > total + 0.004) throw new Error("El adelanto es mayor que el total.");
    if (confirmado && adelanto + 0.004 < redondear_(total / 2)) throw new Error("Para confirmar, el adelanto debe ser al menos el 50 %: " + soles_(redondear_(total / 2)) + ".");
    if (adelanto > 0 && !f.medio) throw new Error("Elige el medio del adelanto.");
    var prefijo = d.prefijos[primero.categoria] || String(f.items[0].item).split("-")[0];
    var codigo = siguienteCodigo_(prefijo);
    // Todo o nada: si algo falla a mitad, se borran las filas que se alcanzaron a escribir,
    // para que no quede un cliente suelto que bloquee el siguiente intento.
    var escritas = [];
    var agregar = function (hoja, valores) {
      var fila = agregar_(hoja, valores);
      escritas.push({ hoja: hoja, fila: fila, valores: valores });
      return fila;
    };
    try {
    // RF-36: nunca dos clientes con el mismo WhatsApp.
    if (!ya) agregar(ss.getSheetByName(HOJA.clientes), { "Nombre": nombre, "WhatsApp": formatoCelular_(whatsapp), "Universidad": f.cliente.universidad || "", "Carrera": f.cliente.carrera || "", "Ciclo": Number(f.ciclo) || "" });

    // «2026-12-22T18:00» del calendario: hora de la planilla (Lima), no la del servidor.
    var jt = ss.getSheetByName(HOJA.trabajos);
    var fila = agregar(jt, {
      "Código": codigo, "WhatsApp del cliente": nombre + " · " + formatoCelular_(whatsapp), "Descripción": String(f.descripcion).trim(),
      "Ciclo": Number(f.ciclo) || 5, "Curso": f.curso || "", "Profesor": f.profesor || "", "Sección": f.seccion || "",
      "Fecha de entrega": entrega, "Urgencia": f.urgencia || "Normal", "Responsable": f.responsable || "",
      "Adicional": Number(f.adicional) > 0 ? Number(f.adicional) : "", "Precio final": Number(f.precioFinal) > 0 ? Number(f.precioFinal) : "",
    });
    jt.getRange(fila, columna_(jt, "Fecha de entrega")).setNumberFormat("dd/mm/yyyy hh:mm");
    var it = ss.getSheetByName(HOJA.items);
    f.items.forEach(function (x) {
      agregar(it, { "Código del trabajo": codigo, "Ítem": x.item, "Cantidad": Math.max(1, Math.round(Number(x.cantidad) || 1)) });
    });
    SpreadsheetApp.flush();

    // Estado inicial y adelanto: Cotización, Confirmado (por tomar) o En proceso (con responsable), como en la app.
    if (adelanto > 0) {
      var ph = ss.getSheetByName(HOJA.pagos);
        var pf = agregar(ph, { "Código del trabajo": codigo, "Tipo": "Adelanto", "Monto": adelanto, "Fecha": hoy_(), "Medio": f.medio || "", "Número de operación": f.operacion || "", "Quién lo registró": quien });
      ph.getRange(pf, columna_(ph, "Fecha")).setNumberFormat("dd/mm/yyyy");
    }
    var nuevoEstado = !confirmado ? "Cotización" : f.responsable ? "En proceso" : "";
    if (nuevoEstado) {
      var eh = ss.getSheetByName(HOJA.estados);
      var ef = agregar(eh, { "Código": codigo, "Nuevo estado": nuevoEstado, "Fecha y hora": new Date(), "Quién": nuevoEstado === "En proceso" ? f.responsable : quien });
      eh.getRange(ef, columna_(eh, "Fecha y hora")).setNumberFormat("dd/mm/yyyy hh:mm");
    }
    } catch (err) {
      escritas.reverse().forEach(function (x) {
        try { quitarFila_(x.hoja, x.fila, x.valores); } catch (ignorar) {}
      });
      throw err;
    }
    return { codigo: codigo, mensaje: "Trabajo " + codigo + " creado." };
  });
}

/** Total como en la app: ítems × factor de ciclo, recargo por urgencia y adicional; o el precio final acordado. */
function totalDe_(f, d) {
  if (Number(f.precioFinal) > 0) return redondear_(Number(f.precioFinal));
  var factor = d.factores[Number(f.ciclo) || 5] || 1;
  var por = {};
  d.tarifario.forEach(function (t) { por[t.item] = t; });
  var sub = 0;
  f.items.forEach(function (x) {
    var t = por[x.item];
    sub += redondear_(t.precio * Math.max(1, Math.round(Number(x.cantidad) || 1)) * (t.ciclo ? factor : 1));
  });
  var u = d.urgencias.filter(function (x) { return x.nombre === (f.urgencia || "Normal"); })[0];
  return redondear_(sub * (1 + (u ? u.pct : 0) / 100) + (Number(f.adicional) || 0));
}

/** Guarda quién está usando la planilla en este navegador. */
function guardarSoy(nombre) {
  guardarSoy_(nombre);
  return "Listo, " + nombre + ".";
}

/* ---------------- Lectura de la hoja Cálculos ---------------- */

function trabajos_() {
  var h = SpreadsheetApp.getActive().getSheetByName(HOJA.calc);
  var n = h.getLastRow() - 1;
  if (n < 1) return [];
  var v = h.getRange(2, 1, n, 26).getValues();
  return v.filter(function (r) { return r[0]; }).map(function (r) {
    return {
      codigo: String(r[0]), cliente: String(r[1]), whatsapp: String(r[2]), descripcion: String(r[3]),
      entrega: r[4] instanceof Date ? r[4].getTime() : null, urgencia: String(r[5]), responsable: String(r[6]), estado: String(r[7]),
      total: Number(r[8]) || 0, pagado: Number(r[9]) || 0, pendiente: Number(r[10]) || 0, abierto: r[11] === 1, atrasado: r[12] === 1,
      correcciones: Number(r[21]) || 0,
    };
  });
}

function trabajo_(codigo) {
  var c = codigo_(codigo);
  if (!c) throw new Error("Elige un trabajo.");
  var j = trabajos_().filter(function (x) { return x.codigo === c; })[0];
  if (!j) throw new Error("No encuentro el trabajo " + c + " en la planilla.");
  return j;
}

/** Ítems de la planilla (columnas AT a AY de Cálculos). */
function todosLosItems_() {
  var h = SpreadsheetApp.getActive().getSheetByName(HOJA.calc);
  var n = h.getLastRow() - 1;
  if (n < 1) return [];
  return h.getRange(2, 46, n, 6).getValues().filter(function (r) { return r[0]; }).map(function (r) {
    return { codigo: String(r[0]), item: String(r[1]), cantidad: Number(r[2]) || 1, subtotal: Number(r[3]) || 0, hecho: String(r[4]), quien: String(r[5]) };
  });
}

function itemsDe_(codigo) {
  return todosLosItems_().filter(function (i) { return i.codigo === codigo; });
}

function trabajosConItems_() {
  var items = todosLosItems_();
  return trabajos_().map(function (j) {
    j.items = items.filter(function (i) { return i.codigo === j.codigo; });
    return j;
  });
}

function clientes_() {
  var ss = SpreadsheetApp.getActive();
  var out = [];
  [HOJA.registrados, HOJA.clientes].forEach(function (nombre) {
    var h = ss.getSheetByName(nombre);
    if (!h || h.getLastRow() < 2) return;
    h.getRange(2, 1, h.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) {
      if (r[0] && soloDigitos_(r[1]).length === 9) out.push({ nombre: r[0], whatsapp: soloDigitos_(r[1]) });
    });
  });
  return out;
}

/** Prefijo por tipo de servicio y último número usado (tabla de «Cómo usar»). */
function prefijos_() {
  var h = SpreadsheetApp.getActive().getSheetByName(HOJA.como);
  var v = h.getDataRange().getDisplayValues();
  var mapa = {};
  var ultimo = 0;
  var cabecera = -1;
  v.forEach(function (r, i) {
    var texto = r.join(" ");
    var m = /Último número usado en \d{4}: (\d+)/.exec(texto);
    if (m) ultimo = Number(m[1]);
    if (r[2] === "Prefijo") cabecera = i;
    if (cabecera >= 0 && i > cabecera && r[1] && r[2]) mapa[r[1]] = r[2];
  });
  return { mapa: mapa, ultimo: ultimo };
}

/** El número es compartido por todos los tipos: sigue al mayor usado este año (sistema o planilla). */
function siguienteCodigo_(prefijo) {
  var aa = String(new Date().getFullYear()).slice(-2);
  var mayor = prefijos_().ultimo;
  var re = new RegExp("^[A-Z]{2}" + aa + "-(\\d+)$");
  var jt = SpreadsheetApp.getActive().getSheetByName(HOJA.trabajos);
  var codigos = jt.getRange(2, 1, Math.max(1, jt.getLastRow() - 1), 1).getDisplayValues().map(function (r) { return r[0]; });
  trabajos_().forEach(function (j) { codigos.push(j.codigo); });
  codigos.forEach(function (c) {
    var m = re.exec(String(c).trim().toUpperCase());
    if (m) mayor = Math.max(mayor, Number(m[1]));
  });
  return prefijo + aa + "-" + ("00" + (mayor + 1)).slice(-3);
}

/* ---------------- Escritura ---------------- */

/** Escribe en la primera fila vacía (las hojas traen filas preparadas con fórmulas y desplegables). */
function agregar_(hoja, valores) {
  var cab = hoja.getRange(1, 1, 1, hoja.getLastColumn()).getDisplayValues()[0];
  // Columnas opcionales (Motivo): si no existen, se crean al final.
  Object.keys(valores).forEach(function (k) {
    if (cab.indexOf(k) < 0 && valores[k] !== "") {
      hoja.getRange(1, cab.length + 1).setValue(k);
      cab.push(k);
    }
  });
  var clave = cab[0];
  var col = hoja.getRange(2, 1, Math.max(1, hoja.getMaxRows() - 1), 1).getDisplayValues();
  var fila = 0;
  for (var i = col.length - 1; i >= 0; i--) {
    if (col[i][0] !== "") { fila = i + 3; break; }
  }
  if (!fila) fila = 2;
  if (fila > hoja.getMaxRows()) hoja.insertRowsAfter(hoja.getMaxRows(), 50);
  try {
    Object.keys(valores).forEach(function (k) {
      var c = cab.indexOf(k);
      if (c < 0 || valores[k] === "" || valores[k] === undefined || valores[k] === null) return;
      hoja.getRange(fila, c + 1).setValue(valores[k]);
    });
  } catch (err) {
    // Una celda rechazada no deja la fila a medias.
    quitarFila_(hoja, fila, valores);
    throw err;
  }
  if (!clave) throw new Error("La hoja «" + hoja.getName() + "» no tiene cabecera.");
  return fila;
}

/** Borra solo las celdas que escribió agregar_ (las columnas calculadas de la fila quedan). */
function quitarFila_(hoja, fila, valores) {
  Object.keys(valores).forEach(function (k) {
    var c = columna_(hoja, k);
    if (c > 0) hoja.getRange(fila, c).clearContent();
  });
}

function columna_(hoja, cabecera) {
  return hoja.getRange(1, 1, 1, hoja.getLastColumn()).getDisplayValues()[0].indexOf(cabecera) + 1;
}

function conCandado_(fn) {
  var candado = LockService.getDocumentLock();
  if (!candado.tryLock(20000)) throw new Error("Otra persona está guardando en la planilla. Inténtalo de nuevo.");
  try {
    var r = fn();
    SpreadsheetApp.flush();
    return r;
  } finally {
    candado.releaseLock();
  }
}

/* ---------------- Quién soy ---------------- */

function claveSoy_() {
  return "soy:" + Session.getTemporaryActiveUserKey();
}

function soy_() {
  try {
    return PropertiesService.getDocumentProperties().getProperty(claveSoy_()) || "";
  } catch (e) {
    return "";
  }
}

function guardarSoy_(nombre) {
  PropertiesService.getDocumentProperties().setProperty(claveSoy_(), nombre);
  if (nombre) aviso_("Listo, " + nombre + ". Lo que anotes quedará a tu nombre.");
}

function exigirSoy_() {
  var s = soy_();
  if (!s) throw new Error("Primero elige quién eres: casilla «Soy» de la Ficha o Trampil → Quién soy.");
  return s;
}

/* ---------------- Utilidades ---------------- */

function codigo_(texto) {
  return String(texto || "").split(" · ")[0].replace(/\s/g, "").toUpperCase();
}

function montoDe_(valor, j, tipo) {
  var t = String(valor === undefined || valor === null ? "" : valor).trim();
  var base = tipo === "Devolución" ? j.pagado : j.pendiente;
  if (t === "50 %") return redondear_(base / 2);
  if (t === "Todo") return redondear_(base);
  if (typeof valor === "number") return redondear_(valor);
  return redondear_(Number(t.replace(/[^\d,.-]/g, "").replace(",", ".")) || 0);
}

/** Hoy a medianoche en la zona horaria de la planilla. */
function hoy_() {
  var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  return Utilities.parseDate(Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), tz, "yyyy-MM-dd");
}

function redondear_(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function soles_(n) {
  return "S/ " + redondear_(n).toFixed(2);
}

function soloDigitos_(s) {
  var d = String(s || "").replace(/\D/g, "");
  return d.length === 11 && d.indexOf("51") === 0 ? d.slice(2) : d;
}

function formatoCelular_(d) {
  return d.length === 9 ? d.slice(0, 3) + " " + d.slice(3, 6) + " " + d.slice(6) : d;
}

/**
 * Aviso a la vista: franja bajo «Trabajo» en la Ficha (verde si se guardó, roja si no)
 * y el aviso pequeño de la esquina. Sin ventanas: no piden permisos a nadie.
 */
function aviso_(texto, error, hoja) {
  var ss = SpreadsheetApp.getActive();
  var ficha = hoja || ss.getSheetByName(HOJA.ficha);
  if (ficha) ficha.getRange(ficha.getName() === HOJA.registrar ? REG.aviso : FICHA.aviso).setValue((error ? "✕  No se guardó: " : "✓  ") + texto);
  ss.toast(texto, error ? "No se guardó" : "Trampil", error ? 8 : 4);
}

