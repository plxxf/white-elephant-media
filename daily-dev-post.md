# Building a White Elephant game where even the server can't peek at the gifts

*How I built a browser-only party game with end-to-end encrypted rooms, private turn links, and no framework.*

---

Every December, someone in a group chat asks: "Who's running the White Elephant this year?" And every year it's the same mess. Numbers on torn paper. Nobody remembers who stole the candle twice. On Zoom, it's worse: the host is juggling a spreadsheet, a screen share, and twelve people talking at once.

So I built **[whiteelephantsgifts.com](https://whiteelephantsgifts.com/)**, a free White Elephant (a.k.a. Yankee Swap, Dirty Santa) game that runs in the browser. No app, no signup. This post is about the engineering decisions behind it, because a "simple party game" turned out to have some fun problems.

## The problem space

White Elephant sounds trivial: everyone brings a wrapped gift, draws a number, and on your turn you either open a new gift or steal one that's already open. But real groups play with house rules, and those turn it into a small state machine:

- **Steal chains.** If your gift is stolen, you go again right away. Your turn only ends when someone opens a new gift.
- **No immediate steal-back.** You can't take back the gift that was just taken from you.
- **Gift locks.** A gift locks after N steals (1 to 5, or never).
- **One steal per gift per turn.** A gift stolen this turn is safe until the next gift is opened.
- **Final swap.** Player 1 had nothing to steal, so at the end they get one swap with any unlocked gift.
- **Extra gifts.** Someone brought two gifts? They get a bonus turn, in random order, after everyone's first turn.

The game shows a Steal button only on gifts that can legally be stolen right now. If the button isn't there, the move isn't allowed, so there's nothing to argue about.

## Design constraint #1: zero friction

Party guests won't install an app. They barely read the invite. So:

- **No account to play.** Sign-in exists only for the paid Pro tier (bigger groups).
- **Two modes.** *Together on one device*: pass one phone around or put it on the TV. *Online room*: one invite link or QR code, and every guest joins from their own phone.
- **Local-first state.** In single-device mode, the whole game lives in `localStorage`. Close the tab by accident, reopen it, and you get a "Continue your game" prompt.
- **Undo.** Before every move the game pushes a JSON snapshot of the state onto a history stack (capped at 60). Undo pops it. It's simple and it works, and at a party where the phone gets passed around, someone *will* tap the wrong gift.

```js
function snap() {
  hist.push(JSON.stringify(S));
  if (hist.length > 60) hist.shift();
}
function undo() {
  if (!hist.length) return;
  S = JSON.parse(hist.pop());
  store(); render();
}
```

## Design constraint #2: a fair shuffle

Turn order is the one thing people will accuse the host of rigging. The shuffle is a Fisher–Yates over `crypto.getRandomValues` rather than `Math.random`:

```js
function rnd(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}
function shuffle(arr) {
  arr = arr.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
```

(Yes, `% n` has a tiny modulo bias. With 2³² values and at most 100 players, it's far below anything a human could notice.)

## Design constraint #3: secret gifts, even from the server

This is the part I'm proudest of.

In a real White Elephant, nobody knows what's in a box until it's opened. Online, guests type their gift ("rubber duck Bluetooth speaker") when they join. If that text sits in plaintext in my database, the host or I could spoil the game. So the room is encrypted client-side.

**The room key lives in the URL fragment.** An invite link looks like:

```
https://whiteelephantsgifts.com/?room=abc123#k=<base64url key>
```

Browsers never send the `#fragment` to the server. So the server knows a room exists, but it never sees the key.

**Guests encrypt before uploading.** When a guest adds a gift, their phone seals both the gift and their name with AES-GCM via the Web Crypto API, and only the ciphertext goes to the backend:

```js
function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.importKey('raw', key, { name: 'AES-GCM' }, false, ['encrypt'])
    .then(k => crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k,
      new TextEncoder().encode(JSON.stringify(obj))))
    .then(c => { /* iv || ciphertext, base64url */ });
}
```

The host's lobby shows that someone has added a gift, but the gift itself stays sealed until it's opened in the game.

## Design constraint #4: private number links

Some hosts like to hand out numbers before the party, one private message per person. The naive version (one link that shows everyone's number) leaks the whole order the moment someone forwards it.

The fix uses per-player keys derived from one master key:

1. The host's browser generates a random 16-byte master key `K`.
2. For each player `i`, it derives a token: `HMAC-SHA256(K, "p" + i)`, truncated to 16 bytes.
3. Each player's entry (`{ n: number, m: name }`) is sealed with *their own* token.
4. Player `i`'s link carries only their token in the fragment. The host link carries `K`.

```js
function tokFor(K, i) {
  return crypto.subtle.importKey('raw', K, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    .then(k => crypto.subtle.sign('HMAC', k, new TextEncoder().encode('p' + i)))
    .then(sig => new Uint8Array(sig).slice(0, 16));
}
```

So a forwarded link reveals exactly one number. The host can still derive every token from `K`. No accounts, no server-side access control, just keys.

## Design constraint #5: real-time-ish sync without WebSockets

For a party game, "updates within a few seconds" is good enough, and polling is much easier to run than persistent sockets:

- The **host screen is authoritative.** It holds the game state and applies the rules.
- **Guests send move requests** ("open a gift", "steal gift #3") from their phones. The host polls for them about once a second and validates each one against the rules. Guests can't cheat by crafting requests; an illegal steal just gets ignored.
- **The lobby polls every 6 seconds**, and only while the tab is visible (`document.hidden`). There's no reason to burn a phone battery for a background tab.

Because the host is the single source of truth, the rule engine exists in one place, and the guests' phones are thin clients that render and send intents.

## The stack (or lack of one)

- **Vanilla JS.** The game script is about 48 KB, with no framework. A turn-based game with maybe a dozen screens doesn't need a virtual DOM.
- **Server-rendered pages + edge hosting.** Content pages (rules, how-to-play, the virtual-party guide) are plain HTML, fast and indexable.
- **Cloudflare Turnstile** on write endpoints, so the free tier doesn't get spammed.
- **Static media on GitHub + jsDelivr.** The animated "how to play" explainer's voice-over clips and music live in a public repo and are served from jsDelivr's CDN.

## The extras

- **Practice game.** Stealing is hard to explain and easy to see. So there's a [practice round](https://whiteelephantsgifts.com/white-elephant-practice-game): you vs. five computer guests, with a coach box that explains each rule the moment it happens (lock, steal-back block, final swap).
- **Invitation maker.** Every party needs an invite. The [invitation maker](https://whiteelephantsgifts.com/white-elephant-invitation) renders a card you can download as a PNG or a 6-second animated video, or share as a link that drops friends straight into the game room.
- **End-of-game stats.** "Most wanted: the giant mug (stolen 3 times)." Or, if nobody stole anything: *"A very polite party."*

## What I'd tell someone building something similar

1. **Put the key in the fragment.** It's the cheapest real privacy you can add to a link-based app.
2. **One authoritative client beats syncing rules everywhere.** For turn-based games, let one device own the state.
3. **Polling is fine.** Match the refresh rate to the activity, and stop when the tab is hidden.
4. **Ship the rules as UI.** Hiding illegal actions explains the rules better than any help page.

---

**Try it:** [whiteelephantsgifts.com](https://whiteelephantsgifts.com/) is free for up to 15 players, works on Zoom/Teams/Meet, and needs no signup. If you're the one stuck organizing the office party this month, I hope it saves you a spreadsheet.

Questions about the crypto or the sync model? Drop them in the comments.
