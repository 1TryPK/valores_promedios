let rawData = [];

// Referencias al DOM
const selectFecha = document.getElementById("select-fecha");
const selectSymbol = document.getElementById("select-symbol");
const inputFrom = document.getElementById("date-from");
const inputTo = document.getElementById("date-to");
const infoDescription = document.getElementById("info-description");
const infoCurrency = document.getElementById("info-currency");
const resultBanner = document.getElementById("result-banner");
const filteredTotals = document.getElementById("filtered-totals");
const tbodyFiltered = document.querySelector("#table-filtered tbody");
const tbodyAll = document.querySelector("#table-all tbody");

// Cambio entre pestañas superiores
function switchTab(tab) {
  document.getElementById("tab-compras").classList.toggle("active", tab === "compras");
  document.getElementById("tab-ventas").classList.toggle("active", tab === "ventas");
  document.getElementById("view-compras").classList.toggle("hidden", tab !== "compras");
  document.getElementById("view-ventas").classList.toggle("hidden", tab !== "ventas");
}

// Convierte "2020-11-08,21:54:54" en objeto Date y extrae "YYYY-MM-DD"
function parseIBKRDate(dateStr) {
  if (!dateStr || dateStr.trim() === "") return null;
  const clean = dateStr.trim().replace(",", "T");
  const dateObj = new Date(clean);
  if (isNaN(dateObj.getTime())) return null;
  return {
    dateObj,
    ymd: dateStr.trim().split(",")[0] // "2020-11-08"
  };
}

