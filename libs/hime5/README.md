# @r_masseater/hime5

Keeps every concept of a TypeScript repository in one place.

- Every module-scope constant that holds a value names its concept: `/** @hime5 retry.limit */`.
- One concept id is defined once in the repository.
- A finite value set or an object shape is written only by the constant that owns it, and every other place derives from that owner.

```sh
hime5 .
```
