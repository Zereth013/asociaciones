import { Component, inject, signal } from "@angular/core";
import { SesionService } from "../../../core/sesion/sesion";
import { Router, RouterLink } from "@angular/router";
@Component({
  imports: [RouterLink],
  selector: "app-inicio-page",
  templateUrl: "./inicio-page.html",
})
export class InicioPage {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  readonly usuario = this.sesion.usuario;
  readonly error = signal<string | null>(null);

  async salir() {
    try {
      await this.sesion.salir();
      await this.router.navigateByUrl("acceso");
    } catch {
      this.error.set("No se ha podido cerrar la sesión. Inténtalo de nuevo.");
    }
  }
}
