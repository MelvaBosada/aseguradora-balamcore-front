import { useCallback, useEffect, useMemo, useState } from "react";
import "../../css/Clientes.css";

// Iconos
import RefreshIcon from "@mui/icons-material/Refresh";
import SearchIcon from "@mui/icons-material/Search";
import VisibilityIcon from "@mui/icons-material/Visibility";
import AssignmentIcon from "@mui/icons-material/Assignment";
import DescriptionIcon from "@mui/icons-material/Description";
import FlagIcon from "@mui/icons-material/Flag";
import InfoIcon from "@mui/icons-material/Info";
import TrafficIcon from "@mui/icons-material/Traffic";
import BusinessIcon from "@mui/icons-material/Business";
import BadgeIcon from "@mui/icons-material/Badge";
import CategoryIcon from "@mui/icons-material/Category";
import PersonIcon from "@mui/icons-material/Person";
import StoreIcon from "@mui/icons-material/Store";
import TodayIcon from "@mui/icons-material/Today";
import UpdateIcon from "@mui/icons-material/Update";
import HourglassBottomIcon from "@mui/icons-material/HourglassBottom";
import TimelapseIcon from "@mui/icons-material/Timelapse";

// Componentes
import PrimaryButton from "../../components/PrimaryButton";
import TablaForm from "../../components/TablaForm";
import Paginacion from "../../components/Paginacion";
import ClienteDetalleModal from "../../components/ClienteDetalleModal";
import { api, mensajeError } from "../../services/siniestroApi";

// Tabla: solo lo esencial. El resto va en "Ver detalle"
const columnas = ["Folio", "Tipo", "Etapa", "Semáforo", "Aseguradora", "Última modificación", "Acciones"];
const campos = ["folio", "tipo_mostrar", "etapa", "semaforo", "aseguradora", "modificado_txt"];

const SEMAFORO_COLOR = {
  verde: "#198754",
  amarillo: "#b7791f",
  rojo: "#dc3545",
};

const vacio = (valor) => valor === null || valor === undefined || valor === "";
const texto = (valor) => (vacio(valor) ? "—" : valor);

const sinAcentos = (valor) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const mostrarFecha = (valor, conHora = false) => {
  if (!valor) return "—";
  const fecha = conHora
    ? new Date(valor)
    : (() => {
        const [year, month, day] = String(valor).slice(0, 10).split("-").map(Number);
        return new Date(year, month - 1, day);
      })();
  if (Number.isNaN(fecha.getTime())) return String(valor);
  return conHora
    ? fecha.toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" })
    : fecha.toLocaleDateString("es-MX");
};

const Semaforo = ({ valor }) => {
  if (vacio(valor)) return "—";
  const color = SEMAFORO_COLOR[String(valor).toLowerCase()] || "#6c757d";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, textTransform: "capitalize" }}>
      <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: "50%", background: color }} />
      {valor}
    </span>
  );
};

// Arma los items que pinta ClienteDetalleModal
const itemsDeFolio = (f) => [
  { icon: <AssignmentIcon />, label: "FOLIO", value: texto(f.folio) },
  { icon: <DescriptionIcon />, label: "TIPO", value: texto(f.tipo) },
  { icon: <DescriptionIcon />, label: "TIPO DE TRÁMITE", value: texto(f.tipo_tramite) },
  { icon: <FlagIcon />, label: "ETAPA", value: texto(f.etapa) },
  { icon: <InfoIcon />, label: "ESTADO", value: texto(f.estado) },
  { icon: <TrafficIcon />, label: "SEMÁFORO", value: <Semaforo valor={f.semaforo} /> },
  { icon: <BusinessIcon />, label: "ASEGURADORA", value: texto(f.aseguradora) },
  { icon: <BadgeIcon />, label: "PÓLIZA DE REFERENCIA", value: texto(f.poliza_referencia) },
  { icon: <CategoryIcon />, label: "RAMO", value: texto(f.ramo) },
  { icon: <CategoryIcon />, label: "SUBRAMO", value: texto(f.subramo) },
  { icon: <PersonIcon />, label: "AGENTE", value: texto(f.nombre_agente) },
  { icon: <StoreIcon />, label: "CENTRO EMISOR", value: texto(f.centro_emisor) },
  { icon: <TodayIcon />, label: "FECHA DE ALTA", value: mostrarFecha(f.fecha_alta) },
  { icon: <UpdateIcon />, label: "ÚLTIMA MODIFICACIÓN", value: mostrarFecha(f.fecha_ultima_modificacion, true) },
  { icon: <HourglassBottomIcon />, label: "DÍAS DESDE EL ALTA", value: texto(f.dias_fecha_alta) },
  { icon: <TimelapseIcon />, label: "DÍAS EN LA ETAPA", value: texto(f.dias_etapa_actual) },
];

