# Elysia · feature layout

## structure
Keep the runtime adapter and application assembly separate. The required roles are
shown below. Add helpers freely. A small health route only needs index.ts.

    src/
      index.ts                 Bun listen or Worker fetch entry
      app.ts                   compose plugins and controllers
      env.ts                   environment validation when needed
      libs/db/schema/          shared clients and PostgreSQL tables
      plugins/                 shared HTTP lifecycle behavior
      routes/<feature>/
        index.ts               HTTP controller
        model.ts               extracted validation schemas
        service.ts             extracted business operations
        repository.ts          optional data access
    test/                      contract and service tests

Use other features through their public service or model. Keep runtime imports
acyclic. Move genuinely shared helpers into libs. Test the app without opening a port.
Run quality-kit check to verify the recognized structure.

https://next.elysiajs.com/essential/best-practice/

## controller
Controllers own validation, cookies, headers, authentication results and HTTP status.
Pass plain values to a service. A controller or model must not query the database.
An example handler is ({ params }) => getUser(params.id). Mount external handlers
through their own integration. Use OpenAPI if clients need generated contracts.

https://elysiajs.com/essential/best-practice

## model
Declare request inputs and successful and expected error JSON responses. Reuse guard
schemas when appropriate. Version 1 uses .post(path, handler, options). Version 2
uses .post(path, options, handler). A service may use types inferred from that schema.
Build a response from an explicit field list such as t.Pick(User, ['id', 'name'])
or an independent DTO. Keep input and output contracts separate when they differ.
Test both the happy path and a rejected request. Streams, redirects, empty responses
and provider-owned handlers follow their protocol. Runtime tests cover dynamic plugins.

https://elysiajs.com/essential/validation
https://next.elysiajs.com/essential/validation/

## service
A service takes application values, checks business rules, and may call the database
directly. Keep the Elysia request context in the controller. Extract a repository only
when queries benefit from reuse or separate testing. Prefer getUser(id) over getUser(ctx).
For multi-write operations see quality-kit guide drizzle transaction.

https://next.elysiajs.com/essential/best-practice/
