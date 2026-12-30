import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AsociadosPage } from "./asociados-page";

/** Al llegar desde Inicio, la sección viene en la dirección: `/asociados?seccion=Castores`. */
describe("AsociadosPage con la sección en la dirección", () => {
  async function abrir(seccion: string) {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: "asociados", component: AsociadosPage }]), provideHttpClientTesting()],
    });
    const harness = await RouterTestingHarness.create(`/asociados?seccion=${seccion}`);
    const comunes = { funcion: "educando", estado: "activo" };
    TestBed.inject(HttpTestingController)
      .expectOne("/api/socios")
      .flush({
        socios: [
          { _id: "1", nombre: "Teo", seccion: "Manada", ...comunes },
          { _id: "2", nombre: "Lía", seccion: "Castores", ...comunes },
        ],
      });
    const pagina = harness.routeNativeElement;
    if (!pagina) throw new Error("No se ha abierto la página");
    await vi.waitFor(() => {
      expect(pagina.textContent).toContain("de 2");
    });
    return pagina;
  }

  it("empieza filtrada y con la sección marcada en el desplegable", async () => {
    const pagina = await abrir("Castores");
    expect([...pagina.querySelectorAll("td:first-child")].map((e) => e.textContent.trim())).toEqual(["Lía"]);
    expect(pagina.querySelector("select")?.value).toBe("Castores");
  });

  it("si la sección no tiene asociados, también sale marcada", async () => {
    const pagina = await abrir("Scouts");
    expect(pagina.querySelectorAll("tbody tr").length).toBe(0);
    expect(pagina.querySelector("select")?.value).toBe("Scouts");
  });
});
