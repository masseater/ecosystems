# @r_masseater/local-rpc-server

This workspace runs servers on the machine of the person who uses a tool, so that hooks, commands and desktop apps share one way to start, find and protect them.

- The port, the token, the endpoint file, the lock and the WebSocket stay inside. Only `endpointContract` shows them, for clients written in other languages.
- Whoever asks a server must not load its handlers. Keep the definition of a server free of them.
- `./client` runs in web views too, so nothing it imports may need Node.js. `./web` is the only entry that needs `srvx`.
