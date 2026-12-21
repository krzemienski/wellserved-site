import "../../shared/theme.css";
import "./app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { SessionGate } from "./session";
import { MemberLayout, NotFound, StaffLayout } from "./layout";
import { memberRoutes, staffRoutes } from "./routes";

const router = createBrowserRouter([
  { path: "/app", element: <MemberLayout />, children: [...memberRoutes, { path: "*", element: <NotFound /> }] },
  { path: "/admin", element: <StaffLayout />, children: [...staffRoutes, { path: "*", element: <NotFound /> }] },
  { path: "*", element: <NotFound /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SessionGate>
      <RouterProvider router={router} />
    </SessionGate>
  </StrictMode>,
);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" }).catch(() => {});
}
