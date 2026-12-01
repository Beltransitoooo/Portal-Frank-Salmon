import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON, Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base


def ahora():
    return datetime.now(timezone.utc)


def nuevo_id():
    return str(uuid.uuid4())


class Proveedor(Base):
    __tablename__ = "proveedores"

    id = Column(String(64), primary_key=True)  # slug legible, p. ej. "aros"
    nombre = Column(String(120), nullable=False)
    categoria = Column(String(120), nullable=False, default="")
    # [{ "nombre": "Camarón", "unidad": "kg" }, ...]
    productos = Column(JSON, nullable=False, default=list)
    # Días de entrega: 0 = domingo ... 6 = sábado
    dias = Column(JSON, nullable=False, default=list)
    hora = Column(String(5), nullable=False, default="")  # "HH:MM"
    activo = Column(Boolean, nullable=False, default=True)

    arribos = relationship("Arribo", back_populates="proveedor")


class Arribo(Base):
    __tablename__ = "arribos"

    id = Column(String(64), primary_key=True, default=nuevo_id)
    proveedor_id = Column(String(64), ForeignKey("proveedores.id"), nullable=False, index=True)
    proveedor_nombre = Column(String(120), nullable=False)
    fecha = Column(Date, nullable=False)  # fecha esperada
    hora = Column(String(5), nullable=False)  # "HH:MM"
    # [{ "producto": "Camarón", "cantidad": 10, "unidad": "kg" }, ...]
    items = Column(JSON, nullable=False, default=list)
    notas = Column(Text, nullable=False, default="")
    estado = Column(String(20), nullable=False, default="pendiente", index=True)  # pendiente | recepcionado
    creado_en = Column(DateTime(timezone=True), nullable=False, default=ahora)
    recepcionado_en = Column(DateTime(timezone=True), nullable=True)

    proveedor = relationship("Proveedor", back_populates="arribos")


class Urgencia(Base):
    __tablename__ = "urgencias"

    id = Column(String(64), primary_key=True, default=nuevo_id)
    producto = Column(String(200), nullable=False)
    cantidad = Column(Float, nullable=False)
    unidad = Column(String(20), nullable=False)
    notas = Column(Text, nullable=False, default="")
    estado = Column(String(20), nullable=False, default="pendiente", index=True)  # pendiente | surtido
    creado_en = Column(DateTime(timezone=True), nullable=False, default=ahora)
    surtido_en = Column(DateTime(timezone=True), nullable=True)


class ProductoInventario(Base):
    __tablename__ = "inventario"

    id = Column(String(64), primary_key=True, default=nuevo_id)
    nombre = Column(String(120), nullable=False)
    categoria = Column(String(120), nullable=False, default="")  # clave de schemas.CATEGORIAS_INVENTARIO
    cantidad = Column(Float, nullable=False, default=0)  # existencia actual
    unidad = Column(String(20), nullable=False)
    actualizado_en = Column(DateTime(timezone=True), nullable=False, default=ahora, onupdate=ahora)


class PlatilloMenu(Base):
    __tablename__ = "menu"

    id = Column(String(64), primary_key=True, default=nuevo_id)
    nombre = Column(String(120), nullable=False)
    seccion = Column(String(40), nullable=False, index=True)  # clave de schemas.SECCIONES_MENU
    precio = Column(Float, nullable=False)  # MXN
    descripcion = Column(Text, nullable=False, default="")
    disponible = Column(Boolean, nullable=False, default=True)
    actualizado_en = Column(DateTime(timezone=True), nullable=False, default=ahora, onupdate=ahora)


class Colaborador(Base):
    """Solo datos de trabajo. Sin teléfono, domicilio, CURP, RFC, NSS ni sueldo hasta que el
    portal tenga un inicio de sesión real (hoy la API responde sin autenticación)."""
    __tablename__ = "colaboradores"

    id = Column(String(64), primary_key=True, default=nuevo_id)
    nombre = Column(String(120), nullable=False)
    area = Column(String(40), nullable=False, index=True)  # clave de schemas.AREAS_COLABORADORES
    puesto = Column(String(80), nullable=False, default="")
    turno = Column(String(20), nullable=False, default="")  # "" | matutino | vespertino | completo
    fecha_ingreso = Column(Date, nullable=True)
    activo = Column(Boolean, nullable=False, default=True)  # False = dado de baja
    actualizado_en = Column(DateTime(timezone=True), nullable=False, default=ahora, onupdate=ahora)


