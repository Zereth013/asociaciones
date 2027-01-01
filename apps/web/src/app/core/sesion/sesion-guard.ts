import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { SesionService } from "./sesion";

export const sesionGuard: CanActivateFn = async () => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  if (!sesion.usuario()) {
    // MEJORA 3: si la API no responde, cargar() lanza un error, nadie lo recoge y la página se queda en blanco.
    await sesion.cargar();
  }

  if (sesion.usuario()) {
    return true;
  }

  return router.parseUrl("/acceso");
};
