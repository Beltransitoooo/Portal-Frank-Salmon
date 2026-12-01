"""Importar y exportar la nómina con el mismo formato del Excel «NOMINA FRANK SALMON».

Formato (una hoja por semana):
  A1:D7   periodo: «DEL 22 DE NOVIEMBRE AL 28 DE NOVIEMBRE DEL 2026»
  fila 8  encabezados (combinados de la 8 a la 10):
          NOMBRE · PUESTO · SALARIO DIARIO · SALARIO SEMANAL · DIAS LABORADOS · INGRESO ·
          DEDUCCION PRESTAMOS · DEDUCCION ISR · IMSS · TOTAL A PAGAR · BONO ESPECIAL · GRAN TOTAL
  fila 11 en adelante: un renglón por persona, hasta la fila «TOTAL»
  después: firmas del administrador y del director general

Al exportar se escriben las fórmulas del Excel original (D = C*7, F = C*E, J = F-G-H-I, L = J+K),
así el archivo sigue funcionando si alguien lo corrige a mano.
"""
import io
import re
import unicodedata
from datetime import date

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

MESES = [
    "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
    "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
]

# Firmas al pie, como en el Excel original
FIRMAS = (
    ("ADMINISTRADOR", "Sebastián Salmón L."),
    ("DIRECTOR GENERAL", "Frank Antonio Salmón Román"),
)

# Columnas en el orden del Excel: (encabezado, campo capturado o None si es calculada)
COLUMNAS = [
    ("NOMBRE", "nombre"),
    ("PUESTO", "puesto"),
    ("SALARIO DIARIO", "salario_diario"),
    ("SALARIO SEMANAL", None),
    ("DIAS LABORADOS", "dias_laborados"),
    ("INGRESO", None),
    ("DEDUCCION PRESTAMOS", "prestamos"),
    ("DEDUCCION ISR", "isr"),
    ("IMSS", "imss"),
    ("TOTAL A PAGAR", None),
    ("BONO ESPECIAL", "bono"),
    ("GRAN TOTAL", None),
]
NUMERICOS = {"salario_diario", "dias_laborados", "prestamos", "isr", "imss", "bono"}
MAX_RENGLONES = 300


class ExcelInvalido(ValueError):
    """El archivo no tiene el formato esperado; el mensaje se muestra tal cual al usuario."""


def _plano(texto) -> str:
    """Mayúsculas, sin acentos y con un solo espacio: «Días  laborados » → «DIAS LABORADOS»."""
    t = unicodedata.normalize("NFD", str(texto or ""))
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return " ".join(t.upper().split())


# ---------- Periodo ----------

def texto_periodo(inicio: date, fin: date) -> str:
    """«DEL 22 DE NOVIEMBRE AL 28 DE NOVIEMBRE DEL 2026» (como en el Excel)."""
    del_anio = f" DEL {inicio.year}" if inicio.year != fin.year else ""
    return (
        f"DEL {inicio.day} DE {MESES[inicio.month - 1]}{del_anio} "
        f"AL {fin.day} DE {MESES[fin.month - 1]} DEL {fin.year}"
    )


_PERIODO = re.compile(
    r"DEL?\s+(\d{1,2})\s+DE\s+([A-Z]+)(?:\s+(?:DEL?\s+)?(\d{4}))?\s+AL\s+(\d{1,2})\s+DE\s+([A-Z]+)\s+(?:DEL?\s+)?(\d{4})"
)


def leer_periodo(texto) -> date:
    """Fecha de inicio a partir de «DEL 22 DE NOVIEMBRE AL 28 DE NOVIEMBRE DEL 2026»."""
    m = _PERIODO.search(_plano(texto))
    if not m:
        raise ExcelInvalido(
            "No encontré el periodo de la semana en la celda A1 "
            "(debe decir, por ejemplo, «DEL 22 DE NOVIEMBRE AL 28 DE NOVIEMBRE DEL 2026»)."
        )
    d1, mes1, anio1, _d2, mes2, anio2 = m.groups()
    if mes1 not in MESES or mes2 not in MESES:
        raise ExcelInvalido("El periodo de la celda A1 tiene un mes que no reconozco.")
    m1, m2 = MESES.index(mes1) + 1, MESES.index(mes2) + 1
    anio = int(anio1) if anio1 else int(anio2) - (1 if m1 > m2 else 0)  # semana que cruza de año
    try:
        return date(anio, m1, int(d1))
    except ValueError as exc:
        raise ExcelInvalido("La fecha de inicio del periodo (celda A1) no existe.") from exc


