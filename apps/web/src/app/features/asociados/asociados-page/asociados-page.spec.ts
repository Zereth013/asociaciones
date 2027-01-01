import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { SesionService } from "../../../core/sesion/sesion";
import { AsociadosPage } from "./asociados-page";

describe("AsociadosPage", () => {
  function abrir() {
    TestBed.configureTestingModule({
      imports: [AsociadosPage],
      providers: [provideRouter([]), provideHttpClientTesting()],
    });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol: "admin" });
    const fixture = TestBed.createComponent(AsociadosPage);
    fixture.detectChanges();
    const peticion = TestBed.inject(HttpTestingController).expectOne("/api/socios");
    return { pagina: fixture.nativeElement as HTMLElement, peticion };
  }

  it("muestra cada dato en su columna", async () => {
    const { pagina, peticion } = abrir();
    peticion.flush({
      socios: [
        { _id: "1", nombre: "Leo", apellidos: "Arce", funcion: "educando", seccion: "Manada", estado: "activo" },
        { _id: "2", nombre: "Ana", apellidos: "Prado", funcion: "scouter", seccion: null, estado: "prueba" },
      ],
    });

    const textos = (selector: string) => [...pagina.querySelectorAll(selector)].map((e) => e.textContent.trim());
    await vi.waitFor(() => {
      expect(textos("td")).toEqual([
        ...["Leo Arce", "educando", "Manada", "activo"],
        ...["Ana Prado", "scouter", "Sin sección", "prueba"],
      ]);
    });
    expect(textos("th")).toEqual(["Nombre", "Función", "Sección", "Estado"]);
  });

  it("busca por nombre y apellidos, sin distinguir tildes ni mayúsculas", async () => {
    const { pagina, peticion } = abrir();
    const comunes = { funcion: "educando", seccion: "Manada", estado: "activo" };
    peticion.flush({
      socios: [
        { _id: "1", nombre: "Lía", apellidos: "Arce", ...comunes },
        { _id: "2", nombre: "Bruno", apellidos: "Prado", ...comunes },
      ],
    });
    const nombres = () => [...pagina.querySelectorAll("td:first-child")].map((e) => e.textContent.trim());
    await vi.waitFor(() => {
      expect(nombres()).toEqual(["Lía Arce", "Bruno Prado"]);
    });

    const buscador = pagina.querySelector<HTMLInputElement>("input[type=search]");
    async function buscar(texto: string, esperados: string[]) {
      if (!buscador) throw new Error("Falta el buscador");
      buscador.value = texto;
      buscador.dispatchEvent(new Event("input"));
      await vi.waitFor(() => {
        expect(nombres()).toEqual(esperados);
      });
    }
    await buscar("LIA", ["Lía Arce"]);
    await buscar("prado", ["Bruno Prado"]);
    await buscar("", ["Lía Arce", "Bruno Prado"]);
  });

  it("filtra por sección y lo combina con la búsqueda", async () => {
    const { pagina, peticion } = abrir();
    const comunes = { funcion: "educando", estado: "activo" };
    peticion.flush({
      socios: [
        { _id: "1", nombre: "Teo", seccion: "Manada", ...comunes },
        { _id: "2", nombre: "Bruno", seccion: "Manada", ...comunes },
        { _id: "3", nombre: "Teo", seccion: "Castores", ...comunes },
      ],
    });
    const filas = () => [...pagina.querySelectorAll("tbody tr")].map((f) => f.textContent.trim().split(/\s+/)[0]);
    await vi.waitFor(() => {
      expect(filas()).toEqual(["Teo", "Bruno", "Teo"]);
    });
    const opciones = [...pagina.querySelectorAll("option")].map((o) => o.textContent.trim());
    expect(opciones).toEqual(["Todas", "Castores", "Manada"]);

    const desplegable = pagina.querySelector("select");
    const buscador = pagina.querySelector<HTMLInputElement>("input[type=search]");
    if (!desplegable || !buscador) throw new Error("Faltan los filtros");
    desplegable.value = "Manada";
    desplegable.dispatchEvent(new Event("change"));
    await vi.waitFor(() => {
      expect(filas()).toEqual(["Teo", "Bruno"]);
    });

    buscador.value = "teo";
    buscador.dispatchEvent(new Event("input"));
    await vi.waitFor(() => {
      expect(filas()).toEqual(["Teo"]);
    });
  });

  it("oculta las bajas, y las muestra al marcar la casilla", async () => {
    const { pagina, peticion } = abrir();
    peticion.flush({
      socios: [
        { _id: "1", nombre: "Lía", funcion: "educando", seccion: "Manada", estado: "activo" },
        { _id: "2", nombre: "Max", funcion: "educando", seccion: null, estado: "baja" },
      ],
    });
    const nombres = () => [...pagina.querySelectorAll("td:first-child")].map((e) => e.textContent.trim());
    await vi.waitFor(() => {
      expect(nombres()).toEqual(["Lía"]);
    });
    expect(pagina.textContent).toContain("Mostrando 1 de 1");

    pagina.querySelector<HTMLInputElement>("input[type=checkbox]")?.click();
    await vi.waitFor(() => {
      expect(nombres()).toEqual(["Lía", "Max"]);
    });
  });

  it("avisa si la lista no se puede cargar", async () => {
    const { pagina, peticion } = abrir();
    peticion.flush(null, { status: 500, statusText: "Internal Server Error" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")?.textContent).toContain("No se ha podido");
    });
  });
});
