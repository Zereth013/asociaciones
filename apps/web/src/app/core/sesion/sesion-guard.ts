import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { SesionService } from "./sesion";

export const sesionGuard: CanActivateFn = async () => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  if (!sesion.usuario()) {
    try {
      await sesion.cargar();
    } catch {
      return router.parseUrl("/acceso");
    }
  }

  if (sesion.usuario()) {
    return true;
  }

  return router.parseUrl("/acceso");
};
