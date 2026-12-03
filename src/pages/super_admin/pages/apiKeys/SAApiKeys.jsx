import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import BlockIcon from "@mui/icons-material/Block";
import SATable from "../../components/SATable";
import SAButton from "../../components/SAButton";
import SAModal from "../../components/SAModal";
import SABadge from "../../components/SABadge";
import { API_BASE_URL } from "../../config";
import "./SAApiKeys.css";

const API_URL = `${API_BASE_URL}/api/superadmin/api-keys`;
const ASEGURADORAS_URL = `${API_BASE_URL}/api/aseguradoras`;

const authConfig = () => ({
  headers: {
    Authorization: `Bearer ${localStorage.getItem("token")}`,
    Accept: "application/json",
  },
});

const fecha = (valor) => {
  if (!valor) return "—";
  const parsed = new Date(valor);
  return Number.isNaN(parsed.getTime()) ? String(valor) : parsed.toLocaleString("es-MX");
};

const errorApi = (error, defecto) => {
  if (error.response?.status === 401) {
    localStorage.removeItem("token");
    window.location.href = "/login";
    return "La sesión expiró. Inicia sesión nuevamente.";
  }
  const errors = error.response?.data?.errors;
  return (errors && Object.values(errors).flat().join(" ")) ||
    error.response?.data?.message ||
    (error.response?.status ? `${defecto} (HTTP ${error.response.status}).` : "No hay conexión con el servidor.");
};

const listaDesdeRespuesta = (response) => {
  const body = response.data;
  return Array.isArray(body) ? body : body.data || [];
};

