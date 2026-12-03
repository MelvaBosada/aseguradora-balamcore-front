import { Route } from "react-router-dom"
import Auth from "../pages/Auth"
import LandingPage from "../pages/LandingPage"
import PagoEnLinea from "../pages/admin/PagoEnLinea"

// Rutas públicas: no pasan por PrivateRoute ni por el layout del admin
export const AuthRoutes = [
  <Route key="landing" path="/" element={<LandingPage />} />,
  <Route key="auth" path="/login" element={<Auth />} />,
  <Route key="pago" path="/pago-en-linea" element={<PagoEnLinea />} />
]
