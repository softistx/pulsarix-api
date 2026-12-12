import { realtime } from "../../../config/redis";
import { assertInProject } from "../../../core/shared/ids";
import { reportWrongProject } from "../intake.errors";
import { type HandlerSource, handlerOf } from "./handler.service";
import { requestById } from "./requests-team-thread.service";
import type { IntakeMongo } from "./submit.service";

// "Ada is writing…": a member tells the reporter of a request that they are
// typing. The signal is worth TYPING_MS and the member's client may call again
// every few seconds, so a call within THROTTLE_MS of the last one for the same
// member and request does nothing (the first one still counts). It is never
// stored, and a request with no identified reporter has nobody to tell.

// How long a signal lasts for the reporter's widget.
export const TYPING_MS = 3_000;
// The least delay between two published signals of one member for one request.
export const THROTTLE_MS = 2_000;

export interface TypingWho {
  viewerId: string;
  handlers: HandlerSource;
}

export class TypingSignals {
  private readonly last = new Map<string, number>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  // Returns whether a signal went out.
  async signal(
    mongo: IntakeMongo,
    who: TypingWho,
    id: string,
    projectId: string,
  ): Promise<boolean> {
    const report = await requestById(mongo, id);
    assertInProject(report.projectId, projectId, reportWrongProject);
    if (!report.reporterKey || report.state === "declined") return false;
    const at = this.now().getTime();
    const slot = `${who.viewerId}:${report.id}`;
    for (const [key, when] of this.last) {
      if (at - when >= THROTTLE_MS) this.last.delete(key);
    }
    if (this.last.has(slot)) return false;
    this.last.set(slot, at);
    const profiles = who.handlers.profiles
      ? await who.handlers.profiles.profiles([who.viewerId])
      : new Map();
    const typist = await handlerOf(who.handlers, who.viewerId, profiles);
    await realtime.channels.reporterTyping
      .publish({
        keyId: report.widgetKeyId.toHexString(),
        reporterKey: report.reporterKey,
        reportId: report.id,
        typist,
        at: new Date(at).toISOString(),
      })
      .catch(() => undefined);
    return true;
  }
}

// The one throttle of this process.
export const typingSignals = new TypingSignals();
