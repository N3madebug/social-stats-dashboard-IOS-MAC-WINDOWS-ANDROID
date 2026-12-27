# Live Instagram and TikTok numbers

A small Cloudflare Worker holds your tokens. The app asks it for numbers, using a password you choose.
**Never commit tokens, secrets or your password to this repo.**

## 1. Create the server
1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com/) and create a Worker (start from "Hello World").
2. Choose **Edit code**, replace everything with [`worker.js`](worker.js), then **Deploy**.
3. Create a **KV** namespace, then in the Worker's **Bindings** add it with the variable name `STORE`.
4. Under **Settings → Variables and Secrets**, add a **Secret** named `APP_PASSWORD`: a long, unique password (20+ characters).

## 2. Instagram (needs a Business or Creator account)
1. At [developers.facebook.com](https://developers.facebook.com/), create an app and add **Instagram** (API setup with Instagram login).
2. Include the permissions `instagram_business_basic` and `instagram_business_manage_insights`.
3. Add your account and choose **Generate token**.
4. Save it in the Worker as the secret `IG_TOKEN`.

## 3. TikTok
1. At [developers.tiktok.com](https://developers.tiktok.com/), create an app and add **Login Kit**.
2. Add the scopes `user.info.basic`, `user.info.stats` and `video.list`.
3. Set the redirect URI to `https://YOUR-WORKER.workers.dev/tiktok/callback`.
4. Use a sandbox with your account as a target user, or submit the app for review.
5. Save the client key and secret in the Worker as `TT_CLIENT_KEY` and `TT_CLIENT_SECRET`.

## 4. Connect the app
In the app's **Settings**, enter the Worker address and your password, then tap **Save**.
For TikTok, tap **Connect TikTok** once. Then use **Sync** whenever you want new numbers.
