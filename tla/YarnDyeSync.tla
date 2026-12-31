--------------------------- MODULE YarnDyeSync ---------------------------
(***************************************************************************)
(* A model of the sync of one item between phones and the server, as it is *)
(* built in src/sync.js, server/sync.js, src/upload.js and syncNow in      *)
(* src/ui/use-account.js. Each item syncs on its own, so one item is sufficient. *)
(*                                                                         *)
(* The model keeps each version of the item as a "write": its change time  *)
(* t, a delete mark, and the set of older writes that the phone had seen   *)
(* when it made the write (hist). This history is a ghost: the app does    *)
(* not keep it. The invariants use it to tell an old copy from a new one.  *)
(*                                                                         *)
(* The flags Bug* plant known bugs. The flags Fix* turn on proposed fixes. *)
(* tla/run.sh runs each configuration and compares the result with the    *)
(* expected result.                                                        *)
(***************************************************************************)
EXTENDS Integers, FiniteSets, TLC

CONSTANTS
    Dev,          \* the phones
    MaxWrites,    \* the number of edits and deletes in one behavior
    MaxTime,      \* the last value of the real clock
    Offsets,      \* the possible clock offsets of a phone (ms ahead of real time)
    MaxJumps,     \* the number of clock corrections (NTP steps) in one behavior
    MaxLoss,      \* the number of lost requests or answers in one behavior
    Bounded,      \* TRUE: the bounded upload of src/upload.js is in use
    FixStamp,     \* fix: stamp an edit with max(clock, old t + 1)
    FixBounded,   \* fix: the bounded upload also sends each item changed since the last sync
    BugNoWhere,   \* planted bug: the server upsert has no "where newer" clause
    BugStaleMerge,\* planted bug: the phone merges the answer into the copy it sent, not the current one
    BugNoTombstone,\* planted bug: a delete removes the item and keeps no tombstone
    SameMs,       \* TRUE: a phone can edit in the same ms as a write it has seen (FALSE: 1 ms or more later)
    UseFlush      \* TRUE: model the pagehide keepalive request

None == 0           \* write 0 is "no item"
Wid  == 0..MaxWrites

VARIABLES
    now,     \* real time
    off,     \* off[d]: clock offset of phone d
    jumps,   \* clock corrections so far
    nw,      \* number of writes so far
    W,       \* W[w]: [t, del, hist] of write w
    local,   \* local[d]: the write that phone d holds
    seen,    \* seen[d]: each write that phone d held (ghost)
    server,  \* the write that the server holds
    chan,    \* chan[d]: the sync request or answer of phone d
    late,    \* keepalive requests (pagehide) that the server can get at any later time
    acked,   \* writes that the server answered with 200 (ghost)
    loss,    \* lost messages so far
    from,    \* from[d]: phone clock at the start of the last completed sync (src/upload.js)
    fresh,   \* fresh[d]: the next sync is the first after the app started (full upload)
    chg      \* chg[d]: phone d has a change that it did not send yet (scheduler "dirty")

vars == <<now, off, jumps, nw, W, local, seen, server, chan, late, acked, loss, from, fresh, chg>>

Idle == [st |-> "idle"]

Max(a, b) == IF a > b THEN a ELSE b
Clock(d) == now + off[d]

Anc(x, y) == x # None /\ x \in W[y].hist     \* x is an older version that y replaced

(* wins(a, b) of src/sync.js: a beats b. b wins a full tie. *)
Beats(a, b) == W[a].t > W[b].t \/ (W[a].t = W[b].t /\ W[a].del /\ ~W[b].del)

(* The upsert of server/sync.js: excluded.t > t, or same t and excluded.deleted > deleted. *)
Upsert(s, w) ==
    IF w = None THEN s
    ELSE IF s = None \/ BugNoWhere THEN w
    ELSE IF Beats(w, s) THEN w ELSE s

(* mergeItems(local, server) of src/sync.js. *)
Merge(l, s) ==
    IF s = None THEN l
    ELSE IF l = None THEN s
    ELSE IF Beats(l, s) THEN l ELSE s

(* The body of one sync: the full upload, or the bounded upload of src/upload.js. *)
Body(d) ==
    IF local[d] = None THEN None
    ELSE IF ~Bounded \/ fresh[d] \/ from[d] = 0 THEN local[d]
    ELSE IF W[local[d]].t >= from[d] THEN local[d]
    ELSE IF FixBounded /\ chg[d] THEN local[d]
    ELSE None

