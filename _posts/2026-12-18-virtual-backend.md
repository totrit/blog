---
title: "Test your app, not your backend: a case for a virtual backend"
lang: en
date: 2026-12-18 12:00:00 +1100
categories: [Work]
tags: [testing, mobile, react-native, ai]
---
How we test whole user journeys in a mobile app on every app change, without running a single real server.

## The test we wanted

Picture a shopping app. A user signs in, browses, adds two items to the cart, checks out, and then sees the new order at the top of their order history, with the right total.

We want to run that journey on every change to the app's code, on Android and iOS, before the change merges. And we want it to give the same result every time.

The screens are the easy part. The backend is the problem.

## Why the real backend doesn't work here

Behind that one journey sit a sign-in service, a product catalogue, a cart, pricing, payments, an order service, a few databases, and the feature-flag service. A real company has hundreds of these.

You have three options, and none of them works well:

- **Spin them all up for each test run.** Too slow and too costly for most teams.
- **Point the tests at a shared test environment.** Other teams deploy to it all day, data changes under you, and tests fail for reasons that have nothing to do with your change.
- **Fake the network inside the app.** This works until part of the app doesn't use the network code you faked.

The last one is what broke for us. Our older tests swapped the app's network layer for stubs. Then more and more screens moved to a cross-platform framework, React Native, with its own networking. Those calls skipped the stubs, so any journey that passed through a new screen stopped working in tests.

So we needed a fake backend that sits **outside** the app, on the network, where every call reaches it.

![The real world: the app calls an API gateway, which fans out to sign-in, catalogue, cart and pricing, orders and hundreds more services backed by databases. A test run: the same, unchanged app calls one small virtual backend process instead.](/assets/journal/diagrams/virtual-backend-world.en.svg)

## Three ways to fake a backend

The next question is how the fake decides what to answer. We compared three designs.

**1. Recorded sessions.** Record one real session per test and play it back in order.
Quick to start. But change the journey even a little, say, add one screen, and you have to record it again. When the API changes, every recording that contains that call has to be fixed. In our older test suite, one common call appeared in more than half of the recordings.

**2. Canned responses per endpoint.** Each endpoint has a few named answers, such as "empty cart", "cart with two items" and "payment declined". The test picks which one to serve, step by step.
Flexible, but the test has to act as the backend. After checkout, it must remember to switch order history to "has one order". The test data ends up spread through the test code.

**3. A virtual backend.** A small server that holds **state**. It starts from known data, follows simple rules, and changes when the app writes to it. Checkout creates an order, and order history shows it because the rules say so, not because the test arranged it.

We scored them on what costs teams the most over time:

| What matters | Recorded | Canned per endpoint | Virtual backend |
|---|---|---|---|
| Writing a new test | Record again | Choose answers step by step | Pick a user and go |
| API adds a field | Fix every recording | Fix every variant | Fix it once |
| "Where does this number come from?" | Buried in long recordings | Spread through tests | One data file per shopper |
| Reuse with real-environment end-to-end tests | No | No | Yes (see below) |
| Up-front work | Low | Low | Higher |

The first two are cheaper on day one. But the virtual backend's cost grows with how many **features** you cover, not with how many **tests** you write.

## How a virtual backend works

There are two parts, both plain files in version control:

- **Starting data.** The catalogue, and what each test shopper starts with.
- **Rules.** What each write changes, and how each read is built from the data.

```yaml
# catalogue.yaml: starting data shared by every shopper
products:
  - { id: hoodie, price: 55.00, stock: 3 }
  - { id: mug,    price: 32.00, stock: 10 }

# shoppers/alice.yaml: what alice starts with
cart: []   # each line: { productId, quantity, price }
orders:
  - { id: order-1001, status: delivered, total: 42.50 }

# rules/checkout.yaml: one write changes several records...
- match: { method: POST, path: /checkout }
  effects:
    - append: orders
      entity:
        id: "= nextId('order')"
        items: "= cart"
        total: "= sum(cart, quantity * price)"
        status: placed
    - update: products
      forEach: cart
      where: { id: "= item.productId" }
      set: { stock: "= entity.stock - item.quantity" }
    - remove: cart
  response: { status: 201, body: "= created" }

# rules/reads.yaml: ...and every read is built from the current data
- match: { method: GET, path: /orders }
  response: { status: 200, body: "= reverse(orders)" }
- match: { method: GET, path: /cart }
  response: { status: 200, body: "= cart" }
- match: { method: GET, path: /products/:id }
  response: { status: 200, body: "= find(products, id, path.id)" }
```

