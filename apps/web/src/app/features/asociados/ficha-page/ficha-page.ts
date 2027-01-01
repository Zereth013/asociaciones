import { DatePipe } from "@angular/common";
import { Component, inject, OnInit, signal } from "@angular/core";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { AsociadosService, FichaAsociado } from "../asociados";

@Component({
  imports: [DatePipe, RouterLink],
  selector: "app-ficha-page",
  templateUrl: "./ficha-page.html",
})
export class FichaPage implements OnInit {
  private readonly servicio = inject(AsociadosService);
  private readonly ruta = inject(ActivatedRoute);
  readonly ficha = signal<FichaAsociado | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit() {
    void this.cargar();
  }

  async cargar() {
    // MEJORA 16 (limpieza): usar `??`, como en asociados-page.ts.
    const id = this.ruta.snapshot.paramMap.get("id") || "";
    try {
      const persona = await this.servicio.obtener(id);
      //y guardamos a la persona en su caja
      this.ficha.set(persona);
    } catch {
      this.error.set("No se ha podido cargar la ficha.");
    }
  }
}
