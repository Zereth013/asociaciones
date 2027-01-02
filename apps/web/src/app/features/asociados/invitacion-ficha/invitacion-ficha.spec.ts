import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { SesionService, UsuarioSesion } from "../../../core/sesion/sesion";
import { routes } from "../../../app.routes";

describe("InvitacionFicha, dentro de la ficha", () => {
  const ficha = {
    _id: "abc123",
    nombre: "Leo",
    apellidos: "Gil",
    funcion: "educando",
    estado: "activo",
    fechaAlta: "2026-09-15T00:00:00.000Z",
    historial: [],
  };

  async function abrir(cambios: object = {}, rol: UsuarioSesion["rol"] = "admin") {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol });
    const navegador = await RouterTestingHarness.create("/asociados/abc123");
    const http = TestBed.inject(HttpTestingController);
    http.expectOne("/api/socios/abc123").flush({ socio: { ...ficha, ...cambios } });
    const pagina = navegador.fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      expect(pagina.querySelector("h1")?.textContent).toBe("Leo Gil");
    });
    return { pagina, http };
  }

  async function invitar() {
    const { pagina, http } = await abrir();
    const campo = pagina.querySelector<HTMLInputElement>("#emailInvitacion");
    if (!campo) throw new Error("Falta el correo");
    campo.value = "familia@ejemplo.com";
    campo.dispatchEvent(new Event("input"));
    campo.form?.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
    const peticion = http.expectOne({ method: "POST", url: "/api/socios/abc123/invitaciones" });
    expect(peticion.request.body).toEqual({ email: "familia@ejemplo.com" });
    return { pagina, peticion };
  }

  it("muestra el enlace, con el token detrás de la almohadilla, y deja invitar a otra persona", async () => {
    const { pagina, peticion } = await invitar();
    peticion.flush({
      invitacion: { email: "familia@ejemplo.com", token: "secreto-123", expiraEn: "2027-01-09T12:00:00.000Z" },
    });

    await vi.waitFor(() => {
      expect(pagina.querySelector("code")?.textContent).toBe(`${window.location.origin}/invitacion#secreto-123`);
    });
    expect(pagina.textContent).toContain("09/01/2027");
    expect(pagina.querySelector("#emailInvitacion")).toBeNull();

    [...pagina.querySelectorAll("button")].find((boton) => boton.textContent.includes("otra persona"))?.click();
    await vi.waitFor(() => {
      expect(pagina.querySelector<HTMLInputElement>("#emailInvitacion")?.value).toBe("");
    });
  });

  it("si se rechaza, avisa y deja corregir el correo", async () => {
    const { pagina, peticion } = await invitar();
    peticion.flush({ code: "DATOS_INVALIDOS" }, { status: 400, statusText: "Bad Request" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")).not.toBeNull();
    });
    expect(pagina.querySelector<HTMLInputElement>("#emailInvitacion")?.value).toBe("familia@ejemplo.com");
  });

  it("no se ofrece a scouters, a las bajas ni a quien no es administrador", async () => {
    for (const [cambios, rol] of [
      [{ funcion: "scouter" }, "admin"],
      [{ estado: "baja" }, "admin"],
      [{}, "responsable"],
    ] as const) {
      const { pagina } = await abrir(cambios, rol);
      expect(pagina.querySelector("#emailInvitacion")).toBeNull();
      TestBed.resetTestingModule();
    }
  });
});
