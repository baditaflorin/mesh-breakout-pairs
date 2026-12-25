import { useEffect, useMemo, useState } from "react";
import {
  MeshNameInput,
  createClockSync,
  useExpiringClaim,
  useNamedPeer,
  useRoster,
  useSharedTimer,
  type MeshConfig,
  type YRoom,
} from "@baditaflorin/mesh-common";
import { nextRounds, pairsLeft, type Round } from "./rounds";

const DEFAULT_DURATION_MS = 5 * 60_000;
const FACILITATOR_TTL_MS = 90_000;

type Props = { room: YRoom | null; roomId?: string; config: MeshConfig };

export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function peerLabel(peerId: string, nameOf: (peerId: string) => string | undefined): string {
  return nameOf(peerId) || `Guest ${peerId.slice(0, 5)}`;
}

/** The rounds of this room, and who is behind each phone: a phone that reloads is the same person. */
function useRounds(room: YRoom | null, present: string[]) {
  const [, redraw] = useState(0);
  const rounds = room?.doc.getArray<Round>("mesh-breakout-pairs:rounds");
  const people = room?.doc.getMap<string>("mesh-breakout-pairs:people");

  useEffect(() => {
    if (!room || !rounds || !people) return;
    const changed = () => redraw((n) => n + 1);
    rounds.observe(changed);
    people.observe(changed);
    people.set(room.peerId, room.deviceId ?? room.peerId);
    return () => {
      rounds.unobserve(changed);
      people.unobserve(changed);
    };
  }, [room, rounds, people]);

  const personOf = (peerId: string) => people?.get(peerId) ?? peerId;
  const peerOf = new Map<string, string>();
  people?.forEach((person, peerId) => peerOf.set(person, peerId));
  present.forEach((peerId) => peerOf.set(personOf(peerId), peerId));
  const list = rounds?.toArray() ?? [];
  const here = present.map(personOf);
  return {
    list,
    here,
    me: room ? personOf(room.peerId) : "",
    peerOf: (person: string) => peerOf.get(person) ?? person,
    next: () => {
      const good = nextRounds(here, list);
      const round = good[Math.floor(Math.random() * good.length)];
      if (round) rounds?.push([round]);
    },
  };
}