TypeOK ==
    /\ now \in 0..MaxTime
    /\ nw \in Wid
    /\ local \in [Dev -> Wid]
    /\ server \in Wid
    /\ acked \subseteq Wid
    /\ late \subseteq Wid

Init ==
    /\ now = 0
    /\ off \in [Dev -> Offsets]
    /\ jumps = 0
    /\ nw = 0
    /\ W = [w \in Wid |-> [t |-> -1, del |-> FALSE, hist |-> {}, by |-> None, rt |-> -1]]
    /\ local = [d \in Dev |-> None]
    /\ seen = [d \in Dev |-> {}]
    /\ server = None
    /\ chan = [d \in Dev |-> Idle]
    /\ late = {}
    /\ acked = {}
    /\ loss = 0
    /\ from = [d \in Dev |-> 0]
    /\ fresh = [d \in Dev |-> TRUE]
    /\ chg = [d \in Dev |-> FALSE]

Tick == now < MaxTime /\ now' = now + 1 /\ UNCHANGED <<off, jumps, nw, W, local, seen, server, chan, late, acked, loss, from, fresh, chg>>

(* An NTP step: the clock of a phone moves to another offset. *)
Jump(d) ==
    /\ jumps < MaxJumps
    /\ \E o \in Offsets \ {off[d]} : off' = [off EXCEPT ![d] = o]
    /\ jumps' = jumps + 1
    /\ UNCHANGED <<now, nw, W, local, seen, server, chan, late, acked, loss, from, fresh, chg>>

(* stamp() of src/sync.js: t = Date.now(). FixStamp: t = max(Date.now(), old t + 1). *)
Stamp(d) == IF FixStamp /\ local[d] # None THEN Max(Clock(d), W[local[d]].t + 1) ELSE Clock(d)

(* A local edit. With no item on any phone yet, the edit makes the item. *)
NewWrite(d, isDel) ==
    /\ nw < MaxWrites
    /\ SameMs \/ \A x \in 1..nw : (W[x].by = d \/ x \in seen[d]) => W[x].rt < now
    /\ LET w == nw + 1
           h == IF local[d] = None THEN {} ELSE W[local[d]].hist \cup {local[d]}
       IN /\ nw' = w
          /\ W' = [W EXCEPT ![w] = [t |-> Stamp(d), del |-> isDel, hist |-> h, by |-> d, rt |-> now]]
          /\ seen' = [seen EXCEPT ![d] = @ \cup {w}]
          /\ local' = [local EXCEPT ![d] = IF isDel /\ BugNoTombstone THEN None ELSE w]
          /\ chg' = [chg EXCEPT ![d] = TRUE]
    /\ UNCHANGED <<now, off, jumps, server, chan, late, acked, loss, from, fresh>>

Edit(d) ==
    /\ \/ local[d] # None                      \* change the item, or add it again after a delete
       \/ nw = 0                               \* make the item (ids are random, so only once)
    /\ NewWrite(d, FALSE)

Delete(d) ==
    /\ local[d] # None /\ ~W[local[d]].del
    /\ NewWrite(d, TRUE)

(* syncNow starts: the scheduler sets dirty = false and sends the body. *)
Send(d) ==
    /\ chan[d] = Idle
    /\ chan' = [chan EXCEPT ![d] = [st |-> "req", w |-> Body(d), snap |-> local[d],
                                    start |-> IF Bounded THEN Clock(d) ELSE 0, dirty |-> chg[d]]]
    /\ chg' = [chg EXCEPT ![d] = FALSE]
    /\ UNCHANGED <<now, off, jumps, nw, W, local, seen, server, late, acked, loss, from, fresh>>

(* The pagehide keepalive request: the full body, no answer is read. *)
Flush(d) ==
    /\ UseFlush
    /\ local[d] # None
    /\ local[d] \notin late
    /\ late' = late \cup {local[d]}
    /\ UNCHANGED <<now, off, jumps, nw, W, local, seen, server, chan, acked, loss, from, fresh, chg>>

