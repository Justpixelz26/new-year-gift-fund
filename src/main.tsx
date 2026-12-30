import { Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";
const Admin = lazy(() => import("./ui/Admin"));
createRoot(document.getElementById("root")!).render(<>{location.pathname.startsWith("/admin") ? <Suspense><Admin /></Suspense> : <App />}</>);
