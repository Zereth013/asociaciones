import { Component, inject, signal } from "@angular/core";
import { SesionService } from "../../../core/sesion/sesion";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { HttpErrorResponse } from "@angular/common/http";
import { Router } from "@angular/router";

@Component({
  imports: [ReactiveFormsModule],
  selector: "app-acceso-page",
  templateUrl: "./acceso-page.html",
})
export class AccesoPage {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  readonly error = signal<string | null>(null);
  readonly formulario = new FormGroup({
    email: new FormControl("", { nonNullable: true }),
    password: new FormControl("", { nonNullable: true }),
  });

  async acceder() {
    const { email, password } = this.formulario.getRawValue();
    this.error.set(null);
    try {
      await this.sesion.entrar(email, password);
      await this.router.navigateByUrl("inicio");
    } catch (error) {
      const estado = error instanceof HttpErrorResponse ? error.status : 0;
      if (estado === 401) {
        this.error.set("Correo o contraseña incorrectos.");
      } else if (estado === 400) {
        this.error.set("Revisa el correo y la contraseña. Debe tener al menos 8 caracteres.");
      } else if (estado === 403) {
        this.error.set("Tu cuenta está desactivada. Contacta con la asociación.");
      } else { 
        this.error.set("No se ha podido entrar. Inténtalo de nuevo más tarde.");
      }
    }
  }
}
