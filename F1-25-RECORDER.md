# F1 25 local reference recorder

Run **Record F1 25.cmd** or `node record-f125.mjs`. Use the laptop's LAN IPv4, UDP 20777, format 2025, 60 Hz and Broadcast Off. Wait for the controls and suspension confirmation. Press Enter to finish. Each run creates a new JSONL file under `%USERPROFILE%\F1-25-Recordings`. The receiver follows the first accepted sender and stops at 250 MB. More channels mean less recording time at this limit. Watch the size during long sessions.

The receiver runs locally, independent of F/Local lap sharing. It skips participant names, account data and button events. Run `node record-f125-tests.mjs` for synthetic packets and a local UDP round trip.

## Reading schema 2

The [EA 2025 UDP specification](https://forums.ea.com/t5/s/tghpe58374/attachments/tghpe58374/f1-games-game-info-hub-en/61/4/Data%20Output%20from%20F1%2025%20v3.pdf) defines the binary fields and numeric codes.

- The first accepted packet per session UID produces a `start` marker with `schema: 2`. The UID is a decimal string to retain all 64 bits. Each data row has a local `segment` number and `playerSlot`. Group by segment even if delayed packets interleave. A UID change alone cannot identify a menu action.
- Match samples by segment and `frame` (overall frame). Keep all events on a frame. The ordinary `gameFrame` and session seconds `t` can rewind. Slower packets may have no exact match. Avoid interpolating through a flashback, gap or session change.
- `FLBK` records the target game frame and time. A lap sample with `clockBackFrom` shows a backwards jump over 0.25 seconds on an advancing overall frame. Use this as supporting evidence or a fallback if an event was lost. Count a matching event and clock jump once. Retain retried passages as separate attempts.
- Older recordings have no schema number. Their `frame` field was read two bytes early. Its upper 16 bits contain only the low 16 bits of the overall frame. Check time, segment and wraparound before aligning. Missing events, nearby cars and warning counters cannot be recovered from those files.

## Interpreting track limits

1. **Wheel contact.** `controls.terrain` preserves the raw surface IDs in RL, RR, FL, FR order. `controls.contact` groups wheels by surface. For example, `[0,1,0,1]` puts the two right tyres on kerb and both left tyres on tarmac. `[4,0,4,0]` puts both left tyres on gravel with the right pair on tarmac. Keep both cases separate from all four tyres on grass or gravel. A car can also run wide entirely on tarmac. Precise legality requires the circuit's painted boundaries and the wheel positions.
2. **Traffic.** `motion.nearby` gives car slots and approximate centre offsets in metres within 25 m. Positive `aheadM` is forward and positive `rightM` is right relative to the player. A null list indicates unusable player directions. An empty list means no qualifying cars were observed. Slots can include ghosts. Use the corner direction and consecutive samples to assess overlap. Proximity alone cannot establish a forced excursion.
3. **Race control.** Compare `lap.cornerCuttingWarnings`, `totalWarnings`, `penaltySeconds`, `invalid` and race position before and after each attempt. Check `session.cornerCuttingStringency` (0 regular, 1 strict), assist settings and pit status. Keep unwarned departures in the comparison. Only compare counter changes within the same continuous attempt.
4. **Events.** `PENA` includes the penalty and infringement codes, car slots, lap, time field and places gained. Its time field may represent time gained or spent and is distinct from accumulated penalty seconds. `COLL` identifies both slots, and `OVTK` records passing and passed slots. Filter for player involvement. Session, lights-out, chequered flag, safety car, red flag and served penalty events are also retained when sent.

For later F/Local steward comparisons, group continuous contact into incidents. Compare time or places retained, nearby cars, corrections and returns of position against both warned and unwarned outcomes. Preserve uncertainty when packets are missing.

## First Silverstone reference

The driver identified the repeated Copse passages on lap five of the second substantial run as defending against a car on the inside. They reported running wide on most attempts, including the final one. Exclude that sequence from clean-air calibration. Retain it for defensive driving analysis, with uncertainty about exact boundaries. Partial gravel contact before the straight to Copse can leave two tyres on the circuit. The old capture does not contain opponent slots or the game's warning counters.
