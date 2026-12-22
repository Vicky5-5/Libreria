// signalr.service.ts
import { Injectable } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { BehaviorSubject, Subject, Observable, defer, from } from 'rxjs';
import { ChatGrupal } from '../interface/ChatGrupal';
import { Grupo } from '../interface/Grupo';
import { MiembroGrupo } from '../interface/MiembroGrupo';

export interface MensajeChat {
  emisorId: string;
  usuarioDestinoId: string;
  nombre: string;
  mensaje: string;
  fecha: string;
}

@Injectable({ providedIn: 'root' })
export class SignalrService {

  private hubConnection?: signalR.HubConnection;
  private startPromise: Promise<void> | null = null;

  // ── Chat Privado ──
  private mensajeSubject = new Subject<MensajeChat>();
  mensajes$ = this.mensajeSubject.asObservable();

  private conectadosSubject = new BehaviorSubject<Set<string>>(new Set());
  conectados$ = this.conectadosSubject.asObservable();

  // ── Grupal ──
  private mensajeGrupoSubject = new Subject<ChatGrupal>();
  mensajesGrupo$ = this.mensajeGrupoSubject.asObservable();
  private grupoActualId: string | null = null;

  private agregadoAGrupoSubject = new Subject<Grupo>();
  agregadoAGrupo$ = this.agregadoAGrupoSubject.asObservable();

  private eliminadoDeGrupoSubject = new Subject<string>();
  eliminadoDeGrupo$ = this.eliminadoDeGrupoSubject.asObservable();

  private rolGrupoCambiadoSubject = new Subject<{ grupoId: string; admin: boolean }>();
  rolGrupoCambiado$ = this.rolGrupoCambiadoSubject.asObservable();

  // ── Conexión ──
  private buildConnection(): void {
    const conn = new signalR.HubConnectionBuilder()
      .withUrl('https://localhost:7105/chat', {
        accessTokenFactory: () => localStorage.getItem('token') ?? ''
      })
      .withAutomaticReconnect()
      .build();

    this.hubConnection = conn;

    // Chat Privado
    conn.on('RecibirMensaje', (data: MensajeChat) => {
      this.mensajeSubject.next(data);
    });

    // Agregado a un grupo
    conn.on('AgregadoAGrupo', (grupo: Grupo) => {
      this.agregadoAGrupoSubject.next(grupo);
    });

    conn.on('UsuarioConectado', (userId: string) => {
      const actual = new Set(this.conectadosSubject.value);
      actual.add(userId);
      this.conectadosSubject.next(actual);
    });

    conn.on('UsuarioDesconectado', (userId: string) => {
      const actual = new Set(this.conectadosSubject.value);
      actual.delete(userId);
      this.conectadosSubject.next(actual);
    });

    // Grupal
    conn.on('RecibirMensajeGrupo', (data: ChatGrupal) => {
      this.mensajeGrupoSubject.next(data);
    });

    // Tras una reconexión cambia el ConnectionId: hay que volver a unirse al grupo
    conn.onreconnected(async () => {
      try {
        const conectados = await conn.invoke<string[]>('ObtenerConectados');
        this.conectadosSubject.next(new Set(conectados));

        if (this.grupoActualId) {
          await conn.invoke('UnirseGrupo', { grupoId: this.grupoActualId });
        }
      } catch (err) {
        console.error('❌ Error tras reconexión:', err);
      }
    });
  }

  startConnection(): Promise<void> {
    const S = signalR.HubConnectionState;
    const state = this.hubConnection?.state;

    if (state === S.Connected) return Promise.resolve();
    if (this.startPromise) return this.startPromise;                  // ya hay un start en curso
    if (state && state !== S.Disconnected) return Promise.resolve();  // Connecting / Reconnecting

    this.buildConnection();
    const conn = this.hubConnection!;

    this.startPromise = conn.start()
      .then(async () => {
        console.log('✅ SignalR conectado');
        const conectados = await conn.invoke<string[]>('ObtenerConectados');
        this.conectadosSubject.next(new Set(conectados));
      })
      .catch(err => console.error('❌ Error SignalR:', err))
      .finally(() => { this.startPromise = null; });

    return this.startPromise;
  }

