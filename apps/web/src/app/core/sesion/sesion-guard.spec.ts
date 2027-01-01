import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { appConfig } from "../../app.config";

/** Usa las rutas reales: si `inicio` perdiera el guard, estas pruebas fallarían. */
describe("sesionGuard", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  });

  /** Abre `/inicio` como al recargar la página: el servicio aún no sabe quién ha entrado. */
  async function abrirInicio() {
    const navegacion = TestBed.inject(Router).navigateByUrl("/inicio");
    const peticion = await vi.waitFor(() => TestBed.inject(HttpTestingController).expectOne("/api/auth/sesion"));
    return { navegacion, peticion };
  }

  it("sin sesión lleva a la página de acceso", async () => {
    const { navegacion, peticion } = await abrirInicio();
    peticion.flush({ code: "SESION_NO_VALIDA" }, { status: 401, statusText: "Unauthorized" });
    await navegacion;

    expect(TestBed.inject(Router).url).toBe("/acceso");
  });

  it("con la sesión abierta deja pasar", async () => {
    const { navegacion, peticion } = await abrirInicio();
    peticion.flush({ usuario: { _id: "1", email: "ana@ejemplo.com", rol: "admin" } });
    await navegacion;

    expect(TestBed.inject(Router).url).toBe("/inicio");
  });

  it("si la API no responde lleva a la página de acceso, en vez de quedarse en blanco", async () => {
    const { navegacion, peticion } = await abrirInicio();
    peticion.flush(null, { status: 503, statusText: "Service Unavailable" });
    await navegacion;

    expect(TestBed.inject(Router).url).toBe("/acceso");
  });
});
