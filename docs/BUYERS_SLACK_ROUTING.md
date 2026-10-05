# Інтеграція Domain Checker → TaskFlow → Slack

Контракт між **Telegram-ботом перевірки доменів** (Domain Checker) і панеллю **silence | TaskFlow**.

Сухе ТЗ **тільки для коду Telegram-бота:** [DOMAIN_CHECKER_BOT_TZ.md](./DOMAIN_CHECKER_BOT_TZ.md).

| Хто | Що робить |
|-----|-----------|
| **Domain Checker** | Перевіряє домени, формує payload, викликає API TaskFlow. Telegram + Notion — без змін. |
| **TaskFlow** | Резолвить баєра за `sub3`, відправляє повідомлення в Slack **своїм** ботом (`SLACK_BOT_TOKEN` / silence \| TaskFlow). |

Domain Checker **не** надсилає `slack_user_id` / `slack_channel_id` і **не** пише в Slack сам — лише факт падіння + кампанія/sub3.

Єдиний endpoint для бота:

```http
POST /api/v1/slack/domain-alerts
```

---

## Авторизація

| Що | Значення |
|----|----------|
| Заголовок | `Authorization: Bearer <token>` |
| Env панелі | `BUYERS_SLACK_ROUTING_TOKEN` |
| Env Domain Checker | те саме значення |

- 401 → `{ "ok": false, "error": "unauthorized" }`
- Токен не задано на панелі → **503**

Сесію NextAuth для цього API **не** використовувати.

Також на панелі потрібен робочий `SLACK_BOT_TOKEN` (див. [SLACK.md](./SLACK.md)).

---

## Endpoint

```http
POST /api/v1/slack/domain-alerts
Content-Type: application/json
Authorization: Bearer <BUYERS_SLACK_ROUTING_TOKEN>
```

| Середовище | URL |
|------------|-----|
| Локально | `http://localhost:3000/api/v1/slack/domain-alerts` |
| Прод | `https://<хост-taskflow>/api/v1/slack/domain-alerts` |

### Тіло запиту

```json
{
  "event": "domain_down",
  "occurred_at": "2026-09-25T09:15:00.000Z",
  "domain": {
    "name": "example.com",
    "keitaro_domain_id": 12345
  },
  "campaign": {
    "id": 67890,
    "acc": "ACC123",
    "sub3": "ivan"
  },
  "check": {
    "status": "down",
    "detail": "ETIMEDOUT"
  }
}
```

| Поле | Обов’язкове | Опис |
|------|-------------|------|
| `event` | так | Зараз лише `"domain_down"` |
| `occurred_at` | так | ISO-8601 UTC |
| `domain.name` | так | Домен, який не працює |
| `campaign.sub3` | так | Мітка баєра = Keitaro `sub_id_3` / SAP-3. Може бути `""` |
| `check.status` | так | `"down"` \| `"degraded"` |
| `domain.keitaro_domain_id` | ні | number \| null |
| `campaign.id` | ні | number \| string \| `"?"` |
| `campaign.acc` | ні | Keitaro sub_id_2 |
| `check.detail` | ні | Технічний код помилки з бота; у **DM** і колонці **`detail`** Slack List показується **зрозумілий текст російською** (напр. `EAI_AGAIN` → «Временная ошибка DNS (повторите позже)», `ECONNABORTED` → «Соединение оборвалось во время проверки») |

Один HTTP-запит = один алерт на пару (domain + campaign). Кілька кампаній на домен → кілька запитів підряд.

Lookup у TaskFlow: `sub3` → `trim` + **lowercase** → `User.login` серед **активних** у відділах з прапорцем **«Для Slack-роутингу баєрів»**.

### Логіка в TaskFlow

1. Узяти `campaign.sub3` і знайти баєра (див. вище).
2. Баєр **знайдений** і має `slackId` + у відділу є `slackListId` (Slack List `F…`):
   - **новий рядок** у Slack List відділу (колонки з ключами `date_time`, `domain`, `campaign_id`, `account_id`, `sub3`, `buyer`, `detail`; у `detail` — той самий людський текст, що в DM);
   - **DM** баєру (повний текст алерту);
   - відправник — бот TaskFlow. Пост у канал чату **не** надсилається.