ServerGet(d) ==
    /\ chan[d].st = "req"
    /\ server' = Upsert(server, chan[d].w)
    /\ chan' = [chan EXCEPT ![d] = [st |-> "ans", w |-> chan[d].w, snap |-> chan[d].snap,
                                    start |-> chan[d].start, dirty |-> chan[d].dirty,
                                    s |-> Upsert(server, chan[d].w)]]
    /\ UNCHANGED <<now, off, jumps, nw, W, local, seen, late, acked, loss, from, fresh, chg>>

ServerGetLate ==
    /\ \E w \in late :
        /\ server' = Upsert(server, w)
        /\ late' = late \ {w}
    /\ UNCHANGED <<now, off, jumps, nw, W, local, seen, chan, acked, loss, from, fresh, chg>>

(* The answer comes back: merge it into the current local copy, as syncNow does with c2. *)
PhoneGet(d) ==
    /\ chan[d].st = "ans"
    /\ LET base == IF BugStaleMerge THEN chan[d].snap ELSE local[d]
           m == Merge(base, chan[d].s)
       IN /\ local' = [local EXCEPT ![d] = m]
          /\ seen' = [seen EXCEPT ![d] = IF m = None THEN @ ELSE @ \cup {m}]
    /\ acked' = IF chan[d].w = None THEN acked ELSE acked \cup {chan[d].w}
    /\ from' = IF Bounded THEN [from EXCEPT ![d] = chan[d].start] ELSE from
    /\ fresh' = IF Bounded THEN [fresh EXCEPT ![d] = FALSE] ELSE fresh
    /\ chan' = [chan EXCEPT ![d] = Idle]
    /\ UNCHANGED <<now, off, jumps, nw, W, server, late, loss, chg>>

(* A lost request or a lost answer: syncNow fails, the scheduler keeps dirty and tries again. *)
Lose(d) ==
    /\ chan[d].st \in {"req", "ans"}
    /\ loss < MaxLoss
    /\ loss' = loss + 1
    /\ chg' = [chg EXCEPT ![d] = @ \/ chan[d].dirty]
    /\ chan' = [chan EXCEPT ![d] = Idle]
    /\ UNCHANGED <<now, off, jumps, nw, W, local, seen, server, late, acked, from, fresh>>

(* The app starts again: the next sync is a full upload. *)
Restart(d) ==
    /\ Bounded
    /\ ~fresh[d]
    /\ fresh' = [fresh EXCEPT ![d] = TRUE]
    /\ UNCHANGED <<now, off, jumps, nw, W, local, seen, server, chan, late, acked, loss, from, chg>>

Next ==
    \/ Tick
    \/ \E d \in Dev : Jump(d) \/ Edit(d) \/ Delete(d) \/ Send(d) \/ Flush(d)
                      \/ ServerGet(d) \/ PhoneGet(d) \/ Lose(d) \/ Restart(d)
    \/ ServerGetLate

(* Fairness: the scheduler polls every 30 s while the app is visible, so each phone   *)
(* sends again and the server answers. Edits, clock steps and restarts are not fair. *)
Fairness ==
    /\ \A d \in Dev : WF_vars(Send(d)) /\ WF_vars(ServerGet(d)) /\ WF_vars(PhoneGet(d))
    /\ WF_vars(ServerGetLate)

Spec == Init /\ [][Next]_vars /\ Fairness

(* The phones are interchangeable: TLC can use this for the safety runs. *)
Sym == Permutations(Dev)

-----------------------------------------------------------------------------
(* Invariant 1: no acknowledged edit is lost. The server never holds an older *)
(* version of a write that it acknowledged. A concurrent edit can still win:  *)
(* that is the "newest change wins" rule, not a loss.                         *)
NoLostAck == \A a \in acked : ~Anc(server, a)

(* Invariant 2: no deleted item comes back. A phone that saw a delete never   *)
(* shows a version from before that delete again.                             *)
NoResurrect ==
    \A d \in Dev : \A x \in seen[d] : W[x].del => ~Anc(local[d], x)

(* Action property: a phone never goes back to an older version of its copy.  *)
NoLocalRollback == [][\A d \in Dev : ~Anc(local'[d], local[d])]_vars

(* Liveness 3: when the edits stop, every phone and the server hold the same version. *)
Converge == <>[](\A d \in Dev : local[d] = server)
=============================================================================
