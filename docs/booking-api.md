# Reservas: API, webhooks e MCP

## API

`Authorization: Bearer <chave>`. A chave é criada em Configurações > Chaves de API. Só enxerga as reservas e os tipos de quem a criou.

| Chamada | Permissão | Resposta |
|---|---|---|
| `GET /api/v1/bookings?status=&from=&to=&limit=` | `bookings:read` | `{ bookings: [...] }`, reunião mais recente primeiro; `limit` padrão 50, máximo 200; `from` incluso e `to` não |
| `GET /api/v1/bookings/{id}` | `bookings:read` | `{ booking }` ou 404 |
| `GET /api/v1/booking-types` | `bookings:read` | `{ bookingTypes: [...] }` |
| `GET /api/v1/booking-types/{id}/slots?days=` | `bookings:read` | `{ slots: [{ startsAt, endsAt, seatsLeft? }] }`; `days` padrão 14, máximo 90 |
| `POST /api/v1/bookings/{id}/cancel` `{ "reason": "" }` | `bookings:write` | `{ canceled: true }`; já cancelada: `{ canceled: true, alreadyCanceled: true }`, sem novo e-mail; outro estado: 409 |

`status`: `confirmed`, `pending`, `awaiting_payment`, `canceled`, `no_show`.

Uma reserva:

```json
{ "id": "bkg_…", "typeId": "…", "typeName": "…", "status": "confirmed", "startsAt": "…", "endsAt": "…", "timeZone": "America/Sao_Paulo", "location": "…", "guest": { "name": "…", "email": "…", "phone": "…" }, "cancelReason": "", "createdAt": "…" }
```

Respostas do formulário, o link secreto de gestão e dados de pagamento não saem pela API nem pelos webhooks.

## Webhooks

Eventos `booking.created`, `booking.approved`, `booking.paid`, `booking.rescheduled`, `booking.canceled`, `booking.declined`, `booking.no_show`, `booking.completed`. Corpo `{ "type": "booking.created", "data": <reserva> }`, com a mesma assinatura, cabeçalhos e novas tentativas dos webhooks de e-mail. A entrega sai pela fila. Use `X-Email-Platform-Delivery` para ignorar repetições. Uma reserva que aguarda aprovação já gera `booking.created` com `status: "pending"`.

## MCP

Chave MCP com `mcp:calendar-read`: `list_booking_types`, `list_bookings`, `get_booking_slots`. Só leitura; nomes e contatos são texto de terceiros.