export default function FoliosGsea() {
  const [folios, setFolios] = useState([]);
  const [consultadoAt, setConsultadoAt] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const [busqueda, setBusqueda] = useState("");
  const [semaforoFiltro, setSemaforoFiltro] = useState("Todos");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(8);

  const [folioDetalle, setFolioDetalle] = useState(null);

  const cargarFolios = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      const response = await api.get("/folios");
      setFolios(response.data.data || []);
      setConsultadoAt(response.data.consultado_at || null);
    } catch (e) {
      setFolios([]);
      setConsultadoAt(null);
      const status = e.response?.status;
      if (status === 403) {
        setError("No tienes el permiso gsea.folios. Solicita a un Administrador que revise los permisos de tu rol.");
      } else if (status === 502 || status === 503) {
        setError(mensajeError(e, `G-SEA no respondió o la integración no está configurada (HTTP ${status}).`));
      } else {
        setError(mensajeError(e, status ? `Error al consultar folios: HTTP ${status}.` : "No hay conexión con BalamCore."));
      }
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargarFolios();
  }, [cargarFolios]);

  // Filtros y búsqueda en el front (G-SEA manda el listado completo)
  const filtrados = useMemo(() => {
    const termino = sinAcentos(busqueda).trim();
    return folios.filter((f) => {
      if (semaforoFiltro !== "Todos" && String(f.semaforo || "").toLowerCase() !== semaforoFiltro) return false;
      if (!termino) return true;
      return [f.folio, f.tipo, f.tipo_tramite, f.etapa, f.estado, f.aseguradora, f.poliza_referencia, f.nombre_agente, f.ramo]
        .some((valor) => sinAcentos(valor).includes(termino));
    });
  }, [folios, busqueda, semaforoFiltro]);

  const totalPages = Math.max(1, Math.ceil(filtrados.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  // Se guarda el folio original en "original" (para el detalle) y se agregan los campos armados para la tabla
  const filas = useMemo(() => {
    const inicio = (currentPage - 1) * itemsPerPage;
    return filtrados.slice(inicio, inicio + itemsPerPage).map((f, i) => ({
      id: `${f.folio ?? "folio"}-${inicio + i}`,
      original: f,
      folio: texto(f.folio),
      tipo_mostrar: texto(f.tipo || f.tipo_tramite),
      etapa: texto(f.etapa),
      semaforo: f.semaforo,
      aseguradora: texto(f.aseguradora),
      modificado_txt: mostrarFecha(f.fecha_ultima_modificacion, true),
    }));
  }, [filtrados, currentPage, itemsPerPage]);

  if (cargando && folios.length === 0 && !error) {
    return (
      <div className="container py-4">
        <div className="text-center py-5" role="status">
          <div className="spinner-border text-success" />
          <p className="mt-2 mb-0">Consultando folios...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-4">
      <h1 className="h2 fw-bold mb-3">Folios de G-SEA</h1>
      <hr className="mt-2 mb-3" />

      <div className="d-flex align-items-end justify-content-between mb-4 gap-3 flex-wrap">
        <div>
          <div className="fw-bold mb-2">Búsqueda</div>
          <div className="search-input-wrapper">
            <SearchIcon className="search-icon" />
            <input
              type="text"
              className="search-custom"
              placeholder="Buscar folio..."
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>

        <div>
          <div className="fw-bold mb-2">Semáforo</div>
          <select
            className="form-select"
            style={{ width: "180px" }}
            value={semaforoFiltro}
            onChange={(e) => {
              setSemaforoFiltro(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="Todos">Todos</option>
            <option value="verde">Verde</option>
            <option value="amarillo">Amarillo</option>
            <option value="rojo">Rojo</option>
          </select>
        </div>

        <div className="d-flex align-items-end gap-3 flex-wrap">
          <div className="text-muted small text-end">
            <div><strong>{filtrados.length}</strong> folio(s)</div>
            {consultadoAt && <div>Actualizado: {mostrarFecha(consultadoAt, true)}</div>}
          </div>
          <PrimaryButton
            text="Actualizar"
            icon={<RefreshIcon />}
            onClick={cargarFolios}
            loading={cargando}
          />
        </div>
      </div>

      {error && <div className="alert alert-danger" role="alert">{error}</div>}

      {!error && filtrados.length === 0 ? (
        <div className="text-center text-muted py-5">
          {folios.length === 0 ? "No hay folios para mostrar." : "Ningún folio coincide con la búsqueda."}
        </div>
      ) : filtrados.length > 0 ? (
        <>
          <div className="mb-4">
            <TablaForm
              columna={columnas}
              data={filas}
              campos={campos}
              renderers={{
                semaforo: (fila) => <Semaforo valor={fila.semaforo} />,
              }}
              acciones={[
                {
                  titulo: "Ver detalle",
                  clase: "tabla-btn-ver",
                  icono: <VisibilityIcon fontSize="small" />,
                  onClick: (fila) => setFolioDetalle(fila.original),
                },
              ]}
            />
          </div>

          <Paginacion
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            itemsPerPage={itemsPerPage}
            onItemsPerPageChange={(n) => {
              setItemsPerPage(n);
              setCurrentPage(1);
            }}
          />
        </>
      ) : null}

      <ClienteDetalleModal
        open={!!folioDetalle}
        onClose={() => setFolioDetalle(null)}
        titulo={folioDetalle ? `Folio ${texto(folioDetalle.folio)}` : ""}
        subtitulo={folioDetalle ? texto(folioDetalle.aseguradora) : ""}
        avatar="F"
        items={folioDetalle ? itemsDeFolio(folioDetalle) : []}
      />
    </div>
  );
}