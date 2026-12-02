import React, { useCallback, useEffect, useRef, useState } from 'react';
import ModuleHeader from '../../components/Moduleheader';
import Modal from '../../components/Modal';
import '../../components/Skeleton.css';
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

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const SALIDA_MS = 220; // lo que tarda en desvanecerse un renglón o la tabla

/* Resumen de una semana para el selector (lo mismo que devuelve GET /nomina/semanas) */
const resumenDe = (s) => ({
  id: s.id, inicio: s.inicio, fin: s.fin, personas: s.renglones.length,
  granTotal: s.renglones.reduce((t, r) => t + granTotal(r), 0),
});
const masReciente = (a, b) => b.inicio.localeCompare(a.inicio);

/* Rueda pequeña para botones y avisos */
const Rueda = () => <span className="nom-rueda" aria-hidden="true" />;

/* Esqueleto con la forma de la tabla mientras llega la primera semana */
function TablaCargando() {
  return (
    <div className="nom-tabla nom-esqueleto" role="status" aria-busy="true">
      <span className="nom-oculto">Cargando la nómina…</span>
      <div className="nom-esq-head" aria-hidden="true" />
      {Array.from({ length: 6 }, (_, i) => (
        <div className="nom-esq-fila" key={i} aria-hidden="true">
          <span className="skel" style={{ width: 180, height: 13 }} />
          <span className="skel" style={{ width: 70, height: 13 }} />
          {Array.from({ length: 6 }, (__, j) => <span key={j} className="skel" style={{ width: 64, height: 13 }} />)}
        </div>
      ))}
    </div>
  );
}

