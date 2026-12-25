import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { SesionService } from "./sesion";

export const sesionGuard: CanActivateFn = async () => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  if (!sesion.usuario()) {
    await sesion.cargar();
  }

  if (sesion.usuario()) {
    return true;
  }

  return router.parseUrl("/acceso");
};
