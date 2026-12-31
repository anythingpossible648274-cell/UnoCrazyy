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
    this.queue = [];
    this.connect();
  }

  getSocketUrl() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${location.host}/ws`;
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

    this.ws.addEventListener('open', () => {
      this.reconnectAttempts = 0;
      this.onStatus('connected');

      // Flush queued messages
      while (this.queue.length > 0) {
        const msg = this.queue.shift();
        this.ws.send(JSON.stringify(msg));
      }

      // Attempt session reconnect if we have an active room token
      const savedCode = sessionStorage.getItem('uno_room_code');
      const savedToken = sessionStorage.getItem('uno_player_token');
      if (savedCode && savedToken) {
        this.send({ type: 'reconnect', code: savedCode, token: savedToken });
      }
    });

    this.ws.addEventListener('message', (evt) => {
      let data;
      try {
        data = JSON.parse(evt.data);
      } catch {
        return;
      }
      this.onMessage(data);
    });

    this.ws.addEventListener('close', () => {
      this.onStatus('disconnected');
      if (this.shouldReconnect) this.scheduleReconnect();
    });

    this.ws.addEventListener('error', () => {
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
      this.ws.send(JSON.stringify(payload));
    } else {
      this.queue.push(payload);
    }
  }
}

window.UnoNetwork = UnoNetwork;
