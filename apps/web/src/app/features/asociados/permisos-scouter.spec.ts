import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { SesionService } from "../../core/sesion/sesion";
import { routes } from "../../app.routes";

/** La API es quien protege los datos; aquí solo se comprueba que la web no ofrece lo que no se puede hacer. */
describe("La web para un scouter", () => {
  async function abrir(ruta: string, rol: "admin" | "responsable") {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "eva@ejemplo.com", rol });
    const navegador = await RouterTestingHarness.create(ruta);
    return {
      pagina: navegador.fixture.nativeElement as HTMLElement,
      http: TestBed.inject(HttpTestingController),
    };
  }

  async function abrirFicha(rol: "admin" | "responsable", usuarioId: string | null = null) {
    const { pagina, http } = await abrir("/asociados/abc123", rol);
    const ficha = { _id: "abc123", nombre: "Leo", apellidos: "Gil", funcion: "scouter", estado: "prueba", usuarioId };
    http.expectOne("/api/socios/abc123").flush({
      socio: { ...ficha, fechaAlta: "2026-09-15T00:00:00.000Z", municipio: "Villa Inventada", historial: [] },
    });
    const salud = await vi.waitFor(() => http.expectOne("/api/socios/abc123/salud"));
    salud.flush({ salud: null });
    await vi.waitFor(() => {
      expect(pagina.querySelector("#medicacion")).not.toBeNull();
    });
    return pagina;
  }

  it("ve los datos de la ficha y la salud, sin poder cambiarlos", async () => {
    const pagina = await abrirFicha("responsable");

    const municipio = pagina.querySelector<HTMLInputElement>("#municipio");
    expect(municipio?.value).toBe("Villa Inventada");
    expect(municipio?.disabled).toBe(true);
    expect(pagina.querySelector<HTMLTextAreaElement>("#medicacion")?.disabled).toBe(true);
    expect(pagina.querySelectorAll("button")).toHaveLength(0);
  });

  it("el administrador sí tiene los seis botones de la ficha", async () => {
    const pagina = await abrirFicha("admin");

    const botones = [...pagina.querySelectorAll("button")].map((boton) => boton.textContent.trim());
    expect(botones).toEqual([
      "Pasar a activo",
      "Guardar",
      "Guardar salud",
      "Dar acceso",
      "Cambiar de sección",
      "Dar de baja",
    ]);
  });

  it("en su propia ficha cambia los datos, pero no la función ni la salud", async () => {
    const pagina = await abrirFicha("responsable", "9");

    expect(pagina.querySelector<HTMLInputElement>("#municipio")?.disabled).toBe(false);
    expect(pagina.querySelector<HTMLSelectElement>("#funcion")?.disabled).toBe(true);
    expect(pagina.querySelector<HTMLTextAreaElement>("#medicacion")?.disabled).toBe(true);
    const botones = [...pagina.querySelectorAll("button")].map((boton) => boton.textContent.trim());
    expect(botones).toEqual(["Guardar"]);
  });

  it("de otra sección solo ve el nombre, la función, la sección y la salud", async () => {
    const { pagina, http } = await abrir("/asociados/abc123", "responsable");
    http
      .expectOne("/api/socios/abc123")
      .flush({ error: { code: "SIN_PERMISO" } }, { status: 403, statusText: "Forbidden" });
    const listado = await vi.waitFor(() => http.expectOne("/api/socios"));
    const comun = { funcion: "educando", estado: "activo" };
    listado.flush({
      socios: [
        { ...comun, _id: "otra", nombre: "Ana", apellidos: "Ruiz", seccion: "Tropa" },
        { ...comun, _id: "abc123", nombre: "Leo", apellidos: "Gil", seccion: "Manada" },
      ],
    });
    const salud = await vi.waitFor(() => http.expectOne("/api/socios/abc123/salud"));
    salud.flush({ salud: null });
    await vi.waitFor(() => {
      expect(pagina.querySelector("#medicacion")).not.toBeNull();
    });

    expect(pagina.querySelector("h1")?.textContent).toBe("Leo Gil");
    expect(pagina.textContent).toContain("Función: educando");
    expect(pagina.textContent).toContain("Sección: Manada");
    expect(pagina.querySelector("#municipio")).toBeNull();
    expect(pagina.querySelector("[role=alert]")).toBeNull();
    expect(pagina.querySelectorAll("button")).toHaveLength(0);
  });

  it("en el listado no ve «Dar de alta» ni «Mostrar bajas»", async () => {
    const { pagina } = await abrir("/asociados", "responsable");

    expect(pagina.querySelector("h1")?.textContent).toBe("Asociados");
    expect(pagina.querySelector("a[href='/asociados/nuevo']")).toBeNull();
    expect(pagina.querySelector("input[type=checkbox]")).toBeNull();
  });
});
