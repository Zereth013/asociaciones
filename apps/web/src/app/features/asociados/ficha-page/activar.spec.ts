import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { SesionService } from "../../../core/sesion/sesion";
import { routes } from "../../../app.routes";

describe("FichaPage, al pasar a activo", () => {
  const ficha = {
    _id: "abc123",
    nombre: "Lía",
    apellidos: "Arce",
    funcion: "educando",
    fechaAlta: "2026-09-15T00:00:00.000Z",
    historial: [],
  };

  async function abrir(estado: string) {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol: "admin" });
    const navegador = await RouterTestingHarness.create("/asociados/abc123");
    const http = TestBed.inject(HttpTestingController);
    http.expectOne("/api/socios/abc123").flush({ socio: { ...ficha, estado } });
    const pagina = navegador.fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      expect(pagina.textContent).toContain(`Estado: ${estado}`);
    });
    const boton = [...pagina.querySelectorAll("button")].find((b) => b.textContent.trim() === "Pasar a activo");
    return { pagina, http, boton };
  }

  it("cambia el estado y quita el botón", async () => {
    const { pagina, http, boton } = await abrir("prueba");
    boton?.click();
    http
      .expectOne({ method: "POST", url: "/api/socios/abc123/activar" })
      .flush({ socio: { ...ficha, estado: "activo" } });

    await vi.waitFor(() => {
      expect(pagina.textContent).toContain("Estado: activo");
    });
    expect(pagina.textContent).not.toContain("Pasar a activo");
    expect(pagina.querySelector("[role=status]")).not.toBeNull();
  });

  it("si se rechaza, avisa y conserva el estado", async () => {
    const { pagina, http, boton } = await abrir("prueba");
    boton?.click();
    http
      .expectOne({ method: "POST", url: "/api/socios/abc123/activar" })
      .flush({ code: "SOCIO_NO_DISPONIBLE" }, { status: 409, statusText: "Conflict" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")).not.toBeNull();
    });
    expect(pagina.textContent).toContain("Estado: prueba");
  });

  it("no ofrece el botón a quien está activo o de baja", async () => {
    for (const estado of ["activo", "baja"]) {
      const { boton } = await abrir(estado);
      expect(boton).toBeUndefined();
      TestBed.resetTestingModule();
    }
  });
});
