import React, { useEffect, useRef, useState } from 'react';
import { modulosDe } from '../modules';
import MiniLoader, { MINI_MS } from '../components/Miniloader';
import { guardarVista, leerVista, roleLabel, useSesion } from '../lib/sesion';
import Perfil from './Perfil';
import { useArribos, useArribosEstado } from '../modules/arribos/store';
import { useUrgencias, useUrgenciasEstado } from '../modules/urgencias/store';
import { useProveedores } from '../modules/proveedores/api';
import { useInventario, useInventarioEstado } from '../modules/inventario/store';
import { useMenu, useMenuEstado } from '../modules/menu/store';
import { useColaboradores, useColaboradoresEstado } from '../modules/colaboradores/store';
import { diasHasta, formatFecha, haceCuanto } from '../modules/fechas';
import logo from '../assets/logo-frank-salmon.png';
import './Dashboard.css';

/* ---------- Iconos ---------- */
const Svg = ({ children, ...p }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...p}>{children}</svg>
);
const IconLogout = () => <Svg><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></Svg>;
const IconPerfil = () => <Svg><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></Svg>;
const IconHome = () => <Svg><path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10" /></Svg>;
const IconModulos = () => <Svg><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></Svg>;
const IconFlecha = () => <Svg><path d="M6 9l6 6 6-6" /></Svg>;
const IconStar = () => <Svg><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" /></Svg>;

const FAV_KEY = 'fs_favoritos';
const FAV_INICIAL = ['arribos']; // destacado la primera vez, antes de que el usuario elija
const MAX_AVISOS = 6;


const PERFIL = 'perfil'; // pantalla del perfil (no es un módulo)

const saludo = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos días';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

