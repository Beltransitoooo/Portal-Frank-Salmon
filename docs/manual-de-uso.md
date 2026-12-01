# Manual rápido — Portal de Gestión Frank Salmón

> Este contenido también está dentro del portal, en **Perfil → Ayuda**
> (`frontend/src/layout/Ayuda.jsx`). Si cambias uno, actualiza el otro.

**Dirección:** [URL DEL PORTAL] · **Soporte:** [NOMBRE] · [TELÉFONO O WHATSAPP] · [HORARIO]

## Entrar

1. Abre el portal en tu celular o computadora.
2. Escribe tu **usuario** y tu **contraseña** (te los da el administrador).
3. **La primera vez** el portal te pide crear tu propia contraseña (mínimo 8 caracteres).
4. La sesión dura **12 horas**. Si usas un equipo compartido, ciérrala al terminar: **Perfil → Cerrar sesión**.

¿Olvidaste tu contraseña o te equivocaste 5 veces? La cuenta se bloquea 15 minutos.
Pide al administrador que la **restablezca** y te dé una temporal nueva.

## Moverte

- **Inicio:** el resumen del día, las cifras de cada módulo y la nota de **Pendientes**
  (urgencias y arribos de hoy o atrasados). Toca la ★ para destacar un módulo.
- **Módulos:** la lista de todos los módulos.
- **Perfil:** tus datos, cambiar tu contraseña, la **Ayuda** (este mismo manual) y cerrar sesión.

En cada módulo: **buscador** arriba, **píldoras** para filtrar, y los **tres puntitos (⋮)**
de cada renglón para editar, cambiar estado o borrar. Todo pide confirmación antes de borrar.

## Para qué sirve cada módulo

| Módulo | Úsalo para |
|---|---|
| **Proveedores** | Quién te surte, qué trae y qué días llega. Desde ⋮ → *Agregar arribo*. Si dejas de trabajar con uno, *Deshabilitar* (no se borra). |
| **Arribos** | Lo que esperas y lo que ya llegó. Al recibir: ⋮ → *Marcar como recepcionado*. Si no va a llegar: *Cancelar arribo*. |
| **Urgencias** | Compras que hay que surtir ya. Al conseguirla: ⋮ → *Marcar como surtido*. |
| **Inventario** | Existencias por producto (Mariscos, Cerveza, Coca-Cola, Abarrote, Plásticos, Químicos). En 0 sale como **Agotado**. |
| **Menú** | Platillos y precios por sección. Si se acabó por hoy: ⋮ → *Marcar no disponible* (no lo borres). |
| **Colaboradores** | El equipo por área, puesto, turno y antigüedad. Si alguien se va: *Dar de baja*. |
| **Nómina** *(solo con permiso)* | La nómina semanal con las mismas columnas del Excel. Ver «Nómina» abajo. |

## Nómina

Solo la ven las cuentas con el permiso **Nómina** (ni siquiera el administrador si no lo tiene).

- **Importar Excel:** carga una semana desde el archivo de siempre. La semana se toma de la celda
  A1 («DEL 22 DE NOVIEMBRE AL 28 DE NOVIEMBRE DEL 2026»). Si esa semana ya existe, pregunta si la reemplazas.
- **Nueva semana:** elige el día en que empieza; puede copiar al personal de la semana anterior
  (nombre, puesto, salario diario, ISR e IMSS). Días, préstamos y bono quedan en 0.
- **Capturar:** escribe en la celda y sal de ella o da Enter; se guarda solo. Esc deshace.
  Salario semanal, ingreso, total a pagar y gran total se calculan solos, con las fórmulas del Excel.
  Los renglones sin días capturados se marcan en naranja.
- **Exportar Excel:** descarga la semana con el formato original (fórmulas, totales y firmas) para imprimir.
- **Quitar a alguien:** el bote de basura al final del renglón (solo afecta esa semana).

## Roles

- **Administrador:** consulta y modifica todo; crea cuentas en **Perfil → Usuarios**.
- **Solo consulta:** ve todos los módulos, pero no puede agregar, editar ni borrar.
- **Permiso de Nómina:** se da por cuenta en **Perfil → Usuarios → ⋮ → Editar → Módulos restringidos**.
  Quien lo tiene ve y captura la nómina, sea cual sea su rol.

## Para el administrador: crear una cuenta

**Perfil → Usuarios → Agregar usuario** → nombre, usuario (sin espacios, p. ej. `gerente.culiacan`)
y rol → **Crear usuario**. Aparece una **contraseña temporal una sola vez**: compártela en
privado. Desde ⋮ también puedes *Editar*, *Restablecer contraseña* o *Desactivar cuenta*.

## Si algo no carga

- Toca **Actualizar** en el módulo.
- Revisa tu conexión a internet.
- Si dice «Tu sesión terminó», vuelve a entrar.
- Si sigue fallando, avisa a soporte con una captura de pantalla.
