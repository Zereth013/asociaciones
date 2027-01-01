import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { SesionService } from "../../../core/sesion/sesion";
import { routes } from "../../../app.routes";

// Datos inventados.
describe("FichaPage, datos personales y de contacto", () => {
  const basicos = { nombre: "Lía", apellidos: "Arce", funcion: "educando" };
  const ficha = {
    _id: "abc123",
    ...basicos,
    estado: "activo",
    fechaAlta: "2026-09-15T00:00:00.000Z",
    historial: [],
  };
  const textos = {
    numeroAsde: "A-123",
    dni: "00000000T",
    email: "lia@ejemplo.com",
    direccion: "Calle Inventada, 1",
    codigoPostal: "00000",
    municipio: "Villa Inventada",
    tallaCamiseta: "M",
    observaciones: "Viene en bici",
  };

  async function abrir(datos: object) {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol: "admin" });
    const navegador = await RouterTestingHarness.create("/asociados/abc123");
    const http = TestBed.inject(HttpTestingController);
    http.expectOne("/api/socios/abc123").flush({ socio: { ...ficha, ...datos } });
    const pagina = navegador.fixture.nativeElement as HTMLElement;
    const campo = (id: string) => {
      const encontrado = pagina.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`);
      if (!encontrado) throw new Error(`Falta el campo ${id}`);
      return encontrado;
    };
    await vi.waitFor(() => campo("telefonos"));
    const guardar = () => {
      campo("nombre").form?.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
      return http.expectOne({ method: "PATCH", url: "/api/socios/abc123" }).request.body as unknown;
    };
    return { campo, guardar };
  }

  it("muestra lo guardado y lo envía igual si no se toca", async () => {
    const telefonos = ["600000000", "600000001"];
    const { campo, guardar } = await abrir({
      ...textos,
      telefonos,
      bonoTransporte: false,
      fechaNacimiento: "2015-05-01T00:00:00.000Z",
    });

    for (const [id, valor] of Object.entries(textos)) expect(campo(id).value).toBe(valor);
    expect(campo("fechaNacimiento").value).toBe("2015-05-01");
    expect(campo("telefonos").value).toBe("600000000, 600000001");
    expect(guardar()).toEqual({
      ...basicos,
      ...textos,
      telefonos,
      bonoTransporte: false,
      fechaNacimiento: "2015-05-01",
    });
  });

  it("si no hay datos, los campos salen vacíos y se envían vacíos", async () => {
    const { guardar } = await abrir({});
    const vacios = Object.fromEntries(Object.keys(textos).map((campo) => [campo, ""]));

    expect(guardar()).toEqual({ ...basicos, ...vacios, telefonos: [], bonoTransporte: null, fechaNacimiento: "" });
  });

  it("separa los teléfonos por comas, sin espacios ni huecos", async () => {
    const { campo, guardar } = await abrir({});
    campo("telefonos").value = " 600000000 ,, 600000001, ";
    campo("telefonos").dispatchEvent(new Event("input"));

    expect(guardar()).toMatchObject({ telefonos: ["600000000", "600000001"] });
  });
});
