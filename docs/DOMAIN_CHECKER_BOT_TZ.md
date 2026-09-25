# ТЗ: Domain Checker (Telegram-бот) → TaskFlow Slack alerts

Сухе технічне завдання **виключно для коду існуючого Telegram-бота** перевірки доменів.

Telegram, Notion, існуючі алерти в TG — **не змінювати**.  
Додати паралельну відправку сигналу в TaskFlow після фіксації падіння домену.

---

## 1. Мета

Після виявлення, що домен не працює (для конкретної кампанії), бот надсилає HTTP POST у TaskFlow.  
TaskFlow сам резолвить баєра і пише в Slack. Бот **не** викликає Slack API і **не** передає Slack ID.

---

## 2. Конфіг (env бота)

| Змінна | Обов’язкова | Опис |
|--------|-------------|------|
| `TASKFLOW_DOMAIN_ALERTS_URL` | так | Повний URL, напр. `https://<host>/api/v1/slack/domain-alerts` |
| `TASKFLOW_DOMAIN_ALERTS_TOKEN` | так | Bearer-токен (той самий, що `BUYERS_SLACK_ROUTING_TOKEN` на панелі) |

Якщо URL або токен порожні — **не** слати запит (feature off), TG-алерт як раніше.

---

## 3. Коли викликати

Точка в коді: **після** (або одночасно з) формуванням/відправкою існуючого Telegram-алерту про падіння домену.

Умови:
- є домен (`domain.name`);
- є прив’язка до кампанії (навіть якщо `sub3` порожній);
- статус перевірки `down` або `degraded`.

**Правило кардинальності:**  
1 запит = 1 пара `(domain, campaign)`.  
Якщо на один домен N кампаній — N окремих POST підряд (не один batch).

Не слати Slack-сигнал повторно з тієї ж логіки дедупу, що вже є для TG (якщо в боті є «вже алертили» — застосувати той самий гейт і до TaskFlow).

---

## 4. HTTP-запит

```http
POST {TASKFLOW_DOMAIN_ALERTS_URL}
Content-Type: application/json
Authorization: Bearer {TASKFLOW_DOMAIN_ALERTS_TOKEN}
```

Timeout: рекомендується 5–10 с.  
Не блокувати основний цикл перевірок надовго (async / fire-and-forget з логом помилок — допустимо, якщо TG уже відправлено).

### Body (JSON)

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

### Мапінг полів з даних бота / Keitaro

| Поле JSON | Джерело в боті | Примітка |
|-----------|----------------|----------|
| `event` | константа | завжди `"domain_down"` |
| `occurred_at` | час алерту | ISO-8601 UTC |
| `domain.name` | домен | обов’язково, trim |
| `domain.keitaro_domain_id` | id домену в Keitaro | number або `null`, якщо немає |
| `campaign.id` | id кампанії | number / string; якщо немає — `"?"` |
| `campaign.acc` | Keitaro `sub_id_2` / placeholder акаунта | string; якщо немає — `""` або `"?"` |
| `campaign.sub3` | Keitaro `sub_id_3` / marker / SAP-3 | **як є з кампанії**; може бути `""`. Lowercase робить TaskFlow |
| `check.status` | результат чека | `"down"` \| `"degraded"` |
| `check.detail` | код помилки / HTTP / короткий текст | опційно |

**Заборонено** додавати в body: `slack_user_id`, `slack_channel_id`, Slack-токени, паролі.

---

## 5. Обробка відповіді

| HTTP | Дія бота |
|------|----------|
| **200** + `{ "ok": true, ... }` | успіх; лог опційно (`delivered`) |
| **400** | validation; лог `details`; **не** ретраїти той самий невалідний payload |
| **401** | поганий токен; лог; алерт адміну бота (якщо є); не спамити ретраями |
| **503** | панель без токена; лог |
| **5xx / 502 / мережа** | ретрай з backoff (напр. 2–3 спроби); TG-алерт уже відправлений — не відкочувати |

Успішні приклади відповідей TaskFlow (інформативно, бот може ігнорувати `delivered`):

```json
{ "ok": true, "delivered": ["channel", "dm"] }
```

```json
{ "ok": true, "delivered": ["admin_dm"] }
```

Бот **не** інтерпретує, чи знайдено баєра — це зона TaskFlow.

---

## 6. Псевдокод

```
onDomainDown(domain, campaign, check):
  sendTelegramAlert(...)           # існуюче, без змін
  // Notion — без змін

  url   = env.TASKFLOW_DOMAIN_ALERTS_URL
  token = env.TASKFLOW_DOMAIN_ALERTS_TOKEN
  if not url or not token:
    return

  body = {
    event: "domain_down",
    occurred_at: nowUtcIso(),
    domain: {
      name: domain.name,
      keitaro_domain_id: domain.keitaroId ?? null
    },
    campaign: {
      id: campaign.id ?? "?",
      acc: campaign.subId2 ?? "",
      sub3: campaign.subId3 ?? ""    // marker / SAP-3 as-is
    },
    check: {
      status: check.status,          // "down" | "degraded"
      detail: check.detail ?? undefined
    }
  }

  POST url
    headers: { Authorization: "Bearer " + token, Content-Type: "application/json" }
    body: JSON.stringify(body)
  on failure: log + retry policy (§5)
```

---

## 7. Acceptance criteria

1. При падінні домену з відомою кампанією бот робить POST у TaskFlow з валідним JSON.
2. TG-алерт як раніше; Slack не викликається з бота.
3. Кілька кампаній на домен → кілька POST.
4. Порожній `sub3` → POST все одно йде (`sub3: ""`).
5. Без env URL/token → тихий skip, TG працює.
6. 5xx → ретрай; 400/401 → без нескінченних ретраїв.

---

## 8. Поза скоупом бота

- Роутинг Slack / тексти Slack / теги `@…`
- Адмін / техспец
- Зміни Notion / текстів Telegram

Версія ТЗ для бота: 1.0 (endpoint `POST /api/v1/slack/domain-alerts`).
