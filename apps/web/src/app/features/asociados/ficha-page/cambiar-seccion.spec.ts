import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { SesionService } from "../../../core/sesion/sesion";
import { routes } from "../../../app.routes";

describe("FichaPage, al cambiar de sección", () => {
  const actual = { seccion: "Manada", fechaInicio: "2026-09-15T00:00:00.000Z", fechaFin: null };
  const ficha = {
    _id: "abc123",
    nombre: "Lía",
    apellidos: "Arce",
    funcion: "educando",
    estado: "activo",
    fechaAlta: "2026-09-15T00:00:00.000Z",
    historial: [actual],
  };

  async function abrir(estado: string) {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol: "admin" });
    const navegador = await RouterTestingHarness.create("/asociados/abc123");
    const http = TestBed.inject(HttpTestingController);
    http.expectOne("/api/socios/abc123").flush({ socio: { ...ficha, estado } });
    const peticion = await vi.waitFor(() => http.expectOne("/api/secciones"));
    peticion.flush({
      secciones: [
        { _id: "s1", nombre: "Manada" },
        { _id: "s2", nombre: "Tropa" },
      ],
    });
    return { pagina: navegador.fixture.nativeElement as HTMLElement, http };
  }

  async function enviarCambio() {
    const { pagina, http } = await abrir("activo");
    const opcion = await vi.waitFor(() => {
      const encontrada = pagina.querySelector<HTMLOptionElement>("#seccion option[value=s2]");
      if (!encontrada) throw new Error("Falta la sección en el desplegable");
      return encontrada;
    });
    opcion.selected = true;
    const lista = pagina.querySelector<HTMLSelectElement>("#seccion");
    lista?.dispatchEvent(new Event("change"));
    const fecha = pagina.querySelector<HTMLInputElement>("#fechaCambio");
    if (!fecha) throw new Error("Falta la fecha");
    fecha.value = "2027-01-01";
    fecha.dispatchEvent(new Event("input"));
    fecha.form?.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
    const cambio = http.expectOne({ method: "POST", url: "/api/socios/abc123/seccion" });
    expect(cambio.request.body).toEqual({ seccionId: "s2", fecha: "2027-01-01" });
    return { pagina, cambio };
  }

  it("envía la sección y la fecha, y muestra el nuevo historial", async () => {
    const { pagina, cambio } = await enviarCambio();
    const nueva = { seccion: "Tropa", fechaInicio: "2027-01-01T00:00:00.000Z", fechaFin: null };
    cambio.flush({ socio: { ...ficha, historial: [nueva, { ...actual, fechaFin: nueva.fechaInicio }] } });

    await vi.waitFor(() => {
      expect(pagina.querySelector("li")?.textContent).toContain("Tropa: desde el 01/01/2027");
    });
    expect(pagina.querySelector("[role=status]")).not.toBeNull();
  });

  it("si se rechaza, avisa y conserva el historial", async () => {
    const { pagina, cambio } = await enviarCambio();
    cambio.flush({ code: "CAMBIO_NO_VALIDO" }, { status: 400, statusText: "Bad Request" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")).not.toBeNull();
    });
    expect(pagina.querySelector("li")?.textContent).toContain("Manada: desde el 15/09/2026");
  });

  it("no aparece si la persona está de baja", async () => {
    const { pagina } = await abrir("baja");

    await vi.waitFor(() => {
      expect(pagina.textContent).toContain("Estado: baja");
    });
    expect(pagina.querySelector("#seccion")).toBeNull();
  });
});
