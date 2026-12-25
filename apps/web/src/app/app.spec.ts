import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { Router, RouterOutlet } from "@angular/router";
import { App } from "./app";
import { appConfig } from "./app.config";

describe("App", () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: appConfig.providers,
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

  it("should redirect the root route to the access page", async () => {
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl("/");
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe("/acceso");
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector("app-acceso-page")).not.toBeNull();
  });
});
