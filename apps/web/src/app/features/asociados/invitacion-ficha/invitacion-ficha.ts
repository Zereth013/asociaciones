import { DatePipe } from "@angular/common";
import { Component, inject, input, signal } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { AsociadosService, Invitacion } from "../asociados";

@Component({
  imports: [DatePipe, ReactiveFormsModule],
  selector: "app-invitacion-ficha",
  templateUrl: "./invitacion-ficha.html",
})
export class InvitacionFicha {
  private readonly servicio = inject(AsociadosService);
  readonly socioId = input.required<string>();
  readonly invitacion = signal<Invitacion | null>(null);
  readonly enlace = signal("");
  readonly error = signal<string | null>(null);
  readonly formulario = new FormGroup({
    email: new FormControl("", { nonNullable: true }),
  });

  async invitar() {
    this.error.set(null);
    try {
      const invitacion = await this.servicio.invitar(this.socioId(), this.formulario.getRawValue().email);
      this.enlace.set(`${window.location.origin}/invitacion#${invitacion.token}`);
      this.invitacion.set(invitacion);
    } catch {
      this.error.set("No se ha podido crear la invitacion. Revisa el correo");
    }
  }

  otra() {
    this.formulario.reset();
    this.invitacion.set(null);
  }
}
