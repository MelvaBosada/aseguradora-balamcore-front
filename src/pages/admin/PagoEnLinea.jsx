import { useCallback, useEffect, useMemo, useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";

/**
 * Página PÚBLICA de pago en línea (sin sesión). Ruta: /pago-en-linea
 * El correo de cobranza puede llevar ?a=<id de la aseguradora> para mostrar su logo desde la primera pantalla.
 *
 * .env del frontend:
 *   VITE_API_URL     = https://tu-api.com/api
 *   VITE_STRIPE_KEY  = pk_test_...   (llave PÚBLICA de Stripe)
 */
const API = import.meta.env.VITE_API_URL || "/api";
const STRIPE_KEY = import.meta.env.VITE_STRIPE_KEY;
const UUID_REF = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const dinero = (n) => Number(n || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const fecha = (f) => (f ? new Date(`${String(f).slice(0, 10)}T00:00:00`).toLocaleDateString("es-MX") : "");
const RAMOS = {
  vida: "Vida", gastos_medicos: "Gastos médicos", autos: "Autos", hogar: "Hogar",
  empresarial: "Empresarial", responsabilidad_civil: "Responsabilidad civil", otro: "Otro",
};

async function llamar(ruta, cuerpo) {
  const r = await fetch(`${API}${ruta}`, {
    method: cuerpo ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const error = new Error(d.message || Object.values(d.errors || {})[0]?.[0] || "No se pudo completar la operación.");
    error.status = r.status;
    throw error;
  }
  return d;
}

// Una sola instancia de Stripe por cuenta (la aseguradora cobra en su propia cuenta conectada)
const stripes = {};
const obtenerStripe = (cuenta) => {
  const k = cuenta || "directo";
  if (!stripes[k]) stripes[k] = loadStripe(STRIPE_KEY, cuenta ? { stripeAccount: cuenta } : undefined);
  return stripes[k];
};

const ESTADOS_PAGO = {
  pagado: { titulo: "Pago recibido", texto: "Tu pago se aplicó a tus recibos. Gracias.", clase: "ok" },
  esperando_pago: { titulo: "Esperando tu pago", texto: "En cuanto se acredite, tus recibos se marcarán como pagados.", clase: "info" },
  pendiente: { titulo: "Confirmando tu pago…", texto: "Esto puede tardar unos segundos. No cierres esta página.", clase: "info" },
  fallido: { titulo: "El pago no se completó", texto: "No se hizo ningún cargo. Puedes intentarlo de nuevo.", clase: "error" },
  expirado: { titulo: "La sesión de pago expiró", texto: "No se hizo ningún cargo. Puedes intentarlo de nuevo.", clase: "error" },
  revision: { titulo: "Recibimos tu pago", texto: "Lo estamos revisando. Si hay algún problema, la aseguradora se comunicará contigo.", clase: "info" },
};
const FINALES = ["pagado", "fallido", "expirado", "revision"];

const PASOS = ["Póliza", "Recibos", "Pago", "Confirmación"];
const INDICE_PASO = { buscar: 0, recibos: 1, pago: 2, resultado: 3 };

const ESTADO_ENDOSO = {
  por_pagar: { texto: "Por pagar", clase: "warn" },
  pagado: { texto: "Pagado", clase: "ok" },
  sin_cobro: { texto: "Sin cargo adicional", clase: "neutral" },
};

/* ───────── Iconos (SVG en línea, sin dependencias) ───────── */
const Icono = ({ children, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const IcCheck = (p) => <Icono {...p}><path d="M20 6 9 17l-5-5" /></Icono>;
const IcLock = (p) => <Icono {...p}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Icono>;
const IcAlerta = (p) => <Icono {...p}><path d="M12 9v4m0 4h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></Icono>;
const IcTel = (p) => <Icono {...p}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" /></Icono>;
const IcMail = (p) => <Icono {...p}><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" /></Icono>;
const IcX = (p) => <Icono {...p}><path d="M18 6 6 18M6 6l12 12" /></Icono>;
const IcReloj = (p) => <Icono {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icono>;

export default function PagoEnLinea() {
  const params = new URLSearchParams(window.location.search);
  const refInicial = params.get("ref");
  const idAseg = params.get("a");
  const refInvalida = Boolean(refInicial && !UUID_REF.test(refInicial));

  const [paso, setPaso] = useState(refInicial ? "resultado" : "buscar"); // buscar | recibos | pago | resultado
  const [linkInvalido, setLinkInvalido] = useState(refInvalida);
  const [marca, setMarca] = useState({});
  const [logoFalla, setLogoFalla] = useState(false);
  const [poliza, setPoliza] = useState("");
  const [info, setInfo] = useState(null);
  const [endoso, setEndoso] = useState("");
  const [datos, setDatos] = useState(null);
  const [seleccionados, setSeleccionados] = useState(0); // se paga en orden: los primeros N recibos
  const [email, setEmail] = useState("");
  const [pago, setPago] = useState(null);
  const [refResultado, setRefResultado] = useState(refInicial);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  // No indexar en buscadores
  useEffect(() => {
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex,nofollow";
    document.head.appendChild(m);
    return () => m.remove();
  }, []);

  // Logo de la aseguradora desde la primera pantalla (si el enlace trae ?a=)
  useEffect(() => {
    if (!idAseg) return;
    llamar(`/pago-en-linea/marca?a=${encodeURIComponent(idAseg)}`).then(setMarca).catch(() => {});
  }, [idAseg]);

  // Si llega un logo nuevo, se vuelve a intentar mostrarlo
  useEffect(() => setLogoFalla(false), [marca.logo]);

  const correr = async (fn) => {
    setError("");
    setCargando(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  };

  // ── Paso 1: póliza → buscar → (endoso) → continuar
  const buscar = () =>
    correr(async () => {
      const r = await llamar("/pago-en-linea/poliza", { poliza });
      setInfo(r);
      setEndoso("");
      if (r.marca?.nombre) setMarca(r.marca);
    });

  const puedeContinuar =
    info && !info.sin_pendientes && !info.bloqueada && (endoso !== "" || info.pendientes_poliza > 0);

  const irARecibos = () =>
    correr(async () => {
      const r = await llamar("/pago-en-linea/recibos", { poliza: info.poliza, endoso: endoso || null });
      setDatos(r);
      setSeleccionados(1);
      setPaso("recibos");
    });

  // ── Paso 2: recibos (elegir uno elige también los anteriores)
  const alternar = (i) => setSeleccionados((n) => (i < n ? i : i + 1));
  const elegidos = useMemo(() => (datos ? datos.recibos.slice(0, seleccionados) : []), [datos, seleccionados]);
  const total = elegidos.reduce((s, r) => s + r.prima, 0);
  const emailValido = /^\S+@\S+\.\S+$/.test(email);

  const iniciarPago = () =>
    correr(async () => {
      const r = await llamar("/pago-en-linea/checkout", {
        poliza: datos.poliza, endoso: datos.endoso || null, recibos: elegidos.map((x) => x.id), email,
      });
      setPago(r);
      setPaso("pago");
    });

  // ── Paso 4: resultado (consulta hasta que el webhook confirme)
  const irAResultado = (ref) => {
    setRefResultado(ref);
    setLinkInvalido(false);
    setPaso("resultado");
  };

  const consultar = useCallback(async () => {
    try {
      setResultado(await llamar(`/pago-en-linea/resultado/${refResultado}`));
    } catch (e) {
      if (e.status === 404 || e.status === 410) {
        setLinkInvalido(true);
        setError("");
      } else {
        setError(e.message);
      }
    }
  }, [refResultado]);

  const terminado = !!resultado && FINALES.includes(resultado.estatus);

  useEffect(() => {
    if (paso !== "resultado" || !refResultado || linkInvalido || terminado) return undefined;
    consultar();
    const t = setInterval(consultar, 4000);
    return () => clearInterval(t);
  }, [paso, refResultado, linkInvalido, terminado, consultar]);

  const nuevoPago = () => {
    window.history.replaceState({}, "", window.location.pathname + (idAseg ? `?a=${idAseg}` : ""));
    setPaso("buscar"); setInfo(null); setEndoso(""); setDatos(null); setPago(null);
    setResultado(null); setRefResultado(null); setLinkInvalido(false); setError(""); setPoliza("");
  };

  const estado = resultado ? ESTADOS_PAGO[resultado.estatus] || ESTADOS_PAGO.pendiente : null;
  const actual = INDICE_PASO[paso];
  const endososInfo = info?.endosos_info || [];

  return (
    // .pl es su PROPIO contenedor con scroll (position: fixed): no depende del scroll del body/layout de la app
    <div className="pl">
      <style>{CSS}</style>

      {/* ───────── Encabezado: logo de la aseguradora ───────── */}
      <header className="pl-top">
        <div className="pl-marca">
          {marca.logo && !logoFalla ? (
            <img src={marca.logo} alt={marca.nombre || "Aseguradora"} className="pl-logo" onError={() => setLogoFalla(true)} />
          ) : (
            <span className="pl-nombre">{marca.nombre || "Pago de póliza"}</span>
          )}
          <span className="pl-opera">Servicio operado con <strong>BalamCore</strong></span>
        </div>

        {(marca.telefono || marca.correo) && (
          <div className="pl-contacto">
            <span className="pl-contacto-t">¿Necesita ayuda?</span>
            <div className="pl-contacto-l">
              {marca.telefono && <a href={`tel:${marca.telefono}`}><IcTel size={15} /> {marca.telefono}</a>}
              {marca.correo && <a href={`mailto:${marca.correo}`}><IcMail size={15} /> {marca.correo}</a>}
            </div>
          </div>
        )}
      </header>

      {/* ───────── Hero + pasos ───────── */}
      <section className="pl-hero">
        <div className="pl-hero-in">
          <div className="pl-hero-txt">
            <h1>Pago en línea</h1>
            <p>Pague los recibos de su póliza de forma rápida y segura.</p>
          </div>
          <span className="pl-seguro"><IcLock size={15} /> Conexión segura</span>
        </div>

        <ol className="pl-pasos">
          {PASOS.map((t, i) => (
            <li key={t} className={i < actual ? "hecho" : i === actual ? "activo" : ""}>
              <span>{i < actual ? <IcCheck size={14} /> : i + 1}</span>
              <em>{t}</em>
            </li>
          ))}
        </ol>
      </section>

      <main className="pl-main">
        {error && (
          <div className="pl-alerta error" role="alert">
            <IcAlerta size={20} />
            <div>{error}</div>
          </div>
        )}

        {/* ───────── Paso 1: póliza y endoso ───────── */}
        {paso === "buscar" && (
          <section className="pl-tarjeta">
            <h2>Consulte su póliza</h2>
            <p className="pl-gris">Escriba el número de su póliza tal como aparece en su carátula o en el correo de cobranza.</p>

            <div className="pl-fila">
              <div className="pl-campo">
                <label htmlFor="poliza">Número de póliza</label>
                <input
                  id="poliza" placeholder="Ej. H-2026-001-000123" value={poliza} autoComplete="off"
                  onChange={(e) => { setPoliza(e.target.value); setInfo(null); setEndoso(""); setError(""); }}
                  onKeyDown={(e) => e.key === "Enter" && !info && poliza.trim() && buscar()}
                />
              </div>

              <div className="pl-campo">
                <label htmlFor="endoso">Endoso <small>(opcional)</small></label>
                {endososInfo.length > 0 ? (
                  <select id="endoso" value={endoso} onChange={(e) => setEndoso(e.target.value)}>
                    <option value="">
                      {info.pendientes_poliza > 0 ? "Pagar la póliza (sin endoso)" : "Seleccione un endoso"}
                    </option>
                    {endososInfo.map((e) => (
                      <option key={e.numero_endoso} value={e.numero_endoso} disabled={e.estado !== "por_pagar"}>
                        {e.numero_endoso}{e.descripcion ? ` · ${e.descripcion}` : ""}
                        {e.estado !== "por_pagar" ? ` (${ESTADO_ENDOSO[e.estado]?.texto || "Sin cargo adicional"})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="endoso" disabled
                    placeholder={info ? "Esta póliza no tiene endosos" : "Se habilita al buscar la póliza"}
                  />
                )}
              </div>
            </div>

            {/* Resumen de la póliza encontrada */}
            {info && !info.bloqueada && !info.sin_pendientes && (
              <div className="pl-encontrada">
                <IcCheck size={18} />
                <div>
                  Póliza <strong>{info.poliza}</strong> · {RAMOS[info.ramo] || info.ramo}
                  {info.asegurado && <> · Asegurado: <strong>{info.asegurado}</strong></>}
                </div>
              </div>
            )}

            {info?.bloqueada && (
              <div className="pl-alerta aviso"><IcAlerta size={20} /><div>{info.mensaje}</div></div>
            )}
            {info?.sin_pendientes && (
              <div className="pl-alerta ok">
                <IcCheck size={20} />
                <div>La póliza <strong>{info.poliza}</strong> ({info.asegurado}) está al corriente: no tiene recibos pendientes de pago.</div>
              </div>
            )}
            {info && !info.bloqueada && info.estado.vencidos > 0 && (
              <div className="pl-alerta aviso">
                <IcAlerta size={20} />
                <div>
                  Tiene {info.estado.vencidos} recibo(s) vencido(s) por <strong>{dinero(info.estado.total_vencido)}</strong>.
                  {info.estado.politica_activa && info.estado.limite_gracia &&
                    ` Para que su póliza siga surtiendo efectos, páguelos a más tardar el ${fecha(info.estado.limite_gracia)}.`}
                </div>
              </div>
            )}

            <div className="pl-centro">
              {!info ? (
                <button className="pl-btn" disabled={!poliza.trim() || cargando} onClick={buscar}>
                  {cargando ? "Buscando…" : "Buscar póliza"}
                </button>
              ) : (
                <button className="pl-btn" disabled={!puedeContinuar || cargando} onClick={irARecibos}>
                  {cargando ? "Cargando…" : "Continuar"}
                </button>
              )}
            </div>
          </section>
        )}

        {/* ───────── Paso 2: recibos pendientes de pago ───────── */}
        {paso === "recibos" && datos && (
          <section className="pl-tarjeta">
            <div className="pl-resumen">
              <div><span>Póliza</span><strong>{datos.poliza}</strong></div>
              <div><span>Endoso</span><strong>{datos.endoso || "—"}</strong></div>
              <div><span>Ramo</span><strong>{RAMOS[datos.ramo] || datos.ramo}</strong></div>
            </div>

            <div className="pl-titulo-fila">
              <div>
                <h2>Recibos pendientes de pago</h2>
                <p className="pl-gris">
                  Elija uno o varios recibos. Se pagan en orden, empezando por el más antiguo.
                </p>
              </div>
              <div className="pl-atajos">
                <button type="button" onClick={() => setSeleccionados(datos.recibos.length)}>Seleccionar todos</button>
                <button type="button" onClick={() => setSeleccionados(1)}>Solo el primero</button>
              </div>
            </div>

            {datos.estado.vencidos > 0 && (
              <div className="pl-alerta aviso">
                <IcAlerta size={20} />
                <div>
                  Hay {datos.estado.vencidos} recibo(s) vencido(s) ({datos.estado.dias_atraso} días del más antiguo).
                  No se cobran multas ni intereses, pero la falta de pago puede dejar sin efectos su póliza.
                  {datos.estado.politica_activa && datos.estado.limite_gracia &&
                    ` Fecha límite: ${fecha(datos.estado.limite_gracia)}.`}
                </div>
              </div>
            )}

            <div className="pl-tabla-caja">
              <table className="pl-tabla">
                <thead>
                  <tr>
                    <th style={{ width: 44 }}></th>
                    <th>Recibo</th>
                    <th className="pl-oculta-sm">Periodo</th>
                    <th>Fecha límite</th>
                    <th className="der">Importe</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.recibos.map((r, i) => (
                    <tr key={r.id} className={i < seleccionados ? "sel" : ""} onClick={() => alternar(i)}>
                      <td>
                        <input type="checkbox" checked={i < seleccionados} onChange={() => alternar(i)} onClick={(e) => e.stopPropagation()} aria-label={`Recibo ${r.numero_recibo}`} />
                      </td>
                      <td className="pl-recibo">{r.numero_recibo}</td>
                      <td className="pl-oculta-sm">{fecha(r.periodo_desde)} al {fecha(r.periodo_hasta)}</td>
                      <td>
                        {fecha(r.fecha_vencimiento)}
                        {r.vencido && <span className="pl-etiqueta">Vencido · {r.dias_atraso} d</span>}
                      </td>
                      <td className="der pl-importe">{dinero(r.prima)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pl-gris pl-actualizado"><IcReloj size={14} /> Actualizado el {datos.actualizado}</div>

            <div className="pl-fila" style={{ marginTop: 18 }}>
              <div className="pl-campo">
                <label htmlFor="email">Correo para su comprobante</label>
                <input id="email" type="email" placeholder="correo@ejemplo.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>

            {/* Barra de total: se queda pegada abajo mientras se recorre la lista */}
            <div className="pl-barra">
              <div className="pl-barra-total">
                <span>Total a pagar · {elegidos.length} recibo{elegidos.length === 1 ? "" : "s"}</span>
                <strong>{dinero(total)}</strong>
              </div>
              <div className="pl-barra-btn">
                <button className="pl-btn sec" onClick={() => { setPaso("buscar"); setError(""); }}>Regresar</button>
                <button className="pl-btn" disabled={cargando || seleccionados === 0 || !emailValido} onClick={iniciarPago}>
                  {cargando ? "Preparando pago…" : "Continuar al pago"}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ───────── Paso 3: formulario de Stripe dentro de la página ───────── */}
        {paso === "pago" && pago && (
          <section className="pl-tarjeta">
            <div className="pl-resumen">
              <div><span>Póliza</span><strong>{datos.poliza}</strong></div>
              <div><span>Recibos</span><strong>{elegidos.length}</strong></div>
              <div><span>Total a pagar</span><strong>{dinero(pago.total)}</strong></div>
            </div>

            <h2><IcLock size={22} /> Pago seguro con tarjeta</h2>
            <p className="pl-gris">Sus datos de tarjeta los procesa Stripe; este sitio no los almacena.</p>

            <div className="pl-stripe">
              <EmbeddedCheckoutProvider
                key={pago.referencia}
                stripe={obtenerStripe(pago.stripe_account)}
                options={{ clientSecret: pago.client_secret, onComplete: () => irAResultado(pago.referencia) }}
              >
                <EmbeddedCheckout />
              </EmbeddedCheckoutProvider>
            </div>

            <div className="pl-centro">
              <button className="pl-btn sec" onClick={() => { setPaso("recibos"); setPago(null); }}>Regresar a mis recibos</button>
            </div>
          </section>
        )}

        {/* ───────── Paso 4: resultado ───────── */}
        {paso === "resultado" && (
          <section className="pl-tarjeta">
            {linkInvalido && (
              <div className="pl-estado error" role="alert">
                <div className="pl-estado-ic"><IcX size={34} /></div>
                <h2>Enlace de pago inválido o expirado</h2>
                <p>Este enlace no es válido o ya expiró. Vuelve a la página de pago e ingresa el número de tu póliza, o solicita un nuevo enlace a tu aseguradora.</p>
              </div>
            )}
            {!resultado && !error && !linkInvalido && (
              <div className="pl-consultando"><div className="pl-spin" /><p className="pl-gris">Consultando su pago…</p></div>
            )}

            {resultado && estado && (
              <>
                <div className={`pl-estado ${estado.clase}`}>
                  <div className="pl-estado-ic">
                    {estado.clase === "ok" ? <IcCheck size={34} /> : estado.clase === "error" ? <IcX size={34} /> : <IcReloj size={34} />}
                  </div>
                  <h2>{estado.titulo}</h2>
                  <p>{estado.texto}</p>
                </div>

                <p className="pl-gris" style={{ textAlign: "center" }}>
                  Póliza <strong>{resultado.poliza}</strong> · Referencia <span className="pl-ref">{resultado.referencia}</span>
                </p>

                <div className="pl-tabla-caja">
                  <table className="pl-tabla pl-tabla-res">
                    <tbody>
                      {resultado.recibos.map((r) => (
                        <tr key={r.numero_recibo}><td className="pl-recibo">{r.numero_recibo}</td><td className="der pl-importe">{dinero(r.total)}</td></tr>
                      ))}
                      <tr className="pl-fila-total"><td>Total</td><td className="der">{dinero(resultado.monto)}</td></tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="pl-centro">
              <button className="pl-btn" onClick={nuevoPago}>Realizar otro pago</button>
            </div>
          </section>
        )}
      </main>

      <footer className="pl-pie">
        <span>
          Servicio de cobranza en línea{marca.nombre ? ` de ${marca.nombre}` : ""}, operado con BalamCore,
          plataforma de gestión para aseguradoras.
        </span>
        <span>Aviso de privacidad · © {new Date().getFullYear()} {marca.nombre || "BalamCore"}. Todos los derechos reservados.</span>
      </footer>
    </div>
  );
}

/* Paleta BalamCore: jade #0F4C3A / #14563F · dorado #C9A24D · crema #F1EFE8 */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Montserrat:wght@600;700;800&display=swap');

.pl{--jade:#0F4C3A;--jade2:#14563F;--jade-d:#0A3A2C;--oro:#C9A24D;--oro-d:#a8832f;--crema:#F1EFE8;--txt:#1c2b25;--gris:#5f6f68;--linea:#e3e8e4;
  zoom:.9;position:fixed;inset:0;z-index:9999;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;
  display:flex;flex-direction:column;font-family:Inter,"Segoe UI",Arial,sans-serif;color:var(--txt);
  background:linear-gradient(180deg,var(--crema) 0%,#e9e6dc 100%)}
.pl *{box-sizing:border-box}
.pl>*{flex-shrink:0}
.pl a{color:inherit;text-decoration:none}

/* Encabezado */
.pl-top{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;padding:14px 40px;background:#fff;border-bottom:1px solid var(--linea)}
.pl-marca{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.pl-logo{max-height:52px;max-width:200px;object-fit:contain;display:block}
.pl-nombre{font:800 22px Montserrat,Inter,sans-serif;color:var(--jade)}
.pl-opera{font-size:12px;color:var(--gris);padding-left:14px;border-left:2px solid var(--oro)}
.pl-opera strong{color:var(--jade)}
.pl-contacto{display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.pl-contacto-t{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--gris);font-weight:600}
.pl-contacto-l{display:flex;gap:18px;flex-wrap:wrap;justify-content:flex-end;font-size:14px;font-weight:600;color:var(--jade)}
.pl-contacto-l a{display:inline-flex;align-items:center;gap:6px}
.pl-contacto-l a:hover{color:var(--oro-d)}

/* Hero */
.pl-hero{background:linear-gradient(135deg,var(--jade) 0%,var(--jade2) 100%);color:var(--crema);padding:30px 40px 70px;border-bottom:4px solid var(--oro)}
.pl-hero-in{max-width:960px;margin:0 auto;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap}
.pl-hero h1{margin:0 0 6px;font:800 32px Montserrat,Inter,sans-serif;letter-spacing:-.01em}
.pl-hero p{margin:0;opacity:.85;font-size:15px}
.pl-seguro{display:inline-flex;align-items:center;gap:7px;background:rgba(241,239,232,.12);border:1px solid rgba(201,162,77,.55);color:var(--crema);border-radius:999px;padding:7px 14px;font-size:13px;font-weight:600}
.pl-pasos{max-width:960px;margin:26px auto 0;padding:0;list-style:none;display:flex;gap:8px}
.pl-pasos li{flex:1;display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600;opacity:.55;position:relative}
.pl-pasos li::after{content:"";flex:1;height:2px;background:rgba(241,239,232,.25);border-radius:2px;margin-left:4px}
.pl-pasos li:last-child::after{display:none}
.pl-pasos li span{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;border:2px solid rgba(241,239,232,.5);font-size:13px;flex-shrink:0}
.pl-pasos li em{font-style:normal;white-space:nowrap}
.pl-pasos li.activo{opacity:1}
.pl-pasos li.activo span{background:var(--oro);border-color:var(--oro);color:var(--jade-d)}
.pl-pasos li.hecho{opacity:1}
.pl-pasos li.hecho span{background:var(--crema);border-color:var(--crema);color:var(--jade)}
.pl-pasos li.hecho::after{background:var(--oro)}

/* Contenido */
.pl-main{flex:1 0 auto;width:100%;max-width:960px;margin:-44px auto 0;padding:0 20px 44px;position:relative}
.pl-tarjeta{background:#fff;border-radius:16px;padding:30px;box-shadow:0 10px 40px rgba(10,58,44,.14);border:1px solid rgba(15,76,58,.06)}
.pl h2{font:700 22px Montserrat,Inter,sans-serif;color:var(--jade);margin:0 0 6px;display:flex;align-items:center;gap:8px}
.pl h3{font:700 14px Montserrat,Inter,sans-serif;color:var(--jade);margin:0 0 10px;text-transform:uppercase;letter-spacing:.05em}
.pl-gris{color:var(--gris);font-size:14px;line-height:1.55;margin:0 0 4px}
.pl-fila{display:flex;gap:24px;flex-wrap:wrap;margin-top:18px}
.pl-campo{flex:1;min-width:240px}
.pl-campo label{display:block;font-weight:600;font-size:14px;color:var(--jade);margin-bottom:8px}
.pl-campo label small{font-weight:400;color:var(--gris)}
.pl-campo input,.pl-campo select{width:100%;padding:13px 14px;border:1.5px solid #cfd8d3;border-radius:10px;font:500 15px Inter,sans-serif;background:#fff;color:var(--txt);transition:border-color .15s,box-shadow .15s}
.pl-campo input::placeholder{color:#9aa8a1}
.pl-campo input:focus,.pl-campo select:focus{outline:0;border-color:var(--oro);box-shadow:0 0 0 4px rgba(201,162,77,.2)}
.pl-campo input:disabled{background:#f1f4f2;color:#8a9892;cursor:not-allowed}

/* Botones */
.pl-centro{display:flex;gap:12px;justify-content:center;margin:26px 0 2px;flex-wrap:wrap}
.pl-btn{background:var(--jade);color:#fff;border:2px solid var(--jade);border-radius:999px;padding:13px 36px;font:700 15px Inter,sans-serif;cursor:pointer;transition:background .15s,transform .1s,box-shadow .15s;box-shadow:0 4px 14px rgba(15,76,58,.25)}
.pl-btn:hover:not(:disabled){background:var(--jade-d);transform:translateY(-1px)}
.pl-btn.sec{background:#fff;color:var(--jade);box-shadow:none}
.pl-btn.sec:hover:not(:disabled){background:var(--crema)}
.pl-btn:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}

/* Póliza encontrada / endosos */
.pl-encontrada{display:flex;align-items:center;gap:10px;margin-top:18px;padding:12px 14px;background:#eaf4ee;border:1px solid #cfe5d8;border-radius:10px;color:var(--jade);font-size:14px}
.pl-encontrada svg{flex-shrink:0}

/* Resumen */
.pl-resumen{display:flex;flex-wrap:wrap;background:linear-gradient(135deg,var(--jade),var(--jade2));color:#fff;border-radius:12px;overflow:hidden;margin-bottom:22px}
.pl-resumen div{flex:1;min-width:150px;padding:14px 20px;display:flex;flex-direction:column;gap:3px;border-right:1px solid rgba(255,255,255,.16)}
.pl-resumen div:last-child{border-right:0}
.pl-resumen span{font-size:11px;opacity:.75;text-transform:uppercase;letter-spacing:.08em;color:var(--oro);font-weight:700}
.pl-resumen strong{font-size:16px;font-weight:700;word-break:break-all}

.pl-titulo-fila{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
.pl-atajos{display:flex;gap:8px}
.pl-atajos button{background:transparent;border:1.5px solid #cfd8d3;color:var(--jade);border-radius:999px;padding:6px 14px;font:600 12.5px Inter,sans-serif;cursor:pointer}
.pl-atajos button:hover{border-color:var(--oro);background:#fbf7ec}

/* Tabla de recibos */
.pl-tabla-caja{overflow-x:auto;margin-top:14px;border:1px solid var(--linea);border-radius:12px}
.pl-tabla{width:100%;border-collapse:collapse;font-size:14.5px}
.pl-tabla th{background:#f3f1ea;color:var(--jade);text-align:left;padding:12px 14px;font-size:11.5px;text-transform:uppercase;letter-spacing:.07em;font-weight:700;border-bottom:1px solid var(--linea)}
.pl-tabla td{padding:13px 14px;border-bottom:1px solid #eef1ef;vertical-align:middle}
.pl-tabla tbody tr:last-child td{border-bottom:0}
.pl-tabla tbody tr{cursor:pointer;transition:background .12s}
.pl-tabla tbody tr:hover{background:#faf9f5}
.pl-tabla tr.sel td{background:#f1f7f3}
.pl-tabla tr.sel td:first-child{box-shadow:inset 3px 0 0 var(--oro)}
.pl-tabla .der{text-align:right;white-space:nowrap}
.pl-tabla input[type=checkbox]{width:18px;height:18px;accent-color:var(--jade);cursor:pointer}
.pl-recibo{font-weight:600;color:var(--jade);white-space:nowrap}
.pl-importe{font-weight:700}
.pl-etiqueta{display:inline-block;margin-left:8px;background:#fde8e8;color:#b42318;border-radius:999px;padding:2px 9px;font-size:11.5px;font-weight:700;white-space:nowrap}
.pl-actualizado{display:flex;align-items:center;gap:6px;margin-top:10px;font-size:12.5px}
.pl-fila-total td{font-weight:800;font-size:16px;color:var(--jade);background:#f3f1ea;cursor:default}

/* Barra de total (pegada abajo) */
.pl-barra{position:sticky;bottom:0;z-index:5;margin:24px -30px -30px;padding:16px 30px;background:rgba(255,255,255,.96);backdrop-filter:blur(6px);
  border-top:1px solid var(--linea);border-radius:0 0 16px 16px;display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;box-shadow:0 -8px 20px rgba(10,58,44,.06)}
.pl-barra-total{display:flex;flex-direction:column}
.pl-barra-total span{font-size:12.5px;color:var(--gris);font-weight:500}
.pl-barra-total strong{font:800 26px Montserrat,Inter,sans-serif;color:var(--jade)}
.pl-barra-btn{display:flex;gap:10px;flex-wrap:wrap}
.pl-barra .pl-btn{padding:12px 28px}

/* Alertas */
.pl-alerta{display:flex;gap:12px;align-items:flex-start;border-radius:10px;padding:13px 15px;margin:16px 0;font-size:14px;line-height:1.55}
.pl-alerta svg{flex-shrink:0;margin-top:1px}
.pl-alerta.error{background:#fde8e8;color:#8a1c1c;border:1px solid #f5c2c2}
.pl-alerta.ok{background:#e4f4ea;color:#14532d;border:1px solid #c5e5d1}
.pl-alerta.aviso{background:#fff6e3;color:#7a4a00;border:1px solid #f1dcae}
.pl-main>.pl-alerta{margin:0 0 16px;box-shadow:0 6px 20px rgba(0,0,0,.08)}

/* Stripe */
.pl-stripe{margin-top:16px;min-height:320px}

/* Resultado */
.pl-estado{text-align:center;padding:8px 0 14px}
.pl-estado h2{justify-content:center;margin-top:12px}
.pl-estado p{margin:0;color:var(--gris);font-size:15px}
.pl-estado-ic{width:68px;height:68px;border-radius:50%;display:grid;place-items:center;margin:0 auto}
.pl-estado.ok .pl-estado-ic{background:#dff3e6;color:#14803c}
.pl-estado.error .pl-estado-ic{background:#fde8e8;color:#b42318}
.pl-estado.info .pl-estado-ic{background:#f3ecd7;color:var(--oro-d)}
.pl-ref{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;background:#f3f1ea;padding:2px 7px;border-radius:6px;word-break:break-all}
.pl-tabla-res{margin:0}
.pl-consultando{text-align:center;padding:30px 0}
.pl-spin{width:34px;height:34px;border:3px solid #e3e8e4;border-top-color:var(--oro);border-radius:50%;margin:0 auto 12px;animation:pl-gira .8s linear infinite}
@keyframes pl-gira{to{transform:rotate(360deg)}}

/* Pie */
.pl-pie{background:var(--jade-d);color:#bcd3c8;font-size:12px;padding:22px 40px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;border-top:3px solid var(--oro);line-height:1.6}

@media (max-width:720px){
  .pl{zoom:1}
  .pl-top,.pl-hero,.pl-pie{padding-left:18px;padding-right:18px}
  .pl-contacto{align-items:flex-start}
  .pl-contacto-l{justify-content:flex-start;gap:12px}
  .pl-hero{padding-bottom:64px}
  .pl-hero h1{font-size:26px}
  .pl-pasos li em{display:none}
  .pl-pasos li.activo em{display:inline}
  .pl-main{padding:0 12px 32px}
  .pl-tarjeta{padding:20px 16px}
  .pl-barra{margin:20px -16px -20px;padding:14px 16px}
  .pl-oculta-sm{display:none}
  .pl-tabla th,.pl-tabla td{padding:11px 8px}
  .pl-barra-btn{width:100%}
  .pl-barra-btn .pl-btn{flex:1;padding:12px 10px}
}
`;
