import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { InicioPage } from "./inicio-page";

describe("InicioPage", () => {
  function abrir() {
    TestBed.configureTestingModule({
      imports: [InicioPage],
      providers: [provideRouter([]), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(InicioPage);
    fixture.detectChanges();
    const peticion = TestBed.inject(HttpTestingController).expectOne("/api/secciones");
    return { pagina: fixture.nativeElement as HTMLElement, peticion };
  }

  it("muestra un enlace por sección, que lleva a sus asociados", async () => {
    const { pagina, peticion } = abrir();
    peticion.flush({
      secciones: [
        { _id: "1", nombre: "Castores" },
        { _id: "2", nombre: "Manada" },
      ],
    });

    await vi.waitFor(() => {
      const enlaces = [...pagina.querySelectorAll("li a")];
      expect(enlaces.map((e) => [e.textContent.trim(), e.getAttribute("href")])).toEqual([
        ["Castores", "/asociados?seccion=Castores"],
        ["Manada", "/asociados?seccion=Manada"],
      ]);
    });
  });

  it("avisa si las secciones no se pueden cargar", async () => {
    const { pagina, peticion } = abrir();
    peticion.flush(null, { status: 500, statusText: "Internal Server Error" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")?.textContent).toContain("No se han podido");
    });
  });
});
