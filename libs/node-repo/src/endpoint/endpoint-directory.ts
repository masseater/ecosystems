import { Context } from "effect";

export class EndpointDirectory extends Context.Service<EndpointDirectory, string>()(
  "@r_masseater/node-repo/endpoint/endpoint-directory/EndpointDirectory",
) {}
