import axios from "axios";

const API_BASE = import.meta.env.VITE_API_URL || "";

// Acciones posibles: { tipo: "ruta", label, ruta } | { tipo: "tour", label } | { tipo: "whatsapp", label }
export const BIENVENIDA =
  "¡Hola! Soy el asistente de BalamCore ¿En qué te puedo ayudar? Elige una opción o escríbeme tu duda.";

const ACCION_WHATSAPP = { tipo: "whatsapp", label: "Hablar con soporte por WhatsApp" };

export const FAQS = [
  {
    id: "plan",
    pregunta: "Cambiar o ver mi plan",
    keywords: ["plan", "suscripcion", "membresia", "cambiar plan", "upgrade", "vencido", "vencida", "prueba", "renovar plan"],
    respuesta:
      "Puedes ver tu plan, los días restantes y cambiarlo desde la sección de suscripción. Si tu plan venció, ahí mismo lo puedes renovar. Solo el administrador puede hacer cambios.",
    acciones: [{ tipo: "ruta", label: "Administrar mi suscripción", ruta: "/admin/mi-plan" }],
  },
  {
    id: "pago",
    pregunta: "Método de pago",
    keywords: ["pago", "tarjeta", "cobro", "cobraron", "metodo de pago", "cargo", "renovacion automatica"],
    respuesta:
      "Desde Método de pago puedes agregar o cambiar la tarjeta con la que se cobra tu suscripción y activar la renovación automática.",
    acciones: [{ tipo: "ruta", label: "Ir a método de pago", ruta: "/admin/metodo-pago" }],
  },
  {
    id: "facturacion",
    pregunta: "Facturación e historial",
    keywords: ["factura", "facturacion", "historial", "recibo", "comprobante", "cfdi"],
    respuesta:
      "En Historial y facturación ves tus pagos y puedes descargar el comprobante en PDF. La factura que se genera es de ejemplo y no tiene validez fiscal.",
    acciones: [{ tipo: "ruta", label: "Ver historial", ruta: "/admin/historial-pagos" }],
  },
  {
    id: "perfil",
    pregunta: "Editar mi perfil",
    keywords: ["perfil", "contrasena", "password", "mis datos", "cambiar correo"],
    respuesta:
      "Puedes actualizar tus datos y cambiar tu contraseña desde Mi perfil.",
    acciones: [{ tipo: "ruta", label: "Ir a mi perfil", ruta: "/admin/perfil" }],
  },
  {
    id: "guia",
    pregunta: "Guía de uso",
    keywords: ["guia", "tutorial", "tour", "como uso", "como funciona", "empezar", "no entiendo"],
    respuesta:
      "Te puedo dar un recorrido rápido por la plataforma para que conozcas cada sección.",
    acciones: [{ tipo: "tour", label: "Iniciar guía de uso" }],
  },
  {
    id: "cliente",
    pregunta: "Registrar un cliente",
    keywords: ["cliente", "clientes", "registrar cliente", "agregar cliente", "nuevo cliente"],
    respuesta:
      "Entra a Catálogos > Clientes, pulsa la opción de agregar, llena los datos obligatorios (nombre, CURP, RFC, contacto y domicilio) y pulsa \"Agregar cliente\".",
    acciones: [{ tipo: "ruta", label: "Ir a Clientes", ruta: "/admin/clientes" }],
  },
  {
    id: "poliza",
    pregunta: "Dar de alta una póliza",
    keywords: ["poliza", "polizas", "endoso", "nueva poliza", "cancelar poliza", "ramo"],
    respuesta:
      "Entra a Operaciones > Pólizas y pulsa \"Nueva póliza\". Escribe el RFC del cliente, elige el ramo, captura vigencia y primas, selecciona bienes y coberturas, y pulsa \"Agregar póliza\".",
    acciones: [{ tipo: "ruta", label: "Ir a Pólizas", ruta: "/admin/polizas" }],
  },
  {
    id: "siniestro",
    pregunta: "Registrar un siniestro",
    keywords: ["siniestro", "siniestros", "accidente", "reportar siniestro", "nuevo siniestro", "expediente"],
    respuesta:
      "Primero debe existir un reporte (Reportes y Avisos > Reportes). Luego entra a Operaciones > Siniestros, pulsa \"Nuevo siniestro\", elige la póliza y el reporte, y pulsa \"Agregar siniestro\". Requiere el permiso de siniestros.",
    acciones: [{ tipo: "ruta", label: "Ir a Siniestros", ruta: "/admin/siniestros" }],
  },
];

