import { Component, Inject, PLATFORM_ID, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterModule, Router } from '@angular/router';
import { SignalrService } from '../../Servicios/signalr.service';
import { AccesoService } from '../../Servicios/acceso.service';
import { MatMenuModule } from '@angular/material/menu';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { EstadoService } from '../../Servicios/estado.service';

@Component({
  selector: 'app-barra-navegacion',
  standalone: true,
  imports: [
    MatToolbarModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    RouterModule,
    CommonModule
  ],
  templateUrl: './barra-navegacion.component.html',
  styleUrls: ['./barra-navegacion.component.css']
})
export class BarraNavegacionComponent {

  accesoService = inject(AccesoService);
  router = inject(Router);
  signalrService = inject(SignalrService);
  estadoService = inject(EstadoService);
  usuario$ = this.accesoService.usuario$;

  isDarkMode = false;

  
  constructor(

    @Inject(PLATFORM_ID) private platformId: Object
  ) {}

    ngOnInit(): void {

    // Comprobar que estamos en el navegador
    if (isPlatformBrowser(this.platformId)) {

    this.isDarkMode = localStorage.getItem('theme') === 'dark';

    document.documentElement.classList.toggle(
      'dark-theme',
      this.isDarkMode
    );

    document.body.classList.toggle(
      'dark-theme',
      this.isDarkMode
    );     
    }
  }

  toggleDarkMode(): void {

  if (!isPlatformBrowser(this.platformId)) {
    return;
  }

  this.isDarkMode = !this.isDarkMode;

  document.documentElement.classList.toggle(
    'dark-theme',
    this.isDarkMode
  );

  document.body.classList.toggle(
    'dark-theme',
    this.isDarkMode
  );

  localStorage.setItem(
    'theme',
    this.isDarkMode ? 'dark' : 'light'
  );
}

async logout(): Promise<void> {
  await this.signalrService.stopConnection();
  this.accesoService.logout();
  this.estadoService.setLogueado(false);
  this.router.navigate(['/login']);
}
  
}