export default function SAApiKeys() {
  const [keys, setKeys] = useState([]);
  const [aseguradoras, setAseguradoras] = useState([]);
  const [loading, setLoading] = useState(true);
  const [aseguradorasLoading, setAseguradorasLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [aseguradorasError, setAseguradorasError] = useState("");
  const [formError, setFormError] = useState("");
  const [modalCrear, setModalCrear] = useState(false);
  const [creando, setCreando] = useState(false);
  const [revocandoId, setRevocandoId] = useState(null);
  const [keyCreada, setKeyCreada] = useState("");
  const [copiada, setCopiada] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [form, setForm] = useState({ nombre: "", listados: [], id_aseguradora: "", dias: "" });

  const cargarKeys = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const { data } = await axios.get(API_URL, authConfig());
      setKeys(data.data || []);
    } catch (error) {
      setErrorMsg(errorApi(error, "No se pudieron cargar las API keys"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarKeys();
  }, [cargarKeys]);

  const cargarAseguradoras = async () => {
    if (aseguradoras.length || aseguradorasLoading) return;
    setAseguradorasLoading(true);
    setAseguradorasError("");
    try {
      const response = await axios.get(ASEGURADORAS_URL, authConfig());
      setAseguradoras(listaDesdeRespuesta(response));
    } catch (error) {
      setAseguradorasError(errorApi(error, "No se pudieron cargar las aseguradoras"));
    } finally {
      setAseguradorasLoading(false);
    }
  };

  const aseguradorasPorId = useMemo(
    () => new Map(aseguradoras.map((aseguradora) => [String(aseguradora.id), aseguradora.nombre])),
    [aseguradoras]
  );

  const abrirCrear = () => {
    setForm({ nombre: "", listados: [], id_aseguradora: "", dias: "" });
    setFormError("");
    setModalCrear(true);
  };

  const cambiarListado = (listado) => {
    setForm((actual) => {
      const listados = actual.listados.includes(listado)
        ? actual.listados.filter((item) => item !== listado)
        : [...actual.listados, listado];
      return {
        ...actual,
        listados,
        id_aseguradora: listados.includes("polizas") ? actual.id_aseguradora : "",
      };
    });
    if (listado === "polizas" && !form.listados.includes("polizas")) cargarAseguradoras();
  };

  const crearKey = async (event) => {
    event.preventDefault();
    setFormError("");
    if (!form.listados.length) {
      setFormError("Selecciona al menos un listado permitido.");
      return;
    }
    if (form.listados.includes("polizas") && !form.id_aseguradora) {
      setFormError("Selecciona la aseguradora autorizada para consultar pólizas.");
      return;
    }

    const payload = {
      nombre: form.nombre.trim(),
      listados: form.listados,
      ...(form.listados.includes("polizas") ? { id_aseguradora: Number(form.id_aseguradora) } : {}),
      ...(form.dias ? { dias: Number(form.dias) } : {}),
    };

    setCreando(true);
    try {
      const { data } = await axios.post(API_URL, payload, {
        ...authConfig(),
        headers: { ...authConfig().headers, "Content-Type": "application/json" },
      });
      if (!data.api_key) {
        setFormError("La key se creó, pero el servidor no devolvió el valor para copiar. Contacta al administrador del backend.");
        await cargarKeys();
        return;
      }
      setModalCrear(false);
      setKeyCreada(data.api_key);
      setCopiada(false);
      setCopyError("");
      await cargarKeys();
    } catch (error) {
      setFormError(errorApi(error, "No se pudo crear la API key"));
    } finally {
      setCreando(false);
    }
  };

  const revocarKey = async (key) => {
    if (!window.confirm(`¿Revocar permanentemente la API key "${key.nombre}" (${key.prefijo})? Esta acción no se puede deshacer.`)) return;
    setRevocandoId(key.id);
    setErrorMsg("");
    try {
      await axios.patch(`${API_URL}/${key.id}/revocar`, {}, authConfig());
      await cargarKeys();
    } catch (error) {
      setErrorMsg(errorApi(error, "No se pudo revocar la API key"));
    } finally {
      setRevocandoId(null);
    }
  };

  const cerrarKeyCreada = () => {
    setKeyCreada("");
    setCopiada(false);
    setCopyError("");
  };

  const copiarKey = async () => {
    try {
      await navigator.clipboard.writeText(keyCreada);
      setCopiada(true);
      setCopyError("");
    } catch {
      setCopyError("No se pudo copiar automáticamente. Selecciona y copia la key manualmente.");
    }
  };

  const filas = keys.map((key) => ({
    ...key,
    listados_celda: (key.listados || []).map((item) => item === "polizas" ? "Pólizas" : "Planes").join(", "),
    aseguradora_celda: key.id_aseguradora
      ? aseguradorasPorId.get(String(key.id_aseguradora)) || `ID ${key.id_aseguradora}`
      : "Todas / no aplica",
    estatus_celda: <SABadge variant={key.activa ? "success" : "neutral"}>{key.activa ? "Activa" : "Revocada"}</SABadge>,
    expiracion_celda: fecha(key.expira_en),
    uso_celda: fecha(key.ultimo_uso),
  }));

  return (
    <div className="sa-page sa-api-keys">
      <div className="sa-page__header">
        <div>
          <h1 className="sa-page__title">API keys externas</h1>
          <span className="sa-page__sub">Administra el acceso de sistemas externos a BalamCore.</span>
        </div>
        <SAButton variant="accent" onClick={abrirCrear}>+ Crear API key</SAButton>
      </div>

      {errorMsg && <div className="sa-modal-error sa-api-keys__error" role="alert">{errorMsg}</div>}

      <div className="sa-card sa-card--table">
        {loading ? (
          <div className="sa-loading"><div className="sa-spinner" />Cargando API keys...</div>
        ) : (
          <SATable
            columnas={["Equipo", "Prefijo", "Listados", "Aseguradora", "Estado", "Expira", "Último uso"]}
            campos={["nombre", "prefijo", "listados_celda", "aseguradora_celda", "estatus_celda", "expiracion_celda", "uso_celda"]}
            data={filas}
            acciones={[
              {
                icono: <BlockIcon fontSize="small" />,
                titulo: "Revocar API key",
                clase: "sa-table-btn--danger",
                disabled: (key) => !key.activa || revocandoId === key.id,
                onClick: revocarKey,
              },
            ]}
            emptyText="No hay API keys registradas."
          />
        )}
      </div>

      <SAModal open={modalCrear} onClose={() => !creando && setModalCrear(false)} title="Crear API key" size="md">
        <form onSubmit={crearKey}>
          <div className="sa-form-grid">
            <div className="sa-field sa-field--span2">
              <label htmlFor="api-key-nombre">Nombre del sistema</label>
              <input
                id="api-key-nombre"
                value={form.nombre}
                onChange={(event) => setForm((actual) => ({ ...actual, nombre: event.target.value }))}
                maxLength={100}
                required
              />
            </div>

            <fieldset className="sa-field sa-field--span2 sa-api-keys__fieldset">
              <legend>Listados permitidos</legend>
              {["planes", "polizas"].map((listado) => (
                <label key={listado} className="sa-api-keys__check">
                  <input
                    type="checkbox"
                    checked={form.listados.includes(listado)}
                    onChange={() => cambiarListado(listado)}
                  />
                  {listado === "planes" ? "Planes" : "Pólizas"}
                </label>
              ))}
            </fieldset>

            {form.listados.includes("polizas") && (
              <div className="sa-field sa-field--span2">
                <label htmlFor="api-key-aseguradora">Aseguradora autorizada</label>
                <select
                  id="api-key-aseguradora"
                  value={form.id_aseguradora}
                  onChange={(event) => setForm((actual) => ({ ...actual, id_aseguradora: event.target.value }))}
                  required
                  disabled={aseguradorasLoading || Boolean(aseguradorasError)}
                >
                  <option value="">{aseguradorasLoading ? "Cargando..." : "Selecciona una aseguradora"}</option>
                  {aseguradoras.map((aseguradora) => (
                    <option key={aseguradora.id} value={aseguradora.id}>{aseguradora.nombre}</option>
                  ))}
                </select>
                {aseguradorasError && <span className="sa-field-error">{aseguradorasError}</span>}
              </div>
            )}

            <div className="sa-field sa-field--span2">
              <label htmlFor="api-key-dias">Vigencia en días (opcional)</label>
              <input
                id="api-key-dias"
                type="number"
                min="1"
                step="1"
                value={form.dias}
                onChange={(event) => setForm((actual) => ({ ...actual, dias: event.target.value }))}
              />
            </div>
          </div>

          {formError && <div className="sa-modal-error sa-api-keys__error" role="alert">{formError}</div>}

          <div className="sa-form-actions">
            <SAButton variant="outline" onClick={() => setModalCrear(false)} disabled={creando}>Cancelar</SAButton>
            <SAButton variant="accent" type="submit" disabled={creando}>
              {creando ? "Creando..." : "Crear key"}
            </SAButton>
          </div>
        </form>
      </SAModal>

      <SAModal open={Boolean(keyCreada)} onClose={cerrarKeyCreada} title="API key creada" size="md">
        <div className="sa-api-keys__secret">
          <p>Guarda esta key ahora. Por seguridad, solo se mostrará esta vez y no podremos recuperarla.</p>
          <input aria-label="API key creada" readOnly value={keyCreada} onFocus={(event) => event.target.select()} />
          {copyError && <p className="sa-api-keys__copy-error" role="alert">{copyError}</p>}
          {copiada && <p className="sa-api-keys__copy-success" role="status">Key copiada al portapapeles.</p>}
          <div className="sa-form-actions">
            <SAButton variant="outline" onClick={copiarKey}><ContentCopyIcon fontSize="small" /> Copiar</SAButton>
            <SAButton variant="accent" onClick={cerrarKeyCreada}>Ya la guardé</SAButton>
          </div>
        </div>
      </SAModal>
    </div>
  );
}
