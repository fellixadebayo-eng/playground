import Peer, { DataConnection } from 'peerjs';
import {
  UndercoverAction,
  UndercoverGameState,
  UndercoverPeerEnvelope,
} from './types';

// ============================================================================
// LAPISAN SINKRONISASI PEER-TO-PEER (WEBRTC / PEERJS) — TANPA DATABASE
// ============================================================================
// Arsitektur:
// - Host awal membuka Peer ID: `fellix-uc-<ROOM_CODE>`.
// - Pemain lain membuka Peer ID: `fellix-uc-<ROOM_CODE>-<PLAYER_ID>` lalu
//   menghubungi Peer ID Host.
// - Saat terjadi Random Host Failover (Host tereliminasi), `state.hostId`
//   berpindah ke pemain hidup terpilih. Perangkat Host baru langsung menerima
//   aksi dan menyiarkan state, sementara perangkat lain otomatis terhubung ke
//   `peerId` Host baru tersebut.
// ============================================================================

export type P2PConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error';

export interface UndercoverP2PCallbacks {
  onStatusChange: (status: P2PConnectionStatus, info?: string) => void;
  onStateReceived: (state: UndercoverGameState) => void;
  onActionReceived: (action: UndercoverAction) => void;
}

export function buildHostPeerId(roomCode: string): string {
  return `fellix-uc-${roomCode.toUpperCase()}`;
}

export function buildClientPeerId(roomCode: string, playerId: string): string {
  return `fellix-uc-${roomCode.toUpperCase()}-${playerId}`;
}

export class UndercoverP2PManager {
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private myPeerId = '';
  private targetHostPeerId = '';
  private callbacks: UndercoverP2PCallbacks;
  private destroyed = false;

  constructor(callbacks: UndercoverP2PCallbacks) {
    this.callbacks = callbacks;
  }

  public getPeerId(): string {
    return this.myPeerId;
  }

  /** Memulai room baru sebagai Host awal */
  public startAsHost(roomCode: string): Promise<string> {
    this.destroy();
    this.destroyed = false;
    const peerId = buildHostPeerId(roomCode);
    this.myPeerId = peerId;
    this.targetHostPeerId = peerId;
    this.callbacks.onStatusChange('connecting', 'Membuka koneksi room P2P...');

    return new Promise((resolve, reject) => {
      const peer = new Peer(peerId);
      this.peer = peer;

      peer.on('open', (id) => {
        if (this.destroyed) return;
        this.myPeerId = id;
        this.callbacks.onStatusChange('connected', `Room aktif (${roomCode})`);
        resolve(id);
      });

      peer.on('connection', (conn) => {
        this.registerConnection(conn);
      });

      peer.on('error', (err) => {
        if (this.destroyed) return;
        this.callbacks.onStatusChange(
          'error',
          `Koneksi P2P bermasalah: ${err.type || err.message}`
        );
        reject(err);
      });
    });
  }

  /** Bergabung ke room yang sudah dibuat Host */
  public joinRoom(
    roomCode: string,
    playerId: string,
    playerName: string
  ): Promise<string> {
    this.destroy();
    this.destroyed = false;
    const myId = buildClientPeerId(roomCode, playerId);
    const hostPeerId = buildHostPeerId(roomCode);
    this.myPeerId = myId;
    this.targetHostPeerId = hostPeerId;
    this.callbacks.onStatusChange('connecting', `Menghubungi room ${roomCode}...`);

    return new Promise((resolve, reject) => {
      const peer = new Peer(myId);
      this.peer = peer;

      peer.on('open', (id) => {
        if (this.destroyed) return;
        this.myPeerId = id;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.registerConnection(conn, () => {
          this.callbacks.onStatusChange('connected', `Terhubung ke room ${roomCode}`);
          this.sendActionToHost({
            type: 'JOIN_REQUEST',
            player: { id: playerId, peerId: id, name: playerName },
          });
          resolve(id);
        });
      });

      // Tetap terima koneksi masuk untuk keperluan Random Host Failover
      peer.on('connection', (conn) => {
        this.registerConnection(conn);
      });

      peer.on('error', (err) => {
        if (this.destroyed) return;
        const msg =
          err.type === 'peer-unavailable'
            ? `Room ${roomCode} tidak ditemukan atau Host belum aktif.`
            : `Koneksi gagal: ${err.message || err.type}`;
        this.callbacks.onStatusChange('error', msg);
        reject(new Error(msg));
      });
    });
  }

  /** Menjaga koneksi saat Random Host Failover berpindah perangkat */
  public ensureConnectedToHost(
    newHostPeerId: string,
    isSelfNewHost: boolean,
    allPeerIds: string[]
  ) {
    if (!this.peer || this.destroyed) return;
    this.targetHostPeerId = newHostPeerId;

    if (isSelfNewHost) {
      for (const peerId of allPeerIds) {
        if (!peerId || peerId === this.myPeerId) continue;
        const existing = this.connections.get(peerId);
        if (!existing || !existing.open) {
          const conn = this.peer.connect(peerId, { reliable: true });
          this.registerConnection(conn);
        }
      }
      this.callbacks.onStatusChange('connected', 'Anda mengambil alih kendali Host');
    } else if (newHostPeerId && newHostPeerId !== this.myPeerId) {
      const existing = this.connections.get(newHostPeerId);
      if (!existing || !existing.open) {
        const conn = this.peer.connect(newHostPeerId, { reliable: true });
        this.registerConnection(conn, () => {
          this.callbacks.onStatusChange('connected', 'Terhubung ke Host baru');
        });
      }
    }
  }

  private registerConnection(conn: DataConnection, onOpen?: () => void) {
    conn.on('open', () => {
      this.connections.set(conn.peer, conn);
      onOpen?.();
    });

    conn.on('data', (raw) => {
      const envelope = raw as UndercoverPeerEnvelope;
      if (!envelope || typeof envelope !== 'object') return;
      if (envelope.kind === 'STATE_SYNC') {
        this.callbacks.onStateReceived(envelope.state);
      } else if (envelope.kind === 'ACTION') {
        this.callbacks.onActionReceived(envelope.action);
      }
    });

    conn.on('close', () => {
      this.connections.delete(conn.peer);
    });

    conn.on('error', () => {
      this.connections.delete(conn.peer);
    });
  }

  /** Host menyiarkan state terbaru ke seluruh pemain terhubung */
  public broadcastState(state: UndercoverGameState) {
    const payload: UndercoverPeerEnvelope = { kind: 'STATE_SYNC', state };
    this.connections.forEach((conn) => {
      if (conn.open) {
        try {
          conn.send(payload);
        } catch {
          // Abaikan koneksi terputus sesaat
        }
      }
    });
  }

  /** Pemain mengirim aksi ke perangkat Host saat ini */
  public sendActionToHost(action: UndercoverAction) {
    const payload: UndercoverPeerEnvelope = { kind: 'ACTION', action };
    const hostConn = this.connections.get(this.targetHostPeerId);
    if (hostConn && hostConn.open) {
      hostConn.send(payload);
      return;
    }

    if (this.peer && !this.destroyed && this.targetHostPeerId) {
      const conn = this.peer.connect(this.targetHostPeerId, { reliable: true });
      this.registerConnection(conn, () => {
        if (conn.open) {
          conn.send(payload);
        }
      });
    }
  }

  public destroy() {
    this.destroyed = true;
    this.connections.forEach((conn) => {
      try {
        conn.close();
      } catch {
        // Abaikan
      }
    });
    this.connections.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Abaikan
      }
      this.peer = null;
    }
  }
}