# ---------- Importar ----------

def _numero(valor, columna: str, fila: int) -> float:
    if valor is None or (isinstance(valor, str) and not valor.strip()):
        return 0.0
    if isinstance(valor, bool):
        raise ExcelInvalido(f"La fila {fila} tiene un valor no válido en «{columna}».")
    if isinstance(valor, (int, float)):
        numero = float(valor)
    else:
        limpio = str(valor).replace("$", "").replace(",", "").strip()
        if limpio in ("-", ""):
            return 0.0
        try:
            numero = float(limpio)
        except ValueError as exc:
            raise ExcelInvalido(f"La fila {fila} tiene «{valor}» en «{columna}»; ahí va un número.") from exc
    if numero < 0:
        raise ExcelInvalido(f"La fila {fila} tiene un número negativo en «{columna}».")
    return round(numero, 2)


def leer_excel(contenido: bytes) -> tuple:
    """Devuelve (inicio, renglones). Cada renglón es un dict con los campos capturados."""
    try:
        libro = load_workbook(io.BytesIO(contenido), data_only=True, read_only=False)
    except Exception as exc:  # archivo dañado o que no es .xlsx
        raise ExcelInvalido("No pude abrir el archivo. Debe ser un Excel .xlsx.") from exc
    hoja = libro.worksheets[0]

    # Fila de encabezados: la que dice NOMBRE en la columna A
    fila_enc = next(
        (r for r in range(1, min(hoja.max_row, 40) + 1) if _plano(hoja.cell(r, 1).value).startswith("NOMBRE")),
        None,
    )
    if fila_enc is None:
        raise ExcelInvalido("No encontré la fila de encabezados (la que empieza con «NOMBRE» en la columna A).")

    # Columna de cada campo según su encabezado (así no importa si cambian de lugar)
    col_de = {}
    for c in range(1, hoja.max_column + 1):
        enc = _plano(hoja.cell(fila_enc, c).value)
        for titulo, campo in COLUMNAS:
            if campo and enc == titulo and campo not in col_de:
                col_de[campo] = c
    faltan = [t for t, campo in COLUMNAS if campo and campo not in col_de]
    if faltan:
        raise ExcelInvalido("Al archivo le faltan estas columnas: " + ", ".join(faltan) + ".")

    inicio = leer_periodo(hoja.cell(1, 1).value)

    renglones = []
    for r in range(fila_enc + 1, hoja.max_row + 1):
        nombre = " ".join(str(hoja.cell(r, col_de["nombre"]).value or "").split())
        if _plano(hoja.cell(r, col_de["puesto"]).value) == "TOTAL" or _plano(nombre) == "TOTAL":
            break
        if not nombre:
            continue
        renglon = {"orden": len(renglones), "nombre": nombre[:120]}
        renglon["puesto"] = " ".join(str(hoja.cell(r, col_de["puesto"]).value or "").split())[:80]
        for titulo, campo in COLUMNAS:
            if campo in NUMERICOS:
                renglon[campo] = _numero(hoja.cell(r, col_de[campo]).value, titulo, r)
        if renglon["dias_laborados"] > 31:
            raise ExcelInvalido(f"La fila {r} tiene más de 31 días laborados.")
        renglones.append(renglon)
        if len(renglones) > MAX_RENGLONES:
            raise ExcelInvalido(f"El archivo tiene más de {MAX_RENGLONES} personas.")

    if not renglones:
        raise ExcelInvalido("El archivo no tiene personas debajo de los encabezados.")
    return inicio, renglones


# ---------- Exportar ----------

_GRIS = PatternFill("solid", fgColor="D9D9D9")
_TINTA = "595959"
_F = Font(name="Arial", size=9, color=_TINTA)
_F_NEGRITA = Font(name="Arial", size=9, color=_TINTA, bold=True)
_F_TITULO = Font(name="Arial", size=9, color=_TINTA, bold=True, italic=True)
_DELGADO = Side(style="thin", color="000000")
_BORDE = Border(left=_DELGADO, right=_DELGADO, top=_DELGADO, bottom=_DELGADO)
_IZQ = Alignment(horizontal="left", vertical="center", wrap_text=True)
_CENTRO = Alignment(horizontal="center", vertical="center", wrap_text=True)
_PESOS = '_-"$"* #,##0.00_-;\\-"$"* #,##0.00_-;_-"$"* "-"??_-;_-@_-'
_NUMERO = '_-* #,##0.00_-;\\-* #,##0.00_-;_-* "-"??_-;_-@_-'
_ANCHOS = [37.8, 11.8, 11.5, 11.5, 6.7, 11.2, 11.8, 11.5, 10.5, 11.5, 10.5, 11.5]
# Columnas que se capturan a mano y en el original van sombreadas
_SOMBREADAS = {"E", "G", "H", "I", "K"}


