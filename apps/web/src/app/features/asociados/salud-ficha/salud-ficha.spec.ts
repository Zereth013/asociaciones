import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { SesionService } from "../../../core/sesion/sesion";
import { SaludFicha } from "./salud-ficha";

// Datos inventados.
describe("SaludFicha", () => {
  const textos = {
    alergiasAlimentarias: "Kiwi",
    otrasAlergias: "Polen",
    informacionMedica: "Lleva gafas",
    medicacion: "Ninguna",
  };
  const url = "/api/socios/abc123/salud";

  async function abrir() {
    TestBed.configureTestingModule({ imports: [SaludFicha], providers: [provideHttpClientTesting()] });
    TestBed.inject(SesionService).usuario.set({ _id: "9", email: "ana@ejemplo.com", rol: "admin" });
    const fixture = TestBed.createComponent(SaludFicha);
    fixture.componentRef.setInput("socioId", "abc123");
    await fixture.whenStable();
    const http = TestBed.inject(HttpTestingController);
    const pagina = fixture.nativeElement as HTMLElement;
    const campo = (id: string) => {
      const encontrado = pagina.querySelector<HTMLTextAreaElement>(`textarea#${id}`);
      if (!encontrado) throw new Error(`Falta el campo ${id}`);
      return encontrado;
    };
    const guardar = () => {
      pagina.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
      return http.expectOne({ method: "PUT", url });
    };
    return { pagina, campo, guardar, peticion: http.expectOne({ method: "GET", url }) };
  }

  it("muestra lo guardado y cuándo se actualizó", async () => {
    const { pagina, campo, peticion } = await abrir();
    peticion.flush({ salud: { ...textos, updatedAt: "2027-01-01T12:00:00.000Z" } });

    await vi.waitFor(() => {
      for (const [id, valor] of Object.entries(textos)) expect(campo(id).value).toBe(valor);
      expect(pagina.textContent).toContain("01/01/2027");
    });
  });

  it("si nunca se ha rellenado, sale vacío y se puede guardar", async () => {
    const { pagina, campo, guardar, peticion } = await abrir();
    peticion.flush({ salud: null });
    await vi.waitFor(() => {
      expect(pagina.querySelector("button[type=submit]")).not.toBeNull();
    });
    campo("medicacion").value = "Ninguna";
    campo("medicacion").dispatchEvent(new Event("input"));
    const guardado = guardar();
    const enviado = { alergiasAlimentarias: "", otrasAlergias: "", informacionMedica: "", medicacion: "Ninguna" };
    expect(guardado.request.body).toEqual(enviado);
    guardado.flush({ salud: { ...enviado, updatedAt: "2027-01-02T12:00:00.000Z" } });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=status]")).not.toBeNull();
      expect(pagina.textContent).toContain("02/01/2027");
    });
  });

  it("si no se puede guardar, avisa y conserva lo escrito", async () => {
    const { pagina, campo, guardar, peticion } = await abrir();
    peticion.flush({ salud: { ...textos, updatedAt: "2027-01-01T12:00:00.000Z" } });
    await vi.waitFor(() => {
      expect(campo("medicacion").value).toBe("Ninguna");
    });
    guardar().flush(null, { status: 500, statusText: "Internal Server Error" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")).not.toBeNull();
    });
    expect(campo("medicacion").value).toBe("Ninguna");
  });

  // Si dejara guardar un formulario vacío tras un fallo, se perderían los datos reales.
  it("si no se puede cargar, avisa y no deja guardar", async () => {
    const { pagina, peticion } = await abrir();
    peticion.flush(null, { status: 500, statusText: "Internal Server Error" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")).not.toBeNull();
    });
    expect(pagina.querySelector("button[type=submit]")).toBeNull();
  });
});