// Formato dd-mmm-yyyy (ej. 13-oct-2025)
function formatShortDate(ymdStr) {
  if (!ymdStr) return "-";
  const [y, m, d] = ymdStr.split("-");
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${d}-${meses[parseInt(m, 10) - 1]}-${y}`;
}

// Formato numérico
function formatNumber(val, decimals = 2) {
  const num = parseFloat(val);
  if (isNaN(num)) return "0";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

// 1. Inicializar lista de reportes disponibles
async function init() {
  try {
    const response = await fetch("compras/lista.json");
    const fechas = await response.json();
    
    // Ordenar fechas de más reciente a más antigua
    fechas.sort((a, b) => b.localeCompare(a));

    selectFecha.innerHTML = "";
    fechas.forEach(fecha => {
      const opt = document.createElement("option");
      opt.value = fecha;
      opt.textContent = fecha;
      selectFecha.appendChild(opt);
    });

    if (fechas.length > 0) {
      await loadCSV(fechas[0]);
    }
  } catch (err) {
    resultBanner.textContent = "Error al cargar compras/lista.json. Asegúrate de ejecutar esto en GitHub Pages o un servidor local.";
    console.error(err);
  }
}

// 2. Cargar CSV correspondiente a la fecha elegida
async function loadCSV(fecha) {
  resultBanner.textContent = `Cargando reporte ${fecha}.csv...`;
  inputTo.value = fecha; // Actualiza el campo "To" a la fecha del reporte seleccionado

  Papa.parse(`compras/${fecha}.csv`, {
    download: true,
    header: true,
    skipEmptyLines: true,
    complete: function(results) {
      rawData = results.data.map(row => ({
        Symbol: (row.Symbol || "").trim(),
        OpenDateTime: (row.OpenDateTime || "").trim(),
        Quantity: parseNum(row.Quantity),
        CostBasisPrice: parseNum(row.CostBasisPrice),
        CostBasisMoney: parseNum(row.CostBasisMoney),
        CurrencyPrimary: (row.CurrencyPrimary || "").trim(),
        Description: (row.Description || "").trim(),
        parsedDate: parseIBKRDate(row.OpenDateTime)
      })).filter(r => r.Symbol !== "");

      populateSymbols();
    },
    error: function(err) {
      resultBanner.textContent = `No se encontró el archivo compras/${fecha}.csv`;
      console.error(err);
    }
  });
}

// 3. Llenar selector de Symbols únicos
function populateSymbols() {
  const currentSymbol = selectSymbol.value;
  const symbols = [...new Set(rawData.map(r => r.Symbol))].sort();

  selectSymbol.innerHTML = "";
  symbols.forEach(sym => {
    const opt = document.createElement("option");
    opt.value = sym;
    opt.textContent = sym;
    selectSymbol.appendChild(opt);
  });

  // Mantener el symbol seleccionado si existe en el nuevo reporte
  if (symbols.includes(currentSymbol)) {
    selectSymbol.value = currentSymbol;
  }

  updateDashboard();
}

// 4. Actualizar tablas y cálculos (Equivalente a tus fórmulas de GSheets)
function updateDashboard() {
  const symbol = selectSymbol.value;
  const fromDate = inputFrom.value || "1900-01-01";
  const toDate = inputTo.value || "2999-12-31";

  // Filtrar todas las filas del Symbol seleccionado
  const symbolRows = rawData.filter(r => r.Symbol === symbol);

  if (symbolRows.length === 0) return;

  // Datos informativos (Description y Currency)
  const infoRow = symbolRows.find(r => r.Description !== "") || symbolRows[0];
  infoDescription.textContent = infoRow.Description || "-";
  infoCurrency.textContent = infoRow.CurrencyPrimary || "-";

  // --- TABLA DERECHA: TODAS LAS COMPRAS + FILA SIN OPENDATETIME ARRIBA ---
  // Replica: =LET(d,FILTER(...),SORT(d,ARRAYFORMULA(IF(INDEX(d,,3)="",0,1)),TRUE,3,TRUE))
  const sortedAll = [...symbolRows].sort((a, b) => {
    const aEmpty = a.OpenDateTime === "" ? 0 : 1;
    const bEmpty = b.OpenDateTime === "" ? 0 : 1;
    if (aEmpty !== bEmpty) return aEmpty - bEmpty; // Fila vacía primero
    return a.OpenDateTime.localeCompare(b.OpenDateTime); // Luego orden ascendente
  });

  tbodyAll.innerHTML = "";
  sortedAll.forEach(row => {
    const tr = document.createElement("tr");
    if (row.OpenDateTime === "") {
      tr.classList.add("summary-row");
    }
    tr.innerHTML = `
      <td>${row.Symbol}</td>
      <td>${row.OpenDateTime || "(Total / Sin fecha)"}</td>
      <td class="num">${formatNumber(row.Quantity, 0)}</td>
      <td class="num">${formatNumber(row.CostBasisPrice, 4)}</td>
      <td class="num">${formatNumber(row.CostBasisMoney, 2)}</td>
    `;
    tbodyAll.appendChild(tr);
  });

  // --- TABLA IZQUIERDA: FILTRADA POR FECHAS (EXCLUYENDO FILA SIN FECHA) ---
  // Replica: =QUERY(..., "where Col7 >= dateFrom and Col7 <= dateTo order by Col3 Desc")
  const filteredRows = symbolRows
    .filter(r => r.parsedDate !== null) // Solo filas con fecha válida
    .filter(r => r.parsedDate.ymd >= fromDate && r.parsedDate.ymd <= toDate)
    .sort((a, b) => b.OpenDateTime.localeCompare(a.OpenDateTime)); // Orden descendente

  tbodyFiltered.innerHTML = "";
  let sumQuantity = 0;
  let sumCostMoney = 0;
  let maxDateYMD = null;

  filteredRows.forEach(row => {
    sumQuantity += row.Quantity;
    sumCostMoney += row.CostBasisMoney;

    if (!maxDateYMD || row.parsedDate.ymd > maxDateYMD) {
      maxDateYMD = row.parsedDate.ymd;
    }

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${row.OpenDateTime}</td>
      <td class="num">${formatNumber(row.Quantity, 0)}</td>
      <td class="num">${formatNumber(row.CostBasisPrice, 4)}</td>
      <td class="num">${formatNumber(row.CostBasisMoney, 2)}</td>
    `;
    tbodyFiltered.appendChild(tr);
  });

  // --- CÁLCULO DE COSTO PROMEDIO Y BANNER SUPERIOR ---
  const avgCost = sumQuantity !== 0 ? (sumCostMoney / sumQuantity) : 0;
  const avgCostRounded = Number(avgCost.toFixed(6));

  filteredTotals.textContent = `Acciones: ${formatNumber(sumQuantity, 0)} | Costo Promedio: ${avgCostRounded} | Total: ${formatNumber(sumCostMoney, 2)}`;

  const descText = infoRow.Description || symbol;
  const ultimaCompraTexto = maxDateYMD ? formatShortDate(maxDateYMD) : "sin registros";

  resultBanner.textContent = `${descText} (${symbol}): última compra registrada es del ${ultimaCompraTexto}, costo promedio ${avgCostRounded}, con un número de acciones en dicho periodo (${formatShortDate(fromDate)} : ${formatShortDate(toDate)}) de ${formatNumber(sumQuantity, 0)}`;
}

