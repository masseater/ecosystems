# ecosystems

The libraries and small tools behind masseater's repositories, published to npm as `@r_masseater/*`.

It holds what the tools and apps of masseater share, such as building blocks for Node.js tools, React components and telemetry for Cloudflare Workers, and small tools that have no repository of their own. Each package has a README in its own directory under `libs/`. The checks of a repository are in [msch](https://github.com/masseater/msch), and each linter it runs has its own repository.

Every check of this repository runs through one command: `vp run verify`.

## License

[AGPL-3.0](LICENSE) for the repository. Each package states its own license in its own directory.
