import { HttpErrorResponse } from "@angular/common/http";
import { DatePipe } from "@angular/common";
import { Component, computed, inject, OnInit, signal } from "@angular/core";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { Seccion, SeccionService } from "../../secciones/secciones";
import { Asociado, AsociadosService, FichaAsociado } from "../asociados";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { SaludFicha } from "../salud-ficha/salud-ficha";
import { AccesoFicha } from "../acceso-ficha/acceso-ficha";
import { SesionService } from "../../../core/sesion/sesion";
import { InvitacionFicha } from "../invitacion-ficha/invitacion-ficha";

@Component({
  imports: [DatePipe, RouterLink, ReactiveFormsModule, SaludFicha, AccesoFicha, InvitacionFicha],
  selector: "app-ficha-page",
  templateUrl: "./ficha-page.html",
})
export class FichaPage implements OnInit {
  private readonly servicio = inject(AsociadosService);
  private readonly sesion = inject(SesionService);
  readonly esAdmin = this.sesion.esAdmin;
  readonly puedeModificar = computed(
    () => this.esAdmin() || (!!this.ficha()?.usuarioId && this.ficha()?.usuarioId === this.sesion.usuario()?._id),
  );
  private readonly ruta = inject(ActivatedRoute);
  private readonly servicioSecciones = inject(SeccionService);
  readonly secciones = signal<Seccion[]>([]);
  readonly ficha = signal<FichaAsociado | null>(null);
  readonly resumen = signal<Asociado | null>(null);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly formulario = new FormGroup({
    nombre: new FormControl("", { nonNullable: true }),
    apellidos: new FormControl("", { nonNullable: true }),
    funcion: new FormControl<"educando" | "scouter">("educando", { nonNullable: true }),
    fechaNacimiento: new FormControl("", { nonNullable: true }),
    numeroAsde: new FormControl("", { nonNullable: true }),
    dni: new FormControl("", { nonNullable: true }),
    email: new FormControl("", { nonNullable: true }),
    telefonos: new FormControl("", { nonNullable: true }),
    direccion: new FormControl("", { nonNullable: true }),
    codigoPostal: new FormControl("", { nonNullable: true }),
    municipio: new FormControl("", { nonNullable: true }),
    tallaCamiseta: new FormControl("", { nonNullable: true }),
    bonoTransporte: new FormControl<boolean | null>(null),
    observaciones: new FormControl("", { nonNullable: true }),
  });
  readonly formularioBaja = new FormGroup({
    fechaBaja: new FormControl("", { nonNullable: true }),
  });
  readonly formularioSeccion = new FormGroup({
    seccionId: new FormControl("", { nonNullable: true }),
    fecha: new FormControl("", { nonNullable: true }),
  });

  ngOnInit() {
    if (!this.esAdmin()) this.formulario.disable();
    void this.cargar();
  }

  async cargar() {
    // MEJORA 16 (limpieza): usar `??`, como en asociados-page.ts.
    const id = this.ruta.snapshot.paramMap.get("id") || "";
    try {
      const persona = await this.servicio.obtener(id);
      //y guardamos a la persona en su caja
      this.ficha.set(persona);
      if (this.puedeModificar()) this.formulario.enable();
      if (!this.esAdmin()) this.formulario.controls.funcion.disable();
      this.formulario.setValue({
        nombre: persona.nombre,
        apellidos: persona.apellidos ?? "",
        funcion: persona.funcion ?? "educando",
        fechaNacimiento: persona.fechaNacimiento?.slice(0, 10) ?? "",
        numeroAsde: persona.numeroAsde ?? "",
        dni: persona.dni ?? "",
        email: persona.email ?? "",
        telefonos: persona.telefonos?.join(", ") ?? "",
        direccion: persona.direccion ?? "",
        codigoPostal: persona.codigoPostal ?? "",
        municipio: persona.municipio ?? "",
        tallaCamiseta: persona.tallaCamiseta ?? "",
        bonoTransporte: persona.bonoTransporte ?? null,
        observaciones: persona.observaciones ?? "",
      });
      this.secciones.set(await this.servicioSecciones.listar());
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 403) {
        await this.cargarResumen(id);
      } else {
        this.error.set("No se ha podido cargar la ficha.");
      }
    }
  }

  async cargarResumen(id: string) {
    try {
      const socios = await this.servicio.listar();
      this.resumen.set(socios.find((socio) => socio._id === id) ?? null);
    } catch {
      this.error.set("No se ha podido cargar la ficha.");
    }
  }

  async guardar(id: string) {
    this.error.set(null);
    this.aviso.set(null);
    try {
      const datos = this.formulario.getRawValue();
      const telefonos = datos.telefonos
        .split(",")
        .map((telefono) => telefono.trim())
        .filter((telefono) => telefono !== "");
      const persona = await this.servicio.modificar(id, { ...datos, telefonos });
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
      this.aviso.set("Asociado dado de baja correctamente.");
    } catch {
      this.error.set("No se ha podido dar de baja. Revisa la fecha.");
    }
  }
  async cambiarSeccion(id: string) {
    this.error.set(null);
    this.aviso.set(null);
    try {
      const persona = await this.servicio.cambiarSeccion(id, this.formularioSeccion.getRawValue());
      this.ficha.set(persona);
      this.aviso.set("Sección cambiada correctamente.");
    } catch {
      this.error.set("No se ha podido cambiar de sección. Revisa la sección y la fecha.");
    }
  }
  async activar(id: string) {
    this.error.set(null);
    this.aviso.set(null);
    try {
      const persona = await this.servicio.activar(id);
      this.ficha.set(persona);
      this.aviso.set("El asociado ya está activo.");
    } catch {
      this.error.set("No se ha podido pasar a activo.");
    }
  }
}
