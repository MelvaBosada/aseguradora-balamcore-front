import { useEffect, useRef, useState } from "react";

function PdfViewer({ fileUrl, title }) {
  const viewerRef = useRef(null);
  const [documento, setDocumento] = useState(null);
  const [totalPaginas, setTotalPaginas] = useState(0);
  const [ancho, setAncho] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return undefined;

    const observer = new ResizeObserver(([entry]) => {
      setAncho(Math.max(0, entry.contentRect.width));
    });
    observer.observe(viewer);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let activo = true;
    let loadingTask;

    const cargarPDF = async () => {
      try {
        const [pdfjs, worker] = await Promise.all([
          import("pdfjs-dist"),
          import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        ]);
        if (!activo) return;
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        loadingTask = pdfjs.getDocument({ url: fileUrl });
        const pdf = await loadingTask.promise;
        if (!activo) {
          await pdf.destroy();
          return;
        }
        setDocumento(pdf);
        setTotalPaginas(pdf.numPages);
        setError("");
      } catch (cause) {
        if (!activo) return;
        console.error("Error al leer el PDF:", cause);
        setError("No se pudo mostrar el PDF. Intenta descargarlo.");
        setCargando(false);
      }
    };

    cargarPDF();

    return () => {
      activo = false;
      loadingTask?.destroy();
    };
  }, [fileUrl]);

  useEffect(() => {
    if (!documento || !ancho) return undefined;

    let cancelado = false;
    const tareas = [];
    setCargando(true);

    const renderizarPaginas = async () => {
      try {
        for (let numero = 1; numero <= totalPaginas; numero += 1) {
          if (cancelado) return;
          const pagina = await documento.getPage(numero);
          const viewportBase = pagina.getViewport({ scale: 1 });
          const escala = Math.min(1.5, ancho / viewportBase.width);
          const viewport = pagina.getViewport({ scale: escala });
          const canvas = viewerRef.current?.querySelector(`[data-pdf-page="${numero}"]`);
          if (!canvas) continue;

          const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(viewport.width * pixelRatio);
          canvas.height = Math.floor(viewport.height * pixelRatio);
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;

          const tarea = pagina.render({
            canvas,
            viewport,
            transform: pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0],
            background: "#ffffff",
          });
          tareas.push(tarea);
          await tarea.promise;
        }
      } catch (cause) {
        if (!cancelado) {
          console.error("Error al renderizar el PDF:", cause);
          setError("No se pudo mostrar el PDF. Intenta descargarlo.");
        }
      } finally {
        if (!cancelado) setCargando(false);
      }
    };

    renderizarPaginas();
    return () => {
      cancelado = true;
      tareas.forEach((tarea) => tarea.cancel());
    };
  }, [documento, totalPaginas, ancho]);

  return (
    <div
      ref={viewerRef}
      aria-label={title}
      style={{
        position: "relative",
        width: "100%",
        height: "75vh",
        overflow: "auto",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 16,
        padding: 16,
        boxSizing: "border-box",
        background: "#e9edf0",
      }}
    >
      {error ? (
        <div role="alert" style={{ padding: 24, color: "#7f1d1d" }}>{error}</div>
      ) : (
        <>
          {Array.from({ length: totalPaginas }, (_, index) => (
            <canvas
              key={index + 1}
              data-pdf-page={index + 1}
              aria-label={`${title}, página ${index + 1}`}
              style={{ display: "block", maxWidth: "100%", background: "#fff", boxShadow: "0 2px 12px rgba(15, 23, 42, .16)" }}
            />
          ))}
          {cargando && (
            <div style={{ position: "sticky", top: 12, padding: "8px 14px", borderRadius: 8, background: "#fff", color: "#374151", boxShadow: "0 2px 8px rgba(15, 23, 42, .12)" }}>
              Cargando PDF...
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default PdfViewer;
