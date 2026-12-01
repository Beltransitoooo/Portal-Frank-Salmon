"""Nómina semanal, con las mismas columnas que el Excel «NOMINA FRANK SALMON».

Solo la ven y la editan las cuentas con el permiso «nomina» (Perfil → Usuarios), sin importar
su rol. Se guardan las columnas que se capturan; las calculadas salen de ellas:
  salario semanal = salario diario × 7
  ingreso         = salario diario × días laborados
  total a pagar   = ingreso − préstamos − ISR − IMSS
  gran total      = total a pagar + bono especial
"""
from datetime import timedelta
from decimal import Decimal
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app import models, schemas
from app.auth import requiere_permiso
from app.database import get_db
from app.nomina_excel import MAX_RENGLONES, ExcelInvalido, crear_excel, leer_excel, texto_periodo

router = APIRouter(prefix="/nomina", tags=["Nómina"], dependencies=[Depends(requiere_permiso("nomina"))])

CAMPOS = ("orden", "nombre", "puesto", "salario_diario", "dias_laborados", "prestamos", "isr", "imss", "bono")
MAX_EXCEL_BYTES = 2 * 1024 * 1024
TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _limpio(texto: str) -> str:
    return " ".join(texto.split())


def _gran_total(r: models.NominaRenglon) -> Decimal:
    d = lambda v: Decimal(str(v or 0))  # noqa: E731
    return d(r.salario_diario) * d(r.dias_laborados) - d(r.prestamos) - d(r.isr) - d(r.imss) + d(r.bono)


def _semana(db: Session, semana_id: str) -> models.NominaSemana:
    semana = db.get(models.NominaSemana, semana_id)
    if semana is None:
        raise HTTPException(status_code=404, detail="Esa semana ya no existe.")
    return semana


def _renglon(db: Session, renglon_id: str) -> models.NominaRenglon:
    renglon = db.get(models.NominaRenglon, renglon_id)
    if renglon is None:
        raise HTTPException(status_code=404, detail="Ese renglón ya no existe.")
    return renglon


def _nuevo_renglon(datos: dict) -> models.NominaRenglon:
    datos = dict(datos)
    datos["nombre"] = _limpio(datos["nombre"])
    datos["puesto"] = _limpio(datos.get("puesto", ""))
    return models.NominaRenglon(**{k: datos[k] for k in CAMPOS if k in datos})


# ---------- Semanas ----------

@router.get("/semanas", response_model=List[schemas.NominaSemanaResumen])
def listar_semanas(db: Session = Depends(get_db)):
    semanas = db.query(models.NominaSemana).order_by(models.NominaSemana.inicio.desc()).all()
    return [
        {
            "id": s.id, "inicio": s.inicio, "fin": s.fin, "personas": len(s.renglones),
            "gran_total": float(sum((_gran_total(r) for r in s.renglones), Decimal(0))),
        }
        for s in semanas
    ]


@router.post("/semanas", response_model=schemas.NominaSemanaOut, status_code=201)
def crear_semana(datos: schemas.NominaSemanaCreate, db: Session = Depends(get_db)):
    """Semana nueva de 7 días. Con copiarDe se copia al personal de otra semana (nombre, puesto,
    salario diario, ISR e IMSS); días, préstamos y bono quedan en 0 para capturarlos."""
    if db.query(models.NominaSemana).filter(models.NominaSemana.inicio == datos.inicio).first():
        raise HTTPException(status_code=409, detail="Ya existe una semana que empieza ese día.")
    semana = models.NominaSemana(inicio=datos.inicio, fin=datos.inicio + timedelta(days=6))
    if datos.copiar_de:
        origen = _semana(db, datos.copiar_de)
        semana.renglones = [
            models.NominaRenglon(
                orden=r.orden, nombre=r.nombre, puesto=r.puesto, salario_diario=r.salario_diario,
                dias_laborados=0, prestamos=0, isr=r.isr, imss=r.imss, bono=0,
            )
            for r in origen.renglones
        ]
    db.add(semana)
    db.commit()
    db.refresh(semana)
    return semana


@router.get("/semanas/{semana_id}", response_model=schemas.NominaSemanaOut)
def ver_semana(semana_id: str, db: Session = Depends(get_db)):
    return _semana(db, semana_id)


