import { Component, inject, OnInit, signal } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { Router, RouterLink } from "@angular/router";
import { Seccion, SeccionService } from "../../secciones/secciones";
import { AsociadosService } from "../asociados";

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  selector: "app-alta-page",
  templateUrl: "./alta-page.html",
})
export class AltaPage implements OnInit {
  private readonly asociados = inject(AsociadosService);
  private readonly servicioSecciones = inject(SeccionService);
  private readonly router = inject(Router);
  readonly secciones = signal<Seccion[]>([]);
  readonly error = signal<string | null>(null);
  readonly formulario = new FormGroup({
    nombre: new FormControl("", { nonNullable: true }),
    apellidos: new FormControl("", { nonNullable: true }),
    funcion: new FormControl<"educando" | "scouter">("educando", { nonNullable: true }),
    fechaAlta: new FormControl("", { nonNullable: true }),
    seccionId: new FormControl("", { nonNullable: true }),
  });

  ngOnInit() {
    void this.cargar();
  }

  async cargar() {
    try {
      this.secciones.set(await this.servicioSecciones.listar());
    } catch {
      this.error.set("No se han podido cargar las secciones. Inténtalo de nuevo.");
    }
  }

  async crear() {
    this.error.set(null);
    try {
      const persona = await this.asociados.crear(this.formulario.getRawValue());
      await this.router.navigate(["/asociados", persona._id]);
    } catch {
      this.error.set("No se ha podido dar de alta. Revisa los datos.");
    }
  }
}
