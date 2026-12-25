import { Component, computed, inject, OnInit, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { Asociado, AsociadosService } from "../asociados";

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
  readonly asociados = signal<Asociado[]>([]);
  readonly busqueda = signal("");
  readonly filtrados = computed(() => {
    const texto = simplificar(this.busqueda());
    return this.asociados().filter((asociado) =>
      simplificar(`${asociado.nombre} ${asociado.apellidos ?? ""}`).includes(texto),
    );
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
      this.error.set("No se ha podido cargar la lista. Inténtalo de nuevo.");
    }
  }
}