def crear_excel(inicio: date, fin: date, renglones: list) -> bytes:
    libro = Workbook()
    hoja = libro.active
    hoja.title = "NOMINA"
    letras = "ABCDEFGHIJKL"
    for letra, ancho in zip(letras, _ANCHOS):
        hoja.column_dimensions[letra].width = ancho

    # Periodo (A1:D7) y los dos recuadros vacíos de la derecha, como en el original
    hoja.merge_cells("A1:D7")
    hoja.merge_cells("E1:G7")
    hoja.merge_cells("H1:J7")
    titulo = hoja["A1"]
    titulo.value = texto_periodo(inicio, fin)
    titulo.font = _F_TITULO
    titulo.fill = _GRIS
    titulo.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Encabezados combinados de la fila 8 a la 10
    for i, (texto, _campo) in enumerate(COLUMNAS):
        letra = letras[i]
        hoja.merge_cells(f"{letra}8:{letra}10")
        celda = hoja[f"{letra}8"]
        celda.value = texto
        celda.font = _F_NEGRITA
        celda.alignment = _CENTRO
        if letra in _SOMBREADAS or letra == "J":
            celda.fill = _GRIS
        for fila in (8, 9, 10):
            hoja[f"{letra}{fila}"].border = _BORDE

    primera = 11
    for n, r in enumerate(renglones):
        f = primera + n
        valores = {
            "A": r["nombre"], "B": r["puesto"], "C": r["salario_diario"], "D": f"=C{f}*7",
            "E": r["dias_laborados"], "F": f"=C{f}*E{f}", "G": r["prestamos"], "H": r["isr"],
            "I": r["imss"], "J": f"=F{f}-G{f}-H{f}-I{f}", "K": r["bono"], "L": f"=J{f}+K{f}",
        }
        for letra, valor in valores.items():
            celda = hoja[f"{letra}{f}"]
            celda.value = valor
            celda.font = _F
            celda.border = _BORDE
            celda.alignment = _CENTRO if letra == "B" else _IZQ
            if letra not in ("A", "B"):
                celda.number_format = _NUMERO if letra == "E" else _PESOS
            if letra in _SOMBREADAS:
                celda.fill = _GRIS

    # Fila de totales (el original no suma los días laborados)
    ultima = primera + max(len(renglones), 1) - 1
    total = ultima + 1
    hoja[f"B{total}"].value = "TOTAL"
    for letra in "ABCDEFGHIJKL":
        celda = hoja[f"{letra}{total}"]
        celda.font = _F_NEGRITA
        celda.border = _BORDE
        celda.alignment = _IZQ
        if letra in "CDFGHIJKL":
            celda.value = f"=SUM({letra}{primera}:{letra}{ultima})"
            celda.number_format = _PESOS

    # Firmas
    linea = total + 4
    for (cargo, nombre), (desde, hasta) in zip(FIRMAS, (("B", "C"), ("H", "J"))):
        hoja.merge_cells(f"{desde}{linea + 1}:{hasta}{linea + 1}")
        hoja.merge_cells(f"{desde}{linea + 2}:{hasta}{linea + 2}")
        hoja[f"{desde}{linea}"].value = "_" * 26
        hoja[f"{desde}{linea}"].alignment = Alignment(horizontal="center")
        hoja[f"{desde}{linea + 1}"].value = cargo
        hoja[f"{desde}{linea + 1}"].font = Font(name="Calibri", size=12, bold=True)
        hoja[f"{desde}{linea + 1}"].alignment = Alignment(horizontal="center")
        hoja[f"{desde}{linea + 2}"].value = nombre
        hoja[f"{desde}{linea + 2}"].font = Font(name="Calibri", size=11, bold=True)
        hoja[f"{desde}{linea + 2}"].alignment = Alignment(horizontal="center")

    # Impresión: horizontal y a una página de ancho
    hoja.page_setup.orientation = "landscape"
    hoja.page_setup.fitToWidth = 1
    hoja.page_setup.fitToHeight = 0
    hoja.sheet_properties.pageSetUpPr.fitToPage = True
    hoja.print_area = f"A1:L{linea + 2}"

    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()
