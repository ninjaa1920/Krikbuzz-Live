import { useEffect, useRef, useState } from "react";

const WS_URL = import.meta.env.VITE_WS_URL;

export function useMatchSocket(matchId, onEvent) {
  const [connectionState, setConnectionState] = useState("connecting");
  const onEventRef = useRef(onEvent);

  // Always call the latest event handler without reopening the socket
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!matchId || !WS_URL) return;

    let isActive = true;
    let socket = null;
    let reconnectTimer = null;

    function connect() {
      if (!isActive) return;
      setConnectionState("connecting");

      const url = `${WS_URL}?matchId=${encodeURIComponent(matchId)}`;
      socket = new WebSocket(url);

      socket.onopen = () => {
        if (!isActive) return;
        setConnectionState("connected");
      };

      socket.onmessage = (event) => {
        if (!isActive) return;
        try {
          const payload = JSON.parse(event.data);
          onEventRef.current?.(payload);
        } catch {
          // Ignore non-JSON frames
        }
      };

      socket.onclose = () => {
        if (!isActive) return;
        setConnectionState("disconnected");
        reconnectTimer = setTimeout(connect, 2500);
      };

      socket.onerror = () => {
        // onclose will handle cleanup and reconnect
      };
    }

    connect();

    return () => {
      isActive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [matchId]);

  return { connectionState };
}