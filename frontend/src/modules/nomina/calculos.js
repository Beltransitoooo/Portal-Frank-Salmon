/* Columnas y fórmulas de la nómina, igual que en el Excel «NOMINA FRANK SALMON».
 *
 * renglon = { id, orden, nombre, puesto, salarioDiario, diasLaborados, prestamos, isr, imss, bono }
 * Las columnas calculadas no se guardan: salen de las capturadas.
 */

const centavos = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const salarioSemanal = (r) => centavos(r.salarioDiario * 7);
export const ingreso = (r) => centavos(r.salarioDiario * r.diasLaborados);
export const totalAPagar = (r) => centavos(ingreso(r) - r.prestamos - r.isr - r.imss);
export const granTotal = (r) => centavos(totalAPagar(r) + r.bono);

/* Columnas en el orden del Excel.
 * campo: lo que se captura (input) · calc: columna calculada · tipo: texto | dinero | dias */
export const COLUMNAS = [
  { id: 'nombre', titulo: 'Nombre', campo: 'nombre', tipo: 'texto' },
  { id: 'puesto', titulo: 'Puesto', campo: 'puesto', tipo: 'texto' },
  { id: 'salarioDiario', titulo: 'Salario diario', campo: 'salarioDiario', tipo: 'dinero' },
  { id: 'salarioSemanal', titulo: 'Salario semanal', calc: salarioSemanal, tipo: 'dinero' },
  { id: 'diasLaborados', titulo: 'Días laborados', campo: 'diasLaborados', tipo: 'dias' },
  { id: 'ingreso', titulo: 'Ingreso', calc: ingreso, tipo: 'dinero' },
  { id: 'prestamos', titulo: 'Deducción préstamos', campo: 'prestamos', tipo: 'dinero' },
  { id: 'isr', titulo: 'Deducción ISR', campo: 'isr', tipo: 'dinero' },
  { id: 'imss', titulo: 'IMSS', campo: 'imss', tipo: 'dinero' },
  { id: 'totalAPagar', titulo: 'Total a pagar', calc: totalAPagar, tipo: 'dinero' },
  { id: 'bono', titulo: 'Bono especial', campo: 'bono', tipo: 'dinero' },
  { id: 'granTotal', titulo: 'Gran total', calc: granTotal, tipo: 'dinero', fuerte: true },
];

/* Como en el Excel, la fila TOTAL no suma los días laborados */
export const SIN_TOTAL = new Set(['nombre', 'puesto', 'diasLaborados']);

export const valorDe = (col, r) => (col.calc ? col.calc(r) : r[col.campo]);

export const totalDe = (col, renglones) => centavos(renglones.reduce((s, r) => s + valorDe(col, r), 0));

const PESOS = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 });
const NUM = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/* 1234.5 → "$1,234.50" · 0 → "–" (como el formato contable del Excel) */
export const pesos = (n) => (centavos(n) === 0 ? '–' : PESOS.format(n));
export const dias = (n) => NUM.format(n || 0);

/* Texto capturado → número: acepta «1,200», «$350.50» y vacío (= 0). null si no es válido. */
export function leerNumero(texto) {
  const limpio = String(texto ?? '').replace(/[$,\s]/g, '');
  if (limpio === '' || limpio === '-' || limpio === '–') return 0;
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(limpio)) return null;
  return centavos(Number(limpio));
}

/* ---------- Fechas de la semana ---------- */

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const partes = (iso) => iso.split('-').map(Number);

/* "2026-11-22" → "22/11/2026" */
export const fechaCorta = (iso) => {
  const [y, m, d] = partes(iso);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
};

/* Semana en el selector: "22 nov – 28 nov 2026" */
export const rotuloSemana = (s) => {
  const [, m1, d1] = partes(s.inicio);
  const [y2, m2, d2] = partes(s.fin);
  return `${d1} ${MESES[m1 - 1]} – ${d2} ${MESES[m2 - 1]} ${y2}`;
};

/* "YYYY-MM-DD" + n días */
export const sumarDias = (iso, n) => {
  const [y, m, d] = partes(iso);
  const f = new Date(y, m - 1, d + n);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};
