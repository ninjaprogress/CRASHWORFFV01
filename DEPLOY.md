# Deploy CrashWorld to Netlify

## Option A — Netlify Drop
1. Download and unzip `crashworld-netlify-ready-v1.zip`.
2. Open Netlify's manual deploy / Drop page.
3. Drag the **crashworld-netlify** folder into the deploy area.
4. Open the generated `*.netlify.app` URL and press **PLAY NOW**.

No build step is required.

## Option B — GitHub
1. Create a repository and upload the contents of `crashworld-netlify/`.
2. In Netlify, choose **Add new project → Import an existing project**.
3. Select the repository.
4. Build command: leave empty.
5. Publish directory: `.`
6. Deploy.

## Optional Spotify owner setup
Spotify is NOT needed to play CrashWorld.

1. Create an app in Spotify for Developers.
2. Add your final Netlify URL as an allowed redirect URI, including the trailing slash, for example:
   `https://your-crashworld-site.netlify.app/`
3. Paste the app's public Client ID into `config.js`:

```js
SPOTIFY_CLIENT_ID: "your-client-id"
```

4. Redeploy.

Each player can then choose **Connect Spotify** and authorize their own Spotify account. No Spotify client secret is placed in this static website because the integration uses PKCE.