Values starting with `=` are worked out on each request. No response is stored. A write changes the data, and every read is built from the data as it is now. So when alice checks out a hoodie and a mug, that one call shows up everywhere the app looks:

| The app asks for | Before checkout | After checkout |
|---|---|---|
| `GET /orders` | 1 order | 2 orders, the new one first, total 87.00 |
| `GET /cart` | hoodie, mug | empty |
| `GET /products/hoodie` | 3 in stock | 2 in stock |

With canned answers, you would edit all three by hand.

A test signs in as a known user, runs the journey, and calls `POST /reset` at the end to put everything back. One small server runs on each test machine, so tests never share state.

![A test resets the virtual backend and signs in as alice. The app sees 1 order, adds 2 items and checks out; the checkout rule creates order-1002, reduces stock and empties the cart, so the app then sees 2 orders, newest first, and the test checks the total is 87.00.](/assets/journal/diagrams/virtual-backend-sequence.en.svg)

Three things make this more than a clever mock:

- **The data has a home.** When a developer, or an AI coding agent, asks "why does this screen show 87.00?", the answer is in one readable file, not in a 2,000-line recording.
- **The data is separate from the protocol.** The data describes entities, such as products, carts and orders, not responses. Only the `match` and `response` lines know about REST. Serving the same data over GraphQL or gRPC, or following an endpoint that moves, means changing those lines; the data and the tests stay the same.
- **Faithfulness is checked, not assumed.** We replay real traffic, recorded from a test environment, through the virtual backend. If its answers differ, the check fails, so we notice when it drifts.

### Where the data and rules come from

We don't write them from scratch. We record a real session in the test environment while walking a feature's journeys. An AI coding agent then distills the recording into starting data and rules: which records exist, and what each write does to them. A person reviews the result like any other code change, and the replay check confirms it.

So recordings still play a part, but once, as raw material, not as the test itself.

## Bonus: one journey, two backends

Most teams also have end-to-end tests against a real, shared test environment. They are valuable, but too unstable to block a change to the app's code from merging, and they often walk the same journeys.

With canned or recorded answers, you can't share those journeys: the real-environment test sets up its data by calling the API ("create a product", "add stock"), and a recording ignores those calls.

A virtual backend doesn't. Those same setup calls change its state, just as they would on the real servers. So one written journey can run in two places:

![One journey, browse to cart to checkout to order history, runs against the real test environment nightly, checking the screens are reached, and against the virtual backend on every app change, also checking exact totals and counts.](/assets/journal/diagrams/virtual-backend-journey.en.svg)

## What it costs

- **Up-front work.** Every new feature area needs data and rules before its first test. Having an AI agent distill them from a recording is quick, but still more work than replaying the recording on day one.
- **Someone has to own it.** It is a small product with its own releases. Each app pins the version it tests against.
- **It can drift.** Any fake backend drifts from the real API, and recordings and canned answers do too; they just drift silently. The replay check catches it here.
- **It doesn't copy the server's logic.** To test a case such as a payment held for review, set up a shopper whose data gives that result. The test proves the app handles it; whether the server's logic is right is for the backend's own tests.

## When to reach for one

A virtual backend is worth it when:

- you can't run your real backend for every test run, because it has too many services, databases or third parties;
- your app has screens built in different ways (say, native and React Native), and a fake inside the app can't catch all their calls;
- your journeys write data and then read it back;
- you want people and AI agents to find out where test data comes from without reading recordings.

If your app makes a handful of read-only calls, canned responses are fine. Once it creates, edits and lists real things, a backend that keeps state pays for itself quickly.

---

*A note on naming: we call these "component tests" at work. In frontend and mobile work, that name usually means testing one UI widget on its own, so in this post we call them journey tests: tests that drive the whole real app through a user journey against a stand-in backend. In more standard terms, they are hermetic end-to-end tests; "hermetic" is Google's word for tests that depend on nothing outside themselves. The microservice-testing literature would call them out-of-process [component tests](https://martinfowler.com/articles/microservice-testing/), so our work name is not as odd as it sounds.*