3. Баєр **невідомий** (немає/порожній sub3, немає запису, неактивний, немає ID / List):
   - **лише DM** головному техспецу (зірочка в панелі, `isTechLead`);
   - у тексті: «Баер не определен» + sub3 як є або «не указан».
4. Telegram Domain Checker **не** дублюється тут.

У **Відділах** (ADMIN) задається `Department.slackListId`. Ключі колонок List однакові для всіх buyer-груп; TaskFlow резолвить `column_id` за `key` через Slack API.

Адмін у сенсі ТЗ (`SLACK_ADMIN_USER_ID`) = **техспец зі зірочкою** в панелі; резолвиться лише в TaskFlow.

### Шаблон тексту (mrkdwn, як у TG-алерті)

Відомий баєр (рядок 👤 тегає користувача: Slack Member ID + **Slack name** з панелі у форматі `@…`):

```text
⚠️ *ДОМЕН НЕ РАБОТАЕТ*
🌐 *Домен:* example.com
🆔 *кампании:* 67890
🆔 *ID акаунта:* ACC123
🏷 *Метка баера (sub3):* ivan
👤 <@U0ABC111>
```

У Slack рядок виглядає як клікабельний тег (напр. `@[MB] PN-125 (SL-3)`), якщо так задано **Display name** у профілі Slack цього користувача. Формат лише `<@MemberID>` — підпис через `|` Slack для юзерів **не підтримує** (показує сирий текст). Member ID = поле **Slack ID** у панелі.

Невідомий баєр → техспец:

```text
❗ *Баер не определен* — повідомлення адміну
⚠️ *ДОМЕН НЕ РАБОТАЕТ*
🌐 *Домен:* example.com
🆔 *кампании:* ?
🆔 *ID акаунта:* ?
🏷 *Метка баера (sub3):* не указан
👤 не указан
```

### Відповіді

Успіх (баєр):

```json
{ "ok": true, "delivered": ["list", "dm"] }
```

Успіх (адмін / техспец):

```json
{ "ok": true, "delivered": ["admin_dm"] }
```

Валідація → **400** `{ "ok": false, "error": "validation_error", "details": "..." }`  
Авторизація → **401** `{ "ok": false, "error": "unauthorized" }`  
Помилка Slack → **502** `{ "ok": false, "error": "slack_send_failed", "details": "..." }`  

При 5xx Domain Checker може ретраїти; повторний той самий алерт безпечний (можливий дубль у Slack, без падіння API).

### Приклад curl

```bash
curl -sS -X POST "https://<host>/api/v1/slack/domain-alerts" \
  -H "Authorization: Bearer $BUYERS_SLACK_ROUTING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "event": "domain_down",
    "occurred_at": "2026-09-25T09:15:00.000Z",
    "domain": { "name": "example.com", "keitaro_domain_id": 12345 },
    "campaign": { "id": 67890, "acc": "ACC123", "sub3": "ivan" },
    "check": { "status": "down", "detail": "ETIMEDOUT" }
  }'
```

---

## Налаштування панелі

1. `BUYERS_SLACK_ROUTING_TOKEN` + `SLACK_BOT_TOKEN` у env TaskFlow.
2. Slack App scopes: `chat:write`, `im:write`, `lists:read`, `lists:write` (+ за потреби `files:read`); **перевстановити** апку після додавання scopes.
3. Відділи → **«Для Slack-роутингу баєрів»** + **Slack List ID** (`F…`). Колонки List з ключами: `date_time`, `domain`, `campaign_id`, `account_id`, `sub3`, `buyer`, `detail`. Бот TaskFlow повинен мати доступ до List (share / invite app).
4. Баєри: логін = SAP-3, Slack ID, Slack name, Активний, потрібний відділ.
5. Користувачі → зірочка техспецу + його Slack ID.

---

## Що віддати команді Domain Checker

1. Base URL + path: `POST /api/v1/slack/domain-alerts`
2. Bearer-токен (`BUYERS_SLACK_ROUTING_TOKEN`)
3. Підтвердження: lookup `sub3` = логін = Keitaro `sub_id_3` (lowercase)
4. Адмін = техспец зі зірочкою в панелі (не в Domain Checker)
5. Тестовий успішний POST з payload вище
6. Цей файл документації

Версія: TaskFlow domain alerts v4 (DM + Slack List row; без поста в канал).
