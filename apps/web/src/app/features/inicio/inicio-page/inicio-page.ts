import { Component, inject, OnInit, signal } from "@angular/core";
import { SesionService } from "../../../core/sesion/sesion";
import { Router, RouterLink } from "@angular/router";
import { SeccionService, Seccion } from "../../secciones/secciones";
@Component({
  imports: [RouterLink],
  selector: "app-inicio-page",
  templateUrl: "./inicio-page.html",
})
export class InicioPage implements OnInit {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly servicio = inject(SeccionService);
  readonly secciones = signal<Seccion[]>([]);
  readonly usuario = this.sesion.usuario;
  readonly error = signal<string | null>(null);

  ngOnInit() {
    void this.cargar();
  }

  async cargar() {
    try {
      const lista = await this.servicio.listar();
      this.secciones.set(lista);
    } catch {
      // MEJORA 7: «Inténtalo» lleva tilde.
      this.error.set("No se han podido cargar las secciones. Intentalo de nuevo.");
    }
  }

  async salir() {
    try {
      await this.sesion.salir();
      await this.router.navigateByUrl("acceso");
    } catch {
      this.error.set("No se ha podido cerrar la sesión. Inténtalo de nuevo.");
    }
  }
}
