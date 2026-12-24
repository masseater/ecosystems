import { expect, it } from "@effect/vitest";
import { Effect, Record as Rec, Schema, String as Str } from "effect";

import { csharpSource } from "./csharp-source.ts";

/** @hime5 tarquelo.test.csharp-source.header */
const HEADER = "// test";

/** @hime5 tarquelo.test.csharp-source.point */
const Point = Schema.Struct({ x: Schema.Finite, label: Schema.String }).annotate({
  identifier: "Point",
});

/** @hime5 tarquelo.test.csharp-source.moved */
const Moved = Schema.Struct({ by: Schema.Finite }).annotate({ identifier: "Point" });

it.effect("a struct becomes a class with its name in the namespace", () =>
  Effect.gen(function* writesClass() {
    const source = yield* csharpSource(HEADER, {
      namespace: "Sample.Protocol",
      json: "SystemTextJson",
      types: { Point },
    });

    expect(source).toSatisfy(Str.startsWith(HEADER));
    expect(source).toContain("namespace Sample.Protocol");
    expect(source).toMatch(/public partial class Point\b/u);
    expect(source).toContain("Label");
  }),
);

it.effect("constants and extra declarations follow the types in the same namespace", () =>
  Effect.gen(function* follows() {
    const source = yield* csharpSource(HEADER, {
      namespace: "Sample.Protocol",
      json: "NewtonSoft",
      types: { Origin: Point },
      constants: { Ports: { Base: 4000, Host: 'a"b', Secure: true, Ratio: 0.5, Large: 5e9 } },
      declarations: (nameOf) => [`public sealed class Uses<${nameOf("Origin")}> {}`],
    });

    expect(source).toContain(
      String.raw`
namespace Sample.Protocol
{
    public static class Ports
    {
        public const int Base = 4000;
        public const string Host = "a\"b";
        public const bool Secure = true;
        public const double Ratio = 0.5;
        public const long Large = 5000000000;
    }

    public sealed class Uses<Point> {}
}
`,
    );
  }),
);

it.effect("a type that would have no name in C# is refused", () =>
  Effect.gen(function* refused() {
    const error = yield* Effect.flip(
      csharpSource(HEADER, {
        namespace: "Sample.Protocol",
        json: "NewtonSoft",
        types: { Label: Schema.String },
      }),
    );

    expect(error).toMatchObject({ _tag: "UnsupportedSchema", path: "Label" });
  }),
);

/** @hime5 tarquelo.test.csharp-source.clashes */
const clashes: Readonly<Record<string, Parameters<typeof csharpSource>[1]["types"]>> = {
  "a key that another schema has as its identifier": { Point: Schema.Struct({}), Origin: Point },
  "two schemas with one identifier": { Origin: Point, Other: Moved },
};

it.effect.each(Rec.toEntries(clashes))("%s is refused", ([, types]) =>
  Effect.gen(function* refused() {
    const error = yield* Effect.flip(
      csharpSource(HEADER, { namespace: "Sample.Protocol", json: "NewtonSoft", types }),
    );

    expect(error).toMatchObject({
      reason: "another schema has the same name, or a recursive schema has no identifier",
    });
  }),
);

it.effect("whole numbers beyond long become doubles and infinities are refused", () =>
  Effect.gen(function* limits() {
    const definitions = { namespace: "Sample.Protocol", json: "NewtonSoft", types: {} } as const;
    const source = yield* csharpSource(HEADER, {
      ...definitions,
      constants: { Physics: { Atoms: 6.022e23 } },
    });
    const error = yield* Effect.flip(
      csharpSource(HEADER, {
        ...definitions,
        constants: { Physics: { Limit: Number.POSITIVE_INFINITY } },
      }),
    );

    expect(source).toContain("public const double Atoms = 6.022e+23;");
    expect(error).toMatchObject({ path: "Physics.Limit" });
  }),
);
