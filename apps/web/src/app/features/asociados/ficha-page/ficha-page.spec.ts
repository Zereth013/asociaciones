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

  describe("al modificar", () => {
    const socio = { _id: "abc123", nombre: "Lía", apellidos: "Arce", funcion: "educando", estado: "activo" };
    const ficha = { ...socio, fechaAlta: "2026-09-15T00:00:00.000Z" };

    async function guardarCon(nombre: string) {
      const { pagina, peticion } = await abrir();
      peticion.flush({ socio: ficha });
      const campo = await vi.waitFor(() => {
        const encontrado = pagina.querySelector<HTMLInputElement>("#nombre");
        if (!encontrado) throw new Error("Falta el formulario");
        return encontrado;
      });
      expect(campo.value).toBe("Lía");
      campo.value = nombre;
      campo.dispatchEvent(new Event("input"));
      pagina.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
      const guardado = TestBed.inject(HttpTestingController).expectOne({ method: "PATCH", url: "/api/socios/abc123" });
      expect(guardado.request.body).toEqual({ nombre, apellidos: "Arce", funcion: "educando" });
      return { pagina, guardado };
    }

    it("parte de los datos actuales, los envía y muestra el resultado", async () => {
      const { pagina, guardado } = await guardarCon("Lucía");
      guardado.flush({ socio: { ...ficha, nombre: "Lucía" } });

      await vi.waitFor(() => {
        expect(pagina.querySelector("h1")?.textContent).toBe("Lucía Arce");
      });
      expect(pagina.querySelector("[role=status]")).not.toBeNull();
    });

    it("avisa si no se puede guardar y conserva la ficha", async () => {
      const { pagina, guardado } = await guardarCon("");
      guardado.flush({ code: "DATOS_INVALIDOS" }, { status: 400, statusText: "Bad Request" });

      await vi.waitFor(() => {
        expect(pagina.querySelector("[role=alert]")).not.toBeNull();
      });
      expect(pagina.querySelector("h1")?.textContent).toBe("Lía Arce");
    });
  });

  it("avisa si la ficha no se puede cargar", async () => {
    const { pagina, peticion } = await abrir();
    peticion.flush({ code: "SOCIO_NO_ENCONTRADO" }, { status: 404, statusText: "Not Found" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")?.textContent).toContain("No se ha podido");
    });
  });
});
