# CrashWorld — Netlify Playable V1

A static 3D driving/destruction sandbox. No backend is required for the core game.

## Direct Netlify deploy

### Fastest
Drag the **contents of this folder** into Netlify Drop. `index.html` is already at the site root.

### GitHub → Netlify
- Push this folder to a GitHub repo.
- Import the repo in Netlify.
- Build command: leave blank
- Publish directory: `.`

## Spotify (OPTIONAL)
The game works without Spotify.

To enable the **Connect Spotify** button for players:
1. Create a Spotify developer app.
2. Add your deployed HTTPS URL as a redirect URI, e.g. `https://YOUR-SITE.netlify.app/`.
3. Open `config.js` and set `SPOTIFY_CLIENT_ID` to your public Client ID.
4. Redeploy.

This build uses Authorization Code + PKCE, so no Spotify client secret is stored in the browser.

## Controls
- W / S: throttle / reverse
- A / D: steering
- Space: handbrake
- R: reset car
- C: cycle camera
- Esc: open/close sandbox settings

## Included in V1
- 3D procedural city
- Physics-based collisions
- Player car + traffic
- Giant rotating hammer
- Hydraulic crusher
- Mega ramp
- Spawnable ramps/barriers
- Damage/integrity HUD
- Chase/hood/cinematic cameras
- Clear/rain/fog/storm modes
- Live weather via Open-Meteo (no key)
- Local music files
- Optional Spotify account connection/control via PKCE

## Current V1 boundary
The world geometry is procedural in this build. A pre-generated OpenStreetMap city-pack loader is planned for V2 so real road/building layouts can be shipped without requiring a map API key at runtime.
