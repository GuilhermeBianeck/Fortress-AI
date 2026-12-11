import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Ban,
  Flag,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Shuffle,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { RoomInfo } from '@shared/protocol';
import type { CosmeticLoadout, EmoteId, MapId, WeaponId } from '@shared/types';
import { getAllMaps, getAllWeapons } from '@core/index';
import { getAssetUrl } from '@render/assetLoader';
import { PAGE_BACKDROPS, resolveMapRealmArt } from '@sprites/aaaArt';
import type { MultiplayerClient } from '../app/multiplayerClient';
import { getPlatformClient } from '../platform/platformClient';

export interface LobbyChatEntry {
  playerId: string;
  name: string;
  text: string;
  timestamp: number;
  emoteId?: EmoteId;
}

export interface LobbyViewProps {
  client: MultiplayerClient;
  cosmetics: CosmeticLoadout;
  defaultWeaponId: WeaponId;
  defaultCallsign?: string;
  onBack: () => void;
  room: RoomInfo | null;
  status: 'disconnected' | 'connecting' | 'connected';
  playerId: string | null;
  chatLog: LobbyChatEntry[];
  errorMsg: string | null;
}

const EMOTES: EmoteId[] = [
  'gg',
  'boom',
  'sweat',
  'taunt',
  'crown',
  'freeze',
  'bullseye',
  'tavern',
  'jester',
];

function resolveDefaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:3001';
  const queryWs = new URLSearchParams(window.location.search).get('ws');
  if (queryWs) return queryWs;
  const envUrl = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  }
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  const isNative =
    Boolean(cap?.isNativePlatform?.()) ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'ionic:';
  const host = window.location.hostname || 'localhost';
  if (isNative || host === 'www.fortressbattle.com' || host === 'fortressbattle.com') {
    return 'wss://api.fortressbattle.com';
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${host}:3001`;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  client,
  cosmetics,
  defaultWeaponId,
  defaultCallsign,
  onBack,
  room,
  status,
  playerId,
  chatLog,
  errorMsg,
}) => {
  const platform = getPlatformClient();
  const pSnap = useSyncExternalStore(platform.subscribe, platform.getSnapshot);
  const [wsUrl, setWsUrl] = useState(resolveDefaultWsUrl);
  const [playerName, setPlayerName] = useState(
    () =>
      pSnap.account?.displayName ||
      defaultCallsign?.trim() ||
      `King_${Math.floor(100 + Math.random() * 899)}`,
  );
  const [joinCode, setJoinCode] = useState('');
  const [mode, setMode] = useState<'1v1' | '2v2'>('1v1');
  const [mapId, setMapId] = useState<MapId>('floating_islands');
  const [weaponId, setWeaponId] = useState<WeaponId>(defaultWeaponId);
  const [chatInput, setChatInput] = useState('');
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [modNotice, setModNotice] = useState<string | null>(null);

  const maps = getAllMaps();
  const weapons = getAllWeapons();
  const selectedHostMap = maps.find((m) => m.id === mapId) ?? maps[0];
  const activeRoomMap = room ? maps.find((m) => m.id === room.mapId) : null;
  const chatDisabled = pSnap.isChildSafeMode || pSnap.account?.chatMode === 'emotes_only';

  const connectWithAuthTicket = useCallback(
    async (targetUrl: string, targetName: string) => {
      const ticket = await platform.issueWsTicket().catch(() => null);
      client.connect(targetUrl, targetName, cosmetics, undefined, ticket ?? undefined);
    },
    [client, cosmetics, platform],
  );

  const autoConnectTriggeredRef = useRef(false);
  useEffect(() => {
    if (status === 'disconnected' && !autoConnectTriggeredRef.current) {
      autoConnectTriggeredRef.current = true;
      void connectWithAuthTicket(wsUrl, playerName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const myPlayer = room?.players.find((p) => p.playerId === playerId) ?? null;
  const isHost = room !== null && room.hostId === playerId;
  const canStart =
    isHost &&
    room.players.some((p) => p.team === 'alpha') &&
    room.players.some((p) => p.team === 'bravo');

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    client.sendChat(chatInput.trim());
    setChatInput('');
  };

  return (
    <div className="royal-screen" data-testid="pvp-lobby-view">
      <img
        src={PAGE_BACKDROPS.lobby}
        alt=""
        aria-hidden="true"
        className="royal-screen-backdrop"
      />
      <div className="royal-screen-vignette" />

      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              client.send({ type: 'LEAVE_ROOM' });
              onBack();
            }}
            className="royal-btn-brass text-xs uppercase"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Menu</span>
          </button>
          <Users className="h-5 w-5 text-[#ffe187]" />
          <h1 className="royal-title text-base sm:text-xl">ROYAL PVP WAR ROOM</h1>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            data-testid="lobby-connection-status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-extrabold ${
              status === 'connected'
                ? 'border-[#7be2b0] bg-[#0b593c] text-[#e0fff0]'
                : status === 'connecting'
                  ? 'border-[#ffd269] bg-[#664512] text-[#fff4ce]'
                  : 'border-[#f79282] bg-[#6e1c17] text-[#ffe1dc]'
            }`}
          >
            {status === 'connected' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {status.toUpperCase()}
          </span>
          {status !== 'connected' && (
            <button
              type="button"
              onClick={() => void connectWithAuthTicket(wsUrl, playerName)}
              className="royal-btn-sapphire !min-h-[34px] text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reconnect</span>
            </button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div className="relative z-10 mx-5 mt-3 rounded-xl border-2 border-[#ff7366] bg-[#4b1214]/95 px-4 py-2 text-xs font-extrabold text-[#ffe1de]">
          {errorMsg}
        </div>
      )}

      <div className="relative z-10 mx-auto grid min-h-0 w-full max-w-6xl flex-1 grid-cols-1 content-start items-start gap-5 overflow-y-auto p-4 lg:grid-cols-12 lg:p-6">
        {!room ? (
          <>
            {/* Create Authoritative Room */}
            <section className="royal-parchment flex flex-col gap-4 p-5 lg:col-span-7">
              <h2 className="font-royal text-base font-black uppercase text-[#ffe694]">
                Host a Royal Match Room
              </h2>

              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="font-extrabold text-[#bfd4ee]">Commander Callsign</span>
                  <input
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    data-testid="lobby-name-input"
                    className="royal-input w-full px-3 py-2 text-sm font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-extrabold text-[#bfd4ee]">Battle Server (WebSocket)</span>
                  <div className="flex gap-1.5">
                    <input
                      value={wsUrl}
                      onChange={(e) => setWsUrl(e.target.value)}
                      data-testid="lobby-ws-url-input"
                      className="royal-input w-full px-3 py-2 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void connectWithAuthTicket(wsUrl, playerName)}
                      className="royal-btn-brass !min-h-[38px] px-3 text-xs"
                    >
                      Go
                    </button>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                <div>
                  <div className="mb-1 font-extrabold text-[#bfd4ee]">Mode</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['1v1', '2v2'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMode(m)}
                        className={
                          mode === m
                            ? 'royal-btn-sapphire !min-h-[38px] text-xs'
                            : 'royal-btn-parchment !min-h-[38px] text-xs font-bold'
                        }
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between font-extrabold text-[#bfd4ee]">
                    <span>Battlefield ({maps.length})</span>
                    <button
                      type="button"
                      onClick={() => {
                        const pool = maps.filter((m) => m.id !== mapId);
                        const pick = pool[Math.floor(Math.random() * pool.length)] ?? maps[0];
                        if (pick) setMapId(pick.id);
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#72e6ff] hover:text-white"
                      title="Roll random battlefield"
                    >
                      <Shuffle className="h-3 w-3" />
                      Random
                    </button>
                  </div>
                  <select
                    value={mapId}
                    onChange={(e) => setMapId(e.target.value as MapId)}
                    className="royal-input h-[38px] w-full px-2.5 text-xs font-bold"
                  >
                    {maps.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="mb-1 font-extrabold text-[#bfd4ee]">Starting Weapon</div>
                  <select
                    value={weaponId}
                    onChange={(e) => setWeaponId(e.target.value as WeaponId)}
                    className="royal-input h-[38px] w-full px-2.5 text-xs font-bold"
                  >
                    {weapons.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Painted Selected Battlefield Preview */}
              {selectedHostMap && (
                <div className="relative h-28 w-full overflow-hidden rounded-xl border-2 border-[#e7b546]/75 bg-[#071326] shadow-[0_6px_16px_rgba(0,0,0,0.5)]">
                  <img
                    src={resolveMapRealmArt(selectedHostMap.id)}
                    alt={selectedHostMap.name}
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050f22]/90 via-[#061228]/25 to-transparent" />
                  <div className="absolute inset-x-3 bottom-2 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-royal text-sm font-black text-[#fff3cc] drop-shadow">
                        {selectedHostMap.name}
                      </div>
                      <div className="truncate text-[11px] font-semibold text-[#cfe4fb]">
                        {selectedHostMap.description}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md border border-[#e3b046]/75 bg-[#061328]/90 px-2 py-0.5 text-[10px] font-black uppercase text-[#ffe59e]">
                      {selectedHostMap.hazardType}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={status !== 'connected'}
                onClick={() => client.createRoom(mode, mapId, weaponId)}
                data-testid="lobby-create-room-btn"
                className="royal-btn-emerald mt-1 w-full py-3 text-sm uppercase"
              >
                Create {mode} War Room
              </button>
            </section>

            {/* Join Room by Code */}
            <section className="royal-card-sapphire flex flex-col justify-between gap-4 p-5 lg:col-span-5">
              <div>
                <h2 className="font-royal text-base font-black uppercase text-[#5cf2a4]">
                  Join Existing Room
                </h2>
                <p className="mt-1 text-xs text-[#bfd4ee]">
                  Enter a 6-character royal invite code shared by the host to join or reconnect mid-battle.
                </p>
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="E.G. K7M2P9"
                  maxLength={6}
                  data-testid="lobby-join-code-input"
                  className="royal-input mt-4 w-full px-4 py-3 text-center font-mono text-2xl font-black uppercase tracking-[0.25em] text-[#0e2a4c]"
                />
                <button
                  type="button"
                  disabled={status !== 'connected' || joinCode.trim().length < 4}
                  onClick={() => client.joinRoom(joinCode.trim(), weaponId)}
                  data-testid="lobby-join-room-btn"
                  className="royal-btn-sapphire mt-3 w-full py-2.5 text-sm uppercase"
                >
                  Join Room
                </button>
              </div>
              <div className="royal-parchment-inset p-3 text-[11px] font-medium text-[#b6cfe9]">
                Server-authoritative 60 Hz physics engine validates turn ownership, enforces turn timers,
                and resyncs reconnecting commanders via compressed RLE terrain snapshots.
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Active Room Roster */}
            <section className="royal-parchment flex flex-col gap-4 p-5 lg:col-span-7">
              {activeRoomMap && (
                <div className="relative h-24 w-full overflow-hidden rounded-xl border border-[#e7b546]/70 bg-[#071326]">
                  <img
                    src={resolveMapRealmArt(activeRoomMap.id)}
                    alt={activeRoomMap.name}
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050f22]/90 via-[#061228]/45 to-[#050f22]/85" />
                  <div className="absolute inset-0 flex items-center justify-between px-4">
                    <div>
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#9be4ff]">
                        Selected Realm • {room.mode.toUpperCase()}
                      </div>
                      <div className="font-royal text-base font-black text-[#fff3cc]">
                        {activeRoomMap.name}
                      </div>
                    </div>
                    <span className="rounded-md border border-[#e3b046]/75 bg-[#061328]/90 px-2.5 py-1 text-[10px] font-black uppercase text-[#ffe59e]">
                      {activeRoomMap.hazardType}
                    </span>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4b144]/40 pb-3">
                <div>
                  <div className="text-[11px] font-extrabold uppercase text-[#9db8d6]">Room Code</div>
                  <div
                    className="font-mono text-3xl font-black tracking-[0.2em] text-[#ffe58f]"
                    data-testid="lobby-room-code"
                  >
                    {room.roomCode}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-[#e4b144] bg-[#08152b] px-3 py-1 text-xs font-extrabold text-[#ffe492]">
                    {room.mode.toUpperCase()}
                  </span>
                  {isHost ? (
                    <select
                      value={room.mapId}
                      onChange={(e) => client.setMap(e.target.value as MapId)}
                      className="royal-input px-2.5 py-1 text-xs font-bold"
                    >
                      {maps.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="rounded-md border border-[#e4b144]/60 bg-[#0a1b36] px-3 py-1 text-xs font-extrabold text-[#f2f7ff]">
                      {maps.find((m) => m.id === room.mapId)?.name}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['alpha', 'bravo'] as const).map((team) => (
                  <div
                    key={team}
                    className={`rounded-xl border-2 p-3 ${
                      team === 'alpha'
                        ? 'border-[#49b4ff] bg-[#0c2649]/90'
                        : 'border-[#f56c5d] bg-[#36141d]/90'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span
                        className={`font-royal text-xs font-black uppercase ${
                          team === 'alpha' ? 'text-[#8adfff]' : 'text-[#ffa399]'
                        }`}
                      >
                        {team === 'alpha' ? 'Ember Kingdom (Alpha)' : 'Ivory Kingdom (Bravo)'}
                      </span>
                      {myPlayer && myPlayer.team !== team && (
                        <button
                          type="button"
                          onClick={() => client.setTeam(team)}
                          className="royal-btn-brass !min-h-[28px] px-2 py-0.5 text-[10px]"
                        >
                          Switch
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {room.players
                        .filter((p) => p.team === team)
                        .map((p) => (
                          <div
                            key={p.playerId}
                            className="flex items-center justify-between rounded-lg border border-[#e0ae46]/45 bg-[#08152b]/95 px-2.5 py-2 text-xs"
                          >
                            <div>
                              <div className="font-extrabold text-[#f7faff]">
                                {p.name}{' '}
                                {p.playerId === room.hostId && (
                                  <span className="text-[10px] font-black text-[#ffe078]">(HOST)</span>
                                )}
                              </div>
                              <div className="text-[10px] font-semibold text-[#9bb6d4]">
                                {weapons.find((w) => w.id === p.weaponId)?.name}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {p.playerId !== playerId && (
                                <>
                                  <button
                                    type="button"
                                    title="Block / Mute Player"
                                    aria-label={`Mute ${p.name}`}
                                    onClick={async () => {
                                      await platform.blockPlayer(p.playerId);
                                      setBlockedIds((prev) => new Set(prev).add(p.playerId));
                                      setModNotice(`Muted ${p.name}.`);
                                    }}
                                    className="rounded border border-[#e0ae46]/55 bg-[#122647] p-1 text-[#ffe28c] hover:brightness-125"
                                  >
                                    <Ban className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Report Player for Abuse / Cheating"
                                    aria-label={`Report ${p.name}`}
                                    onClick={async () => {
                                      await platform.reportAbuse(
                                        p.playerId,
                                        'in_lobby_report',
                                        `Reported in room ${room.roomCode}`,
                                      );
                                      setModNotice(`Fair Play report filed for ${p.name}.`);
                                    }}
                                    className="rounded border border-[#ff7366]/65 bg-[#4b1214] p-1 text-[#ffb3ab] hover:brightness-125"
                                  >
                                    <Flag className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-black ${
                                  p.ready
                                    ? 'border-[#4ee89d] bg-[#0a3e2b] text-[#b8ffda]'
                                    : 'border-[#e0ae46]/50 bg-[#142542] text-[#bfd4ee]'
                                }`}
                              >
                                {p.ready ? 'READY' : 'WAITING'}
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Weapon picker + Ready / Start controls */}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[#e4b144]/40 pt-3">
                <select
                  value={myPlayer?.weaponId ?? weaponId}
                  onChange={(e) => {
                    const next = e.target.value as WeaponId;
                    setWeaponId(next);
                    client.setWeapon(next);
                  }}
                  className="royal-input h-[40px] px-3 text-xs font-bold"
                >
                  {weapons.map((w) => (
                    <option key={w.id} value={w.id}>
                      Weapon: {w.name}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => client.setReady(!(myPlayer?.ready ?? false))}
                    data-testid="lobby-ready-btn"
                    className={
                      myPlayer?.ready
                        ? 'royal-btn-parchment text-xs font-extrabold uppercase'
                        : 'royal-btn-emerald text-xs uppercase'
                    }
                  >
                    {myPlayer?.ready ? 'Unready' : 'Ready Up'}
                  </button>
                  {isHost && (
                    <button
                      type="button"
                      disabled={!canStart}
                      onClick={() => client.startMatch()}
                      data-testid="lobby-start-match-btn"
                      className="royal-btn-crimson text-xs uppercase"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Start Match</span>
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Lobby Chat & Quick Emotes */}
            <section className="royal-navy-panel flex flex-col overflow-hidden p-4 lg:col-span-5">
              <div className="mb-2 flex items-center gap-2 font-royal text-xs font-black uppercase text-[#ffe498]">
                <MessageSquare className="h-4 w-4 text-[#ffd269]" />
                <span>War Room Chat &amp; Quick-Emotes</span>
              </div>

              {modNotice && (
                <div className="mb-2 rounded border border-[#7be2b0]/50 bg-[#0b4b33] px-2.5 py-1 text-[11px] font-bold text-[#d8ffeb]">
                  {modNotice}
                </div>
              )}

              <div
                role="log"
                aria-live="polite"
                aria-label="War Room Chat Log"
                className="flex-1 space-y-1.5 overflow-y-auto rounded-lg border border-[#c69a4b]/60 bg-[#0a1d35] p-3 text-xs"
              >
                {chatLog.length === 0 && (
                  <div className="text-[#9fb6cc]">Salute your rival or flash a royal sticker!</div>
                )}
                {chatLog
                  .filter((entry) => !blockedIds.has(entry.playerId))
                  .map((entry, idx) => (
                    <div key={`${entry.timestamp}-${idx}`} className="flex items-center gap-2">
                      <span className="font-extrabold text-[#ffe187]">{entry.name}:</span>
                      {entry.emoteId ? (
                        <img
                          src={getAssetUrl(`emote_${entry.emoteId}`) ?? ''}
                          alt={entry.emoteId}
                          className="h-7 w-7"
                        />
                      ) : (
                        <span className="text-[#f4ebd3]">{entry.text}</span>
                      )}
                    </div>
                  ))}
              </div>

              <div className="mt-2 flex items-center justify-between gap-1">
                {EMOTES.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => client.sendEmote(em)}
                    className="rounded border border-[#c69a4b]/70 bg-[#0b213d] p-1 hover:brightness-125"
                    title={`Emote: ${em}`}
                  >
                    <img src={getAssetUrl(`emote_${em}`) ?? ''} alt={em} className="h-6 w-6" />
                  </button>
                ))}
              </div>

              {chatDisabled ? (
                <div
                  className="mt-2 flex items-center gap-2 rounded border border-[#7be2b0]/55 bg-[#0a3c29] px-3 py-2 text-[11px] font-bold text-[#d8ffec]"
                  data-testid="lobby-kid-safe-chat-notice"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>
                    {pSnap.isChildSafeMode
                      ? 'COPPA Kid-Safe Mode: Quick-Emotes Only (free-text chat disabled).'
                      : 'Emotes-Only Chat enabled in your Account preferences.'}
                  </span>
                </div>
              ) : (
                <form onSubmit={handleSendChat} className="mt-2 flex gap-2">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type message..."
                    aria-label="Send chat message"
                    data-testid="lobby-chat-input"
                    className="royal-input flex-1 px-3 py-1.5 text-xs font-semibold"
                  />
                  <button type="submit" aria-label="Send" className="royal-btn-gold !min-h-[36px] px-3">
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