// Eventos
selectFecha.addEventListener("change", (e) => loadCSV(e.target.value));
selectSymbol.addEventListener("change", updateDashboard);
inputFrom.addEventListener("change", updateDashboard);
inputTo.addEventListener("change", updateDashboard);

// Arrancar aplicación
init();

// ==========================================
// SECCIÓN VENTAS (REPORTES PERIÓDICOS + ANUALES)
// ==========================================

let ventasRawData = [];
let ventasCortes = [];

const vSelectCorte = document.getElementById("ventas-select-corte");
const vSelectSymbol = document.getElementById("ventas-select-symbol");
const vInputFrom = document.getElementById("ventas-date-from");
const vInputTo = document.getElementById("ventas-date-to");
const vInfoDescription = document.getElementById("ventas-info-description");
const vInfoCurrency = document.getElementById("ventas-info-currency");
const vResultBanner = document.getElementById("ventas-result-banner");
const vFilteredTotals = document.getElementById("ventas-filtered-totals");
const vTbodyFiltered = document.querySelector("#ventas-table-filtered tbody");
const vTbodyAll = document.querySelector("#ventas-table-all tbody");

// Normaliza fechas de reportes periódicos ("YYYY-MM-DD,HH:MM:SS") o anuales ("YYYY-MM-DD HH:MM:SS" / "MM/DD/YYYY...")
function parseVentaDate(rawStr) {
  if (!rawStr) return null;
  const s = String(rawStr).trim();
  if (!s) return null;

  // Caso estándar IBKR: 2025-08-24,23:55:37 o 2025-08-24 23:55:37
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})[,\sT]+(\d{2}:\d{2}:\d{2})?/);
  if (isoMatch) {
    const ymd = isoMatch[1];
    const time = isoMatch[2] || "00:00:00";
    const normalizedDisplay = `${ymd},${time}`;
    const dt = new Date(`${ymd}T${time}`);
    if (!isNaN(dt.getTime())) {
      return { ymd, sortKey: `${ymd} ${time}`, display: normalizedDisplay };
    }
  }

  // Fallback para otros formatos de fecha válidos
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    const hh = String(dt.getHours()).padStart(2, "0");
    const mm = String(dt.getMinutes()).padStart(2, "0");
    const ss = String(dt.getSeconds()).padStart(2, "0");
    const ymd = `${y}-${m}-${d}`;
    return { ymd, sortKey: `${ymd} ${hh}:${mm}:${ss}`, display: `${ymd},${hh}:${mm}:${ss}` };
  }

  return null;
}

// Convierte el nombre de archivo ("2026-11-27" o "2025") a fecha límite superior YYYY-MM-DD
function corteToMaxYMD(corteName) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(corteName)) {
    return corteName;
  }
  if (/^\d{4}$/.test(corteName)) {
    return `${corteName}-12-31`;
  }
  return "2999-12-31";
}

function parseSingleCSV(url) {
  return new Promise((resolve) => {
    Papa.parse(url, {
      download: true,
      header: true,
      skipEmptyLines: true,
      complete: (results) => resolve({ ok: true, rows: results.data || [] }),
      error: () => resolve({ ok: false, rows: [] })
    });
  });
}

