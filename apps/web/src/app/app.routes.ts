import { Routes } from "@angular/router";
import { sesionGuard } from "./core/sesion/sesion-guard";

export const routes: Routes = [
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
];
