import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { Router, RouterOutlet } from "@angular/router";
import { App } from "./app";
import { appConfig } from "./app.config";

describe("App", () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [...appConfig.providers, provideHttpClientTesting()],
    }).compileComponents();
  });

  it("should create the app", () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it("should render a router outlet", async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.debugElement.query(By.directive(RouterOutlet))).not.toBeNull();
  });

  /** La raíz y las direcciones que no existen van a Inicio; sin sesión, el guard lleva a la página de acceso. */
  for (const direccion of ["/", "/no-existe"]) {
    it(`${direccion} lleva a Inicio con la sesión abierta, y a acceder sin ella`, async () => {
      const router = TestBed.inject(Router);
      const http = TestBed.inject(HttpTestingController);

      const sinSesion = router.navigateByUrl(direccion);
      const primera = await vi.waitFor(() => http.expectOne("/api/auth/sesion"));
      primera.flush({ code: "SESION_NO_VALIDA" }, { status: 401, statusText: "Unauthorized" });
      await sinSesion;
      expect(router.url).toBe("/acceso");

      const conSesion = router.navigateByUrl(direccion);
      const segunda = await vi.waitFor(() => http.expectOne("/api/auth/sesion"));
      segunda.flush({ usuario: { _id: "1", email: "ana@ejemplo.com", rol: "admin" } });
      await conSesion;
      expect(router.url).toBe("/inicio");
    });
  }
});