export function Feature({ room, roomId = "default", config }: Props) {
  const namedPeer = useNamedPeer(config, room);
  const roster = useRoster(room);
  const clock = useMemo(() => createClockSync(room?.provider ?? null), [room?.provider]);
  const [durationMs, setDurationMs] = useState(DEFAULT_DURATION_MS);
  const facilitator = useExpiringClaim(room, "mesh-breakout-pairs:facilitator", FACILITATOR_TTL_MS);
  const timer = useSharedTimer(room, "mesh-breakout-pairs:timer", { durationMs, clock });
  const rounds = useRounds(room, roster.present);

  useEffect(() => () => clock.destroy(), [clock]);

  const isFacilitator = facilitator.isMine;
  const active = timer.state === "running";
  const canStart = Boolean(room && isFacilitator && roster.present.length >= 2);
  const nameOf = (person: string) => peerLabel(rounds.peerOf(person), namedPeer.nameOf);

  const round = rounds.list[rounds.list.length - 1];
  const myPair = round?.pairs.find((pair) => pair.includes(rounds.me));
  const partner = myPair?.find((person) => person !== rounds.me);
  const left = pairsLeft(rounds.here, rounds.list);
  const leftBefore = pairsLeft(rounds.here, rounds.list.slice(0, -1));

  const start = () => {
    if (!canStart) return;
    facilitator.refresh();
    rounds.next();
    timer.start(durationMs);
  };

  return (
    <main className="breakout-page">
      <section className="breakout-hero" aria-labelledby="breakout-title">
        <p className="eyebrow">Mesh Breakout Pairs</p>
        <h1 id="breakout-title">Good conversations, on rotation.</h1>
        <p>
          A lightweight facilitator console for pairing a room into two-person conversations. No
          meeting account, central host, or breakout-room server.
        </p>
        <span className={`presence ${room ? "is-live" : ""}`}>
          <span aria-hidden="true" />{" "}
          {!room
            ? "Joining room…"
            : roster.present.length > 1
              ? `${roster.present.length} people in this room`
              : "1 person in this room"}
        </span>
      </section>

      <section className="breakout-grid" aria-label="Breakout controls and pairings">
        <article className="card facilitator-card">
          <p className="eyebrow">Facilitator desk</p>
          <h2>
            {isFacilitator
              ? "You’re guiding this round"
              : facilitator.claimedBy
                ? "Facilitator is active"
                : "Claim the desk"}
          </h2>
          <p className="muted">
            The desk claim expires after 90 seconds of inactivity, so another participant can keep
            the room moving if needed.
          </p>
          {!isFacilitator && (
            <button
              type="button"
              onClick={facilitator.claim}
              disabled={!room || !facilitator.isFree}
            >
              {facilitator.claimedBy ? "Desk already claimed" : "Run this breakout"}
            </button>
          )}
          {isFacilitator && (
            <div className="desk-controls">
              <label>
                Conversation length
                <select
                  value={durationMs}
                  onChange={(event) => setDurationMs(Number(event.target.value))}
                  disabled={active}
                >
                  <option value={3 * 60_000}>3 minutes</option>
                  <option value={5 * 60_000}>5 minutes</option>
                  <option value={8 * 60_000}>8 minutes</option>
                  <option value={10 * 60_000}>10 minutes</option>
                </select>
              </label>
              <div className="control-row">
                <button className="primary" type="button" onClick={start} disabled={!canStart}>
                  {timer.state === "idle" ? "Start breakouts" : "Rotate pairs now"}
                </button>
                {timer.state === "running" && (
                  <button type="button" onClick={timer.pause}>
                    Pause
                  </button>
                )}
                {timer.state === "paused" && (
                  <button type="button" onClick={timer.resume}>
                    Resume
                  </button>
                )}
                {timer.state !== "idle" && (
                  <button className="quiet" type="button" onClick={timer.reset}>
                    End
                  </button>
                )}
              </div>
            </div>
          )}
        </article>

        <article className="card timer-card" aria-live="polite">
          <p className="eyebrow">This round</p>
          <p className="timer-state">
            {timer.state === "running" ? "Talk" : timer.state === "paused" ? "Paused" : "Ready"}
          </p>
          <output aria-label="Time remaining">
            {formatDuration(timer.remainingMs ?? durationMs)}
          </output>
          <p className="muted">
            {timer.state === "finished"
              ? "Time to rotate."
              : active
                ? "The shared clock keeps everyone aligned."
                : "A facilitator starts the shared round clock."}
          </p>
        </article>
      </section>

      <section className="card pairs-card" aria-labelledby="pairs-title">
        <div className="pairs-heading">
          <div>
            <p className="eyebrow">Round {Math.max(1, rounds.list.length)}</p>
            <h2 id="pairs-title">Your conversation map</h2>
          </div>
          {round && (
            <span className="partner-pill">
              {partner
                ? `Meet ${nameOf(partner)}`
                : round.rest === rounds.me
                  ? "You have a break"
                  : "You join in the next round"}
            </span>
          )}
        </div>
        {!round ? (
          <p className="empty">
            {rounds.here.length < 2
              ? "Invite at least one other person to create pairs."
              : "The pairs appear here when the facilitator starts."}
          </p>
        ) : (
          <>
            <ol className="pair-list">
              {round.pairs.map((pair, index) => (
                <li className={pair === myPair ? "is-mine" : ""} key={pair.join("-")}>
                  <span>#{index + 1}</span>
                  <strong>{pair.map(nameOf).join("  +  ")}</strong>
                  <small>Find each other</small>
                </li>
              ))}
              {round.rest && (
                <li className={round.rest === rounds.me ? "is-mine" : ""}>
                  <span>—</span>
                  <strong>{nameOf(round.rest)}</strong>
                  <small>Has a break this round</small>
                </li>
              )}
            </ol>
            <p className="muted" aria-live="polite">
              {left > 0
                ? `${left} ${left === 1 ? "pair has" : "pairs have"} not met yet.`
                : leftBefore > 0
                  ? "With this round everybody has met everybody. The next round begins again."
                  : "Everybody has met everybody, so the pairs have begun again."}
            </p>
          </>
        )}
      </section>

      <section className="identity-row card">
        <div>
          <p className="eyebrow">Your card</p>
          <h2>{namedPeer.myName || "Add your name"}</h2>
        </div>
        <MeshNameInput
          value={namedPeer.name}
          onChange={namedPeer.setName}
          ariaLabel="Your display name"
          placeholder="How should your partner call you?"
          maxLength={32}
        />
      </section>
      <p className="security-note">
        The room remembers who has met whom as long as one phone stays in it, and nobody meets the
        same person twice before everybody has met everybody. If people come or go, a pair can
        repeat sooner. The desk is a coordination tool, not an access-control boundary.
      </p>
    </main>
  );
}
