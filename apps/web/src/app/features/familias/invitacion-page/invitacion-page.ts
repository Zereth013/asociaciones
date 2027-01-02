import { HttpErrorResponse } from "@angular/common/http";
import { Component, inject, signal } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { FamiliasService } from "../familias";

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  selector: "app-invitacion-page",
  templateUrl: "./invitacion-page.html",
})
export class InvitacionPage {
  private readonly servicio = inject(FamiliasService);
  readonly token = inject(ActivatedRoute).snapshot.fragment ?? "";
  readonly creada = signal(false);
  readonly error = signal<string | null>(null);
  readonly formulario = new FormGroup({
    nombre: new FormControl("", { nonNullable: true }),
    apellidos: new FormControl("", { nonNullable: true }),
    telefono: new FormControl("", { nonNullable: true }),
    email: new FormControl("", { nonNullable: true }),
    password: new FormControl("", { nonNullable: true }),
  });

  async aceptar() {
    this.error.set(null);
    const { email, password, ...datosTutor } = this.formulario.getRawValue();
    try {
      await this.servicio.reclamar({ token: this.token, email, password, datosTutor });
      this.creada.set(true);
    } catch (err) {
      const estado = err instanceof HttpErrorResponse ? err.status : 0;
      if (estado === 400) {
        this.error.set("Revisa los datos. La contraseña debe tener al menos 8 caracteres.");
      } else if (estado === 401) {
        this.error.set("Ya tienes una cuenta con ese correo: escribe su contraseña.");
      } else if (estado === 409) {
        this.error.set("La invitación no es válida para ese correo, ya se ha usado o ha caducado.");
      } else {
        this.error.set("No se ha podido aceptar la invitación. Inténtalo de nuevo más tarde.");
      }
    }
  }
}
