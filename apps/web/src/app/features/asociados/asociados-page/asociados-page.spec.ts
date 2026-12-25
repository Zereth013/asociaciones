import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AsociadosPage } from "./asociados-page";

describe("AsociadosPage", () => {
  function abrir() {
    TestBed.configureTestingModule({
      imports: [AsociadosPage],
      providers: [provideRouter([]), provideHttpClientTesting()],
    });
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

  it("avisa si la lista no se puede cargar", async () => {
    const { pagina, peticion } = abrir();
    peticion.flush(null, { status: 500, statusText: "Internal Server Error" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")?.textContent).toContain("No se ha podido");
    });
  });
});