  // Cierra la conexión y limpia todo el estado de la sesión
  async stopConnection(): Promise<void> {
    // espera a que termine un start() en curso
    if (this.startPromise) {
      try { await this.startPromise; } catch { /* ignorar */ }
    }

    const conn = this.hubConnection;
    this.hubConnection = undefined;

    if (conn) {
      conn.off('RecibirMensaje');
      conn.off('AgregadoAGrupo');
      conn.off('UsuarioConectado');
      conn.off('UsuarioDesconectado');
      conn.off('RecibirMensajeGrupo');
      try { await conn.stop(); } catch { /* ya estaba cerrada */ }
    }

    // limpia el estado de la sesión anterior
    this.conectadosSubject.next(new Set());
    this.grupoActualId = null;
    this.startPromise = null;
  }

  // Espera a que la conexión esté lista; si está caída, la reabre
  private async ensureConnected(): Promise<void> {
    await this.startConnection();

    const S = signalR.HubConnectionState;
    for (let i = 0; i < 50; i++) { // hasta ~5s
      const s = this.hubConnection?.state;
      if (s !== S.Connecting && s !== S.Reconnecting) break;
      await new Promise(r => setTimeout(r, 100));
    }

    if (this.hubConnection?.state !== S.Connected) {
      throw new Error('No se pudo establecer la conexión con el servidor.');
    }
  }

  // Observable frío: no hace nada hasta el .subscribe()
  private invoke$<T>(metodo: string, ...args: any[]): Observable<T> {
    return defer(() =>
      from(this.ensureConnected().then(() => this.hubConnection!.invoke<T>(metodo, ...args)))
    );
  }

  // ── Chat Privado ──
  obtenerHistorial(otroUsuarioId: string): Promise<any[]> {
    if (!this.hubConnection) return Promise.resolve([]);
    return this.hubConnection.invoke<any[]>('ObtenerHistorial', otroUsuarioId);
  }

  enviarMensaje(data: { mensaje: string; usuarioDestinoId: string }): void {
    if (!this.hubConnection) return;
    this.hubConnection.invoke('EnviarMensajePrivado', data.usuarioDestinoId, data.mensaje)
      .catch(err => console.error(err));
  }

  // ── Grupal (Observables) ──
  obtenerMisGrupos(): Observable<Grupo[]> {
    return this.invoke$<Grupo[]>('ObtenerMisGrupos');
  }

  crearGrupo(nombre: string, descripcion?: string): Observable<string> {
    return this.invoke$<string>('CrearGrupo', nombre, descripcion ?? null);
  }

  unirseGrupo(grupoId: string): Observable<void> {
    this.grupoActualId = grupoId;
    return this.invoke$<void>('UnirseGrupo', { grupoId });
  }

  obtenerMiembrosGrupo(grupoId: string): Observable<MiembroGrupo[]> {
    return this.invoke$<MiembroGrupo[]>('ObtenerMiembrosGrupo', grupoId);
  }

  agregarMiembrosGrupo(grupoId: string, usuarioIds: string[]): Observable<string[]> {
    return this.invoke$<string[]>('AgregarMiembrosGrupo', grupoId, usuarioIds);
  }

  quitarMiembroGrupo(grupoId: string, usuarioId: string): Observable<void> {
    return this.invoke$<void>('QuitarMiembroGrupo', grupoId, usuarioId);
  }

  cambiarAdminGrupo(grupoId: string, usuarioId: string, esAdmin: boolean): Observable<void> {
    return this.invoke$<void>('CambiarAdminGrupo', grupoId, usuarioId, esAdmin);
  }

  salirGrupo(grupoId: string): Observable<void> {
    if (this.grupoActualId === grupoId) this.grupoActualId = null;
    return this.invoke$<void>('SalirGrupo', grupoId);
  }

  obtenerHistorialGrupo(grupoId: string): Observable<ChatGrupal[]> {
    return this.invoke$<ChatGrupal[]>('ObtenerHistorialGrupo', grupoId);
  }

  enviarMensajeGrupo(grupoId: string, mensaje: string): Observable<void> {
    return this.invoke$<void>('EnviarMensajeGrupo', grupoId, mensaje);
  }
}