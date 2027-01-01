import { Component, inject, input, signal } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { Acceso, AsociadosService } from "../asociados";

@Component({
  imports: [ReactiveFormsModule],
  selector: "app-acceso-ficha",
  templateUrl: "./acceso-ficha.html",
})
export class AccesoFicha {
  private readonly servicio = inject(AsociadosService);
  readonly socioId = input.required<string>();
  readonly acceso = signal<Acceso | null>(null);
  readonly error = signal<string | null>(null);
  readonly formulario = new FormGroup({
    email: new FormControl("", { nonNullable: true }),
  });

  async crear() {
    this.error.set(null);
    try {
      this.acceso.set(await this.servicio.darAcceso(this.socioId(), this.formulario.getRawValue().email));
    } catch {
      this.error.set("No se ha podido dar acceso. Revisa el correo: puede que ya tenga cuenta.");
    }
  }
}