export default function Nomina({ onBack }) {
  const [semanas, setSemanas] = useState(null); // resumen de cada semana (más reciente primero)
  const [semanaId, setSemanaId] = useState(null);
  const [semana, setSemana] = useState(null); // { id, inicio, fin, renglones }
  const [cargandoSemana, setCargandoSemana] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // { tipo: 'semana' | 'persona' | 'quitar' | 'borrarSemana' | 'reemplazar', ... }
  const [tarea, setTarea] = useState(null); // { tipo: 'importar' | 'exportar' | 'borrar', texto } mientras corre
  const [entrada, setEntrada] = useState(0); // al cambiar, los renglones entran con animación
  const [saliendo, setSaliendo] = useState(false); // la tabla se desvanece (semana borrada)
  const [quitando, setQuitando] = useState(() => new Set()); // renglones desvaneciéndose
  const [pendientes, setPendientes] = useState(0); // celdas guardándose
  const [guardadoEn, setGuardadoEn] = useState(null); // para el aviso «Guardado»
  const [toast, setToast] = useState(null);
  const archivoRef = useRef(null);
  const cache = useRef(new Map()); // semanas ya descargadas: cambiar entre ellas es instantáneo
  const pedido = useRef(0); // descarta respuestas de una semana que ya no está elegida

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!guardadoEn) return undefined;
    const t = setTimeout(() => setGuardadoEn(null), 2200);
    return () => clearTimeout(t);
  }, [guardadoEn]);

  /* Cambia la semana abierta y su copia en caché a la vez */
  const cambiarSemana = useCallback((fn) => {
    setSemana((s) => {
      if (!s) return s;
      const nueva = fn(s);
      cache.current.set(nueva.id, nueva);
      return nueva;
    });
  }, []);

  const cargarSemanas = useCallback(async ({ silencioso = false } = {}) => {
    try {
      const lista = await api('/nomina/semanas');
      setSemanas(lista);
      setError('');
      setSemanaId((actual) => (lista.some((s) => s.id === actual) ? actual : lista[0]?.id ?? null));
      return true;
    } catch (err) {
      if (!silencioso && err.status !== 401) setError(err.detalle || 'No hay conexión con el servidor.');
      return false;
    }
  }, []);

  useEffect(() => { cargarSemanas(); }, [cargarSemanas]);

  /* Al elegir una semana: si ya se descargó se muestra al instante; si no, se pide al servidor
   * dejando la anterior atenuada (o el esqueleto) mientras llega */
  useEffect(() => {
    const n = ++pedido.current;
    if (!semanaId) { setSemana(null); setCargandoSemana(false); return; }
    const guardada = cache.current.get(semanaId);
    if (guardada) {
      setSemana(guardada);
      setEntrada((e) => e + 1);
      setCargandoSemana(false);
      return;
    }
    setCargandoSemana(true);
    api(`/nomina/semanas/${encodeURIComponent(semanaId)}`)
      .then((s) => {
        cache.current.set(s.id, s);
        if (n !== pedido.current) return;
        setSemana(s);
        setEntrada((e) => e + 1);
      })
      .catch((err) => {
        if (n !== pedido.current) return;
        if (err.status === 404) cargarSemanas();
        else if (err.status !== 401) setToast(err.detalle || 'No se pudo cargar la semana.');
      })
      .finally(() => { if (n === pedido.current) setCargandoSemana(false); });
  }, [semanaId, cargarSemanas]);

  /* Precarga en segundo plano las dos semanas vecinas para que cambiar sea instantáneo */
  useEffect(() => {
    if (!semanas || !semana) return undefined;
    const i = semanas.findIndex((s) => s.id === semana.id);
    const vecinas = [semanas[i + 1], semanas[i - 1]].filter((s) => s && !cache.current.has(s.id));
    if (!vecinas.length) return undefined;
    const t = setTimeout(() => {
      vecinas.forEach((s) => api(`/nomina/semanas/${encodeURIComponent(s.id)}`)
        .then((d) => { if (!cache.current.has(d.id)) cache.current.set(d.id, d); })
        .catch(() => {}));
    }, 700);
    return () => clearTimeout(t);
  }, [semanas, semana]);

  /* «Actualizar»: descarta la caché y trae todo de nuevo */
  const recargar = async () => {
    cache.current.clear();
    const ok = await cargarSemanas();
    if (!ok || !semanaId) return ok;
    try {
      const s = await api(`/nomina/semanas/${encodeURIComponent(semanaId)}`);
      cache.current.set(s.id, s);
      setSemana(s);
      return true;
    } catch {
      return false;
    }
  };

  /* Muestra una semana recién creada o importada sin volver a pedir la lista */
  const ponerSemana = (nueva) => {
    [...cache.current.values()].forEach((s) => { if (s.inicio === nueva.inicio) cache.current.delete(s.id); });
    cache.current.set(nueva.id, nueva);
    pedido.current += 1; // cualquier carga pendiente ya no aplica
    setSemanas((lista) => [resumenDe(nueva), ...(lista || []).filter((s) => s.id !== nueva.id && s.inicio !== nueva.inicio)].sort(masReciente));
    setSemana(nueva);
    setSemanaId(nueva.id); // el efecto de semanaId la toma de la caché y anima la entrada
    setCargandoSemana(false);
    cargarSemanas({ silencioso: true }); // confirma con el servidor sin bloquear
  };

  /* ---------- Edición de celdas (se ve al instante; si el servidor falla, se regresa) ---------- */
  const guardarCelda = async (renglon, campo, valor) => {
    const previo = renglon[campo];
    const poner = (v) => cambiarSemana((s) => ({
      ...s, renglones: s.renglones.map((r) => (r.id === renglon.id ? { ...r, [campo]: v } : r)),
    }));
    poner(valor);
    setPendientes((p) => p + 1);
    try {
      await api(`/nomina/renglones/${encodeURIComponent(renglon.id)}`, { method: 'PATCH', body: { [campo]: valor } });
      setGuardadoEn(Date.now());
    } catch (err) {
      poner(previo);
      if (err.status !== 401) setToast(err.detalle || 'No se guardó el cambio. Revisa tu conexión.');
    }
    setPendientes((p) => p - 1);
  };

  /* El renglón se desvanece mientras el servidor lo borra; si falla, regresa */
  const quitarPersona = async (r) => {
    setModal(null);
    setQuitando((q) => new Set(q).add(r.id));
    const [res] = await Promise.allSettled([
      api(`/nomina/renglones/${encodeURIComponent(r.id)}`, { method: 'DELETE' }),
      espera(SALIDA_MS),
    ]);
    if (res.status === 'fulfilled') {
      cambiarSemana((s) => ({ ...s, renglones: s.renglones.filter((x) => x.id !== r.id) }));
      setToast(`Se quitó a ${r.nombre} de esta semana.`);
    } else if (res.reason?.status !== 401) {
      setToast(res.reason?.detalle || 'No se pudo quitar. Revisa tu conexión.');
    }
    setQuitando((q) => { const n = new Set(q); n.delete(r.id); return n; });
  };

  /* La ventana se queda con «Borrando…» hasta que el servidor responde; luego la tabla se
   * desvanece y se abre la semana siguiente (ya precargada casi siempre) */
  const borrarSemana = async () => {
    const actual = semana;
    setTarea({ tipo: 'borrar', texto: 'Borrando la semana…' });
    try {
      await api(`/nomina/semanas/${encodeURIComponent(actual.id)}`, { method: 'DELETE' });
      setModal(null);
      setSaliendo(true);
      await espera(SALIDA_MS);
      const lista = semanas || [];
      const i = lista.findIndex((s) => s.id === actual.id);
      const restantes = lista.filter((s) => s.id !== actual.id);
      const siguiente = restantes[Math.min(Math.max(i, 0), restantes.length - 1)] ?? null;
      cache.current.delete(actual.id);
      setSemanas(restantes);
      setSemana(null);
      setSemanaId(siguiente?.id ?? null);
      setToast(`Se borró la semana del ${fechaCorta(actual.inicio)} al ${fechaCorta(actual.fin)}.`);
    } catch (err) {
      if (err.status !== 401) setToast(err.detalle || 'No se pudo borrar. Revisa tu conexión.');
    }
    setSaliendo(false);
    setTarea(null);
  };

  /* ---------- Excel ---------- */
  const importar = async (archivo, reemplazar = false) => {
    setTarea({ tipo: 'importar', texto: reemplazar ? `Reemplazando con «${archivo.name}»…` : `Leyendo «${archivo.name}»…` });
    try {
      const nueva = await api(`/nomina/importar${reemplazar ? '?reemplazar=true' : ''}`, { method: 'POST', body: archivo });
      setModal(null);
      ponerSemana(nueva);
      setToast(`Se importó la semana del ${fechaCorta(nueva.inicio)} con ${nueva.renglones.length} personas.`);
    } catch (err) {
      if (err.status === 409) setModal({ tipo: 'reemplazar', archivo, mensaje: err.detalle });
      else if (err.status !== 401) {
        setModal(null);
        setToast(err.detalle || 'No se pudo importar el archivo. Revisa tu conexión.');
      }
    }
    setTarea(null);
  };

  const exportar = async () => {
    if (!semana) return;
    setTarea({ tipo: 'exportar', texto: 'Preparando el Excel…' });
    try {
      const blob = await api(`/nomina/semanas/${encodeURIComponent(semana.id)}/excel`, { respuesta: 'blob' });
      descargar(blob, `NOMINA FRANK SALMON ${semana.inicio}.xlsx`);
      setToast('Listo: el Excel se descargó.');
    } catch (err) {
      if (err.status !== 401) setToast(err.detalle || 'No se pudo exportar. Revisa tu conexión.');
    }
    setTarea(null);
  };

  const renglones = semana?.renglones ?? [];
  const contables = renglones.filter((r) => !quitando.has(r.id)); // los que se están quitando ya no suman
  const total = contables.reduce((s, r) => s + granTotal(r), 0);
  const sinDias = contables.filter((r) => !r.diasLaborados).length;
  const importando = tarea?.tipo === 'importar';
  const borrando = tarea?.tipo === 'borrar';
  const ocupada = cargandoSemana || importando || borrando; // la tabla se atenúa
  const cerrarModal = () => { if (!tarea) setModal(null); };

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
            <select value={semanaId ?? ''} onChange={(e) => setSemanaId(e.target.value)} disabled={importando || borrando}>
              {semanas.map((s) => <option key={s.id} value={s.id}>{rotuloSemana(s)}</option>)}
            </select>
          </label>
        )}
        <div className="nom-acciones">
          <button type="button" className="lst-btn ghost nom-btn" onClick={() => archivoRef.current?.click()} disabled={Boolean(tarea)}>
            {importando ? <Rueda /> : ICON_SUBIR}{importando ? 'Importando…' : 'Importar Excel'}
          </button>
          {semana && (
            <button type="button" className="lst-btn ghost nom-btn" onClick={exportar} disabled={Boolean(tarea) || cargandoSemana}>
              {tarea?.tipo === 'exportar' ? <Rueda /> : ICON_BAJAR}{tarea?.tipo === 'exportar' ? 'Exportando…' : 'Exportar Excel'}
            </button>
          )}
          <button type="button" className="lst-agregar" onClick={() => setModal({ tipo: 'semana' })} disabled={Boolean(tarea)}>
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

      {/* Aviso de lo que está pasando (importar / exportar / borrar) */}
      <div className="nom-aviso-zona" aria-live="polite">
        {tarea && tarea.tipo !== 'borrar' && (
          <div className="nom-aviso" role="status">
            <Rueda />
            <span><b>{tarea.texto}</b>{importando && <small>Puede tardar unos segundos.</small>}</span>
          </div>
        )}
      </div>

      {!semanas && !error && <TablaCargando />}

      {error && (
        <div className="lst-empty" role="alert">
          <b>No hay conexión con el servidor</b>
          <p>{error}</p>
          <button type="button" className="lst-btn" onClick={() => { setError(''); setSemanas(null); cargarSemanas(); }}>Reintentar</button>
        </div>
      )}

      {semanas && semanas.length === 0 && !importando && (
        <div className="lst-empty nom-aparece">
          <b>Todavía no hay semanas</b>
          <p>Usa «Importar Excel» para cargar la nómina desde tu archivo de siempre, o «Nueva semana» para capturarla aquí.</p>
        </div>
      )}

      {semanas && semanas.length > 0 && !semana && <TablaCargando />}

      {semana && (
        <div className={`nom-semana-vista${saliendo ? ' saliendo' : ''}`}>
          <p className="lst-resumen">
            <span>
              Del <b>{fechaCorta(semana.inicio)}</b> al <b>{fechaCorta(semana.fin)}</b> · <b>{contables.length}</b>{' '}
              {contables.length === 1 ? 'persona' : 'personas'} · Gran total{' '}
              <b key={Math.round(total * 100)} className="nom-destello">{pesos(total)}</b>
              {sinDias > 0 && <> · <span className="lst-alerta">{sinDias} sin días capturados</span></>}
              <span className={`nom-guardado${pendientes > 0 ? ' activo' : guardadoEn ? ' listo' : ''}`} aria-live="polite">
                {pendientes > 0 ? <><Rueda />Guardando…</> : guardadoEn ? <>✓ Guardado</> : null}
              </span>
            </span>
            <button type="button" className="lst-peligro" onClick={() => setModal({ tipo: 'borrarSemana' })} disabled={Boolean(tarea) || cargandoSemana}>
              {ICON_BORRAR}Borrar semana
            </button>
          </p>

          <div className="nom-tabla" role="region" aria-label="Tabla de nómina" aria-busy={ocupada} tabIndex={0}>
            {ocupada && <span className="nom-barra" aria-hidden="true" />}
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
              <tbody key={`${semana.id}-${entrada}`}>
                {renglones.map((r, i) => (
                  <tr
                    key={r.id}
                    className={`nom-fila${r.diasLaborados ? '' : ' sin-dias'}${quitando.has(r.id) ? ' quitando' : ''}`}
                    style={{ '--i': Math.min(i, 14) }}
                  >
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
              {contables.length > 0 && (
                <tfoot>
                  <tr>
                    {COLUMNAS.map((c, i) => (
                      <td key={c.id} className={`${c.tipo}${c.fuerte ? ' fuerte' : ''}`}>
                        {i === 1 ? 'TOTAL' : SIN_TOTAL.has(c.id) ? '' : pesos(totalDe(c, contables))}
                      </td>
                    ))}
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <button type="button" className="frm-add nom-add" onClick={() => setModal({ tipo: 'persona' })} disabled={ocupada}>
            + Agregar persona a esta semana
          </button>
        </div>
      )}

      {modal?.tipo === 'semana' && (
        <SemanaModal
          semanas={semanas || []}
          onClose={() => setModal(null)}
          onCreada={(nueva) => {
            setModal(null);
            ponerSemana(nueva);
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
            cambiarSemana((s) => ({ ...s, renglones: [...s.renglones, r] }));
            setToast(`Se agregó a ${r.nombre}.`);
          }}
        />
      )}

      {modal?.tipo === 'quitar' && (
        <Modal title="Quitar de esta semana" subtitle={modal.r.nombre} onClose={cerrarModal}>
          <p className="lst-confirma">Se borra su renglón solo de esta semana; las demás semanas no cambian.</p>
          <div className="lst-actions">
            <button type="button" className="lst-btn ghost" onClick={cerrarModal}>Cancelar</button>
            <button type="button" className="lst-btn" onClick={() => quitarPersona(modal.r)}>Sí, quitar</button>
          </div>
        </Modal>
      )}

      {modal?.tipo === 'borrarSemana' && semana && (
        <Modal title="Borrar semana" subtitle={`Del ${fechaCorta(semana.inicio)} al ${fechaCorta(semana.fin)}`} onClose={cerrarModal}>
          <p className="lst-confirma">
            Se borrará la semana completa con sus {renglones.length} renglones, para siempre. Si quieres conservarla, primero usa «Exportar Excel».
          </p>
          <div className="lst-actions">
            <button type="button" className="lst-btn ghost" onClick={cerrarModal} disabled={borrando}>Cancelar</button>
            <button type="button" className="lst-btn nom-btn-carga" onClick={borrarSemana} disabled={borrando} aria-busy={borrando}>
              {borrando ? <><Rueda />Borrando…</> : 'Sí, borrar'}
            </button>
          </div>
        </Modal>
      )}

      {modal?.tipo === 'reemplazar' && (
        <Modal title="Esa semana ya existe" subtitle={modal.archivo.name} onClose={cerrarModal}>
          <p className="lst-confirma">
            {modal.mensaje} Si la reemplazas, lo capturado en el portal para esa semana se cambia por lo que trae el archivo.
          </p>
          <div className="lst-actions">
            <button type="button" className="lst-btn ghost" onClick={cerrarModal} disabled={importando}>Cancelar</button>
            <button type="button" className="lst-btn nom-btn-carga" disabled={importando} aria-busy={importando} onClick={() => importar(modal.archivo, true)}>
              {importando ? <><Rueda />Reemplazando…</> : 'Reemplazar'}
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
