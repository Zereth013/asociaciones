import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "../../../app.routes";
import { SesionService } from "../../../core/sesion/sesion";

/** Usa las rutas reales: si `asociados/:id` fuera antes, `nuevo` se tomaría por un identificador. */
describe("AltaPage", () => {
  async function enviar() {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol: "admin" });
    const navegador = await RouterTestingHarness.create("/asociados/nuevo");
    const pagina = navegador.fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne("/api/secciones").flush({ secciones: [{ _id: "s1", nombre: "Manada" }] });
    await vi.waitFor(() => {
      expect(pagina.querySelector("option[value=s1]")?.textContent.trim()).toBe("Manada");
    });

    const datos = { nombre: "Lía", apellidos: "Arce", funcion: "scouter", seccion: "s1", fechaAlta: "2027-01-01" };
    for (const [id, valor] of Object.entries(datos)) {
      const campo = pagina.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`);
      if (!campo) throw new Error(`Falta el campo ${id}`);
      campo.value = valor;
      campo.dispatchEvent(new Event(campo.tagName === "SELECT" ? "change" : "input"));
    }
    pagina.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
    const peticion = http.expectOne({ method: "POST", url: "/api/socios" });
    expect(peticion.request.body).toEqual({
      nombre: "Lía",
      apellidos: "Arce",
      funcion: "scouter",
      seccionId: "s1",
      fechaAlta: "2027-01-01",
    });
    return { pagina, peticion };
  }

  it("envía los datos y abre la ficha de la persona creada", async () => {
    const { peticion } = await enviar();
    peticion.flush({ socio: { _id: "abc123" } }, { status: 201, statusText: "Created" });

    await vi.waitFor(() => {
      expect(TestBed.inject(Router).url).toBe("/asociados/abc123");
    });
  });

  it("avisa si la API rechaza los datos y no cambia de página", async () => {
    const { pagina, peticion } = await enviar();
    peticion.flush({ code: "DATOS_INVALIDOS" }, { status: 400, statusText: "Bad Request" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")).not.toBeNull();
    });
    expect(TestBed.inject(Router).url).toBe("/asociados/nuevo");
  });
});
