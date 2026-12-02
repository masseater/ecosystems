import { Context } from "effect";

export class EndpointDirectory extends Context.Service<EndpointDirectory, string>()(
  "@r_masseater/masseater-utils/entities/endpoint/model/endpoint-directory/EndpointDirectory",
) {}
