import { RouterProvider } from "react-router-dom"
import { router } from "./router"
import { AuthProvider } from "./context/AuthContext"

function App() {

  return (
    <AuthProvider>
      {/* The globe redraws every frame, which starves a deferred page change. */}
      <RouterProvider router={router} useTransitions={false} />      
    </AuthProvider>
  )
}

export default App
