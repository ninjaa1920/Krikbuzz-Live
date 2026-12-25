import { useEffect, useRef, useState } from "react";

const WS_URL = import.meta.env.VITE_WS_URL;

export function useMatchSocket(
  matchId,
  onEvent,
  { enabled = true, initialSeq = 0 } = {}
) {
  const [connectionState, setConnectionState] = useState("connecting");
  const onEventRef = useRef(onEvent);
  const lastSeqRef = useRef(0);
  const hasConnectedOnceRef = useRef(false);

  // Always call the latest handler without reopening the socket
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  // Keep highest seen seq monotonic across initial snapshot & replays
  useEffect(() => {
    if (Number.isInteger(initialSeq) && initialSeq > lastSeqRef.current) {
      lastSeqRef.current = initialSeq;
    }
  }, [initialSeq]);

  // Reset tracked seq only when switching matches
  useEffect(() => {
    lastSeqRef.current = Number.isInteger(initialSeq) ? initialSeq : 0;
    hasConnectedOnceRef.current = false;
  }, [matchId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!enabled || !matchId || !WS_URL) return;

    let isActive = true;
    let socket = null;
    let reconnectTimer = null;

    function connect() {
      if (!isActive) return;
      setConnectionState("connecting");

      const params = new URLSearchParams({ matchId });
      if (hasConnectedOnceRef.current || lastSeqRef.current > 0) {
        params.set("since", String(lastSeqRef.current));
      }

      const url = `${WS_URL}?${params.toString()}`;
      socket = new WebSocket(url);

      socket.onopen = () => {
        if (!isActive) return;
        hasConnectedOnceRef.current = true;
        setConnectionState("connected");
      };

      socket.onmessage = (event) => {
        if (!isActive) return;
        try {
          const payload = JSON.parse(event.data);

          const incomingSeq = Number.isInteger(payload?.seq)
            ? payload.seq
            : Number.isInteger(payload?.data?.ball?.seq)
              ? payload.data.ball.seq
              : null;

          if (incomingSeq !== null && incomingSeq > lastSeqRef.current) {
            lastSeqRef.current = incomingSeq;
          }

          onEventRef.current?.(payload);
        } catch {
          // Ignore non-JSON frames
        }
      };

      socket.onclose = () => {
        if (!isActive) return;
        setConnectionState("disconnected");
        reconnectTimer = setTimeout(connect, 2000);
      };

      socket.onerror = () => {
        // onclose handles cleanup and reconnect
      };
    }

    connect();

    return () => {
      isActive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [matchId, enabled]);

  return { connectionState };
}