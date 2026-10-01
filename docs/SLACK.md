# Slack notifications (silence | TaskFlow bot)

In-app notifications are also sent as **direct messages** in Slack to each recipient’s **Slack ID** (`User.slackId`), from the silence | TaskFlow bot.

## 1. Create a Slack App

1. Open [https://api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → **From scratch**.
2. Name it e.g. `silence | TaskFlow`, pick your workspace.
3. **OAuth & Permissions** → Bot Token Scopes add:
   - `chat:write`
   - `im:write`
   - `users:read` (optional, for debugging)
   - `lists:read` + `lists:write` (domain alerts → Slack List rows)
   - `files:read` (optional; helps resolve List column schema via `files.info`)
4. **Install to Workspace** and copy the **Bot User OAuth Token** (`xoxb-...`).
5. **App Home** → under **Show Tabs** enable **Messages Tab** (required for DMs).  
   Optionally check *Allow users to send Slash commands and messages from the messages tab*.  
   Without this, Slack returns `messages_tab_disabled` and no DM is delivered.
6. Reinstall the app to the workspace if you added scopes after the first install.

## Troubleshooting

| Slack API error | Cause | Fix |
| --- | --- | --- |
| `messages_tab_disabled` | Messages Tab is off in App Home | Enable it (step 5 above) |
| `user_not_found` | Wrong / fake Slack member ID in Users | Paste real ID from Slack profile → ⋮ → **Copy member ID** (`U…`) |
| `channel_not_found` | Often follows a bad user ID (fallback post fails) | Fix `slackId`, then retry |
| no log at all | `SLACK_BOT_TOKEN` empty or server not restarted | Set token in `.env.local`, restart `next dev` |
| in-app bell works, Slack silent for you | Actor is never notified (only other stakeholders) | Change a task as user A while user B is creator/assignee/head |

Server logs show failures as: `Slack API … failed: <error>`.

## 2. Configure the app

In `nextjs_space/.env.local` (or production `.env`):

```env
SLACK_BOT_TOKEN="xoxb-your-bot-token"
SLACK_BOT_NAME="silence | TaskFlow"
NEXTAUTH_URL="http://localhost:3000"
```

- Without `SLACK_BOT_TOKEN`, Slack sending is skipped (in-app notifications still work).
- `NEXTAUTH_URL` is used for the **Open task** button link.

## 3. User Slack IDs

Each user must have a valid Slack member ID in **Users** → **Slack ID** (e.g. `U01234567`).

How to find it in Slack: profile → ⋮ → **Copy member ID**.

## 4. Message content

Messages are structured Block Kit cards in **English**, for example:

- Header: `silence | TaskFlow · 🔄 Status change`
- Always includes labeled fields: **ID** (`#42`), **Task**, **By**, **Department**, **Status**, **Priority** (emoji only on field/event titles; values stay plain text)
- Fallback notification text also includes `#N` before the title
- Event-specific fields: change / comment / file / action
- Button: **Open task** (except for deleted tasks)

Department shows the executing department; if origin differs: `Origin → Executing`.

Same events as in-app: status, updates, assignment, comments, attachments, create, delete.