@router.delete("/semanas/{semana_id}", response_model=schemas.ResultadoLimpieza)
def borrar_semana(semana_id: str, db: Session = Depends(get_db)):
    semana = db.get(models.NominaSemana, semana_id)
    if semana is None:  # otro dispositivo ya la borró
        return {"borrados": 0}
    db.delete(semana)
    db.commit()
    return {"borrados": 1}


# ---------- Renglones ----------

@router.post("/semanas/{semana_id}/renglones", response_model=schemas.NominaRenglonOut, status_code=201)
def agregar_renglon(semana_id: str, datos: schemas.NominaRenglonIn, db: Session = Depends(get_db)):
    semana = _semana(db, semana_id)
    if datos.id:  # reintento del navegador: se devuelve el que ya existe
        existente = db.get(models.NominaRenglon, datos.id)
        if existente is not None:
            return existente
    if len(semana.renglones) >= MAX_RENGLONES:
        raise HTTPException(status_code=400, detail=f"Una semana admite hasta {MAX_RENGLONES} personas.")
    renglon = _nuevo_renglon(datos.model_dump(exclude={"id"}))
    if datos.id:
        renglon.id = datos.id
    renglon.semana_id = semana.id
    db.add(renglon)
    db.commit()
    db.refresh(renglon)
    return renglon


@router.patch("/renglones/{renglon_id}", response_model=schemas.NominaRenglonOut)
def editar_renglon(renglon_id: str, datos: schemas.NominaRenglonUpdate, db: Session = Depends(get_db)):
    renglon = _renglon(db, renglon_id)
    for campo, valor in datos.model_dump(exclude_unset=True).items():
        if valor is None:
            continue
        setattr(renglon, campo, _limpio(valor) if campo in ("nombre", "puesto") else valor)
    db.commit()
    db.refresh(renglon)
    return renglon


@router.delete("/renglones/{renglon_id}", response_model=schemas.ResultadoLimpieza)
def borrar_renglon(renglon_id: str, db: Session = Depends(get_db)):
    renglon = db.get(models.NominaRenglon, renglon_id)
    if renglon is None:
        return {"borrados": 0}
    db.delete(renglon)
    db.commit()
    return {"borrados": 1}


# ---------- Excel ----------

@router.get("/semanas/{semana_id}/excel")
def exportar_excel(semana_id: str, db: Session = Depends(get_db)):
    semana = _semana(db, semana_id)
    renglones = [{k: getattr(r, k) for k in CAMPOS} for r in semana.renglones]
    for r in renglones:
        for k in ("salario_diario", "dias_laborados", "prestamos", "isr", "imss", "bono"):
            r[k] = float(r[k] or 0)
    contenido = crear_excel(semana.inicio, semana.fin, renglones)
    nombre = f"NOMINA FRANK SALMON {semana.inicio.isoformat()}.xlsx"
    return Response(
        content=contenido,
        media_type=TIPO_XLSX,
        headers={"Content-Disposition": f'attachment; filename="{nombre}"'},
    )


@router.post("/importar", response_model=schemas.NominaSemanaOut)
async def importar_excel(request: Request, reemplazar: bool = False, db: Session = Depends(get_db)):
    """Recibe el .xlsx tal cual en el cuerpo de la petición. Crea la semana del periodo que
    dice la celda A1; si ya existe, responde 409 salvo que se pida reemplazarla."""
    contenido = await request.body()
    if not contenido:
        raise HTTPException(status_code=400, detail="No llegó ningún archivo.")
    if len(contenido) > MAX_EXCEL_BYTES:
        raise HTTPException(status_code=413, detail="El archivo pesa más de 2 MB.")
    try:
        inicio, renglones = leer_excel(contenido)
    except ExcelInvalido as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    fin = inicio + timedelta(days=6)
    existente = db.query(models.NominaSemana).filter(models.NominaSemana.inicio == inicio).first()
    if existente is not None:
        if not reemplazar:
            raise HTTPException(
                status_code=409,
                detail=f"Ya existe la semana {texto_periodo(inicio, fin).lower()}.",
            )
        db.delete(existente)
        db.flush()

    semana = models.NominaSemana(inicio=inicio, fin=fin, renglones=[_nuevo_renglon(r) for r in renglones])
    db.add(semana)
    db.commit()
    db.refresh(semana)
    return semana
