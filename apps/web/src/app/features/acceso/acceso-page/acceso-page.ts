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
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.error.set("Correo o contraseña incorrectos");
      } else {
        // MEJORA 4: aquí caen también la contraseña de menos de 8 caracteres (400) y la cuenta desactivada (403).
        // «Inténtalo de nuevo» no ayuda en esos dos casos.
        this.error.set("No se ha podido entrar. Inténtalo de nuevo");
      }
    }
  }
}
