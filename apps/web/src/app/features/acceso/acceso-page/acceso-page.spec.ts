import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { AccesoPage } from "./acceso-page";

describe("AccesoPage", () => {
  it("avisa cuando el correo o la contraseña no son correctos", async () => {
    TestBed.configureTestingModule({ imports: [AccesoPage], providers: [provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(AccesoPage);
    await fixture.whenStable();
    const pagina = fixture.nativeElement as HTMLElement;
    fixture.componentInstance.formulario.setValue({ email: "ana@ejemplo.com", password: "incorrecta" });

    pagina.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
    const peticion = TestBed.inject(HttpTestingController).expectOne("/api/auth/login");
    expect(peticion.request.body).toEqual({ email: "ana@ejemplo.com", password: "incorrecta" });
    peticion.flush({ code: "CREDENCIALES_NO_VALIDAS" }, { status: 401, statusText: "Unauthorized" });

    await vi.waitFor(() => {
      expect(pagina.querySelector("[role=alert]")?.textContent).toBe("Correo o contraseña incorrectos");
    });
  });
});
