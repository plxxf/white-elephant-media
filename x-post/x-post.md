# X post copy: White Elephants Gifts

Images (16:9, 3200×1800):
- `x-card-countdown.png`: tag says "9 days to Christmas". Only post it on **Dec 16**; after that the countdown is wrong.
- `x-card.png`: tag says "Free holiday party game". Works any day.

---

## Option A: single post (for party hosts)

> Hosting the White Elephant this year?
>
> Skip the paper numbers and the "who stole the candle?" fights.
>
> 🎲 Fair turn order in one tap
> 🎁 Gifts secret until opened
> 🔒 Steal limits + final swap, tracked
> 💻 In person or on Zoom
>
> Free for 15 players, no signup:
> whiteelephantsgifts.com

## Option B: shorter, punchier

> Every White Elephant party has the same three problems:
>
> who goes first, who stole what, and "you can't steal it right back!"
>
> I built a free game that handles all three. No app, no signup, works on Zoom.
>
> 🐘 whiteelephantsgifts.com

## Option C: build-in-public thread (for dev / indie hacker audiences)

**1/**
> I built a White Elephant gift exchange game for the browser 🐘🎁
>
> It sounded like a weekend project. Then I had to make the gifts secret, even from my own server.
>
> Here's how it works 🧵

**2/**
> The game is a small state machine:
>
> • open a gift or steal one
> • stolen? you go again
> • no stealing straight back
> • gifts lock after N steals
> • player 1 gets a final swap
>
> The Steal button only shows on gifts you're actually allowed to take. No rule arguments.

**3/**
> Secret gifts: the room key lives in the URL #fragment, which browsers never send to the server.
>
> Guests encrypt their gift on their own phone (AES-GCM, Web Crypto API) before uploading.
>
> The server only ever stores ciphertext.

**4/**
> Private number links: one random master key, then HMAC(key, "p" + i) per player.
>
> Each link can decrypt only its own number. Forward it to the group chat and you leak one number, not the whole order.

**5/**
> No framework, no WebSockets.
>
> The host screen owns the game state. Guests' phones send "open" or "steal" requests, and the host checks each one against the rules.
>
> Polling is plenty for a party game.

**6/**
> It's free for up to 15 players, and works in the living room or on Zoom.
>
> Try it before your party: whiteelephantsgifts.com
>
> Full write-up on the crypto and the sync: [link to your dev.to / daily.dev post]

---

### Posting tips
- Put the image on the **first** post. Attaching the image also keeps X from showing its own link preview card.
- Hashtags are optional. If you use them, add at most 1–2 at the end: `#WhiteElephant` `#buildinpublic` (thread only).
- Best time: US evenings (around 7–9 pm ET), when people are planning holiday parties.
- Pin the post to your profile until Christmas.