/* "jue 06/11/2026", como se rotula una pizarra */
const fechaPizarra = () => {
  const d = new Date();
  const dia = d.toLocaleDateString('es-MX', { weekday: 'short' }).replace(/\./g, '');
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dia} ${dd}/${mm}/${d.getFullYear()}`;
};

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/* Producto principal de un arribo: "Limón +1" */
const productoPrincipal = (items = []) =>
  items.length ? `${items[0].producto}${items.length > 1 ? ` +${items.length - 1}` : ''}` : 'Sin productos';
const cantidadPrincipal = (items = []) =>
  items.length ? `${items[0].cantidad} ${items[0].unidad}` : '';

export default function Dashboard({
  onLogout,
  onOpenModule = () => {},
  sede = 'Culiacán, Sin.',
}) {
  const { usuario, puedeEditar } = useSesion();
  const userName = usuario?.nombre || 'Usuario';
  // Solo los módulos que este usuario puede ver (Nómina, por ejemplo, requiere permiso)
  const MODULES = modulosDe(usuario);
  // Navegación: solo «Inicio» y «Módulos»; los módulos listos se eligen de una lista desplegable
  const ACTIVOS = MODULES.filter((m) => !m.soon);

  // id del módulo abierto (null = inicio); al recargar se reabre el último que estaba abierto
  const [view, setView] = useState(() => {
    const id = leerVista();
    return id === PERFIL || MODULES.some((m) => m.id === id && m.Component) ? id : null;
  });
  const [pending, setPending] = useState(null); // { id } mientras corre la mini carga
  const [menuAbierto, setMenuAbierto] = useState(false); // lista de módulos (barra superior o pestaña del celular)

  // La lista se cierra al tocar fuera de ella o con Esc
  useEffect(() => {
    if (!menuAbierto) return undefined;
    const fuera = (e) => { if (!e.target.closest('[data-menu-modulos]')) setMenuAbierto(false); };
    const esc = (e) => { if (e.key === 'Escape') setMenuAbierto(false); };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [menuAbierto]);
  const timer = useRef(null);
  const [favs, setFavs] = useState(() => {
    try {
      const guardados = JSON.parse(localStorage.getItem(FAV_KEY));
      return Array.isArray(guardados) ? guardados : FAV_INICIAL;
    } catch {
      return FAV_INICIAL;
    }
  });

  // Datos para el resumen del día y la nota de pendientes
  const arribos = useArribos();
  const arribosEstado = useArribosEstado();
  const urgencias = useUrgencias();
  const urgenciasEstado = useUrgenciasEstado();
  const { proveedores, cargando: provCargando, error: provError } = useProveedores();
  const inventario = useInventario();
  const inventarioEstado = useInventarioEstado();
  const menu = useMenu();
  const menuEstado = useMenuEstado();
  const colaboradores = useColaboradores();
  const colaboradoresEstado = useColaboradoresEstado();

  useEffect(() => {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(favs));
    } catch {
      /* sin almacenamiento disponible */
    }
  }, [favs]);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    guardarVista(view);
  }, [view]);

  const toggleFav = (id) =>
    setFavs((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  /* Cambia de pantalla (id de módulo, o null para el inicio) con una mini carga */
  const navigate = (id) => {
    if (id === view && !pending) return;
    clearTimeout(timer.current);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPending({ id });
    window.scrollTo({ top: 0 });
    timer.current = setTimeout(() => {
      setView(id);
      setPending(null);
    }, reduce ? 150 : MINI_MS);
  };

  const openModule = (id) => {
    if (id === null || id === PERFIL) return navigate(id); // «Inicio» y «Perfil» no son módulos
    const m = MODULES.find((x) => x.id === id);
    if (m && m.Component) navigate(id);
    else onOpenModule(id);
  };

  // Lo que está seleccionado en la navegación (ya cuenta el destino mientras carga)
  const target = pending ? pending.id : view;
  const currentModule = MODULES.find((m) => m.id === view);
  const pendingModule = pending ? MODULES.find((m) => m.id === pending.id) : null;

  /* ---------- Cálculos del día ---------- */
  const arrPend = arribos.filter((a) => a.estado === 'pendiente');
  const arrHoy = arrPend.filter((a) => diasHasta(a.fecha) === 0);
  const arrAtrasados = arrPend.filter((a) => diasHasta(a.fecha) < 0);
  const urgPend = urgencias
    .filter((u) => u.estado === 'pendiente')
    .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));

  const cargandoDia = arribosEstado === 'cargando' || urgenciasEstado === 'cargando';
  const errorDia = arribosEstado === 'error' && urgenciasEstado === 'error';

  let resumen;
  if (errorDia) {
    resumen = 'No hay conexión con el servidor. El resumen aparecerá cuando se recupere.';
  } else if (cargandoDia) {
    resumen = 'Revisando arribos y urgencias del día…';
  } else {
    const partArr = arrHoy.length
      ? <>Hoy esperas <b>{plural(arrHoy.length, 'arribo', 'arribos')}</b></>
      : 'Hoy no esperas arribos';
    const partUrg = urgPend.length
      ? <>hay <b>{plural(urgPend.length, 'urgencia', 'urgencias')}</b> sin surtir</>
      : 'no hay urgencias pendientes';
    resumen = (
      <>
        {partArr} y {partUrg}.
        {arrAtrasados.length > 0 && (
          <> {arrAtrasados.length === 1 ? 'Un arribo va' : `${arrAtrasados.length} arribos van`} atrasado{arrAtrasados.length === 1 ? '' : 's'}.</>
        )}
      </>
    );
  }

  /* Renglones de la nota: urgencias (las más antiguas primero) y arribos atrasados o de hoy */
  const avisos = [
    ...urgPend.map((u) => ({
      id: `u-${u.id}`,
      modulo: 'urgencias',
      tag: 'Urg',
      tagTitulo: 'Urgencia',
      caliente: true,
      titulo: u.producto,
      detalle: haceCuanto(u.creadoEn),
      cantidad: `${u.cantidad} ${u.unidad}`,
    })),
    ...[...arrAtrasados, ...arrHoy]
      .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`))
      .map((a) => {
        const atrasado = diasHasta(a.fecha) < 0;
        return {
          id: `a-${a.id}`,
          modulo: 'arribos',
          tag: atrasado ? 'Atr' : a.hora,
          tagTitulo: atrasado ? 'Arribo atrasado' : `Arribo de hoy a las ${a.hora}`,
          caliente: atrasado,
          titulo: a.proveedorNombre,
          detalle: atrasado
            ? `${productoPrincipal(a.items)} · esperado ${formatFecha(a.fecha)}`
            : productoPrincipal(a.items),
          cantidad: cantidadPrincipal(a.items),
        };
      }),
  ];

  /* Cifra grande y rótulo de cada módulo, como un precio en la pizarra */
  const cifraDe = (id) => {
    const sin = { num: '–', unidad: 'sin conexión' };
    const carga = { num: '–', unidad: 'cargando…' };
    if (id === 'proveedores') {
      if (provError) return sin;
      if (provCargando) return carga;
      const activos = proveedores.filter((p) => p.activo !== false).length;
      const off = proveedores.length - activos;
      return {
        num: activos,
        unidad: `${activos === 1 ? 'activo' : 'activos'}${off ? ` · ${off} ${off === 1 ? 'deshabilitado' : 'deshabilitados'}` : ''}`,
      };
    }
    if (id === 'arribos') {
      if (arribosEstado === 'error') return sin;
      if (arribosEstado === 'cargando') return carga;
      return {
        num: arrPend.length,
        unidad: `${arrPend.length === 1 ? 'pendiente' : 'pendientes'}${arrHoy.length ? ` · ${arrHoy.length} hoy` : ''}`,
      };
    }
    if (id === 'urgencias') {
      if (urgenciasEstado === 'error') return sin;
      if (urgenciasEstado === 'cargando') return carga;
      return { num: urgPend.length, unidad: urgPend.length ? 'sin surtir' : 'todo surtido' };
    }
    if (id === 'inventario') {
      if (inventarioEstado === 'error') return sin;
      if (inventarioEstado === 'cargando') return carga;
      const agotados = inventario.filter((p) => Number(p.cantidad) === 0).length;
      return {
        num: inventario.length,
        unidad: `${inventario.length === 1 ? 'producto' : 'productos'}${agotados ? ` · ${agotados} ${agotados === 1 ? 'agotado' : 'agotados'}` : ''}`,
      };
    }
    if (id === 'menu') {
      if (menuEstado === 'error') return sin;
      if (menuEstado === 'cargando') return carga;
      const off = menu.filter((p) => !p.disponible).length;
      return {
        num: menu.length,
        unidad: `${menu.length === 1 ? 'platillo' : 'platillos'}${off ? ` · ${off} no ${off === 1 ? 'disponible' : 'disponibles'}` : ''}`,
      };
    }
    if (id === 'colaboradores') {
      if (colaboradoresEstado === 'error') return sin;
      if (colaboradoresEstado === 'cargando') return carga;
      const activos = colaboradores.filter((c) => c.activo !== false).length;
      return { num: activos, unidad: activos === 1 ? 'colaborador activo' : 'colaboradores activos' };
    }
    if (id === 'nomina') return { num: '$', unidad: 'nómina semanal' };
    return { num: '', unidad: '' };
  };

  // Los favoritos van primero (en papel crema), luego los que ya funcionan y al final los que están en desarrollo
  const rango = (m) => (favs.includes(m.id) ? 0 : m.soon ? 2 : 1);
  const tarjetas = [...MODULES].sort((a, b) => rango(a) - rango(b));

  const renderCard = (m) => {
    const isFav = favs.includes(m.id);
    const { num, unidad } = cifraDe(m.id);
    return (
      <div className={`card${isFav ? ' fav' : ''}${m.soon ? ' dev' : ''}`} key={m.id}>
        <div className="card-k">
          <h3>
            <button type="button" className="card-link" onClick={() => openModule(m.id)}>
              {m.title}
            </button>
          </h3>
          <button
            type="button"
            className="star"
            aria-pressed={isFav}
            aria-label={isFav ? `Quitar ${m.title} de destacados` : `Destacar ${m.title}`}
            title={isFav ? 'Quitar de destacados' : 'Destacar'}
            onClick={() => toggleFav(m.id)}
          >
            <IconStar />
          </button>
        </div>
        {m.soon ? (
          <>
            <span className="dev-tag">En desarrollo</span>
            <span className="unit">{m.description}</span>
          </>
        ) : (
          <>
            <span className="big" aria-hidden={num === '–'}>{num}</span>
            <span className="unit">{unidad}</span>
          </>
        )}
      </div>
    );
  };

  // Módulo abierto (o el que está cargando): el botón «Módulos» muestra su nombre
  const moduloActual = ACTIVOS.find((m) => m.id === target);
  const IconActual = moduloActual ? moduloActual.icon : IconModulos;
  const elegir = (id) => { setMenuAbierto(false); openModule(id); };

  // La misma lista para la barra superior (computadora) y la hoja de abajo (celular)
  const listaModulos = (clase) => (
    <div className={`menu-mod ${clase}`} role="menu" aria-label="Módulos" data-menu-modulos>
      {ACTIVOS.map((m) => {
        const Icon = m.icon;
        const on = target === m.id;
        return (
          <button key={m.id} type="button" role="menuitem" className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={() => elegir(m.id)}>
            <span className="menu-mod-ico"><Icon /></span>
            <span className="menu-mod-txt">
              <b>{m.title}</b>
              <small>{m.description}</small>
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className={`dash${puedeEditar ? '' : ' solo-lectura'}`}>
      <header className="top">
        <div className="top-in">
          <button type="button" className="brand" onClick={() => navigate(null)} aria-label="Ir al inicio">
            <img src={logo} alt="Frank Salmón" />
          </button>

          <nav className="topnav" aria-label="Principal">
            <a
              href="#inicio"
              className={target === null ? 'on' : ''}
              aria-current={target === null ? 'page' : undefined}
              onClick={(e) => { e.preventDefault(); setMenuAbierto(false); openModule(null); }}
            >
              Inicio
            </a>
            <div className="topnav-mod" data-menu-modulos>
              <button
                type="button"
                className={`topnav-btn${moduloActual ? ' on' : ''}`}
                aria-haspopup="menu"
                aria-expanded={menuAbierto}
                onClick={() => setMenuAbierto((v) => !v)}
              >
                {moduloActual ? moduloActual.title : 'Módulos'}
                <IconFlecha />
              </button>
              {menuAbierto && listaModulos('desplegable')}
            </div>
            <a
              href="#perfil"
              className={target === PERFIL ? 'on' : ''}
              aria-current={target === PERFIL ? 'page' : undefined}
              onClick={(e) => { e.preventDefault(); setMenuAbierto(false); openModule(PERFIL); }}
            >
              Perfil
            </a>
          </nav>

          <div className="who">
            <span className="who-text">
              <b>{fechaPizarra()}</b>
              <span>{sede} · {roleLabel(usuario?.rol)}</span>
            </span>
            <button
              type="button"
              className="av"
              aria-label={`Perfil de ${userName}`}
              title="Mi perfil"
              onClick={() => { setMenuAbierto(false); openModule(PERFIL); }}
            >
              {userName.charAt(0).toUpperCase()}
            </button>
            <button type="button" className="icon-btn" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={onLogout}>
              <IconLogout />
            </button>
          </div>
        </div>
      </header>

      <main className="main">
        {pending ? (
          <MiniLoader
            key={pending.id || 'inicio'}
            icon={pendingModule ? pendingModule.icon : pending.id === PERFIL ? IconPerfil : IconHome}
            name={pendingModule ? pendingModule.title : pending.id === PERFIL ? 'Perfil' : 'Inicio'}
            caption={pendingModule || pending.id === PERFIL ? 'Abriendo' : 'Volviendo al'}
          />
        ) : (
          <div className="page-in" key={view || 'inicio'}>
            {currentModule ? (
              <currentModule.Component onBack={() => navigate(null)} onOpenModule={openModule} />
            ) : view === PERFIL ? (
              <Perfil onBack={() => navigate(null)} onLogout={onLogout} />
            ) : (
              <div className="home">
                <section className="hello" aria-labelledby="hello-title">
                  <h1 id="hello-title">
                    {saludo()},<br /><em>{userName}</em>
                  </h1>
                  <p>{resumen}</p>
                </section>

                <section className="board" aria-label="Módulos">
                  {tarjetas.map(renderCard)}
                </section>

                <aside className="note" aria-labelledby="note-title">
                  <div className="note-head">
                    <h2 id="note-title">Pendientes</h2>
                    {!cargandoDia && avisos.length > 0 && (
                      <span>{plural(avisos.length, 'aviso', 'avisos')}</span>
                    )}
                  </div>

                  {cargandoDia && (
                    <div className="note-list" aria-hidden="true">
                      {[0, 1, 2].map((i) => <span key={i} className="note-skel" />)}
                    </div>
                  )}

                  {!cargandoDia && avisos.length === 0 && (
                    <p className="note-empty">
                      <b>{errorDia ? 'Sin conexión' : 'Todo en orden'}</b>
                      {errorDia
                        ? 'Los pendientes aparecerán cuando vuelva la conexión.'
                        : 'No hay urgencias pendientes ni arribos atrasados.'}
                    </p>
                  )}

                  {!cargandoDia && avisos.length > 0 && (
                    <ul className="note-list">
                      {avisos.slice(0, MAX_AVISOS).map((a) => (
                        <li key={a.id}>
                          <button type="button" className="note-row" onClick={() => openModule(a.modulo)}>
                            <span className={`tag${a.caliente ? ' hot' : ''}`} title={a.tagTitulo}>{a.tag}</span>
                            <span className="what">
                              <b>{a.titulo}</b>
                              <small>{a.detalle}</small>
                            </span>
                            <span className="qty">{a.cantidad}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {avisos.length > MAX_AVISOS && (
                    <p className="note-more">y {avisos.length - MAX_AVISOS} más en Urgencias y Arribos</p>
                  )}
                </aside>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Pestañas inferiores en celular: Inicio y Módulos (abre la lista desde abajo) */}
      {menuAbierto && <div className="tab-velo" aria-hidden="true" />}
      {menuAbierto && listaModulos('hoja')}
      <nav className="tabbar" aria-label="Principal (celular)">
        <a
          href="#inicio"
          className={target === null && !menuAbierto ? 'on' : ''}
          aria-current={target === null ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); setMenuAbierto(false); openModule(null); }}
        >
          <IconHome />
          <span>Inicio</span>
        </a>
        <a
          href="#modulos"
          className={menuAbierto || moduloActual ? 'on' : ''}
          aria-haspopup="menu"
          aria-expanded={menuAbierto}
          data-menu-modulos
          onClick={(e) => { e.preventDefault(); setMenuAbierto((v) => !v); }}
        >
          <IconActual />
          <span>{moduloActual ? moduloActual.title : 'Módulos'}</span>
        </a>
        <a
          href="#perfil"
          className={target === PERFIL && !menuAbierto ? 'on' : ''}
          aria-current={target === PERFIL ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); setMenuAbierto(false); openModule(PERFIL); }}
        >
          <IconPerfil />
          <span>Perfil</span>
        </a>
      </nav>
    </div>
  );
}
