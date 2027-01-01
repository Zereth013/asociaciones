import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { SesionService } from "../../../core/sesion/sesion";
import { routes } from "../../../app.routes";

describe("AccesoFicha, dentro de la ficha", () => {
  const ficha = {
    _id: "abc123",
    nombre: "Eva",
    apellidos: "Gil",
    funcion: "scouter",
    estado: "activo",
    fechaAlta: "2026-09-15T00:00:00.000Z",
    usuarioId: null,
    historial: [],
  };

  async function abrir(cambios: object = {}) {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol: "admin" });
    const navegador = await RouterTestingHarness.create("/asociados/abc123");
    const http = TestBed.inject(HttpTestingController);
    http.expectOne("/api/socios/abc123").flush({ socio: { ...ficha, ...cambios } });
    const pagina = navegador.fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      expect(pagina.querySelector("h1")?.textContent).toBe("Eva Gil");
    });
    return { pagina, http };
  }

  async function pedirAcceso() {
    const { pagina, http } = await abrir();
    const campo = pagina.querySelector<HTMLInputElement>("#emailAcceso");
    if (!campo) throw new Error("Falta el correo");
    campo.value = "eva@ejemplo.com";
    campo.dispatchEvent(new Event("input"));
    campo.form?.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
    const peticion = http.expectOne({ method: "POST", url: "/api/socios/abc123/acceso" });
    expect(peticion.request.body).toEqual({ email: "eva@ejemplo.com" });
    return { pagina, peticion };
  }

  it("muestra la contraseña una vez y quita el formulario", async () => {
    const { pagina, peticion } = await pedirAcceso();
    peticion.flush({ acceso: { email: "eva@ejemplo.com", password: "generada-123" } });

    await vi.waitFor(() => {
      expect(pagina.textContent).toContain("generada-123");
    });
    expect(pagina.querySelector("#emailAcceso")).toBeNull();
  });

  it("si se rechaza, avisa y deja corregir el correo", async () => {
    const { pagina, peticion } = await pedirAcceso();
    peticion.flush({ code: "CORREO_DUPLICADO" }, { status: 409, statusText: "Conflict" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")).not.toBeNull();
    });
    expect(pagina.querySelector<HTMLInputElement>("#emailAcceso")?.value).toBe("eva@ejemplo.com");
  });

  it("no se ofrece a educandos, a las bajas ni a quien ya tiene cuenta", async () => {
    for (const cambios of [{ funcion: "educando" }, { estado: "baja" }, { usuarioId: "u1" }]) {
      const { pagina } = await abrir(cambios);
      expect(pagina.querySelector("#emailAcceso")).toBeNull();
      TestBed.resetTestingModule();
    }
  });
});
