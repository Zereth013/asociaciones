import { Component, inject, OnInit, signal } from "@angular/core";
import { Asociado, AsociadosService } from "../asociados";

@Component({
  selector: "app-asociados-page",
  templateUrl: "./asociados-page.html",
})
export class AsociadosPage implements OnInit {
  private readonly servicio = inject(AsociadosService);
  readonly asociados = signal<Asociado[]>([]);
  readonly error = signal<string | null>(null);

  ngOnInit() {
    void this.cargar();
  }

  async cargar() {
    try {
      const lista = await this.servicio.listar();
      this.asociados.set(lista);
    } catch {
      this.error.set("No se ha podido carar la lista. Inténtalo de nuevo");
    }
  }
}