class Usuario(Base):
    """Cuenta para entrar al portal. La contraseña se guarda como hash PBKDF2, nunca en claro."""
    __tablename__ = "usuarios"

    id = Column(String(64), primary_key=True, default=nuevo_id)
    usuario = Column(String(40), nullable=False, unique=True, index=True)  # en minúsculas
    nombre = Column(String(120), nullable=False)
    rol = Column(String(20), nullable=False, default="basico")  # admin | basico (solo consulta)
    password_hash = Column(String(255), nullable=False)
    activo = Column(Boolean, nullable=False, default=True)
    debe_cambiar_password = Column(Boolean, nullable=False, default=False)
    # Sube al cambiar la contraseña: invalida las sesiones abiertas con la anterior
    sesion_version = Column(Integer, nullable=False, default=1)
    intentos_fallidos = Column(Integer, nullable=False, default=0)
    bloqueado_hasta = Column(DateTime(timezone=True), nullable=True)
    ultimo_acceso = Column(DateTime(timezone=True), nullable=True)
    creado_en = Column(DateTime(timezone=True), nullable=False, default=ahora)

    permisos_rel = relationship(
        "PermisoUsuario", cascade="all, delete-orphan", lazy="selectin", order_by="PermisoUsuario.modulo",
    )

    @property
    def permisos(self) -> list:
        """Módulos restringidos que esta cuenta puede abrir, p. ej. ["nomina"]."""
        return [p.modulo for p in self.permisos_rel]


class PermisoUsuario(Base):
    """Acceso a un módulo restringido (hoy solo «nomina»). Sin renglón aquí, ni el administrador
    lo ve. Es tabla aparte para no alterar «usuarios» (create_all no agrega columnas)."""
    __tablename__ = "permisos_usuario"
    __table_args__ = (UniqueConstraint("usuario_id", "modulo"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    usuario_id = Column(String(64), ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False, index=True)
    modulo = Column(String(40), nullable=False)


class NominaSemana(Base):
    """Una semana de nómina (una hoja del Excel): del inicio al fin, 7 días."""
    __tablename__ = "nomina_semanas"

    id = Column(String(64), primary_key=True, default=nuevo_id)
    inicio = Column(Date, nullable=False, unique=True)
    fin = Column(Date, nullable=False)
    creado_en = Column(DateTime(timezone=True), nullable=False, default=ahora)
    actualizado_en = Column(DateTime(timezone=True), nullable=False, default=ahora, onupdate=ahora)

    renglones = relationship(
        "NominaRenglon", cascade="all, delete-orphan", lazy="selectin",
        order_by="(NominaRenglon.orden, NominaRenglon.nombre)", back_populates="semana",
    )


class NominaRenglon(Base):
    """Un renglón del Excel. Solo se guardan las columnas que se capturan; las calculadas
    (salario semanal, ingreso, total a pagar, gran total) se obtienen de estas."""
    __tablename__ = "nomina_renglones"

    id = Column(String(64), primary_key=True, default=nuevo_id)
    semana_id = Column(String(64), ForeignKey("nomina_semanas.id", ondelete="CASCADE"), nullable=False, index=True)
    orden = Column(Integer, nullable=False, default=0)
    nombre = Column(String(120), nullable=False)
    puesto = Column(String(80), nullable=False, default="")
    salario_diario = Column(Numeric(12, 2), nullable=False, default=0)
    dias_laborados = Column(Numeric(5, 2), nullable=False, default=0)
    prestamos = Column(Numeric(12, 2), nullable=False, default=0)
    isr = Column(Numeric(12, 2), nullable=False, default=0)
    imss = Column(Numeric(12, 2), nullable=False, default=0)
    bono = Column(Numeric(12, 2), nullable=False, default=0)

    semana = relationship("NominaSemana", back_populates="renglones")
