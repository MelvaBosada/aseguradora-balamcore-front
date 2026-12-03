const CLAVES_PERMISOS = ["permisos", "permissions", "permisos_usuario"];
const CLAVES_USUARIO = ["usuario", "user", "usuario_actual"];

const leer = (claves, defecto) => {
  for (const clave of claves) {
    try {
      const raw = localStorage.getItem(clave);
      if (raw) return JSON.parse(raw);
    } catch {
      /* intenta la siguiente clave */
    }
  }
  return defecto;
};

export const obtenerUsuario = () => leer(CLAVES_USUARIO, {}) || {};

// Normaliza: ["a.b"] o [{name:"a.b"}] o [{clave:"a.b"}] -> ["a.b"]
const listaPermisos = () => {
  const usuario = obtenerUsuario();
  const cruda = leer(CLAVES_PERMISOS, usuario.permisos || []);
  if (!Array.isArray(cruda)) return [];
  return cruda.map((p) => (typeof p === "string" ? p : p?.clave || p?.name || p?.nombre)).filter(Boolean);
};

const esSuperadmin = () => {
  const u = obtenerUsuario();
  return !!(u.es_superadmin || u.rol === "superadmin" || u.rol?.slug === "superadmin");
};

export const tienePermiso = (clave) => esSuperadmin() || listaPermisos().includes(clave);

export const puedeAutorizarNivel = (nivel) => {
  switch (nivel) {
    case "supervisor":
      return tienePermiso("evaluaciones.autorizar") || tienePermiso("evaluaciones.autorizar_alto");
    case "gerente":
      return tienePermiso("evaluaciones.autorizar_alto");
    default:
      return false;
  }
};