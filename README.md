# Claude Calls You: Claude calls your phone

Claude (Sonnet 5.5) rings your real phone number and talks with you in **Hindi, English or Hinglish**. Switch languages any time during the call and Claude follows.

| Part | Service | Cost |
|---|---|---|
| Phone call | Twilio free trial | $0 (paid from trial credit) |
| Hosting | Cloudflare Workers free plan | $0 |
| Claude's replies | Claude API | $5 one-time credit (lasts thousands of calls) |

Everything below is done **in the browser**. No terminal is needed.

---

## 1. Twilio (twilio.com/console)
1. **Phone Numbers > Manage > Verified Caller IDs**: add **your own mobile number** and verify it with the code Twilio sends.
2. **Voice > Settings > Geo permissions**: tick **India** (or your country), then Save.
3. **Phone Numbers > Manage > Active numbers**: note your Twilio number. If you have none, use **Buy a number** (paid from trial credit).
4. On the **Console home page**, note your **Account SID**. (The auth token is not needed.)
5. Under **API keys & auth tokens > API keys > Create API key** (type **Restricted**, permission **Voice > Calls > Create** only), create a key named `claude-caller` and note its **SID** (`SK...`) and **Secret**. The secret is shown only once. The worker places calls with this key, so you can revoke it any time. Twilio's callbacks to the worker are checked with a secret key derived from `CALL_TOKEN`, so no auth token is stored anywhere.

## 2. Claude API key (platform.claude.com)
1. **Billing**: buy **$5** of credit.
2. **API Keys > Create Key**: copy the key.

## 3. Cloudflare (dash.cloudflare.com, free account)
1. **Fork this repo** to your own GitHub account (the **Fork** button at the top of this page).
2. **Workers & Pages > Create > Import a repository**: connect GitHub, pick your **claude-calls-you** fork, then **Deploy**.
3. Open the worker, then **Settings > Variables and Secrets > Add**:

| Name | Type | Value |
|---|---|---|
| `MY_PHONE_NUMBER` | Text | your mobile, e.g. `+919876543210` |
| `TWILIO_FROM_NUMBER` | Text | your Twilio number, e.g. `+12025550123` |
| `TWILIO_ACCOUNT_SID` | Text | starts with `AC...` |
| `TWILIO_API_KEY_SID` | Text | API key SID, starts with `SK...` |
| `TWILIO_API_KEY_SECRET` | **Secret** | API key secret from Twilio |
| `ANTHROPIC_API_KEY` | **Secret** | from step 2 |
| `CALL_TOKEN` | **Secret** | any password you make up |

4. Click **Deploy** (or Save) so the variables take effect.

## 4. Get the call 📞
Open this in any browser, on your phone is fine:

```
https://claude-caller.<your-subdomain>.workers.dev/call?token=<your CALL_TOKEN>
```

Your phone rings. On a trial you'll hear a short Twilio message first and may need to press a key. After that Claude greets you in Hinglish. Say "bye" to end the call.

---

## Optional: a call agenda
To have Claude ask you specific things (one per line, in order), add a **Secret** named `CALL_AGENDA` to the worker. It replaces `CALL_PURPOSE`, stays out of git, and Claude answers only around what you say about each item. Delete the secret to go back to the general check-in.

## Optional: a daily call
In `wrangler.toml`, remove the `#` from the two `[triggers]` lines (14:30 UTC = 8 PM India time). Also add the variable `WORKER_URL` = `https://claude-caller.<your-subdomain>.workers.dev`.

## Troubleshooting
- **"Twilio refused the call"**: your number isn't verified, the India geo permission is off, `TWILIO_FROM_NUMBER` is wrong, or the API key SID/secret is wrong (a 401 error).
- **Claude says the connection broke**: check `ANTHROPIC_API_KEY` and your $5 credit (see the worker's **Logs** tab).
- **No voice / call drops right away**: change `TTS_VOICE` in `wrangler.toml` to `Polly.Aditi`.
