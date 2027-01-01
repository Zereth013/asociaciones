import { DatePipe } from "@angular/common";
import { Component, inject, input, OnInit, signal } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { AsociadosService, Salud } from "../asociados";
import { SesionService } from "../../../core/sesion/sesion";
@Component({
  imports: [DatePipe, ReactiveFormsModule],
  selector: "app-salud-ficha",
  templateUrl: "./salud-ficha.html",
})
export class SaludFicha implements OnInit {
  private readonly servicio = inject(AsociadosService);
  readonly esAdmin = inject(SesionService).esAdmin;
  readonly socioId = input.required<string>();
  readonly cargada = signal(false);
  readonly actualizada = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly formulario = new FormGroup({
    alergiasAlimentarias: new FormControl("", { nonNullable: true }),
    otrasAlergias: new FormControl("", { nonNullable: true }),
    informacionMedica: new FormControl("", { nonNullable: true }),
    medicacion: new FormControl("", { nonNullable: true }),
  });

  ngOnInit() {
    if (!this.esAdmin()) this.formulario.disable();
    void this.cargar();
  }

  async cargar() {
    try {
      this.mostrar(await this.servicio.obtenerSalud(this.socioId()));
      this.cargada.set(true);
    } catch {
      this.error.set("No se han podido cargar los datos de salud.");
    }
  }

  async guardar() {
    this.error.set(null);
    this.aviso.set(null);
    try {
      this.mostrar(await this.servicio.guardarSalud(this.socioId(), this.formulario.getRawValue()));
      this.aviso.set("Datos de salud guardados.");
    } catch {
      this.error.set("No se han podido guardar los datos de salud.");
    }
  }

  private mostrar(salud: Salud | null) {
    if (salud === null) return;
    this.formulario.patchValue(salud);
    this.actualizada.set(salud.updatedAt);
  }
}
