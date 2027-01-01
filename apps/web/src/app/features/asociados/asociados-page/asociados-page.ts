import { Component, computed, inject, OnInit, signal } from "@angular/core";
import { Asociado, AsociadosService } from "../asociados";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { SesionService } from "../../../core/sesion/sesion";

function simplificar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}
@Component({
  imports: [RouterLink],
  selector: "app-asociados-page",
  templateUrl: "./asociados-page.html",
})
export class AsociadosPage implements OnInit {
  private readonly servicio = inject(AsociadosService);
  readonly esAdmin = inject(SesionService).esAdmin;
  readonly asociados = signal<Asociado[]>([]);
  readonly busqueda = signal("");
  private readonly ruta = inject(ActivatedRoute);
  readonly seccionElegida = signal(this.ruta.snapshot.queryParamMap.get("seccion") ?? "");
  readonly mostrarBajas = signal(false);
  readonly visibles = computed(() =>
    this.asociados().filter((asociado) => this.mostrarBajas() || asociado.estado !== "baja"),
  );
  readonly secciones = computed(() => {
    const nombres = this.visibles().map((visible) => visible.seccion ?? "Sin sección");
    const elegida = this.seccionElegida();
    if (elegida !== "") nombres.push(elegida);
    // MEJORA 12: aquí las secciones van por orden alfabético; en Inicio, por el orden del grupo.
    return [...new Set(nombres)].sort();
  });
  readonly filtrados = computed(() => {
    const texto = simplificar(this.busqueda());
    const elegida = this.seccionElegida();
    return this.visibles().filter((visible) => {
      const nombreCoincide = simplificar(`${visible.nombre} ${visible.apellidos ?? ""}`).includes(texto);
      const seccionCoincide = elegida === "" || (visible.seccion ?? "Sin sección") === elegida;
      return nombreCoincide && seccionCoincide;
    });
  });
  readonly error = signal<string | null>(null);

  ngOnInit() {
    void this.cargar();
  }

  async cargar() {
    try {
      const lista = await this.servicio.listar();
      this.asociados.set(lista);
    } catch {
      // MEJORA 10: si la sesión ha caducado (401) habría que volver a /acceso. Pasa igual en Inicio y en la ficha.
      this.error.set("No se ha podido cargar la lista. Inténtalo de nuevo.");
    }
  }
}
