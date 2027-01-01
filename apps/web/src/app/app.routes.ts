import { Routes } from "@angular/router";
import { sesionGuard } from "./core/sesion/sesion-guard";

export const routes: Routes = [
  { path: "", redirectTo: "inicio", pathMatch: "full" },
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
    path: "asociados/nuevo",
    canActivate: [sesionGuard],
    loadComponent: () => import("./features/asociados/alta-page/alta-page").then((m) => m.AltaPage),
  },
  {
    path: "asociados/:id",
    canActivate: [sesionGuard],
    loadComponent: () => import("./features/asociados/ficha-page/ficha-page").then((m) => m.FichaPage),
  },
  {
    path: "**",
    redirectTo: "inicio",
  },
];
