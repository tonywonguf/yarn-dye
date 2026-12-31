# TLA+ model of sync

This folder holds a TLA+ model of the sync between phones and the server. TLA+ is a language that describes a system as states and steps. TLC is the model checker for TLA+. TLC tries each order of steps on a small scale and stops at the first state that breaks a property.

The model describes `src/sync.js`, `server/sync.js`, `src/upload.js`, `src/data.js` and `syncNow` in `src/ui/use-account.js`. `FixStamp` and `FixBounded` are TRUE in the code: `tick()` in `src/sync.js` is `Stamp` in the model, and `changed` in `src/data.js` is `chg`. Each item syncs on its own, so the model has one item, two phones and the server.

## How to run TLC

You must have Java 11 or later and `tla2tools.jar`. The script looks for the jar at `~/.local/share/tla/tla2tools.jar`. Set `TLA_JAR` to use a different path.

```
sh tla/run.sh                 # all configurations, about 5 hours (fixed takes 4)
sh tla/run.sh bug-nowhere     # one configuration
TLA_XMX=2g sh tla/run.sh      # more Java memory for the large models
```

The script writes the TLC log of each configuration to `$TLA_OUT/NAME/tlc.log` (default `/tmp/yarn-dye-tla`). It prints one line for each configuration and exits with 0 only when each result is the expected result.

## What the model contains

The model keeps each version of the item as a write. A write has a change time `t`, a delete mark, and `hist`: the set of older writes that the phone saw when it made the write. The app does not keep `hist`. The model uses it only in the properties, to tell an older version from a newer version. A variable of this type is an auxiliary variable (learntla.com, "Auxiliary Variables").

These steps can occur in each order:

1. A phone makes, changes or deletes the item. `stamp()` gives the change time from the phone clock.
2. A phone sends a sync. The server applies the upsert of `server/sync.js` and answers with its copy.
3. The phone merges the answer into the copy that it holds at that time (`mergeItems`, `applyItems`).
4. A request or an answer is lost. The scheduler keeps the "dirty" mark and sends again.
5. The page sends a keepalive request on page hide. The server can get it at a later time.
6. The real clock moves on 1 ms. A phone clock can be ahead, and NTP can set it again.
7. The app starts again. The first sync of an app start sends all items.

## Properties

| Property | Type | Meaning |
|---|---|---|
| `NoLostAck` | invariant | The server never goes back to an older version of a write that it acknowledged. A concurrent edit can win. That is the "newest change wins" rule, not a loss. |
| `NoResurrect` | invariant | A phone that saw a delete never shows a version from before that delete again. |
| `NoLocalRollback` | action property | A phone never goes back to an older version of its own copy. |
| `Converge` | liveness | When the edits stop, each phone and the server hold the same version. |

Fairness: the scheduler polls every 30 s while the app is visible. Thus each phone sends again, and the server answers (weak fairness, Lamport, "Specifying Systems", chapter 8). Edits, clock steps and restarts are not fair: they can stop.

## Results

The flags `Bug*` plant a known bug. The flags `Fix*` turn on a proposed fix. `SameMs = FALSE` means that a phone edits 1 ms or more after each write that it saw.

| Configuration | What it checks | Expected | Distinct states |
|---|---|---|---|
| `asbuilt-goodclock` | As built, right clocks, keepalive requests | pass (all four properties hold) | 1,877,990 |
| `asbuilt-samems` | As built, an edit can come in the same ms | `NoLocalRollback` (bug 1) | 798 |
| `asbuilt-skew` | As built, one clock 1 ms ahead | `NoLostAck` (bug 2) | 17,172 |
| `fixed` | FixStamp, clock steps, same ms, keepalive requests, safety only, symmetry | pass | 86,969,100 |
| `fixed-live` | FixStamp, clock steps, same ms, 2 writes, with `Converge` | pass | 321,456 |
| `bounded` | Bounded upload, FixStamp, one clock step | `Converge` (bug 3) | 2,316,707 |
| `bounded-fixed` | Bounded upload, FixStamp, FixBounded, one clock step | pass | 3,465,518 |
| `bug-nowhere` | Planted: no "where newer" clause on the server | `NoLostAck` | 13,512 |
| `bug-stalemerge` | Planted: merge into the sent copy | `NoLocalRollback` | 532 |
| `bug-notombstone` | Planted: a delete keeps no tombstone | `NoResurrect` | 583 |

Last run (TLC 1.8.0, 2 workers, 1 GB heap): all 10 results are as expected. The `fixed` run takes about 4 hours. The `bounded-fixed` run takes about 35 minutes. Each other run takes less than 25 minutes.

## Real faults that TLC found

Each fault has a test in `test/sync-tla.test.js` that replays the TLC trace on the real code. All three are repaired, and the tests pass.

1. Bug 1 (`asbuilt-samems`). A phone changes an item, a sync starts, and the phone changes the item again in the same ms. The second change gets the same change time. The server copy wins a full tie, so the phone drops its newest change.
2. Bug 2 (`asbuilt-skew`). Phone B has a clock that is ahead. B adds an item. Phone A gets it and changes or deletes it a short time later. The change time of A is lower than the change time of B, so the server keeps the copy of B and answers 200. The edit of A is lost, or the deleted item comes back. The fix: `stamp()` gives max(clock, old t + 1). A change then always has a later time than the version that the phone saw.
3. Bug 3 (`bounded`). A phone clock is ahead when a sync starts. NTP sets the clock again during the sync, and the user makes an edit. The edit has a change time below the start of the last sync, so the bounded upload does not send it until the app starts again. The fix: the bounded upload also sends each item that changed since the last completed sync.

## Planted bugs

| Flag | Bug | TLC finds |
|---|---|---|
| `BugNoWhere` | The server upsert has no "where newer" clause. | `NoLostAck` |
| `BugStaleMerge` | The phone merges the answer into the copy that it sent, not into its current copy. | `NoLocalRollback` |
| `BugNoTombstone` | A delete removes the item and keeps no tombstone. | `NoResurrect` |

## Limits

The model has two phones, one item, up to three writes, a real clock of 0 to 2 ms, and a phone clock offset of 0 or 1 ms. One ms in the model stands for any time step that is shorter than a round trip. TLC proves the properties only for these sizes. The scheduler is modeled as "a phone can sync at each time", which covers more orders than the real scheduler. The server size limits (`MAX_ITEMS`, `MAX_DATA`, `MAX_SKEW`) are not in the model.

## Sources

- Leslie Lamport, "Specifying Systems" (Addison-Wesley, 2002). Free PDF for personal use from https://lamport.azurewebsites.net/tla/book.html. Used: chapter 8 (liveness and fairness) and chapter 14 (TLC, model values, symmetry).
- Hillel Wayne, Learn TLA+, https://learntla.com, CC BY 4.0. Used: auxiliary variables, action properties, safety and liveness.
- tla2tools.jar v1.8.0, https://github.com/tlaplus/tlaplus/releases, MIT license.
