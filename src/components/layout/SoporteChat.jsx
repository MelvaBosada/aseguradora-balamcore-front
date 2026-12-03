import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";

import SupportAgentIcon from "@mui/icons-material/SupportAgent";
import CloseIcon from "@mui/icons-material/Close";
import SendIcon from "@mui/icons-material/Send";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";

import { BIENVENIDA, FAQS, obtenerRespuesta } from "./soporteFaqs";
import "./soporteChat.css";

const SoporteChat = ({ onClose, onStartTour, onWhatsApp }) => {
  const [mensajes, setMensajes] = useState([
    { id: 0, de: "bot", texto: BIENVENIDA, acciones: [] },
  ]);
  const [input, setInput] = useState("");
  const [escribiendo, setEscribiendo] = useState(false);
  const finRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensajes, escribiendo]);

    const enviar = async (textoUsuario, local = false) => {
    const texto = textoUsuario.trim();
    if (!texto || escribiendo) return;

    // Historial para la IA: sin la bienvenida, últimos 8 mensajes
    const historial = mensajes
      .filter((m) => m.id !== 0)
      .slice(-8)
      .map((m) => ({ rol: m.de === "user" ? "user" : "assistant", texto: m.texto }));

    setMensajes((prev) => [...prev, { id: Date.now(), de: "user", texto }]);
    setInput("");
    setEscribiendo(true);

    try {
      const respuesta = await obtenerRespuesta(texto, historial, { local });
      // Pequeña pausa para que se sienta natural
      await new Promise((r) => setTimeout(r, 500));
      setMensajes((prev) => [
        ...prev,
        { id: Date.now() + 1, de: "bot", texto: respuesta.texto, acciones: respuesta.acciones || [] },
      ]);
        } catch {
      setMensajes((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          de: "bot",
          texto: "El asistente no está disponible en este momento. Intenta más tarde o habla con una persona de soporte.",
          acciones: [{ tipo: "whatsapp", label: "Hablar con soporte por WhatsApp" }],
        },
      ]);
    } finally {
      setEscribiendo(false);
    }
  };

  const ejecutarAccion = (accion) => {
    if (accion.tipo === "ruta") {
      onClose();
      navigate(accion.ruta);
    } else if (accion.tipo === "tour") {
      onClose();
      onStartTour?.();
    } else if (accion.tipo === "whatsapp") {
      onWhatsApp?.();
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    enviar(input);
  };

  return createPortal(
    <div className="soporte-chat" role="dialog" aria-label="Chat de soporte">
      {/* HEADER */}
      <div className="soporte-chat-header">
        <div className="soporte-chat-header-info">
          <div className="soporte-chat-avatar">
            <SupportAgentIcon style={{ fontSize: 22 }} />
          </div>
          <div>
            <h4>Soporte BalamCore</h4>
            <small>Asistente virtual</small>
          </div>
        </div>
        <button className="soporte-chat-close" onClick={onClose} aria-label="Cerrar chat">
          <CloseIcon style={{ fontSize: 20 }} />
        </button>
      </div>

      {/* MENSAJES */}
      <div className="soporte-chat-body">
        {mensajes.map((m) => (
          <div key={m.id} className={`soporte-msg soporte-msg-${m.de}`}>
            <div className="soporte-burbuja">{m.texto}</div>
            {m.acciones?.length > 0 && (
              <div className="soporte-acciones">
                {m.acciones.map((a) => (
                  <button
                    key={a.label}
                    className={`soporte-accion ${a.tipo === "whatsapp" ? "soporte-accion-wa" : ""}`}
                    onClick={() => ejecutarAccion(a)}
                  >
                    {a.tipo === "whatsapp" && <WhatsAppIcon style={{ fontSize: 16 }} />}
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* Botones rápidos (solo mientras no haya conversación) */}
        {mensajes.length === 1 && (
          <div className="soporte-rapidos">
            {FAQS.map((faq) => (
              <button key={faq.id} className="soporte-rapido" onClick={() => enviar(faq.pregunta, true)}>
                {faq.pregunta}
              </button>
            ))}
          </div>
        )}

        {escribiendo && (
          <div className="soporte-msg soporte-msg-bot">
            <div className="soporte-burbuja soporte-escribiendo">
              <span></span><span></span><span></span>
            </div>
          </div>
        )}
        <div ref={finRef} />
      </div>

      {/* INPUT */}
      <form className="soporte-chat-input" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Escribe tu duda..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={300}
          autoFocus
        />
        <button type="submit" disabled={!input.trim() || escribiendo} aria-label="Enviar">
          <SendIcon style={{ fontSize: 18 }} />
        </button>
      </form>
    </div>,
    document.body
  );
};

export default SoporteChat;