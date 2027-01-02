import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "../../../app.routes";

describe("InvitacionPage", () => {
  const datos = {
    nombre: "Ada",
    apellidos: "Gil",
    telefono: "600000000",
    email: "ada@ejemplo.com",
    password: "clave-inventada",
  };

  async function abrir(ruta: string) {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    const navegador = await RouterTestingHarness.create(ruta);
    return {
      pagina: navegador.fixture.nativeElement as HTMLElement,
      http: TestBed.inject(HttpTestingController),
    };
  }

  async function aceptar() {
    const { pagina, http } = await abrir("/invitacion#secreto-123");
    for (const [id, valor] of Object.entries(datos)) {
      const campo = pagina.querySelector<HTMLInputElement>(`#${id}`);
      if (!campo) throw new Error(`Falta el campo ${id}`);
      campo.value = valor;
      campo.dispatchEvent(new Event("input"));
    }
    pagina.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
    return { pagina, peticion: http.expectOne({ method: "POST", url: "/api/invitaciones/reclamar" }) };
  }

  it("se abre sin haber entrado, envía el token del enlace y los datos, y ofrece entrar", async () => {
    const { pagina, peticion } = await aceptar();
    const { email, password, ...datosTutor } = datos;
    expect(peticion.request.body).toEqual({ token: "secreto-123", email, password, datosTutor });
    peticion.flush({ yaVinculado: false });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=status]")).not.toBeNull();
    });
    expect(pagina.querySelector("a[href='/acceso']")).not.toBeNull();
    expect(pagina.querySelector("form")).toBeNull();
  });

  it("distingue los errores y conserva lo escrito", async () => {
    for (const [estado, texto] of [
      [400, "8 caracteres"],
      [401, "Ya tienes una cuenta"],
      [409, "caducado"],
      [429, "más tarde"],
    ] as const) {
      const { pagina, peticion } = await aceptar();
      peticion.flush({}, { status: estado, statusText: "Error" });
      await vi.waitFor(() => {
        expect(pagina.querySelector("[role=alert]")?.textContent).toContain(texto);
      });
      expect(pagina.querySelector<HTMLInputElement>("#nombre")?.value).toBe("Ada");
      TestBed.resetTestingModule();
    }
  });

  it("si al enlace le falta el código, avisa y no enseña el formulario", async () => {
    const { pagina } = await abrir("/invitacion");
    expect(pagina.querySelector("[role=alert]")?.textContent).toContain("El enlace no está completo");
    expect(pagina.querySelector("form")).toBeNull();
  });
});
