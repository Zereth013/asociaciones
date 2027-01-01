import { provideHttpClientTesting, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { AccesoPage } from "./acceso-page";

describe("AccesoPage", () => {
  for (const { caso, estado, mensaje } of [
    { caso: "el correo o la contraseña no son correctos", estado: 401, mensaje: "Correo o contraseña incorrectos" },
    { caso: "los datos no son válidos", estado: 400, mensaje: "al menos 8 caracteres" },
    { caso: "la cuenta está desactivada", estado: 403, mensaje: "desactivada" },
    { caso: "la API falla", estado: 500, mensaje: "Inténtalo de nuevo" },
    { caso: "la API no está disponible", estado: 503, mensaje: "Inténtalo de nuevo" },
  ]) {
    it(`avisa cuando ${caso} (${estado})`, async () => {
      TestBed.configureTestingModule({ imports: [AccesoPage], providers: [provideHttpClientTesting()] });
      const fixture = TestBed.createComponent(AccesoPage);
      await fixture.whenStable();
      const pagina = fixture.nativeElement as HTMLElement;
      fixture.componentInstance.formulario.setValue({ email: "ana@ejemplo.com", password: "incorrecta" });

      pagina.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
      const peticion = TestBed.inject(HttpTestingController).expectOne("/api/auth/login");
      expect(peticion.request.body).toEqual({ email: "ana@ejemplo.com", password: "incorrecta" });
      peticion.flush(null, { status: estado, statusText: "Error" });

      await vi.waitFor(() => {
        expect(pagina.querySelector("[role=alert]")?.textContent).toContain(mensaje);
      });
    });
  }
});
