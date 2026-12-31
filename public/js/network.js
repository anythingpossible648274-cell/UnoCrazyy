/**
 * UNO Royale — WebSocket Multiplayer Client with Auto-Reconnect
 */
class UnoNetwork {
  constructor(onMessage, onStatus) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.ws = null;
    this.reconnectAttempts = 0;
    this.shouldReconnect = true;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.pongTimeout = null;
    this.queue = [];
    this.connect();

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.connect();
      } else {
        this.sendPing();
        const savedCode = sessionStorage.getItem('uno_room_code');
        if (savedCode) this.send({ type: 'sync_state' });
      }
    });
  }

  getSocketUrl() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${location.host}/ws`;
  }

  startHeartbeat() {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      this.sendPing();
    }, 18000);
  }

  stopHeartbeat() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
  }

  sendPing() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify({ type: 'ping' }));
    } catch {
      this.forceReconnect();
      return;
    }
    if (this.pongTimeout) clearTimeout(this.pongTimeout);
    this.pongTimeout = setTimeout(() => {
      this.pongTimeout = null;
      this.forceReconnect();
    }, 10000);
  }

  handlePong() {
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
  }

  forceReconnect() {
    this.stopHeartbeat();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.onStatus('disconnected');
    if (this.shouldReconnect) this.scheduleReconnect();
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.onStatus('connecting');
    try {
      this.ws = new WebSocket(this.getSocketUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }

    const sock = this.ws;

    sock.addEventListener('open', () => {
      if (this.ws !== sock) return;
      this.reconnectAttempts = 0;
      this.onStatus('connected');
      this.startHeartbeat();

      // Flush queued messages (drop stale pings)
      while (this.queue.length > 0) {
        const msg = this.queue.shift();
        if (msg.type === 'ping') continue;
        sock.send(JSON.stringify(msg));
      }

      // Attempt session reconnect if we have an active room token
      const savedCode = sessionStorage.getItem('uno_room_code');
      const savedToken = sessionStorage.getItem('uno_player_token');
      if (savedCode && savedToken) {
        this.send({ type: 'reconnect', code: savedCode, token: savedToken });
      }
    });

    sock.addEventListener('message', (evt) => {
      if (this.ws !== sock) return;
      let data;
      try {
        data = JSON.parse(evt.data);
      } catch {
        return;
      }
      this.onMessage(data);
    });

    sock.addEventListener('close', () => {
      if (this.ws !== sock) return;
      this.stopHeartbeat();
      this.ws = null;
      this.onStatus('disconnected');
      if (this.shouldReconnect) this.scheduleReconnect();
    });

    sock.addEventListener('error', () => {
      // handled via close
    });
  }

  scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectAttempts++;
    const delay = Math.min(5000, 600 * Math.pow(1.4, this.reconnectAttempts));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        this.queue.push(payload);
        this.forceReconnect();
      }
    } else if (payload.type !== 'ping' && payload.type !== 'sync_state') {
      this.queue.push(payload);
    }
  }
}

window.UnoNetwork = UnoNetwork;
