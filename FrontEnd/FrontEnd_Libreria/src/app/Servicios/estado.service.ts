import { Injectable, inject} from '@angular/core';
import { Router } from '@angular/router';
import { AccesoService } from './acceso.service';
import { SignalrService } from './signalr.service';
import { BehaviorSubject, Subscription, interval } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class EstadoService {

private timeout: any;
private readonly inactivityTime = 15 * 60 * 1000; // 15 minutos
private logueado = new BehaviorSubject<boolean>(false);
logueado$ = this.logueado.asObservable();
private router= inject(Router);
private accesoService= inject(AccesoService);
private signalRService= inject(SignalrService);
// estado.service.ts
private seguimiento?: Subscription;

iniciarSeguimiento() {
  this.detenerSeguimiento();                 // evita duplicados
  this.seguimiento = interval(30000).subscribe(() => { /* ... */ });
}

detenerSeguimiento() {
  this.seguimiento?.unsubscribe();
  this.seguimiento = undefined;
}

  private resetTimer(): void {
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.logoutPorInactividad(), this.inactivityTime);
  }

  private logoutPorInactividad(): void {
    alert('Sesión cerrada por inactividad.');
    this.signalRService.stopConnection();
    this.accesoService.logout();
    this.router.navigate(['/login']);
  }
  setLogueado(valor: boolean) {
  this.logueado.next(valor);
}

}
