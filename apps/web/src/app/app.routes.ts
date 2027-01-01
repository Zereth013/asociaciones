import { Routes } from "@angular/router";
import { sesionGuard } from "./core/sesion/sesion-guard";

export const routes: Routes = [
  // MEJORA 9: la raíz lleva siempre a /acceso, aunque ya tengas la sesión abierta.
  { path: "", redirectTo: "acceso", pathMatch: "full" },
  {
    path: "acceso",
    loadComponent: () => import("./features/acceso/acceso-page/acceso-page").then((m) => m.AccesoPage),
  },
  {
    path: "inicio",
    canActivate: [sesionGuard],
    loadComponent: () => import("./features/inicio/inicio-page/inicio-page").then((m) => m.InicioPage),
  },
  {
    path: "asociados",
    canActivate: [sesionGuard],
    loadComponent: () => import("./features/asociados/asociados-page/asociados-page").then((m) => m.AsociadosPage),
  },
  {
    path: "asociados/:id",
    canActivate: [sesionGuard],
    loadComponent: () => import("./features/asociados/ficha-page/ficha-page").then((m) => m.FichaPage),
  },
  // MEJORA 5: falta una ruta "**" aquí, la última, para las direcciones que no existen.
];
