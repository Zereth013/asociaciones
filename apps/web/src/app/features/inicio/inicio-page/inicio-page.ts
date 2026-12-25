import { Component, inject } from "@angular/core";
import { SesionService } from "../../../core/sesion/sesion";

@Component({
  selector: "app-inicio-page",
  templateUrl: "./inicio-page.html",
})
export class InicioPage {
  readonly usuario = inject(SesionService).usuario;
}