// Quita el problema de la coma
function parseNum(val) {
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  if (!val) return 0;
  const cleaned = String(val).trim().replace(/,/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}


// Normaliza una fila tanto de archivo periódico como de archivo anual
function normalizeVentaRow(row, sourceName) {
  const isAnnual = Object.prototype.hasOwnProperty.call(row, "T. Price") ||
                   Object.prototype.hasOwnProperty.call(row, "Date/Time") ||
                   Object.prototype.hasOwnProperty.call(row, "Comm/Fee");

  // En reportes anuales de IBKR, ignorar filas de totales/encabezados internos si existe columna Header
  if (isAnnual && row.Header && String(row.Header).trim().toLowerCase() !== "data") {
    return null;
  }

  const symbol = (row.Symbol || "").trim();
  if (!symbol) return null;

  const rawDate = isAnnual ? row["Date/Time"] : row.DateTime;
  const parsedDate = parseVentaDate(rawDate);
  if (!parsedDate) return null;

const quantity = parseNum(row.Quantity);
  if (quantity >= 0) return null; // Solo ventas (Quantity < 0)

  const tradePrice = parseNum(isAnnual ? row["T. Price"] : row.TradePrice);
  const closePrice = parseNum(isAnnual ? row["C. Price"] : row.ClosePrice);
  const proceeds = parseNum(row.Proceeds);
  const costBasis = parseNum(isAnnual ? row.Basis : row.CostBasis);

  const commFeeTax = isAnnual
    ? parseNum(row["Comm/Fee"])
    : (parseNum(row.IBCommission) + parseNum(row.Taxes));

  const currencyPeriodic = (row.CurrencyPrimary || "").trim();
  const currencyAnnual = (row.Currency || "").trim();
  const currency = currencyPeriodic || currencyAnnual || "";
  const description = (row.Description || "").trim();

  return {
    sourceName,
    isAnnual,
    Symbol: symbol,
    DateTime: parsedDate.display,
    sortKey: parsedDate.sortKey,
    ymd: parsedDate.ymd,
    Quantity: quantity,
    TradePrice: tradePrice,
    ClosePrice: closePrice,
    Proceeds: proceeds,
    CommFeeTax: commFeeTax,
    NetGain: proceeds + commFeeTax,
    CostBasis: costBasis,
    Description: description,
    CurrencyPeriodic: currencyPeriodic,
    CurrencyAnnual: currencyAnnual,
    Currency: currency
  };
}

async function initVentas() {
  try {
    const res = await fetch("ventas/lista.json");
    const lista = await res.json();

    // Ordenar cortes de más reciente a más antiguo
    ventasCortes = [...lista].sort((a, b) => corteToMaxYMD(b).localeCompare(corteToMaxYMD(a)));

    vSelectCorte.innerHTML = "";
    ventasCortes.forEach(corte => {
      const opt = document.createElement("option");
      opt.value = corte;
      opt.textContent = corte;
      vSelectCorte.appendChild(opt);
    });

    if (ventasCortes.length > 0) {
      await loadAllVentas(ventasCortes[0]);
    }
  } catch (err) {
    vResultBanner.textContent = "Error al cargar ventas/lista.json.";
    console.error(err);
  }
}

async function loadAllVentas(selectedCorte) {
  vResultBanner.textContent = `Cargando historial de ventas hasta ${selectedCorte}...`;
  const maxYMD = corteToMaxYMD(selectedCorte);
  vInputTo.value = maxYMD;

  const isSelectedPeriodic = /^\d{4}-\d{2}-\d{2}$/.test(selectedCorte);
  const selectedYear = selectedCorte.slice(0, 4);

  // Seleccionar qué archivos cargar:
  // - Todos los anuales (YYYY) con año <= al año del corte seleccionado
  // - ÚNICAMENTE el reporte periódico seleccionado (si se eligió uno)
  const filesToLoad = ventasCortes.filter((name) => {
    const isAnnualFile = /^\d{4}$/.test(name);
    if (isAnnualFile) {
      return isSelectedPeriodic ? name < selectedYear : name <= selectedYear;
    }
    return isSelectedPeriodic && name === selectedCorte;
  });

  const results = await Promise.all(
    filesToLoad.map(async (name) => {
      const fileRes = await parseSingleCSV(`ventas/${name}.csv`);
      return { name, ...fileRes };
    })
  );

  const combined = [];
  results.forEach(({ name, ok, rows }) => {
    if (!ok) return;
    rows.forEach(r => {
      const norm = normalizeVentaRow(r, name);
      if (norm && norm.ymd <= maxYMD) {
        combined.push(norm);
      }
    });
  });

  ventasRawData = combined;
  populateVentasSymbols();
}

function populateVentasSymbols() {
  const prevSymbol = vSelectSymbol.value;
  const symbols = [...new Set(ventasRawData.map(r => r.Symbol))].sort();

  vSelectSymbol.innerHTML = "";
  symbols.forEach(sym => {
    const opt = document.createElement("option");
    opt.value = sym;
    opt.textContent = sym;
    vSelectSymbol.appendChild(opt);
  });

  if (symbols.includes(prevSymbol)) {
    vSelectSymbol.value = prevSymbol;
  }

  updateVentasDashboard();
}

function updateVentasDashboard() {
  const symbol = vSelectSymbol.value;
  const fromDate = vInputFrom.value || "1900-01-01";
  const toDate = vInputTo.value || "2999-12-31";

  const symbolRows = ventasRawData.filter(r => r.Symbol === symbol);
  if (symbolRows.length === 0) {
    vInfoDescription.textContent = "-";
    vInfoCurrency.textContent = "-";
    vTbodyAll.innerHTML = "";
    vTbodyFiltered.innerHTML = "";
    vResultBanner.textContent = "Sin ventas registradas para la selección actual.";
    return;
  }

  // B4: Description de archivos periódicos
  const rowWithDesc = [...symbolRows]
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .find(r => r.Description !== "");
  const b4Desc = (rowWithDesc && rowWithDesc.Description) ? rowWithDesc.Description : symbol;

  // B5: Currency de archivos anuales (con respaldo a CurrencyPrimary)
  const rowAnnualCurr = symbolRows.find(r => r.isAnnual && r.CurrencyAnnual !== "");
  const rowAnyCurr = symbolRows.find(r => r.Currency !== "");
  const b5Currency = (rowAnnualCurr && rowAnnualCurr.CurrencyAnnual) || (rowAnyCurr && rowAnyCurr.Currency) || "-";

  vInfoDescription.textContent = b4Desc;
  vInfoCurrency.textContent = b5Currency;

  // TABLA DERECHA: Historial completo ordenado por DateTime Desc
  const allDesc = [...symbolRows].sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  vTbodyAll.innerHTML = "";
  allDesc.forEach(row => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${row.Symbol}</td>
      <td>${row.DateTime}</td>
      <td class="num">${formatNumber(row.Quantity, 0)}</td>
      <td class="num">${formatNumber(row.TradePrice, 4)}</td>
      <td class="num">${formatNumber(row.ClosePrice, 4)}</td>
      <td class="num">${formatNumber(row.Proceeds, 2)}</td>
      <td class="num">${formatNumber(row.CommFeeTax, 2)}</td>
      <td class="num">${formatNumber(row.CostBasis, 2)}</td>
    `;
    vTbodyAll.appendChild(tr);
  });

  // TABLA IZQUIERDA: Filtrado por rango [fromDate, toDate] ordenado por DateTime Asc
  const filteredAsc = symbolRows
    .filter(r => r.ymd >= fromDate && r.ymd <= toDate)
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  vTbodyFiltered.innerHTML = "";
  let sumQty = 0;       // B13 (negativo en ventas)
  let sumProceeds = 0;  // D13
  let sumNetGain = 0;   // F13 (Proceeds + Comm/Fee + Tax)
  let sumBasis = 0;     // G13

  filteredAsc.forEach(row => {
    sumQty += row.Quantity;
    sumProceeds += row.Proceeds;
    sumNetGain += row.NetGain;
    sumBasis += row.CostBasis;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${row.DateTime}</td>
      <td class="num">${formatNumber(row.Quantity, 0)}</td>
      <td class="num">${formatNumber(row.TradePrice, 4)}</td>
      <td class="num">${formatNumber(row.Proceeds, 2)}</td>
      <td class="num">${formatNumber(row.CommFeeTax, 2)}</td>
      <td class="num">${formatNumber(row.NetGain, 2)}</td>
      <td class="num">${formatNumber(row.CostBasis, 2)}</td>
    `;
    vTbodyFiltered.appendChild(tr);
  });

  const sharesSold = -sumQty; // -B13
  const avgCost = sumQty !== 0 ? (sumBasis / sumQty) : 0;
  const avgGrossPrice = sharesSold !== 0 ? (sumProceeds / sharesSold) : 0;
  const avgNetPrice = sharesSold !== 0 ? (sumNetGain / sharesSold) : 0;

vFilteredTotals.innerHTML =
    `<div>Vendidas: ${formatNumber(sharesSold, 0)} | Proceeds: ${formatNumber(sumProceeds, 2)} | Net Gain: ${formatNumber(sumNetGain, 2)} | CostBasis: ${formatNumber(sumBasis, 2)}</div>` +
    `<div>Costo Prom: ${formatNumber(avgCost, 4)} | Bruto Prom: ${formatNumber(avgGrossPrice, 4)} | Neto Prom: ${formatNumber(avgNetPrice, 4)}</div>`;

  vResultBanner.textContent =
    `${b4Desc} (${symbol}): durante el periodo del ${formatShortDate(fromDate)} al ${formatShortDate(toDate)}, ` +
    `se vendieron ${formatNumber(sharesSold, 0)} acciones, con un costo promedio de ${formatNumber(avgCost, 4)} ` +
    `y un precio de venta promedio de ${formatNumber(avgGrossPrice, 4)} (bruto) y ${formatNumber(avgNetPrice, 4)} (neto).`;
}

vSelectCorte.addEventListener("change", (e) => loadAllVentas(e.target.value));
vSelectSymbol.addEventListener("change", updateVentasDashboard);
vInputFrom.addEventListener("change", updateVentasDashboard);
vInputTo.addEventListener("change", updateVentasDashboard);

initVentas();