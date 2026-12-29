import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { SesionService } from "../../../core/sesion/sesion";
import { routes } from "../../../app.routes";

/** Usa las rutas reales: comprueba también que `/asociados/:id` lleva a la ficha. */
describe("FichaPage", () => {
  async function abrir() {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol: "admin" });
    const navegador = await RouterTestingHarness.create("/asociados/abc123");
    const peticion = TestBed.inject(HttpTestingController).expectOne("/api/socios/abc123");
    return { pagina: navegador.fixture.nativeElement as HTMLElement, peticion };
  }

  it("pide a la persona de la dirección y muestra sus datos", async () => {
    const { pagina, peticion } = await abrir();
    peticion.flush({
      socio: {
        _id: "abc123",
        nombre: "Lía",
        apellidos: "Arce",
        funcion: "educando",
        estado: "activo",
        fechaAlta: "2026-09-15T00:00:00.000Z",
      },
    });

    await vi.waitFor(() => {
      expect(pagina.querySelector("h1")?.textContent).toBe("Lía Arce");
    });
    expect(pagina.textContent).toContain("15/09/2026");
  });

  it("avisa si la ficha no se puede cargar", async () => {
    const { pagina, peticion } = await abrir();
    peticion.flush({ code: "SOCIO_NO_ENCONTRADO" }, { status: 404, statusText: "Not Found" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")?.textContent).toContain("No se ha podido");
    });
  });
});
