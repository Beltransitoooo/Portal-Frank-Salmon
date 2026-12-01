import React, { useCallback, useEffect, useRef, useState } from 'react';
import ModuleHeader from '../../components/Moduleheader';
import Modal from '../../components/Modal';
import { SkeletonList } from '../../components/Skeleton';
import { api, nuevoId } from '../../lib/api';
import {
  COLUMNAS, SIN_TOTAL, dias, fechaCorta, granTotal, leerNumero, pesos, rotuloSemana, sumarDias, totalDe, valorDe,
} from './calculos';
import './nomina.css';

/* Nómina semanal con las mismas columnas del Excel «NOMINA FRANK SALMON».
 * Solo la abren las cuentas con el permiso «nomina» (Perfil → Usuarios); quien la abre puede capturar,
 * aunque su rol sea de solo consulta. Cada celda se guarda al salir de ella (o con Enter). */

const Ico = ({ children }) => <svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>;
const ICON_MAS = <Ico><path d="M12 5v14M5 12h14" /></Ico>;
const ICON_SUBIR = <Ico><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></Ico>;
const ICON_BAJAR = <Ico><path d="M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></Ico>;
const ICON_BORRAR = <Ico><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Ico>;

const NUM2 = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/* Lo que se ve dentro de la celda mientras no se está escribiendo */
const enCelda = (tipo, v) => {
  if (tipo === 'texto') return v;
  if (!v) return '';
  return tipo === 'dias' ? dias(v) : NUM2.format(v);
};

