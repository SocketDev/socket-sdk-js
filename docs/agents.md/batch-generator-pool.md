# How batch streams share work

A batch stream splits a long list into small requests. The SDK keeps a set of requests at work. When one ends, it can start the next one.

Each stream runs one `next()` step at a time. When a step ends, it tells the queue. The caller reads from that queue. If a step fails, the queue reports the error. When the caller closes the stream, the SDK stops the active requests and closes their generators.

## Why the queue matters

Each `Promise.race` call adds handlers to all promises it gets. The handlers on slow promises stay until those promises settle. If one stream is fast and nine are slow, each new race adds more handlers to the nine slow steps.

The queue adds handlers once per step. That keeps slow requests from holding a long list of old handlers in memory.

See [the code](../../src/utils/async-generators.mts) and [the Node.js issue](https://github.com/nodejs/node/issues/17469).
