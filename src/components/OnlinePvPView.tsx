import React, { useEffect, useRef, useState } from "react";
import { BladeBuild, CareerSaveData, LaunchParams, StadiumId } from "@/types/game";
import { STADIUMS, getStadiumById } from "@/data/partsCatalog";
import { ArenaViewport } from "@/engine/ArenaViewport";
import { ControlInput } from "@/engine/BattlePhysics";
import { Globe, Radio, Users, Wifi, WifiOff } from "lucide-react";

interface OnlinePvPViewProps {
  save: CareerSaveData;
  onRecordOnlineWin: (won: boolean) => void;
}

const DEFAULT_REMOTE_BUILD: BladeBuild = {
  name: "Net Rival Garuda",
  layerId: "vortex_garuda",
  discId: "outer_omega",
  tipId: "tip_bearing_sharp",
  spinDirection: "ccw",
};

export const OnlinePvPView: React.FC<OnlinePvPViewProps> = ({ save, onRecordOnlineWin }) => {
  const [roomCode, setRoomCode] = useState("BLADE-01");
  const [stadiumId, setStadiumId] = useState<StadiumId>("cyber_caldera");
  const [transport, setTransport] = useState<"idle" | "ws" | "broadcast">("idle");
  const [statusMsg, setStatusMsg] = useState("Enter a Room Code and Connect to battle another browser window or LAN peer.");
  const [peerConnected, setPeerConnected] = useState(false);
  const [peerName, setPeerName] = useState("Remote Challenger");
  const [peerBuild, setPeerBuild] = useState<BladeBuild>(DEFAULT_REMOTE_BUILD);
  const [matchKey, setMatchKey] = useState(1);
  const [remoteLaunchTrigger, setRemoteLaunchTrigger] = useState<LaunchParams | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const remoteInputRef = useRef<ControlInput>({
    moveX: 0,
    moveZ: 0,
    dash: false,
    special: false,
  });

  const disconnect = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (bcRef.current) {
      bcRef.current.close();
      bcRef.current = null;
    }
    setTransport("idle");
    setPeerConnected(false);
    setStatusMsg("Disconnected from Online Arena.");
  };

  useEffect(() => {
    return () => disconnect();
  }, []);

  const connectRoom = () => {
    disconnect();
    const code = roomCode.trim().toUpperCase() || "BLADE-01";
    setRoomCode(code);
    setStatusMsg(`Connecting to WebSocket PvP Relay (ws://localhost:5176) room ${code}...`);

    // Always open same-origin BroadcastChannel as local multi-tab backup & instant sync
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(`hyper-blade-pvp-${code}`);
      bcRef.current = bc;
      bc.onmessage = (ev) => handleIncomingMessage(ev.data);
      bc.postMessage({ type: "peer_hello", name: save.p1Build.name, build: save.p1Build });
    }

    try {
      const ws = new WebSocket("ws://localhost:5176");
      wsRef.current = ws;

      const wsTimeout = window.setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          ws.close();
          setTransport("broadcast");
          setStatusMsg(`Relay offline — using Multi-Tab BroadcastChannel for room ${code}. Open a second tab to battle!`);
        }
      }, 1400);

      ws.onopen = () => {
        window.clearTimeout(wsTimeout);
        setTransport("ws");
        setStatusMsg(`Connected to Online Relay Room [${code}]. Waiting for peer or ready for Sparring Bot.`);
        ws.send(JSON.stringify({ type: "join", roomCode: code, name: save.p1Build.name, build: save.p1Build }));
      };

      ws.onmessage = (ev) => {
        try {
          handleIncomingMessage(JSON.parse(ev.data));
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        window.clearTimeout(wsTimeout);
        setTransport("broadcast");
        setStatusMsg(`Multi-Tab Channel active for [${code}]. Open a second browser tab & join ${code} to PvP!`);
      };
    } catch {
      setTransport("broadcast");
      setStatusMsg(`Multi-Tab Channel active for [${code}].`);
    }
  };

  const handleIncomingMessage = (msg: any) => {
    if (!msg) return;
    if (msg.type === "joined") {
      if (msg.playersCount >= 2) {
        setPeerConnected(true);
        setStatusMsg(`Room [${msg.roomCode}] Full (2/2) — Peer synchronized!`);
      }
    } else if (msg.type === "peer_state" || msg.type === "peer_hello") {
      setPeerConnected(true);
      if (msg.name) setPeerName(msg.name);
      if (msg.build) setPeerBuild(msg.build);
      setStatusMsg(`Peer [${msg.name ?? "Challenger"}] linked cleanly! Ready to launch.`);
      if (msg.type === "peer_hello" && bcRef.current) {
        bcRef.current.postMessage({ type: "peer_state", name: save.p1Build.name, build: save.p1Build });
      }
    } else if (msg.type === "input" && msg.input) {
      remoteInputRef.current = {
        moveX: msg.input.moveX ?? 0,
        moveZ: msg.input.moveZ ?? 0,
        dash: Boolean(msg.input.dash || remoteInputRef.current.dash),
        jump: Boolean(msg.input.jump || remoteInputRef.current.jump),
        special: Boolean(msg.input.special || remoteInputRef.current.special),
      };
    } else if (msg.type === "launch" && msg.launch) {
      setRemoteLaunchTrigger(msg.launch);
    } else if (msg.type === "rematch") {
      setMatchKey((k) => k + 1);
    } else if (msg.type === "peer_left") {
      setPeerConnected(false);
      setStatusMsg("Peer disconnected — standing by or sparring fallback.");
    }
  };

  const sendNetPayload = (payload: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
    if (bcRef.current) {
      bcRef.current.postMessage(payload);
    }
  };

  const stadium = getStadiumById(stadiumId);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-slate-900/85 border border-cyan-500/30 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-cyan-300 font-display font-bold uppercase text-sm">
            <Globe className="w-5 h-5" /> Online PvP Lobby
          </div>

          <input
            type="text"
            value={roomCode}
            maxLength={12}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            placeholder="ROOM CODE"
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono-tech font-bold text-white w-32"
          />

          <select
            value={stadiumId}
            onChange={(e) => {
              setStadiumId(e.target.value as StadiumId);
              setMatchKey((k) => k + 1);
            }}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
          >
            {STADIUMS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {transport === "idle" ? (
            <button
              onClick={connectRoom}
              className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-xs uppercase cursor-pointer flex items-center gap-1.5"
            >
              <Wifi className="w-3.5 h-3.5" /> Join / Host Room
            </button>
          ) : (
            <button
              onClick={disconnect}
              className="px-4 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 font-display font-bold text-xs uppercase cursor-pointer flex items-center gap-1.5"
            >
              <WifiOff className="w-3.5 h-3.5" /> Leave Room
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold ${
              peerConnected
                ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-300"
                : transport !== "idle"
                ? "bg-amber-500/15 border border-amber-400/30 text-amber-300"
                : "bg-slate-950 border border-slate-800 text-slate-400"
            }`}
          >
            {peerConnected ? <Users className="w-3.5 h-3.5" /> : <Radio className="w-3.5 h-3.5" />}
            {peerConnected ? `PEER LINKED: ${peerName}` : statusMsg}
          </span>
        </div>
      </div>

      <ArenaViewport
        stadium={stadium}
        p1Build={save.p1Build}
        p1Upgrades={save.upgrades}
        p2Build={peerBuild}
        p2Upgrades={save.upgrades}
        p1Name={`${save.p1Build.name} (YOU)`}
        p2Name={peerConnected ? peerName : "Net Bot Fallback"}
        p2Mode={peerConnected ? "online_remote" : "ai"}
        aiDifficulty={0.78}
        remoteInputRef={remoteInputRef}
        remoteLaunchTrigger={remoteLaunchTrigger}
        matchKey={matchKey}
        onLocalInput={(input, launch) => {
          if (launch) sendNetPayload({ type: "launch", launch });
          else sendNetPayload({ type: "input", input });
        }}
        onMatchFinish={(res) => onRecordOnlineWin(res.winner === "p1")}
        onRematch={() => {
          sendNetPayload({ type: "rematch" });
          setMatchKey((k) => k + 1);
        }}
      />
    </div>
  );
};
