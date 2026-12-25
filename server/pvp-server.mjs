import { WebSocketServer } from "ws";

const PORT = Number(process.env.PVP_PORT || 5176);
const wss = new WebSocketServer({ port: PORT });

/** @type {Map<string, Set<{ ws: any; role: "p1" | "p2"; build?: any; name?: string }>>} */
const rooms = new Map();

function broadcast(roomCode, senderWs, payload) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const raw = JSON.stringify(payload);
  for (const client of room) {
    if (client.ws !== senderWs && client.ws.readyState === 1) {
      client.ws.send(raw);
    }
  }
}

wss.on("connection", (ws) => {
  let joinedRoom = null;
  let assignedRole = "p1";

  ws.on("message", (buf) => {
    let msg;
    try {
      msg = JSON.parse(buf.toString());
    } catch {
      return;
    }

    if (msg.type === "join") {
      const code = String(msg.roomCode || "BLADE01").toUpperCase().slice(0, 12);
      if (!rooms.has(code)) rooms.set(code, new Set());
      const room = rooms.get(code);

      if (room.size >= 2) {
        ws.send(JSON.stringify({ type: "error", message: "Room is full (2/2 players)." }));
        return;
      }

      const hasP1 = Array.from(room).some((c) => c.role === "p1");
      assignedRole = hasP1 ? "p2" : "p1";
      joinedRoom = code;

      const entry = { ws, role: assignedRole, build: msg.build, name: msg.name };
      room.add(entry);

      ws.send(
        JSON.stringify({
          type: "joined",
          roomCode: code,
          role: assignedRole,
          playersCount: room.size,
        })
      );

      // Sync existing peer builds both ways
      for (const peer of room) {
        if (peer.ws !== ws) {
          ws.send(
            JSON.stringify({
              type: "peer_state",
              role: peer.role,
              build: peer.build,
              name: peer.name,
            })
          );
          if (peer.ws.readyState === 1) {
            peer.ws.send(
              JSON.stringify({
                type: "peer_state",
                role: assignedRole,
                build: msg.build,
                name: msg.name,
              })
            );
          }
        }
      }
      return;
    }

    if (joinedRoom && (msg.type === "input" || msg.type === "launch" || msg.type === "rematch" || msg.type === "build")) {
      broadcast(joinedRoom, ws, { ...msg, fromRole: assignedRole });
    }
  });

  ws.on("close", () => {
    if (!joinedRoom) return;
    const room = rooms.get(joinedRoom);
    if (!room) return;
    for (const c of room) {
      if (c.ws === ws) room.delete(c);
    }
    broadcast(joinedRoom, ws, { type: "peer_left" });
    if (room.size === 0) rooms.delete(joinedRoom);
  });
});

console.log(`[HYPER BLADE ZERO] Online PvP WebSocket Relay listening on ws://localhost:${PORT}`);
