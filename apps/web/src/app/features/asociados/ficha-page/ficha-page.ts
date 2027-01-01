import { DatePipe } from "@angular/common";
import { Component, inject, OnInit, signal } from "@angular/core";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { AsociadosService, FichaAsociado } from "../asociados";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";

@Component({
  imports: [DatePipe, RouterLink, ReactiveFormsModule],
  selector: "app-ficha-page",
  templateUrl: "./ficha-page.html",
})
export class FichaPage implements OnInit {
  private readonly servicio = inject(AsociadosService);
  private readonly ruta = inject(ActivatedRoute);
  readonly ficha = signal<FichaAsociado | null>(null);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly formulario = new FormGroup({
    nombre: new FormControl("", { nonNullable: true }),
    apellidos: new FormControl("", { nonNullable: true }),
    funcion: new FormControl<"educando" | "scouter">("educando", { nonNullable: true }),
  });
  readonly formularioBaja = new FormGroup({
    fechaBaja: new FormControl("", { nonNullable: true }),
  });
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
      this.formulario.setValue({
        nombre: persona.nombre,
        apellidos: persona.apellidos ?? "",
        funcion: persona.funcion ?? "educando",
      });
    } catch {
      this.error.set("No se ha podido cargar la ficha.");
    }
  }

  async guardar(id: string) {
    this.error.set(null);
    this.aviso.set(null);
    try {
      const persona = await this.servicio.modificar(id, this.formulario.getRawValue());
      this.ficha.set(persona);
      this.aviso.set("Cambios guardados correctamente.");
    } catch {
      this.error.set("No se han podido guardar los cambios.");
    }
  }
  async darDeBaja(id: string) {
    this.error.set(null);
    this.aviso.set(null);
    try {
      const persona = await this.servicio.darDeBaja(id, this.formularioBaja.getRawValue().fechaBaja);
      this.ficha.set(persona);
      this.aviso.set("Socio dado de baja correctamente.");
    } catch {
      this.error.set("No se ha podido dar de baja. Revisa la fecha.");
    }
  }
}