export const RESPUESTA_HUMANO = {
  texto: "Va, te paso con una persona del equipo de soporte por WhatsApp",
  acciones: [ACCION_WHATSAPP],
};

// Sin coincidencia en las FAQs (pregunta fuera de lo que sé de BalamCore)
export const RESPUESTA_SIN_MATCH = {
  texto:
    "No encontré eso dentro de lo que sé de BalamCore. Puede que tu pregunta no sea sobre la plataforma. Prueba reformulándola con otras palabras, elige una opción de arriba o habla con una persona.",
  acciones: [ACCION_WHATSAPP],
};

// El asistente con IA no respondió (servidor o conexión)
export const RESPUESTA_NO_DISPONIBLE = {
  texto:
    "El asistente no está disponible en este momento. Puedes elegir una de las opciones de arriba o hablar con una persona de soporte.",
  acciones: [ACCION_WHATSAPP],
};

const PALABRAS_HUMANO = ["humano", "persona", "agente", "asesor", "whatsapp", "soporte", "hablar con alguien"];

const normalizar = (t) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

// Respuesta local por keywords. Regresa null si no hay coincidencia.
const buscarLocal = (mensaje) => {
  const texto = normalizar(mensaje);

  if (PALABRAS_HUMANO.some((p) => texto.includes(p))) return RESPUESTA_HUMANO;

  let mejor = null;
  let mejorPuntaje = 0;

  FAQS.forEach((faq) => {
    const puntaje = faq.keywords.filter((k) => texto.includes(normalizar(k))).length;
    if (puntaje > mejorPuntaje) {
      mejorPuntaje = puntaje;
      mejor = faq;
    }
  });

  return mejor ? { texto: mejor.respuesta, acciones: mejor.acciones } : null;
};

const obtenerRespuestaLocal = (mensaje) => buscarLocal(mensaje) || RESPUESTA_SIN_MATCH;

// Marcadores que puede devolver la IA -> botones
const MARCADORES = {
  WHATSAPP: ACCION_WHATSAPP,
  PLAN: { tipo: "ruta", label: "Administrar mi suscripción", ruta: "/admin/mi-plan" },
  PAGO: { tipo: "ruta", label: "Ir a método de pago", ruta: "/admin/metodo-pago" },
  HISTORIAL: { tipo: "ruta", label: "Ver historial", ruta: "/admin/historial-pagos" },
  PERFIL: { tipo: "ruta", label: "Ir a mi perfil", ruta: "/admin/perfil" },
  GUIA: { tipo: "tour", label: "Iniciar guía de uso" },
};

const parsearRespuestaIA = (raw) => {
  const acciones = [];
  const texto = raw
    .replace(/\[\[([A-Z]+)\]\]/g, (_, k) => {
      const accion = MARCADORES[k];
      if (accion && !acciones.some((a) => a.label === accion.label)) acciones.push(accion);
      return "";
    })
    .trim();
  return { texto, acciones };
};

// Regresa siempre { texto, acciones }. Nunca lanza error.
// historial = [{ rol: "user" | "assistant", texto }]
export const obtenerRespuesta = async (mensaje, historial = [], { local = false } = {}) => {
  if (local) return obtenerRespuestaLocal(mensaje);

  try {
    const { data } = await axios.post(`${API_BASE}/soporte/chat`, { mensaje, historial });
    const parsed = parsearRespuestaIA(data?.respuesta || "");
    if (parsed.texto) return parsed;
    // La IA regresó vacío: intenta con las FAQs
    return buscarLocal(mensaje) || RESPUESTA_NO_DISPONIBLE;
  } catch (err) {
    console.error("Soporte IA falló:", err.response?.status, err.response?.data || err.message);

    if (err.response?.status === 429) {
      return {
        texto: err.response.data?.message || "Llegaste al límite de mensajes por hoy.",
        acciones: [ACCION_WHATSAPP],
      };
    }
    // Si la IA falla, solo se responde con FAQs cuando hay coincidencia real
    return buscarLocal(mensaje) || RESPUESTA_NO_DISPONIBLE;
  }
};