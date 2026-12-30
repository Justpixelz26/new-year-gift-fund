import { Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";
const pages = { "/admin": lazy(() => import("./ui/Admin")), "/live": lazy(() => import("./ui/Live")), "/archive": lazy(() => import("./ui/Archive")) };
const Page = pages[location.pathname.replace(/\/$/, "") as keyof typeof pages];
createRoot(document.getElementById("root")!).render(<>{Page ? <Suspense><Page /></Suspense> : <App />}</>);
