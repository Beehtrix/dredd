# Dredd — HTTP API Testing Framework

![Dredd — HTTP API Testing Framework](docs/_static/images/dredd-banner.svg?raw=true)

> **Dredd is a language-agnostic command-line tool for validating
> API description document against backend implementation of the API.**

- [Documentation][]
- [Changelog][]
- [Contributor's Guidelines][]

## Maintained Fork

This repository is owned and maintained by **Stackly**. It is a maintained fork of [Apiary Dredd](https://github.com/apiaryio/dredd), which was archived upstream on November 8, 2024. The original project remains licensed under MIT; this fork keeps the original license notice and continues development independently at [stacklych/dredd](https://github.com/stacklych/dredd).

The packages are published as `@stacklych/dredd` and `@stacklych/dredd-transactions` (0.6.0). The bare `dredd` and `dredd-transactions` names survive only as workspace package names and import paths.

Dredd reads your API description and step by step validates whether your API
implementation replies with responses as they are described in the
documentation.

### Supported API Description Formats

Dredd supports **OpenAPI 3.0, 3.1, and 3.2 only**. API Blueprint and OpenAPI 2
(Swagger) are no longer supported — convert older descriptions to OpenAPI 3
before using Dredd.

- [OpenAPI 3][] (3.0)
- [OpenAPI 3.1][]
- [OpenAPI 3.2][]

All three validate response status, structure, and **data types** against the
described schemas (including `$ref`, `allOf`, arrays, `nullable`, and string
formats).

### Hooks

Dredd supports writing [hooks](https://stacklych.github.io/dredd/) — glue code
for test setup and teardown — in **JavaScript**, available out of the box.

### Supported Systems

- Linux, macOS, Windows
- Runs in any CI environment (GitHub Actions, CircleCI, AppVeyor, etc.)

## Installation

```
$ npm install -g @stacklych/dredd
```

## Quick Start

1.  Create an [OpenAPI 3][] description file called `api-description.yaml`.
2.  Run interactive configuration:

    ```shell
    $ dredd init
    ```

3.  Run Dredd:

    ```shell
    $ dredd
    ```

4.  To see how to use all Dredd's features, browse the
    [full documentation][documentation].

[openapi 3]: https://spec.openapis.org/oas/v3.0.4.html
[openapi 3.1]: https://spec.openapis.org/oas/v3.1.2.html
[openapi 3.2]: https://spec.openapis.org/oas/v3.2.0.html
[documentation]: https://stacklych.github.io/dredd/
[changelog]: https://github.com/stacklych/dredd/releases
[contributor's guidelines]: MAINTAINERS.md