/* Domingo más reciente (las semanas del Excel van de domingo a sábado) */
const ultimoDomingo = () => {
  const d = new Date();
  d.setDate(d.getDate() - d.getDay());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Nomina({ onBack }) {
  const [semanas, setSemanas] = useState(null); // resumen de cada semana (más reciente primero)
  const [semanaId, setSemanaId] = useState(null);
  const [semana, setSemana] = useState(null); // { id, inicio, fin, renglones }
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // { tipo: 'semana' | 'persona' | 'quitar' | 'borrarSemana' | 'reemplazar', ... }
  const [ocupado, setOcupado] = useState(''); // 'importar' | 'exportar' mientras corre
  const [toast, setToast] = useState(null);
  const archivoRef = useRef(null);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const cargarSemanas = useCallback(async (elegir) => {
    try {
      const lista = await api('/nomina/semanas');
      setSemanas(lista);
      setError('');
      setSemanaId((actual) => {
        if (elegir) return elegir;
        return lista.some((s) => s.id === actual) ? actual : lista[0]?.id ?? null;
      });
      return true;
    } catch (err) {
      if (err.status !== 401) setError(err.detalle || 'No hay conexión con el servidor.');
      return false;
    }
  }, []);

  const cargarSemana = useCallback(async (id) => {
    if (!id) { setSemana(null); return true; }
    try {
      setSemana(await api(`/nomina/semanas/${encodeURIComponent(id)}`));
      return true;
    } catch (err) {
      if (err.status === 404) cargarSemanas();
      else if (err.status !== 401) setToast(err.detalle || 'No se pudo cargar la semana.');
      return false;
    }
  }, [cargarSemanas]);

  useEffect(() => { cargarSemanas(); }, [cargarSemanas]);
  useEffect(() => {
    setSemana((s) => (s && s.id === semanaId ? s : null));
    cargarSemana(semanaId);
  }, [semanaId, cargarSemana]);

  const recargar = async () => {
    const ok = await cargarSemanas();
    return ok && (await cargarSemana(semanaId));
  };

  /* ---------- Edición de celdas (se ve al instante; si el servidor falla, se regresa) ---------- */
  const guardarCelda = async (renglon, campo, valor) => {
    const previo = renglon[campo];
    const poner = (v) => setSemana((s) => s && ({
      ...s, renglones: s.renglones.map((r) => (r.id === renglon.id ? { ...r, [campo]: v } : r)),
    }));
    poner(valor);
    try {
      await api(`/nomina/renglones/${encodeURIComponent(renglon.id)}`, { method: 'PATCH', body: { [campo]: valor } });
    } catch (err) {
      poner(previo);
      if (err.status !== 401) setToast(err.detalle || 'No se guardó el cambio. Revisa tu conexión.');
    }
  };

  const quitarPersona = async (r) => {
    setModal(null);
    setSemana((s) => s && ({ ...s, renglones: s.renglones.filter((x) => x.id !== r.id) }));
    try {
      await api(`/nomina/renglones/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
      setToast(`Se quitó a ${r.nombre} de esta semana.`);
    } catch (err) {
      cargarSemana(semanaId);
      if (err.status !== 401) setToast(err.detalle || 'No se pudo quitar. Revisa tu conexión.');
    }
  };

  const borrarSemana = async () => {
    setModal(null);
    try {
      await api(`/nomina/semanas/${encodeURIComponent(semanaId)}`, { method: 'DELETE' });
      setToast('Se borró la semana.');
      setSemanaId(null);
      cargarSemanas();
    } catch (err) {
      if (err.status !== 401) setToast(err.detalle || 'No se pudo borrar. Revisa tu conexión.');
    }
  };

  /* ---------- Excel ---------- */
  const importar = async (archivo, reemplazar = false) => {
    setOcupado('importar');
    try {
      const nueva = await api(`/nomina/importar${reemplazar ? '?reemplazar=true' : ''}`, { method: 'POST', body: archivo });
      setModal(null);
      setSemana(nueva);
      await cargarSemanas(nueva.id);
      setToast(`Se importó la semana del ${fechaCorta(nueva.inicio)} con ${nueva.renglones.length} personas.`);
    } catch (err) {
      if (err.status === 409) setModal({ tipo: 'reemplazar', archivo, mensaje: err.detalle });
      else if (err.status !== 401) {
        setModal(null);
        setToast(err.detalle || 'No se pudo importar el archivo. Revisa tu conexión.');
      }
    }
    setOcupado('');
  };

  const exportar = async () => {
    if (!semana) return;
    setOcupado('exportar');
    try {
      const blob = await api(`/nomina/semanas/${encodeURIComponent(semana.id)}/excel`, { respuesta: 'blob' });
      descargar(blob, `NOMINA FRANK SALMON ${semana.inicio}.xlsx`);
    } catch (err) {
      if (err.status !== 401) setToast(err.detalle || 'No se pudo exportar. Revisa tu conexión.');
    }
    setOcupado('');
  };

  const renglones = semana?.renglones ?? [];
  const total = renglones.reduce((s, r) => s + granTotal(r), 0);
  const sinDias = renglones.filter((r) => !r.diasLaborados).length;

  return (
    <div className="mod nom">
      <ModuleHeader
        title="Nómina"
        subtitle="Semanal, con las mismas columnas de tu Excel"
        onBack={onBack}
        onRefresh={recargar}
      />

      <div className="lst-tools nom-tools">
        {semanas && semanas.length > 0 && (
          <label className="nom-semana">
            <span className="nom-oculto">Semana</span>
            <select value={semanaId ?? ''} onChange={(e) => setSemanaId(e.target.value)}>
              {semanas.map((s) => <option key={s.id} value={s.id}>{rotuloSemana(s)}</option>)}
            </select>
          </label>
        )}
        <div className="nom-acciones">
          <button type="button" className="lst-btn ghost nom-btn" onClick={() => archivoRef.current?.click()} disabled={ocupado === 'importar'}>
            {ICON_SUBIR}{ocupado === 'importar' ? 'Importando…' : 'Importar Excel'}
          </button>
          {semana && (
            <button type="button" className="lst-btn ghost nom-btn" onClick={exportar} disabled={ocupado === 'exportar'}>
              {ICON_BAJAR}{ocupado === 'exportar' ? 'Exportando…' : 'Exportar Excel'}
            </button>
          )}
          <button type="button" className="lst-agregar" onClick={() => setModal({ tipo: 'semana' })}>
            {ICON_MAS}Nueva semana
          </button>
        </div>
        <input
          ref={archivoRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ''; // permite volver a elegir el mismo archivo
            if (f) importar(f);
          }}
        />
      </div>

      {!semanas && !error && <SkeletonList count={4} />}

      {error && (
        <div className="lst-empty" role="alert">
          <b>No hay conexión con el servidor</b>
          <p>{error}</p>
        </div>
      )}

      {semanas && semanas.length === 0 && (
        <div className="lst-empty">
          <b>Todavía no hay semanas</b>
          <p>Usa «Importar Excel» para cargar la nómina desde tu archivo de siempre, o «Nueva semana» para capturarla aquí.</p>
        </div>
      )}

      {semana && (
        <>
          <p className="lst-resumen">
            <span>
              Del <b>{fechaCorta(semana.inicio)}</b> al <b>{fechaCorta(semana.fin)}</b> · <b>{renglones.length}</b>{' '}
              {renglones.length === 1 ? 'persona' : 'personas'} · Gran total <b>{pesos(total)}</b>
              {sinDias > 0 && <> · <span className="lst-alerta">{sinDias} sin días capturados</span></>}
            </span>
            <button type="button" className="lst-peligro" onClick={() => setModal({ tipo: 'borrarSemana' })}>
              {ICON_BORRAR}Borrar semana
            </button>
          </p>

          <div className="nom-tabla" role="region" aria-label="Tabla de nómina" tabIndex={0}>
            <table>
              <caption className="nom-oculto">Nómina {rotuloSemana(semana)}</caption>
              <thead>
                <tr>
                  {COLUMNAS.map((c) => (
                    <th key={c.id} scope="col" className={`${c.calc ? 'calc' : ''} ${c.tipo}`}>{c.titulo}</th>
                  ))}
                  <th scope="col"><span className="nom-oculto">Quitar</span></th>
                </tr>
              </thead>
              <tbody>
                {renglones.map((r) => (
                  <tr key={r.id} className={r.diasLaborados ? '' : 'sin-dias'}>
                    {COLUMNAS.map((c) => (
                      c.calc ? (
                        <td key={c.id} className={`calc dinero${c.fuerte ? ' fuerte' : ''}`}>{pesos(valorDe(c, r))}</td>
                      ) : (
                        <td key={c.id} className={c.tipo}>
                          <Celda
                            tipo={c.tipo}
                            valor={r[c.campo]}
                            etiqueta={`${c.titulo} de ${r.nombre}`}
                            obligatorio={c.campo === 'nombre'}
                            max={c.campo === 'nombre' ? 120 : 80}
                            onGuardar={(v) => guardarCelda(r, c.campo, v)}
                            onError={setToast}
                          />
                        </td>
                      )
                    ))}
                    <td className="nom-quitar">
                      <button type="button" aria-label={`Quitar a ${r.nombre}`} title="Quitar de esta semana" onClick={() => setModal({ tipo: 'quitar', r })}>
                        {ICON_BORRAR}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              {renglones.length > 0 && (
                <tfoot>
                  <tr>
                    {COLUMNAS.map((c, i) => (
                      <td key={c.id} className={`${c.tipo}${c.fuerte ? ' fuerte' : ''}`}>
                        {i === 1 ? 'TOTAL' : SIN_TOTAL.has(c.id) ? '' : pesos(totalDe(c, renglones))}
                      </td>
                    ))}
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <button type="button" className="frm-add nom-add" onClick={() => setModal({ tipo: 'persona' })}>
            + Agregar persona a esta semana
          </button>
        </>
      )}

      {semanas && semanas.length > 0 && !semana && <SkeletonList count={4} />}

      {modal?.tipo === 'semana' && (
        <SemanaModal
          semanas={semanas || []}
          onClose={() => setModal(null)}
          onCreada={async (nueva) => {
            setModal(null);
            setSemana(nueva);
            await cargarSemanas(nueva.id);
            setToast(`Semana del ${fechaCorta(nueva.inicio)} lista. Captura los días laborados de cada persona.`);
          }}
        />
      )}

      {modal?.tipo === 'persona' && semana && (
        <PersonaModal
          semana={semana}
          onClose={() => setModal(null)}
          onAgregada={(r) => {
            setModal(null);
            setSemana((s) => s && ({ ...s, renglones: [...s.renglones, r] }));
            setToast(`Se agregó a ${r.nombre}.`);
          }}
        />
      )}

      {modal?.tipo === 'quitar' && (
        <Modal title="Quitar de esta semana" subtitle={modal.r.nombre} onClose={() => setModal(null)}>
          <p className="lst-confirma">Se borra su renglón solo de esta semana; las demás semanas no cambian.</p>
          <div className="lst-actions">
            <button type="button" className="lst-btn ghost" onClick={() => setModal(null)}>Cancelar</button>
            <button type="button" className="lst-btn" onClick={() => quitarPersona(modal.r)}>Sí, quitar</button>
          </div>
        </Modal>
      )}

      {modal?.tipo === 'borrarSemana' && semana && (
        <Modal title="Borrar semana" subtitle={`Del ${fechaCorta(semana.inicio)} al ${fechaCorta(semana.fin)}`} onClose={() => setModal(null)}>
          <p className="lst-confirma">
            Se borrará la semana completa con sus {renglones.length} renglones, para siempre. Si quieres conservarla, primero usa «Exportar Excel».
          </p>
          <div className="lst-actions">
            <button type="button" className="lst-btn ghost" onClick={() => setModal(null)}>Cancelar</button>
            <button type="button" className="lst-btn" onClick={borrarSemana}>Sí, borrar</button>
          </div>
        </Modal>
      )}

      {modal?.tipo === 'reemplazar' && (
        <Modal title="Esa semana ya existe" subtitle={modal.archivo.name} onClose={() => setModal(null)}>
          <p className="lst-confirma">
            {modal.mensaje} Si la reemplazas, lo capturado en el portal para esa semana se cambia por lo que trae el archivo.
          </p>
          <div className="lst-actions">
            <button type="button" className="lst-btn ghost" onClick={() => setModal(null)}>Cancelar</button>
            <button type="button" className="lst-btn" disabled={ocupado === 'importar'} onClick={() => importar(modal.archivo, true)}>
              {ocupado === 'importar' ? 'Reemplazando…' : 'Reemplazar'}
            </button>
          </div>
        </Modal>
      )}

      {toast && <div className="lst-toast" role="status"><span>{toast}</span></div>}
    </div>
  );
}

/* Celda que se captura como en una hoja de cálculo: se guarda al salir o con Enter; Esc deshace */
function Celda({ tipo, valor, etiqueta, obligatorio = false, max = 80, onGuardar, onError }) {
  const [texto, setTexto] = useState(() => enCelda(tipo, valor));
  const [enfocada, setEnfocada] = useState(false);
  const [mal, setMal] = useState(false);

  // Si el valor cambia desde fuera (otra celda, recarga), se refleja mientras no se esté escribiendo
  useEffect(() => { if (!enfocada) setTexto(enCelda(tipo, valor)); }, [tipo, valor, enfocada]);

  const confirmar = () => {
    setEnfocada(false);
    if (tipo === 'texto') {
      const limpio = texto.trim().replace(/\s+/g, ' ');
      if (!limpio && obligatorio) {
        setTexto(valor);
        onError('El nombre no puede quedar vacío.');
        return;
      }
      if (limpio !== valor) onGuardar(limpio);
      return;
    }
    const n = leerNumero(texto);
    const tope = tipo === 'dias' ? 31 : 10000000;
    if (n === null || n > tope) {
      setMal(true);
      setTexto(enCelda(tipo, valor));
      onError(tipo === 'dias' ? 'Los días laborados van de 0 a 31.' : 'Escribe una cantidad válida, por ejemplo 350 o 1,200.50.');
      return;
    }
    setMal(false);
    if (n !== valor) onGuardar(n);
    setTexto(enCelda(tipo, n));
  };

  return (
    <input
      className="nom-celda"
      value={texto}
      aria-label={etiqueta}
      aria-invalid={mal || undefined}
      inputMode={tipo === 'texto' ? 'text' : 'decimal'}
      maxLength={tipo === 'texto' ? max : 14}
      placeholder={tipo === 'texto' ? '' : '–'}
      autoComplete="off"
      spellCheck="false"
      onFocus={(e) => { setEnfocada(true); setMal(false); if (tipo !== 'texto') e.target.select(); }}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { setTexto(enCelda(tipo, valor)); setEnfocada(false); setTimeout(() => e.target.blur()); }
      }}
    />
  );
}

/* Semana nueva: de domingo a sábado; por omisión copia al personal de la más reciente */
function SemanaModal({ semanas, onClose, onCreada }) {
  const ultima = semanas[0];
  const [inicio, setInicio] = useState(ultima ? sumarDias(ultima.fin, 1) : ultimoDomingo());
  const [copiar, setCopiar] = useState(Boolean(ultima));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return setError('Elige el día en que empieza la semana.');
    setGuardando(true);
    try {
      const body = { inicio, ...(copiar && ultima && { copiarDe: ultima.id }) };
      onCreada(await api('/nomina/semanas', { method: 'POST', body }));
    } catch (err) {
      setError(err.detalle || 'No se pudo crear. Revisa tu conexión.');
      setGuardando(false);
    }
    return undefined;
  };

  return (
    <Modal title="Nueva semana" subtitle="Siete días, como una hoja del Excel" onClose={onClose}>
      <form className="frm" onSubmit={submit} noValidate>
        <label className="fld">
          <span>Empieza el</span>
          <input type="date" value={inicio} onChange={(e) => { setInicio(e.target.value); setError(''); }} />
        </label>
        {/^\d{4}-\d{2}-\d{2}$/.test(inicio) && (
          <p className="perfil-nota nom-nota">Del {fechaCorta(inicio)} al {fechaCorta(sumarDias(inicio, 6))}</p>
        )}
        {ultima && (
          <label className="nom-check">
            <input type="checkbox" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} />
            <span>
              <b>Copiar al personal de la semana {rotuloSemana(ultima)}</b>
              <small>Nombre, puesto, salario diario, ISR e IMSS. Días, préstamos y bono quedan en 0 para capturarlos.</small>
            </span>
          </label>
        )}
        {error && <p className="frm-error" role="alert">{error}</p>}
        <div className="lst-actions">
          <button type="button" className="lst-btn ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="lst-btn" disabled={guardando}>{guardando ? 'Creando…' : 'Crear semana'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* Agregar un renglón: lo mínimo para empezar; lo demás se captura en la tabla */
function PersonaModal({ semana, onClose, onAgregada }) {
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [salario, setSalario] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!nombre.trim()) return setError('Escribe el nombre.');
    const salarioDiario = leerNumero(salario);
    if (salarioDiario === null) return setError('Escribe el salario diario como número, por ejemplo 350.');
    setGuardando(true);
    try {
      const orden = semana.renglones.reduce((m, r) => Math.max(m, r.orden), -1) + 1;
      const r = await api(`/nomina/semanas/${encodeURIComponent(semana.id)}/renglones`, {
        method: 'POST',
        body: { id: nuevoId(), orden, nombre, puesto, salarioDiario },
      });
      onAgregada(r);
    } catch (err) {
      setError(err.detalle || 'No se pudo agregar. Revisa tu conexión.');
      setGuardando(false);
    }
    return undefined;
  };

  return (
    <Modal title="Agregar persona" subtitle={`Semana ${rotuloSemana(semana)}`} onClose={onClose}>
      <form className="frm" onSubmit={submit} noValidate>
        <label className="fld">
          <span>Nombre</span>
          <input value={nombre} maxLength={120} onChange={(e) => { setNombre(e.target.value); setError(''); }} autoFocus />
        </label>
        <div className="frm-row2 mitad">
          <label className="fld">
            <span>Puesto</span>
            <input value={puesto} maxLength={80} onChange={(e) => setPuesto(e.target.value)} placeholder="ej. Mesero" />
          </label>
          <label className="fld">
            <span>Salario diario</span>
            <input value={salario} inputMode="decimal" maxLength={14} onChange={(e) => { setSalario(e.target.value); setError(''); }} placeholder="$0.00" />
          </label>
        </div>
        {error && <p className="frm-error" role="alert">{error}</p>}
        <div className="lst-actions">
          <button type="button" className="lst-btn ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="lst-btn" disabled={guardando}>{guardando ? 'Agregando…' : 'Agregar'}</button>
        </div>
      </form>
    </Modal>
  );
}
