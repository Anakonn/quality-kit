# JSON API · recommendations

## response
Return a single resource directly. Use { "items": [] } for a collection, adding
pagination only when needed. Prefer camelCase fields and kebab-case URL segments.
Declare the JSON schema and test successful and rejected requests. External webhooks,
file downloads and empty responses use their own contracts.

https://elysiajs.com/essential/validation

## errors
Provide a stable code and a safe message for known application errors.
For example { "code": "TEAM_NOT_FOUND", "message": "Team not found", "status": 404 }.
Keep status consistent with the actual HTTP response if included. Branch on the code.
Do not expose implementation details, database messages or credentials. Test error
responses. Shared classes and optional details can help with repeated cases.

https://www.rfc-editor.org/rfc/rfc9457.html

## pagination
For a feed accept cursor and limit, returning nextCursor and hasMore in pagination.
For random access accept page and limit and return page and limit. Include total
and totalPages only when appropriate. Set a sensible maximum and a deterministic
tie-breaker such as ORDER BY created_at DESC, id DESC. Test equal sort keys.

https://www.postgresql.org/docs/current/queries-limit.html

## nullable
In partial updates keep absent fields unchanged. Use null to clear nullable fields.
Inside a Drizzle update undefined is skipped. Test that false, 0, "", and [] survive.
JSON cannot represent undefined. Document optional and nullable properties separately.

https://orm.drizzle.team/docs/update